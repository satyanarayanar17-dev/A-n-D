// Builds the temporary Lookbook stand-in images from the two concept photographs.
//
//   npm run assets:lookbook
//   node tools/lookbook/make-standins.mjs [--eed <dir>] [--out <dir>] [--list]
//
// Sources (first one found wins, per side):
//   eed/campaign/angels.png, eed/campaign/demons.png          (local-only archive, git-ignored)
//   apps/storefront/public/media/campaign/angels.webp, demons.webp   (committed, 1536x1024)
// Output: committed WebP files in apps/storefront/public/media/lookbook/standin/
//
// For every side: a 3:2 full frame, a 4:5 crop of the pair, a 4:5 crop of each model (left and
// right person) and a 1:1 crop of the chest print. Plus one Angels | Demons diptych (3:2).
//
// These images are TEMPORARY. The models are concept images, not photographs of real people, and
// the T-shirts carry the existing printed slogans. They are only ever shown with a "Temporary
// image" tag. Real photography replaces them by editing content/lookbook.json (see
// docs/revamp/lookbook-standins.md); nothing here needs to change for that.
import { existsSync } from 'node:fs';
import { mkdir, stat } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';

const root = fileURLToPath(new URL('../../', import.meta.url));
const SOURCE_WIDTH = 1536;
const SOURCE_HEIGHT = 1024;
const SEAM = 4; // diptych gutter in pixels
const SEAM_COLOUR = '#0c0a0a'; // the neutral core background

/**
 * Crop rectangles in source pixels (chosen by eye on the 1536x1024 frames). `out` is the final
 * size: crops are resampled to one consistent set of sizes so layouts and file names never depend
 * on how tightly a model was cropped.
 */
export const CROPS = [
  // ---- Angels: two models in the washed navy T-shirt with the cream cloud print ----------------
  { name: 'angels-frame-3x2', side: 'angels', rect: [0, 0, 1536, 1024], out: [1536, 1024] },
  { name: 'angels-pair-4x5', side: 'angels', rect: [570, 0, 816, 1020], out: [800, 1000] },
  { name: 'angels-left-4x5', side: 'angels', rect: [505, 10, 560, 700], out: [800, 1000] },
  { name: 'angels-right-4x5', side: 'angels', rect: [1016, 50, 520, 650], out: [800, 1000] },
  { name: 'angels-print-1x1', side: 'angels', rect: [650, 318, 430, 430], out: [800, 800] },
  // ---- Demons: two models in the washed black T-shirt with the red heart print -----------------
  { name: 'demons-frame-3x2', side: 'demons', rect: [0, 0, 1536, 1024], out: [1536, 1024] },
  { name: 'demons-pair-4x5', side: 'demons', rect: [600, 0, 816, 1020], out: [800, 1000] },
  { name: 'demons-left-4x5', side: 'demons', rect: [520, 30, 560, 700], out: [800, 1000] },
  { name: 'demons-right-4x5', side: 'demons', rect: [1040, 40, 496, 620], out: [800, 1000] },
  { name: 'demons-print-1x1', side: 'demons', rect: [700, 330, 380, 380], out: [800, 800] },
];

/** The diptych: an Angels panel and a Demons panel, each cropped to about 3:4 and set side by side. */
export const DIPTYCH = {
  name: 'both-diptych-3x2',
  panels: [
    { side: 'angels', rect: [590, 0, 766, 1024] },
    { side: 'demons', rect: [610, 0, 766, 1024] },
  ],
  panelSize: [748, 1000],
};

const WEBP = { quality: 82, effort: 5 };

function parseArguments(argv) {
  const options = { eed: path.join(root, 'eed/campaign'), out: path.join(root, 'apps/storefront/public/media/lookbook/standin'), list: false };
  for (let index = 0; index < argv.length; index++) {
    const flag = argv[index];
    if (flag === '--list') options.list = true;
    else if (flag === '--eed' || flag === '--out') {
      const value = argv[++index];
      if (!value) throw new Error(`${flag} needs a directory`);
      options[flag.slice(2)] = path.resolve(value);
    } else throw new Error(`Unknown option ${flag}. Use --eed <dir>, --out <dir> or --list.`);
  }
  return options;
}

/** The first source file that exists for a side, preferring the lossless local archive. */
export function sourceFor(side, eedDirectory) {
  const candidates = [
    path.join(eedDirectory, `${side}.png`),
    path.join(root, `apps/storefront/public/media/campaign/${side}.webp`),
  ];
  const found = candidates.find(candidate => existsSync(candidate));
  if (!found) throw new Error(`No source image for ${side}. Looked for:\n- ${candidates.join('\n- ')}`);
  return found;
}

