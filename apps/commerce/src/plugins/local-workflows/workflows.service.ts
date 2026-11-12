import { Injectable } from '@nestjs/common';
import {
  Customer, CustomerService, ID, Order, OrderService, Payment, ProductVariantService,
  Refund, RequestContext, StockLevel, StockLevelService, TransactionalConnection, User,
} from '@vendure/core';
import { JobRecord } from '@vendure/core/dist/plugin/default-job-queue-plugin/job-record.entity';
import { assertLocalDevelopment, readEnvironment } from '../../environment';
import { otherOrdersHolds } from '../razorpay/holds';
import { AuditActor, recordAudit, userActor } from './audit';
import { CheckoutActorService } from './checkout-actor.service';
import { LocalPaymentAttempt, LocalReturnRequest } from './entities';
import { mayWriteAddressBook } from './guest-rules';
import { mintReceipt, RECEIPT_COOKIE_TTL_SECONDS } from './receipt';
import { addressComplete, allowedReturnTransition, boundedText, LOCAL_PAYMENT_CODE, validateAttempt } from './rules';
import { allowLocalPayment, denyLocalPayment } from './simulator';

const PLACED_STATES = ['PaymentSettled', 'PartiallyShipped', 'Shipped', 'PartiallyDelivered', 'Delivered'];

@Injectable()
export class LocalWorkflowsService {
  constructor(
    private readonly connection: TransactionalConnection,
    private readonly orders: OrderService,
    private readonly customers: CustomerService,
    private readonly stock: StockLevelService,
    private readonly variants: ProductVariantService,
    private readonly actors: CheckoutActorService,
  ) {}

  /** Returns stay account-only: a guest has no verified account to show them in. */
  private async verifiedCustomer(ctx: RequestContext) {
    if (!ctx.activeUserId) throw new Error('Sign in to your verified account.');
    const user = await this.connection.getRepository(ctx, User).findOne({ where: { id: ctx.activeUserId, verified: true } });
    const customer = user && await this.customers.findOneByUserId(ctx, user.id);
    if (!user || !customer) throw new Error('A verified customer account is required.');
    return customer;
  }

  private async ownedOrder(ctx: RequestContext, orderId: ID) {
    const customer = await this.verifiedCustomer(ctx);
    const order = await this.orders.findOne(ctx, orderId);
    if (!order || String(order.customerId) !== String(customer.id)) throw new Error('Order not found for this account.');
    return { customer, order };
  }

  /** Payment paths: the verified owner, or the guest whose session owns this order. Throws the same message as before. */
  private async actorOrder(ctx: RequestContext, orderId: ID) {
    const resolved = await this.actors.resolve(ctx, orderId);
    if (!resolved.ok) throw new Error('Order not found for this account.');
    return resolved;
  }

  private audit(ctx: RequestContext, actor: AuditActor, action: string, orderId: ID | null, detail: Record<string, unknown>) {
    return recordAudit(this.connection, ctx, actor, action, orderId, detail);
  }

  private receiptFor(order: Order): string {
    return mintReceipt(readEnvironment().cookieSecret, order.code, RECEIPT_COOKIE_TTL_SECONDS);
  }

