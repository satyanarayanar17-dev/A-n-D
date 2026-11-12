import { createHash, timingSafeEqual } from 'node:crypto';

// Pure rules for guest checkout, order lookup and claiming. No Vendure imports, so they are unit-testable.

/** Trim, NFKC, lowercase. This is the form used for comparison and for marketing/mail keys. */
export function normalizeEmail(value: unknown): string {
  return typeof value === 'string' ? value.normalize('NFKC').trim().toLowerCase() : '';
}

/** Deliberately simple: one @, a dotted domain, no whitespace or control characters, RFC 5321 length. */
export function isPlausibleEmail(normalized: string): boolean {
  if (normalized.length < 6 || normalized.length > 254) return false;
  if (/[\s\u0000-\u001f\u007f<>(),;:\\"[\]]/.test(normalized)) return false;
  const at = normalized.indexOf('@');
  if (at < 1 || at !== normalized.lastIndexOf('@') || at > 64) return false;
  const domain = normalized.slice(at + 1);
  return /^[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)+$/.test(domain) || /^xn--/.test(domain);
}

/** Constant-time comparison of two normalised addresses (SHA-256 first, so the lengths never differ). */
export function emailsMatch(given: unknown, actual: unknown): boolean {
  const a = createHash('sha256').update(normalizeEmail(given)).digest();
  const b = createHash('sha256').update(normalizeEmail(actual)).digest();
  const both = normalizeEmail(given) !== '' && normalizeEmail(actual) !== '';
  return timingSafeEqual(a, b) && both;
}

/** m***@example.com: enough for the owner to recognise it, not enough to learn the address. */
export function maskEmail(value: string): string {
  const normalized = normalizeEmail(value);
  const at = normalized.indexOf('@');
  if (at < 1) return '***';
  return `${normalized[0]}***${normalized.slice(at)}`;
}

export type GuestOrderFacts = {
  /** ctx.session.activeOrderId: the order this anonymous session is working on. */
  sessionActiveOrderId: string | number | null | undefined;
  orderId: string | number;
  customerEmail: string | null | undefined;
  /** True when the order's Customer is linked to a registered User account. */
  customerHasUser: boolean;
};

/**
 * An anonymous caller may act on an order only when it is the very order their session owns, the guest
 * supplied a contact email, and that Customer is not a registered account (those must sign in).
 */
export function guestMayActOnOrder(facts: GuestOrderFacts): boolean {
  if (facts.sessionActiveOrderId === null || facts.sessionActiveOrderId === undefined || facts.sessionActiveOrderId === '') return false;
  if (String(facts.sessionActiveOrderId) !== String(facts.orderId)) return false;
  if (!normalizeEmail(facts.customerEmail)) return false;
  return !facts.customerHasUser;
}

/** A guest order can be claimed by registering with the same email, unless the viewer is already signed in. */
export function canClaimOrder(customerHasUser: boolean, viewerSignedIn: boolean): boolean {
  return !customerHasUser && !viewerSignedIn;
}

/**
 * The address book is only ever written for a verified account. An unverified registration or a guest
 * Customer must not accumulate saved addresses (someone could register that email later).
 */
export function mayWriteAddressBook(customer: { hasUser: boolean; userVerified: boolean }): boolean {
  return customer.hasUser && customer.userVerified;
}

export type ViewAuthorization = 'owner' | 'receipt' | 'email' | 'none';

/** Which proof, if any, entitles a viewer to a placed order's details. Receipt and owner proofs are never rate-limited by guessing. */
export function viewAuthorization(proof: { signedInOwner: boolean; receiptValid: boolean; emailMatches: boolean }): ViewAuthorization {
  if (proof.signedInOwner) return 'owner';
  if (proof.receiptValid) return 'receipt';
  if (proof.emailMatches) return 'email';
  return 'none';
}

/** Order codes are short, uppercase-ish tokens. Anything else is rejected before it reaches the database. */
export function isOrderCodeShape(code: unknown): code is string {
  return typeof code === 'string' && /^[A-Za-z0-9_-]{4,64}$/.test(code);
}
