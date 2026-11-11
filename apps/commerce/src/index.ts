import 'reflect-metadata';
import { bootstrap } from '@vendure/core';
import { assertLocalDevelopment } from './environment';
import { config } from './vendure-config';

async function main() {
  assertLocalDevelopment('Commerce API startup');
  const app = await bootstrap(config);
  app.enableShutdownHooks();
  console.info('Local commerce API: http://127.0.0.1:3001/shop-api — test-payment simulator and fixture shipping only; no real money or carrier booking.');
}

main().catch(error => {
  console.error('Commerce API failed to start:', error instanceof Error ? error.message : 'Unknown error');
  process.exitCode = 1;
});
