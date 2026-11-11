import { test, expect } from '@playwright/test';

test('After Hours home uses one campaign and remains readable at every target width', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', error => errors.push(error.message));
  for (const realm of ['angels', 'demons']) {
    await page.goto(`/?realm=${realm}`);
    await expect(page.locator('.campaign-image img')).toHaveAttribute('src', `/media/campaign/${realm}.webp`);
    await expect.poll(() => page.locator('.campaign-image img').evaluate(image => (image as HTMLImageElement).naturalWidth)).toBeGreaterThan(1000);
    await expect(page.getByRole('switch', { name: 'Demons realm', exact: true })).toHaveCount(1);
    await expect(page.locator('.campaign-hero')).toHaveCount(1);
    await expect(page.locator('.product-card')).toHaveCount(0);
    await expect(page.locator('#story')).toContainText('You were never');
    await expect(page.locator('.artwork-chapter')).toHaveCount(1);
    for (const width of [320, 390, 768, 1440]) {
      await page.setViewportSize({ width, height: width < 760 ? 844 : 1000 });
      await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(true);
      const headline = await page.locator('#campaign-title').boundingBox();
      expect(headline!.x).toBeGreaterThanOrEqual(0);
      expect(headline!.x + headline!.width).toBeLessThanOrEqual(width);
      await expect(page.locator('.campaign-cta')).toHaveAttribute('href', '#wardrobe');
    }
  }
  expect(errors).toEqual([]);
});

test('collection switches in place and keeps the selected sorting', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.goto('/collections?realm=angels');
  await page.getByRole('combobox', { name: 'Sort collection' }).selectOption('name');
  const section = page.locator('.collection-store');
  const before = await section.evaluate(node => node.getBoundingClientRect().top);
  await page.getByRole('switch', { name: 'Demons realm', exact: true }).click();
  await expect(page.locator('.storefront-root')).toHaveAttribute('data-realm-phase', 'idle');
  await expect(page.locator('.collection-store')).toHaveAttribute('data-realm', 'demons');
  await expect(page.getByRole('combobox', { name: 'Sort collection' })).toHaveValue('name');
  await expect(page.locator('.product-card')).toHaveCount(6);
  const after = await section.evaluate(node => node.getBoundingClientRect().top);
  expect(Math.abs(after - before)).toBeLessThan(50);
  await expect(page.getByRole('switch', { name: 'Demons realm', exact: true })).toBeFocused();
});

test('home focus has four views, direct full turns and coherent realm changes', async ({ page }) => {
  await page.goto('/?realm=angels&piece=angels-heaven&size=M');
  const focus = page.locator('.wardrobe-focus');
  const stage = page.locator('.wardrobe-stage');
  await expect(stage).toHaveAttribute('data-view', '3d');
  await expect(stage).toHaveAttribute('data-ready', 'true');
  await expect(focus.locator('.product-view-tabs button')).toHaveText(['3D', 'Front', 'Back', 'Texture']);
  await expect(page.getByRole('slider', { name: /rotate/i })).toHaveCount(0);
  await page.locator('.wardrobe-canvas canvas').evaluate(canvas => canvas.setAttribute('data-kept', 'yes'));
  await stage.focus();
  for (let step = 0; step < 13; step++) await page.keyboard.press('ArrowRight');
  await expect(stage).toHaveAttribute('data-rotation', '390');
  for (const view of ['Front', 'Back', 'Texture']) {
    await focus.getByRole('button', { name: view, exact: true }).click();
    await expect(stage).toHaveAttribute('data-view', view.toLowerCase());
    await expect(page.locator('.wardrobe-static-view img')).toBeVisible();
    await expect(page.locator('.wardrobe-canvas')).toBeHidden();
    await expect(focus.getByRole('radio', { name: 'M', exact: true })).toBeChecked();
  }
  await focus.getByRole('button', { name: '3D', exact: true }).click();
  await expect(page.locator('.wardrobe-canvas canvas')).toHaveAttribute('data-kept', 'yes');
  await page.getByRole('switch', { name: 'Demons realm', exact: true }).click();
  await expect(page.locator('.wardrobe')).toHaveAttribute('data-focused', 'true');
  await expect(page.locator('.wardrobe')).toHaveAttribute('data-realm', 'demons');
  await expect(stage).toHaveAttribute('data-view', '3d');
  await expect(page.locator('.wardrobe-focus h2')).toHaveText('Inner Fire');
  await expect(focus.getByRole('radio', { name: 'M', exact: true })).not.toBeChecked();
  await expect(page.getByRole('switch', { name: 'Demons realm', exact: true })).toBeFocused();
  await page.goBack();
  await expect(page.locator('.wardrobe')).toHaveAttribute('data-realm', 'angels');
  await expect(page.locator('.wardrobe-focus h2')).toHaveText('Heaven Worn');
  await expect(focus.getByRole('radio', { name: 'M', exact: true })).toBeChecked();
  await page.goForward();
  await expect(page.locator('.wardrobe-focus h2')).toHaveText('Inner Fire');
});
