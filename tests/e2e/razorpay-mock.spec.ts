import { test, expect } from '@playwright/test';
import { createHmac, randomUUID } from 'node:crypto';
import { ApiClient, adminClient, createTestProduct, orderFields, prepareOrder, uniqueEmail, verifiedCustomer } from './helpers';
import {
  adminOrder, confirmRazorpay, createRazorpaySession, guestCheckout, messagesFor, mockControl, mockCredentials, mockGet, mockPay, paymentConfig,
  setStock, simulatePayment, sql, viewOrder, waitForMessages, waitForOrderState,
} from './checkout-helpers';

// Razorpay against the local mock gateway (docs/revamp/backend-design.md section 1). Needs the API, the worker and
// `node tools/mock-razorpay.mjs` running with PAYMENT_MODE=razorpay-mock; it skips itself in any other mode.

let admin: ApiClient;
let mode = 'unknown';
const productsToDelete: string[] = [];

test.beforeAll(async () => {
  admin = await adminClient();
  mode = (await paymentConfig()).mode;
});
test.beforeEach(() => { test.skip(mode !== 'razorpay-mock', `This spec needs PAYMENT_MODE=razorpay-mock (the API reports "${mode}").`); });
test.afterAll(async () => {
  for (const id of productsToDelete) await admin.query('mutation($id:ID!){deleteProduct(id:$id){result}}', { id });
});

/** A guest with a contact email, address and delivery method, and an open Razorpay session for the whole cart. */
async function startCheckout(options: { stock?: number; quantity?: number } = {}) {
  const product = await createTestProduct(admin, options.stock ?? 6);
  productsToDelete.push(product.productId);
  const client = new ApiClient();
  const email = uniqueEmail('rzp');
  const order = await guestCheckout(client, product.variant.id, email, options.quantity ?? 1);
  const created = await createRazorpaySession(client, order.id);
  expect(created.ok, JSON.stringify(created)).toBe(true);
  return { product, client, email, order, session: created.session! };
}
const checkoutSignature = async (orderId: string, paymentId: string) => createHmac('sha256', (await mockCredentials()).keySecret).update(`${orderId}|${paymentId}`).digest('hex');
const razorpayRows = (orderId: string) => sql('SELECT p."razorpayPaymentId", p.status, p."failureCode", p."refundId", p."vendurePaymentId" FROM razorpay_payment p WHERE p."orderId" = $1 ORDER BY p.id', [orderId]);
const settledPayments = async (orderId: string) => (await adminOrder(admin, orderId)).payments.filter((payment: any) => payment.state === 'Settled');

test('the configuration reports the mode, the test key id and that the simulator stays available', async () => {
  const config = await paymentConfig();
  expect(config.mode).toBe('razorpay-mock');
  expect(config.razorpayKeyId).toMatch(/^rzp_test_/);
  expect(config.razorpayKeyId).toBe((await mockCredentials()).keyId);
  expect(config.simulatorEnabled).toBe(true);
  expect(config.mockOrigin).toBe('http://127.0.0.1:3003');
  const health = await (await fetch('http://127.0.0.1:3003/__mock/health')).json();
  expect(health.ok).toBe(true);
  // Both methods are offered in this mode (the query answers for the cart in the session), and the summary reports the
  // payment mode without touching its fixed `mode`.
  const product = await createTestProduct(admin, 2);
  productsToDelete.push(product.productId);
  const shopper = new ApiClient();
  await shopper.query('mutation($id:ID!){addItemToOrder(productVariantId:$id,quantity:1){__typename}}', { id: product.variant.id });
  const methods = await shopper.query('{eligiblePaymentMethods{code}}');
  expect(methods.eligiblePaymentMethods.map((method: any) => method.code).sort()).toEqual(['local-payment-simulator', 'razorpay-payment']);
  const summary = await admin.query('{localOperationsSummary{mode paymentMode}}');
  expect(summary.localOperationsSummary).toEqual({ mode: 'LOCAL_SIMULATION', paymentMode: 'razorpay-mock' });
});

