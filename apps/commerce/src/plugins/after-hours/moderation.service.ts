import { Injectable } from '@nestjs/common';
import { RequestContext, TransactionalConnection } from '@vendure/core';
import { AuditService, staffActor } from './audit.service';
import { AhComment, AhFitPost, AhFitReaction, AhMember, AhReport, AhThread } from './entities';
import { MediaService } from './media.service';
import { fail, invalid, notFound, success, toId } from './results';
import {
  CommentAction, COMMENT_ACTIONS, COMMENT_STATUSES, commentActionTarget, canModerateFit, FIT_DECISIONS, FIT_STATUSES, FitDecision, fitDecisionTarget,
  LIMITS, REPORT_STATUSES, THREAD_ACTIONS, THREAD_STATUSES, ThreadAction, threadActionTarget,
} from './rules';
import { cleanText } from './text';

const take = (value: number | null | undefined, fallback = 25) => Math.min(Math.max(Number.isInteger(value) ? value as number : fallback, 1), 100);
const skipOf = (value: number | null | undefined) => (Number.isInteger(value) && (value as number) > 0 ? Math.min(value as number, 100_000) : 0);
const excerpt = (text: string, max: number) => (Array.from(text).length > max ? `${Array.from(text).slice(0, max - 1).join('')}…` : text);

@Injectable()
export class ModerationService {
  constructor(private readonly connection: TransactionalConnection, private readonly audit: AuditService, private readonly media: MediaService) {}

  /** Open reports per target id, for one target type. */
  private async openReports(ctx: RequestContext, targetType: string, ids: number[]): Promise<Map<number, number>> {
    const counts = new Map<number, number>();
    if (!ids.length) return counts;
    const rows = await this.connection.getRepository(ctx, AhReport).query(
      `SELECT "targetId", count(*)::int AS count FROM "ah_report" WHERE "targetType" = $1 AND "status" = 'OPEN' AND "targetId" = ANY($2) GROUP BY "targetId"`, [targetType, ids]) as Array<{ targetId: number; count: number }>;
    for (const row of rows) counts.set(Number(row.targetId), row.count);
    return counts;
  }

  /** Staff reason: optional for the harmless decisions, required (5 to 300 characters) for the ones a member will feel. */
  private reason(value: string | null | undefined, required: boolean) {
    const clean = cleanText(value ?? '', { label: 'The reason', max: LIMITS.reason.max, multiline: true, allowEmpty: !required, min: required ? LIMITS.reason.min : 1 });
    return clean.ok ? { ok: true as const, value: clean.value } : { ok: false as const, failure: invalid(clean.message) };
  }

  /** Reports on a target close together with the decision made about it. */
  private async closeReports(ctx: RequestContext, targetType: string, targetId: number, status: 'ACTIONED' | 'DISMISSED', note: string): Promise<number> {
    const result = await this.connection.getRepository(ctx, AhReport).createQueryBuilder().update()
      .set({ status, resolutionNote: note ? note.slice(0, 300) : null, resolvedAt: new Date(), resolvedByUserId: Number(ctx.activeUserId), updatedAt: new Date() })
      .where('"targetType" = :targetType AND "targetId" = :targetId AND "status" = :open', { targetType, targetId, open: 'OPEN' }).execute();
    return result.affected ?? 0;
  }

  // ---------------------------------------------------------------- fits

