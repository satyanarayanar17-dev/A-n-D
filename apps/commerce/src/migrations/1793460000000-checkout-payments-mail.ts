import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Migration A: guest checkout audit, Razorpay payment/webhook/hold tables, durable mail outbox and
 * marketing consent. Raw SQL on purpose: reviewed, ordered, reversible. `npm run db:check-drift`
 * proves the entities and this file describe the same schema.
 */
export class CheckoutPaymentsMail1793460000000 implements MigrationInterface {
  async up(queryRunner: QueryRunner): Promise<void> {
    // Guests and the gateway act without a User. A CHECK keeps staff/customer actions attributable.
    await queryRunner.query(`ALTER TABLE "local_workflow_audit" ALTER COLUMN "actorUserId" DROP NOT NULL`);
    await queryRunner.query(`ALTER TABLE "local_workflow_audit" ADD "actorKind" character varying(12) NOT NULL DEFAULT 'USER'`);
    await queryRunner.query(`ALTER TABLE "local_workflow_audit" ADD "actorCustomerId" integer`);
    await queryRunner.query(`ALTER TABLE "local_workflow_audit" ADD CONSTRAINT "local_workflow_audit_actorCustomerId_fkey" FOREIGN KEY ("actorCustomerId") REFERENCES "customer"("id") ON DELETE RESTRICT ON UPDATE NO ACTION`);
    await queryRunner.query(`ALTER TABLE "local_workflow_audit" ADD CONSTRAINT "local_workflow_audit_actorKind_check" CHECK ("actorKind" IN ('USER', 'GUEST', 'SYSTEM', 'WEBHOOK'))`);
    await queryRunner.query(`ALTER TABLE "local_workflow_audit" ADD CONSTRAINT "local_workflow_audit_actor_check" CHECK ("actorKind" <> 'USER' OR "actorUserId" IS NOT NULL)`);
    await queryRunner.query(`CREATE INDEX "local_workflow_audit_orderId_idx" ON "local_workflow_audit" ("orderId")`);

    await queryRunner.query(`CREATE TABLE "razorpay_order" (
      "id" SERIAL PRIMARY KEY, "createdAt" TIMESTAMP NOT NULL DEFAULT now(), "updatedAt" TIMESTAMP NOT NULL DEFAULT now(),
      "orderId" integer NOT NULL REFERENCES "order"("id") ON DELETE RESTRICT,
      "razorpayOrderId" character varying(64) NOT NULL, "amountMinor" integer NOT NULL, "currency" character varying(3) NOT NULL,
      "status" character varying(16) NOT NULL DEFAULT 'CREATED', "mode" character varying(24) NOT NULL,
      "receipt" character varying(40) NOT NULL, "expiresAt" TIMESTAMP NOT NULL,
      CONSTRAINT "razorpay_order_razorpayOrderId_unique" UNIQUE ("razorpayOrderId"),
      CONSTRAINT "razorpay_order_status_check" CHECK ("status" IN ('CREATED', 'PAID', 'SUPERSEDED'))
    )`);
    await queryRunner.query(`CREATE INDEX "razorpay_order_orderId_status_idx" ON "razorpay_order" ("orderId", "status")`);

    await queryRunner.query(`CREATE TABLE "razorpay_payment" (
      "id" SERIAL PRIMARY KEY, "createdAt" TIMESTAMP NOT NULL DEFAULT now(), "updatedAt" TIMESTAMP NOT NULL DEFAULT now(),
      "razorpayPaymentId" character varying(64) NOT NULL,
      "razorpayOrderRowId" integer NOT NULL REFERENCES "razorpay_order"("id") ON DELETE RESTRICT,
      "orderId" integer NOT NULL REFERENCES "order"("id") ON DELETE RESTRICT,
      "amountMinor" integer NOT NULL, "currency" character varying(3) NOT NULL,
      "status" character varying(16) NOT NULL DEFAULT 'CAPTURED', "method" character varying(32),
      "vendurePaymentId" integer REFERENCES "payment"("id") ON DELETE RESTRICT,
      "failureCode" character varying(40), "refundId" character varying(64),
      "refundAttempts" integer NOT NULL DEFAULT 0, "lastError" character varying(200),
      CONSTRAINT "razorpay_payment_razorpayPaymentId_unique" UNIQUE ("razorpayPaymentId"),
      CONSTRAINT "razorpay_payment_status_check" CHECK ("status" IN ('CAPTURED', 'SETTLED', 'FAILED', 'REFUND_PENDING', 'REFUNDED'))
    )`);
    await queryRunner.query(`CREATE INDEX "razorpay_payment_orderId_idx" ON "razorpay_payment" ("orderId")`);

    await queryRunner.query(`CREATE TABLE "razorpay_webhook_event" (
      "id" SERIAL PRIMARY KEY, "createdAt" TIMESTAMP NOT NULL DEFAULT now(), "updatedAt" TIMESTAMP NOT NULL DEFAULT now(),
      "eventId" character varying(80) NOT NULL, "eventType" character varying(60) NOT NULL,
      "status" character varying(10) NOT NULL DEFAULT 'RECEIVED',
      "razorpayPaymentId" character varying(64), "razorpayOrderId" character varying(64),
      "attempts" integer NOT NULL DEFAULT 1, "lastError" character varying(200),
      "bodySha256" character varying(64) NOT NULL, "processedAt" TIMESTAMP,
      CONSTRAINT "razorpay_webhook_event_eventId_unique" UNIQUE ("eventId"),
      CONSTRAINT "razorpay_webhook_event_status_check" CHECK ("status" IN ('RECEIVED', 'PROCESSED', 'IGNORED', 'FAILED'))
    )`);

    await queryRunner.query(`CREATE TABLE "payment_stock_hold" (
      "id" SERIAL PRIMARY KEY, "createdAt" TIMESTAMP NOT NULL DEFAULT now(), "updatedAt" TIMESTAMP NOT NULL DEFAULT now(),
      "orderId" integer NOT NULL REFERENCES "order"("id") ON DELETE RESTRICT,
      "productVariantId" integer NOT NULL REFERENCES "product_variant"("id") ON DELETE RESTRICT,
      "quantity" integer NOT NULL, "expiresAt" TIMESTAMP NOT NULL,
      CONSTRAINT "payment_stock_hold_order_variant_unique" UNIQUE ("orderId", "productVariantId"),
      CONSTRAINT "payment_stock_hold_quantity_check" CHECK ("quantity" > 0)
    )`);
    await queryRunner.query(`CREATE INDEX "payment_stock_hold_variant_expires_idx" ON "payment_stock_hold" ("productVariantId", "expiresAt")`);

    await queryRunner.query(`CREATE TABLE "mail_outbox" (
      "id" SERIAL PRIMARY KEY, "createdAt" TIMESTAMP NOT NULL DEFAULT now(), "updatedAt" TIMESTAMP NOT NULL DEFAULT now(),
      "kind" character varying(40) NOT NULL, "recipient" character varying(254) NOT NULL,
      "dedupeKey" character varying(200) NOT NULL, "data" jsonb NOT NULL,
      "status" character varying(10) NOT NULL DEFAULT 'QUEUED', "attempts" integer NOT NULL DEFAULT 0,
      "lastError" character varying(300), "lastQueuedAt" TIMESTAMP NOT NULL DEFAULT now(), "sentAt" TIMESTAMP,
      CONSTRAINT "mail_outbox_dedupeKey_unique" UNIQUE ("dedupeKey"),
      CONSTRAINT "mail_outbox_status_check" CHECK ("status" IN ('QUEUED', 'SENDING', 'SENT', 'FAILED'))
    )`);
    await queryRunner.query(`CREATE INDEX "mail_outbox_status_queued_idx" ON "mail_outbox" ("status", "lastQueuedAt")`);

    await queryRunner.query(`CREATE TABLE "marketing_subscription" (
      "id" SERIAL PRIMARY KEY, "createdAt" TIMESTAMP NOT NULL DEFAULT now(), "updatedAt" TIMESTAMP NOT NULL DEFAULT now(),
      "email" character varying(254) NOT NULL, "kind" character varying(16) NOT NULL, "topic" character varying(64) NOT NULL DEFAULT '',
      "status" character varying(12) NOT NULL DEFAULT 'PENDING',
      "confirmTokenHash" character varying(64), "confirmTokenExpiresAt" TIMESTAMP,
      "consentVersion" character varying(24) NOT NULL, "consentAt" TIMESTAMP NOT NULL,
      "confirmedAt" TIMESTAMP, "unsubscribedAt" TIMESTAMP,
      "source" character varying(40) NOT NULL, "ipHash" character varying(64),
      CONSTRAINT "marketing_subscription_email_kind_topic_unique" UNIQUE ("email", "kind", "topic"),
      CONSTRAINT "marketing_subscription_confirmTokenHash_unique" UNIQUE ("confirmTokenHash"),
      CONSTRAINT "marketing_subscription_kind_check" CHECK ("kind" IN ('NEWSLETTER', 'DROP_NOTIFY')),
      CONSTRAINT "marketing_subscription_status_check" CHECK ("status" IN ('PENDING', 'CONFIRMED', 'UNSUBSCRIBED'))
    )`);
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    // Restoring NOT NULL on the actor is impossible once guest/gateway rows exist. Never delete audit rows silently.
    const [{ count }] = await queryRunner.query(`SELECT count(*)::int AS count FROM "local_workflow_audit" WHERE "actorUserId" IS NULL`);
    if (count > 0) {
      throw new Error(`Cannot revert: ${count} audit row(s) have no actor user (guest, system or webhook actions). Archive or review them first.`);
    }
    await queryRunner.query('DROP TABLE "marketing_subscription"');
    await queryRunner.query('DROP TABLE "mail_outbox"');
    await queryRunner.query('DROP TABLE "payment_stock_hold"');
    await queryRunner.query('DROP TABLE "razorpay_webhook_event"');
    await queryRunner.query('DROP TABLE "razorpay_payment"');
    await queryRunner.query('DROP TABLE "razorpay_order"');
    await queryRunner.query('DROP INDEX "local_workflow_audit_orderId_idx"');
    await queryRunner.query('ALTER TABLE "local_workflow_audit" DROP CONSTRAINT "local_workflow_audit_actor_check"');
    await queryRunner.query('ALTER TABLE "local_workflow_audit" DROP CONSTRAINT "local_workflow_audit_actorKind_check"');
    await queryRunner.query('ALTER TABLE "local_workflow_audit" DROP CONSTRAINT "local_workflow_audit_actorCustomerId_fkey"');
    await queryRunner.query('ALTER TABLE "local_workflow_audit" DROP COLUMN "actorCustomerId"');
    await queryRunner.query('ALTER TABLE "local_workflow_audit" DROP COLUMN "actorKind"');
    await queryRunner.query('ALTER TABLE "local_workflow_audit" ALTER COLUMN "actorUserId" SET NOT NULL');
  }
}
