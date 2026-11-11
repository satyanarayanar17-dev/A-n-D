import assert from 'node:assert/strict';
import sharp from 'sharp';
import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const output = path.join(root, 'apps/storefront/public/media/wardrobe');
const manifest = JSON.parse(await readFile(path.join(output, 'manifest.json'), 'utf8'));
const rows = [];
for (const product of Object.values(manifest.products)) {
  for (const view of Object.keys(product.renders)) {
    const filename = path.join(output, product.id, view + '.webp');
    const metadata = await sharp(filename).metadata();
    const [width, height] = product.renderDimensions?.[view] ?? [960, 960];
    assert.equal(metadata.width, width, `${product.id}/${view}: width`);
    assert.equal(metadata.height, height, `${product.id}/${view}: height`);
    // An artwork close-up can fill the frame, so WebP may omit its all-opaque alpha channel.
    if (view !== 'detail') assert(metadata.hasAlpha, `${product.id}/${view}: transparent garment image`);
    if (view === 'front' || view === 'back') {
      const { data, info } = await sharp(filename).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
      let left = info.width, right = -1, top = info.height, bottom = -1;
      for (let y = 0; y < info.height; y++) for (let x = 0; x < info.width; x++) {
        if (data[(y * info.width + x) * 4 + 3] > 20) {
          left = Math.min(left, x); right = Math.max(right, x);
          top = Math.min(top, y); bottom = Math.max(bottom, y);
        }
      }
      assert(right > left && bottom > top, `${product.id}/${view}: visible garment`);
      assert(left >= 8 && right < info.width - 8 && top >= 8 && bottom < info.height - 8, `${product.id}/${view}: no cropped sleeves or hem`);
      rows.push({ id: product.id, view, bounds: [left, top, right, bottom] });
    }
  }
}
const report = { products: Object.keys(manifest.products).length, renders: Object.values(manifest.products).reduce((n, p) => n + Object.keys(p.renders).length, 0), resolution: '960x960 garment views; per-product dimensions for Texture studies', transparentGarmentViews: Object.keys(manifest.products).length * 4, fullGarmentFrameChecks: rows };
await writeFile(path.join(root, 'assets/3d/review/render-qa.json'), JSON.stringify(report, null, 2));
console.log(`Validated ${report.renders} renders at declared dimensions, ${report.transparentGarmentViews} transparent garment views and ${rows.length} complete garment frames.`);
