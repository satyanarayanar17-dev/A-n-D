import { Injectable } from '@nestjs/common';
import { Customer, CustomerService, Logger, Order, OrderService, RequestContext, TransactionalConnection } from '@vendure/core';
import { assertLocalDevelopment } from '../../environment';
import { maskEmail, normalizeEmail } from '../local-workflows/guest-rules';
import { forwardedClientIp } from '../local-workflows/request-client';
import { dedupeKeys } from '../mail/mail-keys';
import { MailService } from '../mail/mail.service';
import { hashConfirmToken, isConfirmTokenShape, newConfirmToken } from '../mail/tokens';
import { AuditService, memberActor, staffActor, systemActor } from './audit.service';
import { ELIGIBLE_ORDER_STATES, INVITATION_TTL_MS, SWEEP_ORDER_WINDOW_MS } from './constants';
import { AhEvent, AhInvitation, AhMember, AhPoll } from './entities';
import { ANONYMOUS_LIMITS, LimitedAction } from './limits';
import { CommunityLimits } from './limits.service';
import { fail, Failure, invalid, rateLimited, success, toId } from './results';
import {
  Capability, capabilitiesFor, can, isLevel, LIMITS, Level, levelNeededFor, normalizeSide,
} from './rules';
import { CommunitySystem } from './system.service';
import { cleanText, displayKey, displayNameCandidates, isReservedName, rejectionCode } from './text';

const loggerCtx = 'AfterHoursMembership';

export type Gate = { ok: true; member: AhMember; customer: Customer } | { ok: false; failure: Failure };

export type MemberView = {
  id: number; displayName: string; level: Level; status: string; side: string | null; city: string | null; bio: string | null;
  notifyReplies: boolean; conductAccepted: boolean; joinedAt: Date; capabilities: Capability[];
};
export const memberView = (member: AhMember): MemberView => ({
  id: member.id as number, displayName: member.displayName, level: member.level, status: member.status, side: member.side, city: member.city, bio: member.bio,
  notifyReplies: member.notifyReplies, conductAccepted: !!member.conductAcceptedAt, joinedAt: member.createdAt, capabilities: capabilitiesFor(member.level),
});

@Injectable()
export class MembershipService {
  constructor(
    private readonly connection: TransactionalConnection,
    private readonly customers: CustomerService,
    private readonly orders: OrderService,
    private readonly mail: MailService,
    private readonly audit: AuditService,
    private readonly limits: CommunityLimits,
    private readonly system: CommunitySystem,
  ) {}

  // ---------------------------------------------------------------- the gate

  private async customerFor(ctx: RequestContext): Promise<Customer | null> {
    if (!ctx.activeUserId) return null;
    return (await this.customers.findOneByUserId(ctx, ctx.activeUserId)) ?? null;
  }

  /**
   * Every member operation starts here: signed in, a member (lazily created for an eligible customer), ACTIVE, and, when
   * asked, holding a capability. Never throws for anything a visitor can cause.
   */
  async gate(ctx: RequestContext, capability?: Capability): Promise<Gate> {
    assertLocalDevelopment('After Hours');
    if (!ctx.activeUserId) return { ok: false, failure: fail('SIGN_IN_REQUIRED', 'Sign in to your account to use After Hours.') };
    const customer = await this.customerFor(ctx);
    if (!customer) return { ok: false, failure: fail('NOT_A_MEMBER', 'After Hours opens with your first order.') };
    const member = await this.ensureForCustomer(ctx, customer);
    if (!member) return { ok: false, failure: fail('NOT_A_MEMBER', 'After Hours opens with your first order.') };
    if (member.status === 'SUSPENDED') return { ok: false, failure: fail('SUSPENDED', 'Your After Hours access is paused.') };
    if (member.status !== 'ACTIVE') return { ok: false, failure: fail('NOT_A_MEMBER', 'After Hours opens with your first order.') };
    if (capability && !can(member.level, capability)) {
      const needed = levelNeededFor(capability);
      return { ok: false, failure: fail('LEVEL_TOO_LOW', `This needs the ${needed ?? 'a higher'} level.`) };
    }
    return { ok: true, member, customer };
  }

  /** True when this member may act now; counts one use of `action`. */
  take(member: AhMember, action: LimitedAction): boolean { return this.limits.member.take(member.id, action); }

  // ---------------------------------------------------------------- eligibility and creation

