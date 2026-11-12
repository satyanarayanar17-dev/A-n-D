import { Injectable } from '@nestjs/common';
import { RequestContext, TransactionalConnection } from '@vendure/core';
import { AuditService, staffActor } from './audit.service';
import { AhIdea, AhMember } from './entities';
import { MediaService } from './media.service';
import { MembershipService } from './membership.service';
import { fail, Failure, invalid, notFound, rateLimited, success, toId } from './results';
import { can, canReviewIdea, canWithdrawIdea, IDEA_KINDS, IDEA_STATUSES, IdeaKind, IdeaStatus, LIMITS, levelNeededFor } from './rules';
import { cleanText, rejectionCode } from './text';

export const mediaUrl = (key: string, thumb = false) => `/community/media/${key}${thumb ? '?size=thumb' : ''}`;

@Injectable()
export class IdeaService {
  constructor(
    private readonly connection: TransactionalConnection, private readonly membership: MembershipService,
    private readonly media: MediaService, private readonly audit: AuditService,
  ) {}

  private view(idea: AhIdea) {
    const key = idea.media?.storageKey ?? null;
    return {
      id: idea.id, kind: idea.kind, title: idea.title, body: idea.body, status: idea.status, staffNote: idea.staffNote,
      mediaId: key, mediaUrl: key ? mediaUrl(key) : null, createdAt: idea.createdAt, updatedAt: idea.updatedAt,
    };
  }

  async mine(ctx: RequestContext, member: AhMember) {
    const ideas = await this.connection.getRepository(ctx, AhIdea).createQueryBuilder('i').leftJoinAndSelect('i.media', 'media')
      .where('i.memberId = :id', { id: member.id }).orderBy('i.createdAt', 'DESC').addOrderBy('i.id', 'DESC').limit(100).getMany();
    return success({ ideas: ideas.map(idea => this.view(idea)) });
  }

  async submit(ctx: RequestContext, member: AhMember, input: { kind: string; title: string; body: string; mediaId?: string | null }) {
    const none = (failure: Failure) => ({ ...failure, idea: null });
    if (!(IDEA_KINDS as readonly string[]).includes(input.kind)) return none(invalid('Kind must be IDEA or CREATIVE.'));
    const kind = input.kind as IdeaKind;
    if (kind === 'CREATIVE' && !can(member.level, 'SUBMIT_CREATIVE')) return none(fail('LEVEL_TOO_LOW', `Creative submissions need the ${levelNeededFor('SUBMIT_CREATIVE')} level.`));
    const title = cleanText(input.title, { label: 'The title', ...LIMITS.ideaTitle });
    if (!title.ok) return none(fail(rejectionCode(title.reason), title.message));
    const body = cleanText(input.body, { label: 'The description', ...LIMITS.ideaBody, multiline: true });
    if (!body.ok) return none(fail(rejectionCode(body.reason), body.message));
    const hasMedia = input.mediaId !== undefined && input.mediaId !== null && input.mediaId !== '';
    if (hasMedia && !(await this.media.usable(ctx, member, input.mediaId, 'IDEA'))) return none(fail('MEDIA_NOT_FOUND', 'That image could not be found. Upload it again.'));
    if (!this.membership.take(member, 'idea')) return none(rateLimited());

    let mediaRowId: number | null = null;
    if (hasMedia) {
      const media = await this.media.claim(ctx, member, input.mediaId, 'IDEA');
      if (!media) return none(fail('MEDIA_NOT_FOUND', 'That image could not be found. Upload it again.'));
      mediaRowId = Number(media.id);
    }
    const now = new Date();
    const inserted = await this.connection.getRepository(ctx, AhIdea).createQueryBuilder().insert().into(AhIdea)
      .values({ memberId: Number(member.id), kind, title: title.value, body: body.value, mediaId: mediaRowId, status: 'SUBMITTED', createdAt: now, updatedAt: now })
      .returning('id').execute();
    const idea = await this.connection.getRepository(ctx, AhIdea).findOneOrFail({ where: { id: (inserted.raw as Array<{ id: number }>)[0].id }, relations: { media: true } });
    return success({ idea: this.view(idea) }, 'OK', 'Thanks. Your idea is with the team.');
  }

