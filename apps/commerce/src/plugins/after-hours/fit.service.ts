import { Injectable } from '@nestjs/common';
import { ProductService, RequestContext, TransactionalConnection } from '@vendure/core';
import { AhEvent, AhEventRsvp, AhFitPost, AhFitReaction, AhMember } from './entities';
import { mediaUrl } from './idea.service';
import { MediaService } from './media.service';
import { MembershipService } from './membership.service';
import { fail, Failure, invalid, notFound, pageSize, pageSkip, rateLimited, success, toId } from './results';
import { CHALLENGE_ENTRIES_PER_MEMBER, CHALLENGE_VOTES_PER_MEMBER, canWithdrawFit, isSlug, LIMITS, normalizeSide, Side, votesRemaining } from './rules';
import { cleanText, rejectionCode } from './text';

export type FitInput = { mediaId: string; caption?: string | null; productSlug?: string | null; pairSlug?: string | null; side?: string | null; eventId?: unknown; consentToFeature: boolean };

@Injectable()
export class FitService {
  constructor(
    private readonly connection: TransactionalConnection, private readonly membership: MembershipService,
    private readonly media: MediaService, private readonly products: ProductService,
  ) {}

  private async views(ctx: RequestContext, fits: AhFitPost[], member: AhMember) {
    const ids = fits.map(fit => Number(fit.id));
    const counts = new Map<number, number>();
    const mine = new Set<number>();
    if (ids.length) {
      const repository = this.connection.getRepository(ctx, AhFitReaction);
      for (const row of await repository.query('SELECT "fitId", count(*)::int AS count FROM "ah_fit_reaction" WHERE "fitId" = ANY($1) GROUP BY "fitId"', [ids]) as Array<{ fitId: number; count: number }>) counts.set(Number(row.fitId), row.count);
      for (const row of await repository.query('SELECT "fitId" FROM "ah_fit_reaction" WHERE "fitId" = ANY($1) AND "memberId" = $2', [ids, member.id]) as Array<{ fitId: number }>) mine.add(Number(row.fitId));
    }
    return fits.map(fit => ({
      id: fit.id, caption: fit.caption, productSlug: fit.productSlug, pairSlug: fit.pairSlug, side: fit.side, eventId: fit.eventId, status: fit.status,
      consentToFeature: fit.consentToFeature, imageUrl: mediaUrl(fit.media.storageKey), thumbUrl: mediaUrl(fit.media.storageKey, true),
      memberName: fit.member.displayName, reactionCount: counts.get(Number(fit.id)) ?? 0, reactedByMe: mine.has(Number(fit.id)),
      mine: Number(fit.memberId) === Number(member.id), moderationNote: Number(fit.memberId) === Number(member.id) && fit.status === 'REJECTED' ? fit.moderationNote : null, createdAt: fit.createdAt,
    }));
  }

  private baseQuery(ctx: RequestContext) {
    return this.connection.getRepository(ctx, AhFitPost).createQueryBuilder('f').innerJoinAndSelect('f.media', 'media').innerJoinAndSelect('f.member', 'member');
  }

  async list(ctx: RequestContext, member: AhMember, input: { side?: string | null; eventId?: unknown; take?: number | null; skip?: number | null }) {
    const query = this.baseQuery(ctx).where('f.status = :approved', { approved: 'APPROVED' });
    if (input.side !== undefined && input.side !== null && input.side !== '') {
      const side = normalizeSide(input.side);
      if (!side) return { ...invalid('Side must be angels or demons.'), fits: [], total: 0 };
      query.andWhere('f.side = :side', { side });
    }
    if (input.eventId !== undefined && input.eventId !== null && input.eventId !== '') {
      const eventId = toId(input.eventId);
      if (!eventId) return { ...success({}), fits: [], total: 0 };
      query.andWhere('f.eventId = :eventId', { eventId });
    }
    const [fits, total] = await query.orderBy('f.createdAt', 'DESC').addOrderBy('f.id', 'DESC').take(pageSize(input.take, 24, 60)).skip(pageSkip(input.skip)).getManyAndCount();
    return success({ fits: await this.views(ctx, fits, member), total });
  }