  /** The earliest placed order that makes a customer eligible, or null. */
  async firstEligibleOrderId(ctx: RequestContext, customerId: number | string): Promise<number | null> {
    const row = await this.connection.getRepository(ctx, Order).createQueryBuilder('o')
      .select('o.id', 'id').where('o.customerId = :customerId', { customerId })
      .andWhere('o.state IN (:...states)', { states: [...ELIGIBLE_ORDER_STATES] })
      .orderBy('o.orderPlacedAt', 'ASC', 'NULLS LAST').addOrderBy('o.id', 'ASC').limit(1).getRawOne<{ id: number }>();
    return row ? Number(row.id) : null;
  }

  /** The member for a customer, creating it first (and its invitation) when the customer is eligible. Idempotent and race-safe. */
  async ensureForCustomer(ctx: RequestContext, customer: Customer, options: { mail?: boolean } = {}): Promise<AhMember | null> {
    const members = this.connection.getRepository(ctx, AhMember);
    const existing = await members.findOne({ where: { customerId: Number(customer.id) } });
    if (existing) return existing;
    const orderId = await this.firstEligibleOrderId(ctx, customer.id);
    if (!orderId) return null;
    const member = await this.createMember(ctx, customer, orderId);
    if (member && options.mail !== false) {
      await this.ensureInvitation(ctx, customer, orderId, 'ACCEPTED');
    }
    return member;
  }

  private async createMember(ctx: RequestContext, customer: Customer, firstOrderId: number): Promise<AhMember | null> {
    const members = this.connection.getRepository(ctx, AhMember);
    const now = new Date();
    for (const name of displayNameCandidates(customer.firstName, customer.lastName)) {
      const inserted = await members.createQueryBuilder().insert().into(AhMember)
        .values({ customerId: Number(customer.id), level: 'MEMBER', status: 'ACTIVE', displayName: name, displayKey: displayKey(name), firstOrderId, notifyReplies: true, createdAt: now, updatedAt: now })
        .orIgnore().returning('id').execute();
      const id = (inserted.raw as Array<{ id: number }>)[0]?.id;
      if (id) {
        await this.audit.record(ctx, systemActor, 'MEMBER_CREATED', { type: 'MEMBER', id }, { customerId: Number(customer.id), orderId: firstOrderId });
        return members.findOneOrFail({ where: { id } });
      }
      // Either a concurrent request created this customer's member (done) or the name was taken (try the next one).
      const raced = await members.findOne({ where: { customerId: Number(customer.id) } });
      if (raced) return raced;
    }
    return null;
  }

  /**
   * One invitation per customer, ever. `ACCEPTED` (account holder: already a member) queues the "member" mail;
   * `PENDING` (guest) queues the "guest" mail with a claim link. The mail dedupe key is the customer, so no path can send twice.
   */
  async ensureInvitation(ctx: RequestContext, customer: Customer, orderId: number, status: 'ACCEPTED' | 'PENDING'): Promise<void> {
    const email = normalizeEmail(customer.emailAddress);
    if (!email) return;
    const token = newConfirmToken();
    const now = new Date();
    const inserted = await this.connection.getRepository(ctx, AhInvitation).createQueryBuilder().insert().into(AhInvitation)
      .values({ customerId: Number(customer.id), orderId, email, tokenHash: hashConfirmToken(token), status, expiresAt: new Date(now.getTime() + INVITATION_TTL_MS), acceptedAt: status === 'ACCEPTED' ? now : null, createdAt: now, updatedAt: now })
      .orIgnore().returning('id').execute();
    if (!(inserted.raw as Array<{ id: number }>)[0]?.id) return; // the invitation (and its mail) already exist
    const member = await this.connection.getRepository(ctx, AhMember).findOne({ where: { customerId: Number(customer.id) } });
    await this.mail.enqueue(ctx, {
      kind: 'community-invitation', to: customer.emailAddress, dedupeKey: dedupeKeys.communityInvitation(customer.id),
      data: { variant: status === 'ACCEPTED' ? 'member' : 'guest', inviteToken: token, displayName: member?.displayName ?? '' },
    });
  }

