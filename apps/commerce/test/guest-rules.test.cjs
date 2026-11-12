const { test } = require('node:test');
const assert = require('node:assert/strict');
require('ts-node/register/transpile-only');
const rules = require('../src/plugins/local-workflows/guest-rules');
const { forwardSignature, verifyForwardedClient, FORWARD_MAX_AGE_SECONDS } = require('../src/plugins/local-workflows/forwarded-ip');
const { LocalRequestBudget, inspectLocalGraphqlPayload } = require('../src/plugins/local-workflows/request-limits');

test('emails are normalised for comparison and validated simply but strictly', () => {
  assert.equal(rules.normalizeEmail('  Guest.Name@Example.INVALID '), 'guest.name@example.invalid');
  assert.equal(rules.normalizeEmail('ＡＢＣ@example.invalid'), 'abc@example.invalid', 'NFKC folds width variants');
  assert.equal(rules.normalizeEmail(undefined), '');
  assert.equal(rules.normalizeEmail(42), '');
  for (const good of ['a@example.com', 'first.last+tag@sub.example.co.in', 'e2e-1234@example.invalid']) assert.equal(rules.isPlausibleEmail(good), true, good);
  for (const bad of ['', 'plain', '@example.com', 'a@', 'a@b', 'a b@example.com', 'a@exa mple.com', 'a@@example.com', 'a@example..com', 'a@-example.com', '<a>@example.com', 'a@example.com\n', 'a@example.com,b@example.com', `${'a'.repeat(65)}@example.com`, `a@${'b'.repeat(250)}.com`]) {
    assert.equal(rules.isPlausibleEmail(bad), false, JSON.stringify(bad));
  }
});

test('emails match in constant time regardless of case and padding, and never match empty values', () => {
  assert.equal(rules.emailsMatch('Guest@Example.invalid', 'guest@example.invalid'), true);
  assert.equal(rules.emailsMatch(' guest@example.invalid ', 'guest@example.invalid'), true);
  assert.equal(rules.emailsMatch('other@example.invalid', 'guest@example.invalid'), false);
  assert.equal(rules.emailsMatch('guest@example.invalid', 'guest@example.invalid.x'), false);
  assert.equal(rules.emailsMatch('', ''), false);
  assert.equal(rules.emailsMatch(null, undefined), false);
  assert.equal(rules.emailsMatch('guest@example.invalid', ''), false);
});

test('masking keeps only the first letter and the domain', () => {
  assert.equal(rules.maskEmail('Maya.Local@Example.invalid'), 'm***@example.invalid');
  assert.equal(rules.maskEmail('nonsense'), '***');
  assert.equal(rules.maskEmail(''), '***');
});

test('a guest may act only on the order their own session owns, with a contact email and no registered account', () => {
  const base = { sessionActiveOrderId: 12, orderId: 12, customerEmail: 'guest@example.invalid', customerHasUser: false };
  assert.equal(rules.guestMayActOnOrder(base), true);
  assert.equal(rules.guestMayActOnOrder({ ...base, sessionActiveOrderId: '12' }), true, 'ids compare as strings');
  for (const change of [
    { sessionActiveOrderId: 13 }, { sessionActiveOrderId: undefined }, { sessionActiveOrderId: null }, { sessionActiveOrderId: '' },
    { customerEmail: '' }, { customerEmail: '   ' }, { customerEmail: null }, { customerEmail: undefined },
    { customerHasUser: true },
  ]) assert.equal(rules.guestMayActOnOrder({ ...base, ...change }), false, JSON.stringify(change));
});

test('only an unregistered, signed-out shopper can claim a guest order', () => {
  assert.equal(rules.canClaimOrder(false, false), true);
  assert.equal(rules.canClaimOrder(true, false), false, 'the email already has an account: sign in instead');
  assert.equal(rules.canClaimOrder(false, true), false, 'already signed in');
  assert.equal(rules.canClaimOrder(true, true), false);
});

test('the address book is written only for a verified account', () => {
  assert.equal(rules.mayWriteAddressBook({ hasUser: true, userVerified: true }), true);
  assert.equal(rules.mayWriteAddressBook({ hasUser: true, userVerified: false }), false, 'an unverified registration');
  assert.equal(rules.mayWriteAddressBook({ hasUser: false, userVerified: false }), false, 'a guest Customer');
  assert.equal(rules.mayWriteAddressBook({ hasUser: false, userVerified: true }), false);
});

test('order lookup is authorised by exactly one proof, strongest first', () => {
  assert.equal(rules.viewAuthorization({ signedInOwner: true, receiptValid: true, emailMatches: true }), 'owner');
  assert.equal(rules.viewAuthorization({ signedInOwner: false, receiptValid: true, emailMatches: true }), 'receipt');
  assert.equal(rules.viewAuthorization({ signedInOwner: false, receiptValid: false, emailMatches: true }), 'email');
  assert.equal(rules.viewAuthorization({ signedInOwner: false, receiptValid: false, emailMatches: false }), 'none');
});

