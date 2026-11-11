import 'reflect-metadata';
import { runMigrations } from '@vendure/core';
import { assertLocalDevelopment } from '../environment';
import { config } from '../vendure-config';

async function main() {
  assertLocalDevelopment('Database migration');
  const migrations = await runMigrations(config);
  console.info(`Applied ${migrations.length} reviewed migrations.`);
}

main().catch(error => {
  console.error('Migration failed:', error instanceof Error ? error.message : 'Unknown error');
  process.exitCode = 1;
});
