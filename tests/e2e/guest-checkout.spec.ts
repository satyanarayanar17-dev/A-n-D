import { test, expect } from '@playwright/test';
import { randomUUID } from 'node:crypto';
import { ApiClient, adminClient, createTestProduct, customerPassword, messageUrl, orderFields, prepareOrder, readOrder, testAddress, uniqueEmail, verifiedCustomer } from './helpers';
import {
  adminOrder, commerceEnv, confirmRazorpay, createRazorpaySession, guestCheckout, messagesFor, mintReceipt, paymentConfig, RECEIPT_COOKIE_TTL_SECONDS,
  setGuestCustomer, simulatePayment, sql, viewOrder, waitForMessages,
} from './checkout-helpers';

// Guest checkout, order confirmation, order lookup and account claim (docs/revamp/backend-design.md section 2).
// Everything here goes through the Shop and Admin APIs on port 3001; no storefront is needed.

let admin: ApiClient;
const productsToDelete: string[] = [];
async function fixture(stock = 6) {
  const product = await createTestProduct(admin, stock);
  productsToDelete.push(product.productId);
  return product;
}
const NOT_FOUND = { ok: false, code: 'NOT_FOUND', message: 'We could not find a matching order. Check the order number and email address.', order: null };

type Paid = { client: ApiClient; email: string; code: string; id: string; customerId: string; receipt: string; variantId: string };
let paid: Paid;

test.beforeAll(async () => {
  admin = await adminClient();
  // One guest order, paid with the simulator, shared by the read-only scenarios below.
  const product = await fixture(10);
  const email = uniqueEmail('guest');
  const client = new ApiClient();
  const order = await guestCheckout(client, product.variant.id, email, 1, { firstName: 'Maya', lastName: 'Guest' });
  const result = await simulatePayment(client, order.id, 'success');
  expect(result.success, result.message).toBe(true);
  expect(result.order.state).toBe('PaymentSettled');
  expect(typeof result.receipt).toBe('string');
  paid = { client, email, code: order.code, id: order.id, customerId: order.customer!.id, receipt: result.receipt, variantId: product.variant.id };
});
test.afterAll(async () => {
  for (const id of productsToDelete) await admin.query('mutation($id:ID!){deleteProduct(id:$id){result}}', { id });
});

test('a guest pays with the simulator, retries safely, and orderByCode stays denied to everyone but the verified owner', async () => {
  expect(paid.id).toBeTruthy();
  // Replaying the same payment (a network retry) and paying again with a new key create no second payment.
  const retry = await paid.client.query(`mutation($id:ID!,$key:String!){simulateLocalPayment(orderId:$id,outcome:"success",idempotencyKey:$key){success receipt}}`, { id: paid.id, key: randomUUID() });
  expect(retry.simulateLocalPayment.success).toBe(true);
  expect(typeof retry.simulateLocalPayment.receipt).toBe('string');
  const settled = (await adminOrder(admin, paid.id)).payments.filter((payment: any) => payment.state === 'Settled');
  expect(settled).toHaveLength(1);
  // The guest's own session, a fresh session and a signed-in stranger all get nothing from orderByCode.
  const stranger = await verifiedCustomer(admin, 'stranger');
  for (const client of [paid.client, new ApiClient(), stranger.client]) {
    const denied = await client.raw(`query($code:String!){orderByCode(code:$code){${orderFields}}}`, { code: paid.code });
    expect(denied.errors?.length || !denied.data?.orderByCode).toBeTruthy();
  }
});