  async withdraw(ctx: RequestContext, member: AhMember, idRaw: unknown) {
    const none = (failure: Failure) => ({ ...failure, idea: null });
    const id = toId(idRaw);
    if (!id) return none(notFound('That idea'));
    const ideas = this.connection.getRepository(ctx, AhIdea);
    const idea = await ideas.findOne({ where: { id, memberId: Number(member.id) }, lock: { mode: 'pessimistic_write' } });
    if (!idea) return none(notFound('That idea'));
    if (!canWithdrawIdea(idea.status)) return none(fail('INVALID_STATE', 'This idea has already been decided and cannot be withdrawn.'));
    await ideas.update({ id }, { status: 'WITHDRAWN', updatedAt: new Date() });
    if (idea.mediaId) await this.media.setStatus(ctx, idea.mediaId, 'REMOVED');
    return success({ idea: this.view(await ideas.findOneOrFail({ where: { id }, relations: { media: true } })) }, 'OK', 'Idea withdrawn.');
  }

  // ---------------------------------------------------------------- admin

  async adminList(ctx: RequestContext, status: string | null | undefined, take: number | null | undefined, skip: number | null | undefined) {
    const query = this.connection.getRepository(ctx, AhIdea).createQueryBuilder('i').innerJoinAndSelect('i.member', 'member').leftJoinAndSelect('i.media', 'media');
    if (status && (IDEA_STATUSES as readonly string[]).includes(status)) query.andWhere('i.status = :status', { status });
    const [items, totalItems] = await query.orderBy('i.createdAt', 'DESC').addOrderBy('i.id', 'DESC').take(Math.min(Math.max(take ?? 25, 1), 100)).skip(Math.max(skip ?? 0, 0)).getManyAndCount();
    return {
      totalItems,
      items: items.map(idea => ({
        id: idea.id, memberId: idea.memberId, memberName: idea.member.displayName, kind: idea.kind, title: idea.title, body: idea.body, status: idea.status,
        staffNote: idea.staffNote, mediaId: idea.media?.storageKey ?? null, createdAt: idea.createdAt, updatedAt: idea.updatedAt,
      })),
    };
  }

  async review(ctx: RequestContext, idRaw: unknown, status: string, staffNote: string | null | undefined) {
    const id = toId(idRaw);
    if (!id) return notFound('That idea');
    if (!(IDEA_STATUSES as readonly string[]).includes(status)) return invalid('Unknown status.');
    const note = cleanText(staffNote ?? '', { label: 'The note', max: LIMITS.staffNote.max, multiline: true, allowEmpty: true });
    if (!note.ok) return invalid(note.message);
    const ideas = this.connection.getRepository(ctx, AhIdea);
    const idea = await ideas.findOne({ where: { id }, lock: { mode: 'pessimistic_write' } });
    if (!idea) return notFound('That idea');
    if (!canReviewIdea(idea.status, status as IdeaStatus)) return fail('INVALID_STATE', `An idea that is ${idea.status.toLowerCase().replace('_', ' ')} cannot become ${status.toLowerCase().replace('_', ' ')}.`);
    await ideas.update({ id }, { status: status as IdeaStatus, staffNote: note.value || null, updatedAt: new Date() });
    if (idea.mediaId && status === 'DECLINED') await this.media.setStatus(ctx, idea.mediaId, 'REMOVED');
    await this.audit.record(ctx, staffActor(ctx), 'IDEA_REVIEWED', { type: 'IDEA', id }, { from: idea.status, to: status });
    return success({}, 'OK', 'Idea updated.');
  }
}
