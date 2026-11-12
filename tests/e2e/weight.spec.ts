import { expect, test, type Page, type Request } from '@playwright/test';

/**
 * Page weight. Only the two worlds (/angels, /demons) and the product page are allowed to run WebGL.
 * Everything else must stay light: no <canvas>, no .glb/.gltf model request and no JavaScript chunk that carries
 * the three.js renderer. The check fetches every script the page loaded and searches its body for the renderer,
 * so it also catches a bundler moving three.js into a shared chunk.
 *
 * It also pins the opening to its promise: no <img> and no web fonts beyond the declared families.
 */

/** Pages that must never load WebGL. */
const LIGHT_PAGES = ['/', '/shop', '/drops', '/lookbook', '/our-story', '/the-system', '/help/faqs'];

/** The only font families the site declares. Adding a family is a deliberate design decision: update this list with it. */
const DECLARED_FAMILIES = ['Cormorant', 'DM'];
/** A budget for the whole font payload on the opening: a handful of woff2 files, not a font library. */
const MAX_FONT_FILES = 6;

const bodyHasRenderer = new Map<string, boolean>();

async function loadAndScroll(page: Page, path: string) {
  const requests: Request[] = [];
  page.on('request', request => requests.push(request));
  const response = await page.goto(path, { waitUntil: 'load' });
  expect(response?.status(), `${path} status`).toBe(200);
  // Scrolling triggers anything that is loaded lazily when it comes into view.
  await page.evaluate(async () => {
    const step = Math.max(300, window.innerHeight);
    for (let y = 0; y < document.documentElement.scrollHeight; y += step) { window.scrollTo(0, y); await new Promise(resolve => setTimeout(resolve, 80)); }
    window.scrollTo(0, 0);
  });
  await page.waitForTimeout(1_200);
  return requests;
}

async function scriptsWithRenderer(page: Page, requests: Request[]): Promise<string[]> {
  const scripts = [...new Set(requests.filter(request => request.resourceType() === 'script' || /\.m?js(\?|$)/.test(new URL(request.url()).pathname + new URL(request.url()).search)).map(request => request.url()))]
    .filter(url => url.startsWith('http://127.0.0.1:3000/'));
  const offenders: string[] = [];
  for (const url of scripts) {
    if (!bodyHasRenderer.has(url)) {
      const response = await page.request.get(url);
      bodyHasRenderer.set(url, response.ok() && (await response.text()).includes('WebGLRenderer'));
    }
    if (bodyHasRenderer.get(url)) offenders.push(url.replace('http://127.0.0.1:3000', ''));
  }
  expect(scripts.length, 'the page loaded scripts (so the search below is not vacuous)').toBeGreaterThan(0);
  return offenders;
}

for (const path of LIGHT_PAGES) {
  test(`${path} loads no canvas, no .glb model and no WebGL renderer code`, async ({ page }) => {
    test.setTimeout(120_000);
    const requests = await loadAndScroll(page, path);
    await expect(page.locator('canvas'), `${path} has no <canvas>`).toHaveCount(0);
    const models = requests.map(request => request.url()).filter(url => /\.(glb|gltf)(\?|$)/i.test(url) || /\/models?\//i.test(new URL(url).pathname));
    expect(models, `${path} requests no 3D models`).toEqual([]);
    expect(await scriptsWithRenderer(page, requests), `${path}: JavaScript chunks that contain the WebGL renderer`).toEqual([]);
  });
}

test.describe('where WebGL is allowed', () => {
  // A positive control: the detector above must be able to see the renderer where it legitimately loads.
  test('/angels loads the renderer chunk (the detector is not vacuous) and /demons does too', async ({ page }) => {
    test.setTimeout(150_000);
    for (const path of ['/angels', '/demons']) {
      const requests = await loadAndScroll(page, path);
      expect((await scriptsWithRenderer(page, requests)).length, `${path} loads a chunk with the WebGL renderer`).toBeGreaterThan(0);
    }
  });
});

test.describe('the opening is light: no images and no web fonts beyond the declared families', () => {
  test('/ requests no image, no model, and only the declared same-origin font files', async ({ page }) => {
    const requests: Request[] = [];
    page.on('request', request => requests.push(request));
    await page.goto('/', { waitUntil: 'load' });
    await page.evaluate(() => document.fonts.ready);
    await page.waitForTimeout(600);

    await expect(page.locator('img'), 'no <img> element on the opening').toHaveCount(0);
    expect(await page.evaluate(() => document.images.length)).toBe(0);
    // The header's tiny UI icons are CSS-masked SVG files under /media/icons/; they are chrome, not content. Nothing else may load as an image.
    const images = requests.filter(request => request.resourceType() === 'image').map(request => new URL(request.url()).pathname);
    expect(images.filter(path => !/^\/media\/icons\/[a-z0-9-]+\.svg$/.test(path)), 'no photograph, poster or other image on the opening (only the SVG icons of the header)').toEqual([]);
    expect(images.length, 'the opening loads only a few small UI icons').toBeLessThanOrEqual(8);

    const fonts = requests.filter(request => request.resourceType() === 'font').map(request => request.url());
    for (const url of fonts) expect(new URL(url).origin, `font ${url} is served by this site, not a font CDN`).toBe('http://127.0.0.1:3000');
    expect(fonts.length, 'the opening loads at most a handful of font files').toBeLessThanOrEqual(MAX_FONT_FILES);

    const declared = await page.evaluate(() => {
      const families = new Set<string>();
      for (const sheet of Array.from(document.styleSheets)) {
        let rules: CSSRuleList;
        try { rules = sheet.cssRules; } catch { continue; }
        for (const rule of Array.from(rules)) if (rule instanceof CSSFontFaceRule) families.add(rule.style.getPropertyValue('font-family').replace(/["']/g, '').trim());
      }
      return [...families];
    });
    const loaded = await page.evaluate(() => Array.from(document.fonts).filter(face => face.status === 'loaded').map(face => face.family.replace(/["']/g, '')));
    // The Next dev server's own tool button ships two faces (__nextjs-Geist*); they do not exist in a production build.
    const own = (family: string) => !family.startsWith('__nextjs-') && !DECLARED_FAMILIES.includes(family);
    expect(declared.filter(own), 'no @font-face for a family outside the declared set').toEqual([]);
    expect([...new Set(loaded)].filter(own), 'no loaded font outside the declared set').toEqual([]);
    expect(loaded.filter(family => DECLARED_FAMILIES.includes(family)).length, 'the opening actually uses its display and text faces').toBeGreaterThan(0);
  });
});
