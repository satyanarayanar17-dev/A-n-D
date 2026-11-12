const { test, beforeEach, after } = require('node:test');
const assert = require('node:assert/strict');

// Hermetic: the real apps/commerce/.env is loaded by environment.ts at require time, so every
// payment, mail and forwarding variable is reset before each test.
const fixture = {
  APP_ENV: 'development',
  NODE_ENV: 'test',
  DATABASE_URL: 'postgresql://ad_dev:TEST_ONLY_NEVER_CONNECT@127.0.0.1:55432/angels_demons',
  COOKIE_SECRET: 'TEST_ONLY_COOKIE_SECRET_NEVER_USED_BY_A_SERVER',
  SUPERADMIN_USERNAME: 'test-admin@example.invalid',
  SUPERADMIN_PASSWORD: 'TEST_ONLY_PASSWORD_NEVER_USED_BY_A_SERVER',
  SHOP_ORIGIN: 'http://127.0.0.1:3000',
  ORIGINAL_MEDIA_ORIGIN: 'http://127.0.0.1:3000',
};
const variable = ['PAYMENT_MODE', 'RAZORPAY_KEY_ID', 'RAZORPAY_KEY_SECRET', 'RAZORPAY_WEBHOOK_SECRET', 'RAZORPAY_API_BASE', 'PAYMENT_HOLD_MINUTES', 'FORWARD_SECRET', 'MAIL_TRANSPORT', 'AD_COMMERCE_METADATA_ONLY'];
const keys = [...Object.keys(fixture), ...variable];
const original = Object.fromEntries(keys.map(key => [key, process.env[key]]));

function reset() {
  for (const key of variable) delete process.env[key];
  Object.assign(process.env, fixture);
}
reset();
require('ts-node/register/transpile-only');
const environment = require('../src/environment');
const { readEnvironment, deriveMockRazorpayCredentials, validateRazorpayBase } = environment;
beforeEach(reset);
after(() => {
  for (const key of keys) {
    if (original[key] === undefined) delete process.env[key];
    else process.env[key] = original[key];
  }
});

const test_keys = { RAZORPAY_KEY_ID: 'rzp_test_ABCdef123456', RAZORPAY_KEY_SECRET: 'sixteen-chars-min-secret', RAZORPAY_WEBHOOK_SECRET: 'another-sixteen-char-secret' };
const set = values => { for (const [key, value] of Object.entries(values)) process.env[key] = value; };

test('code defaults are the safe ones: simulator, no gateway, no forwarding trust, local-file mail', () => {
  const env = readEnvironment();
  assert.equal(env.paymentMode, 'simulator');
  assert.equal(env.razorpay, null);
  assert.equal(env.paymentHoldMinutes, 15);
  assert.equal(env.forwardSecret, null);
  assert.equal(env.mailTransport, 'local-file');
});

test('metadata-only schema build stays valid and is a simulator with no secrets', () => {
  for (const key of Object.keys(fixture)) delete process.env[key];
  process.env.AD_COMMERCE_METADATA_ONLY = '1';
  const env = readEnvironment();
  assert.equal(env.paymentMode, 'simulator');
  assert.equal(env.razorpay, null);
  assert.equal(env.forwardSecret, null);
  assert.equal(env.mailTransport, 'local-file');
});

test('simulator mode reads no Razorpay setting, so stray values cannot break startup', () => {
  set({ PAYMENT_MODE: 'simulator', RAZORPAY_KEY_SECRET: 'x', RAZORPAY_API_BASE: 'https://evil.example/v1' });
  assert.equal(readEnvironment().razorpay, null);
});

for (const mode of ['PAYMENT_MODE=live', 'PAYMENT_MODE=razorpay', 'PAYMENT_MODE=razorpay-live', 'PAYMENT_MODE=SIMULATOR', 'PAYMENT_MODE=razorpay-mock ;']) {
  test(`an unknown payment mode is refused: ${mode}`, () => {
    const [name, value] = mode.split('=');
    set({ [name]: value });
    assert.throws(readEnvironment, /PAYMENT_MODE/);
  });
}

