import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  buildPairIndex, counterpartId, dropSlugOf, liveDrops, pairSlugOf, piecesInDrop, resolveDisplayName, validateOverlay,
  type CatalogPieceRef, type PairsOverlay,
} from '../pair-index.ts';

const read = (name: string) => JSON.parse(readFileSync(new URL(`../${name}`, import.meta.url), 'utf8'));
const catalog: CatalogPieceRef[] = read('catalog.json');
const overlay: PairsOverlay = read('pairs.json');
const clone = (): PairsOverlay => structuredClone(overlay);

test('the overlay is consistent with the approved 13-piece catalogue', () => {
  assert.deepEqual(validateOverlay(overlay, catalog), []);
  assert.equal(catalog.length, 13);
  assert.equal(Object.keys(overlay.pieces).length, 13);
});

test('draft A: six complete pairs, one half-pair, four live drops', () => {
  const pairs = Object.values(overlay.pairs);
  assert.equal(pairs.filter(pair => pair.angel && pair.demon).length, 6);
  const half = Object.entries(overlay.pairs).filter(([, pair]) => !pair.angel || !pair.demon);
  assert.deepEqual(half.map(([slug]) => slug), ['fall-bloom']);
  assert.equal(overlay.pairs['fall-bloom'].angel, 'angels-bloom');
  assert.deepEqual(overlay.drops.map(drop => [drop.number, drop.slug]), [[1, 'freedom'], [2, 'identity'], [3, 'desire'], [4, 'control']]);
  const index = buildPairIndex(overlay);
  assert.equal(liveDrops(index).length, 4);
  assert.equal(dropSlugOf(index, 'angels-bloom'), 'freedom');
  assert.deepEqual(piecesInDrop(index, 'freedom'), ['angels-awakening', 'demons-rapture', 'angels-dawn-bloom', 'demons-bloom', 'angels-bloom']);
  assert.deepEqual(piecesInDrop(index, 'nope'), []);
});

test('counterparts are symmetric by construction and a half-pair has none', () => {
  const index = buildPairIndex(overlay);
  for (const item of catalog) {
    const other = counterpartId(index, item.id);
    if (item.id === 'angels-bloom') { assert.equal(other, null); continue; }
    assert.ok(other, `${item.id} has a counterpart`);
    assert.equal(counterpartId(index, other), item.id, `${item.id} <-> ${other}`);
    const here = catalog.find(piece => piece.id === item.id)!, there = catalog.find(piece => piece.id === other)!;
    assert.notEqual(here.realm, there.realm, 'a pair always crosses sides');
    assert.equal(pairSlugOf(index, item.id), pairSlugOf(index, other));
  }
  assert.equal(counterpartId(index, 'unknown'), null);
});

test('display names are non-religious replacements that keep the legacy title', () => {
  assert.deepEqual(
    Object.entries(overlay.pieces).filter(([, piece]) => piece.displayName !== piece.legacyTitle).map(([id, piece]) => [id, piece.displayName]).sort(),
    [
      ['angels-divine', 'Pearl Origin'], ['angels-halo', 'Gilded Symmetry'], ['angels-heaven', 'Cloud Nine'],
      ['demons-rapture', 'Fracture'], ['demons-sin', 'Sweet Hunger'], ['demons-tempt', 'Quiet Allure'], ['demons-wicked', 'Dark Symmetry'],
    ],
  );
});

test('the commerce name wins once staff edit it; the overlay name wins while it is the legacy title', () => {
  const index = buildPairIndex(overlay);
  assert.equal(resolveDisplayName(index, 'angels-heaven', 'Heaven Worn'), 'Cloud Nine');
  assert.equal(resolveDisplayName(index, 'angels-heaven', undefined), 'Cloud Nine');
  assert.equal(resolveDisplayName(index, 'angels-heaven', 'Cloud Nine (edited in the dashboard)'), 'Cloud Nine (edited in the dashboard)');
  assert.equal(resolveDisplayName(index, 'fixture-product', 'E2E product'), 'E2E product');
  assert.equal(resolveDisplayName(index, 'fixture-product', null), null);
});

test('validation rejects broken overlays', () => {
  const missing = clone(); delete missing.pieces['demons-fire'];
  assert.ok(validateOverlay(missing, catalog).some(problem => problem.includes('demons-fire has no overlay')));

  const wrongSide = clone(); wrongSide.pairs.inner.angel = 'demons-fire'; wrongSide.pairs.inner.demon = 'angels-light';
  assert.ok(validateOverlay(wrongSide, catalog).some(problem => problem.includes('sits in the angel slot')));

  const twice = clone(); twice.drops[1].pairs.push('inner');
  assert.ok(validateOverlay(twice, catalog).some(problem => problem.includes('belongs to 2 drops')));

  const orphan = clone(); orphan.drops[3].pairs = [];
  const orphanProblems = validateOverlay(orphan, catalog);
  assert.ok(orphanProblems.some(problem => problem.includes('has no pairs')) && orphanProblems.some(problem => problem.includes('belongs to 0 drops')));

  const legacy = clone(); legacy.pieces['angels-heaven'].legacyTitle = 'Something else';
  assert.ok(validateOverlay(legacy, catalog).some(problem => problem.includes('must equal the catalogue title')));

  const duplicateName = clone(); duplicateName.pieces['demons-sin'].displayName = 'cloud nine';
  assert.ok(validateOverlay(duplicateName, catalog).some(problem => problem.includes('duplicate display name')));

  const reused = clone(); reused.pairs.bloom.demon = 'demons-fire';
  assert.ok(validateOverlay(reused, catalog).some(problem => problem.includes('appears in 2 pairs')));

  const storyOnHalf = clone(); storyOnHalf.pairs['fall-bloom'].demonStory = 'a story for nobody';
  assert.ok(validateOverlay(storyOnHalf, catalog).some(problem => problem.includes('demonStory must be null')));

  const badSlug = clone(); badSlug.drops[0].slug = 'Freedom!';
  assert.ok(validateOverlay(badSlug, catalog).some(problem => problem.includes('must be lowercase')));
});

test('a future drop only needs data: an upcoming drop with its own pair validates', () => {
  const future = clone();
  future.pairs.next = { name: 'Next', angel: null, demon: null, idea: 'Soon.', angelStory: null, demonStory: null };
  future.drops.push({ slug: 'next', number: 5, name: 'Next', status: 'upcoming', angelLine: 'a', demonLine: 'b', idea: 'c', pairs: ['next'] });
  assert.ok(validateOverlay(future, catalog).some(problem => problem.includes('needs at least one piece')), 'an empty pair is still rejected');
  future.pairs.next.angel = 'angels-light';
  assert.ok(validateOverlay(future, catalog).some(problem => problem.includes('appears in 2 pairs')), 'a piece cannot join two pairs');
});