test('the order is viewable by receipt and by email, as a purpose-built DTO with no raw email', async () => {
  const viewer = new ApiClient();
  const byReceipt = await viewOrder(viewer, paid.code, { receipt: paid.receipt });
  expect(byReceipt.ok).toBe(true);
  expect(byReceipt.code).toBe('OK');
  const order = byReceipt.order;
  expect(order.code).toBe(paid.code);
  expect(order.state).toBe('PaymentSettled');
  expect(order.currencyCode).toBe('INR');
  expect(order.totalWithTax).toBe(order.subTotalWithTax + order.shippingWithTax);
  expect(order.lines).toHaveLength(1);
  expect(order.lines[0]).toMatchObject({ quantity: 1, linePriceWithTax: 120000 });
  expect(order.payments).toEqual([{ method: 'local-payment-simulator', state: 'Settled', amount: order.totalWithTax, simulation: true }]);
  expect(order.shippingAddress).toMatchObject({ fullName: testAddress.fullName, city: testAddress.city, countryCode: 'IN' });
  expect(order.canClaim).toBe(true);
  expect(order.community).toEqual({ eligible: true, accountRequired: true });
  expect(order.emailMasked).toBe(`${paid.email[0]}***@example.invalid`);
  // The one place the full contact appears is the claim block, which is exactly what registering the claim needs.
  expect(order.claim).toEqual({ emailAddress: paid.email, firstName: 'Maya', lastName: 'Guest' });
  expect(JSON.stringify({ ...order, claim: null })).not.toContain(paid.email);

  const byEmail = await viewOrder(viewer, paid.code, { email: paid.email });
  expect(byEmail.order.code).toBe(paid.code);
  expect((await viewOrder(viewer, paid.code, { email: `  ${paid.email.toUpperCase()}  ` })).ok).toBe(true);
  // A viewer lookup never mints a session: the viewer has no token afterwards.
  expect(viewer.token).toBeUndefined();
});

test('a wrong email, an unknown code, an unplaced order and bad receipts all look exactly the same', async () => {
  const viewer = new ApiClient();
  const unplaced = await fixture(3);
  const cartEmail = uniqueEmail('cart');
  const cart = await guestCheckout(new ApiClient(), unplaced.variant.id, cartEmail);
  const answers = [
    await viewOrder(viewer, paid.code, { email: 'someone.else@example.invalid' }),
    await viewOrder(viewer, 'ZZZZ0000ZZZZ0000', { email: paid.email }),
    await viewOrder(viewer, cart.code, { email: cartEmail }),
    await viewOrder(viewer, paid.code, {}),
    await viewOrder(viewer, paid.code, { receipt: 'not-a-receipt' }),
    await viewOrder(viewer, 'x\'; drop table "order"; --', { email: paid.email }),
    await viewOrder(viewer, 'a'.repeat(500), { email: paid.email }),
  ];
  for (const answer of answers) expect(answer).toEqual(NOT_FOUND);

  const [payload, signature] = paid.receipt.split('.');
  const flipped = `${payload}.${signature[0] === 'A' ? 'B' : 'A'}${signature.slice(1)}`;
  // Receipts are signed with a key derived from COOKIE_SECRET, so the test can mint genuine ones in the past or for another order.
  const secret = (await commerceEnv()).COOKIE_SECRET;
  const expired = mintReceipt(secret, paid.code, 60, Date.now() - 3_600_000);
  const otherCode = mintReceipt(secret, cart.code, RECEIPT_COOKIE_TTL_SECONDS);
  for (const receipt of [flipped, expired, otherCode, `${payload}.`, `${payload}x.${signature}`]) {
    expect(await viewOrder(viewer, paid.code, { receipt }), receipt.slice(0, 24)).toEqual(NOT_FOUND);
  }
  // Control: a receipt minted by the same means, for this order and not expired, does work.
  const fresh = mintReceipt(secret, paid.code, 3600);
  expect((await viewOrder(viewer, paid.code, { receipt: fresh })).ok).toBe(true);
});

