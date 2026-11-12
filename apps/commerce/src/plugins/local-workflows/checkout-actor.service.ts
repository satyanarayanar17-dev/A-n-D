import { Injectable } from '@nestjs/common';
import { Customer, ID, Order, OrderService, RequestContext, TransactionalConnection, User } from '@vendure/core';
import { AuditActor } from './audit';
import { guestMayActOnOrder } from './guest-rules';
import { forwardedClientIp } from './request-client';

export type ActorOrder =
  | { ok: true; kind: 'USER' | 'GUEST'; actor: AuditActor; customer: Customer; order: Order }
  | { ok: false; code: 'ORDER_NOT_FOUND' | 'NOT_AUTHORIZED' };

/**
 * Who may drive the payment steps of an order. Replaces the account-only `ownedOrder` on payment paths:
 *  - signed in: the verified owner of the order, exactly as before;
 *  - anonymous: the session whose `activeOrderId` is this order, provided the order has a contact email and
 *    that Customer is not a registered account (a registered email must sign in).
 * `activeOrderId` is never cleared on the plugin path, so a retry with the same idempotency key still authorises;
 * Vendure clears it by itself the next time `activeOrder` is read.
 */
@Injectable()
export class CheckoutActorService {
  constructor(private readonly connection: TransactionalConnection, private readonly orders: OrderService) {}

  async resolve(ctx: RequestContext, orderId: ID): Promise<ActorOrder> {
    // OrderService.findOne loads customer and customer.user, which both branches need.
    const order = await this.orders.findOne(ctx, orderId);
    if (!order) return { ok: false, code: 'ORDER_NOT_FOUND' };
    if (ctx.activeUserId) {
      const user = await this.connection.getRepository(ctx, User).findOne({ where: { id: ctx.activeUserId, verified: true } });
      const customer = order.customer;
      if (!user || !customer?.user || String(customer.user.id) !== String(user.id) || String(order.customerId) !== String(customer.id)) {
        return { ok: false, code: 'NOT_AUTHORIZED' };
      }
      return { ok: true, kind: 'USER', actor: { kind: 'USER', userId: Number(user.id) }, customer, order };
    }
    const allowed = guestMayActOnOrder({
      sessionActiveOrderId: ctx.session?.activeOrderId, orderId: order.id,
      customerEmail: order.customer?.emailAddress, customerHasUser: !!order.customer?.user,
    });
    if (!allowed || !order.customer) return { ok: false, code: 'NOT_AUTHORIZED' };
    return { ok: true, kind: 'GUEST', actor: { kind: 'GUEST', customerId: Number(order.customer.id) }, customer: order.customer, order };
  }

  /** The signed (trusted) client IP forwarded by the storefront, if any. Always null for direct callers. */
  clientIp(ctx: RequestContext): string | null { return forwardedClientIp(ctx); }
}
