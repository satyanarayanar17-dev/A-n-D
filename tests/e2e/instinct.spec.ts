import { test, expect } from '@playwright/test';

test('account modes preserve both drafts, expose passwords deliberately and support history', async ({ page }) => {
  await page.goto('/account?next=%2Fcheckout');
  const login = page.locator('.login-panel'), register = page.locator('.registration-panel');
  await login.getByRole('textbox', { name: 'Email address', exact: true }).fill('login-draft@example.test');
  const create = page.getByRole('tab', { name: 'Create account', exact: true });
  await create.click();
  await register.getByLabel('First name').fill('Alex');
  await register.getByLabel('Email address', { exact: true }).fill('register-draft@example.test');
  const password = register.getByLabel('Password', { exact: true });
  await password.fill('A private draft password');
  await register.getByRole('button', { name: 'Show password', exact: true }).click();
  await expect(password).toHaveAttribute('type', 'text');
  await register.getByRole('button', { name: 'Hide password', exact: true }).click();
  await expect(password).toHaveAttribute('type', 'password');
  await page.getByRole('switch', { name: 'Demons realm', exact: true }).click();
  await expect(register.getByLabel('First name')).toHaveValue('Alex');
  await expect(password).toHaveValue('A private draft password');
  await page.goBack();
  await expect(page.getByRole('tab', { name: 'Sign in', exact: true })).toHaveAttribute('aria-selected', 'true');
  await expect(login.getByRole('textbox', { name: 'Email address', exact: true })).toHaveValue('login-draft@example.test');
  await expect(login.locator('input[name=next]')).toHaveValue('/checkout');
  await page.getByRole('tab', { name: 'Sign in', exact: true }).focus();
  await page.keyboard.press('ArrowRight');
  await expect(create).toBeFocused();
  await expect(create).toHaveAttribute('aria-selected', 'true');
  await expect(register.getByLabel('Email address', { exact: true })).toHaveValue('register-draft@example.test');
  await page.getByRole('tab', { name: 'Sign in', exact: true }).click();
  await page.getByRole('navigation', { name: 'Your account', exact: true }).getByRole('link', { name: 'Create account', exact: true }).click();
  await expect(create).toHaveAttribute('aria-selected', 'true');
});

test('collection search survives realm changes and legacy collection bookmarks remain useful', async ({ page }) => {
  await page.goto('/?realm=demons#collection');
  await expect(page).toHaveURL('/collections?realm=demons');
  await page.getByRole('button', { name: 'Open search', exact: true }).click();
  const search = page.getByRole('searchbox');
  await search.fill('Inner Fire');
  await page.getByRole('button', { name: 'Search collection', exact: true }).click();
  await expect(page.locator('.product-card')).toHaveCount(1);
  await expect(page.locator('.product-card h3')).toHaveText('Inner Fire');
  await page.getByRole('button', { name: 'Open search', exact: true }).click();
  await page.getByRole('switch', { name: 'Demons realm', exact: true }).click();
  await expect(search).toHaveValue('Inner Fire');
  await expect(page.locator('.product-card')).toHaveCount(0);
  await expect(page.getByRole('heading', { name: 'A different expression?' })).toBeVisible();
  await page.goBack();
  await expect(page.locator('.product-card h3')).toHaveText('Inner Fire');
  await page.getByRole('button', { name: 'Close search', exact: true }).click();
  await page.getByRole('button', { name: 'Clear filters', exact: false }).click();
  await page.getByRole('button', { name: 'Open search', exact: true }).click();
  await expect(search).toHaveValue('');
  await expect(page.locator('.product-card')).toHaveCount(6);
  await page.goto('/collections?realm=angels#collection-search');
  await expect(search).toBeFocused();
});

test('normal-motion WebGL failure leaves account controls usable and never hides the section', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.addInitScript(() => {
    const original = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement, type: string, ...args: unknown[]) {
      return type.startsWith('webgl') ? null : Reflect.apply(original, this, [type, ...args]);
    } as typeof original;
  });
  await page.goto('/account');
  const draft = page.locator('.login-panel').getByRole('textbox', { name: 'Email address', exact: true });
  await draft.fill('fallback-draft@example.test');
  await page.getByRole('switch', { name: 'Demons realm', exact: true }).click();
  await expect(page.locator('.storefront-root')).toHaveAttribute('data-realm-phase', 'idle');
  await expect(draft).toHaveValue('fallback-draft@example.test');
  await expect(page.locator('main')).not.toHaveAttribute('data-flow-hidden');
  await expect(page.locator('main')).toHaveCSS('opacity', '1');
});

