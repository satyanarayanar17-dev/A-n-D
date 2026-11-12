import { Injectable } from '@nestjs/common';
import { Logger, RequestContext, TransactionalConnection } from '@vendure/core';
import { dedupeKeys } from '../mail/mail-keys';
import { MailService } from '../mail/mail.service';
import { AuditService, systemActor } from './audit.service';
import { AhComment, AhFitPost, AhMember, AhReport, AhThread } from './entities';
import { MembershipService } from './membership.service';
import { fail, Failure, invalid, notFound, pageSize, pageSkip, rateLimited, success, toId } from './results';
import {
  autoHidable, commentEditable, LIMITS, REPORT_REASONS, REPORT_TARGETS, ReportReason, ReportTarget, replyDepthAllowed, shouldAutoHide, THREAD_CATEGORIES,
  ThreadCategory, threadAcceptsComments, threadVisibleToMembers,
} from './rules';
import { cleanText, rejectionCode } from './text';

const loggerCtx = 'AfterHoursThreads';

@Injectable()
export class ThreadService {
  constructor(
    private readonly connection: TransactionalConnection, private readonly membership: MembershipService,
    private readonly mail: MailService, private readonly audit: AuditService,
  ) {}

  // ---------------------------------------------------------------- views

  private async threadViews(ctx: RequestContext, threads: AhThread[], member: AhMember) {
    const ids = threads.map(thread => Number(thread.id));
    const counts = new Map<number, number>();
    if (ids.length) {
      for (const row of await this.connection.getRepository(ctx, AhComment).query(`SELECT "threadId", count(*)::int AS count FROM "ah_comment" WHERE "threadId" = ANY($1) AND "status" = 'VISIBLE' GROUP BY "threadId"`, [ids]) as Array<{ threadId: number; count: number }>) counts.set(Number(row.threadId), row.count);
    }
    return threads.map(thread => ({
      id: thread.id, category: thread.category, city: thread.city, title: thread.title, body: thread.body, status: thread.status, pinned: thread.pinned,
      authorName: thread.author.displayName, mine: Number(thread.authorId) === Number(member.id), commentCount: counts.get(Number(thread.id)) ?? 0,
      lastPostAt: thread.lastPostAt, createdAt: thread.createdAt,
    }));
  }

  private commentView(comment: AhComment, member: AhMember, now: Date) {
    const visible = comment.status === 'VISIBLE';
    const mine = Number(comment.authorId) === Number(member.id);
    return {
      id: comment.id, threadId: comment.threadId, parentId: comment.parentId, authorName: visible ? comment.author.displayName : 'A member', body: visible ? comment.body : null,
      status: comment.status, mine, canEdit: mine && visible && commentEditable(comment.createdAt, now), editedAt: comment.editedAt, createdAt: comment.createdAt,
    };
  }

  private threads(ctx: RequestContext) {
    return this.connection.getRepository(ctx, AhThread).createQueryBuilder('t').innerJoinAndSelect('t.author', 'author');
  }

  // ---------------------------------------------------------------- shop: threads and comments

  async list(ctx: RequestContext, member: AhMember, input: { category?: string | null; city?: string | null; take?: number | null; skip?: number | null }) {
    const query = this.threads(ctx).where('t.status IN (:...visible)', { visible: ['OPEN', 'LOCKED'] });
    if (input.category !== undefined && input.category !== null && input.category !== '') {
      if (!(THREAD_CATEGORIES as readonly string[]).includes(input.category)) return { ...invalid('Unknown category.'), threads: [], total: 0 };
      query.andWhere('t.category = :category', { category: input.category });
    }
    const city = typeof input.city === 'string' ? input.city.trim().slice(0, LIMITS.city.max) : '';
    if (city) query.andWhere('LOWER(t.city) = LOWER(:city)', { city });
    const [threads, total] = await query.orderBy('t.pinned', 'DESC').addOrderBy('t.lastPostAt', 'DESC').addOrderBy('t.id', 'DESC').take(pageSize(input.take, 20, 50)).skip(pageSkip(input.skip)).getManyAndCount();
    return success({ threads: await this.threadViews(ctx, threads, member), total });
  }

