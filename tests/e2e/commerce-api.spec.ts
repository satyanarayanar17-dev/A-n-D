import { test, expect } from '@playwright/test';
import { randomUUID } from 'node:crypto';
import { ApiClient, adminClient, createTestProduct, customerPassword, fulfill, messageUrl, orderFields, pay, prepareOrder, readOrder, registerCustomer, testAddress, verifiedCustomer } from './helpers';

let admin: ApiClient;
const productsToDelete: string[] = [];
test.beforeAll(async () => { admin = await adminClient(); });
test.afterAll(async () => {
  for (const id of productsToDelete) await admin.query('mutation($id:ID!){deleteProduct(id:$id){result}}', { id });
});

test('verified accounts, password recovery, profile/address ownership and logout', async () => {
  const customer = await registerCustomer(admin, 'accounts');
  const denied = await customer.client.query('mutation($email:String!,$password:String!){login(username:$email,password:$password){__typename}}', { email: customer.email, password: customerPassword });
  expect(denied.login.__typename).not.toBe('CurrentUser');
  const verified = await customer.client.query('mutation($token:String!){verifyCustomerAccount(token:$token){__typename ... on CurrentUser{id}}}', { token: customer.token });
  expect(verified.verifyCustomerAccount.__typename).toBe('CurrentUser');
  const reused = await new ApiClient().query('mutation($token:String!){verifyCustomerAccount(token:$token){__typename}}', { token: customer.token });
  expect(reused.verifyCustomerAccount.__typename).not.toBe('CurrentUser');
  const me = await customer.client.query('{activeCustomer{id emailAddress user{verified}}}');
  expect(me.activeCustomer.emailAddress).toBe(customer.email);
  expect(me.activeCustomer.user.verified).toBe(true);
  const profile = await customer.client.query('mutation{updateCustomer(input:{firstName:"Updated",lastName:"Test",phoneNumber:"9999999999"}){firstName}}');
  expect(profile.updateCustomer.firstName).toBe('Updated');
  const address = await customer.client.query('mutation($input:CreateAddressInput!){createCustomerAddress(input:$input){id city}}', { input: testAddress });
  const addressId = address.createCustomerAddress.id;
  const other = await verifiedCustomer(admin, 'other');
  const foreign = await other.client.raw('mutation($input:UpdateAddressInput!){updateCustomerAddress(input:$input){id city}}', { input: { id: addressId, city: 'Unauthorized change' } });
  expect(foreign.errors?.length || !foreign.data?.updateCustomerAddress).toBeTruthy();
  const updated = await customer.client.query('mutation($input:UpdateAddressInput!){updateCustomerAddress(input:$input){id city}}', { input: { id: addressId, city: 'Updated City' } });
  expect(updated.updateCustomerAddress.city).toBe('Updated City');
  const removed = await customer.client.query('mutation($id:ID!){deleteCustomerAddress(id:$id){success}}', { id: addressId });
  expect(removed.deleteCustomerAddress.success).toBe(true);
  const shopInbox = await other.client.raw('{localDevelopmentMessages{recipient url}}');
  expect(shopInbox.errors?.length).toBeGreaterThan(0);
  const unauthAdmin = await new ApiClient('admin').raw('{localDevelopmentMessages{recipient url}}');
  expect(unauthAdmin.errors?.length).toBeGreaterThan(0);

  await customer.client.query('mutation($email:String!){requestPasswordReset(emailAddress:$email){__typename}}', { email: customer.email });
  const resetUrl = await messageUrl(admin, customer.email, '/account/reset-password');
  const token = new URL(resetUrl).searchParams.get('token');
  const reset = new ApiClient();
  const newPassword = `${customerPassword}-new`;
  const changed = await reset.query('mutation($token:String!,$password:String!){resetPassword(token:$token,password:$password){__typename}}', { token, password: newPassword });
  expect(changed.resetPassword.__typename).toBe('CurrentUser');
  expect((await customer.client.query('{activeCustomer{id}}')).activeCustomer, 'Password recovery must revoke previously issued sessions').toBeNull();
  const oldLogin = await new ApiClient().query('mutation($email:String!,$password:String!){login(username:$email,password:$password){__typename}}', { email: customer.email, password: customerPassword });
  expect(oldLogin.login.__typename).not.toBe('CurrentUser');
  const repeatedReset = await new ApiClient().query('mutation($token:String!,$password:String!){resetPassword(token:$token,password:$password){__typename}}', { token, password: customerPassword });
  expect(repeatedReset.resetPassword.__typename).not.toBe('CurrentUser');
  await reset.query('mutation{logout{success}}');
  expect((await reset.query('{activeCustomer{id}}')).activeCustomer).toBeNull();
});