test('happy path: confirm, a second confirm and a webhook replay produce exactly one Payment, one placed order and one mail', async () => {
  const { client, email, order, session, product } = await startCheckout();
  expect(session).toMatchObject({ amountMinor: order.totalWithTax, currency: 'INR', mode: 'razorpay-mock' });
  expect(session.razorpayOrderId).toMatch(/^order_/);
  expect(session.prefill).toMatchObject({ email, name: 'Local Test' });
  expect(new Date(session.expiresAt).getTime()).toBeGreaterThan(Date.now() + 10 * 60_000);
  expect((await adminOrder(admin, order.id)).state, 'a session moves the order to ArrangingPayment').toBe('ArrangingPayment');
  const hold = await sql('SELECT quantity FROM payment_stock_hold WHERE "orderId" = $1', [order.id]);
  expect(hold).toEqual([{ quantity: 1 }]);

  // The shopper pays; the gateway's webhook arrives first, then the browser calls confirm (twice), then the webhook is replayed.
  const paymentResult = await mockPay(session.razorpayOrderId, { deliver: 'both' });
  expect(paymentResult.webhooks.flatMap(hook => hook.delivered.map(delivery => delivery.status))).toEqual([200, 200]);
  const input = { orderCode: order.code, razorpayOrderId: session.razorpayOrderId, razorpayPaymentId: paymentResult.razorpay_payment_id, razorpaySignature: paymentResult.razorpay_signature! };
  const first = await confirmRazorpay(client, input);
  expect(first).toMatchObject({ ok: true, code: 'PAID', status: 'PAID' });
  expect(first.receipt).toBeTruthy();
  expect(first.order).toMatchObject({ code: order.code, state: 'PaymentSettled', active: false });
  const second = await confirmRazorpay(client, input);
  expect(second).toMatchObject({ ok: true, status: 'PAID' });
  const replay = await mockControl(`/__mock/replay?eventId=${paymentResult.webhooks[0].eventId}`);
  expect(replay.body.delivered).toEqual([{ status: 200 }]);

  const settled = await settledPayments(order.id);
  expect(settled).toHaveLength(1);
  expect(settled[0]).toMatchObject({ method: 'razorpay-payment', transactionId: paymentResult.razorpay_payment_id, amount: order.totalWithTax });
  expect(await razorpayRows(order.id)).toEqual([{ razorpayPaymentId: paymentResult.razorpay_payment_id, status: 'SETTLED', failureCode: null, refundId: null, vendurePaymentId: expect.anything() }]);
  expect((await sql('SELECT status FROM razorpay_order WHERE "orderId" = $1', [order.id]))).toEqual([{ status: 'PAID' }]);
  expect(await sql('SELECT 1 FROM payment_stock_hold WHERE "orderId" = $1', [order.id]), 'holds are released once paid').toHaveLength(0);
  const allocation = await admin.query('query($id:ID!){productVariant(id:$id){stockOnHand stockAllocated}}', { id: product.variant.id });
  expect(allocation.productVariant).toEqual({ stockOnHand: 6, stockAllocated: 1 });

  const view = await viewOrder(new ApiClient(), order.code, { receipt: first.receipt });
  expect(view.order.payments).toEqual([{ method: 'razorpay-payment', state: 'Settled', amount: order.totalWithTax, simulation: false }]);
  const mails = (await waitForMessages(admin, email, 'order-confirmation')).filter(message => message.kind === 'order-confirmation');
  expect(mails, 'one confirmation however many triggers fired').toHaveLength(1);
  // The audit trail records who settled it: the gateway's webhook came first, and the guest created the session.
  const audit = await sql('SELECT "actorKind", action FROM local_workflow_audit WHERE "orderId" = $1 ORDER BY id', [order.id]);
  expect(audit).toEqual([{ actorKind: 'GUEST', action: 'RAZORPAY_ORDER_CREATED' }, { actorKind: 'WEBHOOK', action: 'RAZORPAY_PAYMENT_SETTLED' }]);
});

test('a webhook alone settles the order when the browser never comes back', async () => {
  const { client, email, order, session } = await startCheckout();
  const result = await mockPay(session.razorpayOrderId, { deliver: 'webhook' });
  expect(result.razorpay_signature, 'the browser callback was lost').toBeNull();
  expect(await waitForOrderState(admin, order.id, ['PaymentSettled'])).toBe('PaymentSettled');
  expect((await viewOrder(new ApiClient(), order.code, { email })).order.state).toBe('PaymentSettled');
  expect(await settledPayments(order.id)).toHaveLength(1);
  // When the shopper does return, a (genuinely signed) confirm is simply the same, already settled payment.
  const late = await confirmRazorpay(client, { orderCode: order.code, razorpayOrderId: session.razorpayOrderId, razorpayPaymentId: result.razorpay_payment_id, razorpaySignature: await checkoutSignature(session.razorpayOrderId, result.razorpay_payment_id) });
  expect(late).toMatchObject({ ok: true, status: 'PAID' });
  expect(await settledPayments(order.id)).toHaveLength(1);
});