test('the order lookup is throttled per code: the sixth email attempt is limited, receipts are not', async () => {
  const product = await fixture(3);
  const email = uniqueEmail('limit');
  const client = new ApiClient();
  const order = await guestCheckout(client, product.variant.id, email);
  const result = await simulatePayment(client, order.id, 'success');
  expect(result.success).toBe(true);
  const viewer = new ApiClient();
  for (let attempt = 1; attempt <= 5; attempt++) {
    expect(await viewOrder(viewer, order.code, { email: `wrong${attempt}@example.invalid` }), `attempt ${attempt}`).toEqual(NOT_FOUND);
  }
  const limited = await viewOrder(viewer, order.code, { email: `wrong6@example.invalid` });
  expect(limited).toMatchObject({ ok: false, code: 'RATE_LIMITED', order: null });
  // Even the right email waits out the window: guessing gains nothing from the lockout ending early.
  expect((await viewOrder(viewer, order.code, { email })).code).toBe('RATE_LIMITED');
  // Proofs that cannot be guessed are never throttled, and other orders are unaffected.
  expect((await viewOrder(viewer, order.code, { receipt: result.receipt })).ok).toBe(true);
  expect((await viewOrder(viewer, paid.code, { email: paid.email })).ok).toBe(true);
});

test('guest payments are attributed to the guest, not to a user, and never write an address book', async () => {
  const rows = await sql('SELECT "actorKind", "actorUserId", "actorCustomerId", action, detail FROM local_workflow_audit WHERE "orderId" = $1 ORDER BY id', [paid.id]);
  const settled = rows.find(row => row.action === 'LOCAL_PAYMENT_SETTLED');
  expect(settled).toBeTruthy();
  expect(settled!.actorKind).toBe('GUEST');
  expect(settled!.actorUserId).toBeNull();
  expect(String(settled!.actorCustomerId)).toBe(String(paid.customerId));
  expect(settled!.detail.actorKind).toBe('GUEST');
  const addresses = await sql('SELECT count(*)::int AS count FROM address WHERE "customerId" = $1', [paid.customerId]);
  expect(addresses[0].count, 'a guest Customer must not accumulate saved addresses').toBe(0);
  const customer = await sql('SELECT "userId" FROM customer WHERE id = $1', [paid.customerId]);
  expect(customer[0].userId).toBeNull();
});

test('a verified owner is still attributed as a USER and their address book is filled after payment', async () => {
  const product = await fixture(3);
  const owner = await verifiedCustomer(admin, 'owner');
  const order = await prepareOrder(owner.client, product.variant.id);
  const result = await simulatePayment(owner.client, order.id, 'success');
  expect(result.success, result.message).toBe(true);
  expect(typeof result.receipt).toBe('string');
  const row = (await sql('SELECT "actorKind", "actorUserId", "actorCustomerId" FROM local_workflow_audit WHERE "orderId" = $1 AND action = $2', [order.id, 'LOCAL_PAYMENT_SETTLED']))[0];
  expect(row.actorKind).toBe('USER');
  expect(row.actorUserId).not.toBeNull();
  expect(row.actorCustomerId).toBeNull();
  const me = await owner.client.query('{activeCustomer{addresses{id city defaultShippingAddress}}}');
  expect(me.activeCustomer.addresses.length).toBeGreaterThanOrEqual(1);
  // The owner sees the same order with no proof at all, because their verified session is the proof.
  const view = await viewOrder(owner.client, order.code);
  expect(view.ok).toBe(true);
  expect(view.order.canClaim).toBe(false);
  expect(view.order.claim).toBeNull();
  expect((await readOrder(owner.client, order.code)).state).toBe('PaymentSettled');
});

test('a foreign session cannot pay for, or start a payment session on, somebody else\'s cart', async () => {
  const product = await fixture(4);
  const victim = new ApiClient();
  const order = await guestCheckout(victim, product.variant.id, uniqueEmail('victim'));
  const intruders = [new ApiClient(), (await verifiedCustomer(admin, 'intruder')).client];
  // The intruder has a cart of their own, so their session exists and has an active order that is not this one.
  await intruders[0].query(`mutation($id:ID!){addItemToOrder(productVariantId:$id,quantity:1){__typename}}`, { id: product.variant.id });
  for (const intruder of intruders) {
    const payment = await intruder.raw(`mutation($id:ID!,$key:String!){simulateLocalPayment(orderId:$id,outcome:"success",idempotencyKey:$key){success}}`, { id: order.id, key: randomUUID() });
    expect(payment.errors?.length || payment.data?.simulateLocalPayment?.success === false).toBeTruthy();
    if ((await paymentConfig()).mode !== 'simulator') {
      const session = await intruder.query(`mutation($id:ID!){createRazorpayOrder(orderId:$id){ok code session{razorpayOrderId}}}`, { id: order.id });
      expect(session.createRazorpayOrder).toMatchObject({ ok: false, code: 'NOT_AUTHORIZED', session: null });
    }
  }
  expect((await adminOrder(admin, order.id)).state).toBe('AddingItems');
  // The victim can still pay: nothing the intruders tried changed the order.
  expect((await simulatePayment(victim, order.id, 'success')).success).toBe(true);
});

