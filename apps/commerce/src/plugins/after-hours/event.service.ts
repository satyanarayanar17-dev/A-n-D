import { Injectable } from '@nestjs/common';
import { RequestContext, TransactionalConnection } from '@vendure/core';
import { AuditService, staffActor } from './audit.service';
import { AhEvent, AhEventRsvp, AhMember } from './entities';
import { MembershipService } from './membership.service';
import { fail, Failure, invalid, notFound, rateLimited, success, toId } from './results';
import {
  can, canMarkAttendance, canTransitionEvent, challengeWinner, EVENT_KINDS, EVENT_STATUSES, EventKind, EventStatus, isLevel, isSlug, LIMITS, Level,
  meetsLevel, normalizeSide, promotableWaitlist, rsvpRequestProblem, seatsFor, Side, slugify, waitlistPosition,
} from './rules';
import { cleanText, rejectionCode } from './text';

type Counts = Map<number, { seats: number; going: number; waitlist: number }>;
type SideTotals = { entries: number; votes: number; rsvps: number; attendees: number };

export type EventInput = {
  id?: unknown; slug?: string | null; title: string; description?: string | null; kind: string; startsAt: Date; endsAt: Date; city?: string | null;
  venueDetails?: string | null; capacity?: number | null; minLevel?: string | null; hostMemberId?: unknown; isChallenge?: boolean | null;
};

@Injectable()
export class EventService {
  constructor(private readonly connection: TransactionalConnection, private readonly audit: AuditService, private readonly membership: MembershipService) {}

  // ---------------------------------------------------------------- counts and views

  private async counts(ctx: RequestContext, ids: number[]): Promise<Counts> {
    const counts: Counts = new Map();
    if (!ids.length) return counts;
    const rows = await this.connection.getRepository(ctx, AhEventRsvp).query(
      `SELECT "eventId",
         COALESCE(SUM(CASE WHEN "status" IN ('GOING', 'ATTENDED') THEN 1 + "guests" ELSE 0 END), 0)::int AS seats,
         COUNT(*) FILTER (WHERE "status" IN ('GOING', 'ATTENDED'))::int AS going,
         COUNT(*) FILTER (WHERE "status" = 'WAITLIST')::int AS waitlist
       FROM "ah_event_rsvp" WHERE "eventId" = ANY($1) GROUP BY "eventId"`, [ids]) as Array<{ eventId: number; seats: number; going: number; waitlist: number }>;
    for (const row of rows) counts.set(Number(row.eventId), { seats: row.seats, going: row.going, waitlist: row.waitlist });
    return counts;
  }

  private async shopViews(ctx: RequestContext, events: AhEvent[], member: AhMember) {
    const ids = events.map(event => Number(event.id));
    const counts = await this.counts(ctx, ids);
    const mine = ids.length ? await this.connection.getRepository(ctx, AhEventRsvp).createQueryBuilder('r').where('r.eventId IN (:...ids) AND r.memberId = :member', { ids, member: member.id }).getMany() : [];
    const waiting = new Map<number, Array<{ id: number; queuedAt: Date }>>();
    for (const rsvp of mine.filter(rsvp => rsvp.status === 'WAITLIST')) {
      waiting.set(Number(rsvp.eventId), (await this.connection.getRepository(ctx, AhEventRsvp).find({ where: { eventId: rsvp.eventId, status: 'WAITLIST' } })).map(row => ({ id: Number(row.id), queuedAt: row.queuedAt })));
    }
    const now = new Date();
    return events.map(event => {
      const count = counts.get(Number(event.id)) ?? { seats: 0, going: 0, waitlist: 0 };
      const rsvp = mine.find(row => Number(row.eventId) === Number(event.id)) ?? null;
      const attending = rsvp !== null && (rsvp.status === 'GOING' || rsvp.status === 'ATTENDED');
      const lockedReason = event.status === 'COMPLETED' ? 'COMPLETED' : event.status !== 'PUBLISHED' ? 'CANCELLED'
        : now.getTime() >= event.startsAt.getTime() ? 'STARTED' : !meetsLevel(member.level, event.minLevel) ? 'LEVEL_TOO_LOW' : null;
      return {
        id: event.id, slug: event.slug, title: event.title, description: event.description, kind: event.kind, status: event.status, startsAt: event.startsAt, endsAt: event.endsAt,
        city: event.city, capacity: event.capacity, minLevel: event.minLevel, isChallenge: event.isChallenge,
        host: event.host ? { memberId: event.host.id, displayName: event.host.displayName } : null,
        seatsTaken: count.seats, seatsLeft: event.capacity === null ? null : Math.max(0, event.capacity - count.seats), waitlistCount: count.waitlist,
        myRsvp: rsvp ? { id: rsvp.id, status: rsvp.status, side: rsvp.side, guests: rsvp.guests, queuedAt: rsvp.queuedAt, waitlistPosition: rsvp.status === 'WAITLIST' ? waitlistPosition(waiting.get(Number(event.id)) ?? [], rsvp.id) : null } : null,
        canRsvp: lockedReason === null, lockedReason,
        venueDetails: attending ? event.venueDetails : null,
        challengeClosed: event.challengeResult !== null, challengeResult: event.challengeResult,
      };
    });
  }

