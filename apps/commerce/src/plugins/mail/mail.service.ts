import { Inject, Injectable, OnModuleInit } from '@nestjs/common';
import { JobQueue, JobQueueService, Logger, RequestContext, TransactionalConnection } from '@vendure/core';
import { assertLocalDevelopment, readEnvironment } from '../../environment';
import { isPlausibleEmail, normalizeEmail } from '../local-workflows/guest-rules';
import { MailOutbox } from './entities';
import { MAX_DEDUPE_KEY_LENGTH } from './mail-keys';
import { LocalFileTransport, MailTransport, messageIdFor } from './mail-transport';
import { MAIL_KINDS, MailKind, renderMail, TOKEN_BEARING_KINDS } from './templates';

export const MAIL_TRANSPORT = Symbol('AD_MAIL_TRANSPORT');
export function createMailTransport(name: string): MailTransport {
  // MAIL_TRANSPORT accepts only local-file (see environment.ts); a provider needs a gate review first.
  if (name !== 'local-file') throw new Error('Only the local-file mail transport exists.');
  return new LocalFileTransport();
}

const QUEUE_NAME = 'send-mail';
const loggerCtx = 'MailService';
/** Quick job retries (1 s apart) plus the sweep's slower re-queues must not exceed this many sends. */
export const MAX_SEND_ATTEMPTS = 8;
export const STUCK_QUEUED_MS = 2 * 60_000;
export const STUCK_SENDING_MS = 5 * 60_000;

export type EnqueueInput = { kind: MailKind; to: string; data: Record<string, unknown>; dedupeKey: string };
export type EnqueueResult = { queued: boolean; outboxId: number | null };

/**
 * Durable transactional mail. `enqueue` writes the outbox row and the job record in the CALLER's transaction,
 * so a rolled-back action sends nothing and a committed one cannot lose its mail. A worker job delivers it;
 * a sweep re-queues rows whose job was lost. The UNIQUE dedupe key makes every trigger idempotent.
 * (The job is added with `{ ctx }` instead of a post-commit event: same guarantee, one fewer moving part.)
 */
@Injectable()
export class MailService implements OnModuleInit {
  private queue!: JobQueue<{ outboxId: number }>;

  constructor(
    private readonly connection: TransactionalConnection,
    private readonly jobs: JobQueueService,
    @Inject(MAIL_TRANSPORT) private readonly transport: MailTransport,
  ) {}

  async onModuleInit() {
    this.queue = await this.jobs.createQueue({ name: QUEUE_NAME, process: async job => { await this.deliver(job.data.outboxId); } });
  }

  async enqueue(ctx: RequestContext, input: EnqueueInput): Promise<EnqueueResult> {
    assertLocalDevelopment('Mail queue');
    if (!MAIL_KINDS.includes(input.kind)) throw new Error('Unknown mail kind.');
    const recipient = String(input.to ?? '').trim();
    if (!isPlausibleEmail(normalizeEmail(recipient))) throw new Error('A valid recipient address is required.');
    if (!input.dedupeKey || input.dedupeKey.length > MAX_DEDUPE_KEY_LENGTH) throw new Error('A dedupe key of 1-200 characters is required.');
    const now = new Date();
    const inserted = await this.connection.getRepository(ctx, MailOutbox).createQueryBuilder().insert().into(MailOutbox)
      .values({ kind: input.kind, recipient, dedupeKey: input.dedupeKey, data: input.data as never, status: 'QUEUED', attempts: 0, lastQueuedAt: now, createdAt: now, updatedAt: now })
      .orIgnore().returning('id').execute();
    const outboxId = (inserted.raw as Array<{ id: number }>)[0]?.id;
    if (!outboxId) return { queued: false, outboxId: null }; // The same mail was already queued: nothing to do.
    await this.queue.add({ outboxId }, { retries: 5, ctx });
    return { queued: true, outboxId };
  }

