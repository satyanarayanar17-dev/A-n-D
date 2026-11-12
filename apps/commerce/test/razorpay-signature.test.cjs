const { test } = require('node:test');
const assert = require('node:assert/strict');
const { createHmac } = require('node:crypto');
require('ts-node/register/transpile-only');
const { paymentSignature, verifyPaymentSignature, webhookSignature, verifyWebhookSignature, hmacHex } = require('../src/plugins/razorpay/signature');

// Independent reference implementation: the spec, written out, not the code under test.
const reference = (secret, message) => createHmac('sha256', secret).update(message).digest('hex');
const keySecret = 'test-key-secret-0123456789abcdef';
const webhookSecret = 'test-webhook-secret-0123456789abcdef';
const orderId = 'order_ABCdef1234567';
const paymentId = 'pay_ABCdef1234567';

test('checkout signature is HMAC-SHA256 hex of "order_id|payment_id" with the key secret', () => {
  const expected = reference(keySecret, `${orderId}|${paymentId}`);
  assert.equal(paymentSignature(keySecret, orderId, paymentId), expected);
  assert.equal(verifyPaymentSignature(keySecret, orderId, paymentId, expected), true);
});

test('checkout signature rejects every way of getting it wrong', () => {
  const good = reference(keySecret, `${orderId}|${paymentId}`);
  const flipped = (good[0] === 'a' ? 'b' : 'a') + good.slice(1);
  for (const [name, value] of [
    ['a flipped character', flipped],
    ['the wrong secret', reference('another-secret-0123456789abcdef', `${orderId}|${paymentId}`)],
    ['swapped ids', reference(keySecret, `${paymentId}|${orderId}`)],
    ['no separator', reference(keySecret, `${orderId}${paymentId}`)],
    ['upper-case hex', good.toUpperCase()],
    ['a truncated value', good.slice(0, 63)],
    ['an over-long value', `${good}0`],
    ['whitespace padding', ` ${good}`],
    ['an empty string', ''],
    ['null', null], ['undefined', undefined], ['a number', 123], ['an array', [good]], ['an object', { toString: () => good }],
  ]) assert.equal(verifyPaymentSignature(keySecret, orderId, paymentId, value), false, name);
});

test('checkout signature is bound to both ids and cannot be shifted across the separator', () => {
  const good = paymentSignature(keySecret, orderId, paymentId);
  assert.equal(verifyPaymentSignature(keySecret, orderId, 'pay_Other1234567', good), false);
  assert.equal(verifyPaymentSignature(keySecret, 'order_Other1234567', paymentId, good), false);
  // "a|b" + "c" and "a" + "b|c" would hash alike; ids containing the separator are refused outright.
  const shifted = reference(keySecret, 'order_x|pay_y|pay_z');
  assert.equal(verifyPaymentSignature(keySecret, 'order_x|pay_y', 'pay_z', shifted), false);
  assert.equal(verifyPaymentSignature(keySecret, 'order_x', 'pay_y|pay_z', shifted), false);
  for (const [o, p] of [['', paymentId], [orderId, ''], [null, paymentId], [orderId, undefined], [1, 2]]) assert.equal(verifyPaymentSignature(keySecret, o, p, good), false);
});

test('webhook signature is HMAC-SHA256 hex of the raw bytes with the webhook secret', () => {
  const raw = Buffer.from('{"event":"payment.captured","payload":{"payment":{"entity":{"id":"pay_ABCdef1234567"}}}}');
  const expected = reference(webhookSecret, raw);
  assert.equal(webhookSignature(webhookSecret, raw), expected);
  assert.equal(hmacHex(webhookSecret, raw), expected);
  assert.equal(verifyWebhookSignature(webhookSecret, raw, expected), true);
});

test('a re-serialised webhook body fails verification (the bytes that arrived are what is signed)', () => {
  const raw = Buffer.from('{ "event": "payment.captured",   "payload": { "payment": { "entity": { "id": "pay_ABCdef1234567", "amount": 199900 } } } }');
  const signature = reference(webhookSecret, raw);
  assert.equal(verifyWebhookSignature(webhookSecret, raw, signature), true);
  const reserialised = Buffer.from(JSON.stringify(JSON.parse(raw.toString('utf8'))));
  assert.notEqual(reserialised.toString(), raw.toString());
  assert.equal(verifyWebhookSignature(webhookSecret, reserialised, signature), false);
  assert.equal(verifyWebhookSignature(webhookSecret, Buffer.from(`${raw.toString()}\n`), signature), false);
  assert.equal(verifyWebhookSignature(webhookSecret, Buffer.from(raw.toString().replace('199900', '100')), signature), false);
});

test('webhook signature rejects the wrong secret, the checkout secret, a parsed body and malformed signatures', () => {
  const raw = Buffer.from('{"event":"order.paid"}');
  const signature = reference(webhookSecret, raw);
  assert.equal(verifyWebhookSignature('another-webhook-secret-0123456789', raw, signature), false);
  assert.equal(verifyWebhookSignature(webhookSecret, raw, reference(keySecret, raw)), false);
  assert.equal(verifyWebhookSignature(webhookSecret, raw.toString(), signature), false, 'a string is not the raw body');
  assert.equal(verifyWebhookSignature(webhookSecret, JSON.parse(raw.toString()), signature), false, 'a parsed object is not the raw body');
  assert.equal(verifyWebhookSignature(webhookSecret, undefined, signature), false);
  assert.equal(verifyWebhookSignature(webhookSecret, Buffer.alloc(0), signature), false);
  for (const bad of [undefined, null, '', signature.toUpperCase(), signature.slice(1), `${signature}ab`, 'z'.repeat(64), [signature]]) {
    assert.equal(verifyWebhookSignature(webhookSecret, raw, bad), false);
  }
});