  // ---------------------------------------------------------------- shop

  async list(ctx: RequestContext, member: AhMember, scopeRaw: string | null | undefined) {
    const scope = (scopeRaw ?? 'UPCOMING').toUpperCase();
    if (!['UPCOMING', 'PAST', 'ALL'].includes(scope)) return { ...invalid('Scope must be UPCOMING, PAST or ALL.'), events: [] };
    const now = new Date();
    const query = this.connection.getRepository(ctx, AhEvent).createQueryBuilder('e').leftJoinAndSelect('e.host', 'host');
    if (scope === 'UPCOMING') query.where('e.status = :published AND e.endsAt > :now', { published: 'PUBLISHED', now }).orderBy('e.startsAt', 'ASC');
    else if (scope === 'PAST') query.where('(e.status = :completed OR (e.status = :published AND e.endsAt <= :now))', { completed: 'COMPLETED', published: 'PUBLISHED', now }).orderBy('e.startsAt', 'DESC');
    else query.where('e.status IN (:...statuses)', { statuses: ['PUBLISHED', 'COMPLETED'] }).orderBy('e.startsAt', 'DESC');
    const events = await query.addOrderBy('e.id', 'ASC').limit(100).getMany();
    return success({ events: await this.shopViews(ctx, events, member) });
  }

  async get(ctx: RequestContext, member: AhMember, slug: string) {
    const event = typeof slug === 'string' && isSlug(slug, 64)
      ? await this.connection.getRepository(ctx, AhEvent).findOne({ where: { slug }, relations: { host: true } }) : null;
    if (!event || (event.status !== 'PUBLISHED' && event.status !== 'COMPLETED')) return { ...notFound('That event'), event: null };
    return success({ event: (await this.shopViews(ctx, [event], member))[0] });
  }

  /** Seats taken by going parties, optionally ignoring one member (when that member changes their own party). */
  private async seatsTaken(ctx: RequestContext, eventId: number, exceptMember?: number | string): Promise<number> {
    const rows = await this.connection.getRepository(ctx, AhEventRsvp).find({ where: { eventId } });
    return rows.filter(row => exceptMember === undefined || Number(row.memberId) !== Number(exceptMember)).reduce((total, row) => total + seatsFor(row), 0);
  }

