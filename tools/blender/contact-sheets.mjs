import sharp from 'sharp';
import { readFile, mkdir } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const output = path.join(root, 'apps/storefront/public/media/wardrobe');
const review = path.join(root, 'assets/3d/review');
await mkdir(review, { recursive: true });
const manifest = JSON.parse(await readFile(path.join(output, 'manifest.json'), 'utf8'));
const views = ['front', 'back', 'side', 'three-quarter', 'detail'];
const requestedRealm = process.argv.includes('--realm') ? process.argv[process.argv.indexOf('--realm') + 1] : null;
for (const realm of requestedRealm ? [requestedRealm] : ['angels', 'demons']) {
  const products = Object.values(manifest.products).filter(p => p.realm === realm);
  const layers = [];
  for (const [row, product] of products.entries()) {
    for (const [column, view] of views.entries()) {
      const thumbnail = await sharp(path.join(output, product.id, view + '.webp')).resize(200, 250, { fit: 'contain', background: '#e9e1d3' }).flatten({ background: '#e9e1d3' }).png().toBuffer();
      layers.push({ input: thumbnail, left: column * 200, top: row * 280 + 30 });
    }
    const safeTitle = product.title.replaceAll('&', '&amp;').replaceAll('<', '&lt;');
    layers.push({ input: Buffer.from(`<svg width="1000" height="30"><rect width="1000" height="30" fill="#302b23"/><text x="12" y="21" font-size="14" font-family="sans-serif" fill="#f3eee4">${safeTitle} · ${product.triangles.toLocaleString()} triangles · front / back / side / three-quarter / artwork</text></svg>`), left: 0, top: row * 280 });
  }
  await sharp({ create: { width: 1000, height: products.length * 280, channels: 3, background: '#e9e1d3' } }).composite(layers).jpeg({ quality: 92 }).toFile(path.join(review, realm + '-all-angles.jpg'));
}
console.log(`Saved ${requestedRealm ?? 'both realm'} contact sheets in assets/3d/review.`);
