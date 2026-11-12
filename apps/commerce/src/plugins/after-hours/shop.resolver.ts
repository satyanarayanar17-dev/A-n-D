import { Args, Mutation, Query, Resolver } from '@nestjs/graphql';
import { Allow, Ctx, Permission, RequestContext, Transaction } from '@vendure/core';
import { EventService } from './event.service';
import { FitInput, FitService } from './fit.service';
import { IdeaService } from './idea.service';
import { Gate, MembershipService } from './membership.service';
import { PollService } from './poll.service';
import { ThreadService } from './thread.service';
import { Capability } from './rules';

type Member = Extract<Gate, { ok: true }>;

/**
 * Every Shop operation is Public at the GraphQL layer and decides membership itself (the gate): nothing here throws for
 * a condition a visitor can cause, so the storefront never mistakes "not a member" for "the shop is offline".
 */
@Resolver()
export class AhShopResolver {
  constructor(
    private readonly membership: MembershipService, private readonly polls: PollService, private readonly ideas: IdeaService,
    private readonly events: EventService, private readonly fits: FitService, private readonly threads: ThreadService,
  ) {}

  /** Gate, then run `action` with the member; otherwise the gate's failure merged with `empty` (the non-null fields a failed payload still needs). */
  private async guarded(ctx: RequestContext, empty: object, capability: Capability | undefined, action: (gate: Member) => Promise<object>) {
    const gate = await this.membership.gate(ctx, capability);
    return gate.ok ? action(gate) : { ...gate.failure, ...empty };
  }

  // ---------------------------------------------------------------- identity and public

  @Query() @Allow(Permission.Public)
  ahMyCommunity(@Ctx() ctx: RequestContext) { return this.membership.myCommunity(ctx); }

  @Query() @Allow(Permission.Public)
  ahPublicTeaser(@Ctx() ctx: RequestContext) { return this.membership.teaser(ctx); }

  @Query() @Allow(Permission.Public)
  ahInvitation(@Ctx() ctx: RequestContext, @Args('token') token: string) { return this.membership.invitation(ctx, token); }

  @Mutation() @Transaction() @Allow(Permission.Public)
  ahUpdateProfile(@Ctx() ctx: RequestContext, @Args('input') input: { displayName?: string | null; side?: string | null; city?: string | null; bio?: string | null; notifyReplies?: boolean | null }) {
    return this.membership.updateProfile(ctx, input);
  }

  @Mutation() @Transaction() @Allow(Permission.Public)
  ahAcceptConduct(@Ctx() ctx: RequestContext) { return this.membership.acceptConduct(ctx); }

  // ---------------------------------------------------------------- polls

  @Query() @Allow(Permission.Public)
  ahPolls(@Ctx() ctx: RequestContext) { return this.guarded(ctx, { polls: [] }, undefined, gate => this.polls.list(ctx, gate.member)); }

  @Query() @Allow(Permission.Public)
  ahPoll(@Ctx() ctx: RequestContext, @Args('slug') slug: string) { return this.guarded(ctx, { poll: null }, undefined, gate => this.polls.get(ctx, gate.member, slug)); }

  @Mutation() @Transaction() @Allow(Permission.Public)
  ahCastVote(@Ctx() ctx: RequestContext, @Args('pollId') pollId: string, @Args('optionIds') optionIds: string[]) {
    return this.guarded(ctx, { poll: null }, 'VOTE', gate => this.polls.vote(ctx, gate.member, pollId, optionIds));
  }

  // ---------------------------------------------------------------- ideas

  @Query() @Allow(Permission.Public)
  ahMyIdeas(@Ctx() ctx: RequestContext) { return this.guarded(ctx, { ideas: [] }, undefined, gate => this.ideas.mine(ctx, gate.member)); }

  @Mutation() @Transaction() @Allow(Permission.Public)
  ahSubmitIdea(@Ctx() ctx: RequestContext, @Args('input') input: { kind: string; title: string; body: string; mediaId?: string | null }) {
    return this.guarded(ctx, { idea: null }, 'SUBMIT_IDEA', gate => this.ideas.submit(ctx, gate.member, input));
  }

  @Mutation() @Transaction() @Allow(Permission.Public)
  ahWithdrawIdea(@Ctx() ctx: RequestContext, @Args('id') id: string) { return this.guarded(ctx, { idea: null }, undefined, gate => this.ideas.withdraw(ctx, gate.member, id)); }

  // ---------------------------------------------------------------- events

  @Query() @Allow(Permission.Public)
  ahEvents(@Ctx() ctx: RequestContext, @Args('scope') scope?: string) { return this.guarded(ctx, { events: [] }, undefined, gate => this.events.list(ctx, gate.member, scope)); }

  @Query() @Allow(Permission.Public)
  ahEvent(@Ctx() ctx: RequestContext, @Args('slug') slug: string) { return this.guarded(ctx, { event: null }, undefined, gate => this.events.get(ctx, gate.member, slug)); }

