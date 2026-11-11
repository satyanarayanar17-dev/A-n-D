import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { buildPairIndex, type PairsOverlay } from '@angels-demons/catalog/pair-index';
import type { CatalogProduct } from '@angels-demons/catalog';
import { offlineProduct, type Product } from '../src/lib/product-data.ts';
import { filterAndSort, groupByDrop, matchesQuery, parseShopParams, shopUrl, type ShopParams } from '../src/lib/shop-params.ts';

const root = new URL('../../../packages/catalog/', import.meta.url);
const overlay: PairsOverlay = JSON.parse(readFileSync(new URL('pairs.json', root), 'utf8'));
const catalog: CatalogProduct[] = JSON.parse(readFileSync(new URL('catalog.json', root), 'utf8'));
const index = buildPairIndex(overlay);
const products: Product[] = catalog.map(item => offlineProduct(item, index));
const drops = overlay.drops.map(drop => drop.slug);
const base: ShopParams = { side: 'all', drop: null, q: '', sort: 'featured' };

test('shop state round-trips through the URL and omits defaults', () => {
  assert.equal(shopUrl(base), '/shop');
  assert.equal(shopUrl(base, { side: 'demons' }), '/shop?side=demons');
  assert.equal(shopUrl({ ...base, side: 'angels', drop: 'freedom', q: 'bloom', sort: 'name' }), '/shop?side=angels&drop=freedom&q=bloom&sort=name');
  const parsed = parseShopParams(new URLSearchParams('side=angels&drop=freedom&q=%20bloom%20&sort=name'), drops);
  assert.deepEqual(parsed, { side: 'angels', drop: 'freedom', q: 'bloom', sort: 'name' });
});

test('unknown or hostile values fall back to the defaults; the old realm parameter still works', () => {
  assert.deepEqual(parseShopParams({ side: 'both', drop: 'nope', sort: 'random', q: 'x'.repeat(200) }, drops), { ...base, q: 'x'.repeat(80) });
  assert.equal(parseShopParams({ realm: 'demons' }, drops).side, 'demons');
  assert.equal(parseShopParams({ side: ['angels', 'demons'] }, drops).side, 'angels');
  assert.equal(parseShopParams({ category: 'slogan', style: 'bloom' }, drops).side, 'all');
});

test('ALL | ANGELS | DEMONS show 13, 7 and 6 pieces, in drop order with each pair side by side', () => {
  assert.equal(filterAndSort(products, base).length, 13);
  assert.equal(filterAndSort(products, { ...base, side: 'angels' }).length, 7);
  assert.equal(filterAndSort(products, { ...base, side: 'demons' }).length, 6);
  const featured = filterAndSort(products, base).map(product => product.id);
  assert.deepEqual(featured.slice(0, 4), ['angels-awakening', 'demons-rapture', 'angels-dawn-bloom', 'demons-bloom']);
  assert.equal(filterAndSort(products, { ...base, drop: 'desire' }).map(product => product.title).join(), 'Cloud Nine,Sweet Hunger');
});

test('search covers names, pair names, drop names and artwork notes', () => {
  const ids = (q: string) => filterAndSort(products, { ...base, q }).map(product => product.id);
  assert.deepEqual(ids('bloom').sort(), ['angels-bloom', 'angels-dawn-bloom', 'demons-bloom']);
  assert.deepEqual(ids('symmetry').sort(), ['angels-halo', 'demons-wicked']);
  assert.ok(ids('freedom').includes('demons-rapture'));
  assert.ok(ids('lotus').includes('angels-awakening'));
  assert.deepEqual(ids('zzz'), []);
  assert.equal(matchesQuery(products[0], ''), true);
});

test('sorting by name and price is stable; pieces with no price sort last', () => {
  const names = filterAndSort(products, { ...base, sort: 'name' }).map(product => product.title);
  assert.deepEqual(names, [...names].sort((a, b) => a.localeCompare(b)));
  assert.equal(filterAndSort(products, { ...base, sort: 'price-low' }).length, 13);
});

test('grouping places every piece in a drop and pair, shows the half-pair, and keeps strangers as loose items', () => {
  const grouped = groupByDrop(products, index);
  assert.deepEqual(grouped.drops.map(drop => [drop.number, drop.pairs.length]), [[1, 3], [2, 2], [3, 1], [4, 1]]);
  assert.equal(grouped.drops.flatMap(drop => drop.pairs).filter(pair => pair.angel && pair.demon).length, 6);
  const half = grouped.drops[0].pairs.find(pair => pair.pairSlug === 'fall-bloom')!;
  assert.deepEqual([half.angel?.id, half.demon], ['angels-bloom', null]);
  assert.deepEqual(grouped.loose, []);
  const stranger: Product = { ...products[0], id: 'e2e-new', title: 'E2E piece', story: null };
  assert.deepEqual(groupByDrop([...products, stranger], index).loose.map(product => product.id), ['e2e-new']);
  assert.deepEqual(groupByDrop(filterAndSort(products, { ...base, side: 'demons' }), index).drops.flatMap(drop => drop.pairs).filter(pair => pair.angel).length, 0);
});
