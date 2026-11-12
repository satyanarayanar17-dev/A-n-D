const { test } = require('node:test');
const assert = require('node:assert/strict');
require('ts-node/register/transpile-only');
const templates = require('../src/plugins/mail/templates');
const { dedupeKeys, MAX_DEDUPE_KEY_LENGTH } = require('../src/plugins/mail/mail-keys');
const tokens = require('../src/plugins/mail/tokens');
const { messageIdFor } = require('../src/plugins/mail/mail-transport');
const { verifyReceipt } = require('../src/plugins/local-workflows/receipt');
// The dashboard's link allowlist is plain TypeScript and must accept exactly what these templates produce.
const { localAccountLink } = require('../src/plugins/operations-dashboard/operations-model');

const env = { shopOrigin: 'http://127.0.0.1:3000', cookieSecret: 'TEST_ONLY_COOKIE_SECRET_NEVER_USED_BY_A_SERVER', nowMs: Date.UTC(2026, 10, 12, 10, 0, 0) };
const order = {
  orderCode: 'ABCD1234EFGH5678', currencyCode: 'INR', customerName: 'Maya <b>Local</b>',
  lines: [{ name: 'Cloud Nine — M', quantity: 1, linePriceWithTax: 199900 }, { name: '<script>alert(1)</script> — L', quantity: 2, linePriceWithTax: 399800 }],
  subTotalWithTax: 599700, shippingWithTax: 5000, totalWithTax: 604700,
};
const samples = {
  verification: ['guest@example.invalid', { token: 'tok_verify-1' }],
  'password-reset': ['guest@example.invalid', { token: 'tok_reset-1' }],
  'email-change': ['new@example.invalid', { token: 'tok_email-1' }],
  'order-confirmation': ['guest@example.invalid', order],
  'community-invitation': ['guest@example.invalid', { variant: 'guest', inviteToken: 'invite_tok-1', displayName: 'Maya' }],
  'newsletter-confirm': ['guest@example.invalid', { token: 'confirm_tok-1' }],
  'notify-confirm': ['guest@example.invalid', { token: 'confirm_tok-2', dropSlug: 'identity', dropName: 'Identity' }],
  'notify-drop-live': ['guest@example.invalid', { dropSlug: 'identity', dropName: 'Identity' }],
  'payment-auto-refund': ['guest@example.invalid', { orderCode: 'ABCD1234EFGH5678', amountMinor: 204900, currencyCode: 'INR', reasonCode: 'INSUFFICIENT_STOCK' }],
  'thread-reply': ['member@example.invalid', { threadId: 42, threadTitle: 'Styling "Cloud Nine"', replierName: 'Sky' }],
};

test('every mail kind has a template and an absolute link on the shop origin', () => {
  assert.deepEqual(Object.keys(samples).sort(), [...templates.MAIL_KINDS].sort());
  for (const [kind, [to, data]] of Object.entries(samples)) {
    const mail = templates.renderMail(kind, to, data, env);
    const url = new URL(mail.url);
    assert.equal(url.origin, env.shopOrigin, kind);
    assert.ok(mail.subject && mail.text.includes(mail.url) || ['verification', 'password-reset', 'email-change'].includes(kind), `${kind}: the text carries the link`);
    assert.ok(mail.html.includes('<html') && mail.html.includes('href="'), kind);
    assert.ok(mail.text.length > 20 && mail.subject.length > 3, kind);
  }
});

test('account mail keeps the exact subjects, bodies and links the dev inbox always had', () => {
  const body = 'LOCAL DEVELOPMENT ONLY. No email was sent. Open this one-time link to continue. Only the store administrator can read this inbox.';
  for (const [kind, subject, pathname] of [
    ['verification', 'Verify your local account', '/account/verify'], ['password-reset', 'Reset your local password', '/account/reset-password'], ['email-change', 'Verify your new email address', '/account/verify-email'],
  ]) {
    const mail = templates.renderMail(kind, samples[kind][0], samples[kind][1], env);
    assert.equal(mail.subject, subject);
    assert.equal(mail.text, body);
    assert.equal(new URL(mail.url).pathname, pathname);
    assert.equal(new URL(mail.url).searchParams.get('token'), samples[kind][1].token);
    assert.equal(new URL(mail.url).search, `?token=${encodeURIComponent(samples[kind][1].token)}`);
  }
});

