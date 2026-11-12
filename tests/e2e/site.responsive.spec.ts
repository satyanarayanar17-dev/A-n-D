import { expect, test, type ConsoleMessage, type Page } from '@playwright/test';

/**
 * The responsive matrix. Playwright runs this file once per responsive project (390, 768 and 1440 px
 * wide) and nothing here depends on the width: every public route must answer with the expected status,
 * carry one h1 and the header / main / footer landmarks, never scroll sideways, show no broken image
 * (after the page has been scrolled so lazy images load), log no console or page error and offer a skip
 * link that really moves the keyboard into the content.
 *
 * Routes are grouped so each test reuses one page; a failing route is named in the assertion message.
 */
interface RouteCase { path: string; status: number; note?: string }

const GROUPS: Record<string, RouteCase[]> = {
  'opening and the two worlds': [
    { path: '/', status: 200 },
    { path: '/angels', status: 200 },
    { path: '/demons', status: 200 },
  ],
  'shop and drops': [
    { path: '/shop', status: 200 },
    { path: '/shop?side=angels', status: 200 },
    { path: '/drops', status: 200 },
    { path: '/drops/freedom', status: 200 },
  ],
  'product pages': [
    { path: '/products/angels-heaven', status: 200 },
    { path: '/products/demons-sin', status: 200 },
  ],
  'bag, checkout and order lookup': [
    { path: '/cart', status: 200 },
    { path: '/checkout', status: 200 },
    { path: '/track', status: 200 },
    { path: '/order/UNKNOWNCODE1', status: 200, note: 'an unknown code shows the generic lookup, never a 404 that confirms existence' },
  ],
  'account': [
    { path: '/account', status: 200 },
    { path: '/account/forgot', status: 200 },
  ],
  'help': [
    { path: '/help', status: 200 },
    { path: '/help/faqs', status: 200 },
    { path: '/help/size-guide', status: 200 },
    { path: '/help/shipping', status: 200 },
    { path: '/help/returns', status: 200 },
  ],
  'story and legal': [
    { path: '/privacy', status: 200 },
    { path: '/terms', status: 200 },
    { path: '/credits', status: 200 },
    { path: '/lookbook', status: 200 },
    { path: '/our-story', status: 200 },
    { path: '/the-system', status: 200 },
  ],
  'after hours (the public landing; member pages need an account)': [
    { path: '/after-hours', status: 200 },
  ],
  'not found': [
    { path: '/this-page-does-not-exist', status: 404 },
    { path: '/products/not-a-real-piece', status: 404 },
  ],
};

/**
 * Console noise that is not a defect of the site. Every entry says why it is safe to ignore; keep the list short.
 * - The browser reports the 404 status of a navigation to a route that is meant to be missing as a failed resource.
 * - Next's dev server warns when its own HMR socket is reconnecting (another agent restarting the dev server).
 */
const ALLOWED_CONSOLE: { pattern: RegExp; reason: string }[] = [
  { pattern: /\[HMR\]|Fast Refresh|webpack-hmr|_next\/webpack-hmr/i, reason: 'dev-server hot reload socket' },
  { pattern: /Download the React DevTools/i, reason: 'React dev hint (logged at info level on some builds)' },
];

function isAllowed(text: string, expectedStatus: number): boolean {
  if (expectedStatus === 404 && /Failed to load resource: the server responded with a status of 404/.test(text)) return true;
  return ALLOWED_CONSOLE.some(entry => entry.pattern.test(text));
}

/**
 * Wait until React has attached to the header's bag button. Pressing a hash link (the skip link) before the App Router
 * has initialised makes Next's dev build throw "Router action dispatched before initialization", which is a test race,
 * not something a visitor can reach in the first milliseconds of a page.
 */
async function hydrated(page: Page) {
  await page.waitForFunction(() => {
    const bag = document.querySelector('.ad-bag-link');
    return Boolean(bag) && Object.keys(bag as object).some(key => key.startsWith('__reactProps'));
  }, undefined, { timeout: 20_000 });
}

