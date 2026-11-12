import { Customer, DeepPartial, Order, User, VendureEntity } from '@vendure/core';
import { Check, Column, Entity, Index, JoinColumn, ManyToOne, Unique } from 'typeorm';
import type { CommentStatus, EventKind, EventStatus, FitStatus, IdeaKind, IdeaStatus, Level, MemberStatus, PollOptionRefType, PollStatus, ReportReason, ReportStatus, ReportTarget, ResultsVisibility, RsvpStatus, Side, ThreadCategory, ThreadStatus } from './rules';
import type { MediaPurpose, MediaStatus } from './media-rules';

// All tables are prefixed ah_ and created ONLY by migration 1793470000000-after-hours.ts (raw SQL). `npm run db:check-drift`
// proves these entities and that migration agree, so every column, default, constraint and foreign key below is mirrored there.

export type InvitationStatus = 'PENDING' | 'ACCEPTED' | 'EXPIRED' | 'REVOKED';

@Entity('ah_member')
@Unique('ah_member_customerId_unique', ['customerId'])
@Unique('ah_member_displayKey_unique', ['displayKey'])
@Check('ah_member_level_check', `"level" IN ('MEMBER', 'INSIDER', 'CREATOR', 'CITY_HOST')`)
@Check('ah_member_status_check', `"status" IN ('ACTIVE', 'SUSPENDED', 'LEFT')`)
@Check('ah_member_side_check', `"side" IS NULL OR "side" IN ('angels', 'demons')`)
export class AhMember extends VendureEntity {
  constructor(input?: DeepPartial<AhMember>) { super(input); }
  @Column() customerId: number;
  @ManyToOne(() => Customer, { nullable: false, onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'customerId', foreignKeyConstraintName: 'ah_member_customerId_fkey' }) customer: Customer;
  @Column({ type: 'varchar', length: 12, default: 'MEMBER' }) level: Level;
  @Column({ type: 'varchar', length: 10, default: 'ACTIVE' }) status: MemberStatus;
  @Column({ type: 'varchar', length: 30 }) displayName: string;
  /** NFKC, lowercased letters and digits only: "Maya L." and "maya l" are one name. */
  @Column({ type: 'varchar', length: 120 }) displayKey: string;
  @Column({ type: 'varchar', length: 6, nullable: true }) side: Side | null;
  @Column({ type: 'varchar', length: 60, nullable: true }) city: string | null;
  @Column({ type: 'varchar', length: 280, nullable: true }) bio: string | null;
  @Column({ type: 'integer', nullable: true }) firstOrderId: number | null;
  @ManyToOne(() => Order, { nullable: true, onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'firstOrderId', foreignKeyConstraintName: 'ah_member_firstOrderId_fkey' }) firstOrder: Order | null;
  @Column({ default: true }) notifyReplies: boolean;
  @Column({ type: 'timestamp', nullable: true }) conductAcceptedAt: Date | null;
  @Column({ type: 'timestamp', nullable: true }) suspendedAt: Date | null;
  @Column({ type: 'varchar', length: 300, nullable: true }) suspendedReason: string | null;
  @Column({ type: 'integer', nullable: true }) suspendedByUserId: number | null;
}

@Entity('ah_invitation')
@Unique('ah_invitation_customerId_unique', ['customerId'])
@Unique('ah_invitation_tokenHash_unique', ['tokenHash'])
@Check('ah_invitation_status_check', `"status" IN ('PENDING', 'ACCEPTED', 'EXPIRED', 'REVOKED')`)
export class AhInvitation extends VendureEntity {
  constructor(input?: DeepPartial<AhInvitation>) { super(input); }
  @Column() customerId: number;
  @ManyToOne(() => Customer, { nullable: false, onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'customerId', foreignKeyConstraintName: 'ah_invitation_customerId_fkey' }) customer: Customer;
  @Column() orderId: number;
  @ManyToOne(() => Order, { nullable: false, onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'orderId', foreignKeyConstraintName: 'ah_invitation_orderId_fkey' }) order: Order;
  @Column({ type: 'varchar', length: 254 }) email: string;
  /** SHA-256 of the random token in the mail link. The token itself is never stored. */
  @Column({ type: 'varchar', length: 64 }) tokenHash: string;
  @Column({ type: 'varchar', length: 10, default: 'PENDING' }) status: InvitationStatus;
  @Column({ type: 'timestamp' }) expiresAt: Date;
  @Column({ type: 'timestamp', nullable: true }) acceptedAt: Date | null;
}

