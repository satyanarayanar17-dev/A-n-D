import assert from 'node:assert/strict';
import test from 'node:test';
import { isRealm, normalizeRealm, otherRealm, realmLabel, sideCookie, sideForPath, switchTargets, SIDE_COOKIE } from '../src/lib/side.ts';
import { legacyHomeTarget } from '../src/lib/legacy-urls.ts';
import { BUILT_PHASE, GROUP_ORDER, SITE_LINKS, linksByGroup, primaryLinks, readyLinks } from '../src/lib/site-map.ts';

test('realm helpers accept only the two real realms', () => {
  assert.equal(isRealm('angels'), true);
  assert.equal(isRealm('both'), false);
  assert.equal(normalizeRealm('demons'), 'demons');
  assert.equal(normalizeRealm('both'), null);
  assert.equal(normalizeRealm(undefined, 'angels'), 'angels');
  assert.equal(otherRealm('angels'), 'demons');
  assert.equal(realmLabel('demons'), 'Demons');
});

test('the remembered-side cookie is long-lived, lax and never stores "both"', () => {
  const cookie = sideCookie('demons');
  assert.ok(cookie.startsWith(`${SIDE_COOKIE}=demons;`));
  assert.ok(cookie.includes('SameSite=Lax') && cookie.includes('Path=/') && !cookie.includes('Secure'));
  assert.ok(sideCookie('angels', true).endsWith('; Secure'));
});

test('routes map to a side: worlds and products are sided, everything else is neutral', () => {
  assert.equal(sideForPath('/'), 'both');
  assert.equal(sideForPath('/angels'), 'angels');
  assert.equal(sideForPath('/demons/'), 'demons');
  assert.equal(sideForPath('/angels?x=1'), 'angels');
  assert.equal(sideForPath('/products/angels-heaven', 'angels'), 'angels');
  assert.equal(sideForPath('/products/unknown'), 'both', 'a product without a known realm is neutral');
  for (const path of ['/shop', '/cart', '/checkout', '/lookbook', '/after-hours/home', '/account', '/angelsfoo']) assert.equal(sideForPath(path), 'both', path);
});

test('the switch keeps you where you are and sends the other segment to the counterpart or world', () => {
  assert.deepEqual(switchTargets({ side: 'both', pathname: '/shop' }), { angels: '/angels', demons: '/demons', active: null, transition: { angels: 'side-to-angels', demons: 'side-to-demons' } });
  const world = switchTargets({ side: 'angels', pathname: '/angels' });
  assert.deepEqual([world.angels, world.demons, world.active], ['/angels', '/demons', 'angels']);
  const product = switchTargets({ side: 'demons', pathname: '/products/demons-fire?size=M', counterpartHref: '/products/angels-light?size=M' });
  assert.deepEqual([product.angels, product.demons, product.active], ['/products/angels-light?size=M', '/products/demons-fire?size=M', 'demons']);
  assert.equal(switchTargets({ side: 'angels', pathname: '/products/angels-bloom', counterpartHref: null }).demons, '/demons', 'a half-pair falls back to the other world');
});

test('old wardrobe-home deep links are mapped to the new routes', () => {
  assert.deepEqual(legacyHomeTarget({ piece: 'angels-heaven', view: '3d', size: 'M' }), { href: '/products/angels-heaven?view=3d&size=M' });
  assert.deepEqual(legacyHomeTarget({ piece: 'demons-fire' }), { href: '/products/demons-fire' });
  assert.deepEqual(legacyHomeTarget({ realm: 'demons' }), { href: '/demons' });
  assert.deepEqual(legacyHomeTarget({ realm: ['angels', 'demons'] }), { href: '/angels' });
  assert.deepEqual(legacyHomeTarget({ piece: 'angels-heaven', realm: 'demons' }), { href: '/products/angels-heaven' }, 'a piece overrides the realm');
  assert.equal(legacyHomeTarget({}), null);
  assert.equal(legacyHomeTarget({ realm: 'both' }), null);
  assert.equal(legacyHomeTarget({ piece: '../etc/passwd' }), null, 'unsafe slugs are ignored');
  assert.deepEqual(legacyHomeTarget({ piece: 'x1', view: '<script>', size: 'a b' }), { href: '/products/x1' }, 'unsafe view and size are dropped');
});

test('the site map has unique routes, covers the four footer groups and only exposes built phases', () => {
  assert.equal(new Set(SITE_LINKS.map(link => link.href)).size, SITE_LINKS.length);
  assert.equal(new Set(SITE_LINKS.map(link => link.id)).size, SITE_LINKS.length);
  for (const link of SITE_LINKS) assert.ok(link.href.startsWith('/') && link.phase >= 1 && link.phase <= 7, link.id);
  for (const group of GROUP_ORDER) assert.ok(SITE_LINKS.some(link => link.group === group), `${group} has links`);
  assert.ok(readyLinks(BUILT_PHASE).every(link => link.phase <= BUILT_PHASE));
  assert.deepEqual(readyLinks(1), []);
  assert.deepEqual(linksByGroup('shop', 3).map(link => link.id), ['shop-all', 'angels', 'demons']);
  assert.deepEqual(primaryLinks(7).map(link => link.id), ['shop-all', 'lookbook', 'our-story', 'after-hours']);
  // The specification's footer: SHOP, A&D, HELP, LEGAL.
  assert.deepEqual(linksByGroup('shop', 7).map(link => link.label), ['Shop All', 'Angels', 'Demons', 'Lookbook']);
  assert.deepEqual(linksByGroup('ad', 7).map(link => link.label), ['Our Story', 'The A&D System', 'After Hours']);
  assert.deepEqual(linksByGroup('help', 7).map(link => link.label), ['FAQs', 'Size Guide', 'Track Order', 'Shipping', 'Returns']);
  assert.deepEqual(linksByGroup('legal', 7).slice(0, 2).map(link => link.label), ['Privacy', 'Terms']);
});