test('every produced link is accepted by the dashboard allowlist at the configured origin, and only then', () => {
  for (const [kind, [to, data]] of Object.entries(samples)) {
    const mail = templates.renderMail(kind, to, data, env);
    // order, newsletter, notify, after-hours and account links are allowlisted; the drop and cart links deliberately are not.
    const expected = !['notify-drop-live', 'payment-auto-refund'].includes(kind);
    assert.equal(localAccountLink(mail.url) === mail.url, expected, `${kind}: ${mail.url}`);
  }
});

test('the order confirmation carries a 30-day receipt for its own order and the escaped order details', () => {
  const mail = templates.renderMail('order-confirmation', 'guest@example.invalid', order, env);
  const url = new URL(mail.url);
  assert.equal(url.pathname, '/order/ABCD1234EFGH5678');
  const receipt = url.searchParams.get('t');
  assert.equal(verifyReceipt(env.cookieSecret, receipt, 'ABCD1234EFGH5678', env.nowMs + 29 * 86400_000), true);
  assert.equal(verifyReceipt(env.cookieSecret, receipt, 'ABCD1234EFGH5678', env.nowMs + 31 * 86400_000), false);
  assert.equal(verifyReceipt(env.cookieSecret, receipt, 'OTHER1234EFGH5678', env.nowMs), false);
  assert.ok(mail.text.includes('Cloud Nine — M x 1') && mail.text.includes('₹6,047.00'));
  assert.ok(!mail.html.includes('<script>alert(1)</script>'), 'product names are escaped');
  assert.ok(mail.html.includes('&lt;script&gt;alert(1)&lt;/script&gt;'));
  assert.ok(!mail.html.includes('Maya <b>Local</b>'), 'the customer name is escaped');
  assert.equal(mail.subject, 'Order ABCD1234EFGH5678 confirmed — Angels & Demons');
});

test('the receipt is minted at send time, so stored mail data never holds a credential', () => {
  assert.equal(JSON.stringify(order).includes('receipt'), false);
  assert.equal(templates.TOKEN_BEARING_KINDS.has('order-confirmation'), false);
  for (const kind of ['verification', 'password-reset', 'email-change', 'newsletter-confirm', 'notify-confirm', 'community-invitation']) assert.equal(templates.TOKEN_BEARING_KINDS.has(kind), true, kind);
});

test('marketing mail carries one-click List-Unsubscribe headers with a working stateless token', () => {
  for (const kind of ['newsletter-confirm', 'notify-confirm', 'notify-drop-live']) {
    const mail = templates.renderMail(kind, samples[kind][0], samples[kind][1], env);
    const header = mail.headers['List-Unsubscribe'];
    assert.match(header, /^<http:\/\/127\.0\.0\.1:3000\/(newsletter|notify)\/unsubscribe\?token=[^>]+>$/);
    assert.equal(mail.headers['List-Unsubscribe-Post'], 'List-Unsubscribe=One-Click');
    const token = new URL(header.slice(1, -1)).searchParams.get('token');
    const subject = tokens.verifyUnsubscribeToken(env.cookieSecret, token);
    assert.equal(subject.email, 'guest@example.invalid');
    assert.equal(subject.kind, kind === 'newsletter-confirm' ? 'NEWSLETTER' : 'DROP_NOTIFY');
    assert.equal(subject.topic, kind === 'newsletter-confirm' ? '' : 'identity');
  }
  for (const kind of ['verification', 'order-confirmation', 'payment-auto-refund', 'thread-reply']) {
    assert.deepEqual(templates.renderMail(kind, samples[kind][0], samples[kind][1], env).headers, {}, kind);
  }
});

test('a drop without a supplied name is labelled from its slug', () => {
  const confirm = templates.renderMail('notify-confirm', 'g@example.invalid', { token: 'tok', dropSlug: 'freedom-and-desire' }, env);
  assert.equal(confirm.subject, 'Confirm your Freedom And Desire reminder');
  const live = templates.renderMail('notify-drop-live', 'g@example.invalid', { dropSlug: 'identity' }, env);
  assert.equal(live.subject, 'Identity is live');
  assert.equal(new URL(live.url).pathname, '/drops/identity');
});

test('community invitations differ for members and guests and always carry the invite token', () => {
  const guest = templates.renderMail('community-invitation', 'g@example.invalid', { variant: 'guest', inviteToken: 'invite_tok-1' }, env);
  const member = templates.renderMail('community-invitation', 'm@example.invalid', { variant: 'member', inviteToken: 'invite_tok-2', displayName: 'Maya' }, env);
  assert.notEqual(guest.subject, member.subject);
  assert.match(member.subject, /^Welcome to A&D After Hours$/);
  assert.equal(new URL(guest.url).searchParams.get('invite'), 'invite_tok-1');
  assert.equal(new URL(member.url).searchParams.get('invite'), 'invite_tok-2');
  assert.ok(member.text.includes('Maya') && !guest.text.includes('Maya'));
  assert.throws(() => templates.renderMail('community-invitation', 'x@example.invalid', { variant: 'stranger', inviteToken: 't' }, env), /variant/);
  assert.throws(() => templates.renderMail('community-invitation', 'x@example.invalid', { variant: 'guest' }, env), /inviteToken/);
});

