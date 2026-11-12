import { Args, Mutation, Query, Resolver } from '@nestjs/graphql';
import { Allow, Ctx, RequestContext, Transaction } from '@vendure/core';
import { CommunityAdminService } from './admin.service';
import { EventInput, EventService } from './event.service';
import { IdeaService } from './idea.service';
import { MediaService } from './media.service';
import { MembershipService } from './membership.service';
import { ModerationService } from './moderation.service';
import { MANAGE_ACCESS, MODERATE_ACCESS, READ_ACCESS } from './permissions';
import { PollInput, PollService } from './poll.service';

/**
 * Authorised with `@Allow` custom permissions (a dashboard navigation `isVisible` is presentation only).
 * Reads accept ReadCommunity, ModerateCommunity or ManageCommunity; writes need exactly the permission named.
 */
@Resolver()
export class AhAdminResolver {
  constructor(
    private readonly membership: MembershipService, private readonly polls: PollService, private readonly ideas: IdeaService, private readonly events: EventService,
    private readonly moderation: ModerationService, private readonly media: MediaService, private readonly admin: CommunityAdminService,
  ) {}

  // ---------------------------------------------------------------- reads

  @Query() @Allow(...READ_ACCESS)
  ahMembers(@Ctx() ctx: RequestContext, @Args('search') search?: string, @Args('level') level?: string, @Args('status') status?: string, @Args('take') take?: number, @Args('skip') skip?: number) {
    return this.membership.listMembers(ctx, { search, level, status, take, skip });
  }
  @Query() @Allow(...READ_ACCESS)
  ahPollResults(@Ctx() ctx: RequestContext, @Args('status') status?: string, @Args('take') take?: number) { return this.polls.results(ctx, status, take); }
  @Query() @Allow(...READ_ACCESS)
  ahIdeas(@Ctx() ctx: RequestContext, @Args('status') status?: string, @Args('take') take?: number, @Args('skip') skip?: number) { return this.ideas.adminList(ctx, status, take, skip); }
  @Query() @Allow(...READ_ACCESS)
  ahAdminEvents(@Ctx() ctx: RequestContext, @Args('status') status?: string, @Args('take') take?: number) { return this.events.adminList(ctx, status, take); }
  @Query() @Allow(...READ_ACCESS)
  ahEventRsvps(@Ctx() ctx: RequestContext, @Args('eventId') eventId: string) { return this.events.rsvps(ctx, eventId); }
  @Query() @Allow(...READ_ACCESS)
  ahFitQueue(@Ctx() ctx: RequestContext, @Args('status') status?: string, @Args('take') take?: number, @Args('skip') skip?: number) { return this.moderation.fitQueue(ctx, status, take, skip); }
  @Query() @Allow(...READ_ACCESS)
  ahThreadQueue(@Ctx() ctx: RequestContext, @Args('status') status?: string, @Args('take') take?: number, @Args('skip') skip?: number) { return this.moderation.threadQueue(ctx, status, take, skip); }
  @Query() @Allow(...READ_ACCESS)
  ahCommentQueue(@Ctx() ctx: RequestContext, @Args('status') status?: string, @Args('take') take?: number, @Args('skip') skip?: number) { return this.moderation.commentQueue(ctx, status, take, skip); }
  @Query() @Allow(...READ_ACCESS)
  ahReports(@Ctx() ctx: RequestContext, @Args('status') status?: string, @Args('take') take?: number, @Args('skip') skip?: number) { return this.moderation.reports(ctx, status, take, skip); }
  @Query() @Allow(...READ_ACCESS)
  ahAuditLog(@Ctx() ctx: RequestContext, @Args('action') action?: string, @Args('targetType') targetType?: string, @Args('take') take?: number, @Args('skip') skip?: number) {
    return this.admin.auditLog(ctx, { action, targetType, take, skip });
  }
  @Query() @Allow(...READ_ACCESS)
  ahCommunitySummary(@Ctx() ctx: RequestContext) { return this.admin.summary(ctx); }
  @Query() @Allow(...READ_ACCESS)
  marketingSummary(@Ctx() ctx: RequestContext) { return this.admin.marketingSummary(ctx); }

  // ---------------------------------------------------------------- moderation