  /**
   * An eligible order was placed (or the sweep found one). Account holder: member + accepted invitation + member mail.
   * Guest or unverified registration: a pending invitation with a claim link and no member yet.
   */
  async handleEligibleCustomer(ctx: RequestContext, customer: Customer, orderId: number): Promise<void> {
    if (customer.user?.verified) {
      await this.ensureForCustomer(ctx, customer);
      await this.markInvitationAccepted(ctx, customer);
    } else {
      await this.ensureInvitation(ctx, customer, orderId, 'PENDING');
    }
  }

  private async markInvitationAccepted(ctx: RequestContext, customer: Customer): Promise<void> {
    const now = new Date();
    await this.connection.getRepository(ctx, AhInvitation).createQueryBuilder().update()
      .set({ status: 'ACCEPTED', acceptedAt: now, updatedAt: now })
      .where('"customerId" = :customerId AND "status" = :pending', { customerId: Number(customer.id), pending: 'PENDING' }).execute();
  }

  async onOrderPlaced(ctx: RequestContext, orderId: number | string): Promise<void> {
    // Vendure hands post-commit subscribers a context without the transaction manager: these reads and writes are independent.
    const order = await this.orders.findOne(ctx, orderId);
    // Only a genuinely placed order counts (an event published inside a rolled-back attempt must change nothing).
    if (!order || order.active || !order.orderPlacedAt || !order.customer || !(ELIGIBLE_ORDER_STATES as readonly string[]).includes(order.state)) return;
    await this.handleEligibleCustomer(ctx, order.customer, Number(order.id));
  }

  async onAccountVerified(ctx: RequestContext, customerId: number | string): Promise<void> {
    const customer = await this.customers.findOne(ctx, customerId, ['user']);
    if (!customer?.user?.verified) return;
    await this.ensureForCustomer(ctx, customer);
    await this.markInvitationAccepted(ctx, customer);
  }

  /** Hourly backstop: the 25 newest eligible customers placed in the last 48 hours whose events were missed (older ones follow on later runs). Idempotent. */
  async sweep(): Promise<{ examined: number; handled: number; errors: number }> {
    assertLocalDevelopment('After Hours membership sweep');
    const ctx = await this.system.context();
    const since = new Date(Date.now() - SWEEP_ORDER_WINDOW_MS);
    const rows = await this.connection.rawConnection.query(
      `SELECT o."customerId" AS "customerId", MIN(o."id") AS "orderId" FROM "order" o
       WHERE o."state" = ANY($1) AND o."customerId" IS NOT NULL AND o."orderPlacedAt" > $2
         AND NOT EXISTS (SELECT 1 FROM "ah_member" m WHERE m."customerId" = o."customerId")
         AND (EXISTS (SELECT 1 FROM "customer" c JOIN "user" u ON u."id" = c."userId" WHERE c."id" = o."customerId" AND u."verified" = true)
              OR NOT EXISTS (SELECT 1 FROM "ah_invitation" i WHERE i."customerId" = o."customerId"))
       GROUP BY o."customerId" ORDER BY MIN(o."id") DESC LIMIT 25`,
      [[...ELIGIBLE_ORDER_STATES], since],
    ) as Array<{ customerId: number; orderId: number }>;
    let handled = 0;
    let errors = 0;
    for (const row of rows) {
      try {
        const customer = await this.customers.findOne(ctx, row.customerId, ['user']);
        if (!customer) continue;
        await this.handleEligibleCustomer(ctx, customer, Number(row.orderId));
        handled++;
      } catch (error) {
        errors++;
        Logger.error(`Membership sweep failed for customer ${row.customerId}: ${error instanceof Error ? error.message : 'unknown error'}`, loggerCtx);
      }
    }
    return { examined: rows.length, handled, errors };
  }

  // ---------------------------------------------------------------- shop: identity

  async myCommunity(ctx: RequestContext) {
    assertLocalDevelopment('After Hours');
    const none = (failure: Failure, eligible = false) => ({ ...failure, member: null, eligible });
    if (!ctx.activeUserId) return none(fail('SIGN_IN_REQUIRED', 'Sign in to your account to use After Hours.'));
    const customer = await this.customerFor(ctx);
    const member = customer ? await this.ensureForCustomer(ctx, customer) : null;
    if (!member) return none(fail('NOT_ELIGIBLE', 'After Hours opens with your first order.'));
    if (member.status === 'SUSPENDED') return none(fail('SUSPENDED', 'Your After Hours access is paused.'), true);
    if (member.status !== 'ACTIVE') return none(fail('NOT_ELIGIBLE', 'After Hours opens with your first order.'));
    return success({ member: memberView(member), eligible: true });
  }

