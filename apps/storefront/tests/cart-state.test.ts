import assert from 'node:assert/strict';
import test from 'node:test';
import { createCartCoordinator } from '../src/lib/cart-coordinator.ts';
import { availableVariantForSize, reconcileVariantSelection } from '../src/lib/buy-box-selection.ts';
import type { Variant } from '../src/lib/product-data.ts';

function variant(size: string, stockLevel = 'IN_STOCK'): Variant {
  return { id: `variant-${size}`, name: `Piece ${size}`, priceWithTax: 120000, currencyCode: 'INR', stockLevel, options: [{ code: size.toLowerCase(), name: size }] };
}

test('a slow earlier bag read cannot replace a newer drawer refresh', () => {
  const bag = createCartCoordinator();
  const earlier = bag.startRead()!;
  const newer = bag.startRead()!;
  assert.equal(bag.acceptsRead(newer), true);
  assert.equal(bag.acceptsRead(earlier), false);
});

test('a bag read started before add-to-bag stays obsolete after the mutation completes', () => {
  const bag = createCartCoordinator();
  const earlier = bag.startRead()!;
  assert.equal(bag.beginMutation(), true);
  assert.equal(bag.acceptsRead(earlier), false);
  assert.equal(bag.startRead(), null);
  bag.invalidateReads(); // The authoritative mutation snapshot has arrived.
  bag.endMutation();
  assert.equal(bag.acceptsRead(earlier), false);
  assert.equal(bag.acceptsRead(bag.startRead()!), true);
});

test('duplicate cart submissions are rejected until the pending mutation finishes', () => {
  const bag = createCartCoordinator();
  assert.equal(bag.beginMutation(), true);
  assert.equal(bag.beginMutation(), false);
  assert.equal(bag.isMutating(), true);
  bag.endMutation();
  assert.equal(bag.isMutating(), false);
  assert.equal(bag.beginMutation(), true);
});

test('server refresh preserves the shopper size instead of restoring an old URL default', () => {
  const variants = [variant('M'), variant('L')];
  assert.equal(reconcileVariantSelection(variants, 'variant-L', 'M', false), 'variant-L');
  assert.equal(reconcileVariantSelection(variants, 'variant-L', '', false), 'variant-L');
});

test('Back or Forward size changes apply only available sizes and can clear a selection', () => {
  const variants = [variant('M'), variant('L'), variant('XL', 'OUT_OF_STOCK')];
  assert.equal(reconcileVariantSelection(variants, 'variant-L', 'M', true), 'variant-M');
  assert.equal(reconcileVariantSelection(variants, 'variant-L', '', true), '');
  assert.equal(availableVariantForSize(variants, 'XL'), '');
  assert.equal(availableVariantForSize(variants, 'unknown'), '');
});

test('an unavailable or removed selected variant clears without silently substituting another size', () => {
  const variants = [variant('M'), variant('L', 'OUT_OF_STOCK')];
  assert.equal(reconcileVariantSelection(variants, 'variant-L', 'M', false), '');
  assert.equal(reconcileVariantSelection(variants, 'removed-variant', 'M', false), '');
  assert.equal(reconcileVariantSelection(variants, '', 'M', false), '');
});