test('subjects and header names can never carry a line break', () => {
  const mail = templates.renderMail('thread-reply', 'member@example.invalid', { threadId: 1, threadTitle: 'Hello\r\nBcc: attacker@example.invalid', replierName: 'Sky' }, env);
  assert.ok(!/[\r\n]/.test(mail.subject), JSON.stringify(mail.subject));
  assert.equal(templates.headerSafe('a\r\nb\nc d e'), 'a b c d e');
  assert.equal(templates.headerSafe(null), '');
});

test('html escaping covers the five dangerous characters and nothing is interpolated unescaped', () => {
  assert.equal(templates.escapeHtml(`<a href="x" onclick='y'>&</a>`), '&lt;a href=&quot;x&quot; onclick=&#39;y&#39;&gt;&amp;&lt;/a&gt;');
  assert.equal(templates.escapeHtml(undefined), '');
  const hostile = templates.renderMail('notify-confirm', 'g@example.invalid', { token: 'tok', dropSlug: 'identity', dropName: '"><img src=x onerror=alert(1)>' }, env);
  assert.ok(!hostile.html.includes('<img src=x'));
});

test('links are built from the shop origin only; a path that leaves it is refused', () => {
  assert.equal(templates.shopUrl('http://127.0.0.1:3000', '/a/b', { x: '1 2' }), 'http://127.0.0.1:3000/a/b?x=1+2');
  for (const bad of ['//evil.example/x', 'https://evil.example/x', 'x', '', '\\\\evil.example']) assert.throws(() => templates.shopUrl('http://127.0.0.1:3000', bad), /absolute path|shop origin/, JSON.stringify(bad));
  assert.throws(() => templates.renderMail('order-confirmation', 'g@example.invalid', { ...order, orderCode: '../../evil' }, env));
});

test('malformed data and unknown kinds are rejected instead of being rendered half-way', () => {
  assert.throws(() => templates.renderMail('verification', 'g@example.invalid', {}, env), /token/);
  assert.throws(() => templates.renderMail('verification', 'g@example.invalid', { token: '' }, env), /token/);
  assert.throws(() => templates.renderMail('verification', 'g@example.invalid', { token: 'x'.repeat(2049) }, env), /token/);
  assert.throws(() => templates.renderMail('order-confirmation', 'g@example.invalid', { ...order, totalWithTax: '6047' }, env), /totalWithTax/);
  assert.throws(() => templates.renderMail('thread-reply', 'g@example.invalid', { threadTitle: 'x', replierName: 'y' }, env), /threadId/);
  assert.throws(() => templates.renderMail('not-a-kind', 'g@example.invalid', {}, env), /Unknown mail kind/);
});

test('money is formatted in Indian rupees and unsafe amounts never render', () => {
  assert.equal(templates.formatMinor(199900, 'INR'), '₹1,999.00');
  assert.equal(templates.formatMinor(5000, 'INR'), '₹50.00');
  assert.equal(templates.formatMinor(1.5, 'INR'), 'Unavailable');
  assert.equal(templates.formatMinor(Number.NaN, 'INR'), 'Unavailable');
  assert.equal(templates.formatMinor(100, 'NOPE'), 'Unavailable');
});

test('dedupe keys make each trigger idempotent and never contain a token', () => {
  assert.equal(dedupeKeys.orderConfirmation('ABCD1234EFGH5678'), 'order-confirmation:ABCD1234EFGH5678');
  assert.equal(dedupeKeys.orderConfirmation('ABCD1234EFGH5678'), dedupeKeys.orderConfirmation('ABCD1234EFGH5678'), 'a replayed payment maps to the same key');
  assert.equal(dedupeKeys.paymentAutoRefund('pay_ABCdef1234567'), 'payment-auto-refund:pay_ABCdef1234567');
  assert.equal(dedupeKeys.dropLive('identity', 17), 'drop-live:identity:17');
  assert.equal(dedupeKeys.communityInvitation(9), 'community-invitation:9');
  const first = dedupeKeys.account('verification', 5, 'secret-token-one');
  const second = dedupeKeys.account('verification', 5, 'secret-token-two');
  assert.notEqual(first, second, 'a new token is a new mail');
  assert.equal(first, dedupeKeys.account('verification', 5, 'secret-token-one'), 'the same event is the same mail');
  assert.ok(!first.includes('secret-token'), 'the key must not leak the token');
  assert.notEqual(dedupeKeys.account('password-reset', 5, 'secret-token-one'), first);
  assert.notEqual(dedupeKeys.newsletterConfirm(3, 'a-token'), dedupeKeys.newsletterConfirm(3, 'b-token'));
  assert.notEqual(dedupeKeys.newsletterConfirm(3, 'a-token'), dedupeKeys.notifyConfirm(3, 'a-token'));
  for (const key of [first, dedupeKeys.orderConfirmation('X'.repeat(64)), dedupeKeys.newsletterConfirm(123456, 'tok')]) assert.ok(key.length <= MAX_DEDUPE_KEY_LENGTH);
});

