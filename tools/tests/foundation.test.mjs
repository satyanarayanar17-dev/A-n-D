import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile, access } from 'node:fs/promises';
import path from 'node:path';
import { root, parseEnv, validateLocalDatabase } from '../local-config.mjs';

test('shared catalog exactly preserves the approved 13-product source and existing artwork', async () => {
  const original = await readFile(path.join(root, 'dist/catalog.js'), 'utf8');
  const products = JSON.parse(await readFile(path.join(root, 'packages/catalog/catalog.json'), 'utf8'));
  assert.deepEqual(products, JSON.parse(original.replace(/^window\.ADCatalog\s*=\s*/, '').replace(/;\s*$/, '')));
  assert.equal(products.length, 13);
  assert.equal(new Set(products.map(p => p.id)).size, 13);
  assert.equal(products.filter(p => p.realm === 'angels').length, 7);
  for (const product of products) for (const key of ['frontCutout', 'backCutout']) await access(path.join(root, 'dist', product[key]));
});

test('database tooling refuses production, alternate hosts, users and databases', () => {
  const development = { APP_ENV: 'development', DATABASE_URL: 'postgresql://ad_dev:secret@127.0.0.1:55432/angels_demons' };
  assert.equal(validateLocalDatabase(development).port, '55432');
  for (const update of [
    { APP_ENV: 'production' },
    { DATABASE_URL: 'postgresql://ad_dev:secret@db.example.com:55432/angels_demons' },
    { DATABASE_URL: 'postgresql://postgres:secret@127.0.0.1:55432/angels_demons' },
    { DATABASE_URL: 'postgresql://ad_dev:secret@127.0.0.1:5432/angels_demons' },
    { DATABASE_URL: 'postgresql://ad_dev:secret@127.0.0.1:55432/other_database' },
    { DATABASE_URL: 'postgresql://ad_dev:secret@127.0.0.1:55432/angels_demons?host=remote.invalid&port=5432' },
    { DATABASE_URL: 'postgresql://ad_dev:secret@127.0.0.1:55432/angels_demons#ignored' },
    { DATABASE_URL: 'postgresql://ad_dev@127.0.0.1:55432/angels_demons' }
  ]) assert.throws(() => validateLocalDatabase({ ...development, ...update }));
});

test('environment parsing keeps secret punctuation and ignores comments', () => {
  assert.deepEqual(parseEnv('# comment\r\nCOOKIE_SECRET="abc=def"\r\nPORT=3001\n'), { COOKIE_SECRET: 'abc=def', PORT: '3001' });
});

test('invalid database URLs do not expose credential input in errors', () => {
  assert.throws(() => validateLocalDatabase({ APP_ENV: 'development', DATABASE_URL: 'postgresql://private-example-secret@[' }), error => {
    assert.equal(error.message.includes('private-example-secret'), false);
    assert.equal('input' in error, false);
    return true;
  });
});
