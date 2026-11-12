import { Injectable } from '@nestjs/common';
import { RequestContext, TransactionalConnection } from '@vendure/core';
import { AuditService, staffActor, systemActor } from './audit.service';
import { AhMember, AhPoll, AhPollOption, AhPollVote } from './entities';
import { MembershipService } from './membership.service';
import { fail, Failure, invalid, notFound, rateLimited, success, toId } from './results';
import {
  canTransitionPoll, effectivePollStatus, isLevel, isSlug, LIMITS, Level, POLL_MAX_OPTIONS, POLL_MIN_OPTIONS, POLL_OPTION_REF_TYPES, POLL_STATUSES,
  PollStatus, pollLockedReason, pollOpenProblem, RESULTS_VISIBILITY, resultsVisible, sharePercent, slugify, voteProblem, voteWindow,
} from './rules';
import { cleanText, rejectionCode } from './text';

type Tally = { options: AhPollOption[]; votes: Map<number, number>; voters: Map<number, number>; mine: Map<number, number[]> };

export type PollOptionInput = { label: string; refType?: string | null; refSlug?: string | null };
export type PollInput = {
  id?: unknown; slug?: string | null; title: string; description?: string | null; opensAt: Date; closesAt: Date; minLevel?: string | null;
  maxChoices?: number | null; resultsVisibility?: string | null; options: PollOptionInput[];
};

@Injectable()
export class PollService {
  constructor(private readonly connection: TransactionalConnection, private readonly audit: AuditService, private readonly membership: MembershipService) {}

  // ---------------------------------------------------------------- tallies

  private async tally(ctx: RequestContext, polls: AhPoll[], memberId?: number | string): Promise<Tally> {
    const ids = polls.map(poll => Number(poll.id));
    const votes = new Map<number, number>();
    const voters = new Map<number, number>();
    const mine = new Map<number, number[]>();
    if (!ids.length) return { options: [], votes, voters, mine };
    const repository = this.connection.getRepository(ctx, AhPollVote);
    const options = await this.connection.getRepository(ctx, AhPollOption).createQueryBuilder('o').where('o.pollId IN (:...ids)', { ids }).orderBy('o.position', 'ASC').getMany();
    for (const row of await repository.query('SELECT "optionId", count(*)::int AS votes FROM "ah_poll_vote" WHERE "pollId" = ANY($1) GROUP BY "optionId"', [ids]) as Array<{ optionId: number; votes: number }>) votes.set(Number(row.optionId), row.votes);
    for (const row of await repository.query('SELECT "pollId", count(DISTINCT "memberId")::int AS voters FROM "ah_poll_vote" WHERE "pollId" = ANY($1) GROUP BY "pollId"', [ids]) as Array<{ pollId: number; voters: number }>) voters.set(Number(row.pollId), row.voters);
    if (memberId !== undefined) {
      for (const row of await repository.query('SELECT "pollId", "optionId" FROM "ah_poll_vote" WHERE "pollId" = ANY($1) AND "memberId" = $2', [ids, memberId]) as Array<{ pollId: number; optionId: number }>) {
        mine.set(Number(row.pollId), [...(mine.get(Number(row.pollId)) ?? []), Number(row.optionId)]);
      }
    }
    return { options, votes, voters, mine };
  }

  private shopView(poll: AhPoll, tally: Tally, level: Level, now: Date) {
    const myOptionIds = tally.mine.get(Number(poll.id)) ?? [];
    const visible = resultsVisible(poll, myOptionIds.length > 0, now);
    const voters = tally.voters.get(Number(poll.id)) ?? 0;
    const locked = pollLockedReason(poll, level, now);
    return {
      id: poll.id, slug: poll.slug, title: poll.title, description: poll.description, status: effectivePollStatus(poll, now), opensAt: poll.opensAt, closesAt: poll.closesAt,
      minLevel: poll.minLevel, maxChoices: poll.maxChoices, resultsVisibility: poll.resultsVisibility, resultsVisible: visible, totalVoters: visible ? voters : null,
      options: tally.options.filter(option => Number(option.pollId) === Number(poll.id)).map(option => {
        const count = tally.votes.get(Number(option.id)) ?? 0;
        return { id: option.id, position: option.position, label: option.label, refType: option.refType, refSlug: option.refSlug, votes: visible ? count : null, sharePercent: visible ? sharePercent(count, voters) : null };
      }),
      myOptionIds: myOptionIds.map(String), canVote: locked === null, lockedReason: locked,
    };
  }

  // ---------------------------------------------------------------- shop