  // A read that writes an audit row (staff viewing a member's private image), so it runs in a transaction.
  @Query() @Transaction() @Allow(...MODERATE_ACCESS)
  ahModerationMedia(@Ctx() ctx: RequestContext, @Args('mediaId') mediaId: string) { return this.media.moderationMedia(ctx, mediaId); }
  @Mutation() @Transaction() @Allow(...MODERATE_ACCESS)
  ahSuspendMember(@Ctx() ctx: RequestContext, @Args('memberId') memberId: string, @Args('reason') reason: string) { return this.membership.suspend(ctx, memberId, reason); }
  @Mutation() @Transaction() @Allow(...MODERATE_ACCESS)
  ahRestoreMember(@Ctx() ctx: RequestContext, @Args('memberId') memberId: string, @Args('reason') reason: string) { return this.membership.restore(ctx, memberId, reason); }
  @Mutation() @Transaction() @Allow(...MODERATE_ACCESS)
  ahReviewIdea(@Ctx() ctx: RequestContext, @Args('id') id: string, @Args('status') status: string, @Args('staffNote') staffNote?: string) { return this.ideas.review(ctx, id, status, staffNote); }
  @Mutation() @Transaction() @Allow(...MODERATE_ACCESS)
  ahMarkAttendance(@Ctx() ctx: RequestContext, @Args('rsvpId') rsvpId: string, @Args('status') status: string) { return this.events.markAttendance(ctx, rsvpId, status); }
  @Mutation() @Transaction() @Allow(...MODERATE_ACCESS)
  ahModerateFit(@Ctx() ctx: RequestContext, @Args('id') id: string, @Args('decision') decision: string, @Args('reason') reason?: string) { return this.moderation.moderateFit(ctx, id, decision, reason); }
  @Mutation() @Transaction() @Allow(...MODERATE_ACCESS)
  ahModerateThread(@Ctx() ctx: RequestContext, @Args('id') id: string, @Args('action') action: string, @Args('reason') reason?: string) { return this.moderation.moderateThread(ctx, id, action, reason); }
  @Mutation() @Transaction() @Allow(...MODERATE_ACCESS)
  ahModerateComment(@Ctx() ctx: RequestContext, @Args('id') id: string, @Args('action') action: string, @Args('reason') reason?: string) { return this.moderation.moderateComment(ctx, id, action, reason); }
  @Mutation() @Transaction() @Allow(...MODERATE_ACCESS)
  ahResolveReport(@Ctx() ctx: RequestContext, @Args('id') id: string, @Args('resolution') resolution: string, @Args('note') note?: string) { return this.moderation.resolveReport(ctx, id, resolution, note); }

  // ---------------------------------------------------------------- management

  @Mutation() @Transaction() @Allow(...MANAGE_ACCESS)
  ahSetMemberLevel(@Ctx() ctx: RequestContext, @Args('memberId') memberId: string, @Args('level') level: string, @Args('reason') reason: string) { return this.membership.setLevel(ctx, memberId, level, reason); }
  @Mutation() @Transaction() @Allow(...MANAGE_ACCESS)
  ahSavePoll(@Ctx() ctx: RequestContext, @Args('input') input: PollInput) { return this.polls.save(ctx, input); }
  @Mutation() @Transaction() @Allow(...MANAGE_ACCESS)
  ahSetPollStatus(@Ctx() ctx: RequestContext, @Args('id') id: string, @Args('status') status: string) { return this.polls.setStatus(ctx, id, status); }
  @Mutation() @Transaction() @Allow(...MANAGE_ACCESS)
  ahSaveEvent(@Ctx() ctx: RequestContext, @Args('input') input: EventInput) { return this.events.save(ctx, input); }
  @Mutation() @Transaction() @Allow(...MANAGE_ACCESS)
  ahSetEventStatus(@Ctx() ctx: RequestContext, @Args('id') id: string, @Args('status') status: string) { return this.events.setStatus(ctx, id, status); }
  @Mutation() @Transaction() @Allow(...MANAGE_ACCESS)
  ahCloseChallenge(@Ctx() ctx: RequestContext, @Args('eventId') eventId: string) { return this.events.closeChallenge(ctx, eventId); }
  @Mutation() @Transaction() @Allow(...MANAGE_ACCESS)
  ahSendDropNotification(@Ctx() ctx: RequestContext, @Args('dropSlug') dropSlug: string, @Args('dropName') dropName?: string) { return this.admin.sendDropNotification(ctx, dropSlug, dropName); }
}
