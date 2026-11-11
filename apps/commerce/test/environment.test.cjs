const { test, beforeEach, after } = require('node:test');
const assert = require('node:assert/strict');

// These values never open a connection and are not usable service credentials.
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
const keys = [...Object.keys(fixture), 'AD_COMMERCE_METADATA_ONLY'];
const original = Object.fromEntries(keys.map(key => [key, process.env[key]]));

function reset() {
  Object.assign(process.env, fixture);
  delete process.env.AD_COMMERCE_METADATA_ONLY;
}
reset();
require('ts-node/register/transpile-only');
const { assertEmptyDevelopmentSchema, assertLocalDevelopment, readEnvironment } = require('../src/environment');
beforeEach(reset);
after(() => {
  for (const key of keys) {
    if (original[key] === undefined) delete process.env[key];
    else process.env[key] = original[key];
  }
});

test('accepts the isolated local configuration without contacting a database', () => {
  assert.doesNotThrow(() => assertLocalDevelopment('Test startup'));
  assert.equal(readEnvironment().databaseUrl, fixture.DATABASE_URL);
});

test('schema initialization requires an explicitly empty schema and refuses unknown counts', () => {
  assert.doesNotThrow(() => assertEmptyDevelopmentSchema(0));
  for (const value of [1, 100, -1, NaN, Infinity, undefined]) {
    assert.throws(() => assertEmptyDevelopmentSchema(value), /Refusing to synchronize/);
  }
});

for (const [name, override] of [
  ['a production NODE_ENV', { NODE_ENV: 'production' }],
  ['a production APP_ENV', { APP_ENV: 'production' }],
  ['a missing APP_ENV', { APP_ENV: undefined }],
  ['metadata-only build mode', { AD_COMMERCE_METADATA_ONLY: '1' }],
]) {
  test(`runtime rejects ${name}`, () => {
    for (const [key, value] of Object.entries(override)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
    assert.throws(() => assertLocalDevelopment('Test startup'), /restricted to local development/);
  });
}

test('metadata-only schema build needs no secrets but cannot authorize runtime', () => {
  for (const key of Object.keys(fixture)) delete process.env[key];
  process.env.AD_COMMERCE_METADATA_ONLY = '1';
  const metadata = readEnvironment();
  assert.equal(new URL(metadata.databaseUrl).port, '1');
  assert.match(metadata.cookieSecret, /^METADATA_ONLY/);
  assert.throws(() => assertLocalDevelopment('Test startup'), /restricted to local development/);
});

for (const [name, change] of [
  ['query host override', url => { url.search = '?host=remote.invalid'; }],
  ['query socket override', url => { url.search = '?host=/tmp'; }],
  ['fragment', url => { url.hash = '#override'; }],
  ['remote host', url => { url.hostname = 'remote.invalid'; }],
  ['localhost alias', url => { url.hostname = 'localhost'; }],
  ['wrong port', url => { url.port = '5432'; }],
  ['default port', url => { url.port = ''; }],
  ['privileged user', url => { url.username = 'postgres'; }],
  ['different database', url => { url.pathname = '/postgres'; }],
  ['missing database password', url => { url.password = ''; }],
]) {
  test(`database guard rejects ${name}`, () => {
    const url = new URL(fixture.DATABASE_URL);
    change(url);
    process.env.DATABASE_URL = url.toString();
    assert.throws(readEnvironment, /DATABASE_URL/);
  });
}

test('database guard rejects an explicit non-PostgreSQL protocol', () => {
  process.env.DATABASE_URL = fixture.DATABASE_URL.replace('postgresql:', 'https:');
  assert.throws(readEnvironment, /DATABASE_URL/);
});

for (const name of ['SHOP_ORIGIN', 'ORIGINAL_MEDIA_ORIGIN']) {
  for (const url of [
    'https://remote.invalid',
    'http://127.0.0.1:3000/path',
    'http://user:password@127.0.0.1:3000',
    'http://127.0.0.1:3000?origin=remote.invalid',
    'http://127.0.0.1:3000#fragment',
  ]) {
    test(`${name} rejects a non-origin or non-loopback value: ${url}`, () => {
      process.env[name] = url;
      assert.throws(readEnvironment, new RegExp(name));
    });
  }
}

for (const name of ['DATABASE_URL', 'COOKIE_SECRET', 'SUPERADMIN_USERNAME', 'SUPERADMIN_PASSWORD']) {
  test(`missing ${name} fails closed`, () => {
    delete process.env[name];
    assert.throws(readEnvironment, new RegExp(`Missing ${name}`));
  });
}

for (const name of ['COOKIE_SECRET', 'SUPERADMIN_PASSWORD']) {
  test(`rejects a short ${name}`, () => {
    process.env[name] = 'short';
    assert.throws(readEnvironment, new RegExp(name));
  });
  test(`rejects an example placeholder in ${name}`, () => {
    process.env[name] = 'REPLACE_WITH_AT_LEAST_32_RANDOM_CHARACTERS';
    assert.throws(readEnvironment, /Replace all example credentials/);
  });
}
