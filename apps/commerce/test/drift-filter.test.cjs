const { test } = require('node:test');
const assert = require('node:assert/strict');
require('ts-node/register/transpile-only');
const { applicationDrift, quotedIdentifiers, APPLICATION_TABLE } = require('../src/scripts/drift-filter');

test('quoted identifiers are extracted whole, including schema-qualified and escaped names', () => {
  assert.deepEqual(quotedIdentifiers('DROP INDEX "public"."IDX_abc123"'), ['public', 'IDX_abc123']);
  assert.deepEqual(quotedIdentifiers('ALTER TABLE "mail_outbox" ADD "kind" character varying(40) NOT NULL'), ['mail_outbox', 'kind']);
  assert.deepEqual(quotedIdentifiers('CREATE TABLE "we""ird" ()'), ['we"ird']);
  assert.deepEqual(quotedIdentifiers('SELECT 1'), []);
});

test('only statements touching application tables count as drift', () => {
  for (const name of ['local_payment_attempt', 'local_return_request', 'local_workflow_audit', 'razorpay_order', 'razorpay_payment', 'razorpay_webhook_event', 'payment_stock_hold', 'mail_outbox', 'marketing_subscription', 'ah_member', 'ah_poll_vote']) {
    assert.equal(APPLICATION_TABLE.test(name), true, name);
  }
  for (const name of ['order', 'customer', 'product_variant', 'payment', 'local', 'razorpay', 'ah_', 'xlocal_thing', 'job_record']) assert.equal(APPLICATION_TABLE.test(name), false, name);
  const queries = [
    'ALTER TABLE "mail_outbox" ALTER COLUMN "kind" TYPE character varying(41)',
    'ALTER TABLE "order" ADD "somethingElse" integer',
    'CREATE INDEX "IDX_core" ON "product_variant" ("sku")',
    'ALTER TABLE "razorpay_payment" ADD CONSTRAINT "x" FOREIGN KEY ("orderId") REFERENCES "order"("id")',
  ];
  assert.deepEqual(applicationDrift(queries), [queries[0], queries[3]]);
  assert.deepEqual(applicationDrift([]), []);
});

test('a DROP INDEX never names its table, so the index map decides', () => {
  const queries = ['DROP INDEX "public"."IDX_on_ours"', 'DROP INDEX "public"."IDX_on_core"', 'DROP INDEX "public"."IDX_unknown"'];
  const map = new Map([['IDX_on_ours', 'razorpay_order'], ['IDX_on_core', 'product_variant']]);
  assert.deepEqual(applicationDrift(queries, map), [queries[0]]);
  assert.deepEqual(applicationDrift(queries), [], 'without a map nothing can be attributed');
});
