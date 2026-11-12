// Offline browsing check: with the commerce API stopped, the storefront must still show the whole catalogue.
//
//   1. stop only the local API (leave the storefront on :3000 running)
//   2. npm run test:wardrobe:offline
//
// It refuses to run while the API answers. It checks the /angels and /demons rails (7 and 6 pieces), that a piece
// opens its page with the four gallery views, that purchasing is honestly unavailable, that /shop lists all 13 pieces
// and that nothing overflows or raises a browser error.
import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { chromium, expect } from '@playwright/test';

const storefront = process.env.STOREFRONT_URL || 'http://127.0.0.1:3000';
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
  const imageLoaded = async locator => {
    await expect.poll(() => locator.evaluate(image => image.complete && image.naturalWidth > 0)).toBe(true);
  };
  const noOverflow = () => expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);

  for (const [realm, count] of [['angels', 7], ['demons', 6]]) {
    await page.goto(`${storefront}/${realm}`, { waitUntil: 'domcontentloaded', timeout: 45_000 });
    await expect(page.getByRole('status').filter({ hasText: 'You can still explore the artwork' })).toBeVisible();
    const rail = page.locator('#wardrobe.living-wardrobe');
    await expect(rail).toBeVisible();
    await expect(rail).toHaveAttribute('data-realm', realm);
    await expect(rail.locator('.rail-piece')).toHaveCount(count);
    await expect(rail.locator('.rail-scrubber span')).toHaveText(`01 / ${String(count).padStart(2, '0')}`);

    const selected = rail.locator('.selected-piece h2');
    const firstTitle = await selected.textContent();
    await rail.getByRole('button', { name: 'Next piece', exact: true }).click();
    await expect(selected).not.toHaveText(firstTitle);
    await rail.getByRole('button', { name: 'Previous piece', exact: true }).click();
    await expect(selected).toHaveText(firstTitle);
    const active = rail.locator('.rail-piece[data-active=true]');
    await imageLoaded(active.locator('img'));
    await noOverflow();

    // the selected piece opens its page: four views, no purchase while the shop is away
    await active.click();
    await expect(page).toHaveURL(/\/products\/[a-z-]+/);
    const gallery = page.locator('.four-view-gallery');
    const views = gallery.getByRole('group', { name: 'Product views', exact: true });
    await expect(gallery).toHaveAttribute('data-view', '3d');
    await expect(views.getByRole('button')).toHaveText(['3D', 'Front', 'Back', 'Texture']);
    await expect(page.locator('.buy-box .price-row > p')).toHaveText('Price unavailable');
    await expect(page.getByRole('button', { name: 'Currently unavailable', exact: true })).toBeDisabled();
    await expect(page.locator('.buy-box').getByRole('radio')).toHaveCount(0);
    for (const [name, view] of [['Front', 'front'], ['Back', 'back'], ['Texture', 'texture']]) {
      await views.getByRole('button', { name, exact: true }).click();
      await expect(gallery).toHaveAttribute('data-view', view);
      await expect(gallery.locator('.wardrobe-canvas')).toBeHidden();
      const poster = gallery.locator('.gallery-poster img');
      await expect(poster).toBeVisible();
      await expect(poster).toHaveAttribute('alt', view === 'texture' ? /fabric texture and print detail$/ : new RegExp(`${view} view$`));
      await imageLoaded(poster);
    }
    await views.getByRole('button', { name: '3D', exact: true }).click();
    await expect(gallery).toHaveAttribute('data-view', '3d');
    await noOverflow();
  }

  await page.goto(`${storefront}/shop`);
  const slugs = new Set(await page.locator('.ad-pair-card article a[href^="/products/"]').evaluateAll(links => links.map(link => link.getAttribute('href'))));
  assert.equal(slugs.size, 13, 'The shop must list all 13 pieces while the API is offline.');
  await noOverflow();
  await requireOfflineApi();
  assert.deepEqual(errors, [], 'Offline browsing must not raise uncaught browser errors.');
  await mkdir(path.join(root, '.local'), { recursive: true });
  const screenshot = path.join(root, '.local/offline-wardrobe.png');
  await page.screenshot({ path: screenshot });
  console.log(`Offline browsing passed: 7 Angels and 6 Demons on the rails, 13 pieces in the shop, the four gallery views, purchasing unavailable, and no browser errors. Screenshot: ${screenshot}`);
} finally {
  await browser.close();
}