  /** Under the event row lock: promote waitlisted parties, in queue order, while they fit. */
  private async promoteWaitlist(ctx: RequestContext, event: AhEvent): Promise<number> {
    const repository = this.connection.getRepository(ctx, AhEventRsvp);
    const waitlist = await repository.find({ where: { eventId: Number(event.id), status: 'WAITLIST' } });
    if (!waitlist.length) return 0;
    const taken = await this.seatsTaken(ctx, Number(event.id));
    const promote = promotableWaitlist(event.capacity, taken, waitlist.map(row => ({ id: Number(row.id), seats: 1 + row.guests, queuedAt: row.queuedAt })));
    for (const party of promote) await repository.update({ id: party.id }, { status: 'GOING', updatedAt: new Date() });
    return promote.length;
  }

  async rsvp(ctx: RequestContext, member: AhMember, eventIdRaw: unknown, status: unknown, sideRaw: unknown, guestsRaw: unknown) {
    const none = (failure: Failure) => ({ ...failure, rsvp: null, event: null });
    const eventId = toId(eventIdRaw);
    if (!eventId) return none(notFound('That event'));
    if (rsvpRequestProblem({ status, guests: guestsRaw })) return none(invalid('Status must be GOING or CANCELLED and guests 0 or 1.'));
    if (!this.membership.take(member, 'rsvp')) return none(rateLimited());

    // The event row is the lock for everything below: capacity, the waitlist and its promotion.
    const event = await this.connection.getRepository(ctx, AhEvent).createQueryBuilder('e').where('e.id = :id', { id: eventId }).setLock('pessimistic_write').getOne();
    if (!event || event.status === 'DRAFT') return none(notFound('That event'));
    if (event.status !== 'PUBLISHED') return none(fail('EVENT_NOT_OPEN', 'This event is no longer taking RSVPs.'));
    if (Date.now() >= event.startsAt.getTime()) return none(fail('EVENT_STARTED', 'This event has already started.'));
    const repository = this.connection.getRepository(ctx, AhEventRsvp);
    const existing = await repository.findOne({ where: { eventId, memberId: Number(member.id) } });
    const reply = async (code: string, message: string) => {
      const row = await repository.findOne({ where: { eventId, memberId: Number(member.id) } });
      const fresh = await this.connection.getRepository(ctx, AhEvent).findOneOrFail({ where: { id: eventId }, relations: { host: true } });
      const [view] = await this.shopViews(ctx, [fresh], member);
      return success({ rsvp: row ? view.myRsvp : null, event: view }, code, message);
    };

    if (status === 'CANCELLED') {
      if (existing && (existing.status === 'GOING' || existing.status === 'WAITLIST')) {
        await repository.update({ id: existing.id }, { status: 'CANCELLED', updatedAt: new Date() });
        await this.promoteWaitlist(ctx, event);
      }
      return reply('OK', 'Your RSVP is cancelled.');
    }

    if (!meetsLevel(member.level, event.minLevel)) return none(fail('LEVEL_TOO_LOW', `This event is for ${event.minLevel} members and above.`));
    const side: Side | null = normalizeSide(sideRaw) ?? existing?.side ?? member.side;
    if (sideRaw !== undefined && sideRaw !== null && sideRaw !== '' && !normalizeSide(sideRaw)) return none(invalid('Side must be angels or demons.'));
    if (event.isChallenge && !side) return none(fail('SIDE_REQUIRED', 'Choose Angels or Demons to enter this challenge.'));
    const guests = typeof guestsRaw === 'number' ? guestsRaw : existing?.status === 'GOING' || existing?.status === 'WAITLIST' ? existing.guests : 0;

    if (existing && existing.status === 'GOING') {
      if (guests > existing.guests && !(event.capacity === null || await this.seatsTaken(ctx, eventId, member.id) + 1 + guests <= event.capacity)) {
        return none(fail('GUESTS_UNAVAILABLE', 'There is no room for an extra guest. Your RSVP stays as it was.'));
      }
      await repository.update({ id: existing.id }, { side, guests, updatedAt: new Date() });
      if (guests < existing.guests) await this.promoteWaitlist(ctx, event);
      return reply('OK', 'Your RSVP is updated.');
    }
    if (existing && existing.status === 'WAITLIST') {
      await repository.update({ id: existing.id }, { side, guests, updatedAt: new Date() });
    } else if (existing && existing.status === 'CANCELLED') {
      // Re-joining goes to the back of the queue.
      await repository.update({ id: existing.id }, { status: 'WAITLIST', side, guests, queuedAt: new Date(), updatedAt: new Date() });
    } else if (!existing) {
      const now = new Date();
      await repository.insert({ eventId, memberId: Number(member.id), status: 'WAITLIST', side, guests, queuedAt: now, createdAt: now, updatedAt: now });
    } else {
      return none(fail('EVENT_NOT_OPEN', 'This RSVP can no longer be changed.'));
    }
    // Everyone enters the queue and the queue is served in order: a new party can never jump ahead of an earlier one.
    await this.promoteWaitlist(ctx, event);
    const finalRow = await repository.findOneOrFail({ where: { eventId, memberId: Number(member.id) } });
    return finalRow.status === 'GOING' ? reply('OK', 'You are going.') : reply('WAITLISTED', 'The event is full. You are on the waitlist and will be moved up if a place opens.');
  }

