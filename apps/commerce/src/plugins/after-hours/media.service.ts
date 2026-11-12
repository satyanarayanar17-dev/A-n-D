import { Injectable } from '@nestjs/common';
import { Logger, RequestContext, TransactionalConnection } from '@vendure/core';
import { randomUUID } from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { assertLocalDevelopment, commerceDirectory } from '../../environment';
import { AuditService, staffActor, systemActor } from './audit.service';
import { AhMedia, AhMember } from './entities';
import { CommunityLimits } from './limits.service';
import { moderationPreview, processUpload } from './media-processing';
import {
  isMediaId, isMediaPurpose, MAX_CONCURRENT_PROCESSING, MAX_PENDING_PER_MEMBER, MEDIA_REJECTION_MESSAGES, MediaPurpose, MediaRejection, ORPHAN_AFTER_MS, sniffImage,
} from './media-rules';
import { MembershipService } from './membership.service';
import { RATE_LIMITED_MESSAGE } from './results';
import { Capability } from './rules';

export const UPLOAD_DIRECTORY = path.join(commerceDirectory, 'private/uploads');
const loggerCtx = 'AfterHoursMedia';

export type RestResult = { status: number; body: Record<string, unknown> };
export type ServedMedia = { status: 200; bytes: Buffer } | { status: 404 };

const errorBody = (code: string, message: string) => ({ ok: false, code, message });

@Injectable()
export class MediaService {
  constructor(
    private readonly connection: TransactionalConnection,
    private readonly membership: MembershipService,
    private readonly limits: CommunityLimits,
    private readonly audit: AuditService,
  ) {}

  private fileFor(key: string, thumb = false) { return path.join(UPLOAD_DIRECTORY, thumb ? `${key}-thumb` : key); }

  private async remove(key: string): Promise<void> {
    await Promise.all([this.fileFor(key), this.fileFor(key, true)].map(file => fs.unlink(file).catch(() => undefined)));
  }

  // ---------------------------------------------------------------- REST: upload

  /** `POST /community/uploads`. Everything that can be refused is refused before the image is decoded. */
  async upload(ctx: RequestContext, input: { purpose: unknown; file: { buffer: Buffer; size: number } | undefined; extraFiles?: boolean }): Promise<RestResult> {
    assertLocalDevelopment('Community upload');
    const purpose = typeof input.purpose === 'string' ? input.purpose.trim().toUpperCase() : '';
    if (!isMediaPurpose(purpose)) return { status: 400, body: errorBody('INVALID_INPUT', 'purpose must be FIT or IDEA.') };
    const capability: Capability = purpose === 'FIT' ? 'SUBMIT_FIT' : 'SUBMIT_IDEA';
    const gate = await this.membership.gate(ctx, capability);
    if (!gate.ok) return { status: 403, body: errorBody(gate.failure.code, gate.failure.message) };
    const { member } = gate;
    if (!input.file || !input.file.buffer?.length) return { status: 400, body: errorBody('NO_FILE', MEDIA_REJECTION_MESSAGES.NO_FILE) };
    // Judged by the bytes alone, before it costs an upload from the member's allowance.
    if (!sniffImage(input.file.buffer)) return { status: 415, body: errorBody('UNSUPPORTED_TYPE', MEDIA_REJECTION_MESSAGES.UNSUPPORTED_TYPE) };

    const repository = this.connection.getRepository(ctx, AhMedia);
    if (await repository.count({ where: { ownerMemberId: Number(member.id), status: 'PENDING_REVIEW' } }) >= MAX_PENDING_PER_MEMBER) {
      return { status: 429, body: errorBody('RATE_LIMITED', `You already have ${MAX_PENDING_PER_MEMBER} images waiting for review. Wait for a decision before uploading more.`) };
    }
    if (!this.membership.take(member, 'upload')) return { status: 429, body: errorBody('RATE_LIMITED', RATE_LIMITED_MESSAGE) };
    if (this.limits.processing >= MAX_CONCURRENT_PROCESSING) return { status: 503, body: errorBody('BUSY', 'The server is busy processing other images. Try again in a moment.') };

    this.limits.processing++;
    let processed;
    try { processed = await processUpload(input.file.buffer); } finally { this.limits.processing--; }
    if (!processed.ok) {
      const code: MediaRejection = processed.code;
      return { status: code === 'UNSUPPORTED_TYPE' ? 415 : 400, body: errorBody(code, MEDIA_REJECTION_MESSAGES[code]) };
    }

    const key = randomUUID();
    await fs.mkdir(UPLOAD_DIRECTORY, { recursive: true, mode: 0o700 });
    try {
      await fs.writeFile(this.fileFor(key), processed.image.image, { flag: 'wx', mode: 0o600 });
      await fs.writeFile(this.fileFor(key, true), processed.image.thumb, { flag: 'wx', mode: 0o600 });
      const now = new Date();
      await repository.insert({
        ownerMemberId: Number(member.id), purpose, status: 'PENDING_REVIEW', storageKey: key, sha256: processed.image.sha256,
        width: processed.image.width, height: processed.image.height, bytes: processed.image.image.length, attachedAt: null, createdAt: now, updatedAt: now,
      });
    } catch (error) {
      await this.remove(key);
      Logger.error(`Upload could not be stored: ${error instanceof Error ? error.message : 'unknown error'}`, loggerCtx);
      return { status: 500, body: errorBody('STORAGE_FAILED', 'The image could not be saved. Please try again.') };
    }
    return { status: 201, body: { ok: true, code: 'OK', media: { id: key, purpose, status: 'PENDING_REVIEW', width: processed.image.width, height: processed.image.height, bytes: processed.image.image.length } } };
  }