  async get(ctx: RequestContext, member: AhMember, idRaw: unknown) {
    const id = toId(idRaw);
    const thread = id ? await this.threads(ctx).where('t.id = :id', { id }).getOne() : null;
    if (!thread || !threadVisibleToMembers(thread.status)) return { ...notFound('That thread'), thread: null };
    return success({ thread: (await this.threadViews(ctx, [thread], member))[0] });
  }

  async comments(ctx: RequestContext, member: AhMember, threadIdRaw: unknown, take: number | null | undefined, skip: number | null | undefined) {
    const threadId = toId(threadIdRaw);
    const thread = threadId ? await this.connection.getRepository(ctx, AhThread).findOne({ where: { id: threadId } }) : null;
    if (!thread || !threadVisibleToMembers(thread.status)) return { ...notFound('That thread'), comments: [], total: 0 };
    const [comments, total] = await this.connection.getRepository(ctx, AhComment).createQueryBuilder('c').innerJoinAndSelect('c.author', 'author')
      .where('c.threadId = :threadId', { threadId }).orderBy('c.createdAt', 'ASC').addOrderBy('c.id', 'ASC').take(pageSize(take, 50, 200)).skip(pageSkip(skip)).getManyAndCount();
    const now = new Date();
    return success({ comments: comments.map(comment => this.commentView(comment, member, now)), total });
  }

  async createThread(ctx: RequestContext, member: AhMember, input: { category: string; city?: string | null; title: string; body: string }) {
    const none = (failure: Failure) => ({ ...failure, thread: null });
    if (!(THREAD_CATEGORIES as readonly string[]).includes(input.category)) return none(invalid('Category must be GENERAL, STYLING, DROPS, EVENTS or CITY.'));
    const category = input.category as ThreadCategory;
    const city = cleanText(input.city ?? '', { label: 'The city', max: LIMITS.city.max, allowEmpty: true });
    if (!city.ok) return none(fail(rejectionCode(city.reason), city.message));
    if (category === 'CITY' && !city.value) return none(invalid('A city thread needs a city.'));
    const title = cleanText(input.title, { label: 'The title', ...LIMITS.threadTitle });
    if (!title.ok) return none(fail(rejectionCode(title.reason), title.message));
    const body = cleanText(input.body, { label: 'The post', ...LIMITS.threadBody, multiline: true });
    if (!body.ok) return none(fail(rejectionCode(body.reason), body.message));
    if (!this.membership.take(member, 'thread')) return none(rateLimited());
    const now = new Date();
    const inserted = await this.connection.getRepository(ctx, AhThread).createQueryBuilder().insert().into(AhThread)
      .values({ authorId: Number(member.id), category, city: city.value || null, title: title.value, body: body.value, status: 'OPEN', pinned: false, lastPostAt: now, createdAt: now, updatedAt: now })
      .returning('id').execute();
    const thread = await this.threads(ctx).where('t.id = :id', { id: (inserted.raw as Array<{ id: number }>)[0].id }).getOneOrFail();
    return success({ thread: (await this.threadViews(ctx, [thread], member))[0] }, 'OK', 'Posted.');
  }

  async postComment(ctx: RequestContext, member: AhMember, threadIdRaw: unknown, parentIdRaw: unknown, bodyRaw: string) {
    const none = (failure: Failure) => ({ ...failure, comment: null });
    const threadId = toId(threadIdRaw);
    const thread = threadId ? await this.threads(ctx).where('t.id = :id', { id: threadId }).setLock('pessimistic_write', undefined, ['t']).getOne() : null;
    if (!thread || !threadVisibleToMembers(thread.status)) return none(notFound('That thread'));
    if (!threadAcceptsComments(thread.status)) return none(fail('THREAD_LOCKED', 'This thread is locked. New replies are closed.'));
    let parent: AhComment | null = null;
    if (parentIdRaw !== undefined && parentIdRaw !== null && parentIdRaw !== '') {
      const parentId = toId(parentIdRaw);
      parent = parentId ? await this.connection.getRepository(ctx, AhComment).findOne({ where: { id: parentId, threadId: Number(thread.id) }, relations: { author: true } }) : null;
      if (!parent || parent.status !== 'VISIBLE') return none(notFound('That comment'));
      if (!replyDepthAllowed(parent)) return none(fail('REPLY_DEPTH', 'You can reply to a comment, but not to a reply.'));
    }
    const body = cleanText(bodyRaw, { label: 'Your comment', ...LIMITS.comment, multiline: true });
    if (!body.ok) return none(fail(rejectionCode(body.reason), body.message));
    if (!this.membership.take(member, 'comment')) return none(rateLimited());

    const comments = this.connection.getRepository(ctx, AhComment);
    const now = new Date();
    const inserted = await comments.createQueryBuilder().insert().into(AhComment)
      .values({ threadId: Number(thread.id), authorId: Number(member.id), parentId: parent ? Number(parent.id) : null, body: body.value, status: 'VISIBLE', createdAt: now, updatedAt: now })
      .returning('id').execute();
    await this.connection.getRepository(ctx, AhThread).update({ id: thread.id }, { lastPostAt: now, updatedAt: now });
    const comment = await comments.findOneOrFail({ where: { id: (inserted.raw as Array<{ id: number }>)[0].id }, relations: { author: true } });
    await this.notifyReply(ctx, member, thread, parent).catch(error => Logger.error(`Reply mail was not queued: ${error instanceof Error ? error.message : 'unknown error'}`, loggerCtx));
    return success({ comment: this.commentView(comment, member, now) }, 'OK', 'Posted.');
  }

