import { CustomerService, OrderProcess, TransactionalConnection, User } from '@vendure/core';
import { addressComplete } from './rules';
import { hasLocalPayment } from './simulator';

let connection: TransactionalConnection;
let customers: CustomerService;

export const localCheckoutProcess: OrderProcess<string> = {
  init(injector) { connection = injector.get(TransactionalConnection); customers = injector.get(CustomerService); },
  async onTransitionStart(_from, to, { ctx, order }) {
    if (!['ArrangingPayment', 'PaymentAuthorized', 'PaymentSettled'].includes(to)) return;
    if (!ctx.activeUserId) return 'Sign in and verify your account before checkout.';
    const user = await connection.getRepository(ctx, User).findOne({ where: { id: ctx.activeUserId, verified: true } });
    const customer = user && await customers.findOneByUserId(ctx, user.id);
    if (!user || !customer || String(customer.id) !== String(order.customerId)) return 'Checkout is restricted to the verified account that owns this order.';
    if (!addressComplete(order.shippingAddress) || !addressComplete(order.billingAddress)) return 'Provide complete shipping and billing addresses in India.';
    if (['PaymentAuthorized', 'PaymentSettled'].includes(to) && !hasLocalPayment(ctx)) {
      return 'Use the local transaction-protected payment simulation.';
    }
  },
};