/**
 * Tab until the skip link has focus. The Next dev server injects its own tool button (<nextjs-portal>) into
 * the page; it never exists in a production build, so it is stepped over. Any real page element that takes
 * focus before the skip link is a defect.
 */
async function tabToSkipLink(page: Page): Promise<{ href: string; order: string[] }> {
  const order: string[] = [];
  for (let attempt = 0; attempt < 3; attempt += 1) {
    await page.keyboard.press('Tab');
    const active = await page.evaluate(() => ({ tag: document.activeElement?.tagName ?? '', cls: String(document.activeElement?.className ?? ''), href: (document.activeElement as HTMLAnchorElement | null)?.getAttribute?.('href') ?? '' }));
    order.push(`${active.tag.toLowerCase()}.${active.cls}`);
    // The skip link is identified by what it does (a link to #main-content), not by a CSS class that styling may rename.
    if (active.tag === 'A' && active.href === '#main-content') return { href: active.href, order };
    if (!['NEXTJS-PORTAL', 'BODY', 'HTML'].includes(active.tag)) break;
  }
  return { href: '', order };
}

/** Scroll in viewport-sized steps so lazily loaded images start, then wait for them to settle. */
async function scrollThrough(page: Page) {
  await page.evaluate(async () => {
    const step = Math.max(200, Math.floor(window.innerHeight * 0.8));
    const total = () => Math.max(document.documentElement.scrollHeight, document.body.scrollHeight);
    for (let y = 0; y < total(); y += step) {
      window.scrollTo(0, y);
      await new Promise(resolve => setTimeout(resolve, 60));
    }
    window.scrollTo(0, total());
    await new Promise(resolve => setTimeout(resolve, 120));
    window.scrollTo(0, 0);
  });
  // Images that have a box in the page must finish loading (or fail) within a few seconds.
  await page.waitForFunction(
    () => Array.from(document.images).every(image => image.complete || !image.currentSrc || image.getClientRects().length === 0),
    undefined,
    { timeout: 12_000 },
  ).catch(() => { /* reported below with names */ });
}

async function brokenImages(page: Page): Promise<string[]> {
  return page.evaluate(() => Array.from(document.images)
    .filter(image => image.currentSrc && image.complete && image.naturalWidth === 0)
    .map(image => image.currentSrc.replace(location.origin, '')));
}

async function unfinishedImages(page: Page): Promise<string[]> {
  return page.evaluate(() => Array.from(document.images)
    .filter(image => image.currentSrc && !image.complete && image.getClientRects().length > 0)
    .map(image => image.currentSrc.replace(location.origin, '')));
}

