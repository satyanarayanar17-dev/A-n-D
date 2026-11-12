import { createHmac, timingSafeEqual } from 'node:crypto';

// Pure module. Razorpay signs two different things with two different secrets:
//  - the browser Checkout result: HMAC-SHA256 hex of "<order_id>|<payment_id>" with the KEY SECRET;
//  - a webhook delivery: HMAC-SHA256 hex of the exact RAW request body with the WEBHOOK SECRET.
// Both comparisons are length-checked then constant-time. A webhook must be verified against the bytes that
// arrived: re-serialising a parsed body changes whitespace/key order and (correctly) fails verification.

const HEX_SIGNATURE = /^[0-9a-f]{64}$/;

export function hmacHex(secret: string, message: string | Buffer): string {
  return createHmac('sha256', secret).update(message).digest('hex');
}

function sameSignature(expectedHex: string, given: unknown): boolean {
  if (typeof given !== 'string' || !HEX_SIGNATURE.test(given)) return false;
  const expected = Buffer.from(expectedHex, 'hex');
  const actual = Buffer.from(given, 'hex');
  return actual.length === expected.length && timingSafeEqual(actual, expected);
}

export function paymentSignature(keySecret: string, razorpayOrderId: string, razorpayPaymentId: string): string {
  return hmacHex(keySecret, `${razorpayOrderId}|${razorpayPaymentId}`);
}

export function verifyPaymentSignature(keySecret: string, razorpayOrderId: unknown, razorpayPaymentId: unknown, signature: unknown): boolean {
  if (typeof razorpayOrderId !== 'string' || typeof razorpayPaymentId !== 'string' || !razorpayOrderId || !razorpayPaymentId) return false;
  // "|" separates the two ids, so an id containing it could shift the boundary between them.
  if (razorpayOrderId.includes('|') || razorpayPaymentId.includes('|')) return false;
  return sameSignature(paymentSignature(keySecret, razorpayOrderId, razorpayPaymentId), signature);
}

export function webhookSignature(webhookSecret: string, rawBody: Buffer): string {
  return hmacHex(webhookSecret, rawBody);
}

export function verifyWebhookSignature(webhookSecret: string, rawBody: unknown, signature: unknown): boolean {
  if (!Buffer.isBuffer(rawBody)) return false;
  return sameSignature(webhookSignature(webhookSecret, rawBody), signature);
}