@Entity('ah_poll')
@Unique('ah_poll_slug_unique', ['slug'])
@Check('ah_poll_status_check', `"status" IN ('DRAFT', 'OPEN', 'CLOSED', 'PUBLISHED', 'ARCHIVED')`)
@Check('ah_poll_minLevel_check', `"minLevel" IN ('MEMBER', 'INSIDER', 'CREATOR', 'CITY_HOST')`)
@Check('ah_poll_maxChoices_check', `"maxChoices" BETWEEN 1 AND 10`)
@Check('ah_poll_resultsVisibility_check', `"resultsVisibility" IN ('AFTER_VOTE', 'AFTER_CLOSE')`)
@Check('ah_poll_window_check', `"closesAt" > "opensAt"`)
export class AhPoll extends VendureEntity {
  constructor(input?: DeepPartial<AhPoll>) { super(input); }
  @Column({ type: 'varchar', length: 64 }) slug: string;
  @Column({ type: 'varchar', length: 120 }) title: string;
  @Column({ type: 'varchar', length: 1000, nullable: true }) description: string | null;
  @Column({ type: 'varchar', length: 10, default: 'DRAFT' }) status: PollStatus;
  @Column({ type: 'timestamp' }) opensAt: Date;
  @Column({ type: 'timestamp' }) closesAt: Date;
  @Column({ type: 'varchar', length: 12, default: 'MEMBER' }) minLevel: Level;
  @Column({ type: 'integer', default: 1 }) maxChoices: number;
  @Column({ type: 'varchar', length: 12, default: 'AFTER_VOTE' }) resultsVisibility: ResultsVisibility;
  @Column({ type: 'integer', nullable: true }) createdByUserId: number | null;
}

@Entity('ah_poll_option')
@Unique('ah_poll_option_poll_position_unique', ['pollId', 'position'])
@Check('ah_poll_option_refType_check', `"refType" IN ('FREE', 'DROP', 'PAIR')`)
export class AhPollOption extends VendureEntity {
  constructor(input?: DeepPartial<AhPollOption>) { super(input); }
  @Column() pollId: number;
  @ManyToOne(() => AhPoll, { nullable: false, onDelete: 'CASCADE' })
  @JoinColumn({ name: 'pollId', foreignKeyConstraintName: 'ah_poll_option_pollId_fkey' }) poll: AhPoll;
  @Column({ type: 'integer' }) position: number;
  @Column({ type: 'varchar', length: 80 }) label: string;
  @Column({ type: 'varchar', length: 5, default: 'FREE' }) refType: PollOptionRefType;
  @Column({ type: 'varchar', length: 64, nullable: true }) refSlug: string | null;
}

@Entity('ah_poll_vote')
@Unique('ah_poll_vote_poll_member_option_unique', ['pollId', 'memberId', 'optionId'])
@Index('ah_poll_vote_optionId_idx', ['optionId'])
export class AhPollVote extends VendureEntity {
  constructor(input?: DeepPartial<AhPollVote>) { super(input); }
  @Column() pollId: number;
  @ManyToOne(() => AhPoll, { nullable: false, onDelete: 'CASCADE' })
  @JoinColumn({ name: 'pollId', foreignKeyConstraintName: 'ah_poll_vote_pollId_fkey' }) poll: AhPoll;
  @Column() memberId: number;
  @ManyToOne(() => AhMember, { nullable: false, onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'memberId', foreignKeyConstraintName: 'ah_poll_vote_memberId_fkey' }) member: AhMember;
  @Column() optionId: number;
  @ManyToOne(() => AhPollOption, { nullable: false, onDelete: 'CASCADE' })
  @JoinColumn({ name: 'optionId', foreignKeyConstraintName: 'ah_poll_vote_optionId_fkey' }) option: AhPollOption;
}