test('order codes are short, URL-safe tokens', () => {
  for (const good of ['ABCD1234EFGH5678', 'a-b_c-1234']) assert.equal(rules.isOrderCodeShape(good), true);
  for (const bad of ['', 'abc', 'a'.repeat(65), 'code with space', "x'; drop table", '../x', null, undefined, 12345, ['ABCD1234']]) assert.equal(rules.isOrderCodeShape(bad), false);
});

test('forwarded client IP is accepted only with a fresh timestamp and a valid HMAC', () => {
  const secret = 'f'.repeat(32);
  const now = Date.UTC(2026, 10, 12, 10, 0, 0);
  const seconds = Math.floor(now / 1000);
  const headers = (ip, stamp, signature) => ({ 'x-ad-client': ip, 'x-ad-ts': String(stamp), 'x-ad-sig': signature });
  const signed = (ip = '203.0.113.9', stamp = seconds) => headers(ip, stamp, forwardSignature(secret, ip, stamp));
  assert.equal(verifyForwardedClient(signed(), secret, now), '203.0.113.9');
  assert.equal(verifyForwardedClient(signed('2001:db8::1'), secret, now), '2001:db8::1');
  assert.equal(verifyForwardedClient(signed('203.0.113.9', seconds - FORWARD_MAX_AGE_SECONDS), secret, now), '203.0.113.9');
  assert.equal(verifyForwardedClient(signed('203.0.113.9', seconds - FORWARD_MAX_AGE_SECONDS - 1), secret, now), null, 'stale');
  assert.equal(verifyForwardedClient(signed('203.0.113.9', seconds + FORWARD_MAX_AGE_SECONDS + 1), secret, now), null, 'from the future');
  assert.equal(verifyForwardedClient(signed(), null, now), null, 'no FORWARD_SECRET: nothing is ever trusted');
  assert.equal(verifyForwardedClient(signed(), 'g'.repeat(32), now), null, 'wrong secret');
  assert.equal(verifyForwardedClient(headers('198.51.100.7', seconds, forwardSignature(secret, '203.0.113.9', seconds)), secret, now), null, 'signature of another ip');
  assert.equal(verifyForwardedClient(headers('203.0.113.9', seconds, forwardSignature(secret, '203.0.113.9', seconds - 1)), secret, now), null, 'signature of another timestamp');
  for (const bad of [
    undefined, {}, { 'x-ad-client': '203.0.113.9' }, headers('not-an-ip', seconds, 'a'.repeat(64)), headers('203.0.113.9', 'abc', 'a'.repeat(64)),
    headers('203.0.113.9', seconds, 'A'.repeat(64)), headers('203.0.113.9', seconds, 'a'.repeat(63)), headers('1.2.3.4, 5.6.7.8', seconds, 'a'.repeat(64)),
    { ...signed(), 'x-ad-client': ['203.0.113.9', '198.51.100.7'] },
  ]) assert.equal(verifyForwardedClient(bad, secret, now), null);
});

test('setCustomerForOrder is limited like the authentication fields and cannot be alias-batched', () => {
  assert.equal(inspectLocalGraphqlPayload({ query: 'mutation($i:CreateCustomerInput!){ setCustomerForOrder(input:$i){__typename} }' }), 'setCustomerForOrder');
  assert.equal(inspectLocalGraphqlPayload({ query: 'mutation($i:CreateCustomerInput!){ guestSetup: setCustomerForOrder(input:$i){__typename} }' }), 'setCustomerForOrder', 'an alias does not hide the field');
  assert.throws(() => inspectLocalGraphqlPayload({ query: 'mutation($i:CreateCustomerInput!){ a: setCustomerForOrder(input:$i){__typename} b: setCustomerForOrder(input:$i){__typename} }' }));
  assert.throws(() => inspectLocalGraphqlPayload({ query: 'mutation($i:CreateCustomerInput!){ setCustomerForOrder(input:$i){__typename} login(username:"a",password:"b"){__typename} }' }));
});

test('a budget can be asked whether a key is used up without spending from it', () => {
  let now = 0;
  const budget = new LocalRequestBudget(() => now);
  assert.equal(budget.exhausted('code', 2), false, 'an unknown key is never exhausted');
  budget.consume('code', 2, 1000);
  assert.equal(budget.exhausted('code', 2), false);
  budget.consume('code', 2, 1000);
  assert.equal(budget.exhausted('code', 2), true);
  assert.equal(budget.exhausted('code', 2), true, 'asking again changes nothing');
  assert.equal(budget.consume('code', 2, 1000), false);
  now += 1000;
  assert.equal(budget.exhausted('code', 2), false, 'the window ended');
});

test('a request budget serves the order-lookup limits: five attempts per code, then nothing until the window ends', () => {
  let now = 0;
  const perCode = new LocalRequestBudget(() => now);
  const window = 15 * 60_000;
  for (let attempt = 1; attempt <= 5; attempt++) assert.equal(perCode.consume('ABCD1234EFGH5678', 5, window), true, `attempt ${attempt}`);
  assert.equal(perCode.consume('ABCD1234EFGH5678', 5, window), false, 'the sixth is limited');
  assert.equal(perCode.consume('ZZZZ1234EFGH5678', 5, window), true, 'another code is unaffected');
  now += window;
  assert.equal(perCode.consume('ABCD1234EFGH5678', 5, window), true, 'the window ended');
});
