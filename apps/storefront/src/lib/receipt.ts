import 'server-only';
import { cookies } from 'next/headers';

/**
 * A receipt is the signed, order-bound proof the commerce API mints when a payment settles. It lives in an HttpOnly
 * cookie (one per order, 48 hours), so this browser can reopen its confirmation page without an account, while
 * nobody else can: the API checks the signature, the order code and the expiry on every read.
 */
const secure = process.env.NODE_ENV === 'production';
const RECEIPT_MAX_AGE = 48 * 60 * 60;

export const validOrderCode = (code: unknown): code is string => typeof code === 'string' && /^[A-Za-z0-9_-]{4,64}$/.test(code);
const cookieName = (code: string) => `${secure ? '__Host-' : ''}ad-rc-${code}`;
/** A token as the API mints it: two base64url parts. Anything else is not stored or sent. */
export const validReceipt = (receipt: unknown): receipt is string => typeof receipt === 'string' && receipt.length >= 10 && receipt.length <= 400 && /^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/.test(receipt);

export async function readReceipt(code: string): Promise<string | null> {
  if (!validOrderCode(code)) return null;
  const value = (await cookies()).get(cookieName(code))?.value;
  return validReceipt(value) ? value : null;
}

/** Server actions and route handlers only. */
export async function storeReceipt(code: string, receipt: string | null | undefined): Promise<void> {
  if (!validOrderCode(code) || !validReceipt(receipt)) return;
  (await cookies()).set(cookieName(code), receipt, { httpOnly: true, secure, sameSite: 'lax', path: '/', maxAge: RECEIPT_MAX_AGE });
}