  // ---------------------------------------------------------------- challenge totals

  private async totals(ctx: RequestContext, eventId: number) {
    const empty = (): SideTotals => ({ entries: 0, votes: 0, rsvps: 0, attendees: 0 });
    const result: Record<Side, SideTotals> = { angels: empty(), demons: empty() };
    const rsvpRows = await this.connection.getRepository(ctx, AhEventRsvp).query(
      `SELECT "side", COUNT(*) FILTER (WHERE "status" IN ('GOING', 'ATTENDED'))::int AS rsvps, COUNT(*) FILTER (WHERE "status" = 'ATTENDED')::int AS attendees
       FROM "ah_event_rsvp" WHERE "eventId" = $1 AND "side" IS NOT NULL GROUP BY "side"`, [eventId]) as Array<{ side: Side; rsvps: number; attendees: number }>;
    for (const row of rsvpRows) { result[row.side].rsvps = row.rsvps; result[row.side].attendees = row.attendees; }
    const fitRows = await this.connection.getRepository(ctx, AhEventRsvp).query(
      `SELECT f."side", COUNT(DISTINCT f."id")::int AS entries, COUNT(r."id")::int AS votes
       FROM "ah_fit_post" f LEFT JOIN "ah_fit_reaction" r ON r."fitId" = f."id"
       WHERE f."eventId" = $1 AND f."status" = 'APPROVED' AND f."side" IS NOT NULL GROUP BY f."side"`, [eventId]) as Array<{ side: Side; entries: number; votes: number }>;
    for (const row of fitRows) { result[row.side].entries = row.entries; result[row.side].votes = row.votes; }
    return result;
  }

  async leaderboard(ctx: RequestContext, eventIdRaw: unknown) {
    const none = (failure: Failure) => ({ ...failure, leaderboard: null });
    const eventId = toId(eventIdRaw);
    const event = eventId ? await this.connection.getRepository(ctx, AhEvent).findOne({ where: { id: eventId } }) : null;
    if (!event || !event.isChallenge || (event.status !== 'PUBLISHED' && event.status !== 'COMPLETED')) return none(notFound('That challenge'));
    const stored = event.challengeResult as { angels?: unknown; demons?: unknown; winner?: string; closedAt?: string } | null;
    const totals = stored ? { angels: stored.angels as SideTotals, demons: stored.demons as SideTotals } : await this.totals(ctx, Number(event.id));
    return success({
      leaderboard: {
        eventId: event.id, eventTitle: event.title, closed: stored !== null, winner: stored?.winner ?? null, closedAt: stored?.closedAt ? new Date(stored.closedAt) : null,
        angels: totals.angels, demons: totals.demons,
      },
    });
  }

  // ---------------------------------------------------------------- admin

