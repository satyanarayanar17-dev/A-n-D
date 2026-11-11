import { config as loadDotEnv } from 'dotenv';
import path from 'node:path';

export const commerceDirectory = path.resolve(__dirname, '..');
if (process.env.AD_COMMERCE_METADATA_ONLY !== '1') {
  loadDotEnv({ path: path.join(commerceDirectory, '.env'), quiet: true });
}

function required(name: string): string {
  const value = process.env[name]?.trim();
  if (!value) throw new Error(`Missing ${name}. Configure apps/commerce/.env before starting.`);
  return value;
}

function loopbackUrl(name: string, value: string, protocol: 'http:' | 'postgres:'): URL {
  let parsed: URL;
  try { parsed = new URL(value); } catch { throw new Error(`${name} must be a valid URL.`); }
  const protocolOk = protocol === 'postgres:'
    ? ['postgres:', 'postgresql:'].includes(parsed.protocol)
    : parsed.protocol === protocol;
  if (!protocolOk || parsed.hostname !== '127.0.0.1') {
    throw new Error(`${name} must use ${protocol} and the loopback host 127.0.0.1 for this development foundation.`);
  }
  if (parsed.search || parsed.hash) {
    throw new Error(`${name} must not contain query parameters or fragments.`);
  }
  if (protocol === 'http:' && (parsed.username || parsed.password || parsed.pathname !== '/')) {
    throw new Error(`${name} must be a plain HTTP origin without credentials or a path.`);
  }
  return parsed;
}

/** This application intentionally cannot run a production commerce service yet. */
export function assertLocalDevelopment(operation: string): void {
  if (process.env.AD_COMMERCE_METADATA_ONLY === '1' || process.env.APP_ENV !== 'development' || process.env.NODE_ENV === 'production') {
    throw new Error(`${operation} is restricted to local development. Production requires implemented and verified payment, shipping, tax, email, MFA, backup and security controls; no environment flag can bypass this gate.`);
  }
}

export function assertEmptyDevelopmentSchema(tableCount: number): void {
  if (!Number.isSafeInteger(tableCount) || tableCount !== 0) {
    throw new Error('Refusing to synchronize a non-empty or unknown database schema. Use reviewed migrations for existing data.');
  }
}

export function readEnvironment() {
  // Dashboard's build scans the commerce schema without running an API. These are
  // deliberately nonfunctional metadata, not runtime fallback credentials.
  if (process.env.AD_COMMERCE_METADATA_ONLY === '1') {
    return {
      databaseUrl: 'postgresql://metadata_only:NOT_A_DATABASE_CREDENTIAL@127.0.0.1:1/angels_demons',
      shopOrigin: 'http://127.0.0.1:3000',
      mediaOrigin: 'http://127.0.0.1:3000',
      cookieSecret: 'METADATA_ONLY_NOT_A_RUNTIME_COOKIE_SECRET',
      superadminUsername: 'metadata-only.invalid',
      superadminPassword: 'METADATA_ONLY_NOT_A_RUNTIME_PASSWORD',
      apiOrigin: 'http://127.0.0.1:3001',
      dashboardOrigin: 'http://127.0.0.1:3002',
    } as const;
  }
  if (required('APP_ENV') !== 'development') {
    throw new Error('Only APP_ENV=development is supported by this foundation. Production is deliberately disabled.');
  }
  const databaseUrl = required('DATABASE_URL');
  const database = loopbackUrl('DATABASE_URL', databaseUrl, 'postgres:');
  if (database.pathname !== '/angels_demons' || database.port !== '55432' || database.username !== 'ad_dev' || !database.password) {
    throw new Error('DATABASE_URL must target the local angels_demons database as ad_dev on port 55432 and include a password.');
  }
  const shopOrigin = loopbackUrl('SHOP_ORIGIN', required('SHOP_ORIGIN'), 'http:').origin;
  const mediaOrigin = loopbackUrl('ORIGINAL_MEDIA_ORIGIN', required('ORIGINAL_MEDIA_ORIGIN'), 'http:').origin;
  const cookieSecret = required('COOKIE_SECRET');
  const superadminPassword = required('SUPERADMIN_PASSWORD');
  if ([databaseUrl, cookieSecret, superadminPassword].some(value => value.includes('REPLACE_'))) {
    throw new Error('Replace all example credentials with independently generated random secrets.');
  }
  if (cookieSecret.length < 32) throw new Error('COOKIE_SECRET must contain at least 32 random characters.');
  if (superadminPassword.length < 20) throw new Error('SUPERADMIN_PASSWORD must contain at least 20 random characters.');
  return {
    databaseUrl,
    shopOrigin,
    mediaOrigin,
    cookieSecret,
    superadminUsername: required('SUPERADMIN_USERNAME'),
    superadminPassword,
    apiOrigin: 'http://127.0.0.1:3001',
    dashboardOrigin: 'http://127.0.0.1:3002',
  } as const;
}
