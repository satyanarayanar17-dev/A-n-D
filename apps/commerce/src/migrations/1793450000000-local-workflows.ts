import { MigrationInterface, QueryRunner } from 'typeorm';

export class LocalWorkflows1793450000000 implements MigrationInterface {
  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`CREATE TABLE "local_payment_attempt" (
      "id" SERIAL PRIMARY KEY, "createdAt" TIMESTAMP NOT NULL DEFAULT now(), "updatedAt" TIMESTAMP NOT NULL DEFAULT now(),
      "orderId" integer NOT NULL REFERENCES "order"("id") ON DELETE RESTRICT,
      "idempotencyKey" character varying(100) NOT NULL, "outcome" character varying(16) NOT NULL,
      "success" boolean NOT NULL, "errorCode" character varying, "message" text NOT NULL,
      CONSTRAINT "local_attempt_order_key_unique" UNIQUE ("orderId", "idempotencyKey")
    )`);
    await queryRunner.query(`CREATE TABLE "local_return_request" (
      "id" SERIAL PRIMARY KEY, "createdAt" TIMESTAMP NOT NULL DEFAULT now(), "updatedAt" TIMESTAMP NOT NULL DEFAULT now(),
      "orderId" integer NOT NULL REFERENCES "order"("id") ON DELETE RESTRICT,
      "channelId" integer NOT NULL REFERENCES "channel"("id") ON DELETE RESTRICT,
      "orderCode" character varying NOT NULL, "customerId" integer NOT NULL REFERENCES "customer"("id") ON DELETE RESTRICT,
      "reason" text NOT NULL, "status" character varying NOT NULL DEFAULT 'REQUESTED', "staffNote" text,
      CONSTRAINT "local_return_order_unique" UNIQUE ("orderId")
    )`);
    await queryRunner.query(`CREATE TABLE "local_workflow_audit" (
      "id" SERIAL PRIMARY KEY, "createdAt" TIMESTAMP NOT NULL DEFAULT now(), "updatedAt" TIMESTAMP NOT NULL DEFAULT now(),
      "actorUserId" integer NOT NULL REFERENCES "user"("id") ON DELETE RESTRICT,
      "channelId" integer NOT NULL REFERENCES "channel"("id") ON DELETE RESTRICT,
      "orderId" integer REFERENCES "order"("id") ON DELETE RESTRICT,
      "action" character varying NOT NULL, "detail" jsonb NOT NULL
    )`);
  }
  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query('DROP TABLE "local_workflow_audit"');
    await queryRunner.query('DROP TABLE "local_return_request"');
    await queryRunner.query('DROP TABLE "local_payment_attempt"');
  }
}
