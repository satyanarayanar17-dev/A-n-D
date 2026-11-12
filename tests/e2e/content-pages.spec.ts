import { readFileSync } from 'node:fs';
import { test, expect, type Page } from '@playwright/test';

/**
 * Phase 5 content pages: Our Story, The A&D System, Help (hub, FAQs, size guide, shipping, returns),
 * Privacy, Terms and Credits. These pages never invent a number, date, fee or legal clause: every one
 * is a visible "to be confirmed" placeholder until the founder confirms it.
 */
const PAGES = [
  { path: '/our-story', h1: /Two sides\.\s*One person\./ },
  { path: '/the-system', h1: /How the two sides fit together\./ },
  { path: '/lookbook', h1: /How A&D is worn\./ },
  { path: '/help', h1: /A little clarity\./ },
  { path: '/help/faqs', h1: /The questions people ask first\./ },
  { path: '/help/size-guide', h1: /Find your fit\./ },
  { path: '/help/shipping', h1: /Getting it to you\./ },
  { path: '/help/returns', h1: /Returns and exchanges\./ },
  { path: '/privacy', h1: /Your details, plainly\./ },
  { path: '/terms', h1: /The terms, plainly\./ },
  { path: '/credits', h1: /Made with care, and some help\./ },
] as const;

/** While any look still uses a temporary stand-in image, the credits page says so. */
const usesStandIns: boolean = (JSON.parse(readFileSync('apps/storefront/src/content/lookbook.json', 'utf8')).looks as { image: { standIn: boolean } }[]).some(look => look.image.standIn);

/** The copy rules from content/copy-rules.ts, kept in step here so the rendered pages are checked too. */
const FORBIDDEN = /\b(heaven|heavens|heavenly|holy|holiness|divine|divinely|halo|halos|sacred|saint|saints|angelic|prayer|blessed|devil|devils|satan|satanic|hell|hellish|damned|damnation|evil|wicked|sin|sins|sinful|rapture|demonic|infernal|horror|monster|monsters|gore|creepy|scary|spooky|sale|discount|discounts|clearance|coupon)\b|good people|bad people|%\s*off\b/i;

/**
 * Routes that another phase builds. Until they land they may answer 404 here; once they do they must
 * answer 200 like every other link. Delete this list when phases 4 and 6 are in.
 */
const PENDING_ROUTES = ['/track', '/after-hours'];

async function headingLevels(page: Page): Promise<number[]> {
  return page.locator('main :is(h1, h2, h3, h4, h5, h6)').evaluateAll(nodes => nodes.map(node => Number(node.tagName.slice(1))));
}

/** The text of <main> without the placeholders and planned figures that are allowed to hold digits. */
async function mainTextWithoutFacts(page: Page): Promise<string> {
  return page.locator('main').evaluate(node => {
    const copy = node.cloneNode(true) as HTMLElement;
    copy.querySelectorAll('[data-planned], .ad-chip, [data-fact]').forEach(element => element.remove());
    return copy.textContent ?? '';
  });
}

for (const { path, h1 } of PAGES) {
  test(`${path} renders one h1, a main landmark, ordered headings and clean copy`, async ({ page }) => {
    const response = await page.goto(path);
    expect(response?.status()).toBe(200);
    await expect(page.locator('main#main-content')).toBeVisible();
    await expect(page.getByRole('heading', { level: 1 })).toHaveCount(1);
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(h1);
    await expect(page).toHaveTitle(/ · Angels & Demons$/);
    await expect(page.locator('.ad-page-head')).toHaveCount(1);
    await expect(page.locator('html')).toHaveAttribute('lang', 'en');
    await expect(page.locator('.ad-surface')).toHaveAttribute('data-side', 'both');

    const levels = await headingLevels(page);
    expect(levels[0]).toBe(1);
    levels.forEach((level, position) => { if (position > 0) expect(level, `heading ${position + 1} does not skip a level`).toBeLessThanOrEqual(levels[position - 1] + 1); });

    const text = await page.locator('main').innerText();
    expect(text.match(FORBIDDEN), 'no religious, devil-coded, horror or discount-led wording').toBeNull();
    for (const alt of await page.locator('main img').evaluateAll(nodes => nodes.map(node => node.getAttribute('alt') ?? ''))) {
      expect(alt.length, 'every image has alt text').toBeGreaterThan(10);
      expect(alt.match(FORBIDDEN), 'alt text follows the copy rules').toBeNull();
    }
  });
}