test('a duplicate delivery of the same event is acknowledged without settling twice', async () => {
  const { order, session } = await startCheckout();
  const result = await mockPay(session.razorpayOrderId, { deliver: 'duplicate' });
  expect(result.webhooks.flatMap(hook => hook.delivered.map(delivery => delivery.status))).toEqual([200, 200, 200, 200]);
  await waitForOrderState(admin, order.id, ['PaymentSettled']);
  expect(await settledPayments(order.id)).toHaveLength(1);
  const inbox = await sql('SELECT "eventId", status, attempts FROM razorpay_webhook_event WHERE "razorpayPaymentId" = $1 ORDER BY id', [result.razorpay_payment_id]);
  expect(inbox).toHaveLength(2);
  for (const row of inbox) expect(row.status).toBe('PROCESSED');
});

test('forged calls change nothing: bad confirm signatures, forged and unsigned webhooks, and a failed payment someone claims as paid', async () => {
  const { client, email, order, session } = await startCheckout();
  const paid = await mockPay(session.razorpayOrderId, { deliver: 'client' });
  const base = { orderCode: order.code, razorpayOrderId: session.razorpayOrderId, razorpayPaymentId: paid.razorpay_payment_id };
  const good = paid.razorpay_signature!;
  const flipped = `${good[0] === 'a' ? 'b' : 'a'}${good.slice(1)}`;
  for (const razorpaySignature of [flipped, '', 'zz', good.toUpperCase(), await checkoutSignature(session.razorpayOrderId, 'pay_Different12345')]) {
    const forged = await confirmRazorpay(client, { ...base, razorpaySignature });
    expect(forged, razorpaySignature.slice(0, 12)).toMatchObject({ ok: false, code: expect.stringMatching(/^(INVALID_SIGNATURE|INVALID_REQUEST)$/), status: null, receipt: null, order: null });
  }
  expect(await razorpayRows(order.id), 'nothing was recorded').toHaveLength(0);
  expect((await adminOrder(admin, order.id)).state).toBe('ArrangingPayment');

  // A webhook the mock signs with the wrong secret is refused outright.
  const tampered = await mockPay(session.razorpayOrderId, { deliver: 'tamper' });
  expect(tampered.webhooks.flatMap(hook => hook.delivered.map(delivery => delivery.status))).toEqual([400, 400]);
  // Direct requests: unsigned, wrongly signed, signed with the key secret instead of the webhook secret, and a stranger's payment.
  const creds = await mockCredentials();
  const body = JSON.stringify({ event: 'payment.captured', payload: { payment: { entity: { id: paid.razorpay_payment_id, order_id: session.razorpayOrderId, amount: order.totalWithTax, currency: 'INR', status: 'captured' } } } });
  const sign = (secret: string, text: string) => createHmac('sha256', secret).update(text).digest('hex');
  const post = (text: string, signature: string | undefined, eventId = `evt_${randomUUID().replaceAll('-', '').slice(0, 14)}`) => fetch('http://127.0.0.1:3001/payments/razorpay/webhook', {
    method: 'POST', headers: { 'Content-Type': 'application/json', 'x-razorpay-event-id': eventId, ...(signature ? { 'x-razorpay-signature': signature } : {}) }, body: text,
  });
  expect((await post(body, undefined)).status).toBe(400);
  expect((await post(body, sign('another-webhook-secret-0123456789', body))).status).toBe(400);
  expect((await post(body, sign(creds.keySecret, body))).status).toBe(400);
  expect((await post(body + ' ', sign(creds.webhookSecret, body))).status, 'a re-serialised body no longer matches its signature').toBe(400);
  const stranger = JSON.stringify({ event: 'payment.captured', payload: { payment: { entity: { id: 'pay_NeverExisted1234', order_id: 'order_NeverExisted123', amount: 100000, currency: 'INR', status: 'captured' } } } });
  expect((await post(stranger, sign(creds.webhookSecret, stranger))).status, 'validly signed, but not a payment this store knows').toBe(200);
  expect((await fetch('http://127.0.0.1:3001/payments/razorpay/webhook', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: 'x'.repeat(70_000) })).status).toBe(413);
  expect((await fetch('http://127.0.0.1:3001/payments/razorpay/webhook', { method: 'GET' })).status).toBeGreaterThanOrEqual(400);
  expect(await razorpayRows(order.id)).toHaveLength(0);
  expect((await adminOrder(admin, order.id)).state, 'still unpaid after every forgery').toBe('ArrangingPayment');
  expect((await viewOrder(new ApiClient(), order.code, { email })).code, 'and not a placed order').toBe('NOT_FOUND');

  // A declined payment cannot be passed off as paid, even with a perfectly signed id pair: the gateway's word wins.
  const declined = await mockPay(session.razorpayOrderId, { outcome: 'failed', deliver: 'none' });
  const claimed = await confirmRazorpay(client, { ...base, razorpayPaymentId: declined.razorpay_payment_id, razorpaySignature: await checkoutSignature(session.razorpayOrderId, declined.razorpay_payment_id) });
  expect(claimed).toMatchObject({ ok: false, status: 'FAILED', receipt: null });
  expect((await adminOrder(admin, order.id)).state).toBe('ArrangingPayment');

  // The honest payment still works afterwards.
  const honest = await confirmRazorpay(client, { ...base, razorpaySignature: good });
  expect(honest).toMatchObject({ ok: true, status: 'PAID' });
});

