import { test, expect, type Page } from '@playwright/test';

async function fits(page: Page) {
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(true);
  await expect.poll(() => page.evaluate(() => [...document.images].filter(image => image.complete && !image.naturalWidth).map(image => image.currentSrc || image.src))).toEqual([]);
}

test('wardrobe selection, realm memory and product history remain connected', async ({ page }) => {
  await page.goto('/?realm=angels');
  const stage = page.locator('.wardrobe');
  await expect(stage).toHaveAttribute('data-focused', 'false');
  await page.getByRole('button', { name: 'Next piece', exact: true }).click();
  const selected = await page.locator('.selected-piece h2').textContent();
  await page.getByRole('switch', { name: 'Demons realm', exact: true }).click();
  await page.getByRole('switch', { name: 'Demons realm', exact: true }).click();
  await expect(page.locator('.selected-piece h2')).toHaveText(selected!);
  await page.getByRole('button', { name: /Explore this piece/ }).click();
  await expect(stage).toHaveAttribute('data-focused', 'true');
  await expect(page).toHaveURL(/piece=/);
  await page.goBack();
  await expect(stage).toHaveAttribute('data-focused', 'false');
  await page.goForward();
  await expect(stage).toHaveAttribute('data-focused', 'true');
  await page.getByRole('button', { name: 'Close product', exact: true }).click();
  await expect(stage).toHaveAttribute('data-focused', 'false');
  await expect(page.locator('.selected-piece h2')).toHaveText(selected!);
  await page.reload();
  await expect(page.locator('.selected-piece h2')).toHaveText(selected!);
});

test('direct product focus, mobile layout and inherited realm', async ({ page }) => {
  await page.goto('/?realm=demons&piece=demons-fire&view=back&size=M');
  await expect(page.locator('.wardrobe')).toHaveAttribute('data-focused', 'true');
  await expect(page.locator('.buy-box').getByRole('radio', { name: 'M', exact: true })).toBeChecked();
  for (const width of [320, 390, 768, 1440]) {
    await page.setViewportSize({ width, height: 1000 });
    await fits(page);
  }
  await page.keyboard.press('Escape');
  await expect(page.locator('.wardrobe')).toHaveAttribute('data-focused', 'false');
  await expect(page).not.toHaveURL(/piece=/);
  await page.goto('/account');
  await expect(page.locator('.realm-root').first()).toHaveAttribute('data-realm', 'demons');
  await fits(page);
  await page.goto('/?realm=angels&piece=not-a-published-product&size=INVALID');
  await expect(page.locator('.wardrobe')).toHaveAttribute('data-focused', 'false');
  await page.goto('/products/demons-fire?size=M');
  await expect(page.locator('.dimensional-gallery')).toHaveAttribute('data-ready', 'true');
  const size = page.locator('.buy-box').getByRole('radio', { name: 'M', exact: true });
  await expect(size).toBeChecked();
  await page.evaluate(() => window.history.pushState(null, '', '/products/demons-fire'));
  await expect(size).not.toBeChecked();
  await page.goBack();
  await expect(size).toBeChecked();
});

test('image fallback remains usable without WebGL or downloaded models', async ({ page }) => {
  await page.addInitScript(() => {
    const original = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement, context: string, ...args: unknown[]) {
      if (context.startsWith('webgl') || context === 'experimental-webgl') return null;
      return Reflect.apply(original, this, [context, ...args]);
    } as typeof original;
  });
  await page.route('**/*.glb', route => route.abort());
  await page.goto('/?realm=angels&piece=angels-heaven');
  await expect(page.locator('.wardrobe')).toHaveAttribute('data-focused', 'true');
  await expect(page.locator('.buy-box')).toBeVisible();
  await page.locator('.buy-box input[type=radio]:enabled').first().check();
  await expect(page.locator('.buy-box').getByRole('button', { name: 'Add to bag', exact: true })).toBeEnabled();
  await fits(page);
  await page.getByRole('button', { name: 'Close product', exact: true }).click();
  await page.getByRole('button', { name: 'Next piece', exact: true }).click();
  await expect(page.locator('.selected-piece h2')).not.toBeEmpty();
});