function checkRect(name, [left, top, width, height]) {
  if (left < 0 || top < 0 || left + width > SOURCE_WIDTH || top + height > SOURCE_HEIGHT) {
    throw new Error(`${name}: crop ${left},${top} ${width}x${height} leaves the ${SOURCE_WIDTH}x${SOURCE_HEIGHT} source frame`);
  }
}

function checkRatio(name, [width, height], expected) {
  if (Math.abs(width / height - expected) > 0.004) throw new Error(`${name}: ${width}x${height} is not ${expected.toFixed(3)}:1`);
}

const ratioOfName = name => (name.endsWith('4x5') ? 4 / 5 : name.endsWith('1x1') ? 1 : 3 / 2);

async function crop(sourcePath, rect, out) {
  const [left, top, width, height] = rect;
  const upscaled = out[0] > width;
  let image = sharp(sourcePath).extract({ left, top, width, height }).resize(out[0], out[1], { kernel: 'lanczos3', fit: 'fill' });
  // A gentle sharpen after enlarging restores edge definition without adding detail the source never had.
  if (upscaled) image = image.sharpen({ sigma: 0.7, m1: 0.5, m2: 0.7 });
  return image.toBuffer();
}

export async function build({ eed, out, list = false }) {
  for (const item of CROPS) {
    checkRect(item.name, item.rect);
    checkRatio(item.name, item.rect.slice(2), ratioOfName(item.name));
    checkRatio(`${item.name} (output)`, item.out, ratioOfName(item.name));
  }
  DIPTYCH.panels.forEach((panel, index) => { checkRect(`${DIPTYCH.name} panel ${index + 1}`, panel.rect); checkRatio(`${DIPTYCH.name} panel ${index + 1}`, panel.rect.slice(2), DIPTYCH.panelSize[0] / DIPTYCH.panelSize[1]); });
  if (list) {
    for (const item of CROPS) console.log(`${item.name}.webp  ${item.out.join('x')}  from ${item.side} [${item.rect.join(', ')}]`);
    console.log(`${DIPTYCH.name}.webp  ${DIPTYCH.panelSize[0] * 2 + SEAM}x${DIPTYCH.panelSize[1]}  from angels + demons`);
    return [];
  }

  const sources = { angels: sourceFor('angels', eed), demons: sourceFor('demons', eed) };
  for (const [side, file] of Object.entries(sources)) {
    const { width, height } = await sharp(file).metadata();
    if (width !== SOURCE_WIDTH || height !== SOURCE_HEIGHT) throw new Error(`${file} is ${width}x${height}; the crop table expects ${SOURCE_WIDTH}x${SOURCE_HEIGHT}`);
    console.log(`${side}: ${path.relative(root, file)}`);
  }
  await mkdir(out, { recursive: true });

  const written = [];
  for (const item of CROPS) {
    const target = path.join(out, `${item.name}.webp`);
    await sharp(await crop(sources[item.side], item.rect, item.out)).webp(WEBP).toFile(target);
    written.push(target);
  }

  const [panelWidth, panelHeight] = DIPTYCH.panelSize;
  const panels = await Promise.all(DIPTYCH.panels.map(panel => crop(sources[panel.side], panel.rect, DIPTYCH.panelSize)));
  const diptychTarget = path.join(out, `${DIPTYCH.name}.webp`);
  await sharp({ create: { width: panelWidth * 2 + SEAM, height: panelHeight, channels: 3, background: SEAM_COLOUR } })
    .composite([{ input: panels[0], left: 0, top: 0 }, { input: panels[1], left: panelWidth + SEAM, top: 0 }])
    .webp(WEBP).toFile(diptychTarget);
  written.push(diptychTarget);

  let total = 0;
  for (const file of written) {
    const { size } = await stat(file);
    const { width, height } = await sharp(file).metadata();
    total += size;
    console.log(`  ${path.relative(root, file)}  ${width}x${height}  ${(size / 1024).toFixed(0)} KB`);
  }
  console.log(`Wrote ${written.length} stand-in images (${(total / 1024).toFixed(0)} KB). Temporary concept images: shown with a "Temporary image" tag until real photography replaces them.`);
  return written;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    await build(parseArguments(process.argv.slice(2)));
  } catch (error) {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
  }
}
