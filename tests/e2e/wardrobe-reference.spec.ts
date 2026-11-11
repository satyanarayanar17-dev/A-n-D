import { test, expect } from '@playwright/test';

test('reference hover and product lift preserve the rack and canvas geometry', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.goto('/?realm=angels');
  const canvas = page.locator('.wardrobe-canvas canvas');
  await expect(page.locator('.rail-piece[data-active=true]')).toHaveAttribute('data-loaded', 'true');
  await page.waitForLoadState('networkidle');
  const neighbour = page.locator('.rail-piece[data-position="1"]');
  const label = await neighbour.getAttribute('aria-label');
  await neighbour.hover();
  await expect(neighbour).toHaveAttribute('data-inspected', 'true');
  await expect(page.locator('.selected-piece h2')).toHaveText(label!.replace(/^Select /, ''));
  await page.waitForTimeout(400);
  await page.screenshot({ path: 'test-results/reference-hover.png' });
  const before = await canvas.boundingBox();
  const slot = await neighbour.boundingBox();
  await canvas.evaluate(node => node.setAttribute('data-reference-canvas', 'persistent'));
  await neighbour.click();
  await expect(page.locator('.wardrobe')).toHaveAttribute('data-focused', 'true');
  for (const [delay, name] of [[100, 'lift'], [160, 'reveal'], [300, 'settled']] as const) {
    await page.waitForTimeout(delay);
    await page.screenshot({ path: `test-results/reference-focus-${name}.png` });
  }
  const focusedBounds = await canvas.boundingBox();
  expect(focusedBounds!.width).toEqual(before!.width);
  expect(focusedBounds!.height).toBeGreaterThan(500);
  await expect(canvas).toHaveAttribute('data-reference-canvas', 'persistent');
  await page.getByRole('button', { name: 'Close product', exact: true }).click();
  await expect(page.locator('.wardrobe')).toHaveAttribute('data-focused', 'false');
  await page.mouse.move(0, 0);
  await page.waitForTimeout(550);
  const returned = await neighbour.boundingBox();
  // Its hook retains the original rail position after the preview yaw settles.
  expect(Math.abs(returned!.x + returned!.width / 2 - slot!.x - slot!.width / 2)).toBeLessThan(45);
  await expect(neighbour).toBeFocused();
  await page.screenshot({ path: 'test-results/reference-return.png' });
  await neighbour.click();
  const purchase = page.locator('.buy-box');
  await purchase.getByRole('radio', { name: 'M', exact: true }).check();
  await purchase.getByRole('button', { name: 'Add to bag', exact: true }).click();
  await expect(page.locator('.garment-bag-flight')).toHaveCount(1);
  await page.screenshot({ path: 'test-results/reference-bag-flight.png' });
  await expect(page.getByRole('dialog')).toBeVisible();
  await expect(page.locator('.wardrobe')).toHaveAttribute('data-focused', 'false');
  await page.waitForTimeout(550);
  await page.screenshot({ path: 'test-results/reference-bag-open.png' });
  await expect(page.locator('.garment-bag-flight')).toHaveCount(0);
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).not.toBeVisible();
  await expect(page.locator('.bag-link')).toBeFocused();
});

test('mobile rack clears its controls and focus remains purchasable at every target width', async ({ page }) => {
  for (const width of [320, 390, 768, 1440]) {
    await page.setViewportSize({ width, height: width < 760 ? 844 : 1000 });
    await page.goto('/?realm=demons');
    await expect(page.locator('.rail-piece[data-active=true]')).toHaveAttribute('data-loaded', 'true');
    await expect(page.locator('.rail-piece')).toHaveCount(width < 760 ? 3 : 6);
    const garment = await page.locator('.rail-piece[data-active=true]').boundingBox();
    const controls = await page.locator('.wardrobe-bottom').boundingBox();
    expect(garment!.y + garment!.height).toBeLessThan(controls!.y);
    await page.screenshot({ path: `test-results/reference-browse-${width}.png` });
    await page.getByRole('button', { name: /Explore this piece/ }).click();
    await expect(page.locator('.wardrobe')).toHaveAttribute('data-focused', 'true');
    const selected = page.locator('.buy-box').getByRole('radio', { name: 'M', exact: true });
    await selected.check();
    await expect(page.locator('.buy-box').getByRole('button', { name: 'Add to bag', exact: true })).toBeEnabled();
    await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    await page.locator('.living-wardrobe').screenshot({ path: `test-results/reference-product-${width}.png`, style: '.skip-link:not(:focus){visibility:hidden}' });
  }
});