test('purchase decline/retry, fulfillment, delivery, return and bounded refunds', async () => {
  const fixture = await createTestProduct(admin, 4); productsToDelete.push(fixture.productId);
  const customer = await verifiedCustomer(admin, 'purchase');
  const order = await prepareOrder(customer.client, fixture.variant.id);
  expect(order.totalWithTax).toBe(fixture.variant.priceWithTax + 5000);
  const declineKey = randomUUID();
  expect((await pay(customer.client, order.id, 'decline', declineKey)).success).toBe(false);
  expect((await pay(customer.client, order.id, 'decline', declineKey)).success).toBe(false);
  const before = await readOrder(customer.client, order.code);
  expect(before.payments.filter((p: any) => p.state === 'Settled')).toHaveLength(0);
  const bypass = await customer.client.raw('mutation{addPaymentToOrder(input:{method:"local-payment-simulator",metadata:{outcome:"success"}}){__typename ... on Order{state} ... on ErrorResult{errorCode}}}');
  expect(bypass.errors?.length || bypass.data?.addPaymentToOrder?.state !== 'PaymentSettled').toBeTruthy();
  const paid = await pay(customer.client, order.id, 'success');
  expect(paid.success, paid.message).toBe(true);
  expect(paid.order.state).toBe('PaymentSettled');
  expect(paid.order.totalWithTax).toBe(order.totalWithTax);
  const history = await customer.client.query('{activeCustomer{orders(options:{take:100}){items{code}}}}');
  expect(history.activeCustomer.orders.items.map((item: any) => item.code)).toContain(order.code);

  const other = await verifiedCustomer(admin, 'unauthorized');
  const foreignOrder = await other.client.raw(`query($code:String!){orderByCode(code:$code){${orderFields}}}`, { code: order.code });
  expect(foreignOrder.errors?.length || !foreignOrder.data?.orderByCode).toBeTruthy();
  const anonOrder = await new ApiClient().raw('query($code:String!){orderByCode(code:$code){id}}', { code: order.code });
  expect(anonOrder.errors?.length || !anonOrder.data?.orderByCode).toBeTruthy();
  const foreignPayment = await other.client.raw('mutation($id:ID!,$key:String!){simulateLocalPayment(orderId:$id,outcome:"success",idempotencyKey:$key){success order{id}}}', { id: order.id, key: randomUUID() });
  expect(foreignPayment.errors?.length || foreignPayment.data?.simulateLocalPayment?.success === false).toBeTruthy();
  const tracking = await fulfill(admin, paid.order);
  const delivered = await readOrder(customer.client, order.code);
  expect(delivered.state).toBe('Delivered');
  expect(delivered.fulfillments[0].trackingCode).toBe(tracking);
  const requested = await customer.client.query('mutation($id:ID!){requestLocalReturn(orderId:$id,reason:"Automated local return inspection test"){id status}}', { id: order.id });
  const duplicate = await customer.client.query('mutation($id:ID!){requestLocalReturn(orderId:$id,reason:"Duplicate local request"){id}}', { id: order.id });
  expect(duplicate.requestLocalReturn.id).toBe(requested.requestLocalReturn.id);
  expect((await other.client.query('query($id:ID!){localMyReturnRequests(orderId:$id){id}}', { id: order.id })).localMyReturnRequests).toHaveLength(0);
  for (const status of ['APPROVED', 'RECEIVED', 'COMPLETED']) {
    const result = await admin.query('mutation($id:ID!,$status:String!){updateLocalReturnRequest(id:$id,status:$status,staffNote:"Local test inspection recorded"){status}}', { id: requested.requestLocalReturn.id, status });
    expect(result.updateLocalReturnRequest.status).toBe(status);
  }
  const settled = delivered.payments.find((payment: any) => payment.state === 'Settled');
  const refund = await admin.query('mutation($input:RefundOrderInput!){refundOrder(input:$input){__typename ... on Refund{id state total} ... on ErrorResult{errorCode message}}}', { input: { paymentId: settled.id, amount: settled.amount, reason: 'Local E2E refund; no funds moved' } });
  expect(refund.refundOrder.__typename, refund.refundOrder.message).toBe('Refund');
  expect(refund.refundOrder.state).toBe('Settled');
  const repeated = await admin.raw('mutation($input:RefundOrderInput!){refundOrder(input:$input){__typename ... on Refund{id} ... on ErrorResult{errorCode}}}', { input: { paymentId: settled.id, amount: 1, reason: 'Must be rejected; payment fully refunded' } });
  expect(repeated.errors?.length || repeated.data?.refundOrder?.__typename !== 'Refund').toBeTruthy();
  const finalOrder = await readOrder(customer.client, order.code);
  expect(finalOrder.payments.find((p: any) => p.id === settled.id).refunds.reduce((sum: number, r: any) => sum + r.total, 0)).toBe(settled.amount);
});

