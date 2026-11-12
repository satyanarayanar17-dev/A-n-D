import { Injectable } from '@nestjs/common';
import {
  ChannelService, CustomerService, ID, Logger, Order, OrderService, Payment, PaymentMethodService, ProductVariantService, Refund,
  RequestContext, RequestContextService, StockLevelService, TransactionalConnection,
} from '@vendure/core';
import { createHash } from 'node:crypto';
import { assertLocalDevelopment, PaymentMode, RazorpayEnvironment, readEnvironment } from '../../environment';
import { AuditActor, recordAudit } from '../local-workflows/audit';
import { CheckoutActorService } from '../local-workflows/checkout-actor.service';
import { mayWriteAddressBook } from '../local-workflows/guest-rules';
import { mintReceipt, RECEIPT_COOKIE_TTL_SECONDS } from '../local-workflows/receipt';
import { LocalRequestBudget } from '../local-workflows/request-limits';
import { addressComplete } from '../local-workflows/rules';
import { grantTrustedPayment, revokeTrustedPayment } from '../local-workflows/trusted-payment';
import { dedupeKeys } from '../mail/mail-keys';
import { MailService } from '../mail/mail.service';
import { GatewayPayment, GatewayRefund, RazorpayApiError, RazorpayClient } from './client';
import { RAZORPAY_PAYMENT_CODE } from './constants';
import { gatewayClient } from './gateway';
import { RazorpayOrder, RazorpayPayment, RazorpayWebhookEvent } from './entities';
import { otherOrdersHolds, purgeExpiredHolds, releaseHolds, upsertHolds } from './holds';
import { verifyPaymentSignature, verifyWebhookSignature } from './signature';
import { BINDING_MESSAGES, bindingProblem, BindingProblem, idsAreWellFormed, RAZORPAY_ORDER_ID, RAZORPAY_PAYMENT_ID, SETTLED_ORDER_STATES } from './validation';

const loggerCtx = 'Razorpay';

export type SettleStatus = 'PAID' | 'PENDING' | 'FAILED' | 'REFUND_INITIATED';
export type SettleOutcome = { status: SettleStatus; code: string; message: string; orderId?: number };
export type SettleSource = { kind: 'CLIENT'; actor: AuditActor } | { kind: 'WEBHOOK' } | { kind: 'RECONCILE' };

export type SessionResult = {
  ok: boolean; code: string; message: string;
  session: null | {
    razorpayOrderId: string; amountMinor: number; currency: string; keyId: string; mode: PaymentMode;
    prefill: { name: string | null; email: string | null; contact: string | null }; expiresAt: Date;
  };
};
export type ConfirmResult = { ok: boolean; code: string; message: string; status: SettleStatus | null; receipt: string | null; order: Order | null };

/** An expected, per-payment refusal: the transaction around it rolls back to a savepoint and the money is returned. */
class SettlementRefused extends Error {
  constructor(readonly code: string, message: string) { super(message); }
}

const MINUTE = 60_000;
const MAX_REFUND_ATTEMPTS = 12;
const reason = (error: unknown) => (error instanceof Error ? error.message : 'Unknown error').replace(/\s+/g, ' ').slice(0, 190);
const fail = (code: string, message: string): SessionResult => ({ ok: false, code, message, session: null });

@Injectable()
export class RazorpayService {
  private readonly sessionsPerOrder = new LocalRequestBudget();
  private readonly sessionsPerClient = new LocalRequestBudget();
  private readonly confirmsPerClient = new LocalRequestBudget();
  private readonly confirmsPerOrder = new LocalRequestBudget();

  constructor(
    private readonly connection: TransactionalConnection,
    private readonly orders: OrderService,
    private readonly stock: StockLevelService,
    private readonly variants: ProductVariantService,
    private readonly actors: CheckoutActorService,
    private readonly channels: ChannelService,
    private readonly contexts: RequestContextService,
    private readonly paymentMethods: PaymentMethodService,
    private readonly customers: CustomerService,
    private readonly mail: MailService,
  ) {}

  // ---------------------------------------------------------------- configuration

  config() {
    const env = readEnvironment();
    return {
      mode: env.paymentMode,
      razorpayKeyId: env.razorpay?.keyId ?? null,
      // The simulator mutation stays available in every mode; the mode only decides which flow the storefront shows.
      simulatorEnabled: true,
      mockOrigin: env.paymentMode === 'razorpay-mock' && env.razorpay ? new URL(env.razorpay.apiBase).origin : null,
    };
  }

  private settings(): RazorpayEnvironment | null { return readEnvironment().razorpay; }

  client(): RazorpayClient { return gatewayClient(); }

  private systemContext(): Promise<RequestContext> {
    return this.channels.getDefaultChannel().then(channel => this.contexts.create({ apiType: 'admin', channelOrToken: channel }));
  }

  private lockOrder(ctx: RequestContext, orderId: ID) {
    return this.connection.getRepository(ctx, Order).createQueryBuilder('order').where('order.id = :orderId', { orderId }).setLock('pessimistic_write').getOneOrFail();
  }

  // ---------------------------------------------------------------- createRazorpayOrder

