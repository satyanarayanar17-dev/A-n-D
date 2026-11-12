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

test('every mail kind links only to an allowlisted storefront route with exactly its own parameter', () => {
  const origin = 'http://127.0.0.1:3000';
  for (const link of [
    `${origin}/account/verify-email?token=test-value`,
    `${origin}/order/ABCD1234EFGH5678?t=receipt.value`,
    `${origin}/order/ab-12_CD?t=x`,
    `${origin}/newsletter/confirm?token=test-value`,
    `${origin}/newsletter/unsubscribe?token=test-value`,
    `${origin}/notify/confirm?token=test-value`,
    `${origin}/notify/unsubscribe?token=test-value`,
    `${origin}/after-hours/join?invite=test-value`,
    `${origin}/after-hours/threads/42`,
  ]) assert.equal(localAccountLink(link), link, link);
  for (const link of [
    `${origin}/order/ABC?t=x`,
    `${origin}/order/ABCD1234EFGH5678`,
    `${origin}/order/ABCD1234EFGH5678?token=x`,
    `${origin}/order/ABCD1234EFGH5678/extra?t=x`,
    `${origin}/order/ABCD1234EFGH5678?t=x&token=y`,
    `${origin}/order/ABCD1234EFGH5678?t=x#frag`,
    `${origin}/newsletter/other?token=x`,
    `${origin}/newsletter/confirm?t=x`,
    `${origin}/notify/confirm/?token=x`,
    `${origin}/after-hours/join?token=test-value`,
    `${origin}/after-hours/join`,
    `${origin}/after-hours/join?invite=a&invite=b`,
    `${origin}/after-hours/threads/42?x=1`,
    `${origin}/after-hours/threads/abc`,
    `${origin}/after-hours/threads/42/edit`,
    `${origin}/after-hours/home`,
    `${origin}/account/verify?token=a&token=b`,
    `${origin}/account/verify-email?token=${'x'.repeat(2049)}`,
    `${origin}//evil.example/account/verify?token=x`,
    'https://127.0.0.1:3000/order/ABCD1234EFGH5678?t=x',
    'http://localhost:3000/order/ABCD1234EFGH5678?t=x',
  ]) assert.equal(localAccountLink(link), null, link);
});

test('financial display respects currency units and rejects unsafe aggregates', () => {
  assert.equal(moneyLabel(199900, 'INR'), '₹1,999.00');
  assert.equal(moneyLabel(1999, 'JPY'), 'JP¥1,999');
  assert.equal(moneyLabel(Number.NaN, 'INR'), 'Unavailable');
  assert.equal(moneyLabel(1.5, 'INR'), 'Unavailable');
  assert.equal(moneyLabel(Number.MAX_SAFE_INTEGER + 1, 'INR'), 'Unavailable');
});
