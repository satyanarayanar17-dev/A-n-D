import sharp from 'sharp';
import { readFile, mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const catalog = JSON.parse(await readFile(path.join(root, 'packages/catalog/catalog.json'), 'utf8'));
const target = path.join(root, 'assets/3d/textures');
await mkdir(target, { recursive: true });
const metadata = [];
for (const item of catalog) {
  const shape = JSON.parse(await readFile(path.join(root, `dist/assets/garment-shapes/${item.id}-front.json`), 'utf8'));
  for (const view of ['front', 'back']) {
    const source = path.join(root, 'dist', item[`${view}Cutout`]);
    const image = sharp(source);
    const info = await image.metadata();
    // Only transparent pixels are filled. Approved artwork pixels are not repainted.
    await image.flatten({ background: { r: shape.fabric[0], g: shape.fabric[1], b: shape.fabric[2] } })
      .png().toFile(path.join(target, `${item.id}-${view}.png`));
    metadata.push({ id: item.id, view, source: item[`${view}Cutout`], width: info.width, height: info.height, fabric: shape.fabric });
  }
}
await writeFile(path.join(target, 'sources.json'), JSON.stringify(metadata, null, 2));
console.log(`Prepared ${metadata.length} original-artwork textures without upscaling.`);
