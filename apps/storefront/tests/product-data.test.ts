import assert from 'node:assert/strict';
import test from 'node:test';
import type { CatalogProduct } from '@angels-demons/catalog';
import { mapCommerceProduct, offlineProduct, orderProductImage, plainDescription, type ShopProduct } from '../src/lib/product-data.ts';
import { publicMediaUrl } from '../src/lib/media.ts';

const original: CatalogProduct = { id: 'angels-original', realm: 'angels', label: 'ANGELS / 01', title: 'Original title', slogan: 'Original slogan', description: 'Original copy', type: 'slogan', base: 'assets/catalog/angels-original', extension: 'webp', frontCutout: 'assets/cutouts/angels-original-front.webp', backCutout: 'assets/cutouts/angels-original-back.webp' };
function product(overrides: Partial<ShopProduct> = {}): ShopProduct {
  return { id: '100', slug: 'new-piece', name: 'New published piece', description: '<p>Admin-authored <strong>description</strong>.</p>', enabled: true, featuredAsset: { preview: 'http://127.0.0.1:3001/assets/preview/new-piece.webp' }, assets: [], customFields: { realm: 'angels', slogan: 'A new expression' }, variants: [{ id: '900', name: 'New published piece — M', priceWithTax: 249900, currencyCode: 'INR', stockLevel: 'IN_STOCK', options: [{ code: 'm', name: 'M' }] }], ...overrides };
}
test('new realm-tagged products use live title, description, price and native media', () => {
  const mapped = mapCommerceProduct(product(), [original]);
  assert.equal(mapped?.id, 'new-piece'); assert.equal(mapped?.title, 'New published piece');
  assert.equal(mapped?.description, 'Admin-authored description.');
  assert.equal(mapped?.commerce?.variants[0].priceWithTax, 249900);
  assert.equal(mapped?.frontCutout, 'http://127.0.0.1:3001/assets/preview/new-piece.webp');
  assert.equal(mapped?.backCutout, null);
});
test('existing designs preserve their artwork while admin copy and slug remain authoritative', () => {
  const mapped = mapCommerceProduct(product({ slug: 'renamed-original', name: 'Updated name', description: '', customFields: { realm: 'demons', legacyId: original.id, slogan: 'Updated slogan', frontCutout: '/assets/replacement.png' } }), [original]);
  assert.equal(mapped?.title, 'Updated name'); assert.equal(mapped?.id, 'renamed-original');
  assert.equal(mapped?.description, ''); assert.equal(mapped?.slogan, 'Updated slogan'); assert.equal(mapped?.realm, 'demons');
  assert.equal(mapped?.frontCutout, '/legacy/assets/cutouts/angels-original-front.webp');
});
test('disabled and unassigned-realm products never become published fallback products', () => {
  assert.equal(mapCommerceProduct(product({ enabled: false, slug: original.id }), [original]), null);
  assert.equal(mapCommerceProduct(product({ customFields: { realm: 'other' } }), [original]), null);
  assert.equal(mapCommerceProduct(product({ customFields: null }), [original]), null);
  assert.equal(mapCommerceProduct(product({ slug: '../admin' }), [original]), null);
  assert.equal(offlineProduct(original).commerce, null);
});
test('unsafe custom media falls back to native asset; absent media stays honestly empty', () => {
  const mapped = mapCommerceProduct(product({ customFields: { realm: 'angels', frontCutout: 'https://unapproved.example/pixel.png' } }), []);
  assert.equal(mapped?.frontCutout, 'http://127.0.0.1:3001/assets/preview/new-piece.webp');
  assert.equal(mapCommerceProduct(product({ featuredAsset: null }), [])?.frontCutout, null);
  assert.equal(orderProductImage({ slug: 'new-piece', name: 'New piece' }, { preview: 'http://127.0.0.1:3001/assets/new.webp' }, []), 'http://127.0.0.1:3001/assets/new.webp');
});
test('media allowlist refuses external protocols, credentials, private paths and encoded traversal', () => {
  for (const value of ['javascript:alert(1)', 'data:image/svg+xml,test', '//evil.example/a.png', 'https://evil.example/a.png', 'http://127.0.0.1:3001/admin-api', 'http://user:password@127.0.0.1:3001/assets/a.png', '/assets/../private/key', '/assets/%252e%252e/private/key', 'assets/..\\private/key']) assert.equal(publicMediaUrl(value), null, value);
  assert.equal(publicMediaUrl('assets/cutouts/a.webp'), '/legacy/assets/cutouts/a.webp');
  assert.equal(publicMediaUrl('/assets/preview/a.webp'), 'http://127.0.0.1:3001/assets/preview/a.webp');
  assert.equal(publicMediaUrl('http://localhost:3001/assets/preview/a.webp?preset=small'), 'http://localhost:3001/assets/preview/a.webp?preset=small');
  assert.equal(publicMediaUrl('/legacy/assets/cutouts/a.webp'), '/legacy/assets/cutouts/a.webp');
});
test('rich text is converted to plain content without executing HTML', () => {
  assert.equal(plainDescription('<script>alert(1)</script><p>Light &amp; shadow &#x2728;</p>'), 'Light & shadow ✨');
});