  async mine(ctx: RequestContext, member: AhMember) {
    const [fits, total] = await this.baseQuery(ctx).where('f.memberId = :id', { id: member.id }).orderBy('f.createdAt', 'DESC').addOrderBy('f.id', 'DESC').take(100).getManyAndCount();
    return success({ fits: await this.views(ctx, fits, member), total });
  }

  async submit(ctx: RequestContext, member: AhMember, input: FitInput) {
    const none = (failure: Failure) => ({ ...failure, fit: null, votesRemaining: null });
    const caption = cleanText(input.caption ?? '', { label: 'The caption', max: LIMITS.caption.max, allowEmpty: true });
    if (!caption.ok) return none(fail(rejectionCode(caption.reason), caption.message));
    const productSlug = input.productSlug?.trim() ? input.productSlug.trim() : null;
    if (productSlug !== null) {
      if (!isSlug(productSlug, LIMITS.productSlug.max)) return none(invalid('That product reference is not valid.'));
      if (!(await this.products.findOneBySlug(ctx, productSlug))) return none(fail('UNKNOWN_PRODUCT', 'That product could not be found.'));
    }
    const pairSlug = input.pairSlug?.trim() ? input.pairSlug.trim() : null;
    if (pairSlug !== null && !isSlug(pairSlug, LIMITS.pairSlug.max)) return none(invalid('That pair reference is not valid.'));
    let side: Side | null = null;
    if (input.side !== undefined && input.side !== null && input.side !== '') {
      side = normalizeSide(input.side);
      if (!side) return none(invalid('Side must be angels or demons.'));
    }
    if (typeof input.consentToFeature !== 'boolean') return none(invalid('Say whether we may feature this photo.'));

    let eventId: number | null = null;
    if (input.eventId !== undefined && input.eventId !== null && input.eventId !== '') {
      const id = toId(input.eventId);
      const event = id ? await this.connection.getRepository(ctx, AhEvent).findOne({ where: { id } }) : null;
      if (!event || !event.isChallenge || event.status !== 'PUBLISHED' || event.challengeResult !== null) return none(fail('EVENT_NOT_OPEN', 'That challenge is not open for entries.'));
      const rsvp = await this.connection.getRepository(ctx, AhEventRsvp).findOne({ where: { eventId: Number(event.id), memberId: Number(member.id) } });
      if (!rsvp || (rsvp.status !== 'GOING' && rsvp.status !== 'ATTENDED') || !rsvp.side) return none(fail('NOT_ENTRANT', 'Join the challenge (RSVP going) before entering a photo.'));
      const entries = await this.connection.getRepository(ctx, AhFitPost).createQueryBuilder('f')
        .where('f.eventId = :eventId AND f.memberId = :memberId AND f.status IN (:...live)', { eventId: event.id, memberId: member.id, live: ['PENDING_REVIEW', 'APPROVED'] }).getCount();
      if (entries >= CHALLENGE_ENTRIES_PER_MEMBER) return none(fail('TOO_MANY_ENTRIES', `You can enter at most ${CHALLENGE_ENTRIES_PER_MEMBER} photos in a challenge.`));
      eventId = Number(event.id);
      // The entry competes for the side the member joined with.
      side = rsvp.side;
    }
    if (!(await this.media.usable(ctx, member, input.mediaId, 'FIT'))) return none(fail('MEDIA_NOT_FOUND', 'That image could not be found. Upload it again.'));
    if (!this.membership.take(member, 'fit')) return none(rateLimited());

    const media = await this.media.claim(ctx, member, input.mediaId, 'FIT');
    if (!media) return none(fail('MEDIA_NOT_FOUND', 'That image could not be found. Upload it again.'));
    const now = new Date();
    const inserted = await this.connection.getRepository(ctx, AhFitPost).createQueryBuilder().insert().into(AhFitPost)
      .values({ memberId: Number(member.id), mediaId: Number(media.id), caption: caption.value || null, productSlug, pairSlug, side, eventId, consentToFeature: input.consentToFeature, status: 'PENDING_REVIEW', createdAt: now, updatedAt: now })
      .returning('id').execute();
    const fit = await this.baseQuery(ctx).where('f.id = :id', { id: (inserted.raw as Array<{ id: number }>)[0].id }).getOneOrFail();
    return success({ fit: (await this.views(ctx, [fit], member))[0], votesRemaining: null }, 'OK', 'Thanks. Your photo is waiting for review and is visible only to you until it is approved.');
  }

