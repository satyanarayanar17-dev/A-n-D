import { PluginCommonModule, ScheduledTask, VendurePlugin } from '@vendure/core';
import { MailPlugin } from '../mail/plugin';
import { CommunityAdminService } from './admin.service';
import { AhAdminResolver } from './admin.resolver';
import { AuditService } from './audit.service';
import { AH_ENTITIES } from './entities';
import { EventService } from './event.service';
import { FitService } from './fit.service';
import { IdeaService } from './idea.service';
import { CommunityLimits } from './limits.service';
import { COMMUNITY_ROUTE, CommunityMediaController, communityRequestLimit } from './media.controller';
import { MediaService } from './media.service';
import { MembershipService } from './membership.service';
import { MembershipSubscriber } from './membership.subscriber';
import { ModerationService } from './moderation.service';
import { communityPermissions } from './permissions';
import { PollService } from './poll.service';
import { adminSchema, shopSchema } from './schema';
import { AhShopResolver } from './shop.resolver';
import { CommunitySweep } from './sweep.service';
import { CommunitySystem } from './system.service';
import { ThreadService } from './thread.service';

/** Runs on the worker every hour: missed memberships, polls past their close time, orphaned uploads. */
const sweepTask = new ScheduledTask({
  id: 'ah-hourly-sweep',
  description: 'After Hours: backstop for missed memberships, close expired polls, delete orphaned uploads',
  schedule: cron => cron.every(1).hours(),
  timeout: 120_000,
  execute: async ({ injector }) => injector.get(CommunitySweep).run(),
});

@VendurePlugin({
  imports: [PluginCommonModule, MailPlugin],
  entities: AH_ENTITIES,
  providers: [
    CommunityLimits, CommunitySystem, AuditService, MembershipService, MembershipSubscriber, PollService, IdeaService, EventService, MediaService, FitService,
    ThreadService, ModerationService, CommunityAdminService, CommunitySweep,
  ],
  controllers: [CommunityMediaController],
  shopApiExtensions: { schema: shopSchema, resolvers: [AhShopResolver] },
  adminApiExtensions: { schema: adminSchema, resolvers: [AhAdminResolver] },
  dashboard: '../operations-dashboard/community-index.tsx',
  configuration: config => {
    config.authOptions.customPermissions = [...(config.authOptions.customPermissions ?? []), ...communityPermissions];
    config.apiOptions.middleware = [...config.apiOptions.middleware, { route: COMMUNITY_ROUTE, handler: communityRequestLimit, beforeListen: true }];
    config.schedulerOptions.tasks = [...(config.schedulerOptions.tasks ?? []), sweepTask];
    return config;
  },
  compatibility: '^3.8.1',
})
export class AfterHoursPlugin {}
