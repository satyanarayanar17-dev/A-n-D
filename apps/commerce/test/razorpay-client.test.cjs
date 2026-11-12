const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
require('ts-node/register/transpile-only');
const { RazorpayClient, RazorpayApiError } = require('../src/plugins/razorpay/client');
const { verifyPaymentSignature, verifyWebhookSignature } = require('../src/plugins/razorpay/signature');
const { deriveMockRazorpayCredentials } = require('../src/environment');

const credentials = { keyId: 'rzp_test_ABCdef123456', keySecret: 'mock-key-secret-0123456789abcdef', webhookSecret: 'mock-webhook-secret-0123456789ab' };
let mock; let sink; let client; let control; let mockModule;
const deliveries = [];

async function pay(orderId, query = {}) {
  const params = new URLSearchParams({ orderId, ...query });
  const response = await fetch(`${control}/__mock/pay?${params}`);
  return response.json();
}
async function post(path, body = {}) {
  const response = await fetch(`${control}${path}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  return response.json();
}

before(async () => {
  mockModule = await import('../../../tools/mock-razorpay.mjs');
  sink = http.createServer((request, response) => {
    const chunks = [];
    request.on('data', chunk => chunks.push(chunk));
    request.on('end', () => { deliveries.push({ headers: request.headers, body: Buffer.concat(chunks) }); response.writeHead(200).end('{}'); });
  });
  await new Promise(resolve => sink.listen(0, '127.0.0.1', resolve));
  mock = mockModule.createMock({ ...credentials, port: 0, webhookUrl: `http://127.0.0.1:${sink.address().port}/hook` });
  await mock.listen(0);
  control = mock.baseUrl.replace('/v1', '');
  client = new RazorpayClient({ keyId: credentials.keyId, keySecret: credentials.keySecret, apiBase: mock.baseUrl });
});
after(async () => { await mock.close(); await new Promise(resolve => sink.close(resolve)); });

test('the mock and the application derive identical credentials from COOKIE_SECRET', () => {
  for (const secret of ['TEST_ONLY_COOKIE_SECRET_NEVER_USED_BY_A_SERVER', 'a-completely-different-secret-value-12345']) {
    assert.deepEqual(mockModule.deriveMockCredentials(secret), deriveMockRazorpayCredentials(secret));
  }
});

test('orders: created with Razorpay-shaped fields, fetched back, and validated like the real API', async () => {
  const order = await client.createOrder({ amount: 204900, currency: 'INR', receipt: 'ad-ABCD1234-test', notes: { orderCode: 'ABCD1234' } });
  assert.match(order.id, /^order_[A-Za-z0-9]{14}$/);
  assert.deepEqual([order.amount, order.currency, order.status, order.amount_paid], [204900, 'INR', 'created', 0]);
  assert.equal((await client.fetchOrder(order.id)).receipt, 'ad-ABCD1234-test');
  for (const bad of [{ amount: 50, currency: 'INR', receipt: 'x' }, { amount: 1000, currency: 'USD', receipt: 'x' }, { amount: 1000.5, currency: 'INR', receipt: 'x' }, { amount: 1000, currency: 'INR', receipt: 'r'.repeat(41) }]) {
    await assert.rejects(client.createOrder(bad), error => error instanceof RazorpayApiError && error.status === 400 && error.transient === false);
  }
});

test('authentication: a wrong key secret is a permanent 401, never retried as transient', async () => {
  const wrong = new RazorpayClient({ keyId: credentials.keyId, keySecret: 'not-the-secret-0123456789abcdef', apiBase: mock.baseUrl });
  await assert.rejects(wrong.createOrder({ amount: 1000, currency: 'INR', receipt: 'x' }), error => error instanceof RazorpayApiError && error.status === 401 && !error.transient);
  const unauthenticated = await fetch(`${mock.baseUrl}/orders`, { method: 'POST', body: '{}' });
  assert.equal(unauthenticated.status, 401);
});