test.describe('on a phone', () => {
  test.use({ viewport: { width: 390, height: 844 } });
  for (const { path } of PAGES) {
    test(`${path} fits a 390 px screen without sideways scrolling`, async ({ page }) => {
      await page.goto(path);
      await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
      expect(overflow).toBeLessThanOrEqual(0);
    });
  }
});

test('Our Story uses a holding frame and a "to be confirmed" founder, and shows no photograph', async ({ page }) => {
  await page.goto('/our-story');
  await expect(page.locator('img')).toHaveCount(0);
  const portrait = page.locator('.ad-photo-holding');
  await expect(portrait).toHaveCount(1);
  await expect(portrait).toHaveAttribute('role', 'img');
  await expect(portrait).toHaveAttribute('aria-label', /Portrait of the founder\. Founder portrait coming\./);
  await expect(page.locator('[data-tbc-banner]')).toHaveCount(1);
  await expect(page.locator('main [data-fact="founder.name"]')).toBeVisible();
  const sections = page.locator('main section h2');
  await expect(sections).toHaveCount(5);
  const main = page.locator('main');
  for (const phrase of [/Both are you/, /Angels/, /Demons/, /counterpart/, /where it starts/, /After Hours/]) await expect(main).toContainText(phrase);
  await expect(page.getByRole('link', { name: /Enter Angels/ }).first()).toHaveAttribute('href', '/angels');
  await expect(page.getByRole('link', { name: /Enter Demons/ }).first()).toHaveAttribute('href', '/demons');
});

test('The A&D System explains sides, pairs, the four drops and After Hours from the catalogue overlay', async ({ page }) => {
  await page.goto('/the-system');
  await expect(page.locator('.ed-drop')).toHaveCount(4);
  await expect(page.locator('.ed-pairlist > li')).toHaveCount(7);
  const drops = (await page.locator('.ed-drop-title').allInnerTexts()).map(name => name.toUpperCase());
  expect(drops).toEqual(['FREEDOM', 'IDENTITY', 'DESIRE', 'CONTROL']);
  await expect(page.locator('main')).toContainText('Freedom to become');
  await expect(page.locator('main')).toContainText('Freedom to break');
  await expect(page.locator('main')).toContainText('The other side is coming');
  await expect(page.locator('.ed-pair')).toHaveCount(2);
  await expect(page.locator('.ed-pair').first()).toContainText('Cloud Nine');
  await expect(page.locator('.ed-pair').first()).toContainText('Sweet Hunger');
  const levels = (await page.locator('.ed-level-name').allInnerTexts()).map(name => name.toUpperCase());
  expect(levels).toEqual(['MEMBER', 'INSIDER', 'CREATOR', 'CITY HOST']);
  await expect(page.locator('main')).toContainText('WHAT SHOULD WE CREATE NEXT?');
  await expect(page.locator('main')).toContainText('communicated separately');
  await expect(page.locator('main [data-fact="launch.earlyAccess"]')).toBeVisible();
  const text = await page.locator('main').innerText();
  for (const legacy of ['Heaven Worn', 'Sweet Sin', 'Wicked Symmetry', 'Divine Origin', 'Halo Theory', 'Quiet Temptation', 'Rapture']) expect(text).not.toContain(legacy);
  for (const part of ['sides', 'pairs', 'drops', 'after-hours']) await expect(page.locator(`#${part}`)).toHaveCount(1);
});

test('the size guide shows five sizes and four measurements as empty cells, one banner and a chip', async ({ page }) => {
  await page.goto('/help/size-guide');
  const table = page.locator('[data-size-table]');
  await expect(table).toHaveAttribute('data-size-table', 'empty');
  await expect(table.locator('tbody tr')).toHaveCount(5);
  expect(await table.locator('tbody th').allInnerTexts()).toEqual(['S', 'M', 'L', 'XL', 'XXL']);
  expect((await table.locator('thead th').allInnerTexts()).map(name => name.trim())).toEqual(['SIZE', 'CHEST', 'LENGTH', 'SHOULDER', 'SLEEVE'].map(name => name));
  await expect(table.locator('tbody td [role="img"][aria-label="To be confirmed"]')).toHaveCount(20);
  expect(await table.locator('tbody td').allInnerTexts()).toEqual(Array(20).fill(''));
  await expect(page.locator('[data-tbc-banner]')).toHaveCount(1);
  await expect(page.locator('main [data-fact="size.chart"]')).toBeVisible();
  await expect(page.locator('main [data-fact="size.fit"]')).toBeVisible();
  await expect(page.locator('main [data-fact="care.instructions"]')).toBeVisible();
  // The profile's material plan appears only as planned, never as a specification.
  const plan = page.locator('[data-planned] li');
  await expect(plan).toHaveCount(6);
  for (const item of await plan.all()) {
    await expect(item).toHaveAttribute('data-status', 'planned');
    await expect(item.locator('.ad-chip--planned')).toHaveText('Planned');
  }
  await expect(page.locator('#planned')).toContainText('not specifications');
});

