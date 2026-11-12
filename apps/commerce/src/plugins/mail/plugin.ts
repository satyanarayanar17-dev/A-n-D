import { Args, Mutation, Resolver } from '@nestjs/graphql';
import { Allow, Ctx, Permission, PluginCommonModule, RequestContext, ScheduledTask, Transaction, VendurePlugin } from '@vendure/core';
import gql from 'graphql-tag';
import { readEnvironment } from '../../environment';
import { MailOutbox, MarketingSubscription } from './entities';
import { createMailTransport, MAIL_TRANSPORT, MailService } from './mail.service';
import { MarketingService } from './marketing.service';
import { OrderMailSubscriber } from './order-mail.subscriber';

const shopSchema = gql`
  type MarketingResult { ok: Boolean!, code: String!, message: String!, kind: String, topic: String }
  input SubscribeNewsletterInput { email: String!, consent: Boolean!, source: String!, website: String }
  input SubscribeDropNotifyInput { email: String!, dropSlug: String!, consent: Boolean!, source: String!, website: String }
  extend type Mutation {
    subscribeNewsletter(input: SubscribeNewsletterInput!): MarketingResult!
    subscribeDropNotify(input: SubscribeDropNotifyInput!): MarketingResult!
    confirmMarketingSubscription(token: String!): MarketingResult!
    unsubscribeMarketing(token: String!): MarketingResult!
  }
`;

// Public on purpose: a newsletter visitor must not be given an anonymous session, and every outcome is a typed payload.
@Resolver()
class MarketingShopResolver {
  constructor(private readonly marketing: MarketingService) {}
  @Mutation() @Transaction() @Allow(Permission.Public)
  subscribeNewsletter(@Ctx() ctx: RequestContext, @Args('input') input: { email: string; consent: boolean; source: string; website?: string | null }) {
    return this.marketing.subscribe(ctx, 'NEWSLETTER', input);
  }
  @Mutation() @Transaction() @Allow(Permission.Public)
  subscribeDropNotify(@Ctx() ctx: RequestContext, @Args('input') input: { email: string; dropSlug: string; consent: boolean; source: string; website?: string | null }) {
    return this.marketing.subscribe(ctx, 'DROP_NOTIFY', { ...input, topic: input.dropSlug });
  }
  @Mutation() @Transaction() @Allow(Permission.Public)
  confirmMarketingSubscription(@Ctx() ctx: RequestContext, @Args('token') token: string) { return this.marketing.confirm(ctx, token); }
  @Mutation() @Transaction() @Allow(Permission.Public)
  unsubscribeMarketing(@Ctx() ctx: RequestContext, @Args('token') token: string) { return this.marketing.unsubscribe(ctx, token); }
}

/** Runs on the worker. Recovers outbox rows whose job was lost and gives up on rows that keep failing. */
const mailSweepTask = new ScheduledTask({
  id: 'mail-outbox-sweep',
  description: 'Re-queue mail whose delivery job was lost; fail rows that exhausted their attempts',
  schedule: cron => cron.every(2).minutes(),
  timeout: 60_000,
  execute: async ({ injector }) => injector.get(MailService).sweep(),
});

@VendurePlugin({
  imports: [PluginCommonModule],
  entities: [MailOutbox, MarketingSubscription],
  providers: [
    { provide: MAIL_TRANSPORT, useFactory: () => createMailTransport(readEnvironment().mailTransport) },
    MailService, MarketingService, OrderMailSubscriber,
  ],
  exports: [MailService],
  shopApiExtensions: { schema: shopSchema, resolvers: [MarketingShopResolver] },
  configuration: config => {
    config.schedulerOptions.tasks = [...(config.schedulerOptions.tasks ?? []), mailSweepTask];
    return config;
  },
  compatibility: '^3.8.1',
})
export class MailPlugin {}
