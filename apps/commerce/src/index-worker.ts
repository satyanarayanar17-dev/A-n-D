import 'reflect-metadata';
import { bootstrapWorker } from '@vendure/core';
import { assertLocalDevelopment } from './environment';
import { config } from './vendure-config';

async function main() {
  assertLocalDevelopment('Commerce worker startup');
  const worker = await bootstrapWorker(config);
  worker.app.enableShutdownHooks();
  await worker.startJobQueue();
  console.info('Local commerce worker started with a durable PostgreSQL job queue.');
}

main().catch(error => {
  console.error('Commerce worker failed to start:', error instanceof Error ? error.message : 'Unknown error');
  process.exitCode = 1;
});
