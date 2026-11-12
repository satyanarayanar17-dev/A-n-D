// Helpers for the checkout, payment, mail and marketing API specs. They sit beside helpers.ts (which they use)
// so that file stays exactly as the UI specs expect it. Nothing here prints a secret.
import { createHmac, randomBytes, randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { expect } from '@playwright/test';
import { Client } from 'pg';
import { forwardSignature } from '../../apps/commerce/src/plugins/local-workflows/forwarded-ip';
import { mintReceipt, RECEIPT_COOKIE_TTL_SECONDS } from '../../apps/commerce/src/plugins/local-workflows/receipt';
import { ApiClient, orderFields, prepareOrder, testAddress } from './helpers';

export { mintReceipt, RECEIPT_COOKIE_TTL_SECONDS };

// ------------------------------------------------------------------ environment and database

let cachedEnv: Record<string, string> | undefined;
/** apps/commerce/.env as a map. The values are used by tests and never logged. */
export async function commerceEnv(): Promise<Record<string, string>> {
  if (!cachedEnv) {
    const raw = await readFile(path.resolve('apps/commerce/.env'), 'utf8');
    cachedEnv = Object.fromEntries(raw.split(/\r?\n/).filter(line => /^[A-Z][A-Z0-9_]*=/.test(line)).map(line => {
      const at = line.indexOf('='); return [line.slice(0, at), line.slice(at + 1).replace(/^['"]|['"]$/g, '')];
    }));
  }
  return cachedEnv;
}

/** Direct, read-mostly SQL for facts the APIs deliberately do not expose (audit rows, subscription state, outbox rows). */
export async function sql<T = Record<string, any>>(query: string, params: unknown[] = []): Promise<T[]> {
  const client = new Client({ connectionString: process.env.DATABASE_URL || (await commerceEnv()).DATABASE_URL });
  await client.connect();
  try { return (await client.query(query, params)).rows as T[]; } finally { await client.end(); }
}

// ------------------------------------------------------------------ the mock gateway

export const mockOrigin = 'http://127.0.0.1:3003';

/** The mock's credentials: apps/commerce/.env, or the same COOKIE_SECRET derivation the application uses. */
export async function mockCredentials() {
  const env = await commerceEnv();
  const derive = (label: string) => createHmac('sha256', env.COOKIE_SECRET).update(`ad-mock-razorpay:${label}`).digest('hex');
  return {
    keyId: env.RAZORPAY_KEY_ID || `rzp_test_${derive('key-id').slice(0, 14)}`,
    keySecret: env.RAZORPAY_KEY_SECRET || derive('key-secret').slice(0, 32),
    webhookSecret: env.RAZORPAY_WEBHOOK_SECRET || derive('webhook-secret').slice(0, 32),
  };
}

export type PayOutcome = 'success' | 'failed' | 'authorized';
export type PayDelivery = 'client' | 'webhook' | 'both' | 'duplicate' | 'tamper' | 'none';
export type MockPayment = {
  ok: boolean; outcome: PayOutcome; deliver: PayDelivery; razorpay_order_id: string; razorpay_payment_id: string;
  razorpay_signature: string | null; webhooks: Array<{ event: string; eventId: string; delivered: Array<{ status: number }> }>;
};

/** The "customer" paying in Razorpay Checkout. Returns what the browser callback would hand the storefront. */
export async function mockPay(razorpayOrderId: string, options: { outcome?: PayOutcome; deliver?: PayDelivery; method?: 'card' | 'upi' } = {}): Promise<MockPayment> {
  const params = new URLSearchParams({ orderId: razorpayOrderId, outcome: options.outcome ?? 'success', deliver: options.deliver ?? 'client', ...(options.method ? { method: options.method } : {}) });
  const response = await fetch(`${mockOrigin}/__mock/pay?${params}`, { signal: AbortSignal.timeout(40_000) });
  expect(response.status).toBe(200);
  return response.json();
}
export async function mockControl(pathname: string, body: Record<string, unknown> = {}) {
  const response = await fetch(`${mockOrigin}${pathname}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body), signal: AbortSignal.timeout(40_000) });
  return { status: response.status, body: await response.json() };
}
/** An authenticated read of the mock's REST API, as the application would do it. */
export async function mockGet(pathname: string) {
  const { keyId, keySecret } = await mockCredentials();
  const response = await fetch(`${mockOrigin}/v1${pathname}`, { headers: { Authorization: `Basic ${Buffer.from(`${keyId}:${keySecret}`).toString('base64')}` } });
  return response.json();
}

// ------------------------------------------------------------------ clients and headers

/** An ApiClient that also sends fixed headers, e.g. the storefront's signed client-IP headers. */
export class HeaderApiClient extends ApiClient {
  constructor(api: 'shop' | 'admin' = 'shop', public extraHeaders: Record<string, string> = {}) { super(api); }
  async raw(query: string, variables: Record<string, unknown> = {}) {
    const response = await fetch(`http://127.0.0.1:3001/${this.api}-api`, {
      method: 'POST', headers: { 'Content-Type': 'application/json', ...this.extraHeaders, ...(this.token ? { Authorization: `Bearer ${this.token}` } : {}) },
      body: JSON.stringify({ query, variables }), signal: AbortSignal.timeout(30_000),
    });
    expect([200, 400]).toContain(response.status);
    const token = response.headers.get('vendure-auth-token');
    if (token) this.token = token;
    return response.json();
  }
}

/** Headers the storefront would send for a client at `ip`: X-AD-Client, X-AD-Ts and X-AD-Sig. */
export async function forwardedHeaders(ip: string): Promise<Record<string, string>> {
  const secret = (await commerceEnv()).FORWARD_SECRET;
  if (!secret) throw new Error('FORWARD_SECRET is not set in apps/commerce/.env. Run npm run setup:local.');
  const stamp = Math.floor(Date.now() / 1000);
  return { 'x-ad-client': ip, 'x-ad-ts': String(stamp), 'x-ad-sig': forwardSignature(secret, ip, stamp) };
}
/** A fresh documentation-range IPv4 address, so per-IP budgets never carry over between runs. */
export const randomClientIp = () => `198.51.100.${1 + (randomBytes(1)[0] % 250)}`;

// ------------------------------------------------------------------ checkout

export async function paymentConfig(client: ApiClient = new ApiClient()) {
  return (await client.query('{localPaymentConfig{mode razorpayKeyId simulatorEnabled mockOrigin}}')).localPaymentConfig as { mode: string; razorpayKeyId: string | null; simulatorEnabled: boolean; mockOrigin: string | null };
}

export const orderFieldsWithContact = orderFields;

/** Add a variant, set the guest's contact (first call attaches the email to the cart), addresses and the shipping method. */
export async function guestCheckout(client: ApiClient, variantId: string, email: string, quantity = 1, names: { firstName?: string; lastName?: string } = {}) {
  const order = await prepareOrder(client, variantId, quantity);
  const result = await setGuestCustomer(client, email, names);
  expect(result.__typename, JSON.stringify(result)).toBe('Order');
  return { ...order, customer: result.customer, id: order.id, code: order.code } as typeof order;
}

export async function setGuestCustomer(client: ApiClient, emailAddress: string, names: { firstName?: string; lastName?: string } = {}) {
  const data = await client.query(`mutation($input:CreateCustomerInput!){setCustomerForOrder(input:$input){__typename ... on Order{id code customer{id emailAddress firstName lastName}} ... on ErrorResult{errorCode message}}}`, {
    input: { emailAddress, firstName: names.firstName ?? 'Guest', lastName: names.lastName ?? 'Buyer' },
  });
  return data.setCustomerForOrder;
}

export const simulatePayment = async (client: ApiClient, orderId: string, outcome: 'success' | 'decline', key = randomUUID()) => {
  const data = await client.query(`mutation($id:ID!,$outcome:String!,$key:String!){simulateLocalPayment(orderId:$id,outcome:$outcome,idempotencyKey:$key){success errorCode message receipt order{${orderFields}}}}`, { id: orderId, outcome, key });
  return data.simulateLocalPayment;
};

export async function createRazorpaySession(client: ApiClient, orderId: string) {
  const data = await client.query(`mutation($id:ID!){createRazorpayOrder(orderId:$id){ok code message session{razorpayOrderId amountMinor currency keyId mode expiresAt prefill{name email contact}}}}`, { id: orderId });
  return data.createRazorpayOrder as { ok: boolean; code: string; message: string; session: null | { razorpayOrderId: string; amountMinor: number; currency: string; keyId: string; mode: string; expiresAt: string; prefill: { name: string | null; email: string | null; contact: string | null } } };
}

export async function confirmRazorpay(client: ApiClient, input: { orderCode: string; razorpayOrderId: string; razorpayPaymentId: string; razorpaySignature: string }) {
  const data = await client.query(`mutation($orderCode:String!,$o:String!,$p:String!,$s:String!){confirmRazorpayPayment(orderCode:$orderCode,razorpayOrderId:$o,razorpayPaymentId:$p,razorpaySignature:$s){ok code message status receipt order{id code state active totalWithTax payments{id state amount transactionId method}}}}`, {
    orderCode: input.orderCode, o: input.razorpayOrderId, p: input.razorpayPaymentId, s: input.razorpaySignature,
  });
  return data.confirmRazorpayPayment as { ok: boolean; code: string; message: string; status: string | null; receipt: string | null; order: null | { id: string; code: string; state: string; active: boolean; totalWithTax: number; payments: Array<{ id: string; state: string; amount: number; transactionId: string; method: string }> } };
}

const viewFields = `ok code message order{code state placedAt currencyCode totalQuantity subTotalWithTax shippingWithTax totalWithTax refundedTotal emailMasked canClaim claim{emailAddress firstName lastName}
  shippingAddress{fullName streetLine1 city postalCode countryCode phoneNumber} lines{id productVariantId productId productSlug productName variantName sku quantity unitPriceWithTax linePriceWithTax}
  payments{method state amount simulation} fulfillments{state method trackingCode} community{eligible accountRequired}}`;
export async function viewOrder(client: ApiClient, code: string, proof: { receipt?: string | null; email?: string | null } = {}) {
  const data = await client.query(`query($code:String!,$receipt:String,$email:String){localOrderView(code:$code,receipt:$receipt,email:$email){${viewFields}}}`, { code, receipt: proof.receipt ?? null, email: proof.email ?? null });
  return data.localOrderView as { ok: boolean; code: string; message: string; order: any | null };
}

/** The order as the admin sees it, including every payment and refund. */
export async function adminOrder(admin: ApiClient, orderId: string) {
  const data = await admin.query(`query($id:ID!){order(id:$id){id code state active totalWithTax customer{id emailAddress user{id verified}} payments{id state amount transactionId method refunds{id state total transactionId}} lines{id quantity productVariant{id}}}}`, { id: orderId });
  return data.order;
}

export async function setStock(admin: ApiClient, variantId: string, stockOnHand: number) {
  const data = await admin.query('mutation($input:[UpdateProductVariantInput!]!){updateProductVariants(input:$input){id stockOnHand}}', { input: [{ id: variantId, stockOnHand }] });
  expect(data.updateProductVariants[0].stockOnHand).toBe(stockOnHand);
}

// ------------------------------------------------------------------ mail

export type DevMessage = { id: string; createdAt: string; kind: string; recipient: string; subject: string; body: string; url: string };
export async function messagesFor(admin: ApiClient, email: string): Promise<DevMessage[]> {
  const data = await admin.query('{localDevelopmentMessages(take:100){id createdAt kind recipient subject body url}}');
  return data.localDevelopmentMessages.filter((message: DevMessage) => message.recipient === email);
}
/** Waits until at least `count` messages of `kind` exist for the recipient, then returns all of them (newest first). */
export async function waitForMessages(admin: ApiClient, email: string, kind: string, count = 1): Promise<DevMessage[]> {
  let found: DevMessage[] = [];
  await expect.poll(async () => { found = (await messagesFor(admin, email)).filter(message => message.kind === kind); return found.length; }, { timeout: 20_000, message: `${count} "${kind}" message(s) for the recipient` }).toBeGreaterThanOrEqual(count);
  return found.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

/**
 * Polls the admin API until the order reaches one of the states. (Not the public lookup: polling it by email would
 * be five failed guesses in two seconds and lock the order code, exactly as designed.)
 */
export async function waitForOrderState(admin: ApiClient, orderId: string, states: string[], timeout = 30_000) {
  let last: string | undefined;
  await expect.poll(async () => { last = (await adminOrder(admin, orderId))?.state; return last; }, { timeout, message: `order ${orderId} reaches ${states.join(' or ')}` }).toEqual(expect.stringMatching(new RegExp(`^(${states.join('|')})$`)));
  return last!;
}

export { testAddress };