  async createSession(ctx: RequestContext, orderId: ID): Promise<SessionResult> {
    assertLocalDevelopment('Razorpay checkout session');
    const env = readEnvironment();
    const settings = env.razorpay;
    if (!settings) return fail('MODE_DISABLED', 'Razorpay is not enabled. Set PAYMENT_MODE=razorpay-mock or razorpay-test.');
    const clientIp = this.actors.clientIp(ctx);
    if (!this.sessionsPerOrder.consume(`order:${orderId}`, 12, 5 * MINUTE) || (clientIp && !this.sessionsPerClient.consume(clientIp, 30, 5 * MINUTE))) {
      return fail('RATE_LIMITED', 'Too many payment attempts. Please wait a few minutes.');
    }
    const actor = await this.actors.resolve(ctx, orderId);
    // An unknown order and somebody else's order answer identically, so order ids cannot be probed.
    if (!actor.ok) return fail('NOT_AUTHORIZED', 'This order does not belong to you or does not exist. Sign in, or continue from the browser that started the checkout.');
    const order = actor.order;
    if (SETTLED_ORDER_STATES.includes(order.state)) return fail('ALREADY_PAID', 'This order is already paid.');
    if (!['AddingItems', 'ArrangingPayment'].includes(order.state)) return fail('ORDER_STATE', 'This order cannot accept a payment.');
    const incomplete = this.checkoutProblem(order);
    if (incomplete) return fail(incomplete.code, incomplete.message);
    try { await this.paymentMethods.getMethodAndOperations(ctx, RAZORPAY_PAYMENT_CODE); } catch {
      return fail('PAYMENT_METHOD_UNAVAILABLE', 'The Razorpay payment method is not enabled. Run "npm run seed" after changing PAYMENT_MODE.');
    }

    // Network first, before any lock: reuse the open gateway order when the cart total is unchanged.
    const total = order.totalWithTax;
    const orderRows = this.connection.getRepository(ctx, RazorpayOrder);
    let reusable = await orderRows.findOne({ where: { orderId: Number(order.id), status: 'CREATED', amountMinor: total, currency: order.currencyCode, mode: env.paymentMode } });
    let created: { id: string; receipt: string } | null = null;
    if (!reusable) {
      const receipt = `ad-${order.code}-${Date.now().toString(36)}`.slice(0, 40);
      try {
        const gatewayOrder = await this.client().createOrder({ amount: total, currency: order.currencyCode, receipt, notes: { orderCode: order.code } });
        created = { id: gatewayOrder.id, receipt };
      } catch (error) {
        Logger.error(`Gateway order could not be created: ${reason(error)}`, loggerCtx);
        return fail('GATEWAY_UNAVAILABLE', 'The payment provider is not reachable right now. Please try again in a moment.');
      }
    }

    const holdMinutes = env.paymentHoldMinutes;
    const outcome = await this.connection.withTransaction(ctx, async (txCtx): Promise<SessionResult> => {
      await this.lockOrder(txCtx, order.id);
      const current = await this.orders.findOne(txCtx, order.id);
      if (!current) return fail('ORDER_NOT_FOUND', 'Order not found.');
      if (SETTLED_ORDER_STATES.includes(current.state)) return fail('ALREADY_PAID', 'This order is already paid.');
      if (!['AddingItems', 'ArrangingPayment'].includes(current.state)) return fail('ORDER_STATE', 'This order cannot accept a payment.');
      if (current.totalWithTax !== total) return fail('TOTAL_CHANGED', 'The order total changed while the payment was being prepared. Review your bag and try again.');
      const problem = this.checkoutProblem(current);
      if (problem) return fail(problem.code, problem.message);

      // Availability under the stock row locks, minus what other shoppers' open payment sessions hold.
      await this.stock.lockStockLevelsForVariants(txCtx, current.lines.map(line => line.productVariantId));
      const held = await otherOrdersHolds(this.connection, txCtx, current.id, current.lines.map(line => Number(line.productVariantId)));
      const short: string[] = [];
      for (const line of current.lines) {
        const available = await this.variants.getSaleableStockLevel(txCtx, line.productVariant, { lockStockLevels: true });
        if (line.quantity > available - (held.get(Number(line.productVariantId)) ?? 0)) short.push(line.productVariant.name);
      }
      if (short.length) return fail('INSUFFICIENT_STOCK', `Not enough stock right now: ${short.join(', ')}. Reduce the quantity or choose another size.`);

      if (current.state === 'AddingItems') {
        const transition = await this.orders.transitionToState(txCtx, current.id, 'ArrangingPayment');
        if ('errorCode' in transition) return fail('CHECKOUT_REFUSED', 'Checkout details changed. Review your contact details, addresses and delivery method.');
        // Entering ArrangingPayment recalculates prices, promotions and shipping. If that moved the total, the amount
        // sent to the gateway is stale: say so (the order is now ready, so the next attempt just creates a fresh session).
        const recalculated = await this.orders.findOne(txCtx, current.id);
        if (!recalculated || recalculated.totalWithTax !== total) return fail('TOTAL_CHANGED', 'The order total changed while the payment was being prepared. Review your bag and try again.');
      }

      const rows = this.connection.getRepository(txCtx, RazorpayOrder);
      const now = new Date();
      const expiresAt = new Date(now.getTime() + holdMinutes * MINUTE);
      // A concurrent request may have just opened an equivalent session: share it rather than leave two.
      let row = await rows.findOne({ where: { orderId: Number(current.id), status: 'CREATED', amountMinor: total, currency: current.currencyCode, mode: env.paymentMode }, lock: { mode: 'pessimistic_write' } });
      if (!row) {
        if (!created) return fail('GATEWAY_UNAVAILABLE', 'The payment session expired. Please try again.');
        row = await rows.save(new RazorpayOrder({ orderId: Number(current.id), razorpayOrderId: created.id, amountMinor: total, currency: current.currencyCode, status: 'CREATED', mode: env.paymentMode, receipt: created.receipt, expiresAt }));
      } else {
        row.expiresAt = expiresAt;
        await rows.save(row);
      }
      await rows.createQueryBuilder().update().set({ status: 'SUPERSEDED', updatedAt: now })
        .where('"orderId" = :orderId AND "status" = :created AND "id" != :keep', { orderId: Number(current.id), created: 'CREATED', keep: row.id }).execute();
      await upsertHolds(this.connection, txCtx, current.id, current.lines.map(line => ({ productVariantId: line.productVariantId, quantity: line.quantity })), expiresAt);
      await recordAudit(this.connection, txCtx, actor.actor, 'RAZORPAY_ORDER_CREATED', current.id, { razorpayOrderId: row.razorpayOrderId, amountMinor: total, mode: env.paymentMode, reused: !created || created.id !== row.razorpayOrderId });
      return {
        ok: true, code: 'OK', message: 'Payment session ready.',
        session: {
          razorpayOrderId: row.razorpayOrderId, amountMinor: total, currency: current.currencyCode, keyId: settings.keyId, mode: env.paymentMode, expiresAt,
          prefill: { name: current.shippingAddress?.fullName ?? null, email: current.customer?.emailAddress ?? null, contact: current.shippingAddress?.phoneNumber || current.customer?.phoneNumber || null },
        },
      };
    });
    return outcome;
  }

