import { test, expect } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { ApiClient, adminClient, createTestProduct, registerCustomer, uniqueEmail } from './helpers';
import {
  forwardedHeaders, guestCheckout, HeaderApiClient, messagesFor, randomClientIp, simulatePayment, sql, viewOrder, waitForMessages,
  type DevMessage,
} from './checkout-helpers';

// Transactional mail, newsletter and drop notifications (docs/revamp/backend-design.md section 3).
// Mail is delivered by the worker, so the worker must be running (it is required for search indexing too).

let admin: ApiClient;
const productsToDelete: string[] = [];
test.beforeAll(async () => { admin = await adminClient(); });
test.afterAll(async () => {
  for (const id of productsToDelete) await admin.query('mutation($id:ID!){deleteProduct(id:$id){result}}', { id });
});

const UNIFORM = { ok: true, code: 'CHECK_EMAIL', message: 'If this address can receive email, a confirmation link is on its way.', kind: null, topic: null };
const marketingFields = 'ok code message kind topic';
const subscribeNewsletter = (client: ApiClient, input: Record<string, unknown>) =>
  client.query(`mutation($input:SubscribeNewsletterInput!){subscribeNewsletter(input:$input){${marketingFields}}}`, { input }).then(data => data.subscribeNewsletter);
const subscribeNotify = (client: ApiClient, input: Record<string, unknown>) =>
  client.query(`mutation($input:SubscribeDropNotifyInput!){subscribeDropNotify(input:$input){${marketingFields}}}`, { input }).then(data => data.subscribeDropNotify);
const confirm = (client: ApiClient, token: string) =>
  client.query(`mutation($token:String!){confirmMarketingSubscription(token:$token){${marketingFields}}}`, { token }).then(data => data.confirmMarketingSubscription);
const unsubscribe = (client: ApiClient, token: string) =>
  client.query(`mutation($token:String!){unsubscribeMarketing(token:$token){${marketingFields}}}`, { token }).then(data => data.unsubscribeMarketing);
const valid = (email: string, extra: Record<string, unknown> = {}) => ({ email, consent: true, source: 'footer', ...extra });
const tokenIn = (message: DevMessage) => new URL(message.url).searchParams.get('token')!;
const unsubscribeTokenIn = (message: DevMessage) => new URL(/Unsubscribe: (\S+)/.exec(message.body)![1]).searchParams.get('token')!;
const subscription = async (email: string, kind = 'NEWSLETTER', topic = '') =>
  (await sql('SELECT status, "confirmTokenHash", "confirmTokenExpiresAt", "consentVersion", "consentAt", "confirmedAt", "unsubscribedAt", source, "ipHash" FROM marketing_subscription WHERE email = $1 AND kind = $2 AND topic = $3', [email, kind, topic]))[0];
const outboxRow = async (dedupeKey: string) => (await sql('SELECT kind, recipient, status, attempts, "lastError", "sentAt", data FROM mail_outbox WHERE "dedupeKey" = $1', [dedupeKey]))[0];

test('newsletter signup is double opt-in: a confirmation mail first, consent only when the link is used, once', async () => {
  const email = uniqueEmail('news');
  const client = new ApiClient();
  expect(await subscribeNewsletter(client, valid(email))).toEqual(UNIFORM);
  // Pending: nothing is subscribed yet, the consent record is complete, and the link token is stored only as a hash.
  const pending = await subscription(email);
  expect(pending).toMatchObject({ status: 'PENDING', source: 'footer', confirmedAt: null, unsubscribedAt: null, ipHash: null });
  expect(pending.confirmTokenHash).toMatch(/^[0-9a-f]{64}$/);
  expect(pending.consentVersion).toBeTruthy();
  expect(new Date(pending.confirmTokenExpiresAt).getTime() - Date.now()).toBeGreaterThan(6 * 24 * 3_600_000);
  const [mail] = await waitForMessages(admin, email, 'newsletter-confirm');
  expect(new URL(mail.url).origin).toBe('http://127.0.0.1:3000');
  expect(new URL(mail.url).pathname).toBe('/newsletter/confirm');
  expect(tokenIn(mail)).toHaveLength(43);
  expect(tokenIn(mail)).not.toBe(pending.confirmTokenHash);
  expect(mail.body).toContain('Unsubscribe: http://127.0.0.1:3000/newsletter/unsubscribe?token=');
  // Confirming activates it and burns the token.
  const token = tokenIn(mail);
  expect(await confirm(client, token)).toMatchObject({ ok: true, code: 'CONFIRMED', kind: 'NEWSLETTER', topic: '' });
  expect(await subscription(email)).toMatchObject({ status: 'CONFIRMED', confirmTokenHash: null, confirmTokenExpiresAt: null });
  expect((await subscription(email)).confirmedAt).not.toBeNull();
  for (const replay of [token, 'x'.repeat(43), 'short', '']) {
    expect(await confirm(client, replay), replay.slice(0, 8)).toMatchObject({ ok: false, code: 'INVALID_OR_EXPIRED' });
  }
});

