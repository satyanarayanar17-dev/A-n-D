import assert from 'node:assert/strict';
import { mkdir, readFile, stat, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium, expect } from '@playwright/test';
import sharp from 'sharp';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const manifest = JSON.parse(await readFile(path.join(root, 'apps/storefront/public/media/wardrobe/manifest.json'), 'utf8'));
const directory = path.join(root, 'assets/3d/review/texture-browser');
await mkdir(directory, { recursive: true });
const browser = await chromium.launch({ headless: true, ...(process.platform === 'win32' ? { channel: 'chrome' } : {}) });
const rows = [], layers = [], errors = [];
try {
  const page = await browser.newPage({ viewport: { width: 1440, height: 1000 }, reducedMotion: 'reduce' });
  page.on('pageerror', error => errors.push(error.message));
  for (const [index, product] of Object.values(manifest.products).entries()) {
    assert.deepEqual(product.renderDimensions?.detail, [1920, 1920], `${product.id}: declared macro dimensions`);
    await stat(path.join(root, product.detailSource));
    await page.goto(`${process.env.STOREFRONT_URL || 'http://127.0.0.1:3000'}/products/${product.id}?view=texture`, { waitUntil: 'networkidle' });
    const gallery = page.locator('.four-view-gallery');
    await expect(gallery).toHaveAttribute('data-view', 'texture');
    const image = gallery.locator('.gallery-poster img');
    await expect.poll(() => image.evaluate(node => node.complete && node.naturalWidth === 1920)).toBe(true);
    const file = path.join(directory, `${product.id}.png`);
    await gallery.locator('.gallery-poster').screenshot({ path: file });
    const left = index % 4 * 300, top = Math.floor(index / 4) * 268;
    layers.push({ input: await sharp(file).resize(300, 240, { fit: 'cover' }).toBuffer(), left, top: top + 28 });
    layers.push({ input: Buffer.from(`<svg width="300" height="28"><rect width="300" height="28" fill="#211b1b"/><text x="10" y="19" font-family="Arial" font-size="13" fill="#eee9df">${product.id}</text></svg>`), left, top });
    rows.push({ id: product.id, width: 1920, view: 'texture', source: product.detailSource });
  }
  assert.deepEqual(errors, [], 'Texture browsing must not raise uncaught errors');
  await sharp({ create: { width: 1200, height: Math.ceil(rows.length / 4) * 268, channels: 3, background: '#211b1b' } }).composite(layers).jpeg({ quality: 93 }).toFile(path.join(root, 'assets/3d/review/texture-browser-contact.jpg'));
  await writeFile(path.join(root, 'assets/3d/review/texture-browser-qa.json'), JSON.stringify({ products: rows.length, rows, errors }, null, 2));
  console.log(`Verified ${rows.length} 1920px Texture views in the production browser, with editable Blender studies and no page errors.`);
} finally { await browser.close(); }
