import path from 'node:path';
import { fileURLToPath } from 'node:url';
export const root = fileURLToPath(new URL('../', import.meta.url));
export const localDirectory = path.join(root, '.local');

export function parseEnv(text) {
  return Object.fromEntries(text.split(/\r?\n/).filter(line => /^[A-Z][A-Z0-9_]*=/.test(line)).map(line => {
    const split = line.indexOf('=');
    return [line.slice(0, split), line.slice(split + 1).replace(/^['"]|['"]$/g, '')];
  }));
}

export function validateLocalDatabase(env) {
  if (env.APP_ENV !== 'development') throw new Error('Local database tools require APP_ENV=development.');
  let url;
  try { url = new URL(env.DATABASE_URL || ''); }
  catch { throw new Error('DATABASE_URL must be a valid local PostgreSQL URL.'); }
  if (!['postgres:', 'postgresql:'].includes(url.protocol) || url.hostname !== '127.0.0.1' || url.port !== '55432' || url.pathname !== '/angels_demons' || url.username !== 'ad_dev' || !url.password || url.search || url.hash) {
    throw new Error('Local database tools only manage ad_dev@127.0.0.1:55432/angels_demons. Other databases are never modified.');
  }
  return url;
}