test('confirm is bound to its own order, session and shopper', async () => {
  const a = await startCheckout();
  const b = await startCheckout();
  const paidA = await mockPay(a.session.razorpayOrderId, { deliver: 'client' });
  const inputA = { orderCode: a.order.code, razorpayOrderId: a.session.razorpayOrderId, razorpayPaymentId: paidA.razorpay_payment_id, razorpaySignature: paidA.razorpay_signature! };
  // Another shopper's session, another order's code, malformed ids and an unknown order code are all refused.
  expect(await confirmRazorpay(b.client, inputA)).toMatchObject({ ok: false, code: 'NOT_AUTHORIZED', status: null });
  expect(await confirmRazorpay(new ApiClient(), inputA)).toMatchObject({ ok: false, code: 'NOT_AUTHORIZED' });
  expect(await confirmRazorpay(b.client, { ...inputA, orderCode: b.order.code })).toMatchObject({ ok: false, code: expect.stringMatching(/^(INVALID_SIGNATURE|ORDER_MISMATCH)$/) });
  expect(await confirmRazorpay(a.client, { ...inputA, orderCode: b.order.code })).toMatchObject({ ok: false, code: 'NOT_AUTHORIZED' });
  expect(await confirmRazorpay(a.client, { ...inputA, razorpayPaymentId: '../etc/passwd' })).toMatchObject({ ok: false, code: 'INVALID_REQUEST' });
  expect(await confirmRazorpay(a.client, { ...inputA, orderCode: 'NOSUCHORDER000000' }), 'an unknown code answers like a foreign order').toMatchObject({ ok: false, code: 'NOT_AUTHORIZED' });
  expect((await adminOrder(admin, a.order.id)).state).toBe('ArrangingPayment');
  expect(await confirmRazorpay(a.client, inputA)).toMatchObject({ ok: true, status: 'PAID' });
  expect((await adminOrder(admin, b.order.id)).state).toBe('ArrangingPayment');
});

test('the cart changing after the session started ends in an automatic full refund and no placed order', async () => {
  const { client, email, order, session } = await startCheckout({ stock: 6 });
  // The shopper goes back, doubles the quantity (the total changes), and meanwhile pays the OLD amount in the other tab.
  const back = await client.query('mutation{transitionOrderToState(state:"AddingItems"){__typename ... on Order{state} ... on OrderStateTransitionError{message}}}');
  expect(back.transitionOrderToState.state).toBe('AddingItems');
  const line = order.lines[0].id;
  const doubled = await client.query(`mutation($id:ID!){adjustOrderLine(orderLineId:$id,quantity:2){__typename ... on Order{totalWithTax}}}`, { id: line });
  expect(doubled.adjustOrderLine.totalWithTax).toBeGreaterThan(order.totalWithTax);
  const paid = await mockPay(session.razorpayOrderId, { deliver: 'client' });
  const confirmed = await confirmRazorpay(client, { orderCode: order.code, razorpayOrderId: session.razorpayOrderId, razorpayPaymentId: paid.razorpay_payment_id, razorpaySignature: paid.razorpay_signature! });
  expect(confirmed).toMatchObject({ ok: false, status: 'REFUND_INITIATED', code: 'AMOUNT_MISMATCH', receipt: null });
  expect((await adminOrder(admin, order.id)).state).toBe('AddingItems');
  expect(await settledPayments(order.id)).toHaveLength(0);
  expect((await viewOrder(new ApiClient(), order.code, { email })).code, 'not a placed order').toBe('NOT_FOUND');
  // The money went back in full: at the gateway, in our records and in the shopper's inbox.
  const remote = await mockGet(`/payments/${paid.razorpay_payment_id}`);
  expect(remote).toMatchObject({ status: 'refunded', amount_refunded: order.totalWithTax });
  expect(await razorpayRows(order.id)).toEqual([expect.objectContaining({ razorpayPaymentId: paid.razorpay_payment_id, status: 'REFUNDED', failureCode: 'AMOUNT_MISMATCH', refundId: expect.stringMatching(/^rfnd_/) })]);
  const refunds = await mockGet(`/payments/${paid.razorpay_payment_id}/refunds`);
  expect(refunds.items).toHaveLength(1);
  expect(refunds.items[0].receipt).toMatch(/^ad-ar-pay_/);
  expect(await waitForMessages(admin, email, 'payment-auto-refund')).toHaveLength(1);
  // Asking again (a confirm replay) answers the same way, and does not refund twice or send a second mail.
  const replay = await confirmRazorpay(client, { orderCode: order.code, razorpayOrderId: session.razorpayOrderId, razorpayPaymentId: paid.razorpay_payment_id, razorpaySignature: paid.razorpay_signature! });
  expect(replay).toMatchObject({ ok: false, status: 'REFUND_INITIATED', receipt: null });
  expect((await mockGet(`/payments/${paid.razorpay_payment_id}/refunds`)).items).toHaveLength(1);
  expect((await messagesFor(admin, email)).filter(message => message.kind === 'payment-auto-refund')).toHaveLength(1);

  // Recovery: a new session for the new total supersedes the old one, and that payment settles normally.
  const renewed = await createRazorpaySession(client, order.id);
  expect(renewed.ok).toBe(true);
  expect(renewed.session!.razorpayOrderId).not.toBe(session.razorpayOrderId);
  expect(renewed.session!.amountMinor).toBe(doubled.adjustOrderLine.totalWithTax);
  const payAgain = await mockPay(renewed.session!.razorpayOrderId, { deliver: 'client' });
  const done = await confirmRazorpay(client, { orderCode: order.code, razorpayOrderId: renewed.session!.razorpayOrderId, razorpayPaymentId: payAgain.razorpay_payment_id, razorpaySignature: payAgain.razorpay_signature! });
  expect(done).toMatchObject({ ok: true, status: 'PAID' });
  expect((await sql('SELECT status FROM razorpay_order WHERE "orderId" = $1 ORDER BY id', [order.id])).map(row => row.status)).toEqual(['SUPERSEDED', 'PAID']);
  expect(await settledPayments(order.id)).toHaveLength(1);
});