  private checkoutProblem(order: Order): { code: string; message: string } | null {
    if (!order.lines.length) return { code: 'EMPTY_ORDER', message: 'Your bag is empty.' };
    if (order.currencyCode !== 'INR') return { code: 'UNSUPPORTED_CURRENCY', message: 'Only INR orders can be paid.' };
    if (!order.customer?.emailAddress?.trim()) return { code: 'CONTACT_MISSING', message: 'Add a contact email before paying.' };
    if (!addressComplete(order.shippingAddress) || !addressComplete(order.billingAddress)) return { code: 'ADDRESS_INCOMPLETE', message: 'Provide a complete delivery address in India before paying.' };
    if (!order.shippingLines.length) return { code: 'SHIPPING_MISSING', message: 'Choose a delivery method before paying.' };
    return null;
  }

  // ---------------------------------------------------------------- confirmRazorpayPayment

  async confirm(ctx: RequestContext, input: { orderCode: string; razorpayOrderId: string; razorpayPaymentId: string; razorpaySignature: string }): Promise<ConfirmResult> {
    assertLocalDevelopment('Razorpay payment confirmation');
    const refuse = (code: string, message: string): ConfirmResult => ({ ok: false, code, message, status: null, receipt: null, order: null });
    const settings = this.settings();
    if (!settings) return refuse('MODE_DISABLED', 'Razorpay is not enabled.');
    if (typeof input.orderCode !== 'string' || !/^[A-Za-z0-9_-]{4,64}$/.test(input.orderCode) || !idsAreWellFormed({ orderId: input.razorpayOrderId, paymentId: input.razorpayPaymentId })) {
      return refuse('INVALID_REQUEST', 'The payment details are not valid.');
    }
    const clientIp = this.actors.clientIp(ctx);
    if ((clientIp && !this.confirmsPerClient.consume(clientIp, 60, 5 * MINUTE)) || !this.confirmsPerOrder.consume(input.orderCode, 40, 5 * MINUTE)) {
      return refuse('RATE_LIMITED', 'Too many attempts. Please wait a few minutes.');
    }
    const notYours = () => refuse('NOT_AUTHORIZED', 'This order does not belong to you or does not exist. Sign in, or continue from the browser that started the checkout.');
    const found = await this.orders.findOneByCode(ctx, input.orderCode);
    if (!found) return notYours();
    const actor = await this.actors.resolve(ctx, found.id);
    if (!actor.ok) return notYours();
    // The browser proves it saw a real Checkout result: an HMAC of both ids with the key secret.
    if (!verifyPaymentSignature(settings.keySecret, input.razorpayOrderId, input.razorpayPaymentId, input.razorpaySignature)) {
      return refuse('INVALID_SIGNATURE', 'The payment signature could not be verified. Nothing was charged to this order.');
    }
    const session = await this.connection.getRepository(ctx, RazorpayOrder).findOne({ where: { razorpayOrderId: input.razorpayOrderId } });
    if (!session || String(session.orderId) !== String(found.id)) return refuse('ORDER_MISMATCH', 'This payment does not belong to this order.');

    const outcome = await this.settle(ctx, input.razorpayPaymentId, { kind: 'CLIENT', actor: actor.actor });
    const order = await this.orders.findOne(ctx, found.id);
    return {
      ok: outcome.status === 'PAID' || outcome.status === 'PENDING',
      code: outcome.code,
      message: outcome.message,
      status: outcome.status,
      receipt: outcome.status === 'PAID' ? mintReceipt(readEnvironment().cookieSecret, found.code, RECEIPT_COOKIE_TTL_SECONDS) : null,
      order: order ?? null,
    };
  }

