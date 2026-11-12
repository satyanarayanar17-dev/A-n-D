import 'server-only';
import { createHmac } from 'node:crypto';
import net from 'node:net';
import { cookies, headers as requestHeaders } from 'next/headers';
import { catalog } from '@angels-demons/catalog';
import { pairIndex } from '@angels-demons/catalog/pairs';
import { describeLine, type LineDisplay } from './order-lines.ts';
import { cache } from 'react';
import { mapCommerceProduct, offlineProduct, validProductSlug, type Product, type ShopProduct, type LineProduct } from './product-data';
export type { Product, ShopProduct, Variant } from './product-data';

const endpoint = process.env.COMMERCE_API_URL || 'http://127.0.0.1:3001/shop-api';
const secure = process.env.NODE_ENV === 'production';
const sessionCookie = secure ? '__Host-ad-cart' : 'ad-cart';

export type Order = { id: string; code: string; state: string; totalQuantity: number; currencyCode: string; subTotalWithTax: number; lines: { id: string; quantity: number; unitPriceWithTax: number; linePriceWithTax: number; featuredAsset: { preview: string } | null; productVariant: { id: string; name: string; product: LineProduct }; display?: LineDisplay }[] };
type ErrorResult = { errorCode: string; message: string; __typename: string };
type GraphQLPayload<T> = { data?: T; errors?: { message: string }[] };

const productFields = `id slug name description enabled featuredAsset { preview } assets { preview } customFields { legacyId realm slogan frontCutout backCutout } variants { id name priceWithTax currencyCode stockLevel options { code name } }`;
export const orderFields = `id code state totalQuantity currencyCode subTotalWithTax lines { id quantity unitPriceWithTax linePriceWithTax featuredAsset { preview } productVariant { id name product { slug name featuredAsset { preview } customFields { legacyId realm frontCutout } } } }`;

/**
 * The commerce API only ever sees this server's address, so per-client limits (order lookup, newsletter, sign-in)
 * would otherwise share one bucket. Behind a trusted proxy the real client address is signed and forwarded; without
 * FORWARD_SECRET and TRUSTED_PROXY_HOPS >= 1 nothing is forwarded (local development).
 */
async function forwardedClient(): Promise<Record<string, string>> {
  const secret = process.env.FORWARD_SECRET;
  const hops = Number(process.env.TRUSTED_PROXY_HOPS ?? 0);
  if (!secret || !Number.isInteger(hops) || hops < 1) return {};
  try {
    const chain = ((await requestHeaders()).get('x-forwarded-for') ?? '').split(',').map(part => part.trim()).filter(Boolean);
    const ip = chain[chain.length - hops];
    if (!ip || ip.length > 45 || !net.isIP(ip)) return {};
    const stamp = Math.floor(Date.now() / 1000);
    return { 'x-ad-client': ip, 'x-ad-ts': String(stamp), 'x-ad-sig': createHmac('sha256', secret).update(`${ip}|${stamp}`).digest('hex') };
  } catch { return {}; } // outside a request (build, metadata): nothing to forward
}

export async function request<T>(query: string, variables: Record<string, unknown> = {}, options: { session?: boolean; writeSession?: boolean } = {}): Promise<T> {
  const jar = options.session ? await cookies() : null;
  const token = jar?.get(sessionCookie)?.value;
  const headers: Record<string, string> = { 'Content-Type': 'application/json', ...(await forwardedClient()) };
  if (token) headers.Authorization = `Bearer ${token}`;
  const response = await fetch(endpoint, {
    method: 'POST', headers, body: JSON.stringify({ query, variables }),
    cache: 'no-store', signal: AbortSignal.timeout(8000),
  });
  if (!response.ok) throw new Error('Commerce service unavailable.');
  const payload = await response.json() as GraphQLPayload<T>;
  if (payload.errors?.length || !payload.data) throw new Error('Commerce request could not be completed.');
  const refreshedToken = response.headers.get('vendure-auth-token');
  if (options.writeSession && refreshedToken && jar) {
    jar.set(sessionCookie, refreshedToken, { httpOnly: true, secure, sameSite: 'lax', path: '/', maxAge: 60 * 60 * 24 * 7 });
  }
  return payload.data;
}

