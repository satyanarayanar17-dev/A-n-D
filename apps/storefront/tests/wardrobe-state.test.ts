import test from 'node:test';
import assert from 'node:assert/strict';
import { normalizeGarmentView, railOffsets, wrapIndex } from '../src/lib/wardrobe-state.ts';

test('the gallery accepts only its four views, and old artwork links resolve to Texture', () => {
  assert.equal(normalizeGarmentView('artwork'), 'texture');
  assert.equal(normalizeGarmentView('texture'), 'texture');
  assert.equal(normalizeGarmentView('back'), 'back');
  assert.equal(normalizeGarmentView('front'), 'front');
  assert.equal(normalizeGarmentView('invalid'), '3d');
  assert.equal(normalizeGarmentView(null, 'front'), 'front');
  assert.equal(normalizeGarmentView(undefined), '3d');
});
test('small collections never duplicate rail items and wrap correctly', () => {
  for (let count = 0; count < 12; count++) {
    const offsets = railOffsets(count, 7);
    const indexes = offsets.map(offset => wrapIndex(offset, count));
    assert.equal(new Set(indexes).size, indexes.length);
    assert.ok(offsets.length <= 7);
  }
  assert.equal(wrapIndex(-1, 3), 2);
  assert.deepEqual(railOffsets(9, 3), [-1, 0, 1]);
});
