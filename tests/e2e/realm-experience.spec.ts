import { test, expect } from '@playwright/test';

test('animated realm switching preserves mounted drafts and accepts the latest intent', async ({ page, context }) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await context.addCookies([{ name: 'ad-realm', value: 'angels', url: 'http://127.0.0.1:3000' }]);
  await page.goto('/account');
  const draft = page.locator('input[type=email]').first();
  await draft.fill('theme-draft@example.test');
  await draft.evaluate(node => node.setAttribute('data-draft-identity', 'original'));
  const toggle = page.getByRole('switch', { name: 'Demons realm', exact: true });
  await toggle.click();
  await expect(toggle).toBeChecked();
  await expect(page.locator('.storefront-root')).toHaveAttribute('data-realm-phase', 'idle');
  await expect(draft).toHaveValue('theme-draft@example.test');
  await expect(draft).toHaveAttribute('data-draft-identity', 'original');
  await toggle.click();
  await toggle.click();
  await toggle.click();
  await expect(toggle).not.toBeChecked();
  await expect(page.locator('.storefront-root')).toHaveAttribute('data-realm-phase', 'idle');
  await expect(draft).toHaveValue('theme-draft@example.test');
  await expect(draft).toHaveAttribute('data-draft-identity', 'original');
  expect((await context.cookies()).find(cookie => cookie.name === 'ad-realm')?.value).toBe('angels');
  await expect(page.getByRole('button', { name: /background motion/ })).toHaveCount(0);
});

test('realm switch works with keyboard, reduced motion and unavailable WebGL at every target width', async ({ page, context }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await context.addCookies([{ name: 'ad-realm', value: 'angels', url: 'http://127.0.0.1:3000' }]);
  await page.addInitScript(() => {
    const original = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement, type: string, ...args: unknown[]) {
      if (type.startsWith('webgl') || type === 'experimental-webgl') return null;
      return Reflect.apply(original, this, [type, ...args]);
    } as typeof original;
  });
  await page.goto('/account');
  const toggle = page.getByRole('switch', { name: 'Demons realm', exact: true });
  await toggle.focus(); await page.keyboard.press('Space');
  await expect(toggle).toBeChecked();
  await expect(toggle).toBeFocused();
  await expect(page.locator('.storefront-root')).toHaveAttribute('data-realm-phase', 'idle');
  await expect(page.locator('.realm-icon img')).toHaveAttribute('src', '/media/realm/demons.png');
  for (const width of [320, 390, 768, 1440]) {
    await page.setViewportSize({ width, height: 1000 });
    await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(true);
    const bounds = await toggle.boundingBox();
    expect(bounds?.width).toBeGreaterThanOrEqual(48);
    expect(bounds?.height).toBeGreaterThanOrEqual(48);
  }
  await page.setViewportSize({ width: 390, height: 844 });
  await page.getByRole('button', { name: 'Open menu', exact: true }).click();
  await expect(page.getByRole('navigation', { name: 'Mobile navigation', exact: true })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('navigation', { name: 'Mobile navigation', exact: true })).not.toBeVisible();
  await expect(page.getByRole('button', { name: 'Open menu', exact: true })).toBeFocused();
});
