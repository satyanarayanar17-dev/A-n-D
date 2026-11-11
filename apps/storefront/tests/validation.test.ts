import assert from 'node:assert/strict';
import test from 'node:test';
import { idInput, money, quantityInput } from '../src/lib/validation.ts';

test('cart quantities reject coercion, fractions, zero and out-of-range values', () => {
  for (const value of ['', '0', '-1', '1.5', '1e1', ' 1', '01', '11', 1, null]) assert.equal(quantityInput(value), null);
  assert.equal(quantityInput('1'), 1);
  assert.equal(quantityInput('10'), 10);
});
test('cart identifiers allow scalar commerce IDs without accepting arbitrary strings', () => {
  assert.equal(idInput('12'), '12');
  assert.equal(idInput('a-b_c'), 'a-b_c');
  for (const value of ['', 'a'.repeat(81), ['1'], '{id:1}', null]) assert.equal(idInput(value), null);
});
test('money respects the currency minor-unit exponent', () => {
  assert.equal(money(199900, 'INR'), '₹1,999.00');
  assert.equal(money(100, 'JPY'), 'JP¥100');
  assert.throws(() => money(12.5, 'INR'));
});