test('duplicate payment submissions settle once and concurrent refunds cannot exceed capture', async () => {
  const fixture = await createTestProduct(admin, 4); productsToDelete.push(fixture.productId);
  const customer = await verifiedCustomer(admin, 'duplicates');
  const order = await prepareOrder(customer.client, fixture.variant.id);
  const key = randomUUID();
  const responses = await Promise.all([pay(customer.client, order.id, 'success', key), pay(customer.client, order.id, 'success', key)]);
  expect(responses.every(response => response.success)).toBe(true);
  const again = await pay(customer.client, order.id, 'success', randomUUID());
  expect(again.success).toBe(true);
  const settled = (await readOrder(customer.client, order.code)).payments.filter((payment: any) => payment.state === 'Settled');
  expect(settled).toHaveLength(1);
  const partialAmount = Math.floor(settled[0].amount * 0.75);
  const results = await Promise.all([1, 2].map(() => admin.raw('mutation($input:RefundOrderInput!){refundOrder(input:$input){__typename ... on Refund{id total state} ... on ErrorResult{errorCode}}}', { input: { paymentId: settled[0].id, amount: partialAmount, reason: 'Concurrent local refund capacity test' } })));
  expect(results.filter(result => result.data?.refundOrder?.__typename === 'Refund')).toHaveLength(1);
  const updated = await readOrder(customer.client, order.code);
  const total = updated.payments[0].refunds.filter((r: any) => r.state !== 'Failed').reduce((sum: number, r: any) => sum + r.total, 0);
  expect(total).toBe(partialAmount);
  expect(total).toBeLessThanOrEqual(settled[0].amount);
});

test('two customers racing for the final unit produce exactly one paid order', async () => {
  const fixture = await createTestProduct(admin, 1); productsToDelete.push(fixture.productId);
  const a = await verifiedCustomer(admin, 'stock-a');
  const b = await verifiedCustomer(admin, 'stock-b');
  const [orderA, orderB] = await Promise.all([prepareOrder(a.client, fixture.variant.id), prepareOrder(b.client, fixture.variant.id)]);
  const results = await Promise.all([pay(a.client, orderA.id, 'success'), pay(b.client, orderB.id, 'success')]);
  expect(results.filter(result => result.success)).toHaveLength(1);
  const current = await Promise.all([readOrder(a.client, orderA.code), readOrder(b.client, orderB.code)]);
  expect(current.filter(order => order.state === 'PaymentSettled')).toHaveLength(1);
  const counts = await admin.query('{localOperationsSummary{mode currencyCode netCapturedMinor capturedMinor refundedMinor paidOrders verifiedCustomers}}');
  expect(counts.localOperationsSummary.mode).toBe('LOCAL_SIMULATION');
  expect(counts.localOperationsSummary.netCapturedMinor).toBe(counts.localOperationsSummary.capturedMinor - counts.localOperationsSummary.refundedMinor);
});

test('read-only staff can inspect operations but cannot read tokens or change returns', async () => {
  const identity = randomUUID();
  const role = await admin.query('mutation($input:CreateRoleInput!){createRole(input:$input){id}}', { input: { code: `e2e-reader-${identity}`, description: 'Temporary local test reader', permissions: ['ReadOrder'] } });
  let administratorId: string | undefined;
  try {
    const created = await admin.query('mutation($input:CreateAdministratorInput!){createAdministrator(input:$input){id}}', { input: { firstName: 'E2E', lastName: 'Reader', emailAddress: `reader-${identity}@example.invalid`, password: customerPassword, roleIds: [role.createRole.id] } });
    administratorId = created.createAdministrator.id;
    const reader = new ApiClient('admin');
    const login = await reader.query('mutation($username:String!,$password:String!){login(username:$username,password:$password){__typename}}', { username: `reader-${identity}@example.invalid`, password: customerPassword });
    expect(login.login.__typename).toBe('CurrentUser');
    expect((await reader.query('{localOperationsSummary{mode}}')).localOperationsSummary.mode).toBe('LOCAL_SIMULATION');
    expect((await reader.raw('{localDevelopmentMessages{url}}')).errors?.length).toBeGreaterThan(0);
    expect((await reader.raw('mutation{updateLocalReturnRequest(id:"1",status:"APPROVED"){id}}')).errors?.length).toBeGreaterThan(0);
    await reader.query('mutation{logout{success}}');
  } finally {
    if (administratorId) await admin.query('mutation($id:ID!){deleteAdministrator(id:$id){result}}', { id: administratorId });
    await admin.query('mutation($id:ID!){deleteRole(id:$id){result}}', { id: role.createRole.id });
  }
});

test('API rejects oversized requests and authentication alias batching', async () => {
  const oversized = await fetch('http://127.0.0.1:3001/shop-api', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ query: '{activeCustomer{id}}', variables: { oversized: 'x'.repeat(70_000) } }) });
  expect(oversized.status).toBe(413);
  const batched = await fetch('http://127.0.0.1:3001/shop-api', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ query: 'mutation{a:login(username:"nobody@example.invalid",password:"invalid"){__typename} b:login(username:"nobody@example.invalid",password:"invalid"){__typename}}' }) });
  expect(batched.status).toBe(400);
});
