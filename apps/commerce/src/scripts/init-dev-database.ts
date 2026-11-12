import 'reflect-metadata';
import { bootstrap, runMigrations } from '@vendure/core';
import { Client } from 'pg';
import { assertEmptyDevelopmentSchema, assertLocalDevelopment, readEnvironment } from '../environment';
import { applicationPlugins, config } from '../vendure-config';

async function main() {
  assertLocalDevelopment('Development schema initialization');
  const client = new Client({ connectionString: readEnvironment().databaseUrl });
  await client.connect();
  try {
    const { rows } = await client.query<{ count: string }>(
      "SELECT count(*)::text AS count FROM information_schema.tables WHERE table_schema = 'public' AND table_type = 'BASE TABLE'",
    );
    assertEmptyDevelopmentSchema(Number(rows[0]?.count));
  } finally {
    await client.end();
  }
  const application = await bootstrap({
    ...config,
    // Create the original core baseline only. Custom application tables must be
    // created by their versioned migrations on both fresh and upgraded databases, so
    // every application plugin is excluded here (not one by one: a new plugin cannot be forgotten).
    plugins: config.plugins?.filter(plugin => !applicationPlugins.includes(plugin as typeof applicationPlugins[number])),
    // Worker bootstrap intentionally disables synchronize in Vendure. A brief
    // loopback-only server on an OS-assigned port creates core tables/defaults.
    apiOptions: { ...config.apiOptions, hostname: '127.0.0.1', port: 0 },
    dbConnectionOptions: { ...config.dbConnectionOptions, synchronize: true },
  });
  await application.close();
  const migrations = await runMigrations(config);
  console.info(`Initialized empty LOCAL development database and applied ${migrations.length} application migrations. Normal API/worker startup keeps synchronize:false.`);
}

main().catch(error => {
  console.error('Development database initialization failed:', error instanceof Error ? error.message : 'Unknown error');
  process.exitCode = 1;
});