@Entity('ah_media')
@Unique('ah_media_storageKey_unique', ['storageKey'])
@Index('ah_media_owner_status_idx', ['ownerMemberId', 'status'])
@Index('ah_media_attached_created_idx', ['attachedAt', 'createdAt'])
@Check('ah_media_purpose_check', `"purpose" IN ('FIT', 'IDEA')`)
@Check('ah_media_status_check', `"status" IN ('PENDING_REVIEW', 'APPROVED', 'REJECTED', 'REMOVED')`)
export class AhMedia extends VendureEntity {
  constructor(input?: DeepPartial<AhMedia>) { super(input); }
  @Column() ownerMemberId: number;
  @ManyToOne(() => AhMember, { nullable: false, onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'ownerMemberId', foreignKeyConstraintName: 'ah_media_ownerMemberId_fkey' }) owner: AhMember;
  @Column({ type: 'varchar', length: 4 }) purpose: MediaPurpose;
  @Column({ type: 'varchar', length: 14, default: 'PENDING_REVIEW' }) status: MediaStatus;
  /** Random UUID: the file name under private/uploads (and `<key>-thumb`) and the id used in URLs. */
  @Column({ type: 'varchar', length: 36 }) storageKey: string;
  @Column({ type: 'varchar', length: 64 }) sha256: string;
  @Column({ type: 'integer' }) width: number;
  @Column({ type: 'integer' }) height: number;
  @Column({ type: 'integer' }) bytes: number;
  /** Set when a fit or idea takes the image. Unattached uploads are deleted by the sweep after 24 hours. */
  @Column({ type: 'timestamp', nullable: true }) attachedAt: Date | null;
}

@Entity('ah_idea')
@Index('ah_idea_status_created_idx', ['status', 'createdAt'])
@Index('ah_idea_memberId_idx', ['memberId'])
@Check('ah_idea_kind_check', `"kind" IN ('IDEA', 'CREATIVE')`)
@Check('ah_idea_status_check', `"status" IN ('SUBMITTED', 'UNDER_REVIEW', 'SHORTLISTED', 'ACCEPTED', 'DECLINED', 'WITHDRAWN')`)
export class AhIdea extends VendureEntity {
  constructor(input?: DeepPartial<AhIdea>) { super(input); }
  @Column() memberId: number;
  @ManyToOne(() => AhMember, { nullable: false, onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'memberId', foreignKeyConstraintName: 'ah_idea_memberId_fkey' }) member: AhMember;
  @Column({ type: 'varchar', length: 8 }) kind: IdeaKind;
  @Column({ type: 'varchar', length: 120 }) title: string;
  @Column({ type: 'varchar', length: 2000 }) body: string;
  @Column({ type: 'integer', nullable: true }) mediaId: number | null;
  @ManyToOne(() => AhMedia, { nullable: true, onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'mediaId', foreignKeyConstraintName: 'ah_idea_mediaId_fkey' }) media: AhMedia | null;
  @Column({ type: 'varchar', length: 12, default: 'SUBMITTED' }) status: IdeaStatus;
  @Column({ type: 'varchar', length: 500, nullable: true }) staffNote: string | null;
}