test('successful add opens an authoritative accessible bag drawer', async ({ page }) => {
  await page.goto('/?realm=demons&piece=demons-fire');
  const buy = page.locator('.buy-box');
  await buy.locator('input[type=radio]:enabled').first().check();
  await buy.getByRole('button', { name: 'Add to bag', exact: true }).click();
  const drawer = page.getByRole('dialog');
  await expect(drawer).toBeVisible();
  await expect(drawer).toContainText('Inner Fire');
  await expect(drawer.getByRole('link', { name: /View your bag/ })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(drawer).not.toBeVisible();
  await expect(page.locator('.wardrobe')).toHaveAttribute('data-focused', 'false');
  await expect(page.locator('.bag-link')).toBeFocused();
  await page.goto('/cart');
  await expect(page.locator('.bag-line')).toContainText('Inner Fire');
  await page.locator('.remove-item').click();
  await expect(page.locator('.empty-bag')).toBeVisible();
});

test('failed generated media keeps the original artwork and purchase controls', async ({ page }) => {
  await page.route('**/media/wardrobe/**', route => route.abort());
  await page.goto('/?realm=angels&piece=angels-heaven');
  await expect(page.locator('.wardrobe')).toHaveAttribute('data-focused', 'true');
  await expect(page.locator('.rail-piece[data-active=true]')).toHaveAttribute('data-loaded', 'false');
  await expect(page.locator('.rail-piece[data-active=true] img')).toBeVisible();
  await fits(page);
  await expect(page.locator('.buy-box')).toBeVisible();
});

test('normal motion rail renders and supports rapid selection safely', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  const errors: string[] = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.goto('/?realm=angels');
  await expect(page.locator('.rail-piece[data-active=true]')).toHaveAttribute('data-loaded', 'true');
  await page.waitForLoadState('networkidle');
  await page.screenshot({ path: 'test-results/wardrobe-angels-desktop.png' });
  for (let index = 0; index < 5; index++) await page.getByRole('button', { name: 'Next piece', exact: true }).click();
  await expect(page.locator('.rail-piece[data-active=true]')).toHaveAttribute('data-loaded', 'true');
  await page.locator('.wardrobe-canvas canvas').evaluate(canvas => { canvas.setAttribute('data-persistent-scene', 'yes'); });
  await page.getByRole('button', { name: /Explore this piece/ }).click();
  await expect(page.locator('.wardrobe')).toHaveAttribute('data-focused', 'true');
  await expect(page.locator('.wardrobe-canvas canvas')).toHaveAttribute('data-persistent-scene', 'yes');
  await fits(page);
  // Let the specified 450ms product-focus transition finish for a useful visual artifact.
  await page.waitForTimeout(550);
  await page.screenshot({ path: 'test-results/wardrobe-focus-desktop.png' });
  await page.getByRole('button', { name: 'Close product', exact: true }).click();
  await page.setViewportSize({ width: 390, height: 844 });
  await fits(page);
  await page.waitForTimeout(550);
  await page.screenshot({ path: 'test-results/wardrobe-mobile.png' });
  await page.getByRole('switch', { name: 'Demons realm', exact: true }).click();
  await expect(page.locator('.wardrobe')).toHaveAttribute('data-realm', 'demons');
  await expect(page.locator('.rail-piece[data-active=true]')).toHaveAttribute('data-loaded', 'true');
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.waitForLoadState('networkidle');
  await page.waitForTimeout(750);
  await fits(page);
  await page.screenshot({ path: 'test-results/wardrobe-demons-desktop.png' });
  expect(errors).toEqual([]);
});

test('mobile rail supports keyboard and dragging while vertical scrolling stays native', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/?realm=angels');
  await expect(page.locator('.rail-piece')).toHaveCount(3);
  const selected = page.locator('.selected-piece h2');
  const initial = await selected.textContent();
  await page.locator('.rail-piece[data-active=true]').focus();
  await page.keyboard.press('ArrowRight');
  await expect(selected).not.toHaveText(initial!);
  const next = await selected.textContent();
  await page.locator('#wardrobe').scrollIntoViewIfNeeded();
  const stage = await page.locator('.wardrobe-stage').boundingBox();
  expect(stage).not.toBeNull();
  await page.mouse.move(stage!.x + 270, stage!.y + stage!.height / 2);
  await page.mouse.down();
  await page.mouse.move(stage!.x + 95, stage!.y + stage!.height / 2, { steps: 10 });
  await page.mouse.up();
  await expect(selected).not.toHaveText(next!);
  await expect(page.locator('.wardrobe')).toHaveAttribute('data-focused', 'false');
  await page.mouse.wheel(0, 480);
  await expect.poll(() => page.evaluate(() => scrollY)).toBeGreaterThan(50);
  await fits(page);
});

test('context loss exposes fallback even when selecting a cached model', async ({ page }) => {
  await page.goto('/?realm=angels');
  await expect(page.locator('.rail-piece[data-active=true]')).toHaveAttribute('data-loaded', 'true');
  const supported = await page.locator('.wardrobe-canvas canvas').evaluate(canvas => {
    const gl = (canvas as HTMLCanvasElement).getContext('webgl2');
    const extension = gl?.getExtension('WEBGL_lose_context');
    if (!extension) return false;
    (canvas as HTMLCanvasElement & { contextLossTest?: WEBGL_lose_context }).contextLossTest = extension;
    extension.loseContext();
    return true;
  });
  expect(supported).toBe(true);
  await expect(page.locator('.rail-piece[data-active=true]')).toHaveAttribute('data-loaded', 'false');
  await page.getByRole('button', { name: 'Next piece', exact: true }).click();
  await expect(page.locator('.rail-piece[data-active=true]')).toHaveAttribute('data-loaded', 'false');
  await expect(page.locator('.rail-piece[data-active=true] img')).toBeVisible();
  await fits(page);
  await page.locator('.wardrobe-canvas canvas').evaluate(canvas => {
    (canvas as HTMLCanvasElement & { contextLossTest?: WEBGL_lose_context }).contextLossTest?.restoreContext();
  });
  await expect(page.locator('.rail-piece[data-active=true]')).toHaveAttribute('data-loaded', 'true');
});

test('touch swipe changes the garment without opening product focus', async ({ browser }) => {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, reducedMotion: 'reduce' });
  try {
    const page = await context.newPage();
    await page.goto('http://127.0.0.1:3000/?realm=demons');
    await expect(page.locator('.rail-piece')).toHaveCount(3);
    const selected = page.locator('.selected-piece h2');
    const before = await selected.textContent();
    await page.locator('#wardrobe').scrollIntoViewIfNeeded();
    const stage = await page.locator('.wardrobe-stage').boundingBox();
    const y = Math.round(stage!.y + stage!.height / 2);
    const input = await context.newCDPSession(page);
    await input.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: 285, y }] });
    for (let x = 265; x >= 85; x -= 20) await input.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x, y }] });
    await input.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await expect(selected).not.toHaveText(before!);
    await expect(page.locator('.wardrobe')).toHaveAttribute('data-focused', 'false');
    await fits(page);
  } finally { await context.close(); }
});
