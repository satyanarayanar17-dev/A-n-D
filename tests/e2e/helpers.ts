import { readFile } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import path from 'node:path';
import { expect } from '@playwright/test';

export const customerPassword = 'Local-E2E-only-Password-42!';
export const orderFields = `id code state active totalQuantity subTotalWithTax shippingWithTax totalWithTax currencyCode
  customer { id emailAddress } lines { id quantity productVariant { id name } }
  shippingAddress { fullName city countryCode } billingAddress { fullName city countryCode }
  payments { id state amount transactionId refunds { id state total } }
  fulfillments { id state method trackingCode }`;

export class ApiClient {
  token: string | undefined;
  constructor(public api: 'shop' | 'admin' = 'shop') {}
  async raw(query: string, variables: Record<string, unknown> = {}) {
    const response = await fetch(`http://127.0.0.1:3001/${this.api}-api`, {
      method: 'POST', headers: { 'Content-Type': 'application/json', ...(this.token ? { Authorization: `Bearer ${this.token}` } : {}) },
      body: JSON.stringify({ query, variables }), signal: AbortSignal.timeout(30_000),
    });
    expect([200, 400]).toContain(response.status);
    const token = response.headers.get('vendure-auth-token');
    if (token) this.token = token;
    return response.json();
  }
  async query(query: string, variables: Record<string, unknown> = {}) {
    const payload = await this.raw(query, variables);
    if (payload.errors?.length) throw new Error(payload.errors.map((error: { message: string }) => error.message).join('; '));
    return payload.data;
  }
}

export async function adminCredentials() {
  const raw = await readFile(path.resolve('apps/commerce/.env'), 'utf8');
  const env = Object.fromEntries(raw.split(/\r?\n/).filter(line => /^[A-Z_]+=/.test(line)).map(line => {
    const at = line.indexOf('='); return [line.slice(0, at), line.slice(at + 1)];
  }));
  return {
    username: process.env.SUPERADMIN_USERNAME || env.SUPERADMIN_USERNAME,
    password: process.env.SUPERADMIN_PASSWORD || env.SUPERADMIN_PASSWORD,
  };
}

export async function adminClient() {
  const client = new ApiClient('admin');
  const data = await client.query('mutation($username:String!,$password:String!){login(username:$username,password:$password){__typename ... on CurrentUser{id}}}', await adminCredentials());
  expect(data.login.__typename).toBe('CurrentUser');
  return client;
}

export function uniqueEmail(prefix = 'e2e') { return `${prefix}-${randomUUID()}@example.invalid`; }

export async function messageUrl(admin: ApiClient, email: string, pathname: string) {
  let result: string | undefined;
  await expect.poll(async () => {
    const data = await admin.query('{localDevelopmentMessages(take:100){recipient url createdAt}}');
    result = data.localDevelopmentMessages
      .filter((message: { recipient: string; url: string }) => message.recipient === email && new URL(message.url).pathname === pathname)
      .sort((a: { createdAt: string }, b: { createdAt: string }) => b.createdAt.localeCompare(a.createdAt))[0]?.url;
    return Boolean(result);
  }, { timeout: 15_000, message: 'A private development message is available to the administrator' }).toBe(true);
  return result!;
}

export async function registerCustomer(admin: ApiClient, prefix = 'e2e') {
  const email = uniqueEmail(prefix);
  const client = new ApiClient();
  const registered = await client.query('mutation($input:RegisterCustomerInput!){registerCustomerAccount(input:$input){__typename ... on Success{success}}}', {
    input: { firstName: 'Local', lastName: 'Test', emailAddress: email, password: customerPassword },
  });
  expect(registered.registerCustomerAccount.__typename).toBe('Success');
  const url = await messageUrl(admin, email, '/account/verify');
  return { client, email, token: new URL(url).searchParams.get('token')!, url };
}

export async function verifiedCustomer(admin: ApiClient, prefix = 'e2e') {
  const customer = await registerCustomer(admin, prefix);
  const data = await customer.client.query('mutation($token:String!){verifyCustomerAccount(token:$token){__typename ... on CurrentUser{id}}}', { token: customer.token });
  expect(data.verifyCustomerAccount.__typename).toBe('CurrentUser');
  return customer;
}