test('an expired confirmation link no longer confirms, and signing up again issues a fresh one', async () => {
  const email = uniqueEmail('expired');
  const client = new ApiClient();
  await subscribeNewsletter(client, valid(email));
  const [mail] = await waitForMessages(admin, email, 'newsletter-confirm');
  await sql(`UPDATE marketing_subscription SET "confirmTokenExpiresAt" = $2 WHERE email = $1`, [email, new Date(Date.now() - 60_000)]);
  expect(await confirm(client, tokenIn(mail))).toMatchObject({ ok: false, code: 'INVALID_OR_EXPIRED' });
  expect((await subscription(email)).status).toBe('PENDING');
  await subscribeNewsletter(client, valid(email));
  const mails = await waitForMessages(admin, email, 'newsletter-confirm', 2);
  expect(mails).toHaveLength(2);
  expect(await confirm(client, tokenIn(mails[0]))).toMatchObject({ ok: true, code: 'CONFIRMED' });
});

test('unsubscribing is one click, stateless, idempotent and scoped to the one subscription', async () => {
  const email = uniqueEmail('unsub');
  const client = new ApiClient();
  await subscribeNewsletter(client, valid(email));
  await subscribeNotify(client, valid(email, { dropSlug: 'identity' }));
  const [newsletter] = await waitForMessages(admin, email, 'newsletter-confirm');
  const [notify] = await waitForMessages(admin, email, 'notify-confirm');
  await confirm(client, tokenIn(newsletter));
  await confirm(client, tokenIn(notify));
  // The one-click headers are in the stored message: List-Unsubscribe is a link, List-Unsubscribe-Post marks it one-click.
  const file = JSON.parse(await readFile(path.resolve('apps/commerce/private/dev-outbox', `${newsletter.id}.json`), 'utf8'));
  expect(file.headers['List-Unsubscribe']).toBe(`<http://127.0.0.1:3000/newsletter/unsubscribe?token=${unsubscribeTokenIn(newsletter)}>`);
  expect(file.headers['List-Unsubscribe-Post']).toBe('List-Unsubscribe=One-Click');
  expect(file.html).toContain('href="http://127.0.0.1:3000/newsletter/confirm?token=');

  const token = unsubscribeTokenIn(newsletter);
  expect(await unsubscribe(client, token)).toMatchObject({ ok: true, code: 'UNSUBSCRIBED', kind: 'NEWSLETTER', topic: null });
  expect(await unsubscribe(client, token), 'a second click is harmless').toMatchObject({ ok: true, code: 'UNSUBSCRIBED' });
  expect(await subscription(email)).toMatchObject({ status: 'UNSUBSCRIBED', confirmTokenHash: null });
  expect((await subscription(email)).unsubscribedAt).not.toBeNull();
  expect((await subscription(email, 'DROP_NOTIFY', 'identity')).status, 'the drop reminder is a different subscription').toBe('CONFIRMED');
  expect(await unsubscribe(client, unsubscribeTokenIn(notify))).toMatchObject({ ok: true, kind: 'DROP_NOTIFY', topic: 'identity' });
  expect((await subscription(email, 'DROP_NOTIFY', 'identity')).status).toBe('UNSUBSCRIBED');
  // A forged or altered link does nothing.
  const [payload, mac] = token.split('.');
  const victim = Buffer.from(JSON.stringify(['someone.else@example.invalid', 'NEWSLETTER', ''])).toString('base64url');
  for (const bad of [`${victim}.${mac}`, `${payload}.${mac.slice(1)}`, `${payload}`, 'garbage', '', `${token}x`]) {
    expect(await unsubscribe(client, bad), bad.slice(0, 12)).toMatchObject({ ok: false, code: 'INVALID_TOKEN' });
  }
  // Subscribing again after unsubscribing needs a fresh double opt-in, not a silent re-activation.
  expect(await subscribeNewsletter(client, valid(email))).toEqual(UNIFORM);
  expect((await subscription(email)).status).toBe('PENDING');
  expect(await waitForMessages(admin, email, 'newsletter-confirm', 2)).toHaveLength(2);
});