test('a session is reused while the cart is unchanged and superseded when it changes', async () => {
  const { client, order, session } = await startCheckout();
  const again = await createRazorpaySession(client, order.id);
  expect(again.session!.razorpayOrderId).toBe(session.razorpayOrderId);
  expect((await sql('SELECT count(*)::int AS count FROM razorpay_order WHERE "orderId" = $1', [order.id]))[0].count).toBe(1);
  await client.query('mutation{transitionOrderToState(state:"AddingItems"){__typename}}');
  await client.query(`mutation($id:ID!){adjustOrderLine(orderLineId:$id,quantity:3){__typename}}`, { id: order.lines[0].id });
  const changed = await createRazorpaySession(client, order.id);
  expect(changed.ok).toBe(true);
  expect(changed.session!.razorpayOrderId).not.toBe(session.razorpayOrderId);
  expect(changed.session!.amountMinor).toBeGreaterThan(session.amountMinor);
  expect((await sql('SELECT status FROM razorpay_order WHERE "orderId" = $1 ORDER BY id', [order.id])).map(row => row.status)).toEqual(['SUPERSEDED', 'CREATED']);
  const hold = await sql('SELECT quantity FROM payment_stock_hold WHERE "orderId" = $1', [order.id]);
  expect(hold, 'the hold follows the cart').toEqual([{ quantity: 3 }]);
});

test('a decline can be retried: the failed attempt is recorded, a claimed success is not believed, the next payment settles', async () => {
  const { client, order, session } = await startCheckout();
  const declined = await mockPay(session.razorpayOrderId, { outcome: 'failed', deliver: 'both' });
  expect(declined.razorpay_signature, 'Checkout never signs a failed payment').toBeNull();
  expect(declined.webhooks.flatMap(hook => hook.delivered.map(delivery => delivery.status))).toEqual([200]);
  expect(await razorpayRows(order.id)).toEqual([expect.objectContaining({ razorpayPaymentId: declined.razorpay_payment_id, status: 'FAILED' })]);
  expect((await adminOrder(admin, order.id)).state).toBe('ArrangingPayment');
  const retry = await mockPay(session.razorpayOrderId, { outcome: 'success', deliver: 'client' });
  const done = await confirmRazorpay(client, { orderCode: order.code, razorpayOrderId: session.razorpayOrderId, razorpayPaymentId: retry.razorpay_payment_id, razorpaySignature: retry.razorpay_signature! });
  expect(done).toMatchObject({ ok: true, status: 'PAID' });
  expect((await razorpayRows(order.id)).map(row => row.status)).toEqual(['FAILED', 'SETTLED']);
  expect(await settledPayments(order.id)).toHaveLength(1);
});

