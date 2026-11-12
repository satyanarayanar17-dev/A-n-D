import { Injectable } from '@nestjs/common';
import { RequestContext, TransactionalConnection, User } from '@vendure/core';
import { dedupeKeys } from '../mail/mail-keys';
import { MarketingSubscription } from '../mail/entities';
import { MailService } from '../mail/mail.service';
import { isTopicSlug } from '../mail/tokens';
import { AuditService, staffActor } from './audit.service';
import { AhAudit } from './entities';
import { invalid, pageSize, pageSkip, success } from './results';
import { LEVELS } from './rules';
import { cleanText } from './text';

@Injectable()
export class CommunityAdminService {
  constructor(private readonly connection: TransactionalConnection, private readonly mail: MailService, private readonly audit: AuditService) {}

  async auditLog(ctx: RequestContext, input: { action?: string | null; targetType?: string | null; take?: number | null; skip?: number | null }) {
    const query = this.connection.getRepository(ctx, AhAudit).createQueryBuilder('a').leftJoinAndSelect('a.actorMember', 'member').leftJoinAndSelect('a.actorUser', 'user');
    if (input.action && /^[A-Z_]{1,40}$/.test(input.action)) query.andWhere('a.action = :action', { action: input.action });
    if (input.targetType && /^[A-Z_]{1,12}$/.test(input.targetType)) query.andWhere('a.targetType = :targetType', { targetType: input.targetType });
    const [rows, totalItems] = await query.orderBy('a.createdAt', 'DESC').addOrderBy('a.id', 'DESC').take(pageSize(input.take, 50, 200)).skip(pageSkip(input.skip)).getManyAndCount();
    return {
      totalItems,
      items: rows.map(row => ({
        id: row.id, createdAt: row.createdAt, actorUserId: row.actorUserId, actorMemberId: row.actorMemberId,
        actorName: row.actorMember?.displayName ?? (row.actorUser ? (row.actorUser as User).identifier : row.actorUserId === null && row.actorMemberId === null ? 'system' : null),
        action: row.action, targetType: row.targetType, targetId: row.targetId, detail: row.detail,
      })),
    };
  }

  async summary(ctx: RequestContext) {
    const [row] = await this.connection.getRepository(ctx, AhAudit).query(
      `SELECT
         (SELECT count(*)::int FROM "ah_member") AS members,
         (SELECT count(*)::int FROM "ah_member" WHERE "status" = 'ACTIVE') AS "activeMembers",
         (SELECT count(*)::int FROM "ah_member" WHERE "status" = 'SUSPENDED') AS "suspendedMembers",
         (SELECT count(*)::int FROM "ah_invitation" WHERE "status" = 'PENDING' AND "expiresAt" > now()) AS "pendingInvitations",
         (SELECT count(*)::int FROM "ah_poll" WHERE "status" = 'OPEN') AS "openPolls",
         (SELECT count(*)::int FROM "ah_idea" WHERE "status" IN ('SUBMITTED', 'UNDER_REVIEW')) AS "ideasToReview",
         (SELECT count(*)::int FROM "ah_event" WHERE "status" = 'PUBLISHED' AND "endsAt" > now()) AS "upcomingEvents",
         (SELECT count(*)::int FROM "ah_fit_post" WHERE "status" = 'PENDING_REVIEW') AS "pendingFits",
         (SELECT count(*)::int FROM "ah_report" WHERE "status" = 'OPEN') AS "openReports",
         (SELECT count(*)::int FROM "ah_thread" WHERE "status" = 'HIDDEN') AS "hiddenThreads",
         (SELECT count(*)::int FROM "ah_comment" WHERE "status" = 'HIDDEN') AS "hiddenComments"`) as Array<Record<string, number>>;
    const byLevel = await this.connection.getRepository(ctx, AhAudit).query('SELECT "level" AS key, count(*)::int AS count FROM "ah_member" GROUP BY "level"') as Array<{ key: string; count: number }>;
    return { asOf: new Date(), ...row, membersByLevel: LEVELS.map(level => ({ key: level, count: byLevel.find(entry => entry.key === level)?.count ?? 0 })) };
  }

  async marketingSummary(ctx: RequestContext) {
    const rows = await this.connection.getRepository(ctx, MarketingSubscription).query(
      `SELECT "kind", "topic", "status", count(*)::int AS count FROM "marketing_subscription" GROUP BY "kind", "topic", "status"`) as Array<{ kind: string; topic: string; status: string; count: number }>;
    const sum = (predicate: (row: { kind: string; status: string }) => boolean) => rows.filter(predicate).reduce((total, row) => total + row.count, 0);
    const topics = [...new Set(rows.filter(row => row.kind === 'DROP_NOTIFY').map(row => row.topic))].sort();
    return {
      asOf: new Date(),
      newsletterConfirmed: sum(row => row.kind === 'NEWSLETTER' && row.status === 'CONFIRMED'),
      newsletterPending: sum(row => row.kind === 'NEWSLETTER' && row.status === 'PENDING'),
      newsletterUnsubscribed: sum(row => row.kind === 'NEWSLETTER' && row.status === 'UNSUBSCRIBED'),
      dropNotify: topics.map(topic => {
        const count = (status: string) => rows.filter(row => row.kind === 'DROP_NOTIFY' && row.topic === topic && row.status === status).reduce((total, row) => total + row.count, 0);
        return { topic, confirmed: count('CONFIRMED'), pending: count('PENDING'), unsubscribed: count('UNSUBSCRIBED') };
      }),
    };
  }

  /**
   * "The drop is live": queues one mail per CONFIRMED drop-notify subscriber of this drop. The dedupe key is
   * (drop, subscription), so running it twice, or after a crash, sends nothing twice.
   */
  async sendDropNotification(ctx: RequestContext, dropSlug: string, dropName: string | null | undefined) {
    const none = { total: 0, queued: 0, alreadyQueued: 0 };
    if (!isTopicSlug(dropSlug)) return { ...invalid('The drop slug must be lowercase words joined by hyphens.'), ...none };
    const name = cleanText(dropName ?? '', { label: 'The drop name', max: 80, allowEmpty: true });
    if (!name.ok) return { ...invalid(name.message), ...none };
    const repository = this.connection.getRepository(ctx, MarketingSubscription);
    let total = 0;
    let queued = 0;
    let lastId = 0;
    for (;;) {
      const batch = await repository.createQueryBuilder('s')
        .where('s.kind = :kind AND s.topic = :topic AND s.status = :status AND s.id > :lastId', { kind: 'DROP_NOTIFY', topic: dropSlug, status: 'CONFIRMED', lastId })
        .orderBy('s.id', 'ASC').limit(200).getMany();
      if (!batch.length) break;
      for (const subscription of batch) {
        total++;
        const result = await this.mail.enqueue(ctx, {
          kind: 'notify-drop-live', to: subscription.email, dedupeKey: dedupeKeys.dropLive(dropSlug, subscription.id),
          data: name.value ? { dropSlug, dropName: name.value } : { dropSlug },
        });
        if (result.queued) queued++;
        lastId = Number(subscription.id);
      }
    }
    await this.audit.record(ctx, staffActor(ctx), 'DROP_NOTIFICATION', { type: 'DROP', id: null }, { dropSlug, total, queued, alreadyQueued: total - queued });
    return success({ total, queued, alreadyQueued: total - queued }, 'OK', total === 0 ? 'No confirmed subscribers for this drop yet.' : `Queued ${queued} message${queued === 1 ? '' : 's'}.`);
  }
}
