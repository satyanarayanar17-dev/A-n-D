const { test } = require('node:test');
const assert = require('node:assert/strict');
const { createHmac } = require('node:crypto');
require('ts-node/register/transpile-only');
const { mintReceipt, verifyReceipt, deriveKey, RECEIPT_COOKIE_TTL_SECONDS, RECEIPT_LINK_TTL_SECONDS } = require('../src/plugins/local-workflows/receipt');

const secret = 'TEST_ONLY_COOKIE_SECRET_NEVER_USED_BY_A_SERVER';
const now = Date.UTC(2026, 10, 12, 10, 0, 0);
const code = 'ABCD1234EFGH5678';
const decode = token => JSON.parse(Buffer.from(token.split('.')[0], 'base64url').toString('utf8'));
const resign = payload => `${payload}.${createHmac('sha256', Buffer.from(deriveKey(secret, 'ad-receipt-v1'))).update(payload).digest('base64url')}`;

test('a receipt verifies for its own order code until it expires', () => {
  const token = mintReceipt(secret, code, RECEIPT_COOKIE_TTL_SECONDS, now);
  assert.match(token, /^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/);
  assert.deepEqual(decode(token), { c: code, e: Math.floor(now / 1000) + RECEIPT_COOKIE_TTL_SECONDS });
  assert.equal(verifyReceipt(secret, token, code, now), true);
  assert.equal(verifyReceipt(secret, token, code, now + (RECEIPT_COOKIE_TTL_SECONDS - 1) * 1000), true);
});

test('the cookie receipt lasts 48 hours and the mail-link receipt 30 days', () => {
  assert.equal(RECEIPT_COOKIE_TTL_SECONDS, 48 * 3600);
  assert.equal(RECEIPT_LINK_TTL_SECONDS, 30 * 86400);
  const cookie = mintReceipt(secret, code, RECEIPT_COOKIE_TTL_SECONDS, now);
  const link = mintReceipt(secret, code, RECEIPT_LINK_TTL_SECONDS, now);
  const after3Days = now + 3 * 86400_000;
  assert.equal(verifyReceipt(secret, cookie, code, after3Days), false);
  assert.equal(verifyReceipt(secret, link, code, after3Days), true);
  assert.equal(verifyReceipt(secret, link, code, now + 29 * 86400_000), true);
  assert.equal(verifyReceipt(secret, link, code, now + 31 * 86400_000), false);
});

test('an expired receipt fails exactly at its expiry second', () => {
  const token = mintReceipt(secret, code, 60, now);
  assert.equal(verifyReceipt(secret, token, code, now + 59_000), true);
  assert.equal(verifyReceipt(secret, token, code, now + 60_000), false);
  assert.equal(verifyReceipt(secret, token, code, now + 3_600_000), false);
});

test('a receipt is bound to one order code', () => {
  const token = mintReceipt(secret, code, RECEIPT_COOKIE_TTL_SECONDS, now);
  for (const other of ['ABCD1234EFGH5679', 'abcd1234efgh5678', 'ABCD1234EFGH567', '', code + 'X']) assert.equal(verifyReceipt(secret, token, other, now), false, other);
});

test('a tampered receipt fails: payload, signature, secret or structure', () => {
  const token = mintReceipt(secret, code, RECEIPT_COOKIE_TTL_SECONDS, now);
  const [payload, mac] = token.split('.');
  // Payload edited (a later expiry) and the old MAC kept.
  const longer = Buffer.from(JSON.stringify({ c: code, e: decode(token).e + 86400 })).toString('base64url');
  assert.equal(verifyReceipt(secret, `${longer}.${mac}`, code, now), false);
  // Same edit, re-signed with the wrong key.
  assert.equal(verifyReceipt(secret, `${longer}.${createHmac('sha256', 'wrong').update(longer).digest('base64url')}`, code, now), false);
  // MAC bytes changed, truncated, extended, emptied.
  const flipped = (mac[0] === 'A' ? 'B' : 'A') + mac.slice(1);
  for (const bad of [`${payload}.${flipped}`, `${payload}.${mac.slice(1)}`, `${payload}.${mac}A`, `${payload}.`, `.${mac}`, payload, `${payload}.${mac}.extra`, `${mac}.${payload}`]) {
    assert.equal(verifyReceipt(secret, bad, code, now), false, bad.slice(0, 30));
  }
  // The same token under another secret.
  assert.equal(verifyReceipt('another cookie secret value for the test', token, code, now), false);
});

test('a correctly signed receipt with nonsense claims is still refused', () => {
  const b64 = value => Buffer.from(value).toString('base64url');
  const seconds = Math.floor(now / 1000);
  for (const claims of [
    '{}', '[]', 'null', '"text"', '{not json', JSON.stringify({ c: code }), JSON.stringify({ e: seconds + 100 }), JSON.stringify({ c: 5, e: seconds + 100 }),
    JSON.stringify({ c: code, e: '9999999999' }), JSON.stringify({ c: code, e: seconds + 0.5 }), JSON.stringify({ c: code, e: seconds + RECEIPT_LINK_TTL_SECONDS + 10_000 }),
    JSON.stringify({ c: code, e: seconds - 1 }), JSON.stringify({ c: [code], e: seconds + 100 }),
  ]) assert.equal(verifyReceipt(secret, resign(b64(claims)), code, now), false, claims);
  assert.equal(verifyReceipt(secret, resign(b64(JSON.stringify({ c: code, e: seconds + 100 }))), code, now), true, 'control: the same shape with sane claims passes');
});

test('receipt input of any other type is simply invalid', () => {
  for (const value of [undefined, null, '', 'x', 123, {}, [], true, 'a.b', 'a'.repeat(500), 'é.é', 'a b.c d', '..']) assert.equal(verifyReceipt(secret, value, code, now), false);
});

test('minting refuses malformed codes and lifetimes', () => {
  for (const bad of ['', 'abc', 'a b c d', 'x'.repeat(65), '../etc', 'code with space']) assert.throws(() => mintReceipt(secret, bad, 60, now), /order code/);
  for (const ttl of [0, -1, 1.5, NaN, RECEIPT_LINK_TTL_SECONDS + 1]) assert.throws(() => mintReceipt(secret, code, ttl, now), /lifetime/);
});

test('sub-keys are independent per purpose', () => {
  assert.notDeepEqual(deriveKey(secret, 'ad-receipt-v1'), deriveKey(secret, 'ad-unsub-v1'));
  assert.deepEqual(deriveKey(secret, 'ad-receipt-v1'), deriveKey(secret, 'ad-receipt-v1'));
  assert.notDeepEqual(deriveKey(secret, 'ad-receipt-v1'), deriveKey('another cookie secret value for the test', 'ad-receipt-v1'));
});
