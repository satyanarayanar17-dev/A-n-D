import 'server-only';
import { request, orderFields, decorateOrder, type Order } from './commerce';

export type Address = { id: string; fullName: string | null; streetLine1: string; streetLine2: string | null; city: string | null; province: string | null; postalCode: string | null; phoneNumber: string | null; country: { code: string; name: string }; defaultShippingAddress: boolean };
export type Customer = { id: string; firstName: string; lastName: string; emailAddress: string; phoneNumber: string | null; user: { verified: boolean } | null; addresses: Address[]; orders: { totalItems: number; items: OrderSummary[] } };
export type OrderSummary = { id: string; code: string; state: string; active: boolean; orderPlacedAt: string | null; totalWithTax: number; currencyCode: string; totalQuantity: number };
export type CheckoutOrder = Order & OrderSummary & { customer: { id: string; emailAddress: string; firstName: string; lastName: string } | null; shippingWithTax: number; shippingAddress: { fullName: string; streetLine1: string; streetLine2: string; city: string; province: string; postalCode: string; country: string; countryCode: string; phoneNumber: string } | null; shippingLines: { shippingMethod: { id: string; name: string } }[]; fulfillments: { id: string; state: string; method: string; trackingCode: string | null }[]; payments: { id: string; state: string; amount: number; refunds: { id: string; state: string; total: number }[] }[] };
export type ShippingQuote = { id: string; code: string; name: string; description: string; priceWithTax: number };
export type FormState = { ok: boolean; message: string };
export const emptyState: FormState = { ok: false, message: '' };
const summaryFields = 'id code state active orderPlacedAt totalWithTax currencyCode totalQuantity';
export const checkoutFields = `${orderFields} active orderPlacedAt totalWithTax shippingWithTax customer { id emailAddress firstName lastName } shippingAddress { fullName streetLine1 streetLine2 city province postalCode country countryCode phoneNumber } shippingLines { shippingMethod { id name } } fulfillments { id state method trackingCode } payments { id state amount refunds { id state total } }`;
const addressFields = 'id fullName streetLine1 streetLine2 city province postalCode phoneNumber country { code name } defaultShippingAddress';

export async function getCustomer(skip = 0): Promise<{ customer: Customer | null; online: boolean }> {
  try {
    const data = await request<{ activeCustomer: Customer | null }>(`query MyAccount($skip: Int!) { activeCustomer { id firstName lastName emailAddress phoneNumber user { verified } addresses { ${addressFields} } orders(options: { take: 20, skip: $skip, filter: { active: { eq: false } }, sort: { createdAt: DESC } }) { totalItems items { ${summaryFields} } } } }`, { skip }, { session: true });
    return { customer: data.activeCustomer, online: true };
  } catch { return { customer: null, online: false }; }
}

export async function getCheckout(): Promise<{ order: CheckoutOrder | null; methods: ShippingQuote[]; countries: { code: string; name: string }[]; online: boolean }> {
  try {
    const data = await request<{ activeOrder: CheckoutOrder | null; eligibleShippingMethods: ShippingQuote[]; availableCountries: { code: string; name: string }[] }>(`query Checkout { activeOrder { ${checkoutFields} } eligibleShippingMethods { id code name description priceWithTax } availableCountries { code name } }`, {}, { session: true });
    return { order: decorateOrder(data.activeOrder), methods: data.eligibleShippingMethods, countries: data.availableCountries, online: true };
  } catch { return { order: null, methods: [], countries: [], online: false }; }
}

export async function getOwnedOrder(code: string, customerId: string): Promise<CheckoutOrder | null> {
  if (!/^[A-Za-z0-9_-]{1,80}$/.test(code)) return null;
  const data = await request<{ orderByCode: CheckoutOrder | null }>(`query MyOrder($code: String!) { orderByCode(code: $code) { ${checkoutFields} } }`, { code }, { session: true });
  // Guest-order confirmation access exists in Vendure; do not expose it through this account-only storefront.
  return data.orderByCode?.customer?.id === customerId ? data.orderByCode : null;
}

export function statusLabel(state: string) { return state.replace(/([a-z])([A-Z])/g, '$1 $2'); }