test('shipping and returns show every detail as a "to be confirmed" chip under one banner', async ({ page }) => {
  await page.goto('/help/shipping');
  await expect(page.locator('[data-tbc-banner]')).toHaveCount(1);
  for (const id of ['delivery.regions', 'delivery.dispatch', 'delivery.window', 'delivery.rate', 'delivery.freeAbove', 'delivery.tracking']) {
    await expect(page.locator(`main [data-fact="${id}"]`).first()).toBeVisible();
  }
  await expect(page.locator('main .ed-steps li')).toHaveCount(4);
  await page.goto('/help/returns');
  await expect(page.locator('[data-tbc-banner]')).toHaveCount(1);
  for (const id of ['returns.window', 'returns.eligibility', 'returns.condition', 'returns.exchange', 'returns.refund', 'returns.cost', 'returns.faulty']) {
    await expect(page.locator(`main [data-fact="${id}"]`).first()).toBeVisible();
  }
  await expect(page.locator('main')).toContainText('does not by itself confirm a refund');
});

test('policy pages have a contents list, labelled sections and "to be confirmed" clauses', async ({ page }) => {
  for (const [path, sections, clauses] of [['/privacy', 7, 4], ['/terms', 10, 5]] as const) {
    await page.goto(path);
    await expect(page.locator('[data-tbc-banner]')).toHaveCount(1);
    await expect(page.locator('.ed-policy-section')).toHaveCount(sections);
    await expect(page.locator('.ed-toc a')).toHaveCount(sections);
    expect(await page.locator('.ad-clause').count()).toBeGreaterThanOrEqual(clauses);
    for (const section of await page.locator('.ed-policy-section').all()) await expect(section.locator('h2')).toHaveCount(1);
    // Every contents link lands on a section that exists.
    for (const href of await page.locator('.ed-toc a').evaluateAll(links => links.map(link => link.getAttribute('href') ?? ''))) await expect(page.locator(href)).toHaveCount(1);
  }
  await page.goto('/privacy');
  await expect(page.locator('main')).toContainText('does not use advertising trackers or analytics');
  await expect(page.locator('.ed-cookies > li')).toHaveCount(5);
});

test('credits keep the Solar icon attribution (CC BY 4.0), the font licences and the library notices', async ({ page }) => {
  await page.goto('/credits');
  const icons = page.locator('#icons');
  await expect(icons).toContainText('Solar by 480 Design');
  await expect(icons).toContainText('CC BY 4.0');
  await expect(icons.getByRole('link', { name: /Solar by 480 Design/ })).toHaveAttribute('href', 'https://icon-sets.iconify.design/solar/');
  await expect(icons.getByRole('link', { name: /CC BY 4\.0/ })).toHaveAttribute('href', 'https://creativecommons.org/licenses/by/4.0/');
  const fonts = page.locator('#fonts');
  await expect(fonts).toContainText('Cormorant Garamond');
  await expect(fonts).toContainText('DM Sans');
  await expect(fonts).toContainText('SIL Open Font License');
  await expect(page.locator('#three')).toContainText('three.js');
  if (usesStandIns) await expect(page.locator('#images')).toContainText('Temporary image');
  else await expect(page.locator('#images')).toHaveCount(0);
  // The bundled licence texts are real, reachable files.
  for (const href of await page.locator('#fonts a[href^="/"], #icons a[href^="/"]').evaluateAll(links => links.map(link => link.getAttribute('href') ?? ''))) {
    const response = await page.request.get(href);
    expect(response.status(), href).toBe(200);
    expect((await response.text()).length).toBeGreaterThan(40);
  }
});