for (const [group, routes] of Object.entries(GROUPS)) {
  test(`${group}: status, landmarks, no overflow, no broken images, no console errors, skip link`, async ({ page }) => {
    test.setTimeout(60_000 + routes.length * 25_000);
    let current: RouteCase = routes[0];
    const problems: string[] = [];
    const onConsole = (message: ConsoleMessage) => {
      if (message.type() !== 'error') return;
      const text = message.text();
      if (!isAllowed(text, current.status)) problems.push(`${current.path}: console error: ${text.slice(0, 300)}`);
    };
    page.on('console', onConsole);
    page.on('pageerror', error => problems.push(`${current.path}: uncaught page error: ${error.message.slice(0, 300)}`));

    for (const route of routes) {
      current = route;
      await test.step(route.path, async () => {
        const response = await page.goto(route.path, { waitUntil: 'load' });
        expect(response?.status(), `${route.path} status`).toBe(route.status);

        // Landmarks and the single h1.
        await expect(page.getByRole('banner').first(), `${route.path} has a header landmark`).toBeVisible();
        await expect(page.getByRole('main'), `${route.path} has exactly one main landmark`).toHaveCount(1);
        await expect(page.getByRole('contentinfo').first(), `${route.path} has a footer landmark`).toBeAttached();
        // Tabbed panels may keep a second h1 in a hidden panel; what a visitor (and a screen reader) meets is exactly one.
        const heading = page.locator('h1:visible');
        await expect(heading, `${route.path} has exactly one visible h1`).toHaveCount(1);
        expect(((await heading.innerText()) || '').trim().length, `${route.path} h1 text`).toBeGreaterThan(2);
        await hydrated(page);

        // The skip link is the first stop and lands the keyboard inside main.
        await page.evaluate(() => { (document.activeElement as HTMLElement | null)?.blur?.(); window.scrollTo(0, 0); });
        const skip = await tabToSkipLink(page);
        expect(skip.href, `${route.path}: a link to #main-content is the first real Tab stop (saw ${skip.order.join(' > ')})`).toBe('#main-content');
        await page.keyboard.press('Enter');
        await expect.poll(() => page.evaluate(() => location.hash), { message: `${route.path}: the skip link moves to #main-content` }).toBe('#main-content');
        expect(await page.locator('#main-content').count(), `${route.path} has a #main-content target`).toBe(1);
        await page.keyboard.press('Tab');
        const insideMain = await page.evaluate(() => Boolean(document.activeElement?.closest('main')) || document.activeElement === document.querySelector('#main-content'));
        expect(insideMain, `${route.path}: after the skip link the next Tab stop is inside main`).toBe(true);

        // Images: scroll the whole page, then none may be broken.
        await scrollThrough(page);
        expect(await brokenImages(page), `${route.path} broken images`).toEqual([]);
        expect(await unfinishedImages(page), `${route.path} images still loading after scrolling`).toEqual([]);

        // No sideways scroll at this width.
        const overflow = await page.evaluate(() => ({ doc: document.documentElement.scrollWidth, body: document.body.scrollWidth, inner: window.innerWidth }));
        expect(overflow.doc, `${route.path} documentElement.scrollWidth vs innerWidth ${overflow.inner}`).toBeLessThanOrEqual(overflow.inner + 1);
        expect(overflow.body, `${route.path} body.scrollWidth vs innerWidth ${overflow.inner}`).toBeLessThanOrEqual(overflow.inner + 1);
      });
    }
    page.off('console', onConsole);
    expect(problems, 'no console errors or uncaught page errors').toEqual([]);
  });
}

/**
 * The smallest phones (320 px) are checked for sideways scrolling only. It does not depend on the project width, so it
 * runs once, in the phone project, and resizes its own page.
 */
test('at 320 px no public route scrolls sideways', async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== 'mobile-390', 'one 320 px pass is enough; run it with the mobile-390 project');
  const all = Object.values(GROUPS).flat();
  test.setTimeout(60_000 + all.length * 12_000);
  await page.setViewportSize({ width: 320, height: 640 });
  const wide: string[] = [];
  for (const route of all) {
    await page.goto(route.path, { waitUntil: 'load' });
    await scrollThrough(page);
    const result = await page.evaluate(() => {
      const inner = window.innerWidth;
      const scrollWidth = Math.max(document.documentElement.scrollWidth, document.body.scrollWidth);
      // Name the elements that poke out of the right edge and are not clipped by a scroller, to make a failure easy to fix.
      const clipped = (element: Element) => { for (let parent = element.parentElement; parent && parent !== document.documentElement; parent = parent.parentElement) { if (/(hidden|clip|auto|scroll)/.test(getComputedStyle(parent).overflowX)) return true; } return false; };
      const culprits = scrollWidth <= inner + 1 ? [] : Array.from(document.querySelectorAll('body *'))
        .filter(element => { const box = element.getBoundingClientRect(); return box.width > 0 && box.right > inner + 1 && getComputedStyle(element).position !== 'fixed' && !clipped(element); })
        .slice(0, 3).map(element => `${element.tagName.toLowerCase()}.${String(element.className).split(' ')[0]}`);
      return { scrollWidth, inner, culprits };
    });
    if (result.scrollWidth > result.inner + 1) wide.push(`${route.path}: scrollWidth ${result.scrollWidth} > ${result.inner} (${result.culprits.join(', ')})`);
  }
  expect(wide, 'routes that scroll sideways at 320 px').toEqual([]);
});