  // ---------------------------------------------------------------- settlement (idempotent; three triggers)

  private outcomeFor(row: RazorpayPayment): SettleOutcome | null {
    switch (row.status) {
      case 'SETTLED': return { status: 'PAID', code: 'PAID', message: 'Payment received. Your order is confirmed.', orderId: row.orderId };
      case 'REFUND_PENDING': case 'REFUNDED': return { status: 'REFUND_INITIATED', code: row.failureCode ?? 'REFUND_INITIATED', message: 'We could not complete this order, so your payment is being refunded automatically.', orderId: row.orderId };
      case 'FAILED': return { status: 'FAILED', code: row.failureCode ?? 'PAYMENT_FAILED', message: 'The payment did not go through. No money was taken. You can try again.', orderId: row.orderId };
      default: return null;
    }
  }

  /**
   * Turns one captured gateway payment into at most one Vendure Payment. Idempotent: the razorpay_payment row is
   * UNIQUE on the gateway payment id and every call re-reads it under the order's row lock. Any refusal (cart
   * changed, stock gone, amount mismatch, already paid) rolls back to a savepoint, records the payment as
   * REFUND_PENDING, queues a mail and refunds the full amount.
   */
  async settle(ctx: RequestContext, razorpayPaymentId: string, source: SettleSource): Promise<SettleOutcome> {
    assertLocalDevelopment('Razorpay settlement');
    if (!RAZORPAY_PAYMENT_ID.test(razorpayPaymentId)) return { status: 'FAILED', code: 'INVALID_PAYMENT_ID', message: 'The payment id is not valid.' };
    // Replays never reach the gateway.
    const known = await this.connection.getRepository(ctx, RazorpayPayment).findOne({ where: { razorpayPaymentId } });
    const early = known && this.outcomeFor(known);
    if (early) return early;

    let remote: GatewayPayment;
    try { remote = await this.fetchCaptured(razorpayPaymentId); }
    catch (error) {
      const transient = !(error instanceof RazorpayApiError) || error.transient;
      Logger.warn(`Payment ${razorpayPaymentId} could not be read from the gateway${transient ? ' yet' : ''}: ${reason(error)}`, loggerCtx);
      if (transient) return { status: 'PENDING', code: 'GATEWAY_UNAVAILABLE', message: 'We are waiting for the payment provider to confirm your payment. It will be applied automatically; you will not be charged twice.' };
      return error instanceof RazorpayApiError && error.status === 404
        ? { status: 'FAILED', code: 'PAYMENT_NOT_FOUND', message: 'The payment could not be found at the payment provider.' }
        : { status: 'FAILED', code: 'GATEWAY_REJECTED', message: 'The payment provider rejected the request. Nothing was charged to this order.' };
    }
    if (remote.status === 'failed') {
      await this.recordFailedPayment(ctx, remote);
      return { status: 'FAILED', code: remote.error_code ? 'PAYMENT_DECLINED' : 'PAYMENT_FAILED', message: 'The payment did not go through. No money was taken. You can try again.' };
    }
    if (remote.status === 'created') return { status: 'PENDING', code: 'PAYMENT_NOT_COMPLETED', message: 'The payment has not been completed yet.' };
    if (remote.status !== 'captured') return { status: 'FAILED', code: 'PAYMENT_NOT_CAPTURED', message: 'The payment was not captured, so nothing was charged.' };

    const phase = await this.connection.withTransaction(ctx, txCtx => this.settleInTransaction(txCtx, remote, source));
    if (phase.refundRowId) await this.autoRefund(phase.refundRowId);
    return phase.outcome;
  }

  /** Reads the payment; captures it if the gateway only authorized it. All network work, no transaction. */
  private async fetchCaptured(razorpayPaymentId: string): Promise<GatewayPayment> {
    const client = this.client();
    let payment = await client.fetchPayment(razorpayPaymentId);
    if (payment.status === 'authorized') {
      try { payment = await client.capturePayment(razorpayPaymentId, payment.amount, payment.currency); }
      catch (error) {
        // Captured by a concurrent confirm or webhook: read the final state instead.
        if (error instanceof RazorpayApiError && !error.transient) payment = await client.fetchPayment(razorpayPaymentId);
        else throw error;
      }
    }
    return payment;
  }