  private async adminViews(ctx: RequestContext, events: AhEvent[]) {
    const counts = await this.counts(ctx, events.map(event => Number(event.id)));
    return events.map(event => {
      const count = counts.get(Number(event.id)) ?? { seats: 0, going: 0, waitlist: 0 };
      return {
        id: event.id, slug: event.slug, title: event.title, description: event.description, kind: event.kind, status: event.status, startsAt: event.startsAt, endsAt: event.endsAt,
        city: event.city, venueDetails: event.venueDetails, capacity: event.capacity, minLevel: event.minLevel, hostMemberId: event.hostMemberId, hostName: event.host?.displayName ?? null,
        isChallenge: event.isChallenge, challengeResult: event.challengeResult, seatsTaken: count.seats, going: count.going, waitlist: count.waitlist, createdAt: event.createdAt,
      };
    });
  }

  async adminList(ctx: RequestContext, status: string | null | undefined, take: number | null | undefined) {
    const query = this.connection.getRepository(ctx, AhEvent).createQueryBuilder('e').leftJoinAndSelect('e.host', 'host');
    if (status && (EVENT_STATUSES as readonly string[]).includes(status)) query.where('e.status = :status', { status });
    return this.adminViews(ctx, await query.orderBy('e.startsAt', 'DESC').addOrderBy('e.id', 'DESC').limit(Math.min(Math.max(take ?? 50, 1), 200)).getMany());
  }

  private async adminOne(ctx: RequestContext, id: number) {
    const event = await this.connection.getRepository(ctx, AhEvent).findOneOrFail({ where: { id }, relations: { host: true } });
    return (await this.adminViews(ctx, [event]))[0];
  }

