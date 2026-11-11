import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile, access } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import path from 'node:path';
import sharp from 'sharp';
import { root } from '../local-config.mjs';

const brand = path.join(root, 'apps/storefront/public/brand');
const masters = path.join(root, 'assets/brand/logo');
const ids = ['angel-wing', 'dagger', 'demon-wing'];

async function alphaBounds(file) {
  const { data, info } = await sharp(file).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  let minX = info.width, maxX = -1, minY = info.height, maxY = -1;
  for (let y = 0; y < info.height; y++) for (let x = 0; x < info.width; x++) {
    if (data[(y * info.width + x) * 4 + 3] > 128) { if (x < minX) minX = x; if (x > maxX) maxX = x; if (y < minY) minY = y; if (y > maxY) maxY = y; }
  }
  return { info, data, minX, maxX, minY, maxY };
}

test('brand manifest records the three pieces and a faithful trace', async () => {
  const manifest = JSON.parse(await readFile(path.join(brand, 'brand.json'), 'utf8'));
  assert.deepEqual(manifest.ids, ids);
  assert.match(manifest.viewBox, /^0 0 \d+(\.\d+)? \d+(\.\d+)?$/);
  for (const level of Object.values(manifest.iou)) for (const value of Object.values(level)) assert.ok(value >= 0.9, `trace IoU ${value}`);
  const source = await readFile(path.join(root, 'assets/brand/source/logo-board-2026-11-11.jpeg'));
  assert.equal(createHash('sha256').update(source).digest('hex'), manifest.sourceSha256, 'brand assets were generated from the stored source image');
});

test('the split mark has three id-addressed paths with no baked-in colour', async () => {
  const manifest = JSON.parse(await readFile(path.join(brand, 'brand.json'), 'utf8'));
  for (const file of ['mark-split.svg', 'mark-lite-split.svg']) {
    const svg = await readFile(path.join(brand, file), 'utf8');
    assert.ok(svg.includes(`viewBox="${manifest.viewBox}"`), `${file} viewBox`);
    const paths = [...svg.matchAll(/<path\b([^>]*)>/g)].map(match => match[1]);
    assert.equal(paths.length, 3, `${file} has three paths`);
    ids.forEach((id, index) => assert.ok(paths[index].includes(`id="${id}"`), `${file} path ${index} is ${id}`));
    for (const attributes of paths) {
      assert.ok(/ d="M[^"]{200,}"/.test(attributes), `${file} paths carry geometry`);
      assert.ok(!/\bfill=|\bclass=|\bstyle=/.test(attributes), `${file} paths must stay unstyled so CSS can tint them`);
    }
    assert.ok(/<svg[^>]*fill="currentColor"/.test(svg), `${file} defaults to currentColor`);
  }
  for (const file of ['mark.svg', 'mark-lite.svg']) {
    const svg = await readFile(path.join(brand, file), 'utf8');
    assert.equal((svg.match(/<path\b/g) ?? []).length, 1, `${file} is a single path`);
  }
});

test('cut-outs are transparent PNGs holding only the mark, in both versions', async () => {
  for (const name of ['logo-puff.png', 'logo-embroidery.png']) {
    const { info, data, minX, maxX, minY, maxY } = await alphaBounds(path.join(brand, name));
    assert.equal(info.channels, 4, `${name} has an alpha channel`);
    assert.ok(info.width >= 500 && info.width <= 700 && info.height >= 350 && info.height <= 500, `${name} size ${info.width}x${info.height}`);
    assert.equal(data[3], 0, `${name} top-left corner is transparent`);
    assert.equal(data[(info.width * info.height - 1) * 4 + 3], 0, `${name} bottom-right corner is transparent`);
    // The mark fills its crop (little padding) and is wider than tall.
    assert.ok(minX <= 12 && maxX >= info.width - 13 && minY <= 12 && maxY >= info.height - 13, `${name} is tightly cropped`);
    const aspect = (maxX - minX + 1) / (maxY - minY + 1);
    assert.ok(aspect > 1.25 && aspect < 1.55, `${name} aspect ${aspect.toFixed(2)}`);
    // The dagger runs down the middle: the centre column is solid at mid height.
    const cx = Math.round(info.width / 2), cy = Math.round(info.height * 0.6);
    assert.ok(data[(cy * info.width + cx) * 4 + 3] > 200, `${name} dagger is opaque at the centre`);
    // Wings are balanced: similar amounts of opaque pixels either side of the dagger.
    let left = 0, right = 0;
    for (let y = 0; y < info.height; y++) for (let x = 0; x < info.width; x++) {
      if (data[(y * info.width + x) * 4 + 3] > 128) { if (x < cx - 40) left++; else if (x > cx + 40) right++; }
    }
    assert.ok(Math.abs(left - right) / Math.max(left, right) < 0.45, `${name} wings are balanced (${left} vs ${right})`);
  }
});

test('layers, icons and the social image exist with the expected sizes', async () => {
  for (const version of ['puff', 'embroidery']) for (const id of ids) await access(path.join(masters, 'layers', `${version}-${id}.png`));
  const sizes = { 'icon-192.png': [192, 192], 'icon-512.png': [512, 512], 'og-image.png': [1200, 630] };
  for (const [file, [width, height]] of Object.entries(sizes)) {
    const meta = await sharp(path.join(brand, file)).metadata();
    assert.deepEqual([meta.width, meta.height], [width, height], file);
  }
  const apple = await sharp(path.join(root, 'apps/storefront/src/app/apple-icon.png')).metadata();
  assert.deepEqual([apple.width, apple.height], [180, 180]);
  const favicon = await readFile(path.join(root, 'apps/storefront/src/app/icon.svg'), 'utf8');
  assert.ok(favicon.startsWith('<svg') && favicon.includes('viewBox="0 0 512 512"'));
});
