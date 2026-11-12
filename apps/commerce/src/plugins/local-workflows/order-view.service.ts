import { Injectable } from '@nestjs/common';
import { Order, OrderService, ProductService, RequestContext, TransactionalConnection, User } from '@vendure/core';
import { readEnvironment } from '../../environment';
import { canClaimOrder, emailsMatch, isOrderCodeShape, maskEmail, normalizeEmail, viewAuthorization } from './guest-rules';
import { verifyReceipt } from './receipt';
import { forwardedClientIp } from './request-client';
import { LocalRequestBudget } from './request-limits';

export const ORDER_VIEW_NOT_FOUND = {
  ok: false, code: 'NOT_FOUND', message: 'We could not find a matching order. Check the order number and email address.', order: null,
} as const;
export const ORDER_VIEW_RATE_LIMITED = {
  ok: false, code: 'RATE_LIMITED', message: 'Too many lookups. Please wait a few minutes and try again.', order: null,
} as const;

const WINDOW_MS = 15 * 60_000;
const PLACED_STATES = ['PaymentSettled', 'PartiallyShipped', 'Shipped', 'PartiallyDelivered', 'Delivered'];
const text = (value: unknown, max: number) => (typeof value === 'string' && value.length <= max ? value : '');

/**
 * `localOrderView`: how a guest (or anyone without the owning session) sees a PLACED order. The strict
 * `orderByCodeAccessStrategy` stays in force; this is a narrow Public read that returns a purpose-built DTO.
 * Proof of access is one of: the verified owner's session, a receipt bound to this code, or code + email.
 * Every failure (unknown code, unplaced order, wrong email, bad or expired receipt) returns the same payload.
 * Only the guessable path (email) is throttled, and it is throttled identically whether or not the code exists.
 */
@Injectable()
export class LocalOrderViewService {
  private readonly perClientAndCode = new LocalRequestBudget();
  /** Failed email lookups per code. Only failures count, so a right answer never uses up the allowance of guessing. */
  private readonly failuresPerCode = new LocalRequestBudget();
  private readonly everyone = new LocalRequestBudget();

  constructor(
    private readonly connection: TransactionalConnection,
    private readonly orders: OrderService,
    private readonly products: ProductService,
  ) {}

  async view(ctx: RequestContext, input: { code: string; receipt?: string | null; email?: string | null }) {
    const code = text(input.code, 64);
    if (!isOrderCodeShape(code)) return ORDER_VIEW_NOT_FOUND;
    const env = readEnvironment();
    const receiptValid = verifyReceipt(env.cookieSecret, text(input.receipt, 400), code);
    const email = text(input.email, 320);
    const emailPath = !receiptValid && normalizeEmail(email) !== '';
    if (emailPath) {
      // Decided before looking anything up, so an unknown code and a known code are treated identically. Five failed
      // guesses lock the code for the window (even for the right email afterwards); ten lookups per client and code.
      const client = forwardedClientIp(ctx);
      if (this.failuresPerCode.exhausted(code, 5)) return ORDER_VIEW_RATE_LIMITED;
      if (client && !this.perClientAndCode.consume(`${client}|${code}`, 10, WINDOW_MS)) return ORDER_VIEW_RATE_LIMITED;
      if (!this.everyone.consume('all', 300, WINDOW_MS)) return ORDER_VIEW_RATE_LIMITED;
    }
    const order = await this.orders.findOneByCode(ctx, code);
    const placed = !!order && order.active === false && !!order.orderPlacedAt;
    const owner = placed && !!ctx.activeUserId && await this.isSignedInOwner(ctx, order!);
    // Always run the comparison (against an empty string when there is no order) so timing does not reveal existence.
    const emailOk = emailsMatch(email, placed ? order!.customer?.emailAddress : '');
    const proof = viewAuthorization({ signedInOwner: owner, receiptValid, emailMatches: emailOk });
    if (!placed || proof === 'none') {
      if (emailPath) this.failuresPerCode.consume(code, 5, WINDOW_MS);
      return ORDER_VIEW_NOT_FOUND;
    }
    return { ok: true, code: 'OK', message: 'Order found.', order: await this.toView(ctx, order!, !!ctx.activeUserId) };
  }

  private async isSignedInOwner(ctx: RequestContext, order: Order): Promise<boolean> {
    const user = await this.connection.getRepository(ctx, User).findOne({ where: { id: ctx.activeUserId!, verified: true } });
    return !!user && !!order.customer?.user && String(order.customer.user.id) === String(user.id);
  }

  private async toView(ctx: RequestContext, order: Order, viewerSignedIn: boolean) {
    const payments = await this.orders.getOrderPayments(ctx, order.id);
    const fulfillments = await this.orders.getOrderFulfillments(ctx, order);
    let refundedTotal = 0;
    for (const payment of payments) {
      for (const refund of await this.orders.getPaymentRefunds(ctx, payment.id)) if (refund.state !== 'Failed') refundedTotal += refund.total;
    }
    const productIds = [...new Set(order.lines.map(line => String(line.productVariant.productId)))];
    const products = new Map<string, { slug: string; name: string; imageUrl: string | null }>();
    for (const productId of productIds) {
      const product = await this.products.findOne(ctx, productId);
      if (product) products.set(productId, { slug: product.slug, name: product.name, imageUrl: (product.customFields as { frontCutout?: string | null } | undefined)?.frontCutout ?? null });
    }
    const hasUser = !!order.customer?.user;
    const canClaim = canClaimOrder(hasUser, viewerSignedIn);
    const address = order.shippingAddress ?? {};
    return {
      code: order.code, state: order.state, placedAt: order.orderPlacedAt, currencyCode: order.currencyCode, totalQuantity: order.totalQuantity,
      subTotalWithTax: order.subTotalWithTax, shippingWithTax: order.shippingWithTax, totalWithTax: order.totalWithTax, refundedTotal,
      emailMasked: maskEmail(order.customer?.emailAddress ?? ''),
      shippingAddress: {
        fullName: address.fullName ?? null, streetLine1: address.streetLine1 ?? null, streetLine2: address.streetLine2 ?? null, city: address.city ?? null,
        province: address.province ?? null, postalCode: address.postalCode ?? null, countryCode: address.countryCode ?? null, phoneNumber: address.phoneNumber ?? null,
      },
      lines: order.lines.map(line => {
        const product = products.get(String(line.productVariant.productId));
        return {
          id: line.id, productVariantId: line.productVariantId, productId: line.productVariant.productId, productSlug: product?.slug ?? null,
          productName: product?.name ?? line.productVariant.name, variantName: line.productVariant.name, sku: line.productVariant.sku,
          quantity: line.quantity, unitPriceWithTax: line.proratedUnitPriceWithTax, linePriceWithTax: line.proratedLinePriceWithTax, imageUrl: product?.imageUrl ?? null,
        };
      }),
      payments: payments.map(payment => ({
        method: payment.method, state: payment.state, amount: payment.amount,
        simulation: payment.method === 'local-payment-simulator',
      })),
      fulfillments: fulfillments.map(fulfillment => ({ state: fulfillment.state, method: fulfillment.method, trackingCode: fulfillment.trackingCode || null })),
      canClaim,
      // The claim step needs the contact the order was placed with. Only a viewer who already proved access (receipt, email
      // or session) gets here, and only while the order has no account; it is never part of an account holder's view.
      claim: canClaim && order.customer ? { emailAddress: order.customer.emailAddress, firstName: order.customer.firstName, lastName: order.customer.lastName } : null,
      community: { eligible: PLACED_STATES.includes(order.state), accountRequired: canClaim },
    };
  }
}
