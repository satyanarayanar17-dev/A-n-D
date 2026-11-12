import { expect, test, type Page } from '@playwright/test';
import { adminClient, customerPassword, messageUrl } from './helpers';

const unique = () => `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;

async function addToBag(page: Page, slug: string, size: string) {
  await page.goto(`/products/${slug}`);
  const buy = page.locator('.buy-box');
  // the preferred size, or the first one still in stock (repeated runs allocate the local test stock)
  const preferred = buy.getByRole('radio', { name: size, exact: true });
  await (await preferred.isEnabled() ? preferred : buy.locator('input[type=radio]:enabled').first()).check();
  await buy.getByRole('button', { name: 'Add to bag', exact: true }).click();
  await expect(page.getByRole('dialog', { name: /your bag/i })).toBeVisible();
}

test.describe('the purchase path, as a guest', () => {
  test('bag drawer, bag page and quantity stepper', async ({ page }) => {
    await addToBag(page, 'angels-heaven', 'M');
    const drawer = page.getByRole('dialog', { name: /your bag/i });
    const line = drawer.locator('.ad-drawer-line');
    await expect(line).toHaveCount(1);
    await expect(line.getByRole('link', { name: 'Cloud Nine' }).first()).toBeVisible();
    await expect(line.locator('.ad-side-tag')).toHaveText('Angels');
    await expect(line).toContainText('Size M');
    await expect(line).toContainText('Drop 03 · Desire');
    await expect(drawer.getByRole('link', { name: /^Checkout/ })).toHaveAttribute('href', '/checkout');
    await expect(drawer.getByRole('link', { name: 'View bag' })).toHaveAttribute('href', '/cart');
    await drawer.getByRole('button', { name: 'Continue shopping' }).click();
    await expect(drawer).toBeHidden();

    await page.goto('/cart');
    await expect(page.getByRole('heading', { level: 1, name: 'Your bag.' })).toBeVisible();
    const row = page.locator('.ad-cart-line');
    await expect(row).toHaveCount(1);
    await expect(row.getByRole('link', { name: /Wear the other side: Sweet Hunger/ })).toHaveAttribute('href', '/products/demons-sin');
    const increase = row.getByRole('button', { name: /Increase the quantity of Cloud Nine/ });
    await increase.click();
    await expect(row.locator('output')).toHaveText('2');
    await expect(page.locator('.ad-summary--cart')).toContainText('2 pieces');
    await row.getByRole('button', { name: /Decrease the quantity of Cloud Nine/ }).click();
    await expect(row.locator('output')).toHaveText('1');
    await expect(row.getByRole('button', { name: /Decrease the quantity/ })).toBeDisabled();
    await row.getByRole('button', { name: 'Remove' }).click();
    await expect(page.getByRole('heading', { name: /A wardrobe begins/ })).toBeVisible();
  });

  test('guest checkout with the mock Razorpay gateway, confirmation, and tracking from another browser', async ({ page, browser }) => {
    const email = `guest-${unique()}@example.com`;
    await addToBag(page, 'demons-fire', 'L');
    await page.getByRole('dialog', { name: /your bag/i }).getByRole('link', { name: /^Checkout/ }).click();
    await expect(page).toHaveURL(/\/checkout$/);
    await expect(page.getByRole('heading', { level: 1, name: /Make it yours/ })).toBeVisible();

    // 1 contact (no account needed)
    await page.getByLabel('First name').fill('Mira');
    await page.getByLabel('Last name').fill('Sen');
    await page.getByLabel('Email address').fill(email);
    await page.getByRole('button', { name: /Continue to address/ }).click();
    await expect(page.locator('#checkout-contact')).toContainText(email);

    // 2 address
    const address = page.locator('#checkout-address');
    await address.getByLabel('Full name').fill('Mira Sen');
    await address.getByLabel('Street address').fill('12 Lantern Lane');
    await address.getByLabel('City').fill('Bengaluru');
    await address.getByLabel('State / province').fill('Karnataka');
    await address.getByLabel('Postal code').fill('560001');
    await address.getByRole('button', { name: /Save address and continue/ }).click();
    await expect(address).toContainText('12 Lantern Lane');

    // 3 delivery
    const delivery = page.locator('#checkout-delivery');
    await expect(delivery.getByRole('radio').first()).toBeChecked();
    await delivery.getByRole('button', { name: /Continue to payment/ }).click();

    // 4 payment: the mock gateway, clearly labelled
    const payment = page.locator('#checkout-payment');
    await expect(payment).toContainText('Mock gateway');
    await expect(page.locator('.ad-summary')).toContainText('Inner Fire');
    await payment.getByRole('button', { name: /^Pay ₹/ }).click();

    await expect(page).toHaveURL(/\/order\/[A-Z0-9_-]+$/, { timeout: 45_000 });
    await expect(page.getByRole('heading', { level: 1 })).toContainText('Thank you');
    await expect(page.getByTestId('order-status')).toHaveText('Confirmed');
    await expect(page.getByTestId('after-hours-welcome')).toContainText('Welcome to A&D After Hours');
    await expect(page.locator('.ad-receipt')).toContainText('Inner Fire');
    await expect(page.locator('.ad-receipt')).toContainText('12 Lantern Lane');
    await expect(page.locator('.ad-receipt')).toContainText('Razorpay');
    await expect(page.locator('.ad-claim')).toBeVisible();
    const code = (await page.getByTestId('order-code').innerText()).trim();

    // this browser can reopen it (receipt cookie); the bag is empty now
    await page.reload();
    await expect(page.getByTestId('order-code')).toHaveText(code);
    await page.goto('/cart');
    await expect(page.getByRole('heading', { name: /A wardrobe begins/ })).toBeVisible();

    // another browser has no receipt: it is sent to the tracking form, and the email unlocks the order
    const other = await browser.newContext({ reducedMotion: 'reduce' });
    try {
      const stranger = await other.newPage();
      await stranger.goto(`http://127.0.0.1:3000/order/${code}`);
      await expect(stranger.getByRole('heading', { name: /can.t open this order/i })).toBeVisible();
      await stranger.getByRole('link', { name: /Look up this order/ }).click();
      await expect(stranger).toHaveURL(new RegExp(`/track\\?code=${code}`));
      await stranger.getByLabel('Email address').fill('someone.else@example.com');
      await stranger.getByRole('button', { name: /Find my order/ }).click();
      await expect(stranger.getByRole('status').filter({ hasText: /could not find an order/i })).toBeVisible();
      await stranger.getByLabel('Email address').fill(email);
      await stranger.getByRole('button', { name: /Find my order/ }).click();
      await expect(stranger.getByTestId('order-code')).toHaveText(code);
      await expect(stranger.locator('.ad-receipt')).toContainText('Inner Fire');
      // a stranger sees the order, but never a way to claim it
      await expect(stranger.locator('.ad-claim')).toHaveCount(0);
    } finally { await other.close(); }
  });

  test('a guest claims an account from the confirmation, chooses a password at the link, and finds the order there', async ({ page }) => {
    const email = `claim-${unique()}@example.com`;
    await addToBag(page, 'angels-bloom', 'M');
    await page.goto('/checkout');
    await page.getByLabel('First name').fill('Ira');
    await page.getByLabel('Last name').fill('Das');
    await page.getByLabel('Email address').fill(email);
    await page.getByRole('button', { name: /Continue to address/ }).click();
    const address = page.locator('#checkout-address');
    await address.getByLabel('Full name').fill('Ira Das');
    await address.getByLabel('Street address').fill('9 Orchard Row');
    await address.getByLabel('City').fill('Pune');
    await address.getByLabel('Postal code').fill('411001');
    await address.getByRole('button', { name: /Save address and continue/ }).click();
    await page.locator('#checkout-delivery').getByRole('button', { name: /Continue to payment/ }).click();
    await page.locator('#checkout-payment').getByRole('button', { name: /^Pay ₹/ }).click();
    await expect(page).toHaveURL(/\/order\//, { timeout: 45_000 });
    const code = (await page.getByTestId('order-code').innerText()).trim();

    await page.getByRole('button', { name: /Create my account/ }).click();
    await expect(page.getByTestId('claim-sent')).toContainText('we have sent a link to set your password');

    const admin = await adminClient();
    const link = await messageUrl(admin, email, '/account/verify');
    await page.goto(link);
    await expect(page.getByRole('heading', { level: 1, name: /Choose your password/ })).toBeVisible();
    await page.getByLabel('New password').fill('short');
    await page.getByRole('button', { name: /Activate my account/ }).click(); // blocked by minLength in the browser
    await expect(page).toHaveURL(/\/account\/verify/);
    await page.getByLabel('New password').fill(customerPassword);
    await page.getByRole('button', { name: /Activate my account/ }).click();
    await expect(page).toHaveURL(/\/account(\?|$)/, { timeout: 30_000 });
    await expect(page.getByText(code).first()).toBeVisible();
  });

  test('a declined mock payment keeps the bag and can be retried', async ({ page }) => {
    await addToBag(page, 'angels-light', 'S');
    await page.goto('/checkout');
    await page.getByLabel('First name').fill('Dev');
    await page.getByLabel('Last name').fill('Rao');
    await page.getByLabel('Email address').fill(`decline-${unique()}@example.com`);
    await page.getByRole('button', { name: /Continue to address/ }).click();
    const address = page.locator('#checkout-address');
    await address.getByLabel('Full name').fill('Dev Rao');
    await address.getByLabel('Street address').fill('4 Harbour Road');
    await address.getByLabel('City').fill('Mumbai');
    await address.getByLabel('Postal code').fill('400001');
    await address.getByRole('button', { name: /Save address and continue/ }).click();
    await page.locator('#checkout-delivery').getByRole('button', { name: /Continue to payment/ }).click();
    const payment = page.locator('#checkout-payment');
    await payment.getByText('Developer: test a failed payment').click();
    await payment.getByRole('button', { name: 'Simulate a declined payment' }).click();
    await expect(payment.getByRole('status').filter({ hasText: /declined this payment/i })).toBeVisible();
    await expect(page).toHaveURL(/\/checkout$/);
    await expect(page.locator('.ad-summary')).toContainText('Inner Radiance');
    await payment.getByRole('button', { name: /^Pay ₹/ }).click();
    await expect(page).toHaveURL(/\/order\//, { timeout: 45_000 });
    await expect(page.getByTestId('order-status')).toHaveText('Confirmed');
  });

  test('checkout with an empty bag, and tracking input validation', async ({ page }) => {
    await page.goto('/checkout');
    await expect(page.getByRole('heading', { name: /Your bag is empty/ })).toBeVisible();
    await page.goto('/track');
    await expect(page.getByRole('heading', { level: 1, name: /Track an order/ })).toBeVisible();
    await page.getByLabel('Order number').fill('!!');
    await page.getByLabel('Email address').fill('a@example.com');
    await page.getByRole('button', { name: /Find my order/ }).click();
    await expect(page.getByRole('status').filter({ hasText: /Enter the order number/ })).toBeVisible();
    await page.goto('/order/NOTANORDER1234');
    await expect(page.getByRole('heading', { name: /can.t open this order/i })).toBeVisible();
  });
});