  // ---------------------------------------------------------------- REST: serve

  /** `GET /community/media/:id`. Approved media to active members, any state to the owner; everyone else (and every unknown id) is 404. */
  async serve(ctx: RequestContext, id: string, thumb: boolean): Promise<ServedMedia> {
    if (!isMediaId(id)) return { status: 404 };
    const gate = await this.membership.gate(ctx);
    if (!gate.ok) return { status: 404 };
    const media = await this.connection.getRepository(ctx, AhMedia).findOne({ where: { storageKey: id } });
    if (!media) return { status: 404 };
    const owner = Number(media.ownerMemberId) === Number(gate.member.id);
    if (!(media.status === 'APPROVED' || (owner && media.status === 'PENDING_REVIEW'))) return { status: 404 };
    try { return { status: 200, bytes: await fs.readFile(this.fileFor(id, thumb)) }; } catch { return { status: 404 }; }
  }

  // ---------------------------------------------------------------- attaching and moderating

  /** Read-only check that an upload is the member's own, unattached and correctly purposed (so a refusal never costs a rate-limit use). */
  async usable(ctx: RequestContext, member: AhMember, mediaId: unknown, purpose: MediaPurpose): Promise<boolean> {
    if (!isMediaId(mediaId)) return false;
    const media = await this.connection.getRepository(ctx, AhMedia).findOne({ where: { storageKey: mediaId } });
    return !!media && Number(media.ownerMemberId) === Number(member.id) && media.purpose === purpose && media.attachedAt === null && media.status === 'PENDING_REVIEW';
  }

  /** A member's own, unattached, correctly purposed upload, locked for attaching. Returns null for anything else. */
  async claim(ctx: RequestContext, member: AhMember, mediaId: unknown, purpose: MediaPurpose): Promise<AhMedia | null> {
    if (!isMediaId(mediaId)) return null;
    const media = await this.connection.getRepository(ctx, AhMedia).createQueryBuilder('m')
      .where('m.storageKey = :key', { key: mediaId }).setLock('pessimistic_write').getOne();
    if (!media || Number(media.ownerMemberId) !== Number(member.id) || media.purpose !== purpose || media.attachedAt !== null || media.status !== 'PENDING_REVIEW') return null;
    await this.connection.getRepository(ctx, AhMedia).update({ id: media.id }, { attachedAt: new Date(), updatedAt: new Date() });
    return media;
  }

  /** Records a decision on an image. Rejected and removed images lose their bytes at once; the row stays for the audit trail. */
  async setStatus(ctx: RequestContext, mediaRowId: number | string, status: AhMedia['status']): Promise<void> {
    const repository = this.connection.getRepository(ctx, AhMedia);
    const media = await repository.findOne({ where: { id: mediaRowId } });
    if (!media) return;
    await repository.update({ id: media.id }, { status, updatedAt: new Date() });
    if (status === 'REJECTED' || status === 'REMOVED') await this.remove(media.storageKey);
  }

  /** Staff preview: at most 800 px as a data URL. There is no staff image route, so nothing here can be hot-linked. */
  async moderationMedia(ctx: RequestContext, key: string) {
    if (!isMediaId(key)) return null;
    const media = await this.connection.getRepository(ctx, AhMedia).findOne({ where: { storageKey: key } });
    if (!media || (media.status !== 'PENDING_REVIEW' && media.status !== 'APPROVED')) return null;
    let stored: Buffer;
    try { stored = await fs.readFile(this.fileFor(key)); } catch { return null; }
    const preview = await moderationPreview(stored);
    await this.audit.record(ctx, staffActor(ctx), 'MEDIA_VIEWED', { type: 'MEDIA', id: Number(media.id) }, { mediaId: key });
    return { mediaId: key, status: media.status, width: preview.width, height: preview.height, bytes: preview.bytes, dataUrl: preview.dataUrl };
  }

  // ---------------------------------------------------------------- sweep

  /** Unattached uploads older than 24 hours: bytes and rows go. Also removes stray bytes of images already rejected or removed. */
  async sweepOrphans(ctx: RequestContext): Promise<{ orphans: number; stray: number }> {
    assertLocalDevelopment('Community media sweep');
    const repository = this.connection.getRepository(ctx, AhMedia);
    const cutoff = new Date(Date.now() - ORPHAN_AFTER_MS);
    const orphans = await repository.createQueryBuilder('m').where('m.attachedAt IS NULL AND m.createdAt < :cutoff', { cutoff }).limit(500).getMany();
    let deleted = 0;
    for (const media of orphans) {
      // Conditional on still being unattached: a fit or idea that took the image a moment ago keeps it.
      const result = await repository.createQueryBuilder().delete().where('"id" = :id AND "attachedAt" IS NULL', { id: media.id }).execute();
      if (result.affected) { await this.remove(media.storageKey); deleted++; }
    }
    if (deleted) await this.audit.record(ctx, systemActor, 'MEDIA_SWEEP', null, { deleted });
    const gone = await repository.createQueryBuilder('m').where('m.status IN (:...states) AND m.updatedAt < :cutoff', { states: ['REJECTED', 'REMOVED'], cutoff }).limit(500).getMany();
    let stray = 0;
    for (const media of gone) {
      const existed = await fs.access(this.fileFor(media.storageKey)).then(() => true, () => false);
      if (existed) { await this.remove(media.storageKey); stray++; }
    }
    return { orphans: deleted, stray };
  }
}