test('a successful payment is captured, listed under its order, signed for the browser and announced by webhook', async () => {
  deliveries.length = 0;
  const order = await client.createOrder({ amount: 199900, currency: 'INR', receipt: 'pay-success' });
  const result = await pay(order.id, { outcome: 'success', deliver: 'both' });
  assert.equal(result.ok, true);
  const payment = await client.fetchPayment(result.razorpay_payment_id);
  assert.deepEqual([payment.status, payment.order_id, payment.amount, payment.currency, payment.captured], ['captured', order.id, 199900, 'INR', true]);
  assert.deepEqual((await client.fetchOrderPayments(order.id)).map(item => item.id), [payment.id]);
  assert.equal((await client.fetchOrder(order.id)).status, 'paid');
  assert.equal(verifyPaymentSignature(credentials.keySecret, order.id, payment.id, result.razorpay_signature), true);
  assert.deepEqual(deliveries.map(entry => JSON.parse(entry.body.toString()).event), ['payment.captured', 'order.paid']);
  for (const entry of deliveries) {
    assert.equal(verifyWebhookSignature(credentials.webhookSecret, entry.body, entry.headers['x-razorpay-signature']), true, 'signed over the raw bytes');
    assert.match(entry.headers['x-razorpay-event-id'], /^evt_[A-Za-z0-9]{14}$/);
  }
  assert.notEqual(deliveries[0].headers['x-razorpay-event-id'], deliveries[1].headers['x-razorpay-event-id']);
});

test('delivery modes control exactly which channels carry the result', async () => {
  const order = await client.createOrder({ amount: 100000, currency: 'INR', receipt: 'modes' });
  const run = async deliver => { deliveries.length = 0; const result = await pay(order.id, { outcome: 'success', deliver }); return { result, hooks: [...deliveries] }; };

  const clientOnly = await run('client');
  assert.equal(clientOnly.hooks.length, 0);
  assert.equal(verifyPaymentSignature(credentials.keySecret, order.id, clientOnly.result.razorpay_payment_id, clientOnly.result.razorpay_signature), true);

  const webhookOnly = await run('webhook');
  assert.equal(webhookOnly.result.razorpay_signature, null, 'the browser callback never happened');
  assert.equal(webhookOnly.hooks.length, 2);

  const duplicate = await run('duplicate');
  const ids = duplicate.hooks.map(entry => entry.headers['x-razorpay-event-id']);
  assert.equal(duplicate.hooks.length, 4);
  assert.equal(ids[0], ids[1], 'the same event is delivered twice with one id');
  assert.equal(ids[2], ids[3]);
  assert.notEqual(ids[0], ids[2], 'the two different events have different ids');
  assert.deepEqual(duplicate.hooks[0].body, duplicate.hooks[1].body);

  const tampered = await run('tamper');
  assert.equal(verifyPaymentSignature(credentials.keySecret, order.id, tampered.result.razorpay_payment_id, tampered.result.razorpay_signature), false);
  assert.ok(tampered.hooks.length >= 1);
  for (const entry of tampered.hooks) assert.equal(verifyWebhookSignature(credentials.webhookSecret, entry.body, entry.headers['x-razorpay-signature']), false);

  const none = await run('none');
  assert.equal(none.hooks.length, 0);
  assert.equal(none.result.razorpay_signature, null);
  assert.equal((await client.fetchPayment(none.result.razorpay_payment_id)).status, 'captured', 'the payment still exists at the gateway for reconcile to find');
});

test('a declined payment is failed, unsigned and announced as payment.failed', async () => {
  deliveries.length = 0;
  const order = await client.createOrder({ amount: 100000, currency: 'INR', receipt: 'decline' });
  const result = await pay(order.id, { outcome: 'failed', deliver: 'both' });
  const payment = await client.fetchPayment(result.razorpay_payment_id);
  assert.equal(payment.status, 'failed');
  assert.ok(payment.error_code);
  assert.equal(result.razorpay_signature, null);
  assert.deepEqual(deliveries.map(entry => JSON.parse(entry.body.toString()).event), ['payment.failed']);
  assert.equal((await client.fetchOrder(order.id)).status, 'attempted', 'the order stays open for another attempt');
});