  async list(ctx: RequestContext, member: AhMember) {
    const now = new Date();
    const polls = await this.connection.getRepository(ctx, AhPoll).createQueryBuilder('p')
      .where('p.status IN (:...statuses)', { statuses: ['OPEN', 'CLOSED', 'PUBLISHED'] }).orderBy('p.closesAt', 'DESC').limit(50).getMany();
    const tally = await this.tally(ctx, polls, member.id);
    const views = polls.map(poll => this.shopView(poll, tally, member.level, now));
    // Open polls first (soonest close first), then the rest newest first.
    const open = views.filter(view => view.status === 'OPEN').sort((a, b) => a.closesAt.getTime() - b.closesAt.getTime());
    return success({ polls: [...open, ...views.filter(view => view.status !== 'OPEN')] });
  }

  async get(ctx: RequestContext, member: AhMember, slug: string) {
    const poll = typeof slug === 'string' && isSlug(slug, 64)
      ? await this.connection.getRepository(ctx, AhPoll).findOne({ where: { slug } }) : null;
    if (!poll || !['OPEN', 'CLOSED', 'PUBLISHED'].includes(poll.status)) return { ...notFound('That poll'), poll: null };
    return success({ poll: this.shopView(poll, await this.tally(ctx, [poll], member.id), member.level, new Date()) });
  }

  async vote(ctx: RequestContext, member: AhMember, pollIdRaw: unknown, optionIdsRaw: unknown) {
    const none = (failure: Failure) => ({ ...failure, poll: null });
    const pollId = toId(pollIdRaw);
    if (!pollId) return none(notFound('That poll'));
    if (!Array.isArray(optionIdsRaw) || optionIdsRaw.length > 20) return none(invalid('Choose one or more options.'));
    if (!this.membership.take(member, 'vote')) return none(rateLimited());
    // Serialise this member's votes: parallel requests queue here, so the delete-and-insert below can never interleave.
    await this.connection.getRepository(ctx, AhMember).createQueryBuilder('m').where('m.id = :id', { id: member.id }).setLock('pessimistic_write').getOneOrFail();
    const polls = this.connection.getRepository(ctx, AhPoll);
    const poll = await polls.findOne({ where: { id: pollId } });
    if (!poll) return none(notFound('That poll'));
    const now = new Date();
    const window = voteWindow(poll, now);
    if (window === 'NOT_OPEN') return none(notFound('That poll'));
    if (window === 'NOT_YET_OPEN') return none(fail('POLL_NOT_YET_OPEN', 'This poll has not opened yet.'));
    if (window === 'CLOSED') return none(fail('POLL_CLOSED', 'This poll has closed.'));
    if (pollLockedReason(poll, member.level, now) === 'LEVEL_TOO_LOW') return none(fail('LEVEL_TOO_LOW', `This poll is for ${poll.minLevel} members and above.`));

    const options = await this.connection.getRepository(ctx, AhPollOption).find({ where: { pollId } });
    const chosen: string[] = [];
    for (const raw of optionIdsRaw) {
      const id = toId(raw);
      if (!id) return none(fail('INVALID_OPTION', 'One of the choices is not an option of this poll.'));
      chosen.push(String(id));
    }
    const problem = voteProblem({ optionIds: chosen, validOptionIds: new Set(options.map(option => String(option.id))), maxChoices: poll.maxChoices });
    if (problem === 'NO_CHOICE') return none(fail('NO_CHOICE', 'Choose at least one option.'));
    if (problem === 'DUPLICATE_OPTION') return none(fail('DUPLICATE_OPTION', 'Each option can be chosen once.'));
    if (problem === 'INVALID_OPTION') return none(fail('INVALID_OPTION', 'One of the choices is not an option of this poll.'));
    if (problem === 'TOO_MANY_CHOICES') return none(fail('TOO_MANY_CHOICES', `Choose at most ${poll.maxChoices} option${poll.maxChoices === 1 ? '' : 's'}.`));

    // A revote replaces the previous choice entirely.
    const votes = this.connection.getRepository(ctx, AhPollVote);
    await votes.createQueryBuilder().delete().where('"pollId" = :pollId AND "memberId" = :memberId', { pollId, memberId: member.id }).execute();
    const stamp = new Date();
    await votes.createQueryBuilder().insert().into(AhPollVote)
      .values(chosen.map(id => ({ pollId, memberId: Number(member.id), optionId: Number(id), createdAt: stamp, updatedAt: stamp }))).execute();
    return success({ poll: this.shopView(poll, await this.tally(ctx, [poll], member.id), member.level, now) }, 'OK', 'Your vote is in.');
  }

  // ---------------------------------------------------------------- admin

