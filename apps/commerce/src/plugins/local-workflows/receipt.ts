import { createHmac, hkdfSync, timingSafeEqual } from 'node:crypto';

// Pure module: no Vendure, no environment, no clock except the injected `nowMs`. The secret is always a parameter.

/** HKDF-SHA256 sub-key per purpose, so one COOKIE_SECRET never signs two different kinds of token. */
export function deriveKey(secret: string, label: string): Buffer {
  return Buffer.from(hkdfSync('sha256', secret, '', label, 32));
}

export const RECEIPT_LABEL = 'ad-receipt-v1';
/** A receipt in an HttpOnly cookie. */
export const RECEIPT_COOKIE_TTL_SECONDS = 48 * 60 * 60;
/** A receipt in an email link (the customer may come back much later). */
export const RECEIPT_LINK_TTL_SECONDS = 30 * 24 * 60 * 60;

const base64url = (value: Buffer | string) => Buffer.from(value).toString('base64url');
const BASE64URL = /^[A-Za-z0-9_-]+$/;

/**
 * A receipt proves "this browser completed (or was sent the link for) order <code>". Format:
 * base64url(JSON {c: code, e: expiry epoch seconds}) + "." + base64url(HMAC-SHA256(HKDF(COOKIE_SECRET), first part)).
 * It is bound to one order code and carries no personal data.
 */
export function mintReceipt(secret: string, orderCode: string, ttlSeconds: number, nowMs: number = Date.now()): string {
  if (!orderCode || !/^[A-Za-z0-9_-]{4,64}$/.test(orderCode)) throw new Error('A valid order code is required for a receipt.');
  if (!Number.isSafeInteger(ttlSeconds) || ttlSeconds <= 0 || ttlSeconds > RECEIPT_LINK_TTL_SECONDS) throw new Error('Receipt lifetime out of range.');
  const payload = base64url(JSON.stringify({ c: orderCode, e: Math.floor(nowMs / 1000) + ttlSeconds }));
  return `${payload}.${base64url(createHmac('sha256', deriveKey(secret, RECEIPT_LABEL)).update(payload).digest())}`;
}

/** True only for an untampered, unexpired receipt that was minted for exactly this order code. */
export function verifyReceipt(secret: string, token: unknown, orderCode: string, nowMs: number = Date.now()): boolean {
  if (typeof token !== 'string' || token.length < 10 || token.length > 400) return false;
  const parts = token.split('.');
  if (parts.length !== 2 || !BASE64URL.test(parts[0]) || !BASE64URL.test(parts[1])) return false;
  const expected = createHmac('sha256', deriveKey(secret, RECEIPT_LABEL)).update(parts[0]).digest();
  const given = Buffer.from(parts[1], 'base64url');
  // Length first: timingSafeEqual throws on different lengths, and the length of a MAC is not a secret.
  if (given.length !== expected.length || !timingSafeEqual(given, expected)) return false;
  let claims: unknown;
  try { claims = JSON.parse(Buffer.from(parts[0], 'base64url').toString('utf8')); } catch { return false; }
  if (!claims || typeof claims !== 'object') return false;
  const { c, e } = claims as { c?: unknown; e?: unknown };
  if (typeof c !== 'string' || c !== orderCode || typeof e !== 'number' || !Number.isSafeInteger(e)) return false;
  const remainingSeconds = e - Math.floor(nowMs / 1000);
  // Expired, or claiming a lifetime no honest minting would produce.
  return remainingSeconds > 0 && remainingSeconds <= RECEIPT_LINK_TTL_SECONDS;
}
