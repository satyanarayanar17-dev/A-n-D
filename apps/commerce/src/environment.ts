import { config as loadDotEnv } from 'dotenv';
import { createHmac } from 'node:crypto';
import path from 'node:path';

export const commerceDirectory = path.resolve(__dirname, '..');
if (process.env.AD_COMMERCE_METADATA_ONLY !== '1') {
  loadDotEnv({ path: path.join(commerceDirectory, '.env'), quiet: true });
}

/** `simulator` is the code default: the local test simulator only, no gateway of any kind. */
export type PaymentMode = 'simulator' | 'razorpay-mock' | 'razorpay-test';
export const PAYMENT_MODES: readonly PaymentMode[] = ['simulator', 'razorpay-mock', 'razorpay-test'];
export const MOCK_RAZORPAY_API_BASE = 'http://127.0.0.1:3003/v1';
export const RAZORPAY_TEST_API_BASE = 'https://api.razorpay.com/v1';
/** The only mail transport that exists: a private, ignored local file outbox. A real provider needs a gate review first. */
export type MailTransportName = 'local-file';

export interface RazorpayEnvironment {
  keyId: string;
  keySecret: string;
  webhookSecret: string;
  apiBase: string;
}

export interface AppEnvironment {
  databaseUrl: string;
  shopOrigin: string;
  mediaOrigin: string;
  cookieSecret: string;
  superadminUsername: string;
  superadminPassword: string;
  apiOrigin: string;
  dashboardOrigin: string;
  paymentMode: PaymentMode;
  /** Null in simulator mode: no Razorpay setting is read or required there. */
  razorpay: RazorpayEnvironment | null;
  paymentHoldMinutes: number;
  /** Null disables trust in forwarded client IP headers entirely (the safe default). */
  forwardSecret: string | null;
  mailTransport: MailTransportName;
}

function required(name: string): string {
  const value = process.env[name]?.trim();
  if (!value) throw new Error(`Missing ${name}. Configure apps/commerce/.env before starting.`);
  return value;
}

function optional(name: string): string | undefined {
  const value = process.env[name]?.trim();
  return value ? value : undefined;
}

/**
 * Deterministic local-only Razorpay mock credentials, derived from COOKIE_SECRET so a developer who
 * only sets PAYMENT_MODE=razorpay-mock gets a working pair of processes. tools/mock-razorpay.mjs
 * carries an identical derivation (a unit test keeps them equal). They are never valid anywhere else.
 */
export function deriveMockRazorpayCredentials(cookieSecret: string): Omit<RazorpayEnvironment, 'apiBase'> {
  const derive = (label: string) => createHmac('sha256', cookieSecret).update(`ad-mock-razorpay:${label}`).digest('hex');
  return {
    keyId: `rzp_test_${derive('key-id').slice(0, 14)}`,
    keySecret: derive('key-secret').slice(0, 32),
    webhookSecret: derive('webhook-secret').slice(0, 32),
  };
}

function readPaymentMode(): PaymentMode {
  const value = optional('PAYMENT_MODE') ?? 'simulator';
  if (!(PAYMENT_MODES as readonly string[]).includes(value)) {
    throw new Error('PAYMENT_MODE must be simulator, razorpay-mock or razorpay-test.');
  }
  return value as PaymentMode;
}

