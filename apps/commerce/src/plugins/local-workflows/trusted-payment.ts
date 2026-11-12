import { Payment, RequestContext, TransactionalConnection } from '@vendure/core';

/**
 * The only way a payment may reach PaymentAuthorized/PaymentSettled is through a code path that first
 * grants itself a flag here, inside the database transaction it is about to use. The flag is keyed by the
 * transaction's query runner, not by the request, so a different request, a staff manual payment or a native
 * `addPaymentToOrder` call can never see it. This generalises the simulator-only flag that used to live in
 * simulator.ts: payment handlers read the grant to learn which flow authorised them and what it was bound to.
 */
export type TrustedPaymentGrant =
  | { kind: 'simulator'; outcome: string; key: string }
  | {
      kind: 'razorpay';
      orderId: number;
      razorpayOrderRowId: number;
      razorpayOrderId: string;
      razorpayPaymentId: string;
      amountMinor: number;
      currency: string;
      method: string | null;
    };

const grants = new WeakMap<object, TrustedPaymentGrant>();
let connection: TransactionalConnection | undefined;

/** Called from every `init(injector)` hook that needs the flag; idempotent. */
export function initTrustedPayments(instance: TransactionalConnection): void { connection = instance; }

function activeRunner(ctx: RequestContext): object | undefined {
  const runner = connection?.getRepository(ctx, Payment).manager.queryRunner;
  return runner?.isTransactionActive ? runner : undefined;
}

export function grantTrustedPayment(ctx: RequestContext, grant: TrustedPaymentGrant): void {
  const runner = activeRunner(ctx);
  if (!runner) throw new Error('A trusted payment requires an active database transaction.');
  grants.set(runner, grant);
}

export function revokeTrustedPayment(ctx: RequestContext): void {
  const runner = activeRunner(ctx);
  if (runner) grants.delete(runner);
}

/** Fails closed: outside a transaction there is simply no grant. */
export function trustedPayment(ctx: RequestContext): TrustedPaymentGrant | undefined {
  const runner = activeRunner(ctx);
  return runner ? grants.get(runner) : undefined;
}

export function hasTrustedPayment(ctx: RequestContext): boolean { return trustedPayment(ctx) !== undefined; }