for (const mode of ['simulator', 'razorpay-mock', 'razorpay-test']) {
  for (const key of ['rzp_live_abcdef123456', 'RZP_LIVE_abcdef123456', 'rzp_live_']) {
    test(`a live key is always rejected (${mode}, ${key})`, () => {
      set({ PAYMENT_MODE: mode, ...test_keys, RAZORPAY_KEY_ID: key });
      if (mode === 'razorpay-test') set({ RAZORPAY_API_BASE: 'https://api.razorpay.com/v1' });
      assert.throws(readEnvironment, /live key/);
    });
  }
}

test('mock mode derives deterministic local credentials from COOKIE_SECRET when none are configured', () => {
  set({ PAYMENT_MODE: 'razorpay-mock' });
  const env = readEnvironment();
  const derived = deriveMockRazorpayCredentials(fixture.COOKIE_SECRET);
  assert.deepEqual(env.razorpay, { ...derived, apiBase: 'http://127.0.0.1:3003/v1' });
  assert.match(derived.keyId, /^rzp_test_[0-9a-f]{14}$/);
  assert.match(derived.keySecret, /^[0-9a-f]{32}$/);
  assert.notEqual(derived.keySecret, derived.webhookSecret);
  assert.deepEqual(deriveMockRazorpayCredentials(fixture.COOKIE_SECRET), derived);
  assert.notDeepEqual(deriveMockRazorpayCredentials('another cookie secret value for the derivation'), derived);
});

test('mock mode accepts explicit rzp_test_ credentials and a loopback http base', () => {
  set({ PAYMENT_MODE: 'razorpay-mock', ...test_keys, RAZORPAY_API_BASE: 'http://127.0.0.1:4010/v1' });
  assert.deepEqual(readEnvironment().razorpay, {
    keyId: test_keys.RAZORPAY_KEY_ID, keySecret: test_keys.RAZORPAY_KEY_SECRET, webhookSecret: test_keys.RAZORPAY_WEBHOOK_SECRET, apiBase: 'http://127.0.0.1:4010/v1',
  });
});

for (const base of [
  'https://127.0.0.1:3003/v1', 'http://localhost:3003/v1', 'http://0.0.0.0:3003/v1', 'http://192.168.1.20:3003/v1', 'http://[::1]:3003/v1',
  'https://api.razorpay.com/v1', 'http://127.0.0.1:3003/v2', 'http://127.0.0.1:3003', 'http://127.0.0.1:3003/v1/', 'http://127.0.0.1:3003/v1?host=x',
  'http://127.0.0.1:3003/v1#x', 'http://user:pass@127.0.0.1:3003/v1', 'not a url', 'http://127.0.0.1.evil.example/v1',
]) {
  test(`mock mode requires a loopback http base: ${base}`, () => {
    set({ PAYMENT_MODE: 'razorpay-mock', RAZORPAY_API_BASE: base });
    assert.throws(readEnvironment, /RAZORPAY_API_BASE/);
  });
}

for (const [name, change] of [
  ['a non-test key id', { RAZORPAY_KEY_ID: 'rzp_prod_ABCdef123456' }],
  ['a bare key id', { RAZORPAY_KEY_ID: 'ABCdef123456' }],
  ['a too-short key id', { RAZORPAY_KEY_ID: 'rzp_test_ab' }],
  ['a short key secret', { RAZORPAY_KEY_SECRET: 'short' }],
  ['a short webhook secret', { RAZORPAY_WEBHOOK_SECRET: 'fifteen-chars-x' }],
  ['a placeholder key secret', { RAZORPAY_KEY_SECRET: 'REPLACE_WITH_AT_LEAST_16_CHARACTERS' }],
  ['a placeholder webhook secret', { RAZORPAY_WEBHOOK_SECRET: 'REPLACE_WITH_AT_LEAST_16_CHARACTERS' }],
]) {
  for (const mode of ['razorpay-mock', 'razorpay-test']) {
    test(`${mode} rejects ${name}`, () => {
      set({ PAYMENT_MODE: mode, ...test_keys, ...change });
      if (mode === 'razorpay-test') set({ RAZORPAY_API_BASE: 'https://api.razorpay.com/v1' });
      assert.throws(readEnvironment, /RAZORPAY_|Replace all example/);
    });
  }
}