  private async settleInTransaction(txCtx: RequestContext, remote: GatewayPayment, source: SettleSource): Promise<{ outcome: SettleOutcome; refundRowId: number | null }> {
    const sessions = this.connection.getRepository(txCtx, RazorpayOrder);
    const payments = this.connection.getRepository(txCtx, RazorpayPayment);
    const session = remote.order_id ? await sessions.findOne({ where: { razorpayOrderId: remote.order_id } }) : null;
    if (!session) {
      // A payment for a gateway order this store never created. Never refund what cannot be attributed: it may be someone else's.
      Logger.warn(`Ignoring payment ${remote.id}: its gateway order is not a known checkout session.`, loggerCtx);
      return { outcome: { status: 'FAILED', code: 'UNKNOWN_SESSION', message: BINDING_MESSAGES.UNKNOWN_SESSION }, refundRowId: null };
    }
    // One lock per order serialises every settlement attempt (client confirm, webhook, reconcile) for it.
    await this.lockOrder(txCtx, session.orderId);
    const now = new Date();
    await payments.createQueryBuilder().insert().into(RazorpayPayment)
      .values({ razorpayPaymentId: remote.id, razorpayOrderRowId: Number(session.id), orderId: Number(session.orderId), amountMinor: remote.amount, currency: remote.currency, status: 'CAPTURED', method: remote.method ?? null, createdAt: now, updatedAt: now })
      .orIgnore().execute();
    const row = await payments.findOneOrFail({ where: { razorpayPaymentId: remote.id }, lock: { mode: 'pessimistic_write' } });
    const early = this.outcomeFor(row);
    if (early) return { outcome: early, refundRowId: null };

    const actor: AuditActor = source.kind === 'CLIENT' ? source.actor : source.kind === 'WEBHOOK' ? { kind: 'WEBHOOK' } : { kind: 'SYSTEM' };
    try {
      const vendurePaymentId = await this.connection.withTransaction(txCtx, attemptCtx => this.applySettlement(attemptCtx, session, remote, actor, source.kind));
      await payments.update({ id: row.id }, { status: 'SETTLED', vendurePaymentId, method: remote.method ?? row.method, lastError: null, updatedAt: new Date() });
      return { outcome: { status: 'PAID', code: 'PAID', message: 'Payment received. Your order is confirmed.', orderId: Number(session.orderId) }, refundRowId: null };
    } catch (error) {
      if (!(error instanceof SettlementRefused)) throw error; // unexpected: roll everything back, the next trigger retries
      await payments.update({ id: row.id }, { status: 'REFUND_PENDING', failureCode: error.code, lastError: error.message.slice(0, 190), updatedAt: new Date() });
      const order = await this.orders.findOne(txCtx, session.orderId);
      if (order?.customer?.emailAddress) {
        await this.mail.enqueue(txCtx, {
          kind: 'payment-auto-refund', to: order.customer.emailAddress, dedupeKey: dedupeKeys.paymentAutoRefund(remote.id),
          data: { orderCode: order.code, amountMinor: remote.amount, currencyCode: remote.currency, reasonCode: error.code },
        });
      }
      await recordAudit(this.connection, txCtx, actor, 'RAZORPAY_PAYMENT_REFUSED', session.orderId, { razorpayPaymentId: remote.id, code: error.code, amountMinor: remote.amount, trigger: source.kind });
      return { outcome: { status: 'REFUND_INITIATED', code: error.code, message: `${error.message} Your payment is being refunded automatically.`, orderId: Number(session.orderId) }, refundRowId: Number(row.id) };
    }
  }

