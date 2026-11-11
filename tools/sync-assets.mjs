import { cp, mkdir } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const root = fileURLToPath(new URL('../', import.meta.url));
const destination = path.join(root, 'apps/storefront/public/legacy');
await mkdir(destination, { recursive: true });
// Only approved media and license notices; do not publish the old runtime or config.
for (const part of ['assets', 'preview/fonts', 'preview/brand', 'preview/icons']) {
  await cp(path.join(root, 'dist', part), path.join(destination, part), { recursive: true });
}
console.log('Copied approved media and license notices into the generated storefront public directory.');