  /** The `send-mail` job. Idempotent: only a QUEUED row can be claimed, so a duplicate job is a no-op. */
  async deliver(outboxId: number): Promise<{ status: string }> {
    assertLocalDevelopment('Mail delivery');
    const repository = this.connection.rawConnection.getRepository(MailOutbox);
    const claimed = await repository.createQueryBuilder().update().set({ status: 'SENDING', attempts: () => '"attempts" + 1', updatedAt: new Date() })
      .where('"id" = :outboxId AND "status" = :queued', { outboxId, queued: 'QUEUED' }).returning('*').execute();
    const row = (claimed.raw as MailOutbox[])[0];
    if (!row) return { status: 'skipped' };
    let message;
    try {
      const env = readEnvironment();
      const rendered = renderMail(row.kind as MailKind, row.recipient, row.data, { shopOrigin: env.shopOrigin, cookieSecret: env.cookieSecret });
      message = {
        id: messageIdFor(row.dedupeKey), createdAt: new Date(row.createdAt).toISOString(), kind: row.kind, recipient: row.recipient,
        subject: rendered.subject, text: rendered.text, html: rendered.html, url: rendered.url, headers: rendered.headers,
      };
    } catch (error) {
      // Malformed data never becomes valid by retrying.
      await repository.update({ id: row.id }, { status: 'FAILED', lastError: this.reason(error), updatedAt: new Date() });
      Logger.error(`Mail ${row.id} (${row.kind}) could not be rendered: ${this.reason(error)}`, loggerCtx);
      return { status: 'failed' };
    }
    try {
      await this.transport.send(message);
    } catch (error) {
      const exhausted = row.attempts >= MAX_SEND_ATTEMPTS;
      await repository.update({ id: row.id }, { status: exhausted ? 'FAILED' : 'QUEUED', lastError: this.reason(error), lastQueuedAt: new Date(), updatedAt: new Date() });
      Logger.error(`Mail ${row.id} (${row.kind}) was not delivered (attempt ${row.attempts}): ${this.reason(error)}`, loggerCtx);
      if (exhausted) return { status: 'failed' };
      throw error; // let the job queue retry quickly; the sweep re-queues later if those retries run out
    }
    const scrub = TOKEN_BEARING_KINDS.has(row.kind as MailKind);
    await repository.update({ id: row.id }, { status: 'SENT', sentAt: new Date(), lastError: null, updatedAt: new Date(), ...(scrub ? { data: { scrubbed: true } } : {}) });
    return { status: 'sent' };
  }

  /** Scheduled task: recover rows whose job was lost (crash between commit and polling, a stopped worker). */
  async sweep(): Promise<{ requeued: number; failed: number; released: number }> {
    assertLocalDevelopment('Mail queue sweep');
    const repository = this.connection.rawConnection.getRepository(MailOutbox);
    const now = Date.now();
    const released = await repository.createQueryBuilder().update().set({ status: 'QUEUED', updatedAt: new Date(now) })
      .where('"status" = :sending AND "updatedAt" < :cutoff', { sending: 'SENDING', cutoff: new Date(now - STUCK_SENDING_MS) }).execute();
    const stuck = await repository.createQueryBuilder('mail')
      .where('mail.status = :queued AND mail.lastQueuedAt < :cutoff', { queued: 'QUEUED', cutoff: new Date(now - STUCK_QUEUED_MS) })
      .orderBy('mail.lastQueuedAt', 'ASC').limit(100).getMany();
    let requeued = 0;
    let failed = 0;
    for (const row of stuck) {
      if (row.attempts >= MAX_SEND_ATTEMPTS) {
        await repository.update({ id: row.id }, { status: 'FAILED', updatedAt: new Date() });
        failed++;
        continue;
      }
      await repository.update({ id: row.id }, { lastQueuedAt: new Date(), updatedAt: new Date() });
      await this.queue.add({ outboxId: Number(row.id) }, { retries: 5 });
      requeued++;
    }
    return { requeued, failed, released: released.affected ?? 0 };
  }

  private reason(error: unknown): string {
    return (error instanceof Error ? error.message : 'Unknown error').replace(/\s+/g, ' ').slice(0, 280);
  }
}