  async updateProfile(ctx: RequestContext, input: { displayName?: string | null; side?: string | null; city?: string | null; bio?: string | null; notifyReplies?: boolean | null }) {
    const gate = await this.gate(ctx);
    if (!gate.ok) return { ...gate.failure, member: null, eligible: false };
    const { member } = gate;
    const changes: Partial<AhMember> = {};
    const bad = (failure: Failure) => ({ ...failure, member: null, eligible: true });

    let newKey: string | null = null;
    if (input.displayName !== undefined && input.displayName !== null) {
      const name = cleanText(input.displayName, { label: 'Display name', min: LIMITS.displayName.min, max: LIMITS.displayName.max });
      if (!name.ok) return bad(fail(rejectionCode(name.reason), name.message));
      newKey = displayKey(name.value);
      if (newKey.length < 2) return bad(invalid('Display name needs at least two letters or numbers.'));
      if (isReservedName(name.value)) return bad(fail('DISPLAY_NAME_RESERVED', 'That name is reserved. Please choose another.'));
      changes.displayName = name.value;
      changes.displayKey = newKey;
    }
    if (input.side !== undefined && input.side !== null) {
      if (input.side.trim() === '') changes.side = null;
      else {
        const side = normalizeSide(input.side);
        if (!side) return bad(invalid('Side must be angels or demons.'));
        changes.side = side;
      }
    }
    for (const [field, label, max] of [['city', 'City', LIMITS.city.max], ['bio', 'Bio', LIMITS.bio.max]] as const) {
      const value = input[field];
      if (value === undefined || value === null) continue;
      const clean = cleanText(value, { label, max, allowEmpty: true, multiline: field === 'bio' });
      if (!clean.ok) return bad(fail(rejectionCode(clean.reason), clean.message));
      changes[field] = clean.value === '' ? null : clean.value;
    }
    if (input.notifyReplies !== undefined && input.notifyReplies !== null) changes.notifyReplies = input.notifyReplies === true;
    if (Object.keys(changes).length === 0) return success({ member: memberView(member), eligible: true });
    if (!this.take(member, 'profile')) return bad(rateLimited());

    const members = this.connection.getRepository(ctx, AhMember);
    if (newKey !== null) {
      // Name changes are serialised, so the uniqueness check and the update cannot interleave with another change.
      await members.query('SELECT pg_advisory_xact_lock(7101)');
      const taken = await members.createQueryBuilder('m').where('m.displayKey = :key AND m.id != :id', { key: newKey, id: member.id }).getCount();
      if (taken > 0) return bad(fail('DISPLAY_NAME_TAKEN', 'That display name is already taken.'));
    }
    await members.update({ id: member.id }, { ...changes, updatedAt: new Date() });
    return success({ member: memberView(await members.findOneOrFail({ where: { id: member.id } })), eligible: true });
  }

  async acceptConduct(ctx: RequestContext) {
    const gate = await this.gate(ctx);
    if (!gate.ok) return { ...gate.failure, member: null, eligible: false };
    const members = this.connection.getRepository(ctx, AhMember);
    if (!gate.member.conductAcceptedAt) await members.update({ id: gate.member.id }, { conductAcceptedAt: new Date(), updatedAt: new Date() });
    return success({ member: memberView(await members.findOneOrFail({ where: { id: gate.member.id } })), eligible: true });
  }

  // ---------------------------------------------------------------- public: invitation lookup and teaser