test('an authorized-only payment is captured by the server before it counts', async () => {
  const { client, order, session } = await startCheckout();
  const authorized = await mockPay(session.razorpayOrderId, { outcome: 'authorized', deliver: 'client' });
  expect((await mockGet(`/payments/${authorized.razorpay_payment_id}`)).status).toBe('authorized');
  const done = await confirmRazorpay(client, { orderCode: order.code, razorpayOrderId: session.razorpayOrderId, razorpayPaymentId: authorized.razorpay_payment_id, razorpaySignature: authorized.razorpay_signature! });
  expect(done).toMatchObject({ ok: true, status: 'PAID' });
  expect((await mockGet(`/payments/${authorized.razorpay_payment_id}`)).status).toBe('captured');
  expect(await settledPayments(order.id)).toHaveLength(1);
});

test('stock gone between the session and the payment ends in an automatic refund', async () => {
  const { client, email, order, session, product } = await startCheckout({ stock: 3 });
  await setStock(admin, product.variant.id, 0);
  const paid = await mockPay(session.razorpayOrderId, { deliver: 'client' });
  const confirmed = await confirmRazorpay(client, { orderCode: order.code, razorpayOrderId: session.razorpayOrderId, razorpayPaymentId: paid.razorpay_payment_id, razorpaySignature: paid.razorpay_signature! });
  expect(confirmed).toMatchObject({ ok: false, status: 'REFUND_INITIATED', code: 'INSUFFICIENT_STOCK', receipt: null });
  expect((await adminOrder(admin, order.id)).state).toBe('ArrangingPayment');
  expect(await settledPayments(order.id)).toHaveLength(0);
  expect((await mockGet(`/payments/${paid.razorpay_payment_id}`)).status).toBe('refunded');
  expect(await waitForMessages(admin, email, 'payment-auto-refund')).toHaveLength(1);
  const stock = await admin.query('query($id:ID!){productVariant(id:$id){stockOnHand stockAllocated}}', { id: product.variant.id });
  expect(stock.productVariant.stockAllocated, 'nothing was allocated for the refused order').toBe(0);
});

test('two shoppers cannot both hold the last unit: the second is told it is gone, in both payment flows', async () => {
  const product = await createTestProduct(admin, 1);
  productsToDelete.push(product.productId);
  const first = new ApiClient();
  const second = new ApiClient();
  const orderA = await guestCheckout(first, product.variant.id, uniqueEmail('holdA'));
  const orderB = await guestCheckout(second, product.variant.id, uniqueEmail('holdB'));
  const sessionA = await createRazorpaySession(first, orderA.id);
  expect(sessionA.ok).toBe(true);
  const blocked = await createRazorpaySession(second, orderB.id);
  expect(blocked).toMatchObject({ ok: false, code: 'INSUFFICIENT_STOCK', session: null });
  expect(blocked.message).toMatch(/Not enough stock/);
  const simulated = await simulatePayment(second, orderB.id, 'success');
  expect(simulated).toMatchObject({ success: false, errorCode: 'INSUFFICIENT_STOCK' });
  expect((await adminOrder(admin, orderB.id)).state).toBe('AddingItems');
  // The first shopper pays; the second still cannot (now the unit is allocated, not just held).
  const payA = await mockPay(sessionA.session!.razorpayOrderId, { deliver: 'client' });
  expect(await confirmRazorpay(first, { orderCode: orderA.code, razorpayOrderId: sessionA.session!.razorpayOrderId, razorpayPaymentId: payA.razorpay_payment_id, razorpaySignature: payA.razorpay_signature! })).toMatchObject({ ok: true, status: 'PAID' });
  expect((await createRazorpaySession(second, orderB.id)).code).toBe('INSUFFICIENT_STOCK');
});

test('a second payment on an already paid order is refunded automatically and leaves the order alone', async () => {
  const { client, email, order, session } = await startCheckout();
  const first = await mockPay(session.razorpayOrderId, { deliver: 'client' });
  expect(await confirmRazorpay(client, { orderCode: order.code, razorpayOrderId: session.razorpayOrderId, razorpayPaymentId: first.razorpay_payment_id, razorpaySignature: first.razorpay_signature! })).toMatchObject({ status: 'PAID' });
  // The shopper pays again from a stale tab. The webhook arrives; the order is already paid.
  const duplicate = await mockPay(session.razorpayOrderId, { deliver: 'webhook' });
  expect(duplicate.webhooks.flatMap(hook => hook.delivered.map(delivery => delivery.status))).toEqual([200, 200]);
  await expect.poll(async () => (await mockGet(`/payments/${duplicate.razorpay_payment_id}`)).status, { timeout: 15_000 }).toBe('refunded');
  expect(await settledPayments(order.id)).toHaveLength(1);
  expect((await razorpayRows(order.id)).map(row => [row.status, row.failureCode])).toEqual([['SETTLED', null], ['REFUNDED', 'ORDER_ALREADY_PAID']]);
  expect((await mockGet(`/payments/${first.razorpay_payment_id}`)).status, 'the first payment is untouched').toBe('captured');
  expect(await waitForMessages(admin, email, 'payment-auto-refund')).toHaveLength(1);
  expect((await waitForMessages(admin, email, 'order-confirmation'))).toHaveLength(1);
});