test('reply notifications are limited to one per thread per member per clock hour', () => {
  const hour = 3_600_000;
  const base = Date.UTC(2026, 10, 12, 10, 5, 0);
  assert.equal(dedupeKeys.threadReply(42, 7, base), dedupeKeys.threadReply(42, 7, base + 50 * 60_000 - 5 * 60_000));
  assert.notEqual(dedupeKeys.threadReply(42, 7, base), dedupeKeys.threadReply(42, 7, base + hour));
  assert.notEqual(dedupeKeys.threadReply(42, 7, base), dedupeKeys.threadReply(43, 7, base));
  assert.notEqual(dedupeKeys.threadReply(42, 7, base), dedupeKeys.threadReply(42, 8, base));
});

test('the dev outbox filename is deterministic per mail and matches the inbox filter', () => {
  const id = messageIdFor('order-confirmation:ABCD1234EFGH5678');
  assert.match(id, /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-a[a-f0-9]{3}-[a-f0-9]{12}$/);
  assert.match(`${id}.json`, /^[a-f0-9-]{36}\.json$/);
  assert.equal(id, messageIdFor('order-confirmation:ABCD1234EFGH5678'));
  assert.notEqual(id, messageIdFor('order-confirmation:ABCD1234EFGH5679'));
});

test('confirmation tokens are single-use secrets stored only as hashes; unsubscribe tokens are tamper-proof', () => {
  const token = tokens.newConfirmToken();
  assert.equal(tokens.isConfirmTokenShape(token), true);
  assert.notEqual(token, tokens.newConfirmToken());
  assert.match(tokens.hashConfirmToken(token), /^[0-9a-f]{64}$/);
  assert.notEqual(tokens.hashConfirmToken(token), token);
  for (const bad of ['', 'short', `${token}x`, token.slice(1), 'a'.repeat(43) + '!', null, undefined, 5]) assert.equal(tokens.isConfirmTokenShape(bad), false);

  const secret = env.cookieSecret;
  const subject = { email: 'guest@example.invalid', kind: 'DROP_NOTIFY', topic: 'identity' };
  const unsubscribe = tokens.makeUnsubscribeToken(secret, subject);
  assert.deepEqual(tokens.verifyUnsubscribeToken(secret, unsubscribe), subject);
  assert.equal(unsubscribe, tokens.makeUnsubscribeToken(secret, subject), 'stateless: the same subject always yields the same link');
  const [payload, mac] = unsubscribe.split('.');
  const other = Buffer.from(JSON.stringify(['victim@example.invalid', 'DROP_NOTIFY', 'identity'])).toString('base64url');
  for (const bad of [`${other}.${mac}`, `${payload}.${mac.slice(1)}`, `${payload}.`, payload, '', 'a.b.c', null, undefined]) assert.equal(tokens.verifyUnsubscribeToken(secret, bad), null);
  assert.equal(tokens.verifyUnsubscribeToken('another cookie secret value for the test', unsubscribe), null);
});

test('drop topics and signup sources are validated shapes, never references', () => {
  for (const good of ['identity', 'drop-01', 'a', 'freedom-and-desire']) assert.equal(tokens.isTopicSlug(good), true, good);
  for (const bad of ['', 'Identity', 'drop 01', 'drop--01', '-drop', 'drop-', '../x', 'a'.repeat(65), "x'--", null, 5]) assert.equal(tokens.isTopicSlug(bad), false, String(bad));
  for (const good of ['footer', 'drop-teaser', 'worlds-angels']) assert.equal(tokens.isSourceLabel(good), true);
  for (const bad of ['', 'Footer', 'a b', 'x'.repeat(41), '<script>', undefined]) assert.equal(tokens.isSourceLabel(bad), false);
});