@Entity('ah_event')
@Unique('ah_event_slug_unique', ['slug'])
@Index('ah_event_status_startsAt_idx', ['status', 'startsAt'])
@Check('ah_event_kind_check', `"kind" IN ('PHOTO_WALK', 'WORKSHOP', 'RUN', 'LISTENING', 'MUSIC', 'STYLING_CHALLENGE', 'OTHER')`)
@Check('ah_event_status_check', `"status" IN ('DRAFT', 'PUBLISHED', 'CANCELLED', 'COMPLETED')`)
@Check('ah_event_minLevel_check', `"minLevel" IN ('MEMBER', 'INSIDER', 'CREATOR', 'CITY_HOST')`)
@Check('ah_event_capacity_check', `"capacity" IS NULL OR "capacity" > 0`)
@Check('ah_event_window_check', `"endsAt" > "startsAt"`)
export class AhEvent extends VendureEntity {
  constructor(input?: DeepPartial<AhEvent>) { super(input); }
  @Column({ type: 'varchar', length: 64 }) slug: string;
  @Column({ type: 'varchar', length: 120 }) title: string;
  @Column({ type: 'varchar', length: 4000, nullable: true }) description: string | null;
  @Column({ type: 'varchar', length: 20 }) kind: EventKind;
  @Column({ type: 'varchar', length: 10, default: 'DRAFT' }) status: EventStatus;
  @Column({ type: 'timestamp' }) startsAt: Date;
  @Column({ type: 'timestamp' }) endsAt: Date;
  @Column({ type: 'varchar', length: 60, nullable: true }) city: string | null;
  /** Address and meeting point: shown only to members whose RSVP is GOING or ATTENDED. */
  @Column({ type: 'varchar', length: 500, nullable: true }) venueDetails: string | null;
  @Column({ type: 'integer', nullable: true }) capacity: number | null;
  @Column({ type: 'varchar', length: 12, default: 'MEMBER' }) minLevel: Level;
  @Column({ type: 'integer', nullable: true }) hostMemberId: number | null;
  @ManyToOne(() => AhMember, { nullable: true, onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'hostMemberId', foreignKeyConstraintName: 'ah_event_hostMemberId_fkey' }) host: AhMember | null;
  @Column({ default: false }) isChallenge: boolean;
  @Column({ type: 'jsonb', nullable: true }) challengeResult: Record<string, unknown> | null;
  @Column({ type: 'integer', nullable: true }) createdByUserId: number | null;
}

@Entity('ah_event_rsvp')
@Unique('ah_event_rsvp_event_member_unique', ['eventId', 'memberId'])
@Index('ah_event_rsvp_event_status_queued_idx', ['eventId', 'status', 'queuedAt'])
@Check('ah_event_rsvp_status_check', `"status" IN ('GOING', 'WAITLIST', 'CANCELLED', 'ATTENDED', 'NO_SHOW')`)
@Check('ah_event_rsvp_side_check', `"side" IS NULL OR "side" IN ('angels', 'demons')`)
@Check('ah_event_rsvp_guests_check', `"guests" BETWEEN 0 AND 1`)
export class AhEventRsvp extends VendureEntity {
  constructor(input?: DeepPartial<AhEventRsvp>) { super(input); }
  @Column() eventId: number;
  @ManyToOne(() => AhEvent, { nullable: false, onDelete: 'CASCADE' })
  @JoinColumn({ name: 'eventId', foreignKeyConstraintName: 'ah_event_rsvp_eventId_fkey' }) event: AhEvent;
  @Column() memberId: number;
  @ManyToOne(() => AhMember, { nullable: false, onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'memberId', foreignKeyConstraintName: 'ah_event_rsvp_memberId_fkey' }) member: AhMember;
  @Column({ type: 'varchar', length: 10 }) status: RsvpStatus;
  @Column({ type: 'varchar', length: 6, nullable: true }) side: Side | null;
  @Column({ type: 'integer', default: 0 }) guests: number;
  /** When the party joined (or re-joined) the queue: the waitlist is served in this order. */
  @Column({ type: 'timestamp', default: () => 'now()' }) queuedAt: Date;
}

