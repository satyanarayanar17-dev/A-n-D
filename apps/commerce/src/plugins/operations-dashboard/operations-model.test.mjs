import test from 'node:test';
import assert from 'node:assert/strict';
import { localAccountLink, moneyLabel } from './operations-model.ts';

test('test-email links stay on approved local account routes', () => {
  assert.equal(localAccountLink('http://127.0.0.1:3000/account/verify?token=test-value'), 'http://127.0.0.1:3000/account/verify?token=test-value');
  assert.equal(localAccountLink('http://127.0.0.1:3000/account/reset-password?token=test-value'), 'http://127.0.0.1:3000/account/reset-password?token=test-value');
  for (const url of [
    'javascript:alert(1)',
    'https://example.com/account/verify?token=test-value',
    'http://127.0.0.1:3000.evil.example/account/verify?token=test-value',
    'http://staff:password@127.0.0.1:3000/account/verify?token=test-value',
    'http://127.0.0.1:3001/account/verify?token=test-value',
    'http://127.0.0.1:3000/admin?token=test-value',
    'http://127.0.0.1:3000/account/verify?token=test-value&redirect=https://example.com',
    'http://127.0.0.1:3000/account/verify?token=test-value#fragment',
    'http://127.0.0.1:3000/account/verify',
    null,
  ]) assert.equal(localAccountLink(url), null);
});

test('financial display respects currency units and rejects unsafe aggregates', () => {
  assert.equal(moneyLabel(199900, 'INR'), '₹1,999.00');
  assert.equal(moneyLabel(1999, 'JPY'), 'JP¥1,999');
  assert.equal(moneyLabel(Number.NaN, 'INR'), 'Unavailable');
  assert.equal(moneyLabel(1.5, 'INR'), 'Unavailable');
  assert.equal(moneyLabel(Number.MAX_SAFE_INTEGER + 1, 'INR'), 'Unavailable');
});
