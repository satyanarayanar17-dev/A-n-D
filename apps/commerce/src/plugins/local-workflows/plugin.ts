import { Args, Mutation, Query, Resolver } from '@nestjs/graphql';
import { Allow, Ctx, ID, LanguageCode, Permission, PluginCommonModule, RequestContext, ShippingEligibilityChecker, Transaction, VendurePlugin } from '@vendure/core';
import gql from 'graphql-tag';
import { MailPlugin } from '../mail/plugin';
import { CheckoutActorService } from './checkout-actor.service';
import { LocalPaymentAttempt, LocalReturnRequest, LocalWorkflowAudit } from './entities';
import { LocalOrderViewService } from './order-view.service';
import { LocalOutboxService } from './outbox.service';
import { LocalWorkflowsService } from './workflows.service';
import { LocalSessionRevocationService } from './session-revocation.service';

const sharedSchema = gql`
  type LocalReturnRequest {
    id: ID!
    createdAt: DateTime!
    updatedAt: DateTime!
    orderId: ID!
    orderCode: String!
    customerId: ID!
    reason: String!
    status: String!
    staffNote: String
  }
`;
const shopSchema = gql`
  ${sharedSchema}
  # receipt is a signed, order-bound proof of purchase (48 h) the storefront keeps in an HttpOnly cookie; null on failure.
  type LocalPaymentResult { success: Boolean!, errorCode: String, message: String!, order: Order, receipt: String }
  type LocalOrderViewLine {
    id: ID!, productVariantId: ID!, productId: ID!, productSlug: String, productName: String!, variantName: String!, sku: String!,
    quantity: Int!, unitPriceWithTax: Int!, linePriceWithTax: Int!, imageUrl: String
  }
  type LocalOrderViewAddress {
    fullName: String, streetLine1: String, streetLine2: String, city: String, province: String, postalCode: String, countryCode: String, phoneNumber: String
  }
  type LocalOrderViewPayment { method: String!, state: String!, amount: Int!, simulation: Boolean! }
  type LocalOrderViewFulfillment { state: String!, method: String!, trackingCode: String }
  type LocalOrderViewCommunity { eligible: Boolean!, accountRequired: Boolean! }
  # Present only while the order can still be claimed. It is exactly what the claim needs: register this email with
  # these names and no password, then set the password when verifying. Never returned for an account holder's order.
  type LocalOrderViewClaim { emailAddress: String!, firstName: String!, lastName: String! }
  type LocalOrderView {
    code: String!, state: String!, placedAt: DateTime, currencyCode: String!, totalQuantity: Int!,
    subTotalWithTax: Int!, shippingWithTax: Int!, totalWithTax: Int!, refundedTotal: Int!, emailMasked: String!,
    shippingAddress: LocalOrderViewAddress!, lines: [LocalOrderViewLine!]!, payments: [LocalOrderViewPayment!]!,
    fulfillments: [LocalOrderViewFulfillment!]!, canClaim: Boolean!, claim: LocalOrderViewClaim, community: LocalOrderViewCommunity!
  }
  type LocalOrderViewResult { ok: Boolean!, code: String!, message: String!, order: LocalOrderView }
  extend type Query {
    localMyReturnRequests(orderId: ID): [LocalReturnRequest!]!
    localOrderView(code: String!, receipt: String, email: String): LocalOrderViewResult!
  }
  extend type Mutation {
    simulateLocalPayment(orderId: ID!, outcome: String!, idempotencyKey: String!): LocalPaymentResult!
    requestLocalReturn(orderId: ID!, reason: String!): LocalReturnRequest!
  }
`;
const adminSchema = gql`
  ${sharedSchema}
  type LocalDevelopmentMessage {
    id: ID!, createdAt: DateTime!, kind: String!, recipient: String!, subject: String!, body: String!, url: String!
  }
  type LocalOperationsSummary {
    asOf: DateTime!, mode: String!, paymentMode: String!, currencyCode: String!, customerRecords: Int!, verifiedCustomers: Int!,
    paidOrders: Int!, capturedMinor: Float!, refundedMinor: Float!, netCapturedMinor: Float!,
    lowStockVariants: Int!, failedJobs: Int!, queuedJobs: Int!, pendingReturns: Int!
  }
  extend type Query {
    localOperationsSummary: LocalOperationsSummary!
    localReturnRequests(take: Int): [LocalReturnRequest!]!
    localDevelopmentMessages(take: Int): [LocalDevelopmentMessage!]!
  }
  extend type Mutation { updateLocalReturnRequest(id: ID!, status: String!, staffNote: String): LocalReturnRequest! }
`;

