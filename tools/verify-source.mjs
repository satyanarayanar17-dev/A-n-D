import { readFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const root = fileURLToPath(new URL('../', import.meta.url));
const manifest = JSON.parse(await readFile(path.join(root, 'SOURCE-MANIFEST.json'), 'utf8'));
const changed = [];
for (const [name, expected] of Object.entries(manifest.files)) {
  try {
    const hash = createHash('sha256').update(await readFile(path.join(root, name))).digest('hex');
    if (hash !== expected) changed.push(name);
  } catch { changed.push(name); }
}
if (changed.length) {
  console.error('Original source verification failed:', changed.join(', '));
  process.exitCode = 1;
} else {
  console.log(`Verified ${Object.keys(manifest.files).length} original source files. No changes.`);
}