test('the reconcile task settles a payment that no webhook or browser ever reported', async () => {
  const { order, session } = await startCheckout();
  const silent = await mockPay(session.razorpayOrderId, { deliver: 'none' });
  expect((await mockGet(`/payments/${silent.razorpay_payment_id}`)).status).toBe('captured');
  expect((await adminOrder(admin, order.id)).state).toBe('ArrangingPayment');
  const triggered = await admin.query('mutation{runScheduledTask(id:"razorpay-reconcile"){success}}');
  expect(triggered.runScheduledTask.success).toBe(true);
  // The worker notices manual triggers every 10 seconds, then polls the gateway.
  expect(await waitForOrderState(admin, order.id, ['PaymentSettled'], 60_000)).toBe('PaymentSettled');
  expect(await settledPayments(order.id)).toHaveLength(1);
  expect((await razorpayRows(order.id)).map(row => row.status)).toEqual(['SETTLED']);
});

test('the reconcile task finishes an automatic refund that was recorded but never requested, and never settles that payment', async () => {
  const { order, session } = await startCheckout();
  const captured = await mockPay(session.razorpayOrderId, { deliver: 'none' });
  const [sessionRow] = await sql('SELECT id FROM razorpay_order WHERE "razorpayOrderId" = $1', [session.razorpayOrderId]);
  // A settlement was refused and recorded, then the process died before the refund request was made.
  await sql(`INSERT INTO razorpay_payment ("razorpayPaymentId", "razorpayOrderRowId", "orderId", "amountMinor", currency, status, "failureCode")
    VALUES ($1, $2, $3, $4, 'INR', 'REFUND_PENDING', 'TEST_CRASH')`, [captured.razorpay_payment_id, sessionRow.id, order.id, order.totalWithTax]);
  expect((await admin.query('mutation{runScheduledTask(id:"razorpay-reconcile"){success}}')).runScheduledTask.success).toBe(true);
  await expect.poll(async () => (await mockGet(`/payments/${captured.razorpay_payment_id}`)).status, { timeout: 60_000 }).toBe('refunded');
  await expect.poll(async () => (await razorpayRows(order.id))[0].status, { timeout: 20_000 }).toBe('REFUNDED');
  expect((await razorpayRows(order.id))[0]).toMatchObject({ failureCode: 'TEST_CRASH', refundId: expect.stringMatching(/^rfnd_/) });
  expect((await adminOrder(admin, order.id)).state, 'a payment already marked for refund is never settled').toBe('ArrangingPayment');
  expect(await settledPayments(order.id)).toHaveLength(0);
  expect((await mockGet(`/payments/${captured.razorpay_payment_id}/refunds`)).items).toHaveLength(1);
});

test('the native addPaymentToOrder cannot be used to bypass the Razorpay flow, even with a real captured payment id', async () => {
  const { client, order, session } = await startCheckout();
  const captured = await mockPay(session.razorpayOrderId, { deliver: 'none' });
  const owner = await verifiedCustomer(admin, 'bypass');
  const product = await createTestProduct(admin, 3);
  productsToDelete.push(product.productId);
  const ownerOrder = await prepareOrder(owner.client, product.variant.id);
  await owner.client.query('mutation{transitionOrderToState(state:"ArrangingPayment"){__typename}}');
  for (const [who, bypassClient, target] of [['guest', client, order], ['owner', owner.client, ownerOrder]] as const) {
    const attempt = await bypassClient.raw(`mutation($metadata:JSON!){addPaymentToOrder(input:{method:"razorpay-payment",metadata:$metadata}){__typename ... on Order{state} ... on ErrorResult{errorCode message}}}`, {
      metadata: { razorpayOrderId: session.razorpayOrderId, razorpayPaymentId: captured.razorpay_payment_id },
    });
    expect(attempt.errors?.length || attempt.data?.addPaymentToOrder?.__typename !== 'Order', `${who}: ${JSON.stringify(attempt)}`).toBeTruthy();
    expect((await adminOrder(admin, target.id)).state, who).toBe('ArrangingPayment');
    expect(await settledPayments(target.id), who).toHaveLength(0);
  }
  // The same bypass with the local simulator's code fails exactly as before.
  const simulatorBypass = await client.raw('mutation{addPaymentToOrder(input:{method:"local-payment-simulator",metadata:{outcome:"success"}}){__typename ... on Order{state}}}');
  expect(simulatorBypass.errors?.length || simulatorBypass.data?.addPaymentToOrder?.state !== 'PaymentSettled').toBeTruthy();
});

