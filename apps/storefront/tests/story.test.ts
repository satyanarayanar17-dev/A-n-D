import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { buildPairIndex, type PairsOverlay } from '@angels-demons/catalog/pair-index';
import type { CatalogProduct } from '@angels-demons/catalog';
import { describePiece, dropLabel } from '../src/lib/story.ts';
import { describeLine } from '../src/lib/order-lines.ts';
import { mapCommerceProduct, offlineProduct, type ShopProduct } from '../src/lib/product-data.ts';

const root = new URL('../../../packages/catalog/', import.meta.url);
const overlay: PairsOverlay = JSON.parse(readFileSync(new URL('pairs.json', root), 'utf8'));
const catalog: CatalogProduct[] = JSON.parse(readFileSync(new URL('catalog.json', root), 'utf8'));
const index = buildPairIndex(overlay);

function shopProduct(slug: string, name: string, extra: Partial<ShopProduct['customFields'] & object> = {}): ShopProduct {
  const original = catalog.find(item => item.id === slug);
  return { id: '1', slug, name, description: '', enabled: true, featuredAsset: null, assets: [], variants: [], customFields: { legacyId: original ? slug : null, realm: slug.startsWith('angels') ? 'angels' : 'demons', slogan: original?.slogan ?? '', ...extra } };
}

test('a piece knows its pair, drop, interpretations and counterpart', () => {
  const story = describePiece(index, 'angels-heaven')!;
  assert.equal(story.pairName, 'Appetite');
  assert.equal(dropLabel(story), 'Drop 03 · Desire');
  assert.equal(story.counterpartId, 'demons-sin');
  assert.equal(story.angelLine, 'What I want');
  assert.equal(story.demonLine, 'What I should not want');
  assert.match(story.angelStory ?? '', /^Cloud Nine is desire as lightness/);
  assert.match(story.demonStory ?? '', /^Sweet Hunger is desire as appetite/);
  assert.equal(describePiece(index, 'demons-sin')!.counterpartId, 'angels-heaven');
});

test('a half-pair has a story but no counterpart; unknown pieces have no story', () => {
  const half = describePiece(index, 'angels-bloom')!;
  assert.equal(half.counterpartId, null);
  assert.equal(half.demonStory, null);
  assert.equal(half.dropSlug, 'freedom');
  assert.equal(describePiece(index, 'fixture-product'), null);
});

test('commerce products show the overlay name unless staff renamed them', () => {
  assert.equal(mapCommerceProduct(shopProduct('angels-heaven', 'Heaven Worn'), catalog, index)!.title, 'Cloud Nine');
  assert.equal(mapCommerceProduct(shopProduct('angels-heaven', 'Cloud Nine'), catalog, index)!.title, 'Cloud Nine');
  assert.equal(mapCommerceProduct(shopProduct('angels-heaven', 'Cloud Nine (limited)'), catalog, index)!.title, 'Cloud Nine (limited)', 'a dashboard edit wins');
  const fixture = mapCommerceProduct(shopProduct('e2e-new-piece', 'E2E piece', { legacyId: null, realm: 'demons' }), catalog, index)!;
  assert.equal(fixture.title, 'E2E piece');
  assert.equal(fixture.story, null, 'a product without an overlay entry renders unpaired');
  assert.equal(mapCommerceProduct(shopProduct('angels-heaven', 'Heaven Worn'), catalog)!.title, 'Heaven Worn', 'without an index nothing changes');
});

test('offline products come from the catalogue with the same overlay names and stories', () => {
  const original = catalog.find(item => item.id === 'demons-rapture')!;
  const product = offlineProduct(original, index);
  assert.equal(product.title, 'Fracture');
  assert.equal(product.story?.counterpartId, 'angels-awakening');
  assert.equal(product.slogan, original.slogan, 'the printed slogan stays as artwork data');
  assert.equal(offlineProduct(original).title, 'Rapture');
});

test('bag and order lines carry a display name, side, drop and pair', () => {
  const line = { productVariant: { product: { slug: 'demons-wicked', name: 'Wicked Symmetry', customFields: { legacyId: 'demons-wicked', realm: 'demons' } } } };
  assert.deepEqual(describeLine(index, line), { name: 'Dark Symmetry', side: 'demons', dropLabel: 'Drop 02 · Identity', pairName: 'Symmetry', otherSide: { slug: 'angels-halo', name: 'Gilded Symmetry' } });
  const renamed = { productVariant: { product: { slug: 'demons-wicked', name: 'Dark Symmetry, edited', customFields: { legacyId: 'demons-wicked', realm: 'demons' } } } };
  assert.equal(describeLine(index, renamed).name, 'Dark Symmetry, edited');
  const fixture = { productVariant: { product: { slug: 'angels-e2e-extra', name: 'Fixture', customFields: null } } };
  assert.deepEqual(describeLine(index, fixture), { name: 'Fixture', side: 'angels', dropLabel: null, pairName: null, otherSide: null });
});