  async save(ctx: RequestContext, input: EventInput) {
    const none = (failure: Failure) => ({ ...failure, event: null });
    const title = cleanText(input.title, { label: 'The event title', ...LIMITS.eventTitle });
    if (!title.ok) return none(fail(rejectionCode(title.reason), title.message));
    const description = cleanText(input.description ?? '', { label: 'The description', max: LIMITS.eventDescription.max, multiline: true, allowEmpty: true });
    if (!description.ok) return none(fail(rejectionCode(description.reason), description.message));
    const city = cleanText(input.city ?? '', { label: 'The city', max: LIMITS.city.max, allowEmpty: true });
    if (!city.ok) return none(fail(rejectionCode(city.reason), city.message));
    const venue = cleanText(input.venueDetails ?? '', { label: 'The venue details', max: LIMITS.venueDetails.max, multiline: true, allowEmpty: true });
    if (!venue.ok) return none(fail(rejectionCode(venue.reason), venue.message));
    if (!(EVENT_KINDS as readonly string[]).includes(input.kind)) return none(invalid('Unknown event kind.'));
    const startsAt = input.startsAt instanceof Date ? input.startsAt : new Date(input.startsAt);
    const endsAt = input.endsAt instanceof Date ? input.endsAt : new Date(input.endsAt);
    if (Number.isNaN(startsAt.getTime()) || Number.isNaN(endsAt.getTime()) || endsAt.getTime() <= startsAt.getTime()) return none(invalid('The event must end after it starts.'));
    const minLevel = input.minLevel ?? 'MEMBER';
    if (!isLevel(minLevel)) return none(invalid('Minimum level must be MEMBER, INSIDER, CREATOR or CITY_HOST.'));
    const capacity = input.capacity ?? null;
    if (capacity !== null && (!Number.isInteger(capacity) || capacity < 1 || capacity > 10_000)) return none(invalid('Capacity must be a whole number from 1 to 10,000, or empty for unlimited.'));

    let hostMemberId: number | null = null;
    if (input.hostMemberId !== undefined && input.hostMemberId !== null && input.hostMemberId !== '') {
      const id = toId(input.hostMemberId);
      const host = id ? await this.connection.getRepository(ctx, AhMember).findOne({ where: { id } }) : null;
      if (!host) return none(notFound('That host'));
      if (host.status !== 'ACTIVE' || !can(host.level as Level, 'HOST_EVENT')) return none(fail('HOST_NOT_ELIGIBLE', 'A host must be an active CITY_HOST member.'));
      hostMemberId = Number(host.id);
    }

    const events = this.connection.getRepository(ctx, AhEvent);
    const actor = staffActor(ctx);
    const now = new Date();
    const fields = { title: title.value, description: description.value || null, kind: input.kind as EventKind, startsAt, endsAt, city: city.value || null, venueDetails: venue.value || null, capacity, minLevel, hostMemberId };
    let eventId: number;
    if (input.id !== undefined && input.id !== null) {
      const id = toId(input.id);
      const existing = id ? await events.createQueryBuilder('e').where('e.id = :id', { id }).setLock('pessimistic_write').getOne() : null;
      if (!existing) return none(notFound('That event'));
      if (existing.status !== 'DRAFT' && existing.status !== 'PUBLISHED') return none(fail('INVALID_STATE', 'A cancelled or completed event cannot be edited.'));
      const isChallenge = input.isChallenge ?? existing.isChallenge;
      if (existing.status === 'PUBLISHED' && isChallenge !== existing.isChallenge) return none(fail('INVALID_STATE', 'A published event cannot become (or stop being) a challenge.'));
      eventId = Number(existing.id);
      await events.update({ id: eventId }, { ...fields, isChallenge, updatedAt: now });
      await this.audit.record(ctx, actor, 'EVENT_SAVED', { type: 'EVENT', id: eventId }, { edited: true });
      // A larger capacity (or none) opens places for the waitlist.
      await this.promoteWaitlist(ctx, await events.findOneOrFail({ where: { id: eventId } }));
    } else {
      let slug = input.slug?.trim() ? input.slug.trim() : slugify(title.value);
      if (!isSlug(slug, 64)) return none(invalid('The event slug must be lowercase words joined by hyphens.'));
      if (await events.count({ where: { slug } }) > 0) {
        if (input.slug?.trim()) return none(fail('SLUG_TAKEN', 'An event with this slug already exists.'));
        slug = `${slug.slice(0, 55)}-${Math.random().toString(36).slice(2, 8)}`;
      }
      const inserted = await events.createQueryBuilder().insert().into(AhEvent)
        .values({ slug, ...fields, status: 'DRAFT', isChallenge: input.isChallenge === true, challengeResult: null, createdByUserId: actor.userId ?? null, createdAt: now, updatedAt: now })
        .returning('id').execute();
      eventId = Number((inserted.raw as Array<{ id: number }>)[0].id);
      await this.audit.record(ctx, actor, 'EVENT_SAVED', { type: 'EVENT', id: eventId }, { created: true, slug });
    }
    return success({ event: await this.adminOne(ctx, eventId) }, 'OK', 'Event saved.');
  }

  async setStatus(ctx: RequestContext, idRaw: unknown, status: string) {
    const none = (failure: Failure) => ({ ...failure, event: null });
    const id = toId(idRaw);
    if (!id) return none(notFound('That event'));
    if (!(EVENT_STATUSES as readonly string[]).includes(status)) return none(invalid('Unknown status.'));
    const events = this.connection.getRepository(ctx, AhEvent);
    const event = await events.createQueryBuilder('e').where('e.id = :id', { id }).setLock('pessimistic_write').getOne();
    if (!event) return none(notFound('That event'));
    const to = status as EventStatus;
    if (!canTransitionEvent(event.status, to)) return none(fail('INVALID_STATE', `A ${event.status.toLowerCase()} event cannot become ${to.toLowerCase()}.`));
    if (to === 'PUBLISHED' && event.endsAt.getTime() <= Date.now()) return none(fail('INVALID_STATE', 'An event that has already ended cannot be published.'));
    await events.update({ id }, { status: to, updatedAt: new Date() });
    await this.audit.record(ctx, staffActor(ctx), 'EVENT_STATUS', { type: 'EVENT', id }, { from: event.status, to });
    return success({ event: await this.adminOne(ctx, id) }, 'OK', `Event is now ${to.toLowerCase()}.`);
  }