test('an authorized payment must be captured with the exact amount, once', async () => {
  const order = await client.createOrder({ amount: 150000, currency: 'INR', receipt: 'auth' });
  const result = await pay(order.id, { outcome: 'authorized', deliver: 'client' });
  assert.equal((await client.fetchPayment(result.razorpay_payment_id)).status, 'authorized');
  await assert.rejects(client.capturePayment(result.razorpay_payment_id, 1, 'INR'), error => error instanceof RazorpayApiError && error.status === 400);
  const captured = await client.capturePayment(result.razorpay_payment_id, 150000, 'INR');
  assert.equal(captured.status, 'captured');
  await assert.rejects(client.capturePayment(result.razorpay_payment_id, 150000, 'INR'), error => error instanceof RazorpayApiError && !error.transient);
});

test('refunds are bounded by what was captured and reconcilable by receipt', async () => {
  const order = await client.createOrder({ amount: 200000, currency: 'INR', receipt: 'refund' });
  const { razorpay_payment_id: id } = await pay(order.id, { outcome: 'success', deliver: 'client' });
  const first = await client.refundPayment(id, { amount: 150000, speed: 'normal', receipt: 'ad-rf-first' });
  assert.deepEqual([first.status, first.amount, first.payment_id], ['processed', 150000, id]);
  await assert.rejects(client.refundPayment(id, { amount: 50001, speed: 'normal', receipt: 'ad-rf-too-much' }), error => error instanceof RazorpayApiError && error.status === 400);
  const rest = await client.refundPayment(id, { amount: 50000, speed: 'normal', receipt: 'ad-rf-rest' });
  assert.equal(rest.status, 'processed');
  assert.equal((await client.fetchPayment(id)).status, 'refunded');
  await assert.rejects(client.refundPayment(id, { amount: 100, speed: 'normal', receipt: 'ad-rf-after' }), error => error instanceof RazorpayApiError && !error.transient);
  const listed = await client.fetchPaymentRefunds(id);
  assert.deepEqual(listed.map(refund => refund.receipt).sort(), ['ad-rf-first', 'ad-rf-rest']);
  assert.equal((await client.fetchRefund(first.id)).amount, 150000);
});

test('pending refunds complete later and announce refund.processed / refund.failed', async () => {
  await post('/__mock/config', { refundMode: 'pending' });
  try {
    const order = await client.createOrder({ amount: 100000, currency: 'INR', receipt: 'pending-refund' });
    const { razorpay_payment_id: id } = await pay(order.id, { outcome: 'success', deliver: 'client' });
    const first = await client.refundPayment(id, { amount: 40000, speed: 'normal', receipt: 'ad-rf-p1' });
    const second = await client.refundPayment(id, { amount: 60000, speed: 'normal', receipt: 'ad-rf-p2' });
    assert.deepEqual([first.status, second.status], ['pending', 'pending']);
    deliveries.length = 0;
    const done = await post(`/__mock/refunds/${first.id}/process`);
    assert.equal(done.refund.status, 'processed');
    const failed = await post(`/__mock/refunds/${second.id}/fail`);
    assert.equal(failed.refund.status, 'failed');
    assert.deepEqual(deliveries.map(entry => JSON.parse(entry.body.toString()).event), ['refund.processed', 'refund.failed']);
    assert.equal((await post(`/__mock/refunds/${first.id}/process`)).error, 'Refund is already processed');
    assert.equal((await client.fetchPayment(id)).amount_refunded, 40000, 'a failed refund returns nothing');
  } finally { await post('/__mock/config', { refundMode: 'processed' }); }
});

test('a stored webhook can be replayed with the same event id and a valid signature', async () => {
  deliveries.length = 0;
  const order = await client.createOrder({ amount: 100000, currency: 'INR', receipt: 'replay' });
  await pay(order.id, { outcome: 'success', deliver: 'webhook' });
  const original = deliveries[0];
  const eventId = original.headers['x-razorpay-event-id'];
  const replay = await post(`/__mock/replay?eventId=${eventId}`);
  assert.equal(replay.ok, true);
  assert.equal(deliveries.length, 3);
  assert.equal(deliveries[2].headers['x-razorpay-event-id'], eventId);
  assert.deepEqual(deliveries[2].body, original.body);
  assert.equal(verifyWebhookSignature(credentials.webhookSecret, deliveries[2].body, deliveries[2].headers['x-razorpay-signature']), true);
});

