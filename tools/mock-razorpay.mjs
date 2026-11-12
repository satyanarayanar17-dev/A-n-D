// Local Razorpay mock for development and tests. It listens on 127.0.0.1 only (default :3003) and implements just
// what the commerce app uses of Razorpay's v1 API, with Basic auth and Razorpay-shaped payloads and webhooks:
//   POST /v1/orders  GET /v1/orders/:id  GET /v1/orders/:id/payments  GET /v1/payments/:id
//   POST /v1/payments/:id/capture  POST /v1/payments/:id/refund  GET /v1/payments/:id/refunds  GET /v1/refunds/:id
// Control endpoints (the "customer" and the gateway's behaviour):
//   GET|POST /__mock/health
//   GET|POST /__mock/pay?orderId=order_x&outcome=success|failed|authorized&deliver=client|webhook|both|duplicate|tamper|none[&method=card|upi]
//   GET|POST /__mock/replay?eventId=...      re-deliver a stored webhook (same event id, valid signature)
//   GET|POST /__mock/refunds/:id/process|fail   complete or fail a pending refund and deliver its webhook
//   GET|POST /__mock/config?refundMode=processed|pending
// No money moves and nothing leaves this machine. Run: node tools/mock-razorpay.mjs
import http from 'node:http';
import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';
const token = length => [...randomBytes(length)].map(byte => ALPHABET[byte % ALPHABET.length]).join('');
const hex = (secret, message) => createHmac('sha256', secret).update(message).digest('hex');
const nowSeconds = () => Math.floor(Date.now() / 1000);

/** Identical to deriveMockRazorpayCredentials in apps/commerce/src/environment.ts (a unit test keeps them equal). */
export function deriveMockCredentials(cookieSecret) {
  const derive = label => createHmac('sha256', cookieSecret).update(`ad-mock-razorpay:${label}`).digest('hex');
  return { keyId: `rzp_test_${derive('key-id').slice(0, 14)}`, keySecret: derive('key-secret').slice(0, 32), webhookSecret: derive('webhook-secret').slice(0, 32) };
}

