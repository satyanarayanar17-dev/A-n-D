import { Args, Mutation, Query, Resolver } from '@nestjs/graphql';
import { Allow, Ctx, ID, Permission, PluginCommonModule, RequestContext, ScheduledTask, VendurePlugin } from '@vendure/core';
import gql from 'graphql-tag';
import { LocalWorkflowsPlugin } from '../local-workflows/plugin';
import { MailPlugin } from '../mail/plugin';
import { PaymentStockHold, RazorpayOrder, RazorpayPayment, RazorpayWebhookEvent } from './entities';
import { RazorpayService } from './razorpay.service';
import { razorpayWebhookMiddleware, RazorpayWebhookController, WEBHOOK_ROUTE } from './webhook';

const shopSchema = gql`
  type LocalPaymentConfig { mode: String!, razorpayKeyId: String, simulatorEnabled: Boolean!, mockOrigin: String }
  type RazorpayPrefill { name: String, email: String, contact: String }
  type RazorpaySession {
    razorpayOrderId: String!, amountMinor: Int!, currency: String!, keyId: String!, mode: String!, prefill: RazorpayPrefill!, expiresAt: DateTime!
  }
  type RazorpayOrderResult { ok: Boolean!, code: String!, message: String!, session: RazorpaySession }
  # status is PAID, PENDING, FAILED or REFUND_INITIATED; receipt is set only when PAID.
  type RazorpayConfirmResult { ok: Boolean!, code: String!, message: String!, status: String, receipt: String, order: Order }
  extend type Query { localPaymentConfig: LocalPaymentConfig! }
  extend type Mutation {
    createRazorpayOrder(orderId: ID!): RazorpayOrderResult!
    confirmRazorpayPayment(orderCode: String!, razorpayOrderId: String!, razorpayPaymentId: String!, razorpaySignature: String!): RazorpayConfirmResult!
  }
`;

// Neither mutation uses @Transaction(): network calls must happen before any lock, so the service opens its own
// transactions (withTransaction) only around the database work. Owner permission so a guest's session token is honoured.
@Resolver()
class RazorpayShopResolver {
  constructor(private readonly razorpay: RazorpayService) {}
  @Query() @Allow(Permission.Public)
  localPaymentConfig() { return this.razorpay.config(); }
  @Mutation() @Allow(Permission.Owner)
  createRazorpayOrder(@Ctx() ctx: RequestContext, @Args('orderId') orderId: ID) { return this.razorpay.createSession(ctx, orderId); }
  @Mutation() @Allow(Permission.Owner)
  confirmRazorpayPayment(
    @Ctx() ctx: RequestContext, @Args('orderCode') orderCode: string, @Args('razorpayOrderId') razorpayOrderId: string,
    @Args('razorpayPaymentId') razorpayPaymentId: string, @Args('razorpaySignature') razorpaySignature: string,
  ) {
    return this.razorpay.confirm(ctx, { orderCode, razorpayOrderId, razorpayPaymentId, razorpaySignature });
  }
}

/** Every five minutes on the worker: settles what webhooks did not deliver. This is what makes razorpay-test work without a tunnel. */
const reconcileTask = new ScheduledTask({
  id: 'razorpay-reconcile',
  description: 'Poll Razorpay for captured payments, unfinished refunds and expired stock holds',
  schedule: cron => cron.every(5).minutes(),
  timeout: 120_000,
  execute: async ({ injector }) => injector.get(RazorpayService).reconcile(),
});
const purgeHoldsTask = new ScheduledTask({
  id: 'payment-hold-purge',
  description: 'Delete expired advisory stock holds',
  schedule: cron => cron.everyDayAt(3, 30),
  timeout: 60_000,
  execute: async ({ injector }) => injector.get(RazorpayService).purgeHolds(),
});

@VendurePlugin({
  imports: [PluginCommonModule, MailPlugin, LocalWorkflowsPlugin],
  entities: [RazorpayOrder, RazorpayPayment, RazorpayWebhookEvent, PaymentStockHold],
  providers: [RazorpayService],
  controllers: [RazorpayWebhookController],
  shopApiExtensions: { schema: shopSchema, resolvers: [RazorpayShopResolver] },
  configuration: config => {
    config.apiOptions.middleware = [...config.apiOptions.middleware, { route: WEBHOOK_ROUTE, handler: razorpayWebhookMiddleware, beforeListen: true }];
    config.schedulerOptions.tasks = [...(config.schedulerOptions.tasks ?? []), reconcileTask, purgeHoldsTask];
    return config;
  },
  compatibility: '^3.8.1',
})
export class RazorpayPlugin {}