test('a flowing section survives context loss, scrolling and a changed motion preference', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.goto('/account');
  const draft = page.locator('.login-panel').getByRole('textbox', { name: 'Email address', exact: true });
  await draft.fill('flow-draft@example.test');
  const toggle = page.getByRole('switch', { name: 'Demons realm', exact: true });
  await expect(page.locator('.particle-transition')).toHaveAttribute('data-ready', 'true');
  await toggle.click();
  await expect(page.locator('.particle-transition')).toHaveAttribute('data-blending', 'true');
  await page.locator('.particle-transition canvas').evaluate(canvas => {
    const gl = (canvas as HTMLCanvasElement).getContext('webgl2');
    gl?.getExtension('WEBGL_lose_context')?.loseContext();
  });
  await expect(page.locator('.storefront-root')).toHaveAttribute('data-realm-phase', 'idle');
  await expect(page.locator('main')).not.toHaveAttribute('data-flow-hidden');
  await expect(draft).toHaveValue('flow-draft@example.test');
  await page.reload();
  await toggle.click();
  await expect(page.locator('.particle-transition')).toHaveAttribute('data-blending', 'true');
  await page.evaluate(() => scrollTo(0, 300));
  await expect(page.locator('.storefront-root')).toHaveAttribute('data-realm-phase', 'idle');
  await expect.poll(() => page.evaluate(() => scrollY)).toBeGreaterThan(200);
  await page.evaluate(() => scrollTo(0, 0));
  await toggle.click();
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await expect(page.locator('.storefront-root')).toHaveAttribute('data-realm-phase', 'idle');
  await expect(page.locator('main')).not.toHaveAttribute('data-flow-hidden');
});

test('home stays free of search and banners while product search opens in the navigation', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 844 });
  await page.goto('/?realm=demons');
  await expect(page.getByRole('button', { name: 'Open search', exact: true })).toHaveCount(0);
  await expect(page.locator('.preview-notice')).toHaveCount(0);
  await expect(page.getByRole('button', { name: /background motion/ })).toHaveCount(0);
  await page.goto('/products/demons-fire');
  const button = page.getByRole('button', { name: 'Open search', exact: true });
  await button.click();
  const search = page.getByRole('searchbox');
  await expect(search).toBeFocused();
  const bounds = (await search.boundingBox())!;
  expect(bounds.y).toBeLessThan(160);
  await search.fill('Heaven');
  await page.keyboard.press('Escape');
  await expect(button).toBeFocused();
  await expect(search).toBeHidden();
  await expect(page.locator('.product-view-tabs')).toHaveCSS('border-top-width', '0px');
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});

test('visible wardrobe exchanges live garments on the same canvas instead of freezing a section image', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.addInitScript(() => localStorage.setItem('ad-ambient-motion', 'paused'));
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/?realm=angels');
  await page.locator('#wardrobe').scrollIntoViewIfNeeded();
  await expect(page.locator('.rail-piece[data-active=true]')).toHaveAttribute('data-loaded', 'true');
  const canvas = page.locator('.wardrobe-canvas canvas');
  await canvas.evaluate(node => node.setAttribute('data-identity', 'original'));
  await expect(page.locator('.storefront-root')).toHaveAttribute('data-motion-paused', 'false');
  await page.getByRole('switch', { name: 'Demons realm', exact: true }).click();
  await expect(page.locator('.particle-transition')).toHaveAttribute('data-kind', 'garments');
  await expect(page.locator('.wardrobe-canvas')).toHaveAttribute('data-realm-handover', 'true');
  await expect(page.locator('main')).not.toHaveAttribute('data-flow-hidden');
  await expect(page.locator('.particle-transition')).toHaveAttribute('data-active', 'false');
  await expect(page.locator('.storefront-root')).toHaveAttribute('data-realm-phase', 'idle');
  await expect(canvas).toHaveAttribute('data-identity', 'original');
  await expect(page.locator('.selected-piece h2')).toHaveText('Inner Fire');
  await expect(page.locator('.rail-piece[data-active=true]')).toHaveAttribute('data-loaded', 'true');
});
