import { test, expect, type Page } from '@playwright/test';
import { ApiClient, adminClient, adminCredentials, createTestProduct, customerPassword, fulfill, messageUrl, readOrder, uniqueEmail } from './helpers';

async function checkLayout(page: Page) {
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await expect.poll(() => page.evaluate(() => [...document.images].filter(image => image.complete && !image.naturalWidth).length)).toBe(0);
}

test('customer completes signup, recovery, purchase, delivery and return in the browser', async ({ page, context }) => {
  test.setTimeout(150_000);
  const admin = await adminClient();
  const fixture = await createTestProduct(admin);
  await admin.query('mutation($input:UpdateProductInput!){updateProduct(input:$input){id}}', { input: { id: fixture.productId, customFields: { realm: 'angels', fixtureOnly: true } } });
  try {
  const email = uniqueEmail('browser');
  await page.goto('/account');
  const signup = page.locator('.registration-panel');
  await page.getByRole('tab', { name: 'Create account', exact: true }).click();
  await signup.getByLabel('First name').fill('Maya');
  await signup.getByLabel('Last name').fill('Local Test');
  await signup.getByLabel('Email address').fill(email);
  await expect(signup.getByLabel('Password', { exact: true })).toHaveCount(0); // chosen at the emailed link, never at registration
  await signup.getByRole('button', { name: 'Create account', exact: true }).click();
  await expect(signup.getByRole('status')).toContainText('link to choose your password');
  await page.goto(await messageUrl(admin, email, '/account/verify'));
  await page.getByLabel('New password').fill(customerPassword);
  await page.getByRole('button', { name: 'Activate my account', exact: true }).click();
  await expect(page.getByRole('heading', { level: 1 })).toContainText('Hello, Maya');
  await page.locator('#profile').getByLabel('First name').fill('Maya Updated');
  await page.getByRole('button', { name: 'Save profile', exact: true }).click();
  await expect(page.getByRole('heading', { level: 1 })).toContainText('Maya Updated');

  const newAddress = page.locator('#addresses details').last();
  await newAddress.getByLabel('Full name').fill('Maya Local Test');
  await newAddress.getByLabel('Street address', { exact: true }).fill('1 Local Test Street');
  await newAddress.getByLabel('City', { exact: true }).fill('Test City');
  await newAddress.getByLabel('State / province').fill('Test Region');
  await newAddress.getByLabel('Postal code').fill('110001');
  await newAddress.getByLabel('Default shipping address').check();
  await newAddress.getByRole('button', { name: 'Save address', exact: true }).click();
  await expect(page.locator('#addresses summary').first()).toContainText('Test City');
  await page.setViewportSize({ width: 390, height: 844 }); await checkLayout(page);
  await page.screenshot({ path: 'test-results/account-mobile.png' });

  await page.getByRole('button', { name: /Sign out/ }).click();
  await expect(page.locator('#main-content').getByRole('status').first()).toContainText('signed out');
  await page.goto('/account/forgot');
  await page.getByLabel('Email address').fill(email);
  await page.getByRole('button', { name: 'Request reset', exact: true }).click();
  await expect(page.locator('#main-content').getByRole('status')).toContainText('reset message');
  await page.goto(await messageUrl(admin, email, '/account/reset-password'));
  await page.getByLabel('New password').fill(`${customerPassword}-new`);
  await page.getByRole('button', { name: 'Reset password', exact: true }).click();
  await expect(page.getByRole('heading', { level: 1 })).toContainText('Hello');

  await page.goto(`/products/${fixture.slug}`);
  await page.locator('.buy-box input[type=radio]:enabled').first().check();
  await page.getByRole('button', { name: 'Add to bag', exact: true }).click();
  await expect(page.locator('.buy-box [role=status]')).toContainText('Added to your bag');
  await page.getByRole('dialog').getByRole('link', { name: 'View bag', exact: true }).click();
  await page.getByRole('link', { name: /^Checkout/ }).click();
  // a signed-in customer's contact step is already done, and their saved address is offered
  await expect(page.locator('#checkout-contact')).toContainText('Signed in to your account');
  await page.getByRole('button', { name: 'Use this saved address', exact: true }).click();
  await expect(page.locator('#checkout-address .ad-address')).toContainText('Test City');
  await page.locator('#checkout-delivery').getByRole('button', { name: /Continue to payment/ }).click();
  const payPanel = page.locator('#checkout-payment');
  await expect(payPanel.getByRole('button', { name: /^Pay ₹/ })).toBeEnabled();
  await checkLayout(page);
  await page.screenshot({ path: 'test-results/checkout-mobile.png' });
  await payPanel.getByText('Developer: test a failed payment').click();
  await payPanel.getByRole('button', { name: 'Simulate a declined payment' }).click();
  await expect(payPanel.getByRole('status').filter({ hasText: /declined this payment/ })).toBeVisible();
  await page.reload();
  await page.locator('#checkout-payment').getByRole('button', { name: /^Pay ₹/ }).click();
  await expect(page).toHaveURL(/\/order\/[^/?]+$/, { timeout: 45_000 });
  await expect(page.getByRole('heading', { level: 1 })).toContainText('Thank you');
  await expect(page.locator('.ad-claim')).toHaveCount(0); // an account holder has nothing to claim
  const code = new URL(page.url()).pathname.split('/').at(-1)!;
  const cookie = (await context.cookies()).find(item => item.name === 'ad-cart')!;
  expect(Boolean(cookie?.httpOnly)).toBe(true);
  expect(await page.evaluate(() => document.cookie.includes('ad-cart'))).toBe(false);
  const customer = new ApiClient(); customer.token = cookie.value;
  const order = await readOrder(customer, code);
  const tracking = await fulfill(admin, order);
  await page.reload();
  await expect(page.getByTestId('order-status')).toHaveText('Delivered');
  await page.goto(`/account/orders/${code}`);
  await expect(page.locator('.tracking-card').filter({ hasText: tracking })).toContainText('Delivered');
  await page.getByLabel('Reason for return').fill('This is a local browser return workflow test.');
  await page.getByRole('button', { name: 'Request a return', exact: true }).click();
  await expect(page.locator('.return-card')).toContainText('REQUESTED');
  const payment = order.payments.find((item: any) => item.state === 'Settled');
  const refund = await admin.query('mutation($input:RefundOrderInput!){refundOrder(input:$input){__typename ... on Refund{state}}}', { input: { paymentId: payment.id, amount: payment.amount, reason: 'Local browser test refund only' } });
  expect(refund.refundOrder.state).toBe('Settled');
  await page.reload();
  await expect(page.locator('.refund-record')).toContainText('Settled');
  for (const width of [320, 390, 768, 1440]) {
    await page.setViewportSize({ width, height: 1000 }); await checkLayout(page);
  }
  await page.screenshot({ path: 'test-results/order-desktop.png' });
  const response = await context.request.get(`/account/orders/${code}`);
  expect(response.headers()['cache-control']).toContain('no-store');
  await page.goto('/account');
  await expect(page.locator('.order-list')).toContainText(code);
  await page.getByRole('button', { name: /Sign out/ }).click();
  await page.goto(`/account/orders/${code}`);
  await expect(page).toHaveURL(/\/account$/);
  } finally { await admin.query('mutation($id:ID!){deleteProduct(id:$id){result}}', { id: fixture.productId }); }
});