@Resolver()
class LocalShopResolver {
  constructor(private readonly workflows: LocalWorkflowsService, private readonly orderView: LocalOrderViewService) {}
  @Query() @Allow(Permission.Owner)
  localMyReturnRequests(@Ctx() ctx: RequestContext, @Args('orderId') orderId?: ID) { return this.workflows.myReturns(ctx, orderId); }
  // Public: no anonymous session is minted for a lookup. Proof is the owner's session, a receipt, or code + email.
  @Query() @Allow(Permission.Public)
  localOrderView(@Ctx() ctx: RequestContext, @Args('code') code: string, @Args('receipt') receipt?: string, @Args('email') email?: string) {
    return this.orderView.view(ctx, { code, receipt, email });
  }
  @Mutation() @Transaction() @Allow(Permission.Owner)
  simulateLocalPayment(@Ctx() ctx: RequestContext, @Args('orderId') orderId: ID, @Args('outcome') outcome: string, @Args('idempotencyKey') key: string) {
    return this.workflows.simulatePayment(ctx, orderId, outcome, key);
  }
  @Mutation() @Transaction() @Allow(Permission.Owner)
  requestLocalReturn(@Ctx() ctx: RequestContext, @Args('orderId') orderId: ID, @Args('reason') reason: string) { return this.workflows.requestReturn(ctx, orderId, reason); }
}

@Resolver()
class LocalAdminResolver {
  constructor(private readonly workflows: LocalWorkflowsService, private readonly outbox: LocalOutboxService) {}
  @Query() @Allow(Permission.ReadOrder)
  localOperationsSummary(@Ctx() ctx: RequestContext) { return this.workflows.summary(ctx); }
  @Query() @Allow(Permission.ReadOrder)
  localReturnRequests(@Ctx() ctx: RequestContext, @Args('take') take?: number) { return this.workflows.returns(ctx, take); }
  @Query() @Allow(Permission.SuperAdmin)
  localDevelopmentMessages(@Args('take') take?: number) { return this.outbox.list(take); }
  @Mutation() @Transaction() @Allow(Permission.UpdateOrder)
  updateLocalReturnRequest(@Ctx() ctx: RequestContext, @Args('id') id: ID, @Args('status') status: string, @Args('staffNote') note?: string) { return this.workflows.updateReturn(ctx, id, status, note); }
}

export const localShippingEligibilityChecker = new ShippingEligibilityChecker({
  code: 'local-india-shipping',
  description: [{ languageCode: LanguageCode.en, value: 'LOCAL TEST — India address and INR only' }],
  args: {},
  check: (_ctx, order) => order.currencyCode === 'INR' && order.shippingAddress?.countryCode === 'IN',
});

@VendurePlugin({
  imports: [PluginCommonModule, MailPlugin],
  entities: [LocalPaymentAttempt, LocalReturnRequest, LocalWorkflowAudit],
  providers: [LocalWorkflowsService, LocalOutboxService, LocalSessionRevocationService, CheckoutActorService, LocalOrderViewService],
  exports: [CheckoutActorService],
  shopApiExtensions: { schema: shopSchema, resolvers: [LocalShopResolver] },
  adminApiExtensions: { schema: adminSchema, resolvers: [LocalAdminResolver] },
  dashboard: '../operations-dashboard/index.tsx',
  compatibility: '^3.8.1',
})
export class LocalWorkflowsPlugin {}
