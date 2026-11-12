import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { PRIVATE_PATHS, absoluteUrl, indexingOn, isPrivatePath, robotsMetadata, robotsRules, siteOrigin, sitemapPaths } from '../src/lib/indexing.ts';
import { readyLinks } from '../src/lib/site-map.ts';

const catalog: { id: string }[] = JSON.parse(readFileSync(new URL('../../../packages/catalog/catalog.json', import.meta.url), 'utf8'));
const overlay: { drops: { slug: string; status: string }[] } = JSON.parse(readFileSync(new URL('../../../packages/catalog/pairs.json', import.meta.url), 'utf8'));

test('the site is not indexable unless SITE_INDEXING is exactly "on"', () => {
  assert.equal(indexingOn({}), false, 'unset');
  for (const value of ['', 'off', 'true', '1', 'yes', 'onn', 'enabled', ' off ']) assert.equal(indexingOn({ SITE_INDEXING: value }), false, JSON.stringify(value));
  for (const value of ['on', 'ON', ' On ']) assert.equal(indexingOn({ SITE_INDEXING: value }), true, JSON.stringify(value));
});

test('the layout metadata and robots.txt always agree', () => {
  for (const env of [{}, { SITE_INDEXING: 'off' }, { SITE_INDEXING: 'on' }, { SITE_INDEXING: 'maybe' }]) {
    const meta = robotsMetadata(env);
    const rules = robotsRules(env).rules;
    const open = rules.allow !== undefined;
    assert.equal(meta.index, open, JSON.stringify(env));
    assert.equal(meta.follow, open, JSON.stringify(env));
  }
  assert.deepEqual(robotsMetadata({}), { index: false, follow: false });
  assert.deepEqual(robotsMetadata({ SITE_INDEXING: 'on' }), { index: true, follow: true });
});

test('by default robots.txt disallows everything and announces no sitemap', () => {
  assert.deepEqual(robotsRules({}), { rules: { userAgent: '*', disallow: '/' } });
  assert.deepEqual(robotsRules({ SITE_INDEXING: 'off', NEXT_PUBLIC_SITE_URL: 'https://example.test' }), { rules: { userAgent: '*', disallow: '/' } });
});

test('with indexing on, public pages are allowed, private ones are not, and the sitemap is announced on the public origin', () => {
  const rules = robotsRules({ SITE_INDEXING: 'on', NEXT_PUBLIC_SITE_URL: 'https://angels-demons.example/' });
  assert.equal(rules.rules.allow, '/');
  assert.deepEqual(rules.rules.disallow, [...PRIVATE_PATHS]);
  assert.equal(rules.sitemap, 'https://angels-demons.example/sitemap.xml');
  for (const path of ['/account', '/cart', '/checkout', '/order/', '/track', '/after-hours/']) assert.ok(PRIVATE_PATHS.includes(path), path);
});

test('absolute URLs use NEXT_PUBLIC_SITE_URL, tolerate a trailing slash and fall back to the local origin', () => {
  assert.equal(siteOrigin({}), 'http://127.0.0.1:3000');
  assert.equal(siteOrigin({ NEXT_PUBLIC_SITE_URL: ' https://a.test// ' }), 'https://a.test');
  assert.equal(absoluteUrl('/', { NEXT_PUBLIC_SITE_URL: 'https://a.test/' }), 'https://a.test');
  assert.equal(absoluteUrl('/shop', { NEXT_PUBLIC_SITE_URL: 'https://a.test/' }), 'https://a.test/shop');
  assert.equal(absoluteUrl('shop', {}), 'http://127.0.0.1:3000/shop');
});

test('private paths are recognised exactly, not by accidental prefix', () => {
  for (const path of ['/account', '/account/forgot', '/cart', '/checkout', '/order/ABC123', '/track', '/after-hours/home', '/after-hours/discuss/42']) assert.equal(isPrivatePath(path), true, path);
  for (const path of ['/', '/shop', '/accounts-and-more', '/orderly', '/products/angels-heaven', '/help/returns', '/after-hours', '/after-hours-club']) assert.equal(isPrivatePath(path), false, path);
});

test('the sitemap lists home, every ready public page, the live drops and all 13 pieces, once each, and no private page', () => {
  const live = overlay.drops.filter(drop => drop.status === 'live').map(drop => drop.slug);
  const paths = sitemapPaths({ links: readyLinks(), dropSlugs: live, productSlugs: catalog.map(item => item.id) });
  assert.equal(new Set(paths).size, paths.length, 'no duplicates');
  assert.equal(paths[0], '/');
  assert.equal(catalog.length, 13);
  assert.equal(paths.filter(path => path.startsWith('/products/')).length, 13);
  assert.equal(paths.filter(path => path.startsWith('/drops/')).length, live.length);
  assert.ok(paths.includes('/drops') && paths.includes('/help') && paths.includes('/shop') && paths.includes('/angels') && paths.includes('/demons'));
  for (const link of readyLinks()) {
    const path = link.href.split('?')[0];
    assert.equal(paths.includes(path), !isPrivatePath(path), path);
  }
  assert.deepEqual(paths.filter(isPrivatePath), [], 'private pages stay out of the sitemap');
  assert.ok(paths.every(path => path.startsWith('/') && !path.includes('?')));
});