  /** Uniform failure: unknown, malformed, revoked and expired tokens are indistinguishable. */
  async invitation(ctx: RequestContext, token: string) {
    assertLocalDevelopment('After Hours invitation lookup');
    const invalidToken = { ...fail('INVALID_OR_EXPIRED', 'This invitation link is not valid or has expired.'), invitation: null };
    const client = forwardedClientIp(ctx);
    const tokenKey = typeof token === 'string' ? hashConfirmToken(token.slice(0, 200)) : 'none';
    const a = ANONYMOUS_LIMITS;
    if (!this.limits.invitationPerToken.consume(tokenKey, a.invitationPerToken.limit, a.invitationPerToken.windowMs)
      || (client && !this.limits.invitationPerClient.consume(client, a.invitationPerClient.limit, a.invitationPerClient.windowMs))
      || !this.limits.invitationGlobal.consume('all', a.invitationGlobal.limit, a.invitationGlobal.windowMs)) {
      return { ...rateLimited(), invitation: null };
    }
    if (!isConfirmTokenShape(token)) return invalidToken;
    const invitation = await this.connection.getRepository(ctx, AhInvitation).findOne({ where: { tokenHash: hashConfirmToken(token) }, relations: { customer: true } });
    if (!invitation || invitation.status === 'REVOKED' || invitation.status === 'EXPIRED' || invitation.expiresAt.getTime() <= Date.now()) return invalidToken;
    const member = await this.connection.getRepository(ctx, AhMember).findOne({ where: { customerId: invitation.customerId } });
    const pending = invitation.status === 'PENDING';
    return success({
      invitation: {
        status: invitation.status, accountRequired: pending, emailMasked: maskEmail(invitation.email), displayName: member?.displayName ?? null, expiresAt: invitation.expiresAt,
        // Exactly what the claim registration needs, shown only while the claim is still open (the token proves mailbox access).
        claim: pending && invitation.customer ? { emailAddress: invitation.customer.emailAddress, firstName: invitation.customer.firstName, lastName: invitation.customer.lastName } : null,
      },
    });
  }

  async teaser(ctx: RequestContext) {
    assertLocalDevelopment('After Hours teaser');
    const client = forwardedClientIp(ctx);
    const a = ANONYMOUS_LIMITS;
    if ((client && !this.limits.teaserPerClient.consume(client, a.teaserPerClient.limit, a.teaserPerClient.windowMs))
      || !this.limits.teaserGlobal.consume('all', a.teaserGlobal.limit, a.teaserGlobal.windowMs)) {
      return { ...rateLimited(), teaser: null };
    }
    const now = new Date();
    const count = await this.connection.getRepository(ctx, AhMember).count({ where: { status: 'ACTIVE' } });
    const polls = await this.connection.getRepository(ctx, AhPoll).createQueryBuilder('p')
      .where('p.status = :open AND p.opensAt <= :now AND p.closesAt > :now', { open: 'OPEN', now })
      .orderBy('p.closesAt', 'ASC').limit(3).getMany();
    const optionCounts = polls.length
      ? await this.connection.rawConnection.query('SELECT "pollId", count(*)::int AS count FROM "ah_poll_option" WHERE "pollId" = ANY($1) GROUP BY "pollId"', [polls.map(poll => poll.id)]) as Array<{ pollId: number; count: number }>
      : [];
    const events = await this.connection.getRepository(ctx, AhEvent).createQueryBuilder('e')
      .where('e.status = :published AND e.endsAt > :now', { published: 'PUBLISHED', now })
      .orderBy('e.startsAt', 'ASC').limit(3).getMany();
    return success({
      teaser: {
        memberCount: Math.floor(count / 5) * 5,
        openPolls: polls.map(poll => ({ title: poll.title, closesAt: poll.closesAt, optionCount: optionCounts.find(row => Number(row.pollId) === Number(poll.id))?.count ?? 0 })),
        upcomingEvents: events.map(event => ({ slug: event.slug, title: event.title, kind: event.kind, startsAt: event.startsAt, city: event.city, isChallenge: event.isChallenge })),
      },
    });
  }

  // ---------------------------------------------------------------- admin

  async listMembers(ctx: RequestContext, input: { search?: string | null; level?: string | null; status?: string | null; take?: number | null; skip?: number | null }) {
    const query = this.connection.getRepository(ctx, AhMember).createQueryBuilder('m').innerJoinAndSelect('m.customer', 'c');
    if (input.level && isLevel(input.level)) query.andWhere('m.level = :level', { level: input.level });
    if (input.status && ['ACTIVE', 'SUSPENDED', 'LEFT'].includes(input.status)) query.andWhere('m.status = :status', { status: input.status });
    const search = (input.search ?? '').trim().slice(0, 80);
    if (search) query.andWhere(`(m.displayName ILIKE :like OR c.emailAddress ILIKE :like OR c.firstName ILIKE :like OR c.lastName ILIKE :like)`, { like: `%${search.replace(/[%_\\]/g, match => `\\${match}`)}%` });
    const take = Math.min(Math.max(input.take ?? 25, 1), 100);
    const [items, totalItems] = await query.orderBy('m.createdAt', 'DESC').addOrderBy('m.id', 'DESC').take(take).skip(Math.max(input.skip ?? 0, 0)).getManyAndCount();
    return { totalItems, items: items.map(member => this.adminMember(member)) };
  }