  /** The author of the thread (or of the comment replied to) hears about it, once per thread per hour, if they asked to. */
  private async notifyReply(ctx: RequestContext, replier: AhMember, thread: AhThread, parent: AhComment | null): Promise<void> {
    const recipientId = Number(parent ? parent.authorId : thread.authorId);
    if (recipientId === Number(replier.id)) return;
    const recipient = await this.connection.getRepository(ctx, AhMember).findOne({ where: { id: recipientId }, relations: { customer: true } });
    if (!recipient || recipient.status !== 'ACTIVE' || !recipient.notifyReplies || !recipient.customer?.emailAddress) return;
    await this.mail.enqueue(ctx, {
      kind: 'thread-reply', to: recipient.customer.emailAddress, dedupeKey: dedupeKeys.threadReply(thread.id, recipient.id, Date.now()),
      data: { threadId: Number(thread.id), threadTitle: thread.title.slice(0, 140), replierName: replier.displayName.slice(0, 60) },
    });
  }

  async editComment(ctx: RequestContext, member: AhMember, idRaw: unknown, bodyRaw: string) {
    const none = (failure: Failure) => ({ ...failure, comment: null });
    const id = toId(idRaw);
    const comments = this.connection.getRepository(ctx, AhComment);
    const comment = id ? await comments.findOne({ where: { id, authorId: Number(member.id) }, lock: { mode: 'pessimistic_write' } }) : null;
    if (!comment) return none(notFound('That comment'));
    if (comment.status !== 'VISIBLE') return none(fail('INVALID_STATE', 'This comment can no longer be edited.'));
    const now = new Date();
    if (!commentEditable(comment.createdAt, now)) return none(fail('EDIT_WINDOW_CLOSED', 'Comments can be edited for 15 minutes after posting.'));
    const body = cleanText(bodyRaw, { label: 'Your comment', ...LIMITS.comment, multiline: true });
    if (!body.ok) return none(fail(rejectionCode(body.reason), body.message));
    if (!this.membership.take(member, 'comment')) return none(rateLimited());
    await comments.update({ id: comment.id }, { body: body.value, editedAt: now, updatedAt: now });
    return success({ comment: this.commentView(await comments.findOneOrFail({ where: { id: comment.id }, relations: { author: true } }), member, now) }, 'OK', 'Comment updated.');
  }

  async deleteComment(ctx: RequestContext, member: AhMember, idRaw: unknown) {
    const none = (failure: Failure) => ({ ...failure, comment: null });
    const id = toId(idRaw);
    const comments = this.connection.getRepository(ctx, AhComment);
    const comment = id ? await comments.findOne({ where: { id, authorId: Number(member.id) }, lock: { mode: 'pessimistic_write' } }) : null;
    if (!comment) return none(notFound('That comment'));
    if (comment.status !== 'VISIBLE') return none(fail('INVALID_STATE', 'This comment cannot be deleted.'));
    await comments.update({ id: comment.id }, { status: 'DELETED', updatedAt: new Date() });
    return success({ comment: this.commentView(await comments.findOneOrFail({ where: { id: comment.id }, relations: { author: true } }), member, new Date()) }, 'OK', 'Comment deleted.');
  }

  // ---------------------------------------------------------------- reports

