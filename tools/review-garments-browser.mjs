import assert from 'node:assert/strict';
import { mkdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium, expect } from '@playwright/test';
import sharp from 'sharp';

// Load every GLB, then inspect its explicit static Front and Back presentation.
// Four-view products intentionally hide the canvas in those image modes.
// Loading assertions complement, but do not replace, inspecting the contact sheets.
const root = fileURLToPath(new URL('../', import.meta.url));
const storefront = process.env.STOREFRONT_URL || 'http://127.0.0.1:3000';
const output = path.join(root, '.local/garment-browser-review');
const catalog = JSON.parse(await readFile(path.join(root, 'packages/catalog/catalog.json'), 'utf8'));
await mkdir(output, { recursive: true });
const browser = await chromium.launch({ headless: true, ...(process.platform === 'win32' ? { channel: 'chrome' } : {}) });
try {
  const page = await browser.newPage({ viewport: { width: 1440, height: 1000 }, reducedMotion: 'reduce' });
  page.setDefaultTimeout(20_000);
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  for (const realm of ['angels', 'demons']) {
    const tiles = [];
    const pieces = catalog.filter(piece => piece.realm === realm);
    for (const piece of pieces) {
      await page.goto(`${storefront}/products/${piece.id}`, { waitUntil: 'domcontentloaded' });
      const gallery = page.locator('.four-view-gallery');
      await expect(gallery).toHaveAttribute('data-ready', 'true');
      for (const view of ['front', 'back']) {
        await gallery.getByRole('group', { name: 'Product views', exact: true }).getByRole('button', { name: view === 'front' ? 'Front' : 'Back', exact: true }).click();
        await expect(gallery).toHaveAttribute('data-view', view);
        const presentation = gallery.locator('.gallery-poster');
        await expect.poll(() => presentation.locator('img').evaluate(image => image.complete && image.naturalWidth > 0)).toBe(true);
        await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
        const screenshot = await presentation.screenshot();
        const garment = await sharp(screenshot)
          .resize(260, 310, { fit: 'contain', background: realm === 'angels' ? '#f3eee4' : '#180e12' }).png().toBuffer();
        const label = Buffer.from(`<svg width="260" height="30"><rect width="100%" height="100%" fill="#302b24"/><text x="10" y="20" font-family="Arial" font-size="12" fill="#f3eee4">${piece.title.replaceAll('&', '&amp;')} / ${view}</text></svg>`);
        const tile = await sharp({ create: { width: 260, height: 340, channels: 3, background: '#302b24' } })
          .composite([{ input: label, top: 0, left: 0 }, { input: garment, top: 30, left: 0 }]).png().toBuffer();
        tiles.push(tile);
      }
    }
    const sheet = path.join(output, `${realm}-browser.jpg`);
    await sharp({ create: { width: 1040, height: Math.ceil(tiles.length / 4) * 340, channels: 3, background: '#302b24' } })
      .composite(tiles.map((input, index) => ({ input, top: Math.floor(index / 4) * 340, left: index % 4 * 260 })))
      .jpeg({ quality: 94 }).toFile(sheet);
    console.log(`Loaded ${pieces.length} ${realm} GLBs; explicit Front/Back image-view contact sheet: ${sheet}`);
  }
  assert.deepEqual(errors, [], 'Garment review must not raise browser errors.');
} finally {
  await browser.close();
}
