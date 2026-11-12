import { createHash, createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import { deriveKey } from '../local-workflows/receipt';

// Pure helpers for marketing tokens. Confirmation tokens are random and single use (only a SHA-256 is stored).
// Unsubscribe tokens are stateless HMACs, so an old email keeps working and unsubscribing twice is harmless.

export type MarketingTokenKind = 'NEWSLETTER' | 'DROP_NOTIFY';
export const UNSUBSCRIBE_LABEL = 'ad-unsub-v1';
export const CONFIRM_TOKEN_TTL_MS = 7 * 24 * 60 * 60 * 1000;

export function newConfirmToken(): string { return randomBytes(32).toString('base64url'); }
export function hashConfirmToken(token: string): string { return createHash('sha256').update(token).digest('hex'); }
export function isConfirmTokenShape(token: unknown): token is string { return typeof token === 'string' && /^[A-Za-z0-9_-]{43}$/.test(token); }

const b64 = (value: string | Buffer) => Buffer.from(value).toString('base64url');

export function makeUnsubscribeToken(secret: string, subject: { email: string; kind: MarketingTokenKind; topic: string }): string {
  const payload = b64(JSON.stringify([subject.email, subject.kind, subject.topic]));
  return `${payload}.${b64(createHmac('sha256', deriveKey(secret, UNSUBSCRIBE_LABEL)).update(payload).digest())}`;
}

export function verifyUnsubscribeToken(secret: string, token: unknown): { email: string; kind: MarketingTokenKind; topic: string } | null {
  if (typeof token !== 'string' || token.length < 8 || token.length > 700) return null;
  const parts = token.split('.');
  if (parts.length !== 2 || !/^[A-Za-z0-9_-]+$/.test(parts[0]) || !/^[A-Za-z0-9_-]+$/.test(parts[1])) return null;
  const expected = createHmac('sha256', deriveKey(secret, UNSUBSCRIBE_LABEL)).update(parts[0]).digest();
  const given = Buffer.from(parts[1], 'base64url');
  if (given.length !== expected.length || !timingSafeEqual(given, expected)) return null;
  try {
    const [email, kind, topic] = JSON.parse(Buffer.from(parts[0], 'base64url').toString('utf8')) as unknown[];
    if (typeof email !== 'string' || typeof topic !== 'string' || (kind !== 'NEWSLETTER' && kind !== 'DROP_NOTIFY')) return null;
    return { email, kind, topic };
  } catch { return null; }
}

/** Drop slugs are only ever used as an opaque key: lowercase words joined by single hyphens. */
export function isTopicSlug(value: unknown): value is string {
  return typeof value === 'string' && value.length >= 1 && value.length <= 64 && /^[a-z0-9]+(-[a-z0-9]+)*$/.test(value);
}

/** Where a signup came from ("footer", "drop-teaser"): a label for reporting, never interpreted. */
export function isSourceLabel(value: unknown): value is string {
  return typeof value === 'string' && /^[a-z0-9]+(-[a-z0-9]+)*$/.test(value) && value.length <= 40;
}