  async fitQueue(ctx: RequestContext, status: string | null | undefined, takeRaw: number | null | undefined, skip: number | null | undefined) {
    const wanted = status && (FIT_STATUSES as readonly string[]).includes(status) ? status : 'PENDING_REVIEW';
    const [fits, totalItems] = await this.connection.getRepository(ctx, AhFitPost).createQueryBuilder('f').innerJoinAndSelect('f.member', 'member').innerJoinAndSelect('f.media', 'media')
      .where('f.status = :status', { status: wanted }).orderBy('f.createdAt', 'ASC').addOrderBy('f.id', 'ASC').take(take(takeRaw)).skip(skipOf(skip)).getManyAndCount();
    const ids = fits.map(fit => Number(fit.id));
    const reports = await this.openReports(ctx, 'FIT', ids);
    const reactions = new Map<number, number>();
    if (ids.length) {
      for (const row of await this.connection.getRepository(ctx, AhFitReaction).query('SELECT "fitId", count(*)::int AS count FROM "ah_fit_reaction" WHERE "fitId" = ANY($1) GROUP BY "fitId"', [ids]) as Array<{ fitId: number; count: number }>) reactions.set(Number(row.fitId), row.count);
    }
    return {
      totalItems,
      items: fits.map(fit => ({
        id: fit.id, memberId: fit.memberId, memberName: fit.member.displayName, caption: fit.caption, productSlug: fit.productSlug, pairSlug: fit.pairSlug, side: fit.side, eventId: fit.eventId,
        status: fit.status, consentToFeature: fit.consentToFeature, mediaId: fit.media.storageKey, reactionCount: reactions.get(Number(fit.id)) ?? 0,
        openReports: reports.get(Number(fit.id)) ?? 0, moderationNote: fit.moderationNote, createdAt: fit.createdAt,
      })),
    };
  }

  async moderateFit(ctx: RequestContext, idRaw: unknown, decision: string, reasonRaw: string | null | undefined) {
    const id = toId(idRaw);
    if (!id) return notFound('That photo');
    if (!(FIT_DECISIONS as readonly string[]).includes(decision)) return invalid('Decision must be APPROVE, REJECT or REMOVE.');
    const why = this.reason(reasonRaw, decision !== 'APPROVE');
    if (!why.ok) return why.failure;
    const fits = this.connection.getRepository(ctx, AhFitPost);
    const fit = await fits.findOne({ where: { id }, lock: { mode: 'pessimistic_write' } });
    if (!fit) return notFound('That photo');
    const to = fitDecisionTarget(decision as FitDecision);
    if (!canModerateFit(fit.status, to)) return fail('INVALID_STATE', `A photo that is ${fit.status.toLowerCase().replace('_', ' ')} cannot be ${to.toLowerCase()}.`);
    const actor = staffActor(ctx);
    await fits.update({ id }, { status: to, moderationNote: why.value || null, moderatedByUserId: actor.userId ?? null, moderatedAt: new Date(), updatedAt: new Date() });
    await this.media.setStatus(ctx, fit.mediaId, to === 'APPROVED' ? 'APPROVED' : to === 'REJECTED' ? 'REJECTED' : 'REMOVED');
    if (to === 'REMOVED') await this.closeReports(ctx, 'FIT', id, 'ACTIONED', why.value);
    await this.audit.record(ctx, actor, 'FIT_MODERATED', { type: 'FIT', id }, { decision, from: fit.status, to, reason: why.value });
    return success({}, 'OK', `Photo ${to.toLowerCase()}.`);
  }

  // ---------------------------------------------------------------- threads

  async threadQueue(ctx: RequestContext, status: string | null | undefined, takeRaw: number | null | undefined, skip: number | null | undefined) {
    const wanted = status && (THREAD_STATUSES as readonly string[]).includes(status) ? status : 'HIDDEN';
    const [threads, totalItems] = await this.connection.getRepository(ctx, AhThread).createQueryBuilder('t').innerJoinAndSelect('t.author', 'author')
      .where('t.status = :status', { status: wanted }).orderBy('t.lastPostAt', 'DESC').addOrderBy('t.id', 'DESC').take(take(takeRaw)).skip(skipOf(skip)).getManyAndCount();
    const ids = threads.map(thread => Number(thread.id));
    const reports = await this.openReports(ctx, 'THREAD', ids);
    const counts = new Map<number, number>();
    if (ids.length) {
      for (const row of await this.connection.getRepository(ctx, AhComment).query(`SELECT "threadId", count(*)::int AS count FROM "ah_comment" WHERE "threadId" = ANY($1) AND "status" = 'VISIBLE' GROUP BY "threadId"`, [ids]) as Array<{ threadId: number; count: number }>) counts.set(Number(row.threadId), row.count);
    }
    return {
      totalItems,
      items: threads.map(thread => ({
        id: thread.id, authorId: thread.authorId, authorName: thread.author.displayName, category: thread.category, city: thread.city, title: thread.title, body: thread.body,
        status: thread.status, pinned: thread.pinned, commentCount: counts.get(Number(thread.id)) ?? 0, openReports: reports.get(Number(thread.id)) ?? 0, lastPostAt: thread.lastPostAt, createdAt: thread.createdAt,
      })),
    };
  }