/** Credentials from apps/commerce/.env (RAZORPAY_*), falling back to the COOKIE_SECRET derivation. Never printed. */
export async function loadCredentials(envPath = path.join(here, '../apps/commerce/.env')) {
  const env = Object.fromEntries((await readFile(envPath, 'utf8')).split(/\r?\n/).filter(line => /^[A-Z][A-Z0-9_]*=/.test(line)).map(line => {
    const at = line.indexOf('='); return [line.slice(0, at), line.slice(at + 1).replace(/^['"]|['"]$/g, '')];
  }));
  if (!env.COOKIE_SECRET && !(env.RAZORPAY_KEY_ID && env.RAZORPAY_KEY_SECRET && env.RAZORPAY_WEBHOOK_SECRET)) throw new Error('apps/commerce/.env needs COOKIE_SECRET or the RAZORPAY_* settings.');
  const derived = env.COOKIE_SECRET ? deriveMockCredentials(env.COOKIE_SECRET) : {};
  return {
    keyId: env.RAZORPAY_KEY_ID || derived.keyId,
    keySecret: env.RAZORPAY_KEY_SECRET || derived.keySecret,
    webhookSecret: env.RAZORPAY_WEBHOOK_SECRET || derived.webhookSecret,
  };
}

const razorpayError = (status, description, code = 'BAD_REQUEST_ERROR') => ({ status, body: { error: { code, description, source: 'NA', step: 'NA', reason: 'NA', metadata: {} } } });

export function createMock({ keyId, keySecret, webhookSecret, webhookUrl = 'http://127.0.0.1:3001/payments/razorpay/webhook', host = '127.0.0.1', port = 3003 } = {}) {
  if (!keyId || !keySecret || !webhookSecret) throw new Error('createMock needs keyId, keySecret and webhookSecret.');
  const state = { orders: new Map(), payments: new Map(), refunds: new Map(), events: new Map(), config: { refundMode: 'processed' }, deliveries: [] };
  const expectedAuth = `Basic ${Buffer.from(`${keyId}:${keySecret}`).toString('base64')}`;

  const authorized = request => {
    const given = Buffer.from(String(request.headers.authorization ?? '')); const expected = Buffer.from(expectedAuth);
    return given.length === expected.length && timingSafeEqual(given, expected);
  };
  const paymentView = payment => ({
    id: payment.id, entity: 'payment', amount: payment.amount, currency: payment.currency, status: payment.status, order_id: payment.order_id,
    method: payment.method, captured: payment.status === 'captured' || payment.status === 'refunded' || payment.amount_refunded > 0, amount_refunded: payment.amount_refunded,
    refund_status: payment.amount_refunded === 0 ? null : payment.amount_refunded === payment.amount ? 'full' : 'partial',
    email: 'mock.payer@example.invalid', contact: '+910000000000', description: 'Local mock payment', notes: {},
    error_code: payment.error_code ?? null, error_description: payment.error_description ?? null, created_at: payment.created_at,
  });
  const orderView = order => ({ id: order.id, entity: 'order', amount: order.amount, amount_paid: order.amount_paid, amount_due: order.amount - order.amount_paid, currency: order.currency, receipt: order.receipt, status: order.status, attempts: order.attempts, notes: order.notes, created_at: order.created_at });
  const refundView = refund => ({ id: refund.id, entity: 'refund', amount: refund.amount, currency: refund.currency, payment_id: refund.payment_id, receipt: refund.receipt, notes: refund.notes, status: refund.status, speed_requested: refund.speed, speed_processed: refund.speed, created_at: refund.created_at });

  /** Builds, stores and (optionally) delivers one webhook. `tamper` signs it with the wrong secret. */
  async function emit(event, entities, { deliver = true, tamper = false, times = 1 } = {}) {
    const eventId = `evt_${token(14)}`;
    const body = JSON.stringify({
      entity: 'event', account_id: 'acc_mockaccount001', event, contains: Object.keys(entities),
      payload: Object.fromEntries(Object.entries(entities).map(([name, entity]) => [name, { entity }])), created_at: nowSeconds(),
    });
    state.events.set(eventId, { event, body });
    const outcomes = [];
    if (deliver) for (let attempt = 0; attempt < times; attempt++) outcomes.push(await send(eventId, body, tamper));
    return { event, eventId, delivered: outcomes };
  }
  async function send(eventId, body, tamper = false) {
    const signature = hex(tamper ? `${webhookSecret}-tampered` : webhookSecret, body);
    try {
      const response = await fetch(webhookUrl, { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Razorpay-Signature': signature, 'X-Razorpay-Event-Id': eventId }, body, signal: AbortSignal.timeout(20_000) });
      const result = { status: response.status };
      state.deliveries.push({ eventId, ...result, at: nowSeconds() });
      state.deliveries.splice(0, Math.max(0, state.deliveries.length - 200));
      return result;
    } catch (error) {
      const result = { status: 0, error: error instanceof Error ? error.message : 'delivery failed' };
      state.deliveries.push({ eventId, ...result, at: nowSeconds() });
      return result;
    }
  }

  function createRefund(payment, { amount, speed = 'normal', receipt = null, notes = {} }) {
    const refund = { id: `rfnd_${token(14)}`, payment_id: payment.id, amount, currency: payment.currency, receipt, notes, speed, status: state.config.refundMode === 'pending' ? 'pending' : 'processed', created_at: nowSeconds() };
    state.refunds.set(refund.id, refund);
    if (refund.status === 'processed') applyRefund(payment, refund);
    return refund;
  }
  function applyRefund(payment, refund) {
    payment.amount_refunded += refund.amount;
    payment.status = payment.amount_refunded >= payment.amount ? 'refunded' : 'captured';
  }

  // ------------------------------------------------------------- the REST API (what commerce calls)
  async function api(request, url, body) {
    const segments = url.pathname.replace(/^\/v1\//, '').split('/').filter(Boolean);
    const [resource, id, sub] = segments;
    const method = request.method;
    if (resource === 'orders' && !id && method === 'POST') {
      if (!Number.isSafeInteger(body.amount) || body.amount < 100) return razorpayError(400, 'Order amount less than minimum amount allowed');
      if (body.currency !== 'INR') return razorpayError(400, 'The currency is not supported');
      if (body.receipt !== undefined && (typeof body.receipt !== 'string' || body.receipt.length > 40)) return razorpayError(400, 'receipt: the length must be no more than 40.');
      const order = { id: `order_${token(14)}`, amount: body.amount, amount_paid: 0, currency: body.currency, receipt: body.receipt ?? null, status: 'created', attempts: 0, notes: body.notes ?? {}, created_at: nowSeconds() };
      state.orders.set(order.id, order);
      return { status: 200, body: orderView(order) };
    }
    if (resource === 'orders' && id && state.orders.has(id)) {
      const order = state.orders.get(id);
      if (!sub && method === 'GET') return { status: 200, body: orderView(order) };
      if (sub === 'payments' && method === 'GET') {
        const items = [...state.payments.values()].filter(payment => payment.order_id === id).map(paymentView);
        return { status: 200, body: { entity: 'collection', count: items.length, items } };
      }
    }
    if (resource === 'payments' && id && state.payments.has(id)) {
      const payment = state.payments.get(id);
      if (!sub && method === 'GET') return { status: 200, body: paymentView(payment) };
      if (sub === 'capture' && method === 'POST') {
        if (payment.status !== 'authorized') return razorpayError(400, 'This payment has already been captured');
        if (body.amount !== payment.amount || body.currency !== payment.currency) return razorpayError(400, 'Capture amount must be equal to the amount authorized');
        payment.status = 'captured';
        const order = state.orders.get(payment.order_id); order.amount_paid = payment.amount; order.status = 'paid';
        if (payment.webhooks) { await emit('payment.captured', { payment: paymentView(payment) }); await emit('order.paid', { payment: paymentView(payment), order: orderView(order) }); }
        return { status: 200, body: paymentView(payment) };
      }
      if (sub === 'refund' && method === 'POST') {
        if (payment.status !== 'captured') return razorpayError(400, payment.status === 'refunded' ? 'The payment has been fully refunded already' : 'The payment has not been captured');
        if (!Number.isSafeInteger(body.amount) || body.amount < 100 || body.amount > payment.amount - payment.amount_refunded) return razorpayError(400, 'The refund amount provided is greater than the amount captured');
        const refund = createRefund(payment, body);
        if (refund.status === 'processed' && payment.webhooks) await emit('refund.processed', { refund: refundView(refund), payment: paymentView(payment) });
        return { status: 200, body: refundView(refund) };
      }
      if (sub === 'refunds' && method === 'GET') {
        const items = [...state.refunds.values()].filter(refund => refund.payment_id === id).map(refundView);
        return { status: 200, body: { entity: 'collection', count: items.length, items } };
      }
    }
    if (resource === 'refunds' && id && state.refunds.has(id) && method === 'GET') return { status: 200, body: refundView(state.refunds.get(id)) };
    return razorpayError(404, 'The requested URL was not found on the server.', 'BAD_REQUEST_ERROR');
  }

  // ------------------------------------------------------------- control endpoints (the customer and the gateway's mood)
  async function control(request, url, body) {
    const params = Object.fromEntries(url.searchParams);
    const all = { ...params, ...body };
    const action = url.pathname.replace(/^\/__mock\//, '');
    if (action === 'health') {
      return { status: 200, body: { ok: true, mock: 'razorpay', mode: 'razorpay-mock', orders: state.orders.size, payments: state.payments.size, refunds: state.refunds.size, config: state.config, deliveries: state.deliveries.slice(-20) } };
    }
    if (action === 'config') {
      if (all.refundMode !== undefined) { if (!['processed', 'pending'].includes(all.refundMode)) return { status: 400, body: { ok: false, error: 'refundMode must be processed or pending' } }; state.config.refundMode = all.refundMode; }
      return { status: 200, body: { ok: true, config: state.config } };
    }
    if (action === 'pay') {
      const order = state.orders.get(String(all.orderId ?? ''));
      if (!order) return { status: 404, body: { ok: false, error: 'Unknown orderId' } };
      const outcome = all.outcome ?? 'success'; const deliver = all.deliver ?? 'both';
      if (!['success', 'failed', 'authorized'].includes(outcome)) return { status: 400, body: { ok: false, error: 'outcome must be success, failed or authorized' } };
      if (!['client', 'webhook', 'both', 'duplicate', 'tamper', 'none'].includes(deliver)) return { status: 400, body: { ok: false, error: 'deliver must be client, webhook, both, duplicate, tamper or none' } };
      const payment = { id: `pay_${token(14)}`, order_id: order.id, amount: order.amount, currency: order.currency, method: all.method === 'upi' ? 'upi' : 'card', status: outcome === 'success' ? 'captured' : outcome, amount_refunded: 0, created_at: nowSeconds(), webhooks: ['webhook', 'both', 'duplicate', 'tamper'].includes(deliver) };
      if (outcome === 'failed') { payment.error_code = 'BAD_REQUEST_ERROR'; payment.error_description = 'Payment failed (mock decline)'; }
      state.payments.set(payment.id, payment);
      order.attempts += 1;
      if (outcome === 'success') { order.amount_paid = order.amount; order.status = 'paid'; } else if (order.status === 'created') order.status = 'attempted';
      const webhooks = [];
      const view = paymentView(payment);
      const sendHooks = deliver !== 'client' && deliver !== 'none';
      const options = { deliver: sendHooks, tamper: deliver === 'tamper', times: deliver === 'duplicate' ? 2 : 1 };
      if (sendHooks) {
        if (outcome === 'success') {
          webhooks.push(await emit('payment.captured', { payment: view }, options));
          webhooks.push(await emit('order.paid', { payment: view, order: orderView(order) }, options));
        } else if (outcome === 'authorized') webhooks.push(await emit('payment.authorized', { payment: view }, options));
        else webhooks.push(await emit('payment.failed', { payment: view }, options));
      }
      // Razorpay Checkout only signs a successful (captured or authorized) result, and only when the browser callback fires.
      const withClient = ['client', 'both', 'duplicate', 'tamper'].includes(deliver) && outcome !== 'failed';
      const signature = hex(keySecret, `${order.id}|${payment.id}`);
      return {
        status: 200,
        body: {
          ok: true, outcome, deliver, razorpay_order_id: order.id, razorpay_payment_id: payment.id,
          // What Razorpay Checkout would hand the browser. Absent when the browser "closed" before the callback.
          razorpay_signature: withClient ? (deliver === 'tamper' ? `${signature[0] === '0' ? '1' : '0'}${signature.slice(1)}` : signature) : null,
          webhooks,
        },
      };
    }
    if (action === 'replay') {
      const stored = state.events.get(String(all.eventId ?? ''));
      if (!stored) return { status: 404, body: { ok: false, error: 'Unknown eventId' } };
      return { status: 200, body: { ok: true, event: stored.event, delivered: [await send(String(all.eventId), stored.body, false)] } };
    }
    const refundAction = /^refunds\/(rfnd_[A-Za-z0-9]+)\/(process|fail)$/.exec(action);
    if (refundAction) {
      const refund = state.refunds.get(refundAction[1]);
      if (!refund) return { status: 404, body: { ok: false, error: 'Unknown refund' } };
      if (refund.status !== 'pending') return { status: 409, body: { ok: false, error: `Refund is already ${refund.status}` } };
      const payment = state.payments.get(refund.payment_id);
      refund.status = refundAction[2] === 'process' ? 'processed' : 'failed';
      if (refund.status === 'processed') applyRefund(payment, refund);
      const sent = await emit(refund.status === 'processed' ? 'refund.processed' : 'refund.failed', { refund: refundView(refund), payment: paymentView(payment) });
      return { status: 200, body: { ok: true, refund: refundView(refund), webhook: sent } };
    }
    return { status: 404, body: { ok: false, error: 'Unknown control action' } };
  }

  const server = http.createServer(async (request, response) => {
    const reply = (status, body) => { response.writeHead(status, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' }); response.end(JSON.stringify(body)); };
    try {
      if (!['127.0.0.1', '::1', '::ffff:127.0.0.1'].includes(request.socket.remoteAddress ?? '')) return reply(403, { error: 'loopback only' });
      const url = new URL(request.url ?? '/', 'http://127.0.0.1');
      let body = {};
      if (request.method === 'POST') {
        const chunks = []; let size = 0;
        for await (const chunk of request) { size += chunk.length; if (size > 65_536) return reply(413, { error: 'body too large' }); chunks.push(chunk); }
        const text = Buffer.concat(chunks).toString('utf8');
        try { body = text ? JSON.parse(text) : {}; } catch { return reply(400, razorpayError(400, 'The request body is not valid JSON.').body); }
        if (!body || typeof body !== 'object' || Array.isArray(body)) body = {};
      }
      if (url.pathname.startsWith('/__mock/')) { const result = await control(request, url, body); return reply(result.status, result.body); }
      if (url.pathname.startsWith('/v1/')) {
        if (!authorized(request)) { const result = razorpayError(401, 'The api key provided is invalid', 'BAD_REQUEST_ERROR'); return reply(result.status, result.body); }
        const result = await api(request, url, body);
        return reply(result.status, result.body);
      }
      return reply(404, { error: 'not found' });
    } catch (error) {
      return reply(500, { error: { code: 'SERVER_ERROR', description: error instanceof Error ? error.message : 'mock failure' } });
    }
  });

  return {
    server, state, credentials: { keyId, keySecret, webhookSecret },
    get baseUrl() { const address = server.address(); return `http://${host}:${typeof address === 'object' && address ? address.port : port}/v1`; },
    listen: (listenPort = port) => new Promise((resolve, reject) => { server.once('error', reject); server.listen(listenPort, host, () => resolve(server)); }),
    close: () => new Promise(resolve => server.close(() => resolve())),
  };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const credentials = await loadCredentials();
  const mock = createMock({ ...credentials, port: Number(process.env.MOCK_RAZORPAY_PORT || 3003) });
  await mock.listen();
  console.log(`Mock Razorpay gateway listening on ${mock.baseUrl.replace('/v1', '')} (LOCAL TEST ONLY: no money, no network). Webhooks go to http://127.0.0.1:3001/payments/razorpay/webhook.`);
  for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, () => mock.close().then(() => process.exit(0)));
}