  /**
   * Reports serialise per target (the target row is locked first), so three members reporting at the same moment cannot all
   * miss the auto-hide threshold. A reporter can report a given item once, ever.
   */
  async report(ctx: RequestContext, member: AhMember, input: { targetType: string; targetId: unknown; reason: string; detail?: string | null }) {
    if (!(REPORT_TARGETS as readonly string[]).includes(input.targetType)) return invalid('Target must be FIT, THREAD, COMMENT or MEMBER.');
    if (!(REPORT_REASONS as readonly string[]).includes(input.reason)) return invalid('Choose a reason from the list.');
    const detail = cleanText(input.detail ?? '', { label: 'The detail', max: LIMITS.reportDetail.max, multiline: true, allowEmpty: true });
    if (!detail.ok) return fail(rejectionCode(detail.reason), detail.message);
    const targetType = input.targetType as ReportTarget;
    const targetId = toId(input.targetId);
    if (!targetId) return notFound('That item');

    // Locate the target, lock it, and check that the reporter may see it and does not own it.
    let ownerId: number | null = null;
    if (targetType === 'THREAD') {
      const thread = await this.connection.getRepository(ctx, AhThread).createQueryBuilder('t').where('t.id = :id', { id: targetId }).setLock('pessimistic_write').getOne();
      if (!thread || !threadVisibleToMembers(thread.status)) return notFound('That thread');
      ownerId = Number(thread.authorId);
    } else if (targetType === 'COMMENT') {
      const comment = await this.connection.getRepository(ctx, AhComment).createQueryBuilder('c').where('c.id = :id', { id: targetId }).setLock('pessimistic_write').getOne();
      if (!comment || comment.status !== 'VISIBLE') return notFound('That comment');
      ownerId = Number(comment.authorId);
    } else if (targetType === 'FIT') {
      const fit = await this.connection.getRepository(ctx, AhFitPost).createQueryBuilder('f').where('f.id = :id', { id: targetId }).setLock('pessimistic_write').getOne();
      if (!fit || fit.status !== 'APPROVED') return notFound('That photo');
      ownerId = Number(fit.memberId);
    } else {
      const other = await this.connection.getRepository(ctx, AhMember).createQueryBuilder('m').where('m.id = :id', { id: targetId }).setLock('pessimistic_write').getOne();
      if (!other || other.status !== 'ACTIVE') return notFound('That member');
      ownerId = Number(other.id);
    }
    if (ownerId === Number(member.id)) return fail('OWN_CONTENT', 'You cannot report your own content.');
    if (!this.membership.take(member, 'report')) return rateLimited();

    const reports = this.connection.getRepository(ctx, AhReport);
    const now = new Date();
    const inserted = await reports.createQueryBuilder().insert().into(AhReport)
      .values({ reporterId: Number(member.id), targetType, targetId, reason: input.reason as ReportReason, detail: detail.value || null, status: 'OPEN', createdAt: now, updatedAt: now })
      .orIgnore().returning('id').execute();
    if (!(inserted.raw as Array<{ id: number }>)[0]?.id) return fail('ALREADY_REPORTED', 'You have already reported this. Thank you, the team will look at it.');

    if (autoHidable(targetType)) {
      const reporters = await reports.createQueryBuilder('r').select('COUNT(DISTINCT r.reporterId)', 'count')
        .where('r.targetType = :targetType AND r.targetId = :targetId AND r.status = :open', { targetType, targetId, open: 'OPEN' }).getRawOne<{ count: string }>();
      const distinct = Number(reporters?.count ?? 0);
      if (shouldAutoHide(distinct)) {
        const hidden = targetType === 'THREAD'
          ? await this.connection.getRepository(ctx, AhThread).createQueryBuilder().update().set({ status: 'HIDDEN', updatedAt: now }).where('"id" = :id AND "status" IN (\'OPEN\', \'LOCKED\')', { id: targetId }).execute()
          : await this.connection.getRepository(ctx, AhComment).createQueryBuilder().update().set({ status: 'HIDDEN', updatedAt: now }).where('"id" = :id AND "status" = \'VISIBLE\'', { id: targetId }).execute();
        if (hidden.affected) await this.audit.record(ctx, systemActor, 'AUTO_HIDE', { type: targetType, id: targetId }, { distinctOpenReporters: distinct, threshold: 3 });
      }
    }
    return success({}, 'OK', 'Thank you. The team will look at this.');
  }
}
