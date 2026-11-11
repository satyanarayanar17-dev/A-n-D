import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { chromium, expect } from '@playwright/test';

const storefront = 'http://127.0.0.1:3000';
const health = 'http://127.0.0.1:3001/health';
const root = fileURLToPath(new URL('../', import.meta.url));
async function requireOfflineApi() {
  let responded = false;
  try { await fetch(health, { signal: AbortSignal.timeout(3000), redirect: 'manual' }); responded = true; }
  catch { /* A transport failure is the required controlled offline condition. */ }
  assert.equal(responded, false, 'Refusing offline smoke: the commerce health endpoint responds. Stop the local API separately before running this check.');
}

await requireOfflineApi();
const browser = await chromium.launch({ headless: true, ...(process.platform === 'win32' ? { channel: 'chrome' } : {}) });
try {
  const page = await browser.newPage({ viewport: { width: 1440, height: 1000 }, reducedMotion: 'reduce' });
  page.setDefaultTimeout(20_000);
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  const slugs = new Set();
  const imageLoaded = async locator => {
    await expect.poll(() => locator.evaluate(image => image.complete && image.naturalWidth > 0)).toBe(true);
  };
  await page.goto(`${storefront}/?realm=angels`, { waitUntil: 'domcontentloaded', timeout: 45_000 });
  await expect(page.locator('.service-notice')).toContainText('You can still explore the artwork');

  for (const [realm, count] of [['angels', 7], ['demons', 6]]) {
    if (realm === 'demons') await page.getByRole('switch', { name: 'Demons realm', exact: true }).click();
    await expect(page.locator('.living-wardrobe')).toHaveAttribute('data-realm', realm);
    const catalogPage = await browser.newPage({ reducedMotion: 'reduce' });
    await catalogPage.goto(`${storefront}/collections?realm=${realm}`);
    await expect(catalogPage.locator('.product-card')).toHaveCount(count);
    await expect(catalogPage.locator('.card-heading > p')).toHaveText(Array(count).fill('Price unavailable'));
    for (const href of await catalogPage.locator('.product-card h3 a').evaluateAll(links => links.map(link => link.getAttribute('href')))) slugs.add(href);
    await catalogPage.close();

    const selected = page.locator('.selected-piece h2');
    const originalTitle = await selected.textContent();
    await page.getByRole('button', { name: 'Next piece', exact: true }).click();
    await expect(selected).not.toHaveText(originalTitle);
    await page.getByRole('button', { name: 'Previous piece', exact: true }).click();
    await expect(selected).toHaveText(originalTitle);
    const active = page.locator('.rail-piece[data-active=true]');
    await imageLoaded(active.locator('img'));
    await active.click();

    const focus = page.locator('.wardrobe-focus');
    const stage = page.locator('.wardrobe-stage');
    await expect(focus).toBeVisible();
    await expect(stage).toHaveAttribute('data-view', '3d');
    await expect(focus.locator('.view-switch').getByRole('button')).toHaveText(['3D', 'Front', 'Back', 'Texture']);
    await expect(focus.getByRole('slider', { name: /rotate/i })).toHaveCount(0);
    await expect(focus.locator('.price-row > p')).toHaveText('Price unavailable');
    await expect(focus.getByRole('button', { name: 'Currently unavailable', exact: true })).toBeDisabled();
    await expect(focus.getByRole('radio')).toHaveCount(0);
    for (const [name, view] of [['Front', 'front'], ['Back', 'back'], ['Texture', 'texture']]) {
      await focus.getByRole('button', { name, exact: true }).click();
      await expect(stage).toHaveAttribute('data-view', view);
      await expect(stage).toHaveAttribute('data-static', 'true');
      await expect(stage.locator('.wardrobe-canvas')).toBeHidden();
      const poster = stage.locator('.wardrobe-static-view img');
      await expect(poster).toBeVisible();
      await expect(poster).toHaveAttribute('alt', view === 'texture' ? /fabric texture and print detail$/ : new RegExp(`${view} view$`));
      await imageLoaded(poster);
    }
    await focus.getByRole('button', { name: '3D', exact: true }).click();
    await expect(stage).toHaveAttribute('data-view', '3d');
    await expect(stage).toHaveAttribute('data-static', 'false');
    if (realm === 'angels') await page.getByRole('button', { name: 'Close product', exact: true }).click();
  }

  assert.equal(slugs.size, 13, 'Both realms must retain all 13 original products while the API is offline.');
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await requireOfflineApi();
  assert.deepEqual(errors, [], 'Offline browsing must not raise uncaught browser errors.');
  await mkdir(path.join(root, '.local'), { recursive: true });
  const screenshot = path.join(root, '.local/offline-wardrobe.png');
  await page.screenshot({ path: screenshot });
  console.log(`Offline wardrobe passed: 7 Angels + 6 Demons, the shared realm switch, rail navigation, 3D/front/back/texture views, unavailable purchasing, and no browser errors. Screenshot: ${screenshot}`);
} finally {
  await browser.close();
}
