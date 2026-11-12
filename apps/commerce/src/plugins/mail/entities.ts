import { DeepPartial, VendureEntity } from '@vendure/core';
import { Check, Column, Entity, Index, Unique } from 'typeorm';

export type MailOutboxStatus = 'QUEUED' | 'SENDING' | 'SENT' | 'FAILED';

/**
 * Durable mail queue. A row is written in the caller's transaction (so a rolled-back action sends nothing),
 * delivered by a worker job, and re-queued by a sweep if its job was lost. The dedupe key makes every
 * trigger idempotent: replaying a payment or a webhook cannot produce a second mail.
 */
@Entity('mail_outbox')
@Unique('mail_outbox_dedupeKey_unique', ['dedupeKey'])
@Index('mail_outbox_status_queued_idx', ['status', 'lastQueuedAt'])
@Check('mail_outbox_status_check', `"status" IN ('QUEUED', 'SENDING', 'SENT', 'FAILED')`)
export class MailOutbox extends VendureEntity {
  constructor(input?: DeepPartial<MailOutbox>) { super(input); }
  @Column({ length: 40 }) kind: string;
  @Column({ length: 254 }) recipient: string;
  @Column({ length: 200 }) dedupeKey: string;
  /** Snapshot used to render the mail. Token-bearing kinds are scrubbed to `{ scrubbed: true }` after sending. */
  @Column({ type: 'jsonb' }) data: Record<string, unknown>;
  @Column({ length: 10, default: 'QUEUED' }) status: MailOutboxStatus;
  @Column({ type: 'integer', default: 0 }) attempts: number;
  @Column({ type: 'varchar', length: 300, nullable: true }) lastError: string | null;
  @Column({ type: 'timestamp', default: () => 'now()' }) lastQueuedAt: Date;
  @Column({ type: 'timestamp', nullable: true }) sentAt: Date | null;
}

export type MarketingKind = 'NEWSLETTER' | 'DROP_NOTIFY';
export type MarketingStatus = 'PENDING' | 'CONFIRMED' | 'UNSUBSCRIBED';

/** Newsletter and drop-notify consent, double opt-in. The raw IP is never stored, only an HMAC of it. */
@Entity('marketing_subscription')
@Unique('marketing_subscription_email_kind_topic_unique', ['email', 'kind', 'topic'])
@Unique('marketing_subscription_confirmTokenHash_unique', ['confirmTokenHash'])
@Check('marketing_subscription_kind_check', `"kind" IN ('NEWSLETTER', 'DROP_NOTIFY')`)
@Check('marketing_subscription_status_check', `"status" IN ('PENDING', 'CONFIRMED', 'UNSUBSCRIBED')`)
export class MarketingSubscription extends VendureEntity {
  constructor(input?: DeepPartial<MarketingSubscription>) { super(input); }
  /** Normalised: trimmed, NFKC, lowercase. */
  @Column({ length: 254 }) email: string;
  @Column({ length: 16 }) kind: MarketingKind;
  /** Drop slug for DROP_NOTIFY (regex-validated, never trusted as a reference); empty for NEWSLETTER. */
  @Column({ length: 64, default: '' }) topic: string;
  @Column({ length: 12, default: 'PENDING' }) status: MarketingStatus;
  @Column({ type: 'varchar', length: 64, nullable: true }) confirmTokenHash: string | null;
  @Column({ type: 'timestamp', nullable: true }) confirmTokenExpiresAt: Date | null;
  @Column({ length: 24 }) consentVersion: string;
  @Column({ type: 'timestamp' }) consentAt: Date;
  @Column({ type: 'timestamp', nullable: true }) confirmedAt: Date | null;
  @Column({ type: 'timestamp', nullable: true }) unsubscribedAt: Date | null;
  @Column({ length: 40 }) source: string;
  @Column({ type: 'varchar', length: 64, nullable: true }) ipHash: string | null;
}