test('administrator uses live operations, private inbox and return review', async ({ page }) => {
  const admin = await adminClient();
  const credentials = await adminCredentials();
  await page.goto('http://127.0.0.1:3001/dashboard/');
  await page.getByPlaceholder('Email', { exact: true }).fill(credentials.username);
  await page.locator('input[type=password]').fill(credentials.password);
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await expect(page.getByText('Super Admin', { exact: true }).first()).toBeVisible();
  await page.goto('http://127.0.0.1:3001/dashboard/operations');
  await expect(page.getByRole('heading', { name: 'Store operations', exact: true })).toBeVisible();
  await expect(page.getByRole('region', { name: 'Store totals' })).toContainText('Verified');
  await page.getByRole('button', { name: 'Show test messages', exact: true }).click();
  await expect(page.getByLabel('Filter latest 50 messages')).toBeVisible();
  await page.getByLabel('Filter latest 50 messages').fill('browser-');
  const inbox = page.getByRole('region', { name: 'Local email inbox' });
  await expect(inbox.locator('details').first()).toBeVisible();
  await inbox.locator('summary').first().click();
  const link = inbox.getByRole('link', { name: 'Open local account link' }).first();
  await expect(link).toHaveAttribute('href', /^http:\/\/127\.0\.0\.1:3000\/(account\/(verify|reset-password)\?token=|order\/[A-Za-z0-9_-]+\?t=|after-hours\/join\?invite=)/);
  await page.getByRole('button', { name: 'Hide messages', exact: true }).click();
  await expect(page.getByLabel('Filter latest 50 messages')).toHaveCount(0);
  const returns = await admin.query('{localReturnRequests(take:100){id status reason}}');
  const pending = returns.localReturnRequests.find((item: any) => item.status === 'REQUESTED' && item.reason.includes('local browser return workflow'));
  expect(pending).toBeTruthy();
  await page.locator(`#return-status-${pending.id}`).selectOption('APPROVED');
  const form = page.locator('form').filter({ has: page.locator(`#return-status-${pending.id}`) });
  await form.getByLabel('Customer-visible note').fill('Local inspection approved for the end-to-end test.');
  await form.getByRole('button', { name: 'Save return status', exact: true }).click();
  await expect.poll(async () => (await admin.query('{localReturnRequests(take:100){id status}}')).localReturnRequests.find((item: any) => item.id === pending.id)?.status).toBe('APPROVED');
  await expect(page.locator(`#return-status-${pending.id}`)).toHaveValue('');
  await expect(page.locator('article').filter({ has: page.locator(`#return-status-${pending.id}`) })).toContainText('Approved');
  await checkLayout(page);
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.screenshot({ path: 'test-results/operations-desktop.png' });
});