test('no digit stands in for a fact: times, fees, windows, measurements and dates are all placeholders', async ({ page }) => {
  for (const path of ['/our-story', '/help', '/help/faqs', '/help/size-guide', '/help/shipping', '/help/returns', '/privacy', '/terms']) {
    await page.goto(path);
    // "3D" and a drop's own number ("Drop 01") are names, not facts.
    const text = (await mainTextWithoutFacts(page)).replace(/\b3D\b/g, '').replace(/\bDrop \d+\b/g, '');
    expect(text, `${path} has no bare digits outside placeholders`).not.toMatch(/\d/);
  }
  // Even the size table and the contents list carry no numbers.
  await page.goto('/help/size-guide');
  expect(await page.locator('[data-size-table]').innerText()).not.toMatch(/\d/);
});

test('every old /help anchor is forwarded to the page that now holds it', async ({ page }) => {
  const forwards: [string, RegExp][] = [
    ['/help#sizing', /\/help\/size-guide$/],
    ['/help#delivery', /\/help\/shipping$/],
    ['/help#payments', /\/help\/faqs$/],
    ['/help#preview', /\/the-system$/],
    ['/help#credits', /\/credits$/],
  ];
  for (const [from, to] of forwards) {
    await page.goto(from);
    await expect(page, `${from} forwards`).toHaveURL(to);
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  }
  await page.goto('/help#something-else');
  await expect(page).toHaveURL(/\/help#something-else$/);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(/A little clarity\./);
  await page.goto('/help');
  await expect(page).toHaveURL(/\/help$/);
});

test('the help hub and sub-navigation link to every help page and mark the current one', async ({ page }) => {
  await page.goto('/help');
  const nav = page.getByRole('navigation', { name: 'Help topics' });
  await expect(nav.getByRole('link')).toHaveText(['Overview', 'FAQs', 'Size guide', 'Shipping', 'Returns']);
  await expect(nav.getByRole('link', { name: 'Overview' })).toHaveAttribute('aria-current', 'page');
  for (const [name, path] of [['FAQs', '/help/faqs'], ['Size guide', '/help/size-guide'], ['Shipping', '/help/shipping'], ['Returns', '/help/returns']] as const) {
    await nav.getByRole('link', { name }).click();
    await expect(page).toHaveURL(new RegExp(`${path}$`));
    await expect(page.getByRole('navigation', { name: 'Help topics' }).getByRole('link', { name })).toHaveAttribute('aria-current', 'page');
  }
});

test('FAQ answers open and close with the keyboard and carry placeholders for unconfirmed facts', async ({ page }) => {
  await page.goto('/help/faqs');
  const first = page.locator('.ed-faq details').first();
  await expect(first).not.toHaveAttribute('open', '');
  await first.locator('summary').focus();
  await page.keyboard.press('Enter');
  await expect(first).toHaveAttribute('open', '');
  await expect(first.locator('.ed-faq-body')).toBeVisible();
  await page.keyboard.press('Enter');
  await expect(first).not.toHaveAttribute('open', '');
  await page.locator('#delivery-time summary').click();
  await expect(page.locator('#delivery-time [data-fact="delivery.window"]')).toBeVisible();
  expect(await page.locator('.ed-faq details').count()).toBeGreaterThanOrEqual(18);
});

test('footer-free link crawl: every internal link in the pages’ content resolves', async ({ page, request }) => {
  const checked = new Map<string, number>();
  const anchors: { from: string; route: string; hash: string }[] = [];
  const pending: string[] = [];
  for (const { path } of PAGES) {
    await page.goto(path);
    const hrefs = await page.locator('main a[href]').evaluateAll(links => links.map(link => link.getAttribute('href') ?? ''));
    for (const href of hrefs) {
      if (!href.startsWith('/') || href.startsWith('//')) continue; // external and mailto links are not crawled
      const [route, hash = ''] = href.split('#');
      const clean = route.split('?')[0];
      if (hash) anchors.push({ from: path, route: clean || path, hash });
      if (!clean || checked.has(clean)) continue;
      const status = (await request.get(clean)).status();
      checked.set(clean, status);
      if (PENDING_ROUTES.includes(clean) && status === 404) { pending.push(clean); continue; }
      expect(status, `${path} links to ${href}`).toBeLessThan(400);
    }
  }
  expect(checked.size).toBeGreaterThanOrEqual(15);
  // Links that point at a section of another page must land on an element that exists.
  for (const anchor of anchors) {
    const html = await (await request.get(anchor.route)).text();
    expect(html, `${anchor.from} links to ${anchor.route}#${anchor.hash}`).toContain(`id="${anchor.hash}"`);
  }
  if (pending.length) test.info().annotations.push({ type: 'pending-routes', description: `built by a later phase: ${pending.join(', ')}` });
});
