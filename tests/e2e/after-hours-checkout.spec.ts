import { test, expect } from '@playwright/test';
import { adminClient, createTestProduct, prepareOrder, verifiedCustomer } from './helpers';

test.use({ reducedMotion: 'no-preference' });

test('checkout realm changes preserve drafts, totals and a pending address submission', async ({ page, context }) => {
  const admin = await adminClient();
  const fixture = await createTestProduct(admin);
  let releaseRequest: (() => void) | undefined;
  try {
    const customer = await verifiedCustomer(admin, 'realm-checkout');
    const order = await prepareOrder(customer.client, fixture.variant.id);
    await context.addCookies([{ name: 'ad-cart', value: customer.client.token!, domain: '127.0.0.1', path: '/', httpOnly: true, sameSite: 'Lax' }]);
    await page.goto('/checkout');
    const main = page.locator('#main-content');
    const toggle = page.getByRole('switch', { name: 'Demons realm' });
    await main.getByText('Edit shipping address', { exact: false }).click();
    const field = main.getByLabel('Street address', { exact: true });
    await field.fill('48 The New Collection');
    await field.evaluate(input => { input.dataset.identityCheck = 'preserved'; });
    await main.getByLabel('City', { exact: true }).fill('Realm City');
    const summaryBefore = await page.locator('.checkout-summary').innerText();
    const stepBefore = await page.locator('.checkout-progress [aria-current=step]').textContent();
    const initialRealm = await toggle.getAttribute('aria-checked');
    const opposite = initialRealm === 'true' ? 'false' : 'true';

    const lowestContrast = await page.evaluate(async () => {
      const luminance = (color: string) => {
        const values = color.match(/[\d.]+/g)!.slice(0, 3).map(Number).map(value => {
          const channel = value / 255;
          return channel <= .04045 ? channel / 12.92 : ((channel + .055) / 1.055) ** 2.4;
        });
        return values[0] * .2126 + values[1] * .7152 + values[2] * .0722;
      };
      const nodes = [document.querySelector('#checkout-street')!, document.querySelector('.checkout-summary')!];
      let minimum = Infinity;
      (document.querySelector('.realm-toggle') as HTMLButtonElement).click();
      const started = performance.now();
      while (performance.now() - started < 750) {
        for (const node of nodes) {
          const style = getComputedStyle(node);
          const foreground = luminance(style.color), background = luminance(style.backgroundColor);
          minimum = Math.min(minimum, (Math.max(foreground, background) + .05) / (Math.min(foreground, background) + .05));
        }
        await new Promise<void>(resolve => requestAnimationFrame(() => resolve()));
      }
      return minimum;
    });
    expect(lowestContrast).toBeGreaterThanOrEqual(4.5);
    await expect(toggle).toHaveAttribute('aria-checked', opposite);
    await expect(page.locator('.storefront-root')).toHaveAttribute('data-realm-phase', 'idle');
    await expect(field).toHaveValue('48 The New Collection');
    await expect(field).toHaveAttribute('data-identity-check', 'preserved');
    await expect(main.getByLabel('City', { exact: true })).toHaveValue('Realm City');
    expect(await page.locator('.checkout-summary').innerText()).toBe(summaryBefore);
    expect(await page.locator('.checkout-progress [aria-current=step]').textContent()).toBe(stepBefore);
    await expect(page).toHaveURL(/\/checkout$/);

    // The realm control is independent of an in-flight server action.
    let submissions = 0;
    const heldRequest = new Promise<void>(resolve => { releaseRequest = resolve; });
    await page.route('**/checkout', async route => {
      if (route.request().method() === 'POST' && route.request().headers()['next-action']) {
        submissions += 1;
        await heldRequest;
      }
      await route.continue();
    });
    await main.getByRole('button', { name: 'Save checkout address', exact: true }).click();
    await expect.poll(() => submissions).toBe(1);
    await expect(main.getByRole('button', { name: 'Please wait…', exact: true })).toBeDisabled();
    await toggle.click();
    await expect(toggle).toHaveAttribute('aria-checked', initialRealm!);
    await expect(field).toHaveValue('48 The New Collection');
    await expect(field).toHaveAttribute('data-identity-check', 'preserved');
    expect(submissions).toBe(1);
    expect(await page.locator('.checkout-summary').innerText()).toBe(summaryBefore);
    releaseRequest?.();
    await expect(page.locator('.address-summary').first()).toContainText('Realm City');
    await page.unroute('**/checkout');

    for (const width of [320, 390, 768, 1440]) {
      await page.setViewportSize({ width, height: 1000 });
      await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
      await expect(toggle).toBeVisible();
      const target = await toggle.boundingBox();
      expect(target!.width).toBeGreaterThanOrEqual(48);
      expect(target!.height).toBeGreaterThanOrEqual(48);
      const thumbnail = page.locator('.checkout-line-art').first();
      if (width === 320) {
        await expect(page.locator('.checkout-summary-content')).toBeHidden();
        expect((await page.locator('.checkout-summary').boundingBox())!.height).toBeLessThan(150);
      }
      if (width <= 760 && await page.locator('.summary-toggle').getAttribute('aria-expanded') === 'false') await page.locator('.summary-toggle').click();
      const fallback = thumbnail.locator('.media-placeholder');
      if (await fallback.count()) expect((await fallback.boundingBox())!.height).toBeLessThanOrEqual((await thumbnail.boundingBox())!.height);
      await page.evaluate(() => window.scrollTo(0, 0));
      if (width === 390 || width === 1440) await page.screenshot({ path: `eed/design-review/after-hours-checkout-${width}.png`, fullPage: true });
    }

    await page.evaluate(() => window.scrollTo(0, 0));
    await toggle.focus();
    await page.keyboard.press('Space');
    await expect(toggle).toHaveAttribute('aria-checked', opposite);
    await expect(toggle).toBeFocused();
    await expect(page.locator('.storefront-root')).toHaveAttribute('data-realm-phase', 'idle');
    for (let count = 0; count < 3; count += 1) await toggle.click();
    await expect(toggle).toHaveAttribute('aria-checked', initialRealm!);
    await expect(page.locator('.storefront-root')).toHaveAttribute('data-realm-phase', 'idle');
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await toggle.click();
    await expect(toggle).toHaveAttribute('aria-checked', opposite);
    await expect(page.locator('.storefront-root')).toHaveAttribute('data-realm-phase', 'idle');

    const final = await customer.client.query('{activeOrder{id totalQuantity totalWithTax lines{id quantity}}}');
    expect(final.activeOrder.id).toBe(order.id);
    expect(final.activeOrder.totalQuantity).toBe(order.totalQuantity);
    expect(final.activeOrder.totalWithTax).toBe(order.totalWithTax);
    expect(final.activeOrder.lines.map((line: { id: string; quantity: number }) => ({ id: line.id, quantity: line.quantity })))
      .toEqual(order.lines.map((line: { id: string; quantity: number }) => ({ id: line.id, quantity: line.quantity })));
  } finally {
    releaseRequest?.();
    await admin.query('mutation($id:ID!){deleteProduct(id:$id){result}}', { id: fixture.productId });
  }
});
