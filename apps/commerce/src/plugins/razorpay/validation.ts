// Pure module: the rules that decide whether a gateway payment may settle a Vendure order. Used twice on purpose,
// once when settlement is attempted and again inside the payment handler from freshly loaded rows, so neither a
// caller's arguments nor a stale snapshot can make a mismatched payment count.

export const ORDER_PAYABLE_STATE = 'ArrangingPayment';
export const SETTLED_ORDER_STATES: readonly string[] = ['PaymentAuthorized', 'PaymentSettled', 'PartiallyShipped', 'Shipped', 'PartiallyDelivered', 'Delivered'];

export type BindingProblem =
  | 'UNKNOWN_SESSION' | 'SESSION_SUPERSEDED' | 'ORDER_MISMATCH' | 'GATEWAY_ORDER_MISMATCH'
  | 'AMOUNT_MISMATCH' | 'CURRENCY_MISMATCH' | 'ORDER_ALREADY_PAID' | 'ORDER_NOT_PAYABLE' | 'PAYMENT_NOT_CAPTURED' | 'PAYMENT_ID_REUSED';

export interface BindingFacts {
  order: { id: number | string; state: string; totalWithTax: number; currencyCode: string };
  /** The razorpay_order row for the gateway order the payment claims to belong to; null when we never created it. */
  session: { orderId: number | string; razorpayOrderId: string; amountMinor: number; currency: string; status: string } | null;
  gateway: { orderId: string | null; paymentId: string; amount: number; currency: string; status: string; captured?: boolean };
  /** True when a Vendure Payment already carries this gateway payment id. */
  paymentIdAlreadyUsed: boolean;
}

/** Null when the payment matches the order exactly; otherwise the first rule it breaks. Order of checks is deliberate. */
export function bindingProblem(facts: BindingFacts): BindingProblem | null {
  const { order, session, gateway } = facts;
  if (!session) return 'UNKNOWN_SESSION';
  if (facts.paymentIdAlreadyUsed) return 'PAYMENT_ID_REUSED';
  if (String(session.orderId) !== String(order.id)) return 'ORDER_MISMATCH';
  if (gateway.orderId !== session.razorpayOrderId) return 'GATEWAY_ORDER_MISMATCH';
  if (gateway.status !== 'captured') return 'PAYMENT_NOT_CAPTURED';
  if (session.currency !== 'INR' || gateway.currency !== 'INR' || order.currencyCode !== 'INR' || session.currency !== gateway.currency || session.currency !== order.currencyCode) return 'CURRENCY_MISMATCH';
  if (!Number.isSafeInteger(gateway.amount) || gateway.amount !== session.amountMinor || session.amountMinor !== order.totalWithTax) return 'AMOUNT_MISMATCH';
  if (SETTLED_ORDER_STATES.includes(order.state)) return 'ORDER_ALREADY_PAID';
  if (session.status !== 'CREATED') return 'SESSION_SUPERSEDED';
  if (order.state !== ORDER_PAYABLE_STATE) return 'ORDER_NOT_PAYABLE';
  return null;
}

export const BINDING_MESSAGES: Record<BindingProblem, string> = {
  UNKNOWN_SESSION: 'The payment does not belong to any checkout session of this store.',
  SESSION_SUPERSEDED: 'The cart changed after this payment session started.',
  ORDER_MISMATCH: 'The payment belongs to a different order.',
  GATEWAY_ORDER_MISMATCH: 'The payment was made against a different gateway order.',
  AMOUNT_MISMATCH: 'The amount paid does not match the order total.',
  CURRENCY_MISMATCH: 'The payment currency does not match the order.',
  ORDER_ALREADY_PAID: 'The order was already paid by another payment.',
  ORDER_NOT_PAYABLE: 'The order is no longer waiting for payment.',
  PAYMENT_NOT_CAPTURED: 'The gateway has not captured this payment.',
  PAYMENT_ID_REUSED: 'This gateway payment was already applied to an order.',
};

export type ExpectedShape = { ok: true } | { ok: false; problem: string };

/** Gateway identifiers are opaque but have a known shape. Anything else is rejected before it touches the database or a URL. */
export const RAZORPAY_ORDER_ID = /^order_[A-Za-z0-9]{6,40}$/;
export const RAZORPAY_PAYMENT_ID = /^pay_[A-Za-z0-9]{6,40}$/;
export const RAZORPAY_REFUND_ID = /^rfnd_[A-Za-z0-9]{6,40}$/;

export function idsAreWellFormed(ids: { orderId?: unknown; paymentId?: unknown }): boolean {
  return (ids.orderId === undefined || (typeof ids.orderId === 'string' && RAZORPAY_ORDER_ID.test(ids.orderId)))
    && (ids.paymentId === undefined || (typeof ids.paymentId === 'string' && RAZORPAY_PAYMENT_ID.test(ids.paymentId)));
}