export async function createTestProduct(admin: ApiClient, stock = 5) {
  const suffix = randomUUID();
  const product = await admin.query('mutation($input:CreateProductInput!){createProduct(input:$input){id slug name}}', {
    input: { enabled: true, translations: [{ languageCode: 'en', name: `E2E fixture ${suffix}`, slug: `e2e-${suffix}`, description: 'Automated local test fixture; never a commercial product.' }], customFields: { fixtureOnly: true } },
  });
  const variants = await admin.query('mutation($input:[CreateProductVariantInput!]!){createProductVariants(input:$input){id priceWithTax currencyCode}}', {
    input: [{ productId: product.createProduct.id, enabled: true, translations: [{ languageCode: 'en', name: `Local test ${suffix}` }], sku: `E2E-${suffix}`, price: 120000, stockOnHand: stock, trackInventory: 'TRUE', useGlobalOutOfStockThreshold: false, outOfStockThreshold: 0, optionIds: [] }],
  });
  return { productId: product.createProduct.id, slug: product.createProduct.slug, name: product.createProduct.name, variant: variants.createProductVariants[0] };
}

export const testAddress = { fullName: 'Local Test', streetLine1: '1 Test Street', city: 'Test City', province: 'Test Region', postalCode: '110001', countryCode: 'IN', phoneNumber: '9999999999' };

export async function prepareOrder(client: ApiClient, variantId: string, quantity = 1) {
  const added = await client.query(`mutation($id:ID!,$quantity:Int!){addItemToOrder(productVariantId:$id,quantity:$quantity){__typename ... on Order{${orderFields}} ... on ErrorResult{errorCode message}}}`, { id: variantId, quantity });
  expect(added.addItemToOrder.__typename).toBe('Order');
  for (const operation of ['setOrderShippingAddress', 'setOrderBillingAddress']) {
    const data = await client.query(`mutation($input:CreateAddressInput!){${operation}(input:$input){__typename ... on Order{id}}}`, { input: testAddress });
    expect(data[operation].__typename).toBe('Order');
  }
  const available = await client.query('{eligibleShippingMethods{id code priceWithTax}}');
  expect(available.eligibleShippingMethods.length).toBeGreaterThan(0);
  const shipping = available.eligibleShippingMethods[0];
  const selected = await client.query(`mutation($id:[ID!]!){setOrderShippingMethod(shippingMethodId:$id){__typename ... on Order{${orderFields}} ... on ErrorResult{errorCode message}}}`, { id: [shipping.id] });
  expect(selected.setOrderShippingMethod.__typename).toBe('Order');
  return selected.setOrderShippingMethod;
}

export async function pay(client: ApiClient, orderId: string, outcome: 'success' | 'decline', key = randomUUID()) {
  const data = await client.query(`mutation($id:ID!,$outcome:String!,$key:String!){simulateLocalPayment(orderId:$id,outcome:$outcome,idempotencyKey:$key){success errorCode message order{${orderFields}}}}`, { id: orderId, outcome, key });
  return data.simulateLocalPayment;
}

export async function readOrder(client: ApiClient, code: string) {
  const data = await client.query(`query($code:String!){orderByCode(code:$code){${orderFields}}}`, { code });
  return data.orderByCode;
}

export async function fulfill(admin: ApiClient, order: any) {
  const tracking = `LOCAL-${randomUUID().slice(0, 8)}`;
  const created = await admin.query('mutation($input:FulfillOrderInput!){addFulfillmentToOrder(input:$input){__typename ... on Fulfillment{id state trackingCode} ... on ErrorResult{errorCode message}}}', {
    input: { lines: order.lines.map((line: any) => ({ orderLineId: line.id, quantity: line.quantity })), handler: { code: 'manual-fulfillment', arguments: [{ name: 'method', value: 'Local test fulfillment' }, { name: 'trackingCode', value: tracking }] } },
  });
  expect(created.addFulfillmentToOrder.__typename).toBe('Fulfillment');
  const id = created.addFulfillmentToOrder.id;
  for (const state of ['Shipped', 'Delivered']) {
    const result = await admin.query('mutation($id:ID!,$state:String!){transitionFulfillmentToState(id:$id,state:$state){__typename ... on Fulfillment{id state} ... on ErrorResult{errorCode message}}}', { id, state });
    expect(result.transitionFulfillmentToState.state).toBe(state);
  }
  return tracking;
}
