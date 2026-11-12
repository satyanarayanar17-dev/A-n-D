import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, readdir, rm } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import sharp from 'sharp';
import { CROPS, DIPTYCH, build } from '../lookbook/make-standins.mjs';
import { root } from '../local-config.mjs';

const committed = path.join(root, 'apps/storefront/public/media/lookbook/standin');
// Read files into memory first: on Windows a path handed to sharp can stay locked after the call.
const metadata = async file => sharp(await readFile(file)).metadata();
const ratioOf = name => (name.endsWith('4x5') ? 4 / 5 : name.endsWith('1x1') ? 1 : 3 / 2);

test('the crop table stays inside the 1536x1024 source and keeps each ratio', () => {
  assert.equal(new Set(CROPS.map(item => item.name)).size, CROPS.length, 'unique names');
  for (const item of CROPS) {
    const [left, top, width, height] = item.rect;
    assert.ok(left >= 0 && top >= 0 && left + width <= 1536 && top + height <= 1024, `${item.name} is inside the frame`);
    assert.ok(Math.abs(width / height - ratioOf(item.name)) < 0.004, `${item.name} source crop is ${item.name.slice(-3)}`);
    assert.ok(Math.abs(item.out[0] / item.out[1] - ratioOf(item.name)) < 0.004, `${item.name} output is ${item.name.slice(-3)}`);
  }
  for (const side of ['angels', 'demons']) {
    for (const kind of ['frame-3x2', 'pair-4x5', 'left-4x5', 'right-4x5', 'print-1x1']) assert.ok(CROPS.some(item => item.name === `${side}-${kind}`), `${side}-${kind}`);
  }
  assert.equal(DIPTYCH.name, 'both-diptych-3x2');
  assert.deepEqual(DIPTYCH.panels.map(panel => panel.side), ['angels', 'demons']);
});

test('the committed stand-ins exist at the sizes the script produces, as WebP', async () => {
  const expected = new Map([...CROPS.map(item => [`${item.name}.webp`, item.out]), [`${DIPTYCH.name}.webp`, [DIPTYCH.panelSize[0] * 2 + 4, DIPTYCH.panelSize[1]]]]);
  assert.deepEqual((await readdir(committed)).sort(), [...expected.keys()].sort());
  for (const [file, [width, height]] of expected) {
    const meta = await metadata(path.join(committed, file));
    assert.equal(meta.format, 'webp', file);
    assert.deepEqual([meta.width, meta.height], [width, height], file);
  }
});

test('the script rebuilds every stand-in from the committed WebP concept images when the local archive is absent', async () => {
  const out = await mkdtemp(path.join(tmpdir(), 'ad-standins-'));
  try {
    const written = await build({ eed: path.join(out, 'no-archive'), out });
    assert.equal(written.length, CROPS.length + 1);
    const committedFiles = await readdir(committed);
    for (const file of written) {
      const name = path.basename(file);
      assert.ok(committedFiles.includes(name), `${name} is one of the committed files`);
      const [a, b] = await Promise.all([metadata(file), metadata(path.join(committed, name))]);
      assert.deepEqual([a.width, a.height], [b.width, b.height], name);
    }
  } finally {
    await rm(out, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
  }
  assert.ok(existsSync(path.join(root, 'apps/storefront/public/media/campaign/angels.webp')), 'the committed fallback source exists');
});