  async simulatePayment(ctx: RequestContext, orderId: ID, outcome: string, idempotencyKey: string) {
    assertLocalDevelopment('Local payment workflow');
    validateAttempt(outcome, idempotencyKey);
    // Authorize before taking locks, then re-read after locking. All calls here use
    // the @Transaction resolver's context, including native payment and allocation.
    await this.actorOrder(ctx, orderId);
    await this.connection.getRepository(ctx, Order).createQueryBuilder('order')
      .where('order.id = :orderId', { orderId }).setLock('pessimistic_write').getOneOrFail();
    const { order, actor, kind, customer } = await this.actorOrder(ctx, orderId);
    const attempts = this.connection.getRepository(ctx, LocalPaymentAttempt);
    const previous = await attempts.findOne({ where: { orderId: Number(orderId), idempotencyKey } });
    if (previous) {
      if (previous.outcome !== outcome) throw new Error('This idempotency key was already used with a different outcome.');
      return { success: previous.success, errorCode: previous.errorCode, message: previous.message, order, receipt: previous.success ? this.receiptFor(order) : null };
    }
    if (PLACED_STATES.includes(order.state)) {
      return { success: true, errorCode: null, message: 'This local test order is already paid. No additional payment was created.', order, receipt: this.receiptFor(order) };
    }
    if (!['AddingItems', 'ArrangingPayment'].includes(order.state)) throw new Error('This order cannot accept a payment.');
    if (order.currencyCode !== 'INR') throw new Error('The local payment simulator supports INR fixtures only.');
    if (!addressComplete(order.shippingAddress) || !addressComplete(order.billingAddress)) throw new Error('Complete shipping and billing addresses in India are required.');
    if (!order.shippingLines.length || !order.lines.length) throw new Error('Add items and select the local shipping method.');

    // Native helper locks all tracked StockLevel rows in consistent order until
    // this transaction ends. The next checkout observes this one's allocation.
    await this.stock.lockStockLevelsForVariants(ctx, order.lines.map(line => line.productVariantId));
    // Advisory holds taken by other orders' open payment sessions also count against availability.
    const held = await otherOrdersHolds(this.connection, ctx, order.id, order.lines.map(line => Number(line.productVariantId)));
    for (const line of order.lines) {
      const available = await this.variants.getSaleableStockLevel(ctx, line.productVariant, { lockStockLevels: true });
      if (line.quantity > available - (held.get(Number(line.productVariantId)) ?? 0)) {
        return { success: false, errorCode: 'INSUFFICIENT_STOCK', message: 'Stock changed. Reduce the quantity or choose another size.', order, receipt: null };
      }
    }
    if (order.state === 'AddingItems') {
      const transition = await this.orders.transitionToState(ctx, order.id, 'ArrangingPayment');
      if ('errorCode' in transition) return { success: false, errorCode: transition.errorCode, message: 'Checkout details changed. Review your addresses, shipping and quantities.', order, receipt: null };
    }
    allowLocalPayment(ctx, { outcome, key: idempotencyKey });
    try {
      const result = await this.orders.addPaymentToOrder(ctx, order.id, { method: LOCAL_PAYMENT_CODE, metadata: {} });
      const current = await this.orders.findOne(ctx, order.id);
      if (!current) throw new Error('Order could not be reloaded.');
      const failed = 'errorCode' in result;
      if (!failed && current.state !== 'PaymentSettled') throw new Error('Settlement did not complete. The transaction has been rolled back.');
      const response = {
        success: !failed,
        errorCode: failed ? result.errorCode : null,
        message: failed ? 'Local payment declined or checkout could not complete. No money was collected.' : 'Local payment simulation succeeded. No money was transferred.',
        order: current,
        receipt: failed ? null : this.receiptFor(current),
      };
      await attempts.save({ orderId: Number(order.id), idempotencyKey, outcome, success: response.success, errorCode: response.errorCode, message: response.message });
      await this.audit(ctx, actor, response.success ? 'LOCAL_PAYMENT_SETTLED' : 'LOCAL_PAYMENT_DECLINED', order.id, { outcome, idempotencyKey, actorKind: kind, amountMinor: current.totalWithTax, currencyCode: current.currencyCode });
      // Saved addresses are only ever written for a verified account, never for a guest Customer.
      if (response.success && mayWriteAddressBook({ hasUser: !!customer.user, userVerified: !!customer.user?.verified })) {
        await this.customers.createAddressesForNewCustomer(ctx, current);
      }
      return response;
    } finally { denyLocalPayment(ctx); }
  }

  async requestReturn(ctx: RequestContext, orderId: ID, reason: string) {
    const cleanReason = boundedText(reason, 'Return reason');
    await this.ownedOrder(ctx, orderId);
    await this.connection.getRepository(ctx, Order).createQueryBuilder('order').where('order.id = :id', { id: orderId }).setLock('pessimistic_write').getOneOrFail();
    const { customer, order } = await this.ownedOrder(ctx, orderId);
    if (!PLACED_STATES.includes(order.state)) {
      throw new Error('Return requests are available for paid orders.');
    }
    const requests = this.connection.getRepository(ctx, LocalReturnRequest);
    const existing = await requests.findOne({ where: { orderId: Number(order.id) } });
    if (existing) return existing;
    const request = await requests.save({ orderId: Number(order.id), orderCode: order.code, customerId: Number(customer.id), channelId: Number(ctx.channelId), reason: cleanReason, status: 'REQUESTED', staffNote: null });
    await this.audit(ctx, userActor(ctx), 'RETURN_REQUESTED', order.id, { returnRequestId: request.id });
    return request;
  }

  async myReturns(ctx: RequestContext, orderId?: ID) {
    const customer = await this.verifiedCustomer(ctx);
    return this.connection.getRepository(ctx, LocalReturnRequest).find({
      where: { customerId: Number(customer.id), channelId: Number(ctx.channelId), ...(orderId ? { orderId: Number(orderId) } : {}) },
      order: { createdAt: 'DESC' }, take: 100,
    });
  }

