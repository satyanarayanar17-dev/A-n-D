import { Args, Mutation, Query, Resolver } from '@nestjs/graphql';
import { Allow, Ctx, ID, LanguageCode, Permission, PluginCommonModule, RequestContext, ShippingEligibilityChecker, Transaction, VendurePlugin } from '@vendure/core';
import gql from 'graphql-tag';
import { LocalPaymentAttempt, LocalReturnRequest, LocalWorkflowAudit } from './entities';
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
  type LocalPaymentResult { success: Boolean!, errorCode: String, message: String!, order: Order }
  extend type Query { localMyReturnRequests(orderId: ID): [LocalReturnRequest!]! }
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
    asOf: DateTime!, mode: String!, currencyCode: String!, customerRecords: Int!, verifiedCustomers: Int!,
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
  constructor(private readonly workflows: LocalWorkflowsService) {}
  @Query() @Allow(Permission.Owner)
  localMyReturnRequests(@Ctx() ctx: RequestContext, @Args('orderId') orderId?: ID) { return this.workflows.myReturns(ctx, orderId); }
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
  imports: [PluginCommonModule],
  entities: [LocalPaymentAttempt, LocalReturnRequest, LocalWorkflowAudit],
  providers: [LocalWorkflowsService, LocalOutboxService, LocalSessionRevocationService],
  shopApiExtensions: { schema: shopSchema, resolvers: [LocalShopResolver] },
  adminApiExtensions: { schema: adminSchema, resolvers: [LocalAdminResolver] },
  dashboard: '../operations-dashboard/index.tsx',
  compatibility: '^3.8.1',
})
export class LocalWorkflowsPlugin {}
