import { test, expect } from '@playwright/test';

test('realm control stays centred and deliberate feedback preserves the draft', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.goto('/account');
  const toggle = page.getByRole('switch', { name: 'Demons realm', exact: true });
  for (const width of [320, 390, 768, 1440]) {
    await page.setViewportSize({ width, height: 1000 });
    const control = (await toggle.boundingBox())!;
    expect(Math.abs(control.x + control.width / 2 - width / 2)).toBeLessThanOrEqual(1);
    const brand = (await page.locator('.site-header .brand').boundingBox())!;
    const actions = (await page.locator('.site-header>nav').boundingBox())!;
    expect(brand.x + brand.width).toBeLessThanOrEqual(control.x);
    expect(actions.x).toBeGreaterThanOrEqual(control.x + control.width);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
  }
  const draft = page.locator('input[type=email]').first();
  await draft.fill('eclipse-draft@example.invalid');
  const phases = await page.evaluate(async () => {
    const root = document.querySelector('.storefront-root')!;
    (document.querySelector('.realm-toggle') as HTMLButtonElement).click();
    const samples: string[] = [];
    for (let frame = 0; frame < 8; frame += 1) {
      await new Promise<void>(resolve => requestAnimationFrame(() => resolve()));
      samples.push(root.getAttribute('data-realm-phase')!);
    }
    return samples;
  });
  expect(phases).toContain('cover');
  await expect(page.locator('.storefront-root')).toHaveAttribute('data-realm-phase', 'idle');
  await expect(draft).toHaveValue('eclipse-draft@example.invalid');
});

test('Section particle flow persists across a delayed product navigation and restores the switch focus', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.goto('/products/angels-heaven');
  let release!: () => void;
  let requested = false;
  const held = new Promise<void>(resolve => { release = resolve; });
  await page.route(/\/products\/demons-[^/?]+/, async route => {
    requested = true;
    await held;
    await route.continue();
  });
  try {
    await page.locator('.particle-transition').evaluate(node => node.setAttribute('data-persistent', 'yes'));
    await page.getByRole('switch', { name: 'Demons realm', exact: true }).click();
    await expect.poll(() => requested).toBe(true);
    await expect(page.locator('.storefront-root')).toHaveAttribute('data-realm-phase', 'cover');
    await expect(page.locator('.product-information h1')).toHaveText('Heaven Worn');
    release();
    await expect(page).toHaveURL(/\/products\/demons-/);
    await expect(page.locator('.storefront-root')).toHaveAttribute('data-realm-phase', 'idle');
    await expect(page.locator('.particle-transition')).toHaveAttribute('data-persistent', 'yes');
    await expect(page.getByRole('switch', { name: 'Demons realm', exact: true })).toBeFocused();
    await expect(page.locator('.realm-root')).toHaveAttribute('data-realm', 'demons');
  } finally { release(); await page.unroute(/\/products\/demons-[^/?]+/); }
});

test('compact mobile product retains four modes, magnification and a persistent model', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/products/demons-fire?size=M');
  const gallery = page.locator('.four-view-gallery');
  await expect(gallery).toHaveAttribute('data-ready', 'true');
  expect((await gallery.boundingBox())!.height).toBeLessThanOrEqual(500);
  expect((await page.locator('.product-information h1').boundingBox())!.y).toBeLessThan(844);
  await gallery.locator('canvas').evaluate(node => node.setAttribute('data-model-identity', 'kept'));
  await gallery.getByRole('button', { name: 'Texture', exact: true }).click();
  await gallery.getByRole('button', { name: 'Magnify detail', exact: true }).click();
  await expect(gallery.locator('.texture-detail')).toHaveAttribute('data-zoomed', 'true');
  await expect(page).toHaveURL(/view=texture/);
  await gallery.getByRole('button', { name: 'Reset detail', exact: true }).click();
  await expect(gallery.locator('.texture-detail')).toHaveAttribute('data-zoomed', 'false');
  await gallery.getByRole('button', { name: '3D', exact: true }).click();
  await expect(gallery.locator('canvas')).toHaveAttribute('data-model-identity', 'kept');
  await expect(page.locator('.buy-box').getByRole('radio', { name: 'M', exact: true })).toBeChecked();
  await expect(gallery.locator('.product-view-tabs button')).toHaveCount(4);
  await page.evaluate(() => scrollTo(0, 0));
  await page.getByRole('button', { name: 'Add selected piece to bag', exact: true }).click();
  const drawer = page.getByRole('dialog', { name: 'Your bag', exact: false });
  await expect(drawer).toBeVisible();
  await expect(drawer.locator('.drawer-line')).toHaveCount(1);
  await expect(drawer.locator('.drawer-variant')).toContainText('M');
  await drawer.getByRole('button', { name: 'Remove', exact: true }).click();
  await expect(drawer.locator('.drawer-line')).toHaveCount(0);
});

test('a second product switch cancels the outstanding destination and keeps the latest realm', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.goto('/products/angels-heaven?view=3d');
  let release!: () => void;
  let requested = false;
  const held = new Promise<void>(resolve => { release = resolve; });
  await page.route(/\/products\/demons-[^/?]+/, async route => {
    requested = true; await held; await route.continue();
  });
  try {
    const toggle = page.getByRole('switch', { name: 'Demons realm', exact: true });
    await toggle.click();
    await expect.poll(() => requested).toBe(true);
    await toggle.click();
    await expect(page.locator('.storefront-root')).toHaveAttribute('data-requested-realm', 'angels');
    release();
    await expect(page.locator('.storefront-root')).toHaveAttribute('data-realm-phase', 'idle');
    await expect(page).toHaveURL(/\/products\/angels-heaven/);
    await expect(page.locator('.product-information h1')).toHaveText('Heaven Worn');
    await expect(toggle).not.toBeChecked();
  } finally { release(); await page.unroute(/\/products\/demons-[^/?]+/); }
});