test('responses reveal nothing about an address: new, pending, confirmed and unsubscribed all answer identically, and only validation is explicit', async () => {
  const client = new ApiClient();
  const fresh = uniqueEmail('uniform-new');
  const pending = uniqueEmail('uniform-pending');
  const confirmed = uniqueEmail('uniform-confirmed');
  const unsubscribed = uniqueEmail('uniform-gone');
  await subscribeNewsletter(client, valid(pending));
  await subscribeNewsletter(client, valid(confirmed));
  await subscribeNewsletter(client, valid(unsubscribed));
  await confirm(client, tokenIn((await waitForMessages(admin, confirmed, 'newsletter-confirm'))[0]));
  const goneMail = (await waitForMessages(admin, unsubscribed, 'newsletter-confirm'))[0];
  await confirm(client, tokenIn(goneMail));
  await unsubscribe(client, unsubscribeTokenIn(goneMail));

  const answers = [fresh, pending, confirmed, unsubscribed].map(email => subscribeNewsletter(client, valid(email)));
  for (const answer of await Promise.all(answers)) expect(answer).toEqual(UNIFORM);
  // An already confirmed address gets no new mail; nothing changes for it.
  await waitForMessages(admin, fresh, 'newsletter-confirm');
  expect((await messagesFor(admin, confirmed)).filter(message => message.kind === 'newsletter-confirm')).toHaveLength(1);
  expect((await subscription(confirmed)).status).toBe('CONFIRMED');

  // A filled honeypot gets the normal answer and nothing happens: no row, no mail.
  const bot = uniqueEmail('uniform-bot');
  expect(await subscribeNewsletter(client, valid(bot, { website: 'http://spam.example' }))).toEqual(UNIFORM);
  expect(await subscription(bot)).toBeUndefined();
  expect((await messagesFor(admin, bot))).toHaveLength(0);

  // Validation is explicit, typed, and never a GraphQL error (client.query would throw on one).
  expect(await subscribeNewsletter(client, valid('not-an-email'))).toMatchObject({ ok: false, code: 'INVALID_EMAIL' });
  expect(await subscribeNewsletter(client, valid('a b@example.invalid'))).toMatchObject({ ok: false, code: 'INVALID_EMAIL' });
  expect(await subscribeNewsletter(client, { email: uniqueEmail('x'), consent: false, source: 'footer' })).toMatchObject({ ok: false, code: 'CONSENT_REQUIRED' });
  expect(await subscribeNewsletter(client, valid(uniqueEmail('x'), { source: 'Not A Label' }))).toMatchObject({ ok: false, code: 'INVALID_SOURCE' });
  expect(await subscribeNotify(client, valid(uniqueEmail('x'), { dropSlug: 'Bad Slug!' }))).toMatchObject({ ok: false, code: 'INVALID_TOPIC' });
  expect(await subscribeNotify(client, valid(uniqueEmail('x'), { dropSlug: '../../etc' }))).toMatchObject({ ok: false, code: 'INVALID_TOPIC' });
});

test('drop notifications are per drop, double opt-in, and the slug is only ever an opaque label', async () => {
  const email = uniqueEmail('drop');
  const client = new ApiClient();
  expect(await subscribeNotify(client, valid(email, { dropSlug: 'identity', source: 'drop-teaser' }))).toEqual(UNIFORM);
  const [mail] = await waitForMessages(admin, email, 'notify-confirm');
  expect(new URL(mail.url).pathname).toBe('/notify/confirm');
  expect(mail.subject).toContain('Identity');
  expect(await subscription(email, 'DROP_NOTIFY', 'identity')).toMatchObject({ status: 'PENDING', source: 'drop-teaser' });
  expect(await subscription(email, 'NEWSLETTER', '')).toBeUndefined();
  expect(await confirm(client, tokenIn(mail))).toMatchObject({ ok: true, code: 'CONFIRMED', kind: 'DROP_NOTIFY', topic: 'identity' });
  // A second drop is a second subscription with its own confirmation.
  await subscribeNotify(client, valid(email, { dropSlug: 'freedom' }));
  await expect.poll(async () => (await messagesFor(admin, email)).filter(message => message.kind === 'notify-confirm').length, { timeout: 15_000 }).toBe(2);
  expect((await sql('SELECT count(*)::int AS count FROM marketing_subscription WHERE email = $1', [email]))[0].count).toBe(2);
});

