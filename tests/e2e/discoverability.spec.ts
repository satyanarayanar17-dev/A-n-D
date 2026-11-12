import { expect, test } from '@playwright/test';

/**
 * The discoverability switch (SITE_INDEXING, see apps/storefront/src/lib/indexing.ts). The development site is not
 * indexable: robots.txt disallows everything and every page says noindex. These tests assume the storefront under
 * test runs with SITE_INDEXING unset, which is the default and the only value allowed before launch
 * (docs/revamp/release-gates.md). The switch itself is covered by apps/storefront/tests/indexing.test.ts.
 */
test('robots.txt disallows everything and announces no sitemap while the site is development-only', async ({ request }) => {
  const response = await request.get('/robots.txt');
  expect(response.status()).toBe(200);
  expect(response.headers()['content-type']).toMatch(/text\/plain/);
  const body = await response.text();
  expect(body).toMatch(/User-Agent: \*/i);
  expect(body).toMatch(/^Disallow: \/$/m);
  expect(body).not.toMatch(/^Allow:/m);
  expect(body).not.toMatch(/Sitemap:/i);
});

test('every kind of page carries noindex, nofollow, in the same state as robots.txt', async ({ request }) => {
  for (const path of ['/', '/angels', '/shop', '/products/angels-heaven', '/help/faqs', '/cart', '/not-a-real-page']) {
    const html = await (await request.get(path)).text();
    expect(html, `${path} says noindex`).toMatch(/<meta name="robots" content="noindex, nofollow"\s*\/?>/);
    expect(html, `${path} never says "index"`).not.toMatch(/<meta name="robots" content="index/);
  }
});

test('sitemap.xml lists the ready public pages, the live drops and all 13 pieces as absolute URLs, and no private page', async ({ request }) => {
  const response = await request.get('/sitemap.xml');
  expect(response.status()).toBe(200);
  const xml = await response.text();
  const urls = [...xml.matchAll(/<loc>([^<]+)<\/loc>/g)].map(match => match[1]);
  expect(new Set(urls).size, 'no duplicate URLs').toBe(urls.length);
  for (const url of urls) expect(url, 'absolute URL on the site origin').toMatch(/^https?:\/\/[^/]+(\/.*)?$/);
  const origin = new URL(urls[0]).origin;
  const paths = urls.map(url => new URL(url).pathname);
  for (const url of urls) expect(new URL(url).origin, 'one origin throughout').toBe(origin);
  for (const path of ['/', '/shop', '/angels', '/demons', '/drops', '/help', '/help/faqs', '/lookbook', '/our-story', '/the-system', '/privacy', '/terms', '/credits']) expect(paths, path).toContain(path);
  expect(paths.filter(path => path.startsWith('/products/')), 'the 13 pieces').toHaveLength(13);
  expect(paths.filter(path => path.startsWith('/drops/')).sort(), 'the four live drops').toEqual(['/drops/control', '/drops/desire', '/drops/freedom', '/drops/identity']);
  expect(paths.filter(path => /^\/(account|cart|checkout|order|track)(\/|$)/.test(path) || path.startsWith('/after-hours/')), 'no private or member page').toEqual([]);
  // Every listed page really exists.
  for (const path of paths) expect((await request.get(path)).status(), `${path} answers 200`).toBe(200);
});