  adminMember(member: AhMember) {
    return {
      id: member.id, customerId: member.customerId, email: member.customer?.emailAddress ?? '', name: `${member.customer?.firstName ?? ''} ${member.customer?.lastName ?? ''}`.trim(),
      displayName: member.displayName, level: member.level, status: member.status, side: member.side, city: member.city, joinedAt: member.createdAt,
      suspendedAt: member.suspendedAt, suspendedReason: member.suspendedReason, conductAccepted: !!member.conductAcceptedAt,
    };
  }

  private reasonProblem(reason: unknown): { ok: true; value: string } | { ok: false; failure: Failure } {
    const clean = cleanText(reason, { label: 'The reason', min: LIMITS.reason.min, max: LIMITS.reason.max });
    return clean.ok ? { ok: true, value: clean.value } : { ok: false, failure: fail('INVALID_INPUT', clean.message) };
  }

  async setLevel(ctx: RequestContext, memberId: unknown, level: string, reason: string) {
    const id = toId(memberId);
    if (!id) return fail('NOT_FOUND', 'That member could not be found.');
    if (!isLevel(level)) return invalid('Level must be MEMBER, INSIDER, CREATOR or CITY_HOST.');
    const why = this.reasonProblem(reason);
    if (!why.ok) return why.failure;
    const members = this.connection.getRepository(ctx, AhMember);
    const member = await members.findOne({ where: { id }, lock: { mode: 'pessimistic_write' } });
    if (!member) return fail('NOT_FOUND', 'That member could not be found.');
    if (member.level === level) return success({}, 'OK', 'The member already has that level.');
    await members.update({ id }, { level, updatedAt: new Date() });
    await this.audit.record(ctx, staffActor(ctx), 'MEMBER_LEVEL', { type: 'MEMBER', id }, { from: member.level, to: level, reason: why.value });
    return success({}, 'OK', `Level changed to ${level}.`);
  }

  async suspend(ctx: RequestContext, memberId: unknown, reason: string) {
    const id = toId(memberId);
    if (!id) return fail('NOT_FOUND', 'That member could not be found.');
    const why = this.reasonProblem(reason);
    if (!why.ok) return why.failure;
    const members = this.connection.getRepository(ctx, AhMember);
    const member = await members.findOne({ where: { id }, lock: { mode: 'pessimistic_write' } });
    if (!member) return fail('NOT_FOUND', 'That member could not be found.');
    if (member.status === 'SUSPENDED') return success({}, 'OK', 'The member is already suspended.');
    if (member.status !== 'ACTIVE') return fail('INVALID_STATE', 'Only an active member can be suspended.');
    const actor = staffActor(ctx);
    await members.update({ id }, { status: 'SUSPENDED', suspendedAt: new Date(), suspendedReason: why.value, suspendedByUserId: actor.userId ?? null, updatedAt: new Date() });
    await this.audit.record(ctx, actor, 'MEMBER_SUSPENDED', { type: 'MEMBER', id }, { reason: why.value });
    return success({}, 'OK', 'Member suspended.');
  }

  async restore(ctx: RequestContext, memberId: unknown, reason: string) {
    const id = toId(memberId);
    if (!id) return fail('NOT_FOUND', 'That member could not be found.');
    const why = this.reasonProblem(reason);
    if (!why.ok) return why.failure;
    const members = this.connection.getRepository(ctx, AhMember);
    const member = await members.findOne({ where: { id }, lock: { mode: 'pessimistic_write' } });
    if (!member) return fail('NOT_FOUND', 'That member could not be found.');
    if (member.status === 'ACTIVE') return success({}, 'OK', 'The member is already active.');
    if (member.status !== 'SUSPENDED') return fail('INVALID_STATE', 'Only a suspended member can be restored.');
    await members.update({ id }, { status: 'ACTIVE', suspendedAt: null, suspendedReason: null, suspendedByUserId: null, updatedAt: new Date() });
    await this.audit.record(ctx, staffActor(ctx), 'MEMBER_RESTORED', { type: 'MEMBER', id }, { reason: why.value });
    return success({}, 'OK', 'Member restored.');
  }

  /** A member's own id for audit rows written on their behalf. */
  actor(member: AhMember) { return memberActor(Number(member.id)); }
}
