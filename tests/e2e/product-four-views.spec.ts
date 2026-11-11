import { test, expect } from '@playwright/test';

test('3D garments follow the mouse without a press and preserve their angle on re-entry', async ({ page }) => {
  await page.goto('/products/demons-wicked');
  const stage = page.locator('.product-view-stage');
  await expect(page.locator('.four-view-gallery')).toHaveAttribute('data-ready', 'true');
  const bounds = (await stage.boundingBox())!;
  await page.mouse.move(0, 0);
  await page.mouse.move(bounds.x + bounds.width * .1, bounds.y + bounds.height * .5);
  await page.mouse.move(bounds.x + bounds.width * .8, bounds.y + bounds.height * .5, { steps: 10 });
  await expect.poll(async () => Number(await stage.getAttribute('data-rotation'))).toBeGreaterThan(200);
  const rotation = await stage.getAttribute('data-rotation');
  await page.mouse.move(bounds.x + bounds.width * .8, bounds.y - 10);
  await page.mouse.move(bounds.x + bounds.width * .2, bounds.y + bounds.height * .5);
  await expect(stage).toHaveAttribute('data-rotation', rotation!);
  await page.locator('.four-view-gallery .product-view-tabs').getByRole('button', { name: 'Front', exact: true }).click();
  await page.mouse.move(bounds.x + bounds.width * .3, bounds.y + bounds.height * .5);
  await page.mouse.move(bounds.x + bounds.width * .7, bounds.y + bounds.height * .5, { steps: 5 });
  await expect(stage).toHaveAttribute('data-rotation', '0');
});

test('the world rail presents garments without spinning them: rotation belongs to the product page', async ({ page }) => {
  await page.goto('/angels');
  const stage = page.locator('.wardrobe-stage');
  await expect(stage).toHaveAttribute('data-ready', 'true');
  const bounds = (await stage.boundingBox())!;
  await page.mouse.move(bounds.x + bounds.width * .2, bounds.y + bounds.height * .5);
  await page.mouse.move(bounds.x + bounds.width * .8, bounds.y + bounds.height * .5, { steps: 10 });
  await expect(stage).toHaveAttribute('data-rotation', '0');
});

test('product has four views, direct full-turn interaction and a persistent canvas', async ({ page }) => {
  await page.goto('/products/demons-fire?size=M');
  const gallery = page.locator('.four-view-gallery');
  const stage = gallery.locator('.product-view-stage');
  const views = gallery.getByRole('group', { name: 'Product views', exact: true });
  await expect(gallery).toHaveAttribute('data-view', '3d');
  await expect(gallery).toHaveAttribute('data-ready', 'true');
  await expect(views.getByRole('button')).toHaveText(['3D', 'Front', 'Back', 'Texture']);
  await expect(page.getByRole('slider', { name: /rotate/i })).toHaveCount(0);
  await gallery.locator('canvas').evaluate(canvas => canvas.setAttribute('data-persistent-view', 'yes'));

  await stage.focus();
  for (let turn = 0; turn < 26; turn++) await page.keyboard.press('ArrowRight');
  await expect(stage).toHaveAttribute('data-rotation', '390');
  const bounds = await stage.boundingBox();
  expect(bounds).not.toBeNull();
  await page.mouse.move(bounds!.x + bounds!.width * .2, bounds!.y + bounds!.height * .5);
  await page.mouse.down();
  await page.mouse.move(bounds!.x + bounds!.width * .8, bounds!.y + bounds!.height * .5, { steps: 8 });
  await page.mouse.up();
  await expect.poll(async () => Number(await stage.getAttribute('data-rotation'))).toBeGreaterThan(440);

  const size = page.locator('.buy-box').getByRole('radio', { name: 'M', exact: true });
  await expect(size).toBeChecked();
  for (const [name, view] of [['Front', 'front'], ['Back', 'back'], ['Texture', 'texture']] as const) {
    await views.getByRole('button', { name, exact: true }).click();
    await expect(gallery).toHaveAttribute('data-view', view);
    await expect(gallery.locator('.wardrobe-canvas')).toBeHidden();
    await expect(gallery.locator('.gallery-poster img')).toBeVisible();
    await expect(size).toBeChecked();
  }
  await expect(gallery.locator('.gallery-poster img')).toHaveAttribute('src', /detail/);
  await views.getByRole('button', { name: '3D', exact: true }).click();
  await expect(gallery.locator('canvas')).toHaveAttribute('data-persistent-view', 'yes');
  await expect(gallery.locator('.wardrobe-canvas')).toBeVisible();

  for (const width of [320, 390, 768, 1440]) {
    await page.setViewportSize({ width, height: 1000 });
    await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(true);
    await expect(views.getByRole('button', { name: 'Texture', exact: true })).toBeVisible();
  }
});

test('all image views and size selection survive WebGL failure', async ({ page }) => {
  await page.addInitScript(() => {
    const original = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement, context: string, ...args: unknown[]) {
      if (context.startsWith('webgl') || context === 'experimental-webgl') return null;
      return Reflect.apply(original, this, [context, ...args]);
    } as typeof original;
  });
  await page.goto('/products/angels-heaven');
  const gallery = page.locator('.four-view-gallery');
  await expect(gallery).toHaveAttribute('data-view', '3d');
  await expect(gallery.getByText('3D is unavailable.', { exact: false })).toBeVisible();
  await expect(gallery.locator('.gallery-poster img')).toBeVisible();
  for (const name of ['Front', 'Back', 'Texture']) {
    await gallery.getByRole('button', { name, exact: true }).click();
    await expect(gallery).toHaveAttribute('data-view', name.toLowerCase());
    await expect(gallery.locator('.gallery-poster img')).toBeVisible();
  }
  const buy = page.locator('.buy-box');
  await buy.locator('input[type=radio]:enabled').first().check();
  await expect(buy.getByRole('button', { name: 'Add to bag', exact: true })).toBeEnabled();
});

test('legacy artwork links open Texture and vertical touch scrolling remains native', async ({ browser }) => {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, reducedMotion: 'reduce' });
  try {
    const page = await context.newPage();
    await page.goto('http://127.0.0.1:3000/products/angels-heaven?view=artwork');
    const gallery = page.locator('.four-view-gallery');
    await expect(gallery).toHaveAttribute('data-view', 'texture');
    await gallery.getByRole('button', { name: '3D', exact: true }).click();
    await expect(gallery).toHaveAttribute('data-view', '3d');
    await expect(gallery).toHaveAttribute('data-ready', 'true');
    const stage = gallery.locator('.product-view-stage');
    const bounds = await stage.boundingBox();
    const input = await context.newCDPSession(page);
    const x = Math.round(bounds!.x + bounds!.width * .5);
    const y = Math.round(bounds!.y + bounds!.height * .8);
    await input.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] });
    for (let delta = 20; delta <= 220; delta += 20) await input.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x, y: y - delta }] });
    await input.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await expect.poll(() => page.evaluate(() => scrollY)).toBeGreaterThan(60);
    await expect(stage).toHaveAttribute('data-rotation', '0');
  } finally { await context.close(); }
});
