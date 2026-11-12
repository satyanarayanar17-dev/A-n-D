import { RequestContext } from '@vendure/core';
import { createHmac } from 'node:crypto';
import { readEnvironment } from '../../environment';
import { verifyForwardedClient } from './forwarded-ip';
import { deriveKey } from './receipt';

/** The storefront's signed client IP for this request, or null (no secret, no/forged/stale headers, direct caller). */
export function forwardedClientIp(ctx: RequestContext): string | null {
  return verifyForwardedClient(ctx.req?.headers, readEnvironment().forwardSecret);
}

/** HMAC of an address with a derived key, so a stored value can be compared but never reversed to an IP. */
export function hashClientIp(ip: string): string {
  return createHmac('sha256', deriveKey(readEnvironment().cookieSecret, 'ad-ip-v1')).update(ip).digest('hex');
}