  private async adminViews(ctx: RequestContext, polls: AhPoll[]) {
    const tally = await this.tally(ctx, polls);
    return polls.map(poll => ({
      id: poll.id, slug: poll.slug, title: poll.title, description: poll.description, status: poll.status, opensAt: poll.opensAt, closesAt: poll.closesAt,
      minLevel: poll.minLevel, maxChoices: poll.maxChoices, resultsVisibility: poll.resultsVisibility, totalVoters: tally.voters.get(Number(poll.id)) ?? 0, createdAt: poll.createdAt,
      options: tally.options.filter(option => Number(option.pollId) === Number(poll.id)).map(option => ({
        id: option.id, position: option.position, label: option.label, refType: option.refType, refSlug: option.refSlug, votes: tally.votes.get(Number(option.id)) ?? 0,
      })),
    }));
  }

  async results(ctx: RequestContext, status: string | null | undefined, take: number | null | undefined) {
    const query = this.connection.getRepository(ctx, AhPoll).createQueryBuilder('p');
    if (status && (POLL_STATUSES as readonly string[]).includes(status)) query.where('p.status = :status', { status });
    const polls = await query.orderBy('p.createdAt', 'DESC').addOrderBy('p.id', 'DESC').limit(Math.min(Math.max(take ?? 50, 1), 200)).getMany();
    return this.adminViews(ctx, polls);
  }

  private async savedPoll(ctx: RequestContext, id: number) {
    const poll = await this.connection.getRepository(ctx, AhPoll).findOneOrFail({ where: { id } });
    return (await this.adminViews(ctx, [poll]))[0];
  }

  async save(ctx: RequestContext, input: PollInput) {
    const none = (failure: Failure) => ({ ...failure, poll: null });
    const title = cleanText(input.title, { label: 'The poll title', ...LIMITS.pollTitle });
    if (!title.ok) return none(fail(rejectionCode(title.reason), title.message));
    const description = cleanText(input.description ?? '', { label: 'The description', max: LIMITS.pollDescription.max, multiline: true, allowEmpty: true });
    if (!description.ok) return none(fail(rejectionCode(description.reason), description.message));
    const opensAt = input.opensAt instanceof Date ? input.opensAt : new Date(input.opensAt);
    const closesAt = input.closesAt instanceof Date ? input.closesAt : new Date(input.closesAt);
    if (Number.isNaN(opensAt.getTime()) || Number.isNaN(closesAt.getTime()) || closesAt.getTime() <= opensAt.getTime()) return none(invalid('The poll must close after it opens.'));
    const minLevel = input.minLevel ?? 'MEMBER';
    if (!isLevel(minLevel)) return none(invalid('Minimum level must be MEMBER, INSIDER, CREATOR or CITY_HOST.'));
    const visibility = input.resultsVisibility ?? 'AFTER_VOTE';
    if (!(RESULTS_VISIBILITY as readonly string[]).includes(visibility)) return none(invalid('Results visibility must be AFTER_VOTE or AFTER_CLOSE.'));
    const optionInputs = Array.isArray(input.options) ? input.options : [];
    if (optionInputs.length < 1 || optionInputs.length > POLL_MAX_OPTIONS) return none(invalid(`A poll needs between 1 and ${POLL_MAX_OPTIONS} options (${POLL_MIN_OPTIONS} to open it).`));
    const options: Array<{ label: string; refType: string; refSlug: string | null }> = [];
    for (const [index, option] of optionInputs.entries()) {
      const label = cleanText(option.label, { label: `Option ${index + 1}`, ...LIMITS.pollOption });
      if (!label.ok) return none(fail(rejectionCode(label.reason), label.message));
      const refType = option.refType ?? 'FREE';
      if (!(POLL_OPTION_REF_TYPES as readonly string[]).includes(refType)) return none(invalid(`Option ${index + 1}: reference type must be FREE, DROP or PAIR.`));
      const refSlug = option.refSlug?.trim() ? option.refSlug.trim() : null;
      if ((refType === 'FREE') !== (refSlug === null) || (refSlug !== null && !isSlug(refSlug, 64))) return none(invalid(`Option ${index + 1}: a DROP or PAIR option needs a slug, a FREE option must not have one.`));
      options.push({ label: label.value, refType, refSlug });
    }
    const maxChoices = input.maxChoices ?? 1;
    if (!Number.isInteger(maxChoices) || maxChoices < 1 || maxChoices > options.length) return none(invalid('Choices per member must be between 1 and the number of options.'));

    const polls = this.connection.getRepository(ctx, AhPoll);
    const actor = staffActor(ctx);
    const now = new Date();
    let pollId: number;
    if (input.id !== undefined && input.id !== null) {
      const id = toId(input.id);
      const existing = id ? await polls.findOne({ where: { id }, lock: { mode: 'pessimistic_write' } }) : null;
      if (!existing) return none(notFound('That poll'));
      if (existing.status !== 'DRAFT') return none(fail('INVALID_STATE', 'Only a draft poll can be edited.'));
      pollId = Number(existing.id);
      await polls.update({ id: pollId }, { title: title.value, description: description.value || null, opensAt, closesAt, minLevel, maxChoices, resultsVisibility: visibility as never, updatedAt: now });
      await this.connection.getRepository(ctx, AhPollOption).delete({ pollId });
      await this.audit.record(ctx, actor, 'POLL_SAVED', { type: 'POLL', id: pollId }, { edited: true });
    } else {
      let slug = input.slug?.trim() ? input.slug.trim() : slugify(title.value);
      if (!isSlug(slug, 64)) return none(invalid('The poll slug must be lowercase words joined by hyphens.'));
      if (await polls.count({ where: { slug } }) > 0) {
        if (input.slug?.trim()) return none(fail('SLUG_TAKEN', 'A poll with this slug already exists.'));
        slug = `${slug.slice(0, 55)}-${Math.random().toString(36).slice(2, 8)}`;
      }
      const inserted = await polls.createQueryBuilder().insert().into(AhPoll)
        .values({ slug, title: title.value, description: description.value || null, status: 'DRAFT', opensAt, closesAt, minLevel, maxChoices, resultsVisibility: visibility as never, createdByUserId: actor.userId ?? null, createdAt: now, updatedAt: now })
        .returning('id').execute();
      pollId = Number((inserted.raw as Array<{ id: number }>)[0].id);
      await this.audit.record(ctx, actor, 'POLL_SAVED', { type: 'POLL', id: pollId }, { created: true, slug });
    }
    await this.connection.getRepository(ctx, AhPollOption).createQueryBuilder().insert().into(AhPollOption)
      .values(options.map((option, index) => ({ pollId, position: index + 1, label: option.label, refType: option.refType as never, refSlug: option.refSlug, createdAt: now, updatedAt: now }))).execute();
    return success({ poll: await this.savedPoll(ctx, pollId) }, 'OK', 'Poll saved.');
  }

