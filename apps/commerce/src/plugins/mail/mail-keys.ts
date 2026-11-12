import { createHash } from 'node:crypto';

// Pure. A dedupe key says "this is the same email as that one": the outbox has a UNIQUE index on it, so
// replaying a payment, a webhook or an event can never produce a second message.

const short = (token: string) => createHash('sha256').update(token).digest('hex').slice(0, 16);

export const dedupeKeys = {
  /** One per issued token: a new request (new token) is a new mail, a replay of the same event is not. */
  account: (kind: 'verification' | 'password-reset' | 'email-change', userId: number | string, token: string) => `${kind}:${userId}:${short(token)}`,
  orderConfirmation: (orderCode: string) => `order-confirmation:${orderCode}`,
  communityInvitation: (customerId: number | string) => `community-invitation:${customerId}`,
  newsletterConfirm: (subscriptionId: number | string, token: string) => `newsletter-confirm:${subscriptionId}:${short(token)}`,
  notifyConfirm: (subscriptionId: number | string, token: string) => `notify-confirm:${subscriptionId}:${short(token)}`,
  dropLive: (dropSlug: string, subscriptionId: number | string) => `drop-live:${dropSlug}:${subscriptionId}`,
  paymentAutoRefund: (razorpayPaymentId: string) => `payment-auto-refund:${razorpayPaymentId}`,
  /** At most one reply notification per thread per member per clock hour. */
  threadReply: (threadId: number | string, memberId: number | string, nowMs: number) => `thread-reply:${threadId}:${memberId}:${Math.floor(nowMs / 3_600_000)}`,
};

export const MAX_DEDUPE_KEY_LENGTH = 200;
