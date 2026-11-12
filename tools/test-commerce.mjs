import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { root, parseEnv, validateLocalDatabase } from './local-config.mjs';

const env = parseEnv(await readFile(path.join(root, 'apps/commerce/.env'), 'utf8'));
validateLocalDatabase(env);
const endpoint = 'http://127.0.0.1:3001/shop-api';
const fields = 'id code totalQuantity subTotalWithTax currencyCode lines { id quantity productVariant { id } }';
async function query(query, variables = {}, token, allowDenied = false) {
  const response = await fetch(endpoint, { method: 'POST', headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) }, body: JSON.stringify({ query, variables }), signal: AbortSignal.timeout(15000) });
  assert.equal(response.status, 200);
  const payload = await response.json();
  if (!allowDenied) assert.ok(!payload.errors, 'GraphQL operation must succeed without errors.');
  return { data: payload.data, errors: payload.errors, token: response.headers.get('vendure-auth-token') || token };
}
const change = (operation, id, quantity, token) => query(`mutation($id:ID!,$quantity:Int!){ result:${operation}(productVariantId:$id,quantity:$quantity) { ... on Order { ${fields} } ... on ErrorResult { errorCode message } } }`, { id, quantity }, token);

let sessionA, sessionB;
try {
  const listing = await query('{ products(options:{take:100}) { totalItems items { id slug customFields { legacyId realm fixtureOnly } variants { id sku priceWithTax stockLevel currencyCode } } } }');
  const catalog = JSON.parse(await readFile(path.join(root, 'packages/catalog/catalog.json'), 'utf8'));
  const approvedIds = new Set(catalog.map(product => product.id));
  const products = listing.data.products.items.filter(product => approvedIds.has(product.customFields.legacyId));
  assert.equal(products.length, 13, 'The original catalog remains present even when additional products are published.');
  assert.equal(products.filter(p => p.customFields.realm === 'angels').length, 7);
  assert.equal(products.reduce((sum,p) => sum+p.variants.length,0),65);
  assert.ok(products.every(p => p.customFields.fixtureOnly && p.variants.every(v => Number.isSafeInteger(v.priceWithTax) && v.currencyCode === 'INR')));
  const variant = products[0].variants[0].id;
  const price = products[0].variants[0].priceWithTax;
  const first = await change('addItemToOrder', variant, 1);
  sessionA = first.token;
  assert.ok(sessionA, 'First mutation issues a session.');
  assert.equal(first.data.result.totalQuantity, 1);
  assert.equal(first.data.result.subTotalWithTax, price);
  const lineA = first.data.result.lines[0].id;
  const empty = await query('{ activeOrder { id } }');
  assert.equal(empty.data.activeOrder, null, 'An unrelated visitor does not inherit another cart.');
  const second = await change('addItemToOrder', variant, 2);
  sessionB = second.token;
  assert.notEqual(sessionA, sessionB);
  assert.notEqual(first.data.result.id, second.data.result.id);
  const denied = await query(`mutation($id:ID!){result:adjustOrderLine(orderLineId:$id,quantity:3){... on Order{${fields}} ... on ErrorResult{errorCode}}}`, { id: lineA }, sessionB, true);
  assert.ok(denied.errors?.length || denied.data?.result?.errorCode, 'A visitor cannot mutate another visitor’s order line.');
  const unchanged = await query(`{activeOrder{${fields}}}`, {}, sessionA);
  assert.equal(unchanged.data.activeOrder.totalQuantity,1);
  const adjusted = await query(`mutation($id:ID!){result:adjustOrderLine(orderLineId:$id,quantity:3){... on Order{${fields}} ... on ErrorResult{errorCode}}}`, { id: lineA }, sessionA);
  assert.equal(adjusted.data.result.totalQuantity,3);
  assert.equal(adjusted.data.result.subTotalWithTax,price * 3);
  const methods = await query('{ eligiblePaymentMethods { id code } }', {}, sessionA);
  // The Razorpay method (test mode or the local mock) exists in every mode and is only enabled outside simulator mode.
  const allowedPaymentMethods = ['local-payment-simulator', 'razorpay-payment'];
  assert.ok(methods.data.eligiblePaymentMethods.length > 0 && methods.data.eligiblePaymentMethods.every(method => allowedPaymentMethods.includes(method.code)), 'Only the local simulator and the Razorpay test/mock method may be configured.');
  console.log('Commerce integration passed: 13 products / 65 variants, fixture totals, independent carts, cross-customer line denial, cart update and no live gateway.');
} finally {
  for (const token of [sessionA,sessionB].filter(Boolean)) {
    const current = await query(`{activeOrder{${fields}}}`, {}, token);
    for (const line of current.data.activeOrder?.lines || []) await query('mutation($id:ID!){removeOrderLine(orderLineId:$id){... on Order{id} ... on ErrorResult{errorCode}}}', { id:line.id }, token);
  }
}