test('signups are rate limited per address and per client, and only a signed client address is trusted', async () => {
  // Three requests per address per day, whatever their outcome; the fourth is limited.
  const email = uniqueEmail('limit-email');
  const client = new ApiClient();
  for (let attempt = 1; attempt <= 3; attempt++) expect(await subscribeNewsletter(client, valid(email)), `attempt ${attempt}`).toEqual(UNIFORM);
  expect(await subscribeNewsletter(client, valid(email))).toMatchObject({ ok: false, code: 'RATE_LIMITED' });
  expect(await subscribeNotify(client, valid(email, { dropSlug: 'identity' })), 'the budget is per address, not per list').toMatchObject({ ok: false, code: 'RATE_LIMITED' });

  // Five per hour per verified client address: the sixth address from the same client is limited.
  const ip = randomClientIp();
  const behindProxy = new HeaderApiClient('shop', await forwardedHeaders(ip));
  for (let attempt = 1; attempt <= 5; attempt++) expect(await subscribeNewsletter(behindProxy, valid(uniqueEmail('limit-ip'))), `client request ${attempt}`).toEqual(UNIFORM);
  expect(await subscribeNewsletter(behindProxy, valid(uniqueEmail('limit-ip')))).toMatchObject({ ok: false, code: 'RATE_LIMITED' });
  // The address itself is stored only as an HMAC, never raw.
  const stored = await sql(`SELECT "ipHash" FROM marketing_subscription WHERE "ipHash" IS NOT NULL ORDER BY id DESC LIMIT 5`);
  expect(stored.length).toBeGreaterThan(0);
  for (const row of stored) { expect(row.ipHash).toMatch(/^[0-9a-f]{64}$/); expect(row.ipHash).not.toContain(ip); }
  expect((await sql(`SELECT count(*)::int AS count FROM marketing_subscription WHERE "ipHash" = $1`, [stored[0].ipHash]))[0].count).toBeGreaterThanOrEqual(5);

  // A forged or stale forwarded address is ignored (treated as a direct caller), so it can neither pick a victim's budget
  // nor dodge its own: the per-address limit still applies to the same email.
  const forgedHeaders = { ...(await forwardedHeaders(randomClientIp())), 'x-ad-sig': 'a'.repeat(64) };
  const forged = new HeaderApiClient('shop', forgedHeaders);
  const sameEmail = uniqueEmail('limit-forged');
  for (let attempt = 1; attempt <= 3; attempt++) expect(await subscribeNewsletter(forged, valid(sameEmail))).toEqual(UNIFORM);
  expect(await subscribeNewsletter(forged, valid(sameEmail))).toMatchObject({ ok: false, code: 'RATE_LIMITED' });
  expect((await subscription(sameEmail)).ipHash, 'no trusted address, so none is stored').toBeNull();
  const staleHeaders = await forwardedHeaders(randomClientIp());
  staleHeaders['x-ad-ts'] = String(Math.floor(Date.now() / 1000) - 3600);
  const staleEmail = uniqueEmail('limit-stale');
  expect(await subscribeNewsletter(new HeaderApiClient('shop', staleHeaders), valid(staleEmail))).toEqual(UNIFORM);
  expect((await subscription(staleEmail)).ipHash, 'a stale timestamp is not trusted').toBeNull();
});