export async function clearSession() {
  // __Host- cookies also require Secure when being expired; preserve the same scope.
  (await cookies()).set(sessionCookie, '', { httpOnly: true, secure, sameSite: 'lax', path: '/', maxAge: 0, expires: new Date(0) });
}

export async function getProducts(): Promise<{ products: Product[]; online: boolean; limited: boolean }> {
  try {
    const published: ShopProduct[] = [];
    let total = 0;
    // Bound the local wardrobe payload; fetch all pages through the 1,000-record preview cap.
    for (let skip = 0; skip < 1000; skip += 100) {
      const data = await request<{ products: { totalItems: number; items: ShopProduct[] } }>(`query StorefrontProducts($skip: Int!) { products(options: { take: 100, skip: $skip, sort: { createdAt: ASC } }) { totalItems items { ${productFields} } } }`, { skip });
      total = data.products.totalItems; published.push(...data.products.items);
      if (data.products.items.length < 100 || published.length >= total) break;
    }
    const seen = new Set<string>();
    const products = published.map(item => mapCommerceProduct(item, catalog, pairIndex)).filter((item): item is Product => !!item).filter(item => !seen.has(item.id) && !!seen.add(item.id));
    return { products, online: true, limited: total > published.length };
  } catch {
    return { products: catalog.map(item => offlineProduct(item, pairIndex)), online: false, limited: false };
  }
}

export const getProduct = cache(async (slug: string): Promise<{ product: Product | null; online: boolean }> => {
  if (!validProductSlug(slug)) return { product: null, online: true };
  const original = catalog.find(item => item.id === slug);
  try {
    const data = await request<{ product: ShopProduct | null }>(`query StorefrontProduct($slug: String!) { product(slug: $slug) { ${productFields} } }`, { slug });
    return { product: data.product ? mapCommerceProduct(data.product, catalog, pairIndex) : null, online: true };
  } catch {
    return { product: original ? offlineProduct(original, pairIndex) : null, online: false };
  }
});

/** Adds display names, sides and drops to order lines so client components never need the overlay. */
export function decorateOrder<T extends Order | ErrorResult | null>(value: T): T {
  if (!value || !('lines' in value)) return value;
  return { ...value, lines: value.lines.map(line => ({ ...line, display: describeLine(pairIndex, line) })) } as T;
}

export async function getOrder(): Promise<{ order: Order | null; online: boolean }> {
  // An absent cookie means no customer cart exists: do not create anonymous sessions on every page view.
  if (!(await cookies()).has(sessionCookie)) return { order: null, online: true };
  try {
    const data = await request<{ activeOrder: Order | null }>(`query CurrentBag { activeOrder { ${orderFields} } }`, {}, { session: true });
    return { order: decorateOrder(data.activeOrder), online: true };
  } catch { return { order: null, online: false }; }
}

export async function changeOrder(action: 'add' | 'adjust' | 'remove', id: string, quantity = 1): Promise<Order | ErrorResult> {
  const mutation = action === 'add' ? 'addItemToOrder(productVariantId: $id, quantity: $quantity)' : action === 'adjust' ? 'adjustOrderLine(orderLineId: $id, quantity: $quantity)' : 'removeOrderLine(orderLineId: $id)';
  const variables = action === 'remove' ? { id } : { id, quantity };
  const declarations = action === 'remove' ? '$id: ID!' : '$id: ID!, $quantity: Int!';
  const data = await request<{ result: Order | ErrorResult }>(`mutation ChangeBag(${declarations}) { result: ${mutation} { __typename ... on Order { ${orderFields} } ... on ErrorResult { errorCode message } } }`, variables, { session: true, writeSession: true });
  return decorateOrder(data.result);
}
