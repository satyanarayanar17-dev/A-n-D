import { Injectable } from '@nestjs/common';
import { RequestContext, TransactionalConnection } from '@vendure/core';
import { assertLocalDevelopment, readEnvironment } from '../../environment';
import { isPlausibleEmail, normalizeEmail } from '../local-workflows/guest-rules';
import { forwardedClientIp, hashClientIp } from '../local-workflows/request-client';
import { LocalRequestBudget } from '../local-workflows/request-limits';
import { MarketingKind, MarketingSubscription } from './entities';
import { dedupeKeys } from './mail-keys';
import { MailService } from './mail.service';
import { CONFIRM_TOKEN_TTL_MS, hashConfirmToken, isConfirmTokenShape, isSourceLabel, isTopicSlug, newConfirmToken, verifyUnsubscribeToken } from './tokens';

/** Which consent wording was agreed to. Bump it whenever the storefront's consent copy changes. */
export const MARKETING_CONSENT_VERSION = '2026-11-draft';
export const MAX_SUBSCRIPTIONS_PER_EMAIL = 25;

export type MarketingResult = { ok: boolean; code: string; message: string; kind: string | null; topic: string | null };
const result = (ok: boolean, code: string, message: string, kind: string | null = null, topic: string | null = null): MarketingResult => ({ ok, code, message, kind, topic });

/** The same answer for a new address, a pending one, a confirmed one, an unsubscribed one and the per-email cap. */
export const CHECK_EMAIL = result(true, 'CHECK_EMAIL', 'If this address can receive email, a confirmation link is on its way.');

const HOUR = 3_600_000;
const DAY = 24 * HOUR;

export type SubscribeInput = { email: string; consent: boolean; source: string; website?: string | null; topic?: string };

/**
 * Newsletter and drop-notify, double opt-in. A signup only ever creates a PENDING row and sends a confirmation
 * link; consent is recorded when the link is used. Responses never reveal whether an address is already known.
 */
@Injectable()
export class MarketingService {
  private readonly perClient = new LocalRequestBudget();
  private readonly perEmail = new LocalRequestBudget();
  private readonly everyone = new LocalRequestBudget();
  private readonly lookups = new LocalRequestBudget();

  constructor(private readonly connection: TransactionalConnection, private readonly mail: MailService) {}

  async subscribe(ctx: RequestContext, kind: MarketingKind, input: SubscribeInput): Promise<MarketingResult> {
    assertLocalDevelopment('Marketing subscription');
    // A filled honeypot is a bot. It gets the normal answer and nothing happens.
    if (typeof input.website === 'string' && input.website.trim() !== '') return CHECK_EMAIL;
    const email = normalizeEmail(input.email);
    if (input.consent !== true) return result(false, 'CONSENT_REQUIRED', 'Please tick the box to agree to receive these emails.');
    if (!isPlausibleEmail(email)) return result(false, 'INVALID_EMAIL', 'Enter a valid email address.');
    if (!isSourceLabel(input.source)) return result(false, 'INVALID_SOURCE', 'The signup source is not valid.');
    const topic = kind === 'DROP_NOTIFY' ? input.topic : '';
    if (kind === 'DROP_NOTIFY' && !isTopicSlug(topic)) return result(false, 'INVALID_TOPIC', 'That drop is not recognised.');

    // Limits depend only on who is asking and what address they typed, never on stored state.
    const client = forwardedClientIp(ctx);
    if ((client && !this.perClient.consume(client, 5, HOUR)) || !this.perEmail.consume(email, 3, DAY) || !this.everyone.consume('all', 200, HOUR)) {
      return result(false, 'RATE_LIMITED', 'Too many requests. Please try again later.');
    }

    const repository = this.connection.getRepository(ctx, MarketingSubscription);
    const now = new Date();
    const token = newConfirmToken();
    const tokenFields = { confirmTokenHash: hashConfirmToken(token), confirmTokenExpiresAt: new Date(now.getTime() + CONFIRM_TOKEN_TTL_MS) };
    const consentFields = { consentVersion: MARKETING_CONSENT_VERSION, consentAt: now, source: input.source, ipHash: client ? hashClientIp(client) : null };
    const topicValue = topic ?? '';

    let id: number | undefined;
    if (await repository.count({ where: { email } }) < MAX_SUBSCRIPTIONS_PER_EMAIL) {
      const inserted = await repository.createQueryBuilder().insert().into(MarketingSubscription)
        .values({ email, kind, topic: topicValue, status: 'PENDING', ...tokenFields, ...consentFields, createdAt: now, updatedAt: now })
        .orIgnore().returning('id').execute();
      id = (inserted.raw as Array<{ id: number }>)[0]?.id;
    }
    if (!id) {
      const existing = await repository.findOne({ where: { email, kind, topic: topicValue }, lock: { mode: 'pessimistic_write' } });
      // Confirmed: already subscribed, nothing to send. Missing: the cap was reached. Either way: the same answer.
      if (!existing || existing.status === 'CONFIRMED') return CHECK_EMAIL;
      // Pending or unsubscribed: a fresh double opt-in with a new token and a fresh consent record.
      await repository.update({ id: existing.id }, { status: 'PENDING', unsubscribedAt: null, confirmedAt: null, ...tokenFields, ...consentFields, updatedAt: now });
      id = Number(existing.id);
    }
    // The confirmation link and unsubscribe link are built from SHOP_ORIGIN by the template when the mail is sent.
    await this.mail.enqueue(ctx, kind === 'NEWSLETTER'
      ? { kind: 'newsletter-confirm', to: email, data: { token }, dedupeKey: dedupeKeys.newsletterConfirm(id, token) }
      : { kind: 'notify-confirm', to: email, data: { token, dropSlug: topicValue }, dedupeKey: dedupeKeys.notifyConfirm(id, token) });
    return CHECK_EMAIL;
  }