test('order confirmation mail is sent once, however often the payment is replayed, and the outbox row is the proof', async () => {
  const product = await createTestProduct(admin, 5);
  productsToDelete.push(product.productId);
  const email = uniqueEmail('confirm');
  const client = new ApiClient();
  const order = await guestCheckout(client, product.variant.id, email);
  const paid = await simulatePayment(client, order.id, 'success');
  expect(paid.success).toBe(true);
  await waitForMessages(admin, email, 'order-confirmation');
  // Replays with the same key, a new key and a decline attempt on the placed order change nothing.
  await simulatePayment(client, order.id, 'success');
  await simulatePayment(client, order.id, 'success', randomUUID());
  await new Promise(resolve => setTimeout(resolve, 1500));
  expect((await messagesFor(admin, email)).filter(message => message.kind === 'order-confirmation')).toHaveLength(1);
  const row = await outboxRow(`order-confirmation:${order.code}`);
  expect(row).toMatchObject({ kind: 'order-confirmation', recipient: email, status: 'SENT', attempts: 1, lastError: null });
  expect(row.sentAt).not.toBeNull();
  expect(row.data).toMatchObject({ orderCode: order.code, currencyCode: 'INR', totalWithTax: order.totalWithTax });
  expect(JSON.stringify(row.data), 'the stored row never holds a receipt or any other credential').not.toMatch(/receipt|token|[A-Za-z0-9_-]{30,}\.[A-Za-z0-9_-]{20,}/);
  expect((await sql('SELECT count(*)::int AS count FROM mail_outbox WHERE "dedupeKey" = $1', [`order-confirmation:${order.code}`]))[0].count).toBe(1);
  const link = new URL((await messagesFor(admin, email)).find(message => message.kind === 'order-confirmation')!.url);
  expect(link.pathname).toBe(`/order/${order.code}`);
  expect((await viewOrder(new ApiClient(), order.code, { receipt: link.searchParams.get('t') })).ok).toBe(true);
});

test('account mail rides the same durable outbox: delivered by the worker, tokens scrubbed once sent, every message has an absolute link', async () => {
  const customer = await registerCustomer(admin, 'outbox');
  const [mail] = await waitForMessages(admin, customer.email, 'verification');
  expect(mail.subject).toBe('Verify your local account');
  expect(mail.body).toBe('LOCAL DEVELOPMENT ONLY. No email was sent. Open this one-time link to continue. Only the store administrator can read this inbox.');
  expect(new URL(mail.url).pathname).toBe('/account/verify');
  const [row] = await sql(`SELECT status, attempts, data FROM mail_outbox WHERE kind = 'verification' AND recipient = $1`, [customer.email]);
  expect(row).toMatchObject({ status: 'SENT', attempts: 1, data: { scrubbed: true } });
  // The sealed copy is the only place the token still lives: the database row no longer holds it.
  expect(JSON.stringify(row)).not.toContain(customer.token);
  const all = (await admin.query('{localDevelopmentMessages(take:100){id kind recipient url}}')).localDevelopmentMessages;
  expect(all.length).toBeGreaterThan(3);
  for (const message of all) expect(() => new URL(message.url), `${message.kind} for ${message.recipient}`).not.toThrow();
});

test('the sweep re-queues mail whose job was lost and gives up on mail that can never render', async () => {
  const lost = uniqueEmail('sweep-lost');
  const broken = uniqueEmail('sweep-broken');
  const long = new Date(Date.now() - 20 * 60_000);
  const key = randomUUID();
  // Two outbox rows with no job behind them, as after a crash between commit and polling.
  await sql(`INSERT INTO mail_outbox (kind, recipient, "dedupeKey", data, status, attempts, "lastQueuedAt") VALUES ($1, $2, $3, $4, 'QUEUED', 0, $5)`,
    ['newsletter-confirm', lost, `test-sweep:${key}:lost`, JSON.stringify({ token: 'T'.repeat(43) }), long]);
  await sql(`INSERT INTO mail_outbox (kind, recipient, "dedupeKey", data, status, attempts, "lastQueuedAt") VALUES ($1, $2, $3, $4, 'QUEUED', 0, $5)`,
    ['verification', broken, `test-sweep:${key}:broken`, JSON.stringify({}), long]);
  expect((await admin.query('mutation{runScheduledTask(id:"mail-outbox-sweep"){success}}')).runScheduledTask.success).toBe(true);
  expect(await waitForMessages(admin, lost, 'newsletter-confirm')).toHaveLength(1);
  await expect.poll(async () => (await outboxRow(`test-sweep:${key}:lost`)).status, { timeout: 20_000 }).toBe('SENT');
  await expect.poll(async () => (await outboxRow(`test-sweep:${key}:broken`)).status, { timeout: 20_000 }).toBe('FAILED');
  expect((await outboxRow(`test-sweep:${key}:broken`)).lastError).toMatch(/token/);
  expect(await messagesFor(admin, broken), 'malformed mail is never half-rendered into the inbox').toHaveLength(0);
  expect((await outboxRow(`test-sweep:${key}:lost`)).data).toEqual({ scrubbed: true });
});
