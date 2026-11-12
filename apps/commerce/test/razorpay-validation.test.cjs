const { test } = require('node:test');
const assert = require('node:assert/strict');
require('ts-node/register/transpile-only');
const { bindingProblem, BINDING_MESSAGES, idsAreWellFormed, RAZORPAY_ORDER_ID, RAZORPAY_PAYMENT_ID, RAZORPAY_REFUND_ID } = require('../src/plugins/razorpay/validation');

const facts = (change = {}) => ({
  order: { id: 7, state: 'ArrangingPayment', totalWithTax: 204900, currencyCode: 'INR', ...change.order },
  session: change.session === null ? null : { orderId: 7, razorpayOrderId: 'order_ABCdef1234567', amountMinor: 204900, currency: 'INR', status: 'CREATED', ...change.session },
  gateway: { orderId: 'order_ABCdef1234567', paymentId: 'pay_ABCdef1234567', amount: 204900, currency: 'INR', status: 'captured', ...change.gateway },
  paymentIdAlreadyUsed: false, ...change.top,
});

test('a captured payment that matches the order, the session, the amount and INR is accepted', () => {
  assert.equal(bindingProblem(facts()), null);
  assert.equal(bindingProblem(facts({ session: { orderId: '7' } })), null, 'ids compare as strings');
});

for (const [name, change, problem] of [
  ['an unknown gateway order', { session: null }, 'UNKNOWN_SESSION'],
  ['a gateway payment id that was already applied', { top: { paymentIdAlreadyUsed: true } }, 'PAYMENT_ID_REUSED'],
  ['a session of another order', { session: { orderId: 8 } }, 'ORDER_MISMATCH'],
  ['a payment made against a different gateway order', { gateway: { orderId: 'order_Different12345' } }, 'GATEWAY_ORDER_MISMATCH'],
  ['a payment without a gateway order', { gateway: { orderId: null } }, 'GATEWAY_ORDER_MISMATCH'],
  ['a payment that is only authorized', { gateway: { status: 'authorized' } }, 'PAYMENT_NOT_CAPTURED'],
  ['a failed payment', { gateway: { status: 'failed' } }, 'PAYMENT_NOT_CAPTURED'],
  ['a refunded payment', { gateway: { status: 'refunded' } }, 'PAYMENT_NOT_CAPTURED'],
  ['a gateway currency other than INR', { gateway: { currency: 'USD' }, session: { currency: 'USD' }, order: { currencyCode: 'USD' } }, 'CURRENCY_MISMATCH'],
  ['an order currency other than INR', { order: { currencyCode: 'USD' } }, 'CURRENCY_MISMATCH'],
  ['a session currency other than INR', { session: { currency: 'USD' } }, 'CURRENCY_MISMATCH'],
  ['a gateway amount below the order total', { gateway: { amount: 100 } }, 'AMOUNT_MISMATCH'],
  ['a gateway amount above the order total', { gateway: { amount: 204901 } }, 'AMOUNT_MISMATCH'],
  ['a fractional gateway amount', { gateway: { amount: 204900.5 } }, 'AMOUNT_MISMATCH'],
  ['a cart that changed after the session started', { order: { totalWithTax: 304900 } }, 'AMOUNT_MISMATCH'],
  ['a session whose amount differs from the order', { session: { amountMinor: 100000 } }, 'AMOUNT_MISMATCH'],
  ['an order that was already paid', { order: { state: 'PaymentSettled' }, session: { status: 'PAID' } }, 'ORDER_ALREADY_PAID'],
  ['an order that already shipped', { order: { state: 'Shipped' } }, 'ORDER_ALREADY_PAID'],
  ['a session that was superseded', { session: { status: 'SUPERSEDED' } }, 'SESSION_SUPERSEDED'],
  ['an order that went back to adding items', { order: { state: 'AddingItems' } }, 'ORDER_NOT_PAYABLE'],
  ['a cancelled order', { order: { state: 'Cancelled' } }, 'ORDER_NOT_PAYABLE'],
]) {
  test(`binding refuses ${name}`, () => {
    assert.equal(bindingProblem(facts(change)), problem);
    assert.ok(BINDING_MESSAGES[problem].length > 10, 'every refusal has a customer-readable message');
  });
}

test('amount, currency and binding are compared against the session AND the order, not just one of them', () => {
  // A forged session row with the paid amount but an order whose total differs must not pass.
  assert.equal(bindingProblem(facts({ order: { totalWithTax: 1 } })), 'AMOUNT_MISMATCH');
  // A matching amount against another order's session must not pass either.
  assert.equal(bindingProblem(facts({ session: { orderId: 99 } })), 'ORDER_MISMATCH');
});

test('gateway ids must have Razorpay\'s shape before they reach a URL or a query', () => {
  assert.equal(RAZORPAY_ORDER_ID.test('order_ABCdef1234567'), true);
  assert.equal(RAZORPAY_PAYMENT_ID.test('pay_ABCdef1234567'), true);
  assert.equal(RAZORPAY_REFUND_ID.test('rfnd_ABCdef1234567'), true);
  for (const bad of ['', 'order_', 'order_ab', 'pay_ABCdef1234567', 'order_ABC def1234567', 'order_../../etc', 'order_ABCdef1234567/../x', 'ORDER_ABCdef1234567', `order_${'a'.repeat(41)}`]) {
    assert.equal(RAZORPAY_ORDER_ID.test(bad), false, bad);
  }
  assert.equal(idsAreWellFormed({ orderId: 'order_ABCdef1234567', paymentId: 'pay_ABCdef1234567' }), true);
  assert.equal(idsAreWellFormed({ orderId: 'order_ABCdef1234567' }), true);
  assert.equal(idsAreWellFormed({ paymentId: 'order_ABCdef1234567' }), false);
  assert.equal(idsAreWellFormed({ orderId: 5, paymentId: 'pay_ABCdef1234567' }), false);
});
