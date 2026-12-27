/**
 * Takes the pictures the storefront shows in lists and where WebGL is not available.
 *
 *   npm run dev                                                in one terminal
 *   node tools/house/pictures.mjs garments [id …]              front, back, print and cloth of every garment
 *   node tools/house/pictures.mjs rooms [name …]               the still pictures behind the pages, wide and upright
 *
 *   node tools/house/pictures.mjs first [name …]               the first moment of every view, shown while the house is being opened
 *
 * Garments are photographed in the studio at /house-lab, rooms on the site itself with the page hidden.
 */
import { mkdir, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from '@playwright/test';

const base = process.env.STOREFRONT_URL ?? 'http://127.0.0.1:3000';
const media = join(dirname(fileURLToPath(import.meta.url)), '../../apps/storefront/public/media/house');
const [what = 'garments', ...only] = process.argv.slice(2);
const save = async (file, url) => { await mkdir(dirname(file), { recursive: true }); const data = Buffer.from(url.split(',')[1], 'base64'); await writeFile(file, data); console.log(file.slice(media.length + 1).replaceAll('\\', '/'), `${Math.round(data.length / 1024)} KB`); };

const browser = await chromium.launch({ ...(process.platform === 'win32' ? { channel: 'chrome' } : {}), args: ['--use-angle=default', '--enable-gpu', '--ignore-gpu-blocklist'] });
const page = await browser.newPage({ viewport: what === 'garments' ? { width: 1020, height: 1230 } : { width: 1920, height: 1080 } });
// The names after the fitting rooms are the corners of the hall that reading pages open onto (`readingView` in src/house/plan.ts).
const rooms = { hall: '/', angels: '/angels', demons: '/demons', 'angels-fitting': '/products/angels-dawn-bloom', 'demons-fitting': '/products/demons-bloom',
  story: '/our-story', system: '/the-system', lookbook: '/lookbook', after: '/after-hours', members: '/after-hours/join', help: '/help', bag: '/track', account: '/account', page: '/privacy' };
const alone = '.storefront-root, .house-wait, nextjs-portal { opacity: 0 !important } html { scrollbar-width: none }';
/** The alcove is photographed empty: the page puts the garment's own picture in it. */
const hideShirt = name => page.evaluate(side => { const shirt = window.house.get(side).fitting; if (shirt) shirt.root.visible = false; }, name.split('-')[0]);
const shoot = async () => page.evaluate(async source => { const image = new Image(); image.src = `data:image/png;base64,${source}`; await image.decode(); const canvas = document.createElement('canvas'); canvas.width = image.width; canvas.height = image.height; canvas.getContext('2d').drawImage(image, 0, 0); return canvas.toDataURL('image/webp', .82); }, (await page.screenshot({ type: 'png' })).toString('base64'));
try {
  if (what === 'garments') {
    const open = async id => { await page.goto(`${base}/house-lab?dpr=1&id=${id}`); await page.waitForFunction(() => document.title === 'lab ready', null, { timeout: 90_000 }); };
    let ids = only; if (!ids.length) { await open('angels-heaven'); ids = await page.evaluate(() => window.pieces); }
    for (const id of ids) { await open(id); for (const name of ['front', 'back', 'print', 'cloth']) await save(join(media, 'pieces', `${id}-${name}.webp`), await page.evaluate(shot => window.takePicture(shot), name)); }
  } else if (what === 'first') {
    const views = { ...rooms, rail: '/shop' };
    await page.addInitScript(() => { window.houseHeld = true; });
    for (const [name, path] of Object.entries(views)) {
      if (only.length && !only.includes(name)) continue;
      for (const [file, size] of [[name, { width: 2200, height: 1000 }], [`${name}-tall`, { width: 780, height: 1700 }]]) {
        await page.setViewportSize(size); await page.goto(base + path); await page.waitForFunction(() => document.documentElement.dataset.house === 'live', null, { timeout: 90_000 }); await page.addStyleTag({ content: alone });
        if (name.endsWith('fitting')) await hideShirt(name);
        await page.waitForTimeout(1200); await save(join(media, 'first', `${file}.webp`), await shoot());
      }
    }
  } else {
    for (const [name, path] of Object.entries(rooms)) {
      if (only.length && !only.includes(name)) continue;
      await page.setViewportSize({ width: 1920, height: 1080 }); await page.goto(base + path); await page.waitForFunction(() => document.documentElement.dataset.house === 'live', null, { timeout: 90_000 });
      await page.addStyleTag({ content: alone });
      await page.waitForTimeout(6000);
      if (name.endsWith('fitting')) await hideShirt(name);
      for (const [file, size] of [[name, { width: 1920, height: 1080 }], [`${name}-tall`, { width: 780, height: 1500 }]]) {
        await page.setViewportSize(size); await page.waitForTimeout(3000); await save(join(media, 'still', `${file}.webp`), await shoot());
      }
    }
  }
} finally { await browser.close(); }