  async setStatus(ctx: RequestContext, idRaw: unknown, status: string) {
    const none = (failure: Failure) => ({ ...failure, poll: null });
    const id = toId(idRaw);
    if (!id) return none(notFound('That poll'));
    if (!(POLL_STATUSES as readonly string[]).includes(status)) return none(invalid('Status must be DRAFT, OPEN, CLOSED, PUBLISHED or ARCHIVED.'));
    const polls = this.connection.getRepository(ctx, AhPoll);
    const poll = await polls.findOne({ where: { id }, lock: { mode: 'pessimistic_write' } });
    if (!poll) return none(notFound('That poll'));
    const to = status as PollStatus;
    if (!canTransitionPoll(poll.status, to)) return none(fail('INVALID_STATE', `A ${poll.status.toLowerCase()} poll cannot become ${to.toLowerCase()}. Polls only move forward: draft, open, closed, published, archived.`));
    if (to === 'OPEN') {
      const optionCount = await this.connection.getRepository(ctx, AhPollOption).count({ where: { pollId: id } });
      const problem = pollOpenProblem({ optionCount, closesAt: poll.closesAt, now: new Date() });
      if (problem === 'TOO_FEW_OPTIONS') return none(fail('TOO_FEW_OPTIONS', `A poll needs at least ${POLL_MIN_OPTIONS} options before it can open.`));
      if (problem === 'CLOSE_NOT_IN_FUTURE') return none(fail('CLOSE_NOT_IN_FUTURE', 'The close time must be in the future before the poll can open.'));
    }
    await polls.update({ id }, { status: to, updatedAt: new Date() });
    await this.audit.record(ctx, staffActor(ctx), 'POLL_STATUS', { type: 'POLL', id }, { from: poll.status, to });
    return success({ poll: await this.savedPoll(ctx, id) }, 'OK', `Poll is now ${to.toLowerCase()}.`);
  }

  /** Worker sweep: an OPEN poll past its close time is recorded as CLOSED. */
  async closeExpired(ctx: RequestContext): Promise<number> {
    const polls = this.connection.getRepository(ctx, AhPoll);
    const expired = await polls.createQueryBuilder('p').where('p.status = :open AND p.closesAt <= :now', { open: 'OPEN', now: new Date() }).getMany();
    for (const poll of expired) {
      await polls.update({ id: poll.id, status: 'OPEN' }, { status: 'CLOSED', updatedAt: new Date() });
      await this.audit.record(ctx, systemActor, 'POLL_STATUS', { type: 'POLL', id: Number(poll.id) }, { from: 'OPEN', to: 'CLOSED', reason: 'close time passed' });
    }
    return expired.length;
  }
}