  async withdraw(ctx: RequestContext, member: AhMember, idRaw: unknown) {
    const none = (failure: Failure) => ({ ...failure, fit: null, votesRemaining: null });
    const id = toId(idRaw);
    if (!id) return none(notFound('That photo'));
    const repository = this.connection.getRepository(ctx, AhFitPost);
    const fit = await repository.findOne({ where: { id, memberId: Number(member.id) }, lock: { mode: 'pessimistic_write' } });
    if (!fit) return none(notFound('That photo'));
    if (!canWithdrawFit(fit.status)) return none(fail('INVALID_STATE', 'This photo can no longer be withdrawn.'));
    await repository.update({ id }, { status: 'WITHDRAWN', updatedAt: new Date() });
    await this.media.setStatus(ctx, fit.mediaId, 'REMOVED');
    const fresh = await this.baseQuery(ctx).where('f.id = :id', { id }).getOneOrFail();
    return success({ fit: (await this.views(ctx, [fresh], member))[0], votesRemaining: null }, 'OK', 'Photo withdrawn.');
  }

  async react(ctx: RequestContext, member: AhMember, fitIdRaw: unknown, on: unknown) {
    const none = (failure: Failure) => ({ ...failure, fit: null, votesRemaining: null });
    const fitId = toId(fitIdRaw);
    if (!fitId) return none(notFound('That photo'));
    if (typeof on !== 'boolean') return none(invalid('Say whether to react or remove your reaction.'));
    if (!this.membership.take(member, 'vote')) return none(rateLimited());
    // One member's reactions are serialised, so the "at most 3 votes" count cannot be raced past.
    await this.connection.getRepository(ctx, AhMember).createQueryBuilder('m').where('m.id = :id', { id: member.id }).setLock('pessimistic_write').getOneOrFail();
    const fit = await this.baseQuery(ctx).where('f.id = :id AND f.status = :approved', { id: fitId, approved: 'APPROVED' }).getOne();
    if (!fit) return none(notFound('That photo'));
    const event = fit.eventId ? await this.connection.getRepository(ctx, AhEvent).findOne({ where: { id: fit.eventId } }) : null;
    const challenge = event?.isChallenge === true;
    if (challenge) {
      if (event!.challengeResult) return none(fail('CHALLENGE_CLOSED', 'This challenge has closed.'));
      if (Number(fit.memberId) === Number(member.id)) return none(fail('OWN_ENTRY', 'You cannot vote for your own entry.'));
    }
    const reactions = this.connection.getRepository(ctx, AhFitReaction);
    const existing = await reactions.findOne({ where: { fitId, memberId: Number(member.id) } });
    const used = async () => challenge
      ? reactions.createQueryBuilder('r').innerJoin(AhFitPost, 'f', 'f.id = r.fitId').where('r.memberId = :memberId AND f.eventId = :eventId', { memberId: member.id, eventId: fit.eventId }).getCount()
      : 0;
    if (on && !existing) {
      if (challenge && await used() >= CHALLENGE_VOTES_PER_MEMBER) return none(fail('NO_VOTES_LEFT', `You have used all ${CHALLENGE_VOTES_PER_MEMBER} of your votes in this challenge. Remove one to vote again.`));
      const now = new Date();
      await reactions.insert({ fitId, memberId: Number(member.id), createdAt: now, updatedAt: now });
    } else if (!on && existing) {
      await reactions.delete({ id: existing.id });
    }
    return success({ fit: (await this.views(ctx, [fit], member))[0], votesRemaining: challenge ? votesRemaining(await used()) : null });
  }
}