test('test mode uses Razorpay\'s API by default and never derives credentials', () => {
  set({ PAYMENT_MODE: 'razorpay-test', ...test_keys });
  const env = readEnvironment();
  assert.equal(env.razorpay.apiBase, 'https://api.razorpay.com/v1');
  assert.equal(env.razorpay.keyId, test_keys.RAZORPAY_KEY_ID);
  for (const missing of ['RAZORPAY_KEY_ID', 'RAZORPAY_KEY_SECRET', 'RAZORPAY_WEBHOOK_SECRET']) {
    reset(); set({ PAYMENT_MODE: 'razorpay-test', ...test_keys }); delete process.env[missing];
    assert.throws(readEnvironment, new RegExp(`Missing ${missing}`));
  }
});

for (const base of [
  'https://api.razorpay.com/v1/', 'http://api.razorpay.com/v1', 'https://api.razorpay.com', 'https://api.razorpay.com/v2', 'https://API.razorpay.com/v1',
  'https://evil.example/v1', 'https://api.razorpay.com.evil.example/v1', 'http://127.0.0.1:3003/v1', 'https://api.razorpay.com:8443/v1',
]) {
  test(`test mode accepts only https://api.razorpay.com/v1 as base: ${base}`, () => {
    set({ PAYMENT_MODE: 'razorpay-test', ...test_keys, RAZORPAY_API_BASE: base });
    assert.throws(readEnvironment, /RAZORPAY_API_BASE/);
  });
}

test('base validation is a pure helper that normalises the accepted mock origin', () => {
  assert.equal(validateRazorpayBase('razorpay-mock', 'http://127.0.0.1:3003/v1'), 'http://127.0.0.1:3003/v1');
  assert.equal(validateRazorpayBase('razorpay-test', 'https://api.razorpay.com/v1'), 'https://api.razorpay.com/v1');
  assert.throws(() => validateRazorpayBase('razorpay-test', 'http://127.0.0.1:3003/v1'));
});

for (const [value, ok] of [['1', true], ['15', true], ['120', true], ['0', false], ['121', false], ['-1', false], ['1.5', false], ['abc', false], ['15 minutes', false], ['1e1', false]]) {
  test(`PAYMENT_HOLD_MINUTES ${ok ? 'accepts' : 'rejects'} ${value}`, () => {
    set({ PAYMENT_HOLD_MINUTES: value });
    if (ok) assert.equal(readEnvironment().paymentHoldMinutes, Number(value));
    else assert.throws(readEnvironment, /PAYMENT_HOLD_MINUTES/);
  });
}

test('FORWARD_SECRET is optional, but when present it must be a long, non-placeholder secret', () => {
  assert.equal(readEnvironment().forwardSecret, null);
  set({ FORWARD_SECRET: 'f'.repeat(32) });
  assert.equal(readEnvironment().forwardSecret, 'f'.repeat(32));
  set({ FORWARD_SECRET: 'f'.repeat(31) });
  assert.throws(readEnvironment, /FORWARD_SECRET/);
  set({ FORWARD_SECRET: 'REPLACE_WITH_AT_LEAST_32_RANDOM_CHARACTERS' });
  assert.throws(readEnvironment, /Replace all example credentials/);
});

test('MAIL_TRANSPORT accepts only local-file', () => {
  set({ MAIL_TRANSPORT: 'local-file' });
  assert.equal(readEnvironment().mailTransport, 'local-file');
  for (const value of ['smtp', 'ses', 'sendgrid', 'LOCAL-FILE', 'null', 'resend']) {
    set({ MAIL_TRANSPORT: value });
    assert.throws(readEnvironment, /MAIL_TRANSPORT/);
  }
});

test('payment settings never relax the existing guards', () => {
  set({ PAYMENT_MODE: 'razorpay-mock', ...test_keys });
  process.env.APP_ENV = 'production';
  assert.throws(readEnvironment, /Only APP_ENV=development/);
  process.env.APP_ENV = 'development';
  process.env.SHOP_ORIGIN = 'https://remote.invalid';
  assert.throws(readEnvironment, /SHOP_ORIGIN/);
});