  /** Runs inside a savepoint. Throws SettlementRefused for every expected reason a payment may not count. */
  private async applySettlement(ctx: RequestContext, session: RazorpayOrder, remote: GatewayPayment, actor: AuditActor, trigger: string): Promise<number> {
    const order = await this.orders.findOne(ctx, session.orderId);
    if (!order) throw new SettlementRefused('ORDER_NOT_FOUND', 'The order no longer exists.');
    const alreadyUsed = await this.connection.getRepository(ctx, Payment).count({ where: { method: RAZORPAY_PAYMENT_CODE, transactionId: remote.id } }) > 0;
    const problem: BindingProblem | null = bindingProblem({
      order: { id: order.id, state: order.state, totalWithTax: order.totalWithTax, currencyCode: order.currencyCode },
      session: { orderId: session.orderId, razorpayOrderId: session.razorpayOrderId, amountMinor: session.amountMinor, currency: session.currency, status: session.status },
      gateway: { orderId: remote.order_id, paymentId: remote.id, amount: remote.amount, currency: remote.currency, status: remote.status },
      paymentIdAlreadyUsed: alreadyUsed,
    });
    if (problem) throw new SettlementRefused(problem, BINDING_MESSAGES[problem]);

    // The shopper's own hold does not count against them; every other open hold does.
    await this.stock.lockStockLevelsForVariants(ctx, order.lines.map(line => line.productVariantId));
    const held = await otherOrdersHolds(this.connection, ctx, order.id, order.lines.map(line => Number(line.productVariantId)));
    for (const line of order.lines) {
      const available = await this.variants.getSaleableStockLevel(ctx, line.productVariant, { lockStockLevels: true });
      if (line.quantity > available - (held.get(Number(line.productVariantId)) ?? 0)) throw new SettlementRefused('INSUFFICIENT_STOCK', 'An item sold out while the payment was in progress.');
    }

    grantTrustedPayment(ctx, {
      kind: 'razorpay', orderId: Number(order.id), razorpayOrderRowId: Number(session.id), razorpayOrderId: session.razorpayOrderId,
      razorpayPaymentId: remote.id, amountMinor: remote.amount, currency: remote.currency, method: remote.method ?? null,
    });
    try {
      const result = await this.orders.addPaymentToOrder(ctx, order.id, { method: RAZORPAY_PAYMENT_CODE, metadata: { razorpayOrderId: session.razorpayOrderId, razorpayPaymentId: remote.id } });
      if ('errorCode' in result) throw new SettlementRefused('PAYMENT_REJECTED', 'The order could not accept this payment.');
    } finally { revokeTrustedPayment(ctx); }
    const settled = await this.orders.findOne(ctx, order.id);
    if (!settled || settled.state !== 'PaymentSettled') throw new SettlementRefused('SETTLEMENT_INCOMPLETE', 'The order could not be completed.');
    const vendurePayment = (await this.orders.getOrderPayments(ctx, order.id)).find(payment => payment.transactionId === remote.id);
    if (!vendurePayment) throw new SettlementRefused('SETTLEMENT_INCOMPLETE', 'The payment could not be recorded.');

    await releaseHolds(this.connection, ctx, order.id);
    await this.connection.getRepository(ctx, RazorpayOrder).update({ id: session.id }, { status: 'PAID', updatedAt: new Date() });
    await recordAudit(this.connection, ctx, actor, 'RAZORPAY_PAYMENT_SETTLED', order.id, { razorpayPaymentId: remote.id, razorpayOrderId: session.razorpayOrderId, amountMinor: remote.amount, trigger });
    // Saved addresses are only ever written for a verified account, never for a guest Customer.
    if (mayWriteAddressBook({ hasUser: !!order.customer?.user, userVerified: !!order.customer?.user?.verified })) {
      await this.customers.createAddressesForNewCustomer(ctx, settled);
    }
    return Number(vendurePayment.id);
  }

  private async recordFailedPayment(ctx: RequestContext, remote: GatewayPayment): Promise<void> {
    if (!remote.order_id) return;
    const session = await this.connection.getRepository(ctx, RazorpayOrder).findOne({ where: { razorpayOrderId: remote.order_id } });
    if (!session) return;
    const now = new Date();
    await this.connection.getRepository(ctx, RazorpayPayment).createQueryBuilder().insert().into(RazorpayPayment)
      .values({ razorpayPaymentId: remote.id, razorpayOrderRowId: Number(session.id), orderId: Number(session.orderId), amountMinor: remote.amount, currency: remote.currency, status: 'FAILED', method: remote.method ?? null, failureCode: (remote.error_code ?? 'PAYMENT_FAILED').slice(0, 40), createdAt: now, updatedAt: now })
      .orIgnore().execute();
  }

  // ---------------------------------------------------------------- automatic refund

  /** Refunds a REFUND_PENDING payment in full. Safe to repeat: an existing refund with our receipt is adopted, never duplicated. */
  async autoRefund(rowId: number): Promise<void> {
    const rows = this.connection.rawConnection.getRepository(RazorpayPayment);
    const row = await rows.findOne({ where: { id: rowId } });
    if (!row || row.status !== 'REFUND_PENDING' || row.refundId) return;
    const receipt = `ad-ar-${row.razorpayPaymentId}-${row.refundAttempts}`.slice(0, 40);
    try {
      const client = this.client();
      const adopted = (await client.fetchPaymentRefunds(row.razorpayPaymentId)).find(refund => refund.receipt === receipt && refund.status !== 'failed');
      const refund: GatewayRefund = adopted ?? await client.refundPayment(row.razorpayPaymentId, { amount: row.amountMinor, speed: 'normal', receipt, notes: { reason: row.failureCode ?? 'settlement_refused' } });
      await rows.update({ id: row.id }, { refundId: refund.id, status: refund.status === 'processed' ? 'REFUNDED' : 'REFUND_PENDING', refundAttempts: row.refundAttempts + 1, lastError: null, updatedAt: new Date() });
    } catch (error) {
      await rows.update({ id: row.id }, { refundAttempts: row.refundAttempts + 1, lastError: reason(error), updatedAt: new Date() });
      Logger.error(`Automatic refund of ${row.razorpayPaymentId} will be retried: ${reason(error)}`, loggerCtx);
    }
  }

  // ---------------------------------------------------------------- webhook

