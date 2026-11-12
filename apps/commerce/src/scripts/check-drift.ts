import 'reflect-metadata';
import { bootstrapWorker, TransactionalConnection } from '@vendure/core';
import { assertLocalDevelopment } from '../environment';
import { config } from '../vendure-config';
import { applicationDrift } from './drift-filter';

/**
 * Read-only: asks TypeORM which statements would reconcile the database with the entities, then reports
 * only those that touch tables this application owns. Run after migrations (and in CI after the seed).
 */
async function main() {
  assertLocalDevelopment('Schema drift check');
  const worker = await bootstrapWorker(config);
  try {
    const { rawConnection } = worker.app.get(TransactionalConnection);
    const pending = await rawConnection.driver.createSchemaBuilder().log();
    const queries = pending.upQueries.map(query => query.query);
    const indexes = await rawConnection.query('SELECT indexname, tablename FROM pg_indexes WHERE schemaname = current_schema()') as Array<{ indexname: string; tablename: string }>;
    const ours = applicationDrift(queries, new Map(indexes.map(index => [index.indexname, index.tablename])));
    if (ours.length) {
      console.error(`Schema drift in application tables (${ours.length} statement(s) would change the database):`);
      for (const query of ours) console.error(`  ${query}`);
      process.exitCode = 1;
    } else {
      console.info(`No drift in application tables. (${queries.length - ours.length} unrelated Vendure statement(s) ignored.)`);
    }
  } finally {
    await worker.app.close();
  }
}

main().catch(error => {
  console.error('Drift check failed:', error instanceof Error ? error.message : 'Unknown error');
  process.exitCode = 1;
});