@Entity('ah_fit_post')
@Unique('ah_fit_post_mediaId_unique', ['mediaId'])
@Index('ah_fit_post_status_created_idx', ['status', 'createdAt'])
@Index('ah_fit_post_eventId_idx', ['eventId'])
@Index('ah_fit_post_memberId_idx', ['memberId'])
@Check('ah_fit_post_status_check', `"status" IN ('PENDING_REVIEW', 'APPROVED', 'REJECTED', 'REMOVED', 'WITHDRAWN')`)
@Check('ah_fit_post_side_check', `"side" IS NULL OR "side" IN ('angels', 'demons')`)
export class AhFitPost extends VendureEntity {
  constructor(input?: DeepPartial<AhFitPost>) { super(input); }
  @Column() memberId: number;
  @ManyToOne(() => AhMember, { nullable: false, onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'memberId', foreignKeyConstraintName: 'ah_fit_post_memberId_fkey' }) member: AhMember;
  @Column() mediaId: number;
  @ManyToOne(() => AhMedia, { nullable: false, onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'mediaId', foreignKeyConstraintName: 'ah_fit_post_mediaId_fkey' }) media: AhMedia;
  @Column({ type: 'varchar', length: 500, nullable: true }) caption: string | null;
  @Column({ type: 'varchar', length: 120, nullable: true }) productSlug: string | null;
  @Column({ type: 'varchar', length: 64, nullable: true }) pairSlug: string | null;
  @Column({ type: 'varchar', length: 6, nullable: true }) side: Side | null;
  @Column({ type: 'integer', nullable: true }) eventId: number | null;
  @ManyToOne(() => AhEvent, { nullable: true, onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'eventId', foreignKeyConstraintName: 'ah_fit_post_eventId_fkey' }) event: AhEvent | null;
  @Column({ default: false }) consentToFeature: boolean;
  @Column({ type: 'varchar', length: 14, default: 'PENDING_REVIEW' }) status: FitStatus;
  @Column({ type: 'varchar', length: 300, nullable: true }) moderationNote: string | null;
  @Column({ type: 'integer', nullable: true }) moderatedByUserId: number | null;
  @Column({ type: 'timestamp', nullable: true }) moderatedAt: Date | null;
}

@Entity('ah_fit_reaction')
@Unique('ah_fit_reaction_fit_member_unique', ['fitId', 'memberId'])
@Index('ah_fit_reaction_memberId_idx', ['memberId'])
export class AhFitReaction extends VendureEntity {
  constructor(input?: DeepPartial<AhFitReaction>) { super(input); }
  @Column() fitId: number;
  @ManyToOne(() => AhFitPost, { nullable: false, onDelete: 'CASCADE' })
  @JoinColumn({ name: 'fitId', foreignKeyConstraintName: 'ah_fit_reaction_fitId_fkey' }) fit: AhFitPost;
  @Column() memberId: number;
  @ManyToOne(() => AhMember, { nullable: false, onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'memberId', foreignKeyConstraintName: 'ah_fit_reaction_memberId_fkey' }) member: AhMember;
}

@Entity('ah_thread')
@Index('ah_thread_status_lastPostAt_idx', ['status', 'lastPostAt'])
@Index('ah_thread_authorId_idx', ['authorId'])
@Check('ah_thread_category_check', `"category" IN ('GENERAL', 'STYLING', 'DROPS', 'EVENTS', 'CITY')`)
@Check('ah_thread_status_check', `"status" IN ('OPEN', 'LOCKED', 'HIDDEN', 'REMOVED')`)
export class AhThread extends VendureEntity {
  constructor(input?: DeepPartial<AhThread>) { super(input); }
  @Column() authorId: number;
  @ManyToOne(() => AhMember, { nullable: false, onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'authorId', foreignKeyConstraintName: 'ah_thread_authorId_fkey' }) author: AhMember;
  @Column({ type: 'varchar', length: 10 }) category: ThreadCategory;
  @Column({ type: 'varchar', length: 60, nullable: true }) city: string | null;
  @Column({ type: 'varchar', length: 140 }) title: string;
  @Column({ type: 'varchar', length: 4000 }) body: string;
  @Column({ type: 'varchar', length: 8, default: 'OPEN' }) status: ThreadStatus;
  @Column({ default: false }) pinned: boolean;
  @Column({ type: 'timestamp', default: () => 'now()' }) lastPostAt: Date;
}