  async handleWebhook(rawBody: unknown, headers: Record<string, string | string[] | undefined>): Promise<{ status: number; body: Record<string, unknown> }> {
    const settings = this.settings();
    if (!settings) return { status: 404, body: { ok: false, code: 'NOT_ENABLED' } };
    const signature = typeof headers['x-razorpay-signature'] === 'string' ? headers['x-razorpay-signature'] : undefined;
    if (!Buffer.isBuffer(rawBody) || !verifyWebhookSignature(settings.webhookSecret, rawBody, signature)) {
      return { status: 400, body: { ok: false, code: 'INVALID_SIGNATURE' } };
    }
    let event: { event?: unknown; payload?: Record<string, { entity?: Record<string, unknown> } | undefined> };
    try { event = JSON.parse(rawBody.toString('utf8')); } catch { return { status: 200, body: { ok: true, ignored: true, code: 'INVALID_PAYLOAD' } }; }
    if (!event || typeof event !== 'object' || typeof event.event !== 'string') return { status: 200, body: { ok: true, ignored: true, code: 'INVALID_PAYLOAD' } };
    const header = headers['x-razorpay-event-id'];
    const bodyHash = createHash('sha256').update(rawBody).digest('hex');
    const eventId = typeof header === 'string' && /^[A-Za-z0-9_.:-]{6,80}$/.test(header) ? header : `body_${bodyHash.slice(0, 40)}`;
    const entity = (name: string) => event.payload?.[name]?.entity;
    const payment = entity('payment');
    const refund = entity('refund');
    const paymentId = typeof payment?.id === 'string' ? payment.id : typeof refund?.payment_id === 'string' ? refund.payment_id : null;
    const gatewayOrderId = typeof payment?.order_id === 'string' ? payment.order_id : null;

    const ctx = await this.systemContext();
    const inbox = this.connection.rawConnection.getRepository(RazorpayWebhookEvent);
    const now = new Date();
    const inserted = await inbox.createQueryBuilder().insert().into(RazorpayWebhookEvent)
      .values({ eventId, eventType: event.event.slice(0, 60), status: 'RECEIVED', razorpayPaymentId: paymentId?.slice(0, 64) ?? null, razorpayOrderId: gatewayOrderId?.slice(0, 64) ?? null, attempts: 1, bodySha256: bodyHash, createdAt: now, updatedAt: now })
      .orIgnore().returning('id').execute();
    let id: number | undefined = (inserted.raw as Array<{ id: number }>)[0]?.id;
    if (!id) {
      // Seen before: a finished delivery is acknowledged without doing anything; an unfinished one is processed again.
      const previous = await inbox.findOneOrFail({ where: { eventId } });
      if (previous.status === 'PROCESSED' || previous.status === 'IGNORED') return { status: 200, body: { ok: true, duplicate: true } };
      await inbox.update({ id: previous.id }, { attempts: previous.attempts + 1, updatedAt: new Date() });
      id = Number(previous.id);
    }
    try {
      let handled = true;
      switch (event.event) {
        case 'payment.authorized': case 'payment.captured': case 'order.paid':
          if (!paymentId) handled = false;
          else {
            const outcome = await this.settle(ctx, paymentId, { kind: 'WEBHOOK' });
            // The gateway could not be read: answer 500 so Razorpay delivers this event again.
            if (outcome.code === 'GATEWAY_UNAVAILABLE') throw new Error('Gateway unavailable while settling.');
          }
          break;
        case 'payment.failed':
          if (!paymentId || !payment || !RAZORPAY_ORDER_ID.test(String(payment.order_id))) handled = false;
          else await this.recordFailedPayment(ctx, { id: paymentId, order_id: String(payment.order_id), amount: Number(payment.amount), currency: String(payment.currency), status: 'failed', method: typeof payment.method === 'string' ? payment.method : null, error_code: typeof payment.error_code === 'string' ? payment.error_code : 'PAYMENT_FAILED' });
          break;
        case 'refund.processed': case 'refund.failed':
          if (!refund || typeof refund.id !== 'string') handled = false;
          else await this.applyRefundEvent(ctx, refund.id, String(refund.payment_id ?? ''), event.event === 'refund.processed' ? 'processed' : 'failed');
          break;
        default: handled = false;
      }
      await inbox.update({ id }, { status: handled ? 'PROCESSED' : 'IGNORED', processedAt: new Date(), lastError: null, updatedAt: new Date() });
      return { status: 200, body: { ok: true, handled } };
    } catch (error) {
      await inbox.update({ id }, { status: 'FAILED', lastError: reason(error), updatedAt: new Date() });
      Logger.error(`Webhook ${eventId} (${event.event}) failed and will be retried by the gateway: ${reason(error)}`, loggerCtx);
      return { status: 500, body: { ok: false, code: 'TRANSIENT_ERROR' } };
    }
  }

  // ---------------------------------------------------------------- refunds reported by the gateway

