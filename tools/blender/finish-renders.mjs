import sharp from 'sharp';
import { readFile, readdir, stat, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const output = path.join(root, 'apps/storefront/public/media/wardrobe');
const manifest = JSON.parse(await readFile(path.join(output, 'manifest.json'), 'utf8'));
const imageOnly = process.argv.includes('--images-only');
const idsIndex = process.argv.indexOf('--ids');
const ids = idsIndex >= 0 ? process.argv.slice(idsIndex + 1).filter(value => !value.startsWith('--')) : null;
for (const product of Object.values(manifest.products)) {
  if (ids && !ids.includes(product.id)) continue;
  const folder = path.join(output, product.id);
  for (const name of await readdir(folder)) {
    if (!name.endsWith('.png')) continue;
    const source = path.join(folder, name);
    const destination = path.join(folder, name.replace('.png', '.webp'));
    const originalStat = await stat(source);
    const webStat = await stat(destination).catch(() => null);
    if (!webStat || webStat.mtimeMs < originalStat.mtimeMs) {
      await sharp(source).webp({ quality: 92, alphaQuality: 100, effort: 4 }).toFile(destination);
    }
  }
  product.renderBytes = Object.fromEntries(await Promise.all(Object.keys(product.renders).map(async view => [view, (await stat(path.join(folder, view + '.webp'))).size])));
}
if (!imageOnly) await writeFile(path.join(output, 'manifest.json'), JSON.stringify(manifest, null, 2));
console.log(`Encoded and checked renders for ${ids?.length ?? Object.keys(manifest.products).length} garments.`);