  async rsvps(ctx: RequestContext, eventIdRaw: unknown) {
    const eventId = toId(eventIdRaw);
    if (!eventId) return [];
    const rows = await this.connection.getRepository(ctx, AhEventRsvp).createQueryBuilder('r').innerJoinAndSelect('r.member', 'm').innerJoinAndSelect('m.customer', 'c')
      .where('r.eventId = :eventId', { eventId }).orderBy('r.status', 'ASC').addOrderBy('r.queuedAt', 'ASC').addOrderBy('r.id', 'ASC').limit(1000).getMany();
    return rows.map(row => ({
      id: row.id, eventId: row.eventId, memberId: row.memberId, memberName: row.member.displayName, email: row.member.customer.emailAddress,
      status: row.status, side: row.side, guests: row.guests, queuedAt: row.queuedAt, createdAt: row.createdAt,
    }));
  }

  async markAttendance(ctx: RequestContext, rsvpIdRaw: unknown, status: string) {
    const id = toId(rsvpIdRaw);
    if (!id) return notFound('That RSVP');
    if (status !== 'ATTENDED' && status !== 'NO_SHOW') return invalid('Status must be ATTENDED or NO_SHOW.');
    const repository = this.connection.getRepository(ctx, AhEventRsvp);
    const rsvp = await repository.createQueryBuilder('r').where('r.id = :id', { id }).setLock('pessimistic_write').getOne();
    if (!rsvp) return notFound('That RSVP');
    const event = await this.connection.getRepository(ctx, AhEvent).findOneOrFail({ where: { id: rsvp.eventId } });
    if (event.status !== 'PUBLISHED' && event.status !== 'COMPLETED') return fail('INVALID_STATE', 'Attendance can only be recorded for a published or completed event.');
    if (event.startsAt.getTime() > Date.now()) return fail('EVENT_NOT_STARTED', 'Attendance can be recorded once the event has started.');
    if (!canMarkAttendance(rsvp.status)) return fail('INVALID_STATE', 'Only a party that was going can be marked as attended or a no-show.');
    await repository.update({ id }, { status, updatedAt: new Date() });
    await this.audit.record(ctx, staffActor(ctx), 'RSVP_ATTENDANCE', { type: 'RSVP', id }, { eventId: Number(event.id), status });
    return success({}, 'OK', 'Attendance recorded.');
  }

  async closeChallenge(ctx: RequestContext, eventIdRaw: unknown) {
    const id = toId(eventIdRaw);
    if (!id) return notFound('That event');
    const events = this.connection.getRepository(ctx, AhEvent);
    const event = await events.createQueryBuilder('e').where('e.id = :id', { id }).setLock('pessimistic_write').getOne();
    if (!event) return notFound('That event');
    if (!event.isChallenge) return fail('INVALID_STATE', 'This event is not a challenge.');
    if (event.challengeResult) return fail('ALREADY_CLOSED', 'This challenge is already closed.');
    if (event.status !== 'PUBLISHED' && event.status !== 'COMPLETED') return fail('INVALID_STATE', 'Only a published event can be closed.');
    const totals = await this.totals(ctx, id);
    const winner = challengeWinner({ angels: totals.angels.votes, demons: totals.demons.votes });
    await events.update({ id }, { challengeResult: { closedAt: new Date().toISOString(), winner, angels: totals.angels, demons: totals.demons }, status: 'COMPLETED', updatedAt: new Date() });
    await this.audit.record(ctx, staffActor(ctx), 'CHALLENGE_CLOSED', { type: 'EVENT', id }, { winner, angels: totals.angels, demons: totals.demons });
    return success({}, 'OK', winner === 'tie' ? 'Challenge closed: a tie.' : `Challenge closed: ${winner} win.`);
  }
}