  async moderateThread(ctx: RequestContext, idRaw: unknown, action: string, reasonRaw: string | null | undefined) {
    const id = toId(idRaw);
    if (!id) return notFound('That thread');
    if (!(THREAD_ACTIONS as readonly string[]).includes(action)) return invalid('Action must be HIDE, RESTORE, LOCK, UNLOCK, PIN, UNPIN or REMOVE.');
    const why = this.reason(reasonRaw, action === 'HIDE' || action === 'REMOVE');
    if (!why.ok) return why.failure;
    const threads = this.connection.getRepository(ctx, AhThread);
    const thread = await threads.findOne({ where: { id }, lock: { mode: 'pessimistic_write' } });
    if (!thread) return notFound('That thread');
    const target = threadActionTarget(thread.status, action as ThreadAction);
    if (!target) return fail('INVALID_STATE', `A ${thread.status.toLowerCase()} thread cannot be changed that way.`);
    if (target === 'SAME') {
      if (thread.status !== 'OPEN' && thread.status !== 'LOCKED') return fail('INVALID_STATE', 'Only a visible thread can be pinned.');
      await threads.update({ id }, { pinned: action === 'PIN', updatedAt: new Date() });
    } else {
      await threads.update({ id }, { status: target, updatedAt: new Date() });
      if (action === 'HIDE' || action === 'REMOVE') await this.closeReports(ctx, 'THREAD', id, 'ACTIONED', why.value);
      if (action === 'RESTORE') await this.closeReports(ctx, 'THREAD', id, 'DISMISSED', why.value);
    }
    await this.audit.record(ctx, staffActor(ctx), 'THREAD_MODERATED', { type: 'THREAD', id }, { action, from: thread.status, to: target === 'SAME' ? thread.status : target, reason: why.value });
    return success({}, 'OK', 'Thread updated.');
  }

  // ---------------------------------------------------------------- comments

  async commentQueue(ctx: RequestContext, status: string | null | undefined, takeRaw: number | null | undefined, skip: number | null | undefined) {
    const wanted = status && (COMMENT_STATUSES as readonly string[]).includes(status) ? status : 'HIDDEN';
    const [comments, totalItems] = await this.connection.getRepository(ctx, AhComment).createQueryBuilder('c').innerJoinAndSelect('c.author', 'author').innerJoinAndSelect('c.thread', 'thread')
      .where('c.status = :status', { status: wanted }).orderBy('c.createdAt', 'DESC').addOrderBy('c.id', 'DESC').take(take(takeRaw)).skip(skipOf(skip)).getManyAndCount();
    const reports = await this.openReports(ctx, 'COMMENT', comments.map(comment => Number(comment.id)));
    return {
      totalItems,
      items: comments.map(comment => ({
        id: comment.id, threadId: comment.threadId, threadTitle: comment.thread.title, parentId: comment.parentId, authorId: comment.authorId, authorName: comment.author.displayName,
        body: comment.body, status: comment.status, openReports: reports.get(Number(comment.id)) ?? 0, createdAt: comment.createdAt,
      })),
    };
  }

  async moderateComment(ctx: RequestContext, idRaw: unknown, action: string, reasonRaw: string | null | undefined) {
    const id = toId(idRaw);
    if (!id) return notFound('That comment');
    if (!(COMMENT_ACTIONS as readonly string[]).includes(action)) return invalid('Action must be HIDE, RESTORE or REMOVE.');
    const why = this.reason(reasonRaw, action === 'HIDE' || action === 'REMOVE');
    if (!why.ok) return why.failure;
    const comments = this.connection.getRepository(ctx, AhComment);
    const comment = await comments.findOne({ where: { id }, lock: { mode: 'pessimistic_write' } });
    if (!comment) return notFound('That comment');
    const to = commentActionTarget(comment.status, action as CommentAction);
    if (!to) return fail('INVALID_STATE', `A ${comment.status.toLowerCase()} comment cannot be changed that way.`);
    await comments.update({ id }, { status: to, updatedAt: new Date() });
    if (action === 'HIDE' || action === 'REMOVE') await this.closeReports(ctx, 'COMMENT', id, 'ACTIONED', why.value);
    if (action === 'RESTORE') await this.closeReports(ctx, 'COMMENT', id, 'DISMISSED', why.value);
    await this.audit.record(ctx, staffActor(ctx), 'COMMENT_MODERATED', { type: 'COMMENT', id }, { action, from: comment.status, to, reason: why.value });
    return success({}, 'OK', 'Comment updated.');
  }

