import 'server-only';
import { request } from './commerce';

/**
 * Typed wrappers for the checkout, payment and order-view operations of the commerce API.
 * Expected conditions (a declined card, a wrong email, a rate limit) come back as `{ ok, code, message }`
 * payloads rather than GraphQL errors, so nothing here turns a normal outcome into "the shop is offline".
 */

export type PaymentMode = 'simulator' | 'razorpay-mock' | 'razorpay-test';
export type PaymentConfig = { mode: PaymentMode; razorpayKeyId: string | null; simulatorEnabled: boolean; mockOrigin: string | null };

export async function getPaymentConfig(): Promise<PaymentConfig | null> {
  try {
    const data = await request<{ localPaymentConfig: PaymentConfig }>('query PaymentConfig { localPaymentConfig { mode razorpayKeyId simulatorEnabled mockOrigin } }');
    return data.localPaymentConfig;
  } catch { return null; }
}

export type PaymentSession = { razorpayOrderId: string; amountMinor: number; currency: string; keyId: string; mode: string; expiresAt: string; prefill: { name: string | null; email: string | null; contact: string | null } };
export type SessionResult = { ok: boolean; code: string; message: string; session: PaymentSession | null };

export async function createPaymentSession(orderId: string): Promise<SessionResult> {
  const data = await request<{ createRazorpayOrder: SessionResult }>(
    'mutation PaymentSession($id: ID!) { createRazorpayOrder(orderId: $id) { ok code message session { razorpayOrderId amountMinor currency keyId mode expiresAt prefill { name email contact } } } }',
    { id: orderId }, { session: true, writeSession: true });
  return data.createRazorpayOrder;
}

export type ConfirmResult = { ok: boolean; code: string; message: string; status: 'PAID' | 'PENDING' | 'FAILED' | 'REFUND_INITIATED' | null; receipt: string | null; order: { id: string; code: string; state: string } | null };
export type PaymentProof = { orderCode: string; razorpayOrderId: string; razorpayPaymentId: string; razorpaySignature: string };

export async function confirmPayment(proof: PaymentProof): Promise<ConfirmResult> {
  const data = await request<{ confirmRazorpayPayment: ConfirmResult }>(
    'mutation ConfirmPayment($orderCode: String!, $o: String!, $p: String!, $s: String!) { confirmRazorpayPayment(orderCode: $orderCode, razorpayOrderId: $o, razorpayPaymentId: $p, razorpaySignature: $s) { ok code message status receipt order { id code state } } }',
    { orderCode: proof.orderCode, o: proof.razorpayOrderId, p: proof.razorpayPaymentId, s: proof.razorpaySignature }, { session: true, writeSession: true });
  return data.confirmRazorpayPayment;
}

export type OrderViewLine = { id: string; productVariantId: string; productId: string; productSlug: string | null; productName: string; variantName: string; sku: string; quantity: number; unitPriceWithTax: number; linePriceWithTax: number; imageUrl: string | null };
export type OrderView = {
  code: string; state: string; placedAt: string | null; currencyCode: string; totalQuantity: number;
  subTotalWithTax: number; shippingWithTax: number; totalWithTax: number; refundedTotal: number; emailMasked: string;
  shippingAddress: { fullName: string | null; streetLine1: string | null; streetLine2: string | null; city: string | null; province: string | null; postalCode: string | null; countryCode: string | null; phoneNumber: string | null };
  lines: OrderViewLine[];
  payments: { method: string; state: string; amount: number; simulation: boolean }[];
  fulfillments: { state: string; method: string; trackingCode: string | null }[];
  canClaim: boolean; claim: { emailAddress: string; firstName: string; lastName: string } | null;
  community: { eligible: boolean; accountRequired: boolean };
};
export type OrderViewResult = { ok: boolean; code: string; message: string; order: OrderView | null };

const viewFields = `ok code message order { code state placedAt currencyCode totalQuantity subTotalWithTax shippingWithTax totalWithTax refundedTotal emailMasked
  shippingAddress { fullName streetLine1 streetLine2 city province postalCode countryCode phoneNumber }
  lines { id productVariantId productId productSlug productName variantName sku quantity unitPriceWithTax linePriceWithTax imageUrl }
  payments { method state amount simulation } fulfillments { state method trackingCode }
  canClaim claim { emailAddress firstName lastName } community { eligible accountRequired } }`;

/** One public lookup: prove it with the signed receipt (this browser or the email link) or with the order's email address. */
export async function getOrderView(code: string, proof: { receipt?: string | null; email?: string | null }): Promise<OrderViewResult> {
  try {
    const data = await request<{ localOrderView: OrderViewResult }>(`query OrderView($code: String!, $receipt: String, $email: String) { localOrderView(code: $code, receipt: $receipt, email: $email) { ${viewFields} } }`,
      { code, receipt: proof.receipt ?? null, email: proof.email ?? null }, { session: true });
    return data.localOrderView;
  } catch { return { ok: false, code: 'UNAVAILABLE', message: 'The shop could not be reached. Nothing about your order has changed.', order: null }; }
}

export type MarketingResult = { ok: boolean; code: string; message: string; kind: string | null; topic: string | null };