test('administrators refund a Razorpay payment through the gateway, bounded by what was captured', async () => {
  const { client, order, session } = await startCheckout();
  const paid = await mockPay(session.razorpayOrderId, { deliver: 'client' });
  await confirmRazorpay(client, { orderCode: order.code, razorpayOrderId: session.razorpayOrderId, razorpayPaymentId: paid.razorpay_payment_id, razorpaySignature: paid.razorpay_signature! });
  const [payment] = await settledPayments(order.id);
  const partial = Math.floor(payment.amount * 0.75);
  const refundInput = (amount: number) => ({ paymentId: payment.id, amount, reason: 'Local E2E refund through the mock gateway' });
  const refundMutation = 'mutation($input:RefundOrderInput!){refundOrder(input:$input){__typename ... on Refund{id state total transactionId} ... on ErrorResult{errorCode message}}}';
  const racing = await Promise.all([1, 2].map(() => admin.raw(refundMutation, { input: refundInput(partial) })));
  const created = racing.filter(result => result.data?.refundOrder?.__typename === 'Refund');
  expect(created, 'two concurrent 75% refunds cannot both succeed').toHaveLength(1);
  expect(created[0].data.refundOrder).toMatchObject({ state: 'Settled', total: partial, transactionId: expect.stringMatching(/^rfnd_/) });
  expect((await mockGet(`/payments/${paid.razorpay_payment_id}`)).amount_refunded).toBe(partial);
  const rest = await admin.query(refundMutation, { input: refundInput(payment.amount - partial) });
  expect(rest.refundOrder.__typename).toBe('Refund');
  const tooMuch = await admin.raw(refundMutation, { input: refundInput(100) });
  expect(tooMuch.errors?.length || tooMuch.data?.refundOrder?.__typename !== 'Refund').toBeTruthy();
  const refunded = (await adminOrder(admin, order.id)).payments[0].refunds.filter((refund: any) => refund.state !== 'Failed').reduce((sum: number, refund: any) => sum + refund.total, 0);
  expect(refunded).toBe(payment.amount);
  expect((await mockGet(`/payments/${paid.razorpay_payment_id}`)).status).toBe('refunded');
});

test('a refund the gateway leaves pending is completed or failed by its webhook', async () => {
  const { client, order, session } = await startCheckout();
  const paid = await mockPay(session.razorpayOrderId, { deliver: 'both' });
  await confirmRazorpay(client, { orderCode: order.code, razorpayOrderId: session.razorpayOrderId, razorpayPaymentId: paid.razorpay_payment_id, razorpaySignature: paid.razorpay_signature! });
  const [payment] = await settledPayments(order.id);
  await mockControl('/__mock/config', { refundMode: 'pending' });
  try {
    const refundMutation = 'mutation($input:RefundOrderInput!){refundOrder(input:$input){__typename ... on Refund{id state total transactionId} ... on ErrorResult{errorCode message}}}';
    const half = Math.floor(payment.amount / 2);
    const one = (await admin.query(refundMutation, { input: { paymentId: payment.id, amount: half, reason: 'Pending refund that will process' } })).refundOrder;
    const two = (await admin.query(refundMutation, { input: { paymentId: payment.id, amount: payment.amount - half, reason: 'Pending refund that will fail' } })).refundOrder;
    expect([one.state, two.state], JSON.stringify([one, two])).toEqual(['Pending', 'Pending']);
    expect((await mockControl(`/__mock/refunds/${one.transactionId}/process`)).body.refund.status).toBe('processed');
    expect((await mockControl(`/__mock/refunds/${two.transactionId}/fail`)).body.refund.status).toBe('failed');
    await expect.poll(async () => (await adminOrder(admin, order.id)).payments[0].refunds.map((refund: any) => refund.state).sort(), { timeout: 20_000 }).toEqual(['Failed', 'Settled']);
  } finally { await mockControl('/__mock/config', { refundMode: 'processed' }); }
});

test('the simulator keeps working beside Razorpay in this mode, and its bypass protection is unchanged', async () => {
  const product = await createTestProduct(admin, 3);
  productsToDelete.push(product.productId);
  const client = new ApiClient();
  const order = await guestCheckout(client, product.variant.id, uniqueEmail('both'));
  const paid = await simulatePayment(client, order.id, 'success');
  expect(paid.success, paid.message).toBe(true);
  expect(paid.order.state).toBe('PaymentSettled');
  expect(paid.order.payments[0].transactionId).toMatch(/^LOCAL-/);
  const raw = await client.raw(`query($code:String!){orderByCode(code:$code){${orderFields}}}`, { code: order.code });
  expect(raw.errors?.length || !raw.data?.orderByCode).toBeTruthy();
});