@Entity('ah_comment')
@Index('ah_comment_thread_created_idx', ['threadId', 'createdAt'])
@Index('ah_comment_authorId_idx', ['authorId'])
@Check('ah_comment_status_check', `"status" IN ('VISIBLE', 'HIDDEN', 'REMOVED', 'DELETED')`)
export class AhComment extends VendureEntity {
  constructor(input?: DeepPartial<AhComment>) { super(input); }
  @Column() threadId: number;
  @ManyToOne(() => AhThread, { nullable: false, onDelete: 'CASCADE' })
  @JoinColumn({ name: 'threadId', foreignKeyConstraintName: 'ah_comment_threadId_fkey' }) thread: AhThread;
  @Column() authorId: number;
  @ManyToOne(() => AhMember, { nullable: false, onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'authorId', foreignKeyConstraintName: 'ah_comment_authorId_fkey' }) author: AhMember;
  @Column({ type: 'integer', nullable: true }) parentId: number | null;
  @ManyToOne(() => AhComment, { nullable: true, onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'parentId', foreignKeyConstraintName: 'ah_comment_parentId_fkey' }) parent: AhComment | null;
  @Column({ type: 'varchar', length: 2000 }) body: string;
  @Column({ type: 'varchar', length: 8, default: 'VISIBLE' }) status: CommentStatus;
  @Column({ type: 'timestamp', nullable: true }) editedAt: Date | null;
}

@Entity('ah_report')
@Unique('ah_report_reporter_target_unique', ['reporterId', 'targetType', 'targetId'])
@Index('ah_report_target_status_idx', ['targetType', 'targetId', 'status'])
@Index('ah_report_status_created_idx', ['status', 'createdAt'])
@Check('ah_report_targetType_check', `"targetType" IN ('FIT', 'THREAD', 'COMMENT', 'MEMBER')`)
@Check('ah_report_reason_check', `"reason" IN ('SPAM', 'HARASSMENT', 'HATE', 'SEXUAL', 'VIOLENCE', 'PRIVACY', 'IMPERSONATION', 'OTHER')`)
@Check('ah_report_status_check', `"status" IN ('OPEN', 'ACTIONED', 'DISMISSED')`)
export class AhReport extends VendureEntity {
  constructor(input?: DeepPartial<AhReport>) { super(input); }
  @Column() reporterId: number;
  @ManyToOne(() => AhMember, { nullable: false, onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'reporterId', foreignKeyConstraintName: 'ah_report_reporterId_fkey' }) reporter: AhMember;
  @Column({ type: 'varchar', length: 8 }) targetType: ReportTarget;
  /** The id in the target's own table (fit, thread, comment or member): polymorphic, so no foreign key. */
  @Column({ type: 'integer' }) targetId: number;
  @Column({ type: 'varchar', length: 16 }) reason: ReportReason;
  @Column({ type: 'varchar', length: 500, nullable: true }) detail: string | null;
  @Column({ type: 'varchar', length: 10, default: 'OPEN' }) status: ReportStatus;
  @Column({ type: 'varchar', length: 300, nullable: true }) resolutionNote: string | null;
  @Column({ type: 'timestamp', nullable: true }) resolvedAt: Date | null;
  @Column({ type: 'integer', nullable: true }) resolvedByUserId: number | null;
}

@Entity('ah_audit')
@Index('ah_audit_createdAt_idx', ['createdAt'])
@Index('ah_audit_target_idx', ['targetType', 'targetId'])
export class AhAudit extends VendureEntity {
  constructor(input?: DeepPartial<AhAudit>) { super(input); }
  @Column({ type: 'integer', nullable: true }) actorUserId: number | null;
  @ManyToOne(() => User, { nullable: true, onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'actorUserId', foreignKeyConstraintName: 'ah_audit_actorUserId_fkey' }) actorUser: User | null;
  @Column({ type: 'integer', nullable: true }) actorMemberId: number | null;
  @ManyToOne(() => AhMember, { nullable: true, onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'actorMemberId', foreignKeyConstraintName: 'ah_audit_actorMemberId_fkey' }) actorMember: AhMember | null;
  @Column({ type: 'varchar', length: 40 }) action: string;
  @Column({ type: 'varchar', length: 12, nullable: true }) targetType: string | null;
  @Column({ type: 'integer', nullable: true }) targetId: number | null;
  @Column({ type: 'jsonb' }) detail: Record<string, unknown>;
}

export const AH_ENTITIES = [
  AhMember, AhInvitation, AhPoll, AhPollOption, AhPollVote, AhMedia, AhIdea, AhEvent, AhEventRsvp,
  AhFitPost, AhFitReaction, AhThread, AhComment, AhReport, AhAudit,
];