test('only GET requests are retried; a POST that may have happened is never repeated', async () => {
  const calls = [];
  const flaky = status => async (url, init) => { calls.push(init.method); return new Response(JSON.stringify({ error: { description: 'unavailable' } }), { status }); };
  const settings = { keyId: credentials.keyId, keySecret: credentials.keySecret, apiBase: 'http://127.0.0.1:1/v1' };
  await assert.rejects(new RazorpayClient(settings, flaky(503)).fetchPayment('pay_ABCdef1234567'), error => error.transient === true && error.status === 503);
  assert.deepEqual(calls, ['GET', 'GET', 'GET']);
  calls.length = 0;
  await assert.rejects(new RazorpayClient(settings, flaky(500)).createOrder({ amount: 1000, currency: 'INR', receipt: 'x' }), error => error.transient === true);
  assert.deepEqual(calls, ['POST']);
  calls.length = 0;
  const unreachable = async (url, init) => { calls.push(init.method); throw new TypeError('fetch failed'); };
  await assert.rejects(new RazorpayClient(settings, unreachable).fetchOrder('order_ABCdef1234567'), error => error instanceof RazorpayApiError && error.transient && error.status === null);
  assert.equal(calls.length, 3);
  calls.length = 0;
  await assert.rejects(new RazorpayClient(settings, unreachable).refundPayment('pay_ABCdef1234567', { amount: 100, speed: 'normal', receipt: 'x' }), error => error.transient);
  assert.equal(calls.length, 1);
  calls.length = 0;
  let attempts = 0;
  const recovers = async () => { attempts++; return attempts < 3 ? new Response('{}', { status: 502 }) : new Response(JSON.stringify({ id: 'pay_ABCdef1234567', status: 'captured' }), { status: 200 }); };
  assert.equal((await new RazorpayClient(settings, recovers).fetchPayment('pay_ABCdef1234567')).status, 'captured');
  assert.equal(attempts, 3);
});

test('requests carry Basic auth and a timeout, and never follow redirects', async () => {
  let seen;
  const spy = async (url, init) => { seen = { url, init }; return new Response('{"id":"order_ABCdef1234567"}', { status: 200 }); };
  const settings = { keyId: credentials.keyId, keySecret: credentials.keySecret, apiBase: 'http://127.0.0.1:3003/v1' };
  await new RazorpayClient(settings, spy).fetchOrder('order_ABCdef1234567');
  assert.equal(seen.url, 'http://127.0.0.1:3003/v1/orders/order_ABCdef1234567');
  assert.equal(seen.init.headers.Authorization, `Basic ${Buffer.from(`${credentials.keyId}:${credentials.keySecret}`).toString('base64')}`);
  assert.equal(seen.init.redirect, 'error');
  assert.ok(seen.init.signal instanceof AbortSignal);
});

test('malformed gateway ids are refused before any request is made', async () => {
  let calls = 0;
  const spy = async () => { calls++; return new Response('{}'); };
  const guarded = new RazorpayClient({ keyId: credentials.keyId, keySecret: credentials.keySecret, apiBase: 'http://127.0.0.1:3003/v1' }, spy);
  const refused = operation => assert.rejects(async () => operation(), RazorpayApiError);
  for (const bad of ['', 'pay_', '../orders', 'pay_a/../b', 'order_ABCdef1234567']) {
    await refused(() => guarded.fetchPayment(bad));
    await refused(() => guarded.capturePayment(bad, 100, 'INR'));
    await refused(() => guarded.refundPayment(bad, { amount: 100, speed: 'normal', receipt: 'x' }));
    await refused(() => guarded.fetchPaymentRefunds(bad));
  }
  for (const bad of ['', 'order_', 'pay_ABCdef1234567', 'order_x/../y']) {
    await refused(() => guarded.fetchOrder(bad));
    await refused(() => guarded.fetchOrderPayments(bad));
  }
  await refused(() => guarded.fetchRefund('pay_ABCdef1234567'));
  assert.equal(calls, 0);
});