test('a guest needs a contact email, and the email of a registered customer is refused (or asks to sign in)', async () => {
  const product = await fixture(4);
  // No contact email: the checkout guard and the actor rule both refuse the payment.
  const noEmail = new ApiClient();
  const bare = await prepareOrder(noEmail, product.variant.id);
  const refused = await noEmail.raw(`mutation($id:ID!,$key:String!){simulateLocalPayment(orderId:$id,outcome:"success",idempotencyKey:$key){success}}`, { id: bare.id, key: randomUUID() });
  expect(refused.errors?.length || refused.data?.simulateLocalPayment?.success === false).toBeTruthy();
  expect((await adminOrder(admin, bare.id)).state).toBe('AddingItems');

  // EmailAddressConflictError: the email belongs to a registered customer.
  const registered = await verifiedCustomer(admin, 'registered');
  const guest = new ApiClient();
  await guest.query(`mutation($id:ID!){addItemToOrder(productVariantId:$id,quantity:1){__typename}}`, { id: product.variant.id });
  const conflict = await setGuestCustomer(guest, registered.email);
  expect(conflict.__typename).toBe('EmailAddressConflictError');

  // AlreadyLoggedInError: a signed-in shopper uses their account, not guest contact details.
  await registered.client.query(`mutation($id:ID!){addItemToOrder(productVariantId:$id,quantity:1){__typename}}`, { id: product.variant.id });
  const signedIn = await setGuestCustomer(registered.client, uniqueEmail('other'));
  expect(signedIn.__typename).toBe('AlreadyLoggedInError');
});

test('claiming: register without a password and with the order\'s names, set the password at verification, and the guest order appears in history', async () => {
  const claimant = new ApiClient();
  const registered = await claimant.query('mutation($input:RegisterCustomerInput!){registerCustomerAccount(input:$input){__typename ... on Success{success} ... on ErrorResult{errorCode message}}}', {
    input: { emailAddress: paid.email, firstName: 'Maya', lastName: 'Guest' },
  });
  expect(registered.registerCustomerAccount.__typename, JSON.stringify(registered)).toBe('Success');
  // The names were re-sent, so registering did not blank the guest Customer's names.
  const names = await sql('SELECT "firstName", "lastName" FROM customer WHERE id = $1', [paid.customerId]);
  expect(names[0]).toEqual({ firstName: 'Maya', lastName: 'Guest' });
  const url = await messageUrl(admin, paid.email, '/account/verify');
  const token = new URL(url).searchParams.get('token')!;
  // Without a password at verification the account would have none: the policy refuses a weak or missing one.
  const verified = await claimant.query('mutation($token:String!,$password:String!){verifyCustomerAccount(token:$token,password:$password){__typename ... on CurrentUser{id} ... on ErrorResult{errorCode message}}}', { token, password: customerPassword });
  expect(verified.verifyCustomerAccount.__typename, JSON.stringify(verified)).toBe('CurrentUser');
  const history = await claimant.query('{activeCustomer{firstName lastName emailAddress orders(options:{take:50}){items{code state}}}}');
  expect(history.activeCustomer.orders.items.map((item: any) => item.code)).toContain(paid.code);
  expect(history.activeCustomer.firstName).toBe('Maya');
  // Now the verified owner is the owner, and the claim is no longer offered.
  expect((await readOrder(claimant, paid.code)).state).toBe('PaymentSettled');
  const view = await viewOrder(claimant, paid.code);
  expect(view.order.canClaim).toBe(false);
  expect(view.order.claim, 'the order of an account holder never carries claim details').toBeNull();
  // The earlier receipt keeps working for the browser that holds it.
  expect((await viewOrder(new ApiClient(), paid.code, { receipt: paid.receipt })).ok).toBe(true);
  // The order's customer is now a registered, verified account.
  const customer = await sql('SELECT u.verified FROM customer c JOIN "user" u ON u.id = c."userId" WHERE c.id = $1', [paid.customerId]);
  expect(customer[0].verified).toBe(true);
});

