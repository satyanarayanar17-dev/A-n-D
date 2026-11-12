import { createHmac, timingSafeEqual } from 'node:crypto';
import net from 'node:net';

// Pure module. The storefront (the only trusted caller) signs the client IP it observed; commerce accepts
// it only with a fresh timestamp and a valid HMAC. Without FORWARD_SECRET nothing is ever trusted, and
// the caller falls back to the socket address (always 127.0.0.1 in local development).

export const FORWARD_MAX_AGE_SECONDS = 60;

export const FORWARD_HEADERS = { client: 'x-ad-client', timestamp: 'x-ad-ts', signature: 'x-ad-sig' } as const;

export function forwardSignature(secret: string, ip: string, timestampSeconds: number): string {
  return createHmac('sha256', secret).update(`${ip}|${timestampSeconds}`).digest('hex');
}

type HeaderBag = Record<string, string | string[] | undefined>;
const single = (value: string | string[] | undefined) => (typeof value === 'string' ? value : undefined);

/** Returns the signed client IP, or null for anything missing, stale, forged or malformed. */
export function verifyForwardedClient(headers: HeaderBag | undefined, secret: string | null, nowMs: number = Date.now()): string | null {
  if (!secret || !headers) return null;
  const ip = single(headers[FORWARD_HEADERS.client]);
  const stamp = single(headers[FORWARD_HEADERS.timestamp]);
  const signature = single(headers[FORWARD_HEADERS.signature]);
  if (!ip || !stamp || !signature || ip.length > 45 || !net.isIP(ip) || !/^\d{1,12}$/.test(stamp) || !/^[0-9a-f]{64}$/.test(signature)) return null;
  const seconds = Number(stamp);
  if (Math.abs(Math.floor(nowMs / 1000) - seconds) > FORWARD_MAX_AGE_SECONDS) return null;
  const expected = Buffer.from(forwardSignature(secret, ip, seconds), 'hex');
  const given = Buffer.from(signature, 'hex');
  return given.length === expected.length && timingSafeEqual(given, expected) ? ip : null;
}