  returns(ctx: RequestContext, take = 50) {
    return this.connection.getRepository(ctx, LocalReturnRequest).find({ where: { channelId: Number(ctx.channelId) }, order: { createdAt: 'DESC' }, take: Math.max(1, Math.min(take, 100)) });
  }

  async updateReturn(ctx: RequestContext, id: ID, status: string, staffNote?: string) {
    const requests = this.connection.getRepository(ctx, LocalReturnRequest);
    const item = await requests.findOne({ where: { id, channelId: Number(ctx.channelId) }, lock: { mode: 'pessimistic_write' } });
    if (!item) throw new Error('Return request not found.');
    if (!allowedReturnTransition(item.status, status)) throw new Error('Invalid return request status transition.');
    const note = staffNote === undefined ? item.staffNote : staffNote.trim();
    if (note && note.length > 2000) throw new Error('Customer-visible note must not exceed 2000 characters.');
    const from = item.status;
    item.status = status;
    item.staffNote = note || null;
    const saved = await requests.save(item);
    await this.audit(ctx, userActor(ctx), 'RETURN_STATUS_CHANGED', item.orderId, { returnRequestId: item.id, from, to: status });
    return saved;
  }

  async summary(ctx: RequestContext) {
    const channelId = ctx.channelId;
    const customerQuery = this.connection.getRepository(ctx, Customer).createQueryBuilder('customer')
      .innerJoin('customer.channels', 'channel', 'channel.id = :channelId', { channelId }).where('customer.deletedAt IS NULL');
    const customerRecords = await customerQuery.clone().getCount();
    const verifiedCustomers = await customerQuery.clone().innerJoin('customer.user', 'user', 'user.verified = true AND user.deletedAt IS NULL').getCount();
    const payments = this.connection.getRepository(ctx, Payment).createQueryBuilder('payment')
      .innerJoin('payment.order', 'order').innerJoin('order.channels', 'channel', 'channel.id = :channelId', { channelId })
      .where('order.active = false AND order.currencyCode = :currency AND payment.state = :state', { currency: 'INR', state: 'Settled' });
    const financials = await payments.clone().select('COALESCE(SUM(payment.amount), 0)', 'captured').addSelect('COUNT(DISTINCT order.id)', 'paid').getRawOne();
    const refunds = await this.connection.getRepository(ctx, Refund).createQueryBuilder('refund')
      .innerJoin('refund.payment', 'payment').innerJoin('payment.order', 'order')
      .innerJoin('order.channels', 'channel', 'channel.id = :channelId', { channelId })
      .where('order.currencyCode = :currency AND refund.state = :state', { currency: 'INR', state: 'Settled' })
      .select('COALESCE(SUM(refund.total), 0)', 'refunded').getRawOne();
    const lowStock = await this.connection.getRepository(ctx, StockLevel).createQueryBuilder('stock')
      .innerJoin('stock.productVariant', 'variant').innerJoin('variant.product', 'product')
      .innerJoin('variant.channels', 'channel', 'channel.id = :channelId', { channelId })
      .where('variant.deletedAt IS NULL AND variant.enabled = true AND product.deletedAt IS NULL AND product.enabled = true')
      .andWhere('stock.stockOnHand - stock.stockAllocated <= 10').select('COUNT(DISTINCT variant.id)', 'count').getRawOne();
    const jobs = this.connection.getRepository(ctx, JobRecord);
    const failedJobs = await jobs.createQueryBuilder('job').where('job.state = :state', { state: 'FAILED' }).getCount();
    const queuedJobs = await jobs.createQueryBuilder('job').where('job.state IN (:...states)', { states: ['PENDING', 'RUNNING', 'RETRYING'] }).getCount();
    const pendingReturns = await this.connection.getRepository(ctx, LocalReturnRequest).createQueryBuilder('request')
      .where('request.channelId = :channelId', { channelId }).andWhere('request.status IN (:...states)', { states: ['REQUESTED', 'APPROVED', 'RECEIVED'] }).getCount();
    return {
      // `mode` stays LOCAL_SIMULATION (the whole application is a local test store); `paymentMode` says which gateway flow is enabled.
      asOf: new Date(), mode: 'LOCAL_SIMULATION', paymentMode: readEnvironment().paymentMode, currencyCode: 'INR', customerRecords, verifiedCustomers,
      paidOrders: Number(financials.paid), capturedMinor: Number(financials.captured), refundedMinor: Number(refunds.refunded),
      netCapturedMinor: Number(financials.captured) - Number(refunds.refunded), lowStockVariants: Number(lowStock.count), failedJobs, queuedJobs, pendingReturns,
    };
  }
}