test('why the claim registers without a password: a password set at registration cannot be replaced at verification', async () => {
  const email = uniqueEmail('prehijack');
  const client = new ApiClient();
  await client.query('mutation($input:RegisterCustomerInput!){registerCustomerAccount(input:$input){__typename}}', { input: { emailAddress: email, firstName: 'Pre', lastName: 'Hijack', password: customerPassword } });
  const token = new URL(await messageUrl(admin, email, '/account/verify')).searchParams.get('token')!;
  const result = await client.query('mutation($token:String!,$password:String!){verifyCustomerAccount(token:$token,password:$password){__typename ... on ErrorResult{errorCode}}}', { token, password: `${customerPassword}-different` });
  // Whoever registered first (possibly not the mailbox owner) keeps their password. The storefront verify page must
  // therefore fail closed on this error and send the shopper to reset their password instead.
  expect(result.verifyCustomerAccount.__typename).toBe('PasswordAlreadySetError');
});

test('guest order confirmation mail is queued once, links to the order and carries a working receipt', async () => {
  const mails = await waitForMessages(admin, paid.email, 'order-confirmation', 1);
  expect(mails).toHaveLength(1);
  const link = new URL(mails[0].url);
  expect(link.origin).toBe('http://127.0.0.1:3000');
  expect(link.pathname).toBe(`/order/${paid.code}`);
  const receipt = link.searchParams.get('t')!;
  expect(receipt).toBeTruthy();
  expect((await viewOrder(new ApiClient(), paid.code, { receipt })).ok).toBe(true);
  expect(mails[0].subject).toContain(paid.code);
  // Replaying the payment did not send another one.
  expect((await messagesFor(admin, paid.email)).filter(message => message.kind === 'order-confirmation')).toHaveLength(1);
});

test('the Razorpay entry points follow the payment mode, and the simulator never depends on it', async () => {
  const config = await paymentConfig();
  const product = await fixture(3);
  const client = new ApiClient();
  const order = await guestCheckout(client, product.variant.id, uniqueEmail('mode'));
  const session = await createRazorpaySession(client, order.id);
  const confirmed = await confirmRazorpay(client, { orderCode: order.code, razorpayOrderId: 'order_ABCdef1234567', razorpayPaymentId: 'pay_ABCdef1234567', razorpaySignature: 'a'.repeat(64) });
  const webhook = await fetch('http://127.0.0.1:3001/payments/razorpay/webhook', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{"event":"payment.captured"}' });
  if (config.mode === 'simulator') {
    expect(config).toMatchObject({ razorpayKeyId: null, mockOrigin: null, simulatorEnabled: true });
    expect(session).toMatchObject({ ok: false, code: 'MODE_DISABLED', session: null });
    expect(confirmed).toMatchObject({ ok: false, code: 'MODE_DISABLED', status: null, receipt: null, order: null });
    expect(webhook.status, 'the webhook route does not exist without a gateway').toBe(404);
  } else {
    expect(config.razorpayKeyId).toMatch(/^rzp_test_/);
    expect(session.ok).toBe(true);
    expect(confirmed).toMatchObject({ ok: false, code: 'INVALID_SIGNATURE' });
    expect(webhook.status, 'unsigned webhooks are refused').toBe(400);
  }
  // Whatever the mode, the simulator pays the same cart.
  expect((await simulatePayment(client, order.id, 'success')).success).toBe(true);
});
