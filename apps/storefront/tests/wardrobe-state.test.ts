import test from 'node:test';
import assert from 'node:assert/strict';
import { normalizeGarmentView, railOffsets, rememberedPiece, resolveWardrobe, wrapIndex } from '../src/lib/wardrobe-state.ts';

const products = [{ id: 'angels-heaven', realm: 'angels' as const }, { id: 'angels-new', realm: 'angels' as const }, { id: 'demons-fire', realm: 'demons' as const }];
test('direct product focus owns its realm and accepts supported view', () => {
  const state=resolveWardrobe(new URLSearchParams('realm=angels&piece=demons-fire&view=back&size=M'),products,'angels');
  assert.equal(state.realm,'demons'); assert.equal(state.focused?.id,'demons-fire'); assert.equal(state.view,'back'); assert.equal(state.size,'M');
});
test('unpublished focus and unknown view fall back to live browsing', () => {
  const state=resolveWardrobe(new URLSearchParams('piece=removed&view=evil'),products,'demons');
  assert.equal(state.realm,'demons'); assert.equal(state.focused,null); assert.equal(state.view,'front');
});
test('product focus opens in 3D and old artwork links resolve to Texture', () => {
  assert.equal(resolveWardrobe(new URLSearchParams('piece=angels-heaven'),products,'angels').view,'3d');
  assert.equal(resolveWardrobe(new URLSearchParams('piece=angels-heaven&view=artwork'),products,'angels').view,'texture');
  assert.equal(resolveWardrobe(new URLSearchParams('piece=angels-heaven&view=texture'),products,'angels').view,'texture');
  assert.equal(normalizeGarmentView('front'),'front');
  assert.equal(normalizeGarmentView('invalid'),'3d');
  assert.equal(normalizeGarmentView(null,'front'),'front');
});
test('selection accepts new commerce products and validates removed remembered products', () => {
  assert.equal(rememberedPiece(products,'angels','angels-new'),'angels-new');
  assert.equal(rememberedPiece(products,'angels','removed'),'angels-heaven');
  assert.equal(rememberedPiece([],'demons'), '');
});
test('small collections never duplicate rail items and wrap correctly', () => {
  for(let count=0;count<12;count++){const offsets=railOffsets(count,7);const indexes=offsets.map(offset=>wrapIndex(offset,count));assert.equal(new Set(indexes).size,indexes.length);assert.ok(offsets.length<=7);}
  assert.equal(wrapIndex(-1,3),2);assert.deepEqual(railOffsets(9,3),[-1,0,1]);
});
