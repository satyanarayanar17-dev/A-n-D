import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Migration B: the After Hours community (tables prefixed ah_). Raw SQL on purpose: reviewed, ordered, reversible.
 * `npm run db:check-drift` proves the entities in plugins/after-hours/entities.ts and this file describe the same schema.
 */
export class AfterHours1793470000000 implements MigrationInterface {
  async up(queryRunner: QueryRunner): Promise<void> {
    const base = `"id" SERIAL PRIMARY KEY, "createdAt" TIMESTAMP NOT NULL DEFAULT now(), "updatedAt" TIMESTAMP NOT NULL DEFAULT now()`;
    const levels = `('MEMBER', 'INSIDER', 'CREATOR', 'CITY_HOST')`;
    const sides = `('angels', 'demons')`;

    await queryRunner.query(`CREATE TABLE "ah_member" (
      ${base},
      "customerId" integer NOT NULL,
      "level" character varying(12) NOT NULL DEFAULT 'MEMBER', "status" character varying(10) NOT NULL DEFAULT 'ACTIVE',
      "displayName" character varying(30) NOT NULL, "displayKey" character varying(120) NOT NULL,
      "side" character varying(6), "city" character varying(60), "bio" character varying(280),
      "firstOrderId" integer, "notifyReplies" boolean NOT NULL DEFAULT true, "conductAcceptedAt" TIMESTAMP,
      "suspendedAt" TIMESTAMP, "suspendedReason" character varying(300), "suspendedByUserId" integer,
      CONSTRAINT "ah_member_customerId_unique" UNIQUE ("customerId"),
      CONSTRAINT "ah_member_displayKey_unique" UNIQUE ("displayKey"),
      CONSTRAINT "ah_member_customerId_fkey" FOREIGN KEY ("customerId") REFERENCES "customer"("id") ON DELETE RESTRICT ON UPDATE NO ACTION,
      CONSTRAINT "ah_member_firstOrderId_fkey" FOREIGN KEY ("firstOrderId") REFERENCES "order"("id") ON DELETE RESTRICT ON UPDATE NO ACTION,
      CONSTRAINT "ah_member_level_check" CHECK ("level" IN ${levels}),
      CONSTRAINT "ah_member_status_check" CHECK ("status" IN ('ACTIVE', 'SUSPENDED', 'LEFT')),
      CONSTRAINT "ah_member_side_check" CHECK ("side" IS NULL OR "side" IN ${sides})
    )`);

    await queryRunner.query(`CREATE TABLE "ah_invitation" (
      ${base},
      "customerId" integer NOT NULL, "orderId" integer NOT NULL, "email" character varying(254) NOT NULL,
      "tokenHash" character varying(64) NOT NULL, "status" character varying(10) NOT NULL DEFAULT 'PENDING',
      "expiresAt" TIMESTAMP NOT NULL, "acceptedAt" TIMESTAMP,
      CONSTRAINT "ah_invitation_customerId_unique" UNIQUE ("customerId"),
      CONSTRAINT "ah_invitation_tokenHash_unique" UNIQUE ("tokenHash"),
      CONSTRAINT "ah_invitation_customerId_fkey" FOREIGN KEY ("customerId") REFERENCES "customer"("id") ON DELETE RESTRICT ON UPDATE NO ACTION,
      CONSTRAINT "ah_invitation_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "order"("id") ON DELETE RESTRICT ON UPDATE NO ACTION,
      CONSTRAINT "ah_invitation_status_check" CHECK ("status" IN ('PENDING', 'ACCEPTED', 'EXPIRED', 'REVOKED'))
    )`);

    await queryRunner.query(`CREATE TABLE "ah_poll" (
      ${base},
      "slug" character varying(64) NOT NULL, "title" character varying(120) NOT NULL, "description" character varying(1000),
      "status" character varying(10) NOT NULL DEFAULT 'DRAFT', "opensAt" TIMESTAMP NOT NULL, "closesAt" TIMESTAMP NOT NULL,
      "minLevel" character varying(12) NOT NULL DEFAULT 'MEMBER', "maxChoices" integer NOT NULL DEFAULT 1,
      "resultsVisibility" character varying(12) NOT NULL DEFAULT 'AFTER_VOTE', "createdByUserId" integer,
      CONSTRAINT "ah_poll_slug_unique" UNIQUE ("slug"),
      CONSTRAINT "ah_poll_status_check" CHECK ("status" IN ('DRAFT', 'OPEN', 'CLOSED', 'PUBLISHED', 'ARCHIVED')),
      CONSTRAINT "ah_poll_minLevel_check" CHECK ("minLevel" IN ${levels}),
      CONSTRAINT "ah_poll_maxChoices_check" CHECK ("maxChoices" BETWEEN 1 AND 10),
      CONSTRAINT "ah_poll_resultsVisibility_check" CHECK ("resultsVisibility" IN ('AFTER_VOTE', 'AFTER_CLOSE')),
      CONSTRAINT "ah_poll_window_check" CHECK ("closesAt" > "opensAt")
    )`);

    await queryRunner.query(`CREATE TABLE "ah_poll_option" (
      ${base},
      "pollId" integer NOT NULL, "position" integer NOT NULL, "label" character varying(80) NOT NULL,
      "refType" character varying(5) NOT NULL DEFAULT 'FREE', "refSlug" character varying(64),
      CONSTRAINT "ah_poll_option_poll_position_unique" UNIQUE ("pollId", "position"),
      CONSTRAINT "ah_poll_option_pollId_fkey" FOREIGN KEY ("pollId") REFERENCES "ah_poll"("id") ON DELETE CASCADE ON UPDATE NO ACTION,
      CONSTRAINT "ah_poll_option_refType_check" CHECK ("refType" IN ('FREE', 'DROP', 'PAIR'))
    )`);

    await queryRunner.query(`CREATE TABLE "ah_poll_vote" (
      ${base},
      "pollId" integer NOT NULL, "memberId" integer NOT NULL, "optionId" integer NOT NULL,
      CONSTRAINT "ah_poll_vote_poll_member_option_unique" UNIQUE ("pollId", "memberId", "optionId"),
      CONSTRAINT "ah_poll_vote_pollId_fkey" FOREIGN KEY ("pollId") REFERENCES "ah_poll"("id") ON DELETE CASCADE ON UPDATE NO ACTION,
      CONSTRAINT "ah_poll_vote_memberId_fkey" FOREIGN KEY ("memberId") REFERENCES "ah_member"("id") ON DELETE RESTRICT ON UPDATE NO ACTION,
      CONSTRAINT "ah_poll_vote_optionId_fkey" FOREIGN KEY ("optionId") REFERENCES "ah_poll_option"("id") ON DELETE CASCADE ON UPDATE NO ACTION
    )`);
    await queryRunner.query(`CREATE INDEX "ah_poll_vote_optionId_idx" ON "ah_poll_vote" ("optionId")`);

    await queryRunner.query(`CREATE TABLE "ah_media" (
      ${base},
      "ownerMemberId" integer NOT NULL, "purpose" character varying(4) NOT NULL, "status" character varying(14) NOT NULL DEFAULT 'PENDING_REVIEW',
      "storageKey" character varying(36) NOT NULL, "sha256" character varying(64) NOT NULL,
      "width" integer NOT NULL, "height" integer NOT NULL, "bytes" integer NOT NULL, "attachedAt" TIMESTAMP,
      CONSTRAINT "ah_media_storageKey_unique" UNIQUE ("storageKey"),
      CONSTRAINT "ah_media_ownerMemberId_fkey" FOREIGN KEY ("ownerMemberId") REFERENCES "ah_member"("id") ON DELETE RESTRICT ON UPDATE NO ACTION,
      CONSTRAINT "ah_media_purpose_check" CHECK ("purpose" IN ('FIT', 'IDEA')),
      CONSTRAINT "ah_media_status_check" CHECK ("status" IN ('PENDING_REVIEW', 'APPROVED', 'REJECTED', 'REMOVED'))
    )`);
    await queryRunner.query(`CREATE INDEX "ah_media_owner_status_idx" ON "ah_media" ("ownerMemberId", "status")`);
    await queryRunner.query(`CREATE INDEX "ah_media_attached_created_idx" ON "ah_media" ("attachedAt", "createdAt")`);

    await queryRunner.query(`CREATE TABLE "ah_idea" (
      ${base},
      "memberId" integer NOT NULL, "kind" character varying(8) NOT NULL, "title" character varying(120) NOT NULL, "body" character varying(2000) NOT NULL,
      "mediaId" integer, "status" character varying(12) NOT NULL DEFAULT 'SUBMITTED', "staffNote" character varying(500),
      CONSTRAINT "ah_idea_memberId_fkey" FOREIGN KEY ("memberId") REFERENCES "ah_member"("id") ON DELETE RESTRICT ON UPDATE NO ACTION,
      CONSTRAINT "ah_idea_mediaId_fkey" FOREIGN KEY ("mediaId") REFERENCES "ah_media"("id") ON DELETE RESTRICT ON UPDATE NO ACTION,
      CONSTRAINT "ah_idea_kind_check" CHECK ("kind" IN ('IDEA', 'CREATIVE')),
      CONSTRAINT "ah_idea_status_check" CHECK ("status" IN ('SUBMITTED', 'UNDER_REVIEW', 'SHORTLISTED', 'ACCEPTED', 'DECLINED', 'WITHDRAWN'))
    )`);
    await queryRunner.query(`CREATE INDEX "ah_idea_status_created_idx" ON "ah_idea" ("status", "createdAt")`);
    await queryRunner.query(`CREATE INDEX "ah_idea_memberId_idx" ON "ah_idea" ("memberId")`);

    await queryRunner.query(`CREATE TABLE "ah_event" (
      ${base},
      "slug" character varying(64) NOT NULL, "title" character varying(120) NOT NULL, "description" character varying(4000),
      "kind" character varying(20) NOT NULL, "status" character varying(10) NOT NULL DEFAULT 'DRAFT',
      "startsAt" TIMESTAMP NOT NULL, "endsAt" TIMESTAMP NOT NULL, "city" character varying(60), "venueDetails" character varying(500),
      "capacity" integer, "minLevel" character varying(12) NOT NULL DEFAULT 'MEMBER', "hostMemberId" integer,
      "isChallenge" boolean NOT NULL DEFAULT false, "challengeResult" jsonb, "createdByUserId" integer,
      CONSTRAINT "ah_event_slug_unique" UNIQUE ("slug"),
      CONSTRAINT "ah_event_hostMemberId_fkey" FOREIGN KEY ("hostMemberId") REFERENCES "ah_member"("id") ON DELETE RESTRICT ON UPDATE NO ACTION,
      CONSTRAINT "ah_event_kind_check" CHECK ("kind" IN ('PHOTO_WALK', 'WORKSHOP', 'RUN', 'LISTENING', 'MUSIC', 'STYLING_CHALLENGE', 'OTHER')),
      CONSTRAINT "ah_event_status_check" CHECK ("status" IN ('DRAFT', 'PUBLISHED', 'CANCELLED', 'COMPLETED')),
      CONSTRAINT "ah_event_minLevel_check" CHECK ("minLevel" IN ${levels}),
      CONSTRAINT "ah_event_capacity_check" CHECK ("capacity" IS NULL OR "capacity" > 0),
      CONSTRAINT "ah_event_window_check" CHECK ("endsAt" > "startsAt")
    )`);
    await queryRunner.query(`CREATE INDEX "ah_event_status_startsAt_idx" ON "ah_event" ("status", "startsAt")`);

    await queryRunner.query(`CREATE TABLE "ah_event_rsvp" (
      ${base},
      "eventId" integer NOT NULL, "memberId" integer NOT NULL, "status" character varying(10) NOT NULL,
      "side" character varying(6), "guests" integer NOT NULL DEFAULT 0, "queuedAt" TIMESTAMP NOT NULL DEFAULT now(),
      CONSTRAINT "ah_event_rsvp_event_member_unique" UNIQUE ("eventId", "memberId"),
      CONSTRAINT "ah_event_rsvp_eventId_fkey" FOREIGN KEY ("eventId") REFERENCES "ah_event"("id") ON DELETE CASCADE ON UPDATE NO ACTION,
      CONSTRAINT "ah_event_rsvp_memberId_fkey" FOREIGN KEY ("memberId") REFERENCES "ah_member"("id") ON DELETE RESTRICT ON UPDATE NO ACTION,
      CONSTRAINT "ah_event_rsvp_status_check" CHECK ("status" IN ('GOING', 'WAITLIST', 'CANCELLED', 'ATTENDED', 'NO_SHOW')),
      CONSTRAINT "ah_event_rsvp_side_check" CHECK ("side" IS NULL OR "side" IN ${sides}),
      CONSTRAINT "ah_event_rsvp_guests_check" CHECK ("guests" BETWEEN 0 AND 1)
    )`);
    await queryRunner.query(`CREATE INDEX "ah_event_rsvp_event_status_queued_idx" ON "ah_event_rsvp" ("eventId", "status", "queuedAt")`);

    await queryRunner.query(`CREATE TABLE "ah_fit_post" (
      ${base},
      "memberId" integer NOT NULL, "mediaId" integer NOT NULL, "caption" character varying(500),
      "productSlug" character varying(120), "pairSlug" character varying(64), "side" character varying(6), "eventId" integer,
      "consentToFeature" boolean NOT NULL DEFAULT false, "status" character varying(14) NOT NULL DEFAULT 'PENDING_REVIEW',
      "moderationNote" character varying(300), "moderatedByUserId" integer, "moderatedAt" TIMESTAMP,
      CONSTRAINT "ah_fit_post_mediaId_unique" UNIQUE ("mediaId"),
      CONSTRAINT "ah_fit_post_memberId_fkey" FOREIGN KEY ("memberId") REFERENCES "ah_member"("id") ON DELETE RESTRICT ON UPDATE NO ACTION,
      CONSTRAINT "ah_fit_post_mediaId_fkey" FOREIGN KEY ("mediaId") REFERENCES "ah_media"("id") ON DELETE RESTRICT ON UPDATE NO ACTION,
      CONSTRAINT "ah_fit_post_eventId_fkey" FOREIGN KEY ("eventId") REFERENCES "ah_event"("id") ON DELETE RESTRICT ON UPDATE NO ACTION,
      CONSTRAINT "ah_fit_post_status_check" CHECK ("status" IN ('PENDING_REVIEW', 'APPROVED', 'REJECTED', 'REMOVED', 'WITHDRAWN')),
      CONSTRAINT "ah_fit_post_side_check" CHECK ("side" IS NULL OR "side" IN ${sides})
    )`);
    await queryRunner.query(`CREATE INDEX "ah_fit_post_status_created_idx" ON "ah_fit_post" ("status", "createdAt")`);
    await queryRunner.query(`CREATE INDEX "ah_fit_post_eventId_idx" ON "ah_fit_post" ("eventId")`);
    await queryRunner.query(`CREATE INDEX "ah_fit_post_memberId_idx" ON "ah_fit_post" ("memberId")`);

    await queryRunner.query(`CREATE TABLE "ah_fit_reaction" (
      ${base},
      "fitId" integer NOT NULL, "memberId" integer NOT NULL,
      CONSTRAINT "ah_fit_reaction_fit_member_unique" UNIQUE ("fitId", "memberId"),
      CONSTRAINT "ah_fit_reaction_fitId_fkey" FOREIGN KEY ("fitId") REFERENCES "ah_fit_post"("id") ON DELETE CASCADE ON UPDATE NO ACTION,
      CONSTRAINT "ah_fit_reaction_memberId_fkey" FOREIGN KEY ("memberId") REFERENCES "ah_member"("id") ON DELETE RESTRICT ON UPDATE NO ACTION
    )`);
    await queryRunner.query(`CREATE INDEX "ah_fit_reaction_memberId_idx" ON "ah_fit_reaction" ("memberId")`);

    await queryRunner.query(`CREATE TABLE "ah_thread" (
      ${base},
      "authorId" integer NOT NULL, "category" character varying(10) NOT NULL, "city" character varying(60),
      "title" character varying(140) NOT NULL, "body" character varying(4000) NOT NULL,
      "status" character varying(8) NOT NULL DEFAULT 'OPEN', "pinned" boolean NOT NULL DEFAULT false, "lastPostAt" TIMESTAMP NOT NULL DEFAULT now(),
      CONSTRAINT "ah_thread_authorId_fkey" FOREIGN KEY ("authorId") REFERENCES "ah_member"("id") ON DELETE RESTRICT ON UPDATE NO ACTION,
      CONSTRAINT "ah_thread_category_check" CHECK ("category" IN ('GENERAL', 'STYLING', 'DROPS', 'EVENTS', 'CITY')),
      CONSTRAINT "ah_thread_status_check" CHECK ("status" IN ('OPEN', 'LOCKED', 'HIDDEN', 'REMOVED'))
    )`);
    await queryRunner.query(`CREATE INDEX "ah_thread_status_lastPostAt_idx" ON "ah_thread" ("status", "lastPostAt")`);
    await queryRunner.query(`CREATE INDEX "ah_thread_authorId_idx" ON "ah_thread" ("authorId")`);

    await queryRunner.query(`CREATE TABLE "ah_comment" (
      ${base},
      "threadId" integer NOT NULL, "authorId" integer NOT NULL, "parentId" integer,
      "body" character varying(2000) NOT NULL, "status" character varying(8) NOT NULL DEFAULT 'VISIBLE', "editedAt" TIMESTAMP,
      CONSTRAINT "ah_comment_threadId_fkey" FOREIGN KEY ("threadId") REFERENCES "ah_thread"("id") ON DELETE CASCADE ON UPDATE NO ACTION,
      CONSTRAINT "ah_comment_authorId_fkey" FOREIGN KEY ("authorId") REFERENCES "ah_member"("id") ON DELETE RESTRICT ON UPDATE NO ACTION,
      CONSTRAINT "ah_comment_parentId_fkey" FOREIGN KEY ("parentId") REFERENCES "ah_comment"("id") ON DELETE RESTRICT ON UPDATE NO ACTION,
      CONSTRAINT "ah_comment_status_check" CHECK ("status" IN ('VISIBLE', 'HIDDEN', 'REMOVED', 'DELETED'))
    )`);
    await queryRunner.query(`CREATE INDEX "ah_comment_thread_created_idx" ON "ah_comment" ("threadId", "createdAt")`);
    await queryRunner.query(`CREATE INDEX "ah_comment_authorId_idx" ON "ah_comment" ("authorId")`);

    await queryRunner.query(`CREATE TABLE "ah_report" (
      ${base},
      "reporterId" integer NOT NULL, "targetType" character varying(8) NOT NULL, "targetId" integer NOT NULL,
      "reason" character varying(16) NOT NULL, "detail" character varying(500), "status" character varying(10) NOT NULL DEFAULT 'OPEN',
      "resolutionNote" character varying(300), "resolvedAt" TIMESTAMP, "resolvedByUserId" integer,
      CONSTRAINT "ah_report_reporter_target_unique" UNIQUE ("reporterId", "targetType", "targetId"),
      CONSTRAINT "ah_report_reporterId_fkey" FOREIGN KEY ("reporterId") REFERENCES "ah_member"("id") ON DELETE RESTRICT ON UPDATE NO ACTION,
      CONSTRAINT "ah_report_targetType_check" CHECK ("targetType" IN ('FIT', 'THREAD', 'COMMENT', 'MEMBER')),
      CONSTRAINT "ah_report_reason_check" CHECK ("reason" IN ('SPAM', 'HARASSMENT', 'HATE', 'SEXUAL', 'VIOLENCE', 'PRIVACY', 'IMPERSONATION', 'OTHER')),
      CONSTRAINT "ah_report_status_check" CHECK ("status" IN ('OPEN', 'ACTIONED', 'DISMISSED'))
    )`);
    await queryRunner.query(`CREATE INDEX "ah_report_target_status_idx" ON "ah_report" ("targetType", "targetId", "status")`);
    await queryRunner.query(`CREATE INDEX "ah_report_status_created_idx" ON "ah_report" ("status", "createdAt")`);

    await queryRunner.query(`CREATE TABLE "ah_audit" (
      ${base},
      "actorUserId" integer, "actorMemberId" integer, "action" character varying(40) NOT NULL,
      "targetType" character varying(12), "targetId" integer, "detail" jsonb NOT NULL,
      CONSTRAINT "ah_audit_actorUserId_fkey" FOREIGN KEY ("actorUserId") REFERENCES "user"("id") ON DELETE RESTRICT ON UPDATE NO ACTION,
      CONSTRAINT "ah_audit_actorMemberId_fkey" FOREIGN KEY ("actorMemberId") REFERENCES "ah_member"("id") ON DELETE RESTRICT ON UPDATE NO ACTION
    )`);
    await queryRunner.query(`CREATE INDEX "ah_audit_createdAt_idx" ON "ah_audit" ("createdAt")`);
    await queryRunner.query(`CREATE INDEX "ah_audit_target_idx" ON "ah_audit" ("targetType", "targetId")`);
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    // Children first. This deletes every community record and cannot be undone: restore from a backup instead.
    for (const table of ['ah_audit', 'ah_report', 'ah_comment', 'ah_thread', 'ah_fit_reaction', 'ah_fit_post', 'ah_event_rsvp', 'ah_event', 'ah_idea', 'ah_media', 'ah_poll_vote', 'ah_poll_option', 'ah_poll', 'ah_invitation', 'ah_member']) {
      await queryRunner.query(`DROP TABLE "${table}"`);
    }
  }
}
