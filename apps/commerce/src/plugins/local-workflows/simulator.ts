import { createHash, randomUUID } from 'node:crypto';
import { LanguageCode, Payment, PaymentMethodHandler, Refund, RequestContext, TransactionalConnection } from '@vendure/core';
import { assertLocalDevelopment } from '../../environment';
import { LOCAL_PAYMENT_CODE } from './rules';
import { grantTrustedPayment, initTrustedPayments, revokeTrustedPayment, trustedPayment } from './trusted-payment';

let connection: TransactionalConnection;

// Only the transaction-protected simulateLocalPayment mutation may enable the simulator for a context.
// The flag itself lives in trusted-payment.ts, shared with the Razorpay flow.
export function allowLocalPayment(ctx: RequestContext, attempt: { outcome: string; key: string }) {
  grantTrustedPayment(ctx, { kind: 'simulator', ...attempt });
}
export function denyLocalPayment(ctx: RequestContext) { revokeTrustedPayment(ctx); }

export const localPaymentHandler = new PaymentMethodHandler({
  code: LOCAL_PAYMENT_CODE,
  description: [{ languageCode: LanguageCode.en, value: 'LOCAL TEST ONLY — no funds are collected' }],
  args: {},
  init(injector) { connection = injector.get(TransactionalConnection); initTrustedPayments(connection); },
  createPayment: async (ctx, order, amount) => {
    assertLocalDevelopment('Local payment simulation');
    const grant = trustedPayment(ctx);
    // A Razorpay grant must never unlock the simulator, and vice versa.
    const attempt = grant?.kind === 'simulator' ? grant : undefined;
    if (!attempt) {
      return { amount, state: 'Error', errorMessage: 'Use the authenticated local payment workflow.' };
    }
    if (attempt.outcome === 'decline') {
      return { amount, state: 'Declined', errorMessage: 'Local test decline. No funds were collected.', metadata: { public: { localSimulation: true } } };
    }
    return {
      amount, state: 'Settled',
      transactionId: `LOCAL-${createHash('sha256').update(`${order.id}:${attempt.key}`).digest('hex').slice(0, 32)}`,
      metadata: { public: { localSimulation: true, message: 'Test payment only. No money was transferred.' } },
    };
  },
  settlePayment: async () => { assertLocalDevelopment('Local settlement'); return { success: true }; },
  cancelPayment: async () => { assertLocalDevelopment('Local payment cancellation'); return { success: true }; },
  createRefund: async (ctx, _input, amount, _order, payment) => {
    assertLocalDevelopment('Local refund simulation');
    // The native resolver's transaction must hold the payment lock through the
    // refund insert. Recheck current capacity after locking, not a stale snapshot.
    const fresh = await connection.getRepository(ctx, Payment).findOneOrFail({ where: { id: payment.id }, lock: { mode: 'pessimistic_write' } });
    const totals = await connection.getRepository(ctx, Refund).createQueryBuilder('refund')
      .where('refund.paymentId = :paymentId AND refund.state != :failed', { paymentId: payment.id, failed: 'Failed' })
      .select('COALESCE(SUM(refund.total), 0)', 'refunded').getRawOne();
    if (!Number.isSafeInteger(amount) || amount <= 0 || fresh.state !== 'Settled' || amount > fresh.amount - Number(totals.refunded)) {
      throw new Error('Refund exceeds the current remaining settled test-payment amount.');
    }
    return {
      state: 'Settled',
      transactionId: `LOCAL-REFUND-${randomUUID()}`,
      metadata: { public: { localSimulation: true, message: 'Simulated refund. No money was transferred.' } },
    };
  },
});