  async confirm(ctx: RequestContext, token: string): Promise<MarketingResult> {
    assertLocalDevelopment('Marketing confirmation');
    const invalid = result(false, 'INVALID_OR_EXPIRED', 'This confirmation link is invalid or has expired. Please sign up again.');
    if (!this.lookups.consume('confirm', 600, HOUR)) return result(false, 'RATE_LIMITED', 'Too many requests. Please try again later.');
    if (!isConfirmTokenShape(token)) return invalid;
    const repository = this.connection.getRepository(ctx, MarketingSubscription);
    const row = await repository.findOne({ where: { confirmTokenHash: hashConfirmToken(token) }, lock: { mode: 'pessimistic_write' } });
    const now = new Date();
    if (!row || row.status !== 'PENDING' || !row.confirmTokenExpiresAt || row.confirmTokenExpiresAt.getTime() <= now.getTime()) return invalid;
    // Single use: the token hash is cleared the moment it works.
    await repository.update({ id: row.id }, { status: 'CONFIRMED', confirmedAt: now, confirmTokenHash: null, confirmTokenExpiresAt: null, updatedAt: now });
    return result(true, 'CONFIRMED', row.kind === 'NEWSLETTER' ? 'You are subscribed to the newsletter.' : 'We will email you when this drop goes live.', row.kind, row.topic);
  }

  /** Stateless and idempotent: a valid token always ends in UNSUBSCRIBED, however many times it is used. */
  async unsubscribe(ctx: RequestContext, token: string): Promise<MarketingResult> {
    assertLocalDevelopment('Marketing unsubscribe');
    if (!this.lookups.consume('unsubscribe', 600, HOUR)) return result(false, 'RATE_LIMITED', 'Too many requests. Please try again later.');
    const subject = verifyUnsubscribeToken(readEnvironment().cookieSecret, token);
    if (!subject) return result(false, 'INVALID_TOKEN', 'This unsubscribe link is not valid.');
    const now = new Date();
    await this.connection.getRepository(ctx, MarketingSubscription).createQueryBuilder().update()
      .set({ status: 'UNSUBSCRIBED', unsubscribedAt: now, confirmTokenHash: null, confirmTokenExpiresAt: null, updatedAt: now })
      .where('"email" = :email AND "kind" = :kind AND "topic" = :topic AND "status" != :done', { email: subject.email, kind: subject.kind, topic: subject.topic, done: 'UNSUBSCRIBED' })
      .execute();
    return result(true, 'UNSUBSCRIBED', 'You have been unsubscribed. You will not receive these emails again.', subject.kind, subject.topic || null);
  }
}
