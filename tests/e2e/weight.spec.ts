import { expect, test, type Page, type Request } from '@playwright/test';

/**
 * Page weight. The 3D house is an enhancement: a browser that cannot show it (these tests run without WebGL) must not
 * pay for it. No model, no light map and no JavaScript chunk with the three.js renderer may be requested, on any page.
 * The check fetches every script the page loaded and searches its body for the renderer, so it also catches a bundler
 * moving three.js into a shared chunk. `house.live.spec.ts` checks the opposite: with WebGL the renderer does load.
 *
 * It also pins the opening to its promise: no web fonts beyond the declared families.
 */

const PAGES = ['/', '/angels', '/demons', '/products/angels-heaven', '/shop', '/drops', '/lookbook', '/our-story', '/the-system', '/help/faqs'];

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

for (const path of PAGES) {
  test(`${path} without WebGL shows pictures and downloads no model and no renderer`, async ({ page }) => {
    test.setTimeout(120_000);
    const requests = await loadAndScroll(page, path);
    await expect(page.locator('html')).toHaveAttribute('data-house', 'still');
    await expect(page.locator('canvas.house-canvas')).toBeHidden();
    const heavy = requests.map(request => new URL(request.url()).pathname).filter(name => /\.(glb|gltf|bin)$/i.test(name) || /\/media\/house\/(hall|angels|demons|emblem|garment|textures)\//.test(name));
    expect(heavy, `${path} requests no models, light maps or cloth`).toEqual([]);
    expect(await scriptsWithRenderer(page, requests), `${path}: JavaScript chunks that contain the WebGL renderer`).toEqual([]);
  });
}

test.describe('the opening is light: no web fonts beyond the declared families', () => {
  test('/ requests only pictures of the house and the declared same-origin font files', async ({ page }) => {
    const requests: Request[] = [];
    page.on('request', request => requests.push(request));
    await page.goto('/', { waitUntil: 'load' });
    await page.evaluate(() => document.fonts.ready);
    await page.waitForTimeout(600);

    // Pictures: the room behind the page, the garments on the rail (loaded as they come near) and the header's small SVG icons.
    const images = requests.filter(request => request.resourceType() === 'image').map(request => new URL(request.url()).pathname);
    expect(images.filter(path => !/^\/media\/(icons\/[a-z0-9-]+\.svg|house\/(first|still|pieces)\/[a-z-]+\.webp)$/.test(path)), 'nothing but the house and its garments').toEqual([]);

    const fonts = requests.filter(request => request.resourceType() === 'font').map(request => request.url());
    for (const url of fonts) expect(new URL(url).origin, `font ${url} is served by this site, not a font CDN`).toBe('http://127.0.0.1:3000');
    // Counted by address: the development server sends fonts without caching, so a preloaded one is asked for twice there.
    expect(new Set(fonts).size, 'the opening loads at most a handful of font files').toBeLessThanOrEqual(MAX_FONT_FILES);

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
