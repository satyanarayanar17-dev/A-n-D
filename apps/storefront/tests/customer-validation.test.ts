import assert from 'node:assert/strict';
import test from 'node:test';
import { address, email, password } from '../src/lib/customer-validation.ts';

function form(values: Record<string, string>) { const result = new FormData(); for (const [key, value] of Object.entries(values)) result.set(key, value); return result; }
test('new passwords require 12 characters and never exceed the bcrypt UTF-8 byte boundary', () => {
  assert.equal(password(form({ password: 'a'.repeat(12) })), 'a'.repeat(12));
  assert.equal(password(form({ password: 'é'.repeat(36) })), 'é'.repeat(36));
  assert.equal(password(form({ password: '😀'.repeat(18) })), '😀'.repeat(18));
  for (const value of ['short', 'a'.repeat(73), 'é'.repeat(37), '😀'.repeat(19)]) assert.throws(() => password(form({ password: value })));
  assert.equal(password(form({ password: 'legacy' }), 'password', false), 'legacy');
});
test('email normalization rejects missing or oversized email addresses', () => {
  assert.equal(email(form({ emailAddress: '  Test@Example.COM ' })), 'test@example.com');
  for (const value of ['invalid', 'a@', 'a'.repeat(255) + '@example.com']) assert.throws(() => email(form({ emailAddress: value })));
});
test('checkout address rejects missing delivery information and invalid country/phone', () => {
  const valid = { fullName: 'Test Shopper', streetLine1: '10 Test Street', streetLine2: '', city: 'Pune', province: 'Maharashtra', postalCode: '411001', countryCode: 'IN', phoneNumber: '+91 9000000000' };
  assert.equal(address(form(valid)).countryCode, 'IN');
  assert.throws(() => address(form({ ...valid, streetLine1: '' })));
  assert.throws(() => address(form({ ...valid, countryCode: '..' })));
  assert.throws(() => address(form({ ...valid, phoneNumber: '<script>' })));
});