  private async applyRefundEvent(ctx: RequestContext, refundId: string, paymentId: string, state: 'processed' | 'failed'): Promise<void> {
    const rows = this.connection.rawConnection.getRepository(RazorpayPayment);
    // 1. An automatic refund we started ourselves.
    const auto = await rows.findOne({ where: { razorpayPaymentId: paymentId, status: 'REFUND_PENDING' } });
    if (auto && (!auto.refundId || auto.refundId === refundId)) {
      if (state === 'processed') await rows.update({ id: auto.id }, { status: 'REFUNDED', refundId, lastError: null, updatedAt: new Date() });
      else await rows.update({ id: auto.id }, { refundId: null, lastError: 'The gateway reported the refund as failed; it will be retried.', updatedAt: new Date() });
    }
    // 2. An administrator's refund from the Dashboard (Vendure Refund keyed by the gateway refund id).
    await this.connection.withTransaction(ctx, async txCtx => {
      const refunds = await this.connection.getRepository(txCtx, Refund).find({ where: { transactionId: refundId, state: 'Pending' } });
      for (const refund of refunds) {
        if (state === 'processed') await this.orders.settleRefund(txCtx, { id: refund.id, transactionId: refundId });
        else await this.orders.transitionRefundToState(txCtx, refund.id, 'Failed', refundId);
      }
    });
  }

  // ---------------------------------------------------------------- reconcile (worker, every 5 minutes)

  /**
   * Polls the gateway for what webhooks did not deliver: payments on open sessions, captured payments that never
   * settled, automatic refunds that never started or finished, and administrators' pending refunds. This is what
   * makes razorpay-test usable without a public tunnel for webhooks.
   */
  async reconcile(): Promise<Record<string, number>> {
    assertLocalDevelopment('Razorpay reconcile');
    const counts = { sessions: 0, settled: 0, stuck: 0, refunds: 0, adminRefunds: 0, holdsPurged: 0, errors: 0 };
    if (!this.settings()) return counts;
    const ctx = await this.systemContext();
    const client = this.client();
    const cutoff = new Date(Date.now() - 48 * 60 * MINUTE);

    const open = await this.connection.rawConnection.getRepository(RazorpayOrder).createQueryBuilder('session')
      .innerJoin(Order, 'order', 'order.id = session.orderId')
      .where('session.status = :created AND session.createdAt > :cutoff AND order.active = true', { created: 'CREATED', cutoff })
      .orderBy('session.createdAt', 'DESC').limit(50).getMany();
    for (const session of open) {
      counts.sessions++;
      try {
        for (const payment of await client.fetchOrderPayments(session.razorpayOrderId)) {
          if (payment.status === 'captured' || payment.status === 'authorized') {
            const outcome = await this.settle(ctx, payment.id, { kind: 'RECONCILE' });
            if (outcome.status === 'PAID') counts.settled++;
          }
        }
      } catch (error) { counts.errors++; Logger.warn(`Reconcile could not read session ${session.razorpayOrderId}: ${reason(error)}`, loggerCtx); }
    }

    const payments = this.connection.rawConnection.getRepository(RazorpayPayment);
    const stuck = await payments.createQueryBuilder('payment').where('payment.status = :captured AND payment.updatedAt < :stale', { captured: 'CAPTURED', stale: new Date(Date.now() - 2 * MINUTE) }).limit(25).getMany();
    for (const row of stuck) {
      counts.stuck++;
      try { await this.settle(ctx, row.razorpayPaymentId, { kind: 'RECONCILE' }); } catch (error) { counts.errors++; Logger.warn(`Reconcile could not settle ${row.razorpayPaymentId}: ${reason(error)}`, loggerCtx); }
    }

    const refunding = await payments.find({ where: { status: 'REFUND_PENDING' }, order: { updatedAt: 'ASC' }, take: 25 });
    for (const row of refunding) {
      counts.refunds++;
      // About an hour of five-minute retries, then it needs a person. It stays visible in the table as REFUND_PENDING.
      if (!row.refundId && row.refundAttempts >= MAX_REFUND_ATTEMPTS) {
        counts.errors++;
        Logger.error(`Automatic refund of ${row.razorpayPaymentId} failed ${row.refundAttempts} times and needs manual attention: ${row.lastError ?? 'unknown error'}`, loggerCtx);
        continue;
      }
      try {
        if (!row.refundId) await this.autoRefund(Number(row.id));
        else if ((await client.fetchRefund(row.refundId)).status === 'processed') await payments.update({ id: row.id }, { status: 'REFUNDED', updatedAt: new Date() });
      } catch (error) { counts.errors++; Logger.warn(`Reconcile could not complete refund for ${row.razorpayPaymentId}: ${reason(error)}`, loggerCtx); }
    }

    const pending = await this.connection.rawConnection.getRepository(Refund).find({ where: { state: 'Pending', method: RAZORPAY_PAYMENT_CODE }, take: 25 });
    for (const refund of pending) {
      if (!refund.transactionId) continue;
      try {
        const remote = await client.fetchRefund(refund.transactionId);
        if (remote.status === 'processed' || remote.status === 'failed') { counts.adminRefunds++; await this.applyRefundEvent(ctx, refund.transactionId, remote.payment_id, remote.status); }
      } catch (error) { counts.errors++; Logger.warn(`Reconcile could not read refund ${refund.transactionId}: ${reason(error)}`, loggerCtx); }
    }
    counts.holdsPurged = await purgeExpiredHolds(this.connection, ctx);
    return counts;
  }

  /** Daily housekeeping used by the purge task. */
  async purgeHolds(): Promise<{ purged: number }> {
    const ctx = await this.systemContext();
    return { purged: await purgeExpiredHolds(this.connection, ctx) };
  }
}
