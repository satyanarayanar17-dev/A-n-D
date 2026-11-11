const { test } = require('node:test');
const assert = require('node:assert/strict');
require('ts-node/register/transpile-only');
const { validateCustomerPassword, validateAttempt, addressComplete, allowedReturnTransition, boundedText } = require('../src/plugins/local-workflows/rules');
const { inspectLocalGraphqlPayload, LocalRequestBudget } = require('../src/plugins/local-workflows/request-limits');

test('password policy rejects short passwords and bcrypt UTF-8 truncation inputs', () => {
  assert.notEqual(validateCustomerPassword('short'), true);
  assert.equal(validateCustomerPassword('A safe local passphrase'), true);
  assert.equal(validateCustomerPassword('界'.repeat(24)), true);
  assert.notEqual(validateCustomerPassword('界'.repeat(25)), true);
  assert.equal(validateCustomerPassword('😀'.repeat(18)), true);
  assert.notEqual(validateCustomerPassword('😀'.repeat(19)), true);
  assert.notEqual(validateCustomerPassword('😀'.repeat(6)), true);
  assert.notEqual(validateCustomerPassword('a'.repeat(73)), true);
});

test('local payment accepts only explicit outcomes and bounded idempotency keys', () => {
  assert.doesNotThrow(() => validateAttempt('success', 'checkout_01_123456789'));
  assert.doesNotThrow(() => validateAttempt('decline', 'checkout_01_123456789'));
  for (const outcome of ['settled', 'paid', '', 'SUCCESS']) assert.throws(() => validateAttempt(outcome, 'checkout_01_123456789'));
  for (const key of ['', 'short', 'x'.repeat(101), '../checkout_bad_key', 'spaces in key']) assert.throws(() => validateAttempt('success', key));
});

test('checkout requires complete supported shipping and billing address data', () => {
  const address = { fullName: 'Local Customer', streetLine1: 'Test address', city: 'Test city', postalCode: '560001', countryCode: 'IN' };
  assert.equal(addressComplete(address), true);
  for (const key of Object.keys(address)) assert.equal(addressComplete({ ...address, [key]: ' ' }), false);
  assert.equal(addressComplete({ ...address, countryCode: 'US' }), false);
  assert.equal(addressComplete(null), false);
});

test('return decisions follow the allowed lifecycle and terminal states cannot reopen', () => {
  for (const [from, to] of [['REQUESTED', 'APPROVED'], ['REQUESTED', 'REJECTED'], ['APPROVED', 'RECEIVED'], ['RECEIVED', 'COMPLETED'], ['APPROVED', 'APPROVED']]) {
    assert.equal(allowedReturnTransition(from, to), true);
  }
  for (const [from, to] of [['REQUESTED', 'COMPLETED'], ['COMPLETED', 'REQUESTED'], ['REJECTED', 'APPROVED'], ['UNKNOWN', 'APPROVED']]) {
    assert.equal(allowedReturnTransition(from, to), false);
  }
});

test('return reasons are nonempty, bounded and normalized for storage', () => {
  assert.equal(boundedText('  Wrong size received  ', 'Reason'), 'Wrong size received');
  assert.throws(() => boundedText('    ', 'Reason'));
  assert.throws(() => boundedText('x'.repeat(2001), 'Reason'));
});

test('authentication limits inspect real fields rather than client-selected operation names', () => {
  assert.equal(inspectLocalGraphqlPayload({ query: 'mutation InnocentName { alias: login(username:"x",password:"y"){__typename} }' }), 'login');
  assert.equal(inspectLocalGraphqlPayload({ query: 'query { products { totalItems } }' }), null);
  assert.throws(() => inspectLocalGraphqlPayload({ query: 'mutation { a:login(username:"a",password:"a"){__typename} b:login(username:"b",password:"b"){__typename} }' }));
  assert.throws(() => inspectLocalGraphqlPayload([{ query: '{__typename}' }]));
  assert.throws(() => inspectLocalGraphqlPayload({ query: ' '.repeat(32_001) }));
  assert.throws(() => inspectLocalGraphqlPayload({ query: '{ invalid syntax !!! }' }));
});

test('request budgets enforce a window and recover after its expiry', () => {
  let now = 1000;
  const budget = new LocalRequestBudget(() => now);
  assert.equal(budget.consume('local:shop:auth:login', 2, 1000), true);
  assert.equal(budget.consume('local:shop:auth:login', 2, 1000), true);
  assert.equal(budget.consume('local:shop:auth:login', 2, 1000), false);
  assert.equal(budget.consume('local:admin:auth:login', 2, 1000), true);
  now += 1000;
  assert.equal(budget.consume('local:shop:auth:login', 2, 1000), true);
});