function readRazorpay(mode: PaymentMode, cookieSecret: string): RazorpayEnvironment | null {
  const keyId = optional('RAZORPAY_KEY_ID');
  // A live key is refused in every mode, even when it would be unused, so it can never sit in .env unnoticed.
  if (keyId && /^rzp_live_/i.test(keyId)) {
    throw new Error('RAZORPAY_KEY_ID is a live key. Live keys are never accepted by this development application.');
  }
  if (mode === 'simulator') return null;
  const derived = mode === 'razorpay-mock' ? deriveMockRazorpayCredentials(cookieSecret) : undefined;
  const resolved = {
    keyId: keyId ?? derived?.keyId,
    keySecret: optional('RAZORPAY_KEY_SECRET') ?? derived?.keySecret,
    webhookSecret: optional('RAZORPAY_WEBHOOK_SECRET') ?? derived?.webhookSecret,
    apiBase: optional('RAZORPAY_API_BASE') ?? (mode === 'razorpay-mock' ? MOCK_RAZORPAY_API_BASE : RAZORPAY_TEST_API_BASE),
  };
  for (const [name, value] of [['RAZORPAY_KEY_ID', resolved.keyId], ['RAZORPAY_KEY_SECRET', resolved.keySecret], ['RAZORPAY_WEBHOOK_SECRET', resolved.webhookSecret]] as const) {
    if (!value) throw new Error(`Missing ${name}. PAYMENT_MODE=${mode} needs it; razorpay-test keys are never derived.`);
    if (value.includes('REPLACE_')) throw new Error('Replace all example credentials with independently generated random secrets.');
  }
  if (!/^rzp_test_[A-Za-z0-9]{6,40}$/.test(resolved.keyId!)) {
    throw new Error('RAZORPAY_KEY_ID must be a Razorpay test key (rzp_test_...).');
  }
  if (resolved.keySecret!.length < 16) throw new Error('RAZORPAY_KEY_SECRET must contain at least 16 characters.');
  if (resolved.webhookSecret!.length < 16) throw new Error('RAZORPAY_WEBHOOK_SECRET must contain at least 16 characters.');
  return { keyId: resolved.keyId!, keySecret: resolved.keySecret!, webhookSecret: resolved.webhookSecret!, apiBase: validateRazorpayBase(mode, resolved.apiBase) };
}

/** Mock mode: a loopback http base ending in /v1. Test mode: exactly Razorpay's test API. Nothing else. */
export function validateRazorpayBase(mode: Exclude<PaymentMode, 'simulator'>, value: string): string {
  if (mode === 'razorpay-test') {
    if (value !== RAZORPAY_TEST_API_BASE) throw new Error(`RAZORPAY_API_BASE must be exactly ${RAZORPAY_TEST_API_BASE} in razorpay-test mode.`);
    return value;
  }
  let parsed: URL;
  try { parsed = new URL(value); } catch { throw new Error('RAZORPAY_API_BASE must be a valid URL.'); }
  if (parsed.protocol !== 'http:' || parsed.hostname !== '127.0.0.1' || parsed.username || parsed.password || parsed.search || parsed.hash || parsed.pathname !== '/v1' || value.endsWith('/v1/')) {
    throw new Error('RAZORPAY_API_BASE must be a loopback http URL such as http://127.0.0.1:3003/v1 in razorpay-mock mode.');
  }
  return `${parsed.origin}/v1`;
}

function readHoldMinutes(): number {
  const raw = optional('PAYMENT_HOLD_MINUTES');
  if (raw === undefined) return 15;
  const minutes = Number(raw);
  if (!/^\d{1,3}$/.test(raw) || !Number.isSafeInteger(minutes) || minutes < 1 || minutes > 120) {
    throw new Error('PAYMENT_HOLD_MINUTES must be a whole number of minutes from 1 to 120.');
  }
  return minutes;
}

function readForwardSecret(): string | null {
  const value = optional('FORWARD_SECRET');
  if (!value) return null;
  if (value.includes('REPLACE_')) throw new Error('Replace all example credentials with independently generated random secrets.');
  if (value.length < 32) throw new Error('FORWARD_SECRET must contain at least 32 random characters.');
  return value;
}

function readMailTransport(): MailTransportName {
  const value = optional('MAIL_TRANSPORT') ?? 'local-file';
  if (value !== 'local-file') throw new Error('MAIL_TRANSPORT must be local-file. No outbound mail provider is implemented; adding one needs a gate review.');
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

export function readEnvironment(): AppEnvironment {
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
      paymentMode: 'simulator',
      razorpay: null,
      paymentHoldMinutes: 15,
      forwardSecret: null,
      mailTransport: 'local-file',
    };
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
  const paymentMode = readPaymentMode();
  return {
    databaseUrl,
    shopOrigin,
    mediaOrigin,
    cookieSecret,
    superadminUsername: required('SUPERADMIN_USERNAME'),
    superadminPassword,
    apiOrigin: 'http://127.0.0.1:3001',
    dashboardOrigin: 'http://127.0.0.1:3002',
    paymentMode,
    razorpay: readRazorpay(paymentMode, cookieSecret),
    paymentHoldMinutes: readHoldMinutes(),
    forwardSecret: readForwardSecret(),
    mailTransport: readMailTransport(),
  };
}
