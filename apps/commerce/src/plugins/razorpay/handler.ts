import { randomUUID } from 'node:crypto';
import { LanguageCode, Payment, PaymentMethodHandler, Refund, TransactionalConnection } from '@vendure/core';
import { assertLocalDevelopment } from '../../environment';
import { initTrustedPayments, trustedPayment } from '../local-workflows/trusted-payment';
import { RAZORPAY_PAYMENT_CODE } from './constants';
import { RazorpayOrder } from './entities';
import { gatewayClient } from './gateway';
import { BINDING_MESSAGES, bindingProblem, RAZORPAY_PAYMENT_ID } from './validation';

let connection: TransactionalConnection;

/**
 * The `razorpay-payment` method. It can create a payment only from inside the settlement flow, which first grants a
 * transaction-scoped trusted flag (see trusted-payment.ts), so a native `addPaymentToOrder(method: "razorpay-payment")`
 * from any client fails exactly like the simulator's native bypass. Even with the flag, everything is re-validated from
 * freshly loaded database rows: the session row is bound to this order, amount === session amount === order total,
 * currency INR, and the gateway payment id has never been used.
 */
export const razorpayPaymentHandler = new PaymentMethodHandler({
  code: RAZORPAY_PAYMENT_CODE,
  description: [{ languageCode: LanguageCode.en, value: 'Razorpay (test mode or local mock): verified on the server, no card data is handled here' }],
  args: {},
  init(injector) { connection = injector.get(TransactionalConnection); initTrustedPayments(connection); },
  createPayment: async (ctx, order, amount, _args, metadata) => {
    assertLocalDevelopment('Razorpay payment');
    const grant = trustedPayment(ctx);
    if (grant?.kind !== 'razorpay') return { amount, state: 'Error', errorMessage: 'Use the Razorpay checkout flow.' };
    const session = await connection.getRepository(ctx, RazorpayOrder).findOne({ where: { id: grant.razorpayOrderRowId } });
    const used = await connection.getRepository(ctx, Payment).count({ where: { method: RAZORPAY_PAYMENT_CODE, transactionId: grant.razorpayPaymentId } });
    const problem = bindingProblem({
      order: { id: order.id, state: order.state, totalWithTax: order.totalWithTax, currencyCode: order.currencyCode },
      session: session ? { orderId: session.orderId, razorpayOrderId: session.razorpayOrderId, amountMinor: session.amountMinor, currency: session.currency, status: session.status } : null,
      gateway: { orderId: grant.razorpayOrderId, paymentId: grant.razorpayPaymentId, amount: grant.amountMinor, currency: grant.currency, status: 'captured' },
      paymentIdAlreadyUsed: used > 0,
    });
    if (problem) return { amount, state: 'Error', errorMessage: BINDING_MESSAGES[problem] };
    const claimed = metadata as { razorpayOrderId?: unknown; razorpayPaymentId?: unknown };
    if (grant.orderId !== Number(order.id) || amount !== grant.amountMinor
      || (claimed.razorpayOrderId !== undefined && claimed.razorpayOrderId !== grant.razorpayOrderId)
      || (claimed.razorpayPaymentId !== undefined && claimed.razorpayPaymentId !== grant.razorpayPaymentId)) {
      return { amount, state: 'Error', errorMessage: 'The payment does not match this order.' };
    }
    return {
      amount, state: 'Settled', transactionId: grant.razorpayPaymentId,
      metadata: { public: { gateway: 'razorpay', razorpayOrderId: grant.razorpayOrderId, method: grant.method }, razorpayOrderId: grant.razorpayOrderId },
    };
  },
  // Payments are created already Settled (single-step capture), so there is nothing left to settle or cancel here.
  settlePayment: async () => { assertLocalDevelopment('Razorpay settlement'); return { success: true }; },
  cancelPayment: async () => { assertLocalDevelopment('Razorpay payment cancellation'); return { success: true }; },
  createRefund: async (ctx, _input, amount, order, payment) => {
    assertLocalDevelopment('Razorpay refund');
    // The native resolver's transaction holds this lock through the refund insert; capacity is re-checked after it.
    const fresh = await connection.getRepository(ctx, Payment).findOneOrFail({ where: { id: payment.id }, lock: { mode: 'pessimistic_write' } });
    const totals = await connection.getRepository(ctx, Refund).createQueryBuilder('refund')
      .where('refund.paymentId = :paymentId AND refund.state != :failed', { paymentId: payment.id, failed: 'Failed' })
      .select('COALESCE(SUM(refund.total), 0)', 'refunded').getRawOne();
    if (!Number.isSafeInteger(amount) || amount <= 0 || fresh.state !== 'Settled' || amount > fresh.amount - Number(totals.refunded)) {
      throw new Error('Refund exceeds the current remaining settled Razorpay payment amount.');
    }
    if (!fresh.transactionId || !RAZORPAY_PAYMENT_ID.test(fresh.transactionId)) throw new Error('This payment has no Razorpay payment id to refund.');
    // Known limit: this gateway call sits inside the Dashboard's transaction, so a crash right after it can leave a
    // refund the database does not know about. The receipt plus GET /payments/:id/refunds is the way to reconcile it.
    const receipt = `ad-rf-${randomUUID().replaceAll('-', '')}`;
    const refund = await gatewayClient().refundPayment(fresh.transactionId, { amount, speed: 'normal', receipt, notes: { orderCode: order.code } });
    if (refund.status === 'failed') throw new Error('The payment provider refused the refund.');
    return {
      state: refund.status === 'processed' ? 'Settled' : 'Pending',
      transactionId: refund.id,
      metadata: { public: { gateway: 'razorpay' }, receipt },
    };
  },
});
