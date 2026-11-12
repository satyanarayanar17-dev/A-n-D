import { RazorpayEnvironment } from '../../environment';
import { RAZORPAY_ORDER_ID, RAZORPAY_PAYMENT_ID, RAZORPAY_REFUND_ID } from './validation';

export const GATEWAY_TIMEOUT_MS = 8000;

export interface GatewayOrder { id: string; amount: number; amount_paid: number; currency: string; receipt: string | null; status: string; notes?: Record<string, unknown> }
export interface GatewayPayment {
  id: string; order_id: string | null; amount: number; currency: string; status: string; captured?: boolean; method?: string | null;
  amount_refunded?: number; error_code?: string | null; error_description?: string | null;
}
export interface GatewayRefund { id: string; payment_id: string; amount: number; currency?: string; status: string; receipt?: string | null }

/** A response from the gateway that says no (4xx/5xx) or could not be understood. `transient` means retrying later may work. */
export class RazorpayApiError extends Error {
  constructor(message: string, readonly status: number | null, readonly code: string | null, readonly transient: boolean) { super(message); this.name = 'RazorpayApiError'; }
}

type Fetch = typeof fetch;

/**
 * Minimal Razorpay REST client: Basic auth, an 8 second timeout on every call, and retries only for GET requests
 * (a POST that timed out may still have happened, so it is never repeated blindly; callers reconcile instead).
 * The base URL is validated by environment.ts: a loopback mock or Razorpay's test API, nothing else.
 */
export class RazorpayClient {
  constructor(private readonly settings: Pick<RazorpayEnvironment, 'keyId' | 'keySecret' | 'apiBase'>, private readonly fetchImpl: Fetch = fetch) {}

  private async request<T>(method: 'GET' | 'POST', pathname: string, body?: Record<string, unknown>): Promise<T> {
    const attempts = method === 'GET' ? 3 : 1;
    let last: unknown;
    for (let attempt = 1; attempt <= attempts; attempt++) {
      try {
        const response = await this.fetchImpl(`${this.settings.apiBase}${pathname}`, {
          method,
          headers: {
            Authorization: `Basic ${Buffer.from(`${this.settings.keyId}:${this.settings.keySecret}`).toString('base64')}`,
            Accept: 'application/json',
            ...(body ? { 'Content-Type': 'application/json' } : {}),
          },
          body: body ? JSON.stringify(body) : undefined,
          signal: AbortSignal.timeout(GATEWAY_TIMEOUT_MS),
          redirect: 'error',
        });
        const text = await response.text();
        let json: { error?: { code?: string; description?: string } } & Record<string, unknown> = {};
        try { json = text ? JSON.parse(text) : {}; } catch { /* handled below */ }
        if (response.ok) return json as T;
        const transient = response.status >= 500 || response.status === 429;
        const error = new RazorpayApiError(json.error?.description ?? `Gateway answered ${response.status}.`, response.status, json.error?.code ?? null, transient);
        if (!transient) throw error;
        last = error;
      } catch (error) {
        if (error instanceof RazorpayApiError && !error.transient) throw error;
        last = error instanceof RazorpayApiError ? error : new RazorpayApiError(error instanceof Error ? error.message : 'Gateway unreachable.', null, null, true);
      }
      if (attempt < attempts) await new Promise(resolve => setTimeout(resolve, 150 * attempt));
    }
    throw last;
  }

  createOrder(input: { amount: number; currency: string; receipt: string; notes?: Record<string, string> }) {
    return this.request<GatewayOrder>('POST', '/orders', input);
  }
  fetchOrder(orderId: string) {
    if (!RAZORPAY_ORDER_ID.test(orderId)) throw new RazorpayApiError('Malformed gateway order id.', null, null, false);
    return this.request<GatewayOrder>('GET', `/orders/${orderId}`);
  }
  async fetchOrderPayments(orderId: string): Promise<GatewayPayment[]> {
    if (!RAZORPAY_ORDER_ID.test(orderId)) throw new RazorpayApiError('Malformed gateway order id.', null, null, false);
    return (await this.request<{ items?: GatewayPayment[] }>('GET', `/orders/${orderId}/payments`)).items ?? [];
  }
  fetchPayment(paymentId: string) {
    if (!RAZORPAY_PAYMENT_ID.test(paymentId)) throw new RazorpayApiError('Malformed gateway payment id.', null, null, false);
    return this.request<GatewayPayment>('GET', `/payments/${paymentId}`);
  }
  capturePayment(paymentId: string, amount: number, currency: string) {
    if (!RAZORPAY_PAYMENT_ID.test(paymentId)) throw new RazorpayApiError('Malformed gateway payment id.', null, null, false);
    return this.request<GatewayPayment>('POST', `/payments/${paymentId}/capture`, { amount, currency });
  }
  refundPayment(paymentId: string, input: { amount: number; speed: 'normal' | 'optimum'; receipt: string; notes?: Record<string, string> }) {
    if (!RAZORPAY_PAYMENT_ID.test(paymentId)) throw new RazorpayApiError('Malformed gateway payment id.', null, null, false);
    return this.request<GatewayRefund>('POST', `/payments/${paymentId}/refund`, input);
  }
  async fetchPaymentRefunds(paymentId: string): Promise<GatewayRefund[]> {
    if (!RAZORPAY_PAYMENT_ID.test(paymentId)) throw new RazorpayApiError('Malformed gateway payment id.', null, null, false);
    return (await this.request<{ items?: GatewayRefund[] }>('GET', `/payments/${paymentId}/refunds`)).items ?? [];
  }
  fetchRefund(refundId: string) {
    if (!RAZORPAY_REFUND_ID.test(refundId)) throw new RazorpayApiError('Malformed gateway refund id.', null, null, false);
    return this.request<GatewayRefund>('GET', `/refunds/${refundId}`);
  }
}