  // ---------------------------------------------------------------- reports

  async reports(ctx: RequestContext, status: string | null | undefined, takeRaw: number | null | undefined, skip: number | null | undefined) {
    const wanted = status && (REPORT_STATUSES as readonly string[]).includes(status) ? status : 'OPEN';
    const [reports, totalItems] = await this.connection.getRepository(ctx, AhReport).createQueryBuilder('r').innerJoinAndSelect('r.reporter', 'reporter')
      .where('r.status = :status', { status: wanted }).orderBy('r.createdAt', 'ASC').addOrderBy('r.id', 'ASC').take(take(takeRaw)).skip(skipOf(skip)).getManyAndCount();
    const previews = new Map<string, string>();
    const idsFor = (type: string) => reports.filter(report => report.targetType === type).map(report => Number(report.targetId));
    const threadIds = idsFor('THREAD');
    const commentIds = idsFor('COMMENT');
    const fitIds = idsFor('FIT');
    const memberIds = idsFor('MEMBER');
    if (threadIds.length) for (const row of await this.connection.getRepository(ctx, AhThread).createQueryBuilder('t').where('t.id IN (:...ids)', { ids: threadIds }).getMany()) previews.set(`THREAD:${row.id}`, excerpt(row.title, 100));
    if (commentIds.length) for (const row of await this.connection.getRepository(ctx, AhComment).createQueryBuilder('c').where('c.id IN (:...ids)', { ids: commentIds }).getMany()) previews.set(`COMMENT:${row.id}`, excerpt(row.body, 140));
    if (fitIds.length) for (const row of await this.connection.getRepository(ctx, AhFitPost).createQueryBuilder('f').where('f.id IN (:...ids)', { ids: fitIds }).getMany()) previews.set(`FIT:${row.id}`, row.caption ? excerpt(row.caption, 100) : 'Photo (no caption)');
    if (memberIds.length) for (const row of await this.connection.getRepository(ctx, AhMember).createQueryBuilder('m').where('m.id IN (:...ids)', { ids: memberIds }).getMany()) previews.set(`MEMBER:${row.id}`, row.displayName);
    return {
      totalItems,
      items: reports.map(report => ({
        id: report.id, reporterId: report.reporterId, reporterName: report.reporter.displayName, targetType: report.targetType, targetId: report.targetId, reason: report.reason, detail: report.detail,
        status: report.status, resolutionNote: report.resolutionNote, preview: previews.get(`${report.targetType}:${report.targetId}`) ?? null, createdAt: report.createdAt, resolvedAt: report.resolvedAt,
      })),
    };
  }

  async resolveReport(ctx: RequestContext, idRaw: unknown, resolution: string, noteRaw: string | null | undefined) {
    const id = toId(idRaw);
    if (!id) return notFound('That report');
    if (resolution !== 'ACTIONED' && resolution !== 'DISMISSED') return invalid('Resolution must be ACTIONED or DISMISSED.');
    const note = this.reason(noteRaw, false);
    if (!note.ok) return note.failure;
    const reports = this.connection.getRepository(ctx, AhReport);
    const report = await reports.findOne({ where: { id }, lock: { mode: 'pessimistic_write' } });
    if (!report) return notFound('That report');
    if (report.status !== 'OPEN') return fail('INVALID_STATE', 'This report has already been resolved.');
    const actor = staffActor(ctx);
    await reports.update({ id }, { status: resolution, resolutionNote: note.value || null, resolvedAt: new Date(), resolvedByUserId: actor.userId ?? null, updatedAt: new Date() });
    await this.audit.record(ctx, actor, 'REPORT_RESOLVED', { type: 'REPORT', id }, { resolution, targetType: report.targetType, targetId: Number(report.targetId) });
    return success({}, 'OK', 'Report resolved.');
  }
}