test('admin publication, price and artwork changes reach the storefront', async ({ page }) => {
  const admin = await adminClient();
  const fixture = await createTestProduct(admin);
  try {
    const assets = await admin.query('{assets(options:{take:1}){items{id}}}');
    const assetId = assets.assets.items[0].id;
    const name = `Local published test ${fixture.productId}`;
    await admin.query('mutation($input:UpdateProductInput!){updateProduct(input:$input){id}}', { input: { id: fixture.productId, translations: [{ languageCode: 'en', name, description: 'A published test product managed through the commerce admin.' }], customFields: { realm: 'demons', fixtureOnly: true }, featuredAssetId: assetId, assetIds: [assetId] } });
    await page.goto('/shop?side=demons');
    await expect(page.locator('.ad-piece').filter({ hasText: name })).toBeVisible();
    await page.goto(`/products/${fixture.slug}`);
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(name);
    await expect(page.locator('.buy-box .price-row')).toContainText('1,200');
    await expect.poll(() => page.evaluate(() => [...document.images].filter(image => image.complete && !image.naturalWidth).length)).toBe(0);
    await admin.query('mutation($input:UpdateProductVariantInput!){updateProductVariant(input:$input){id}}', { input: { id: fixture.variant.id, price: 125000 } });
    await page.reload();
    await expect(page.locator('.buy-box .price-row')).toContainText('1,250');
    await page.getByRole('radio').first().check();
    await page.getByRole('button', { name: 'Add to bag', exact: true }).click();
    await expect(page.locator('.buy-box [role=status]')).toContainText('Added to your bag');
    await page.getByRole('dialog').getByRole('link', { name: 'View bag', exact: true }).click();
    await expect(page.locator('.ad-cart-line')).toContainText(name);
    await page.locator('.ad-qty-remove').click();
    await expect(page.locator('.ad-empty--bag')).toBeVisible();
    await admin.query('mutation($input:UpdateProductInput!){updateProduct(input:$input){id}}', { input: { id: fixture.productId, enabled: false } });
    await page.goto('/shop?side=demons');
    await expect(page.locator('.ad-piece').filter({ hasText: name })).toHaveCount(0);
    const response = await page.goto(`/products/${fixture.slug}`);
    expect(response?.status()).toBe(404);
  } finally {
    await admin.query('mutation($id:ID!){deleteProduct(id:$id){result}}', { id: fixture.productId });
  }
});
