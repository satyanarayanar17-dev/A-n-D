import { spawn } from 'node:child_process';
import { readFile, rename, stat, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import sharp from 'sharp';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const executable = process.env.BLENDER_BIN || (process.platform === 'win32' ? 'C:/Program Files/Blender Foundation/Blender 5.2/blender.exe' : 'blender');
const args = process.argv.slice(2);
await new Promise((resolve, reject) => {
  const child = spawn(executable, ['--background', '--factory-startup', '--python', 'tools/blender/render-texture-studies.py', '--', ...args], { cwd: root, stdio: 'inherit', windowsHide: true });
  child.once('error', reject);
  child.once('exit', code => code === 0 ? resolve() : reject(new Error(`Blender texture studies exited with ${code}`)));
});
const manifestPath = path.join(root, 'apps/storefront/public/media/wardrobe/manifest.json');
const manifest = JSON.parse(await readFile(manifestPath, 'utf8'));
const ids = args.includes('--ids') ? args.slice(args.indexOf('--ids') + 1) : Object.keys(manifest.products);
for (const id of ids) {
  const product = manifest.products[id];
  if (!product) throw new Error(`Unknown garment: ${id}`);
  const destination = path.join(root, `apps/storefront/public/media/wardrobe/${id}/detail.webp`);
  const temporary = destination.replace('.webp', '.pending.webp');
  await sharp(path.join(root, `assets/3d/texture-studies/${id}.png`)).webp({ quality: 92, alphaQuality: 100, effort: 4 }).toFile(temporary);
  await rename(temporary, destination);
  product.renderDimensions = { ...product.renderDimensions, detail: [1920, 1920] };
  product.detailSource = `assets/3d/texture-studies/${id}.blend`;
  product.renderBytes = { ...product.renderBytes, detail: (await stat(destination)).size };
}
await writeFile(manifestPath, JSON.stringify(manifest, null, 2));
console.log(`Delivered ${ids.length} editable Blender texture studies and 1920px web details.`);