  @Mutation() @Transaction() @Allow(Permission.Public)
  ahRsvp(@Ctx() ctx: RequestContext, @Args('eventId') eventId: string, @Args('status') status: string, @Args('side') side?: string, @Args('guests') guests?: number) {
    return this.guarded(ctx, { rsvp: null, event: null }, 'RSVP', gate => this.events.rsvp(ctx, gate.member, eventId, status, side, guests));
  }

  @Query() @Allow(Permission.Public)
  ahLeaderboard(@Ctx() ctx: RequestContext, @Args('eventId') eventId: string) { return this.guarded(ctx, { leaderboard: null }, undefined, () => this.events.leaderboard(ctx, eventId)); }

  // ---------------------------------------------------------------- fits

  @Query() @Allow(Permission.Public)
  ahFits(@Ctx() ctx: RequestContext, @Args('side') side?: string, @Args('eventId') eventId?: string, @Args('take') take?: number, @Args('skip') skip?: number) {
    return this.guarded(ctx, { fits: [], total: 0 }, undefined, gate => this.fits.list(ctx, gate.member, { side, eventId, take, skip }));
  }

  @Query() @Allow(Permission.Public)
  ahMyFits(@Ctx() ctx: RequestContext) { return this.guarded(ctx, { fits: [], total: 0 }, undefined, gate => this.fits.mine(ctx, gate.member)); }

  @Mutation() @Transaction() @Allow(Permission.Public)
  ahSubmitFit(@Ctx() ctx: RequestContext, @Args('input') input: FitInput) {
    return this.guarded(ctx, { fit: null, votesRemaining: null }, 'SUBMIT_FIT', gate => this.fits.submit(ctx, gate.member, input));
  }

  @Mutation() @Transaction() @Allow(Permission.Public)
  ahWithdrawFit(@Ctx() ctx: RequestContext, @Args('id') id: string) { return this.guarded(ctx, { fit: null, votesRemaining: null }, undefined, gate => this.fits.withdraw(ctx, gate.member, id)); }

  @Mutation() @Transaction() @Allow(Permission.Public)
  ahReactToFit(@Ctx() ctx: RequestContext, @Args('fitId') fitId: string, @Args('on') on: boolean) {
    return this.guarded(ctx, { fit: null, votesRemaining: null }, 'REACT', gate => this.fits.react(ctx, gate.member, fitId, on));
  }

  // ---------------------------------------------------------------- discussions

  @Query() @Allow(Permission.Public)
  ahThreads(@Ctx() ctx: RequestContext, @Args('category') category?: string, @Args('city') city?: string, @Args('take') take?: number, @Args('skip') skip?: number) {
    return this.guarded(ctx, { threads: [], total: 0 }, undefined, gate => this.threads.list(ctx, gate.member, { category, city, take, skip }));
  }

  @Query() @Allow(Permission.Public)
  ahThread(@Ctx() ctx: RequestContext, @Args('id') id: string) { return this.guarded(ctx, { thread: null }, undefined, gate => this.threads.get(ctx, gate.member, id)); }

  @Query() @Allow(Permission.Public)
  ahComments(@Ctx() ctx: RequestContext, @Args('threadId') threadId: string, @Args('take') take?: number, @Args('skip') skip?: number) {
    return this.guarded(ctx, { comments: [], total: 0 }, undefined, gate => this.threads.comments(ctx, gate.member, threadId, take, skip));
  }

  @Mutation() @Transaction() @Allow(Permission.Public)
  ahCreateThread(@Ctx() ctx: RequestContext, @Args('input') input: { category: string; city?: string | null; title: string; body: string }) {
    return this.guarded(ctx, { thread: null }, 'CREATE_THREAD', gate => this.threads.createThread(ctx, gate.member, input));
  }

  @Mutation() @Transaction() @Allow(Permission.Public)
  ahPostComment(@Ctx() ctx: RequestContext, @Args('threadId') threadId: string, @Args('body') body: string, @Args('parentId') parentId?: string) {
    return this.guarded(ctx, { comment: null }, 'COMMENT', gate => this.threads.postComment(ctx, gate.member, threadId, parentId, body));
  }

  @Mutation() @Transaction() @Allow(Permission.Public)
  ahEditComment(@Ctx() ctx: RequestContext, @Args('id') id: string, @Args('body') body: string) {
    return this.guarded(ctx, { comment: null }, 'COMMENT', gate => this.threads.editComment(ctx, gate.member, id, body));
  }

  @Mutation() @Transaction() @Allow(Permission.Public)
  ahDeleteComment(@Ctx() ctx: RequestContext, @Args('id') id: string) { return this.guarded(ctx, { comment: null }, undefined, gate => this.threads.deleteComment(ctx, gate.member, id)); }

  @Mutation() @Transaction() @Allow(Permission.Public)
  ahReport(@Ctx() ctx: RequestContext, @Args('targetType') targetType: string, @Args('targetId') targetId: string, @Args('reason') reason: string, @Args('detail') detail?: string) {
    return this.guarded(ctx, {}, 'REPORT', gate => this.threads.report(ctx, gate.member, { targetType, targetId, reason, detail }));
  }
}
