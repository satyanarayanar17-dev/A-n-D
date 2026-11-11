import { spawnSync } from 'node:child_process';
import { readFile, writeFile, mkdir, access, unlink } from 'node:fs/promises';
import path from 'node:path';
import { root, localDirectory, parseEnv, validateLocalDatabase } from './local-config.mjs';

const action = process.argv[2];
if (!['start', 'stop'].includes(action)) throw new Error('Use local-database.mjs start or stop.');
const env = parseEnv(await readFile(path.join(root, 'apps/commerce/.env'), 'utf8'));
const url = validateLocalDatabase(env);
const data = path.join(localDirectory, 'postgres');
const bin = process.env.PG_BIN || '';
const executable = name => bin ? path.join(bin, name + (process.platform === 'win32' ? '.exe' : '')) : name;
const run = (name, args, options = {}) => {
  const result = spawnSync(executable(name), args, { windowsHide: true, encoding: 'utf8', timeout: 90000, ...options });
  if (result.error) throw new Error(`${name} could not run. Install PostgreSQL tools or set PG_BIN to their directory. ${result.error.message}`);
  if (result.status !== 0 && !options.allowFailure) throw new Error(`${name} failed: ${result.stderr || result.stdout}`);
  return result;
};
await mkdir(localDirectory, { recursive: true });
if (action === 'stop') {
  let exists = true;
  try { await access(path.join(data, 'PG_VERSION')); } catch { exists = false; }
  if (!exists || run('pg_ctl', ['-D', data, 'status'], { allowFailure: true }).status !== 0) console.log('Isolated local database is already stopped.');
  else { run('pg_ctl', ['-D', data, '-m', 'fast', '-w', 'stop']); console.log('Stopped only this repository’s isolated database.'); }
} else {
  let initialized = true;
  try { await access(path.join(data, 'PG_VERSION')); } catch { initialized = false; }
  if (!initialized) {
    const passwordFile = path.join(localDirectory, 'postgres-init-secret');
    await writeFile(passwordFile, decodeURIComponent(url.password), { flag: 'wx', mode: 0o600 });
    try { run('initdb', ['-D', data, '-U', 'ad_dev', '--auth=scram-sha-256', '--encoding=UTF8', '--locale=C', '--pwfile='+passwordFile]); }
    finally { await unlink(passwordFile); }
  }
  if (run('pg_ctl', ['-D', data, 'status'], { allowFailure: true }).status !== 0) run('pg_ctl', ['-D', data, '-l', path.join(localDirectory, 'postgres.log'), '-o', '-h 127.0.0.1 -p 55432', '-w', 'start'], { stdio: 'ignore' });
  const pgEnv = { ...process.env, PGPASSWORD: decodeURIComponent(url.password) };
  const connection = ['-h', '127.0.0.1', '-p', '55432', '-U', 'ad_dev'];
  const found = run('psql', [...connection, '-d', 'postgres', '-tAc', "SELECT 1 FROM pg_database WHERE datname = 'angels_demons'"], { env: pgEnv });
  if (found.stdout.trim() !== '1') run('createdb', [...connection, 'angels_demons'], { env: pgEnv });
  console.log('Isolated PostgreSQL is ready at 127.0.0.1:55432. No existing server/database was changed.');
}
