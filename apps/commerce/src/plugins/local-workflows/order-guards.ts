import { Customer, CustomerService, Order, OrderProcess, RequestContext, TransactionalConnection, User } from '@vendure/core';
import { guestMayActOnOrder } from './guest-rules';
import { addressComplete } from './rules';
import { hasTrustedPayment, initTrustedPayments } from './trusted-payment';

let connection: TransactionalConnection;
let customers: CustomerService;

/** Null when the order may enter checkout for this caller, otherwise the refusal shown to them. */
async function arrangingPaymentProblem(ctx: RequestContext, order: Order): Promise<string | null> {
  if (ctx.activeUserId) {
    // A signed-in shopper must be the verified owner, exactly as before guest checkout existed.
    const user = await connection.getRepository(ctx, User).findOne({ where: { id: ctx.activeUserId, verified: true } });
    const customer = user && await customers.findOneByUserId(ctx, user.id);
    if (!user || !customer || String(customer.id) !== String(order.customerId)) return 'Checkout is restricted to the verified account that owns this order.';
    return null;
  }
  // An anonymous shopper: only the session that owns this order, and only while the contact email is not a registered account.
  const contact = order.customerId == null ? null : await connection.getRepository(ctx, Customer).findOne({ where: { id: order.customerId }, relations: { user: true } });
  const allowed = guestMayActOnOrder({
    sessionActiveOrderId: ctx.session?.activeOrderId, orderId: order.id,
    customerEmail: contact?.emailAddress, customerHasUser: !!contact?.user,
  });
  return allowed ? null : 'Checkout is restricted to the shopper who owns this order. Sign in if this email already has an account.';
}

export const localCheckoutProcess: OrderProcess<string> = {
  init(injector) {
    connection = injector.get(TransactionalConnection);
    customers = injector.get(CustomerService);
    initTrustedPayments(connection);
  },
  async onTransitionStart(_from, to, { ctx, order }) {
    if (!['ArrangingPayment', 'PaymentAuthorized', 'PaymentSettled'].includes(to)) return;
    if (!order.customer?.emailAddress?.trim()) return 'Provide a contact email before checkout.';
    if (!addressComplete(order.shippingAddress) || !addressComplete(order.billingAddress)) return 'Provide complete shipping and billing addresses in India.';
    if (to === 'ArrangingPayment') {
      return (await arrangingPaymentProblem(ctx, order)) ?? undefined;
    }
    // Authorized/Settled come only from a protected flow (the local simulator or a verified Razorpay payment),
    // never from a staff manual payment or a native addPaymentToOrder call. Those flows authorised the caller already.
    if (!hasTrustedPayment(ctx)) return 'Use the protected local payment simulation or the Razorpay checkout.';
  },
};
