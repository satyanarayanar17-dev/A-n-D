import assert from 'node:assert/strict';
import test from 'node:test';
import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { buildPairIndex, type PairsOverlay } from '@angels-demons/catalog/pair-index';
import { findViolations } from '../src/content/copy-rules.ts';
import {
  LOOKBOOK_FILTERS, hasStandIns, lookDropLabel, lookPieces, looksFor, parseLookbookFilter, photoRatio, validateLookbook,
  type Look, type LookbookFile,
} from '../src/lib/lookbook.ts';

const catalogRoot = new URL('../../../packages/catalog/', import.meta.url);
const overlay: PairsOverlay = JSON.parse(readFileSync(new URL('pairs.json', catalogRoot), 'utf8'));
const catalog: { id: string; realm: string }[] = JSON.parse(readFileSync(new URL('catalog.json', catalogRoot), 'utf8'));
const index = buildPairIndex(overlay);
const lookbook: LookbookFile = JSON.parse(readFileSync(new URL('../src/content/lookbook.json', import.meta.url), 'utf8'));
const clone = (): LookbookFile => structuredClone(lookbook);
const first = (file: LookbookFile): Look => file.looks[0];

test('the lookbook file is valid: unique ids and order, real pieces, sensible images, matching sides', () => {
  assert.deepEqual(validateLookbook(lookbook, index), []);
  assert.ok(lookbook.looks.length >= 8, 'a real run of looks');
  assert.equal(new Set(lookbook.looks.map(look => look.id)).size, lookbook.looks.length, 'unique ids');
  assert.equal(new Set(lookbook.looks.map(look => look.order)).size, lookbook.looks.length, 'unique order');
});

test('every look has a standIn flag, and it is true exactly for the temporary files under /standin/', () => {
  for (const look of lookbook.looks) {
    assert.equal(typeof look.image.standIn, 'boolean', `${look.id} has a standIn flag`);
    assert.equal(look.image.standIn, look.image.src.includes('/standin/'), `${look.id}: a stand-in file is flagged, and a real photograph is not`);
  }
  // The notice and the credit for temporary images appear only while one is in use.
  assert.equal(hasStandIns(lookbook.looks), lookbook.looks.some(look => look.image.standIn));
  assert.equal(hasStandIns([]), false);
  assert.equal(hasStandIns(lookbook.looks.map(look => ({ ...look, image: { ...look.image, standIn: false } }))), false);
  assert.equal(hasStandIns(lookbook.looks.map((look, position) => ({ ...look, image: { ...look.image, standIn: position === 2 } }))), true);
});

test('every hotspot points at a catalogue piece and sits inside the image', () => {
  const slugs = new Set(catalog.map(item => item.id));
  for (const look of lookbook.looks) {
    assert.ok(look.hotspots.length >= 1, `${look.id} has a hotspot`);
    for (const spot of look.hotspots) {
      assert.ok(slugs.has(spot.product), `${look.id}: ${spot.product} is in the catalogue`);
      assert.ok(overlay.pieces[spot.product]?.displayName, `${look.id}: ${spot.product} has an overlay display name`);
      assert.ok(spot.x >= 0 && spot.x <= 100 && spot.y >= 0 && spot.y <= 100, `${look.id}: ${spot.x},${spot.y} is within 0 to 100`);
    }
  }
});

test('the stand-in images only show Cloud Nine and Inner Fire, so every stand-in hotspot points at one of them', () => {
  for (const look of lookbook.looks.filter(item => item.image.standIn)) {
    for (const spot of look.hotspots) assert.ok(['angels-heaven', 'demons-fire'].includes(spot.product), `${look.id}: ${spot.product}`);
    const realms = new Set(look.hotspots.map(spot => (spot.product.startsWith('angels') ? 'angels' : 'demons')));
    if (look.side === 'both') assert.equal(realms.size, 2, `${look.id} shows both sides`);
    else assert.deepEqual([...realms], [look.side]);
  }
});

test('every image file exists under public/ and its declared size is the real size, in a supported ratio', async () => {
  const { default: sharp } = await import('sharp');
  for (const look of lookbook.looks) {
    const url = new URL(`../public${look.image.src}`, import.meta.url);
    assert.ok(existsSync(url), `${look.image.src} exists`);
    const meta = await sharp(fileURLToPath(url)).metadata();
    assert.equal(meta.width, look.image.width, `${look.id} width`);
    assert.equal(meta.height, look.image.height, `${look.id} height`);
    assert.ok(photoRatio(look.image.width, look.image.height), `${look.id} is 4:5, 3:2, 1:1 or 16:9`);
  }
});

test('titles, captions, labels and alt text follow the copy rules and never name a legacy title', () => {
  const legacy = Object.values(overlay.pieces).filter(piece => piece.legacyTitle !== piece.displayName).map(piece => piece.legacyTitle);
  const text: string[] = [];
  for (const look of lookbook.looks) {
    text.push(look.title, look.caption, look.image.alt, ...(look.credit ? [look.credit] : []), ...look.hotspots.flatMap(spot => (spot.label ? [spot.label] : [])));
  }
  for (const value of text) {
    assert.deepEqual(findViolations(value), [], `copy rules: "${value}"`);
    for (const title of legacy) assert.ok(!value.includes(title), `"${value}" must not use the legacy title ${title}`);
  }
  for (const look of lookbook.looks) assert.ok(look.image.alt.length >= 40, `${look.id} alt text describes the picture`);
});

test('the side filter shows a side’s looks plus the looks for both sides, in editorial order', () => {
  const all = looksFor(lookbook, 'all');
  const angels = looksFor(lookbook, 'angels');
  const demons = looksFor(lookbook, 'demons');
  assert.equal(all.length, lookbook.looks.length);
  assert.ok(all.every((look, position) => position === 0 || all[position - 1].order < look.order), 'sorted by order');
  assert.ok(angels.every(look => look.side !== 'demons') && demons.every(look => look.side !== 'angels'));
  const both = lookbook.looks.filter(look => look.side === 'both');
  assert.ok(both.length >= 1);
  for (const look of both) assert.ok(angels.includes(look) && demons.includes(look), 'a both-sides look shows under every filter');
  assert.equal(angels.length + demons.length - both.length, all.length, 'every look belongs to a side or to both');
});

test('the side filter reads the query string safely', () => {
  assert.deepEqual(LOOKBOOK_FILTERS, ['all', 'angels', 'demons']);
  assert.equal(parseLookbookFilter('angels'), 'angels');
  assert.equal(parseLookbookFilter(' DEMONS '), 'demons');
  assert.equal(parseLookbookFilter(['demons', 'angels']), 'demons');
  for (const bad of [undefined, null, '', 'both', 'devils', '../etc', ['x']]) assert.equal(parseLookbookFilter(bad as string | undefined), 'all');
});

test('image ratios map to the photo-slot ratios, so hotspot percentages stay exact', () => {
  assert.equal(photoRatio(800, 1000), '4/5');
  assert.equal(photoRatio(1536, 1024), '3/2');
  assert.equal(photoRatio(1500, 1000), '3/2');
  assert.equal(photoRatio(800, 800), '1/1');
  assert.equal(photoRatio(1920, 1080), '16/9');
  assert.equal(photoRatio(1000, 1000 * 1.4), null);
  assert.equal(photoRatio(0, 10), null);
});

test('SHOP THIS LOOK lists each piece once with its overlay name, side, drop and counterpart', () => {
  const diptych = lookbook.looks.find(look => look.id === 'one-idea-two-lights')!;
  const pieces = lookPieces(diptych, index);
  assert.deepEqual(pieces.map(piece => [piece.number, piece.slug, piece.name, piece.side, piece.dropLabel, piece.counterpartName, piece.href]), [
    [1, 'angels-heaven', 'Cloud Nine', 'angels', 'Drop 03 · Desire', 'Sweet Hunger', '/products/angels-heaven'],
    [2, 'demons-fire', 'Inner Fire', 'demons', 'Drop 04 · Control', 'Inner Radiance', '/products/demons-fire'],
  ]);
  assert.equal(lookDropLabel(diptych, index), null, 'two drops: no single drop label');
  assert.equal(lookDropLabel(lookbook.looks.find(look => look.id === 'open-collar')!, index), 'Drop 03 · Desire');
  assert.ok(!JSON.stringify(pieces).includes('Heaven Worn'), 'the legacy title is never shown');
});

test('a piece worn twice in one look keeps one list entry and one number', () => {
  const look: Look = { ...first(clone()), hotspots: [
    { x: 20, y: 40, product: 'angels-heaven' }, { x: 70, y: 40, product: 'angels-heaven', label: 'second dot' }, { x: 50, y: 80, product: 'angels-awakening' },
  ] };
  const pieces = lookPieces(look, index);
  assert.deepEqual(pieces.map(piece => [piece.number, piece.slug]), [[1, 'angels-heaven'], [2, 'angels-awakening']]);
  assert.equal(pieces[0].note, undefined, 'the note comes from the first dot for that piece');
});

test('half-pairs and unknown pieces are handled: no counterpart name, and unknown products are skipped', () => {
  const look: Look = { ...first(clone()), side: 'angels', hotspots: [{ x: 10, y: 10, product: 'angels-bloom' }, { x: 20, y: 20, product: 'not-a-piece' }] };
  const pieces = lookPieces(look, index);
  assert.equal(pieces.length, 1);
  assert.equal(pieces[0].name, 'Fall & Bloom');
  assert.equal(pieces[0].counterpartName, null);
});

test('validation catches the mistakes that would break a look', () => {
  const problems = (change: (file: LookbookFile) => void) => { const file = clone(); change(file); return validateLookbook(file, index).join(' | '); };
  assert.match(problems(file => { first(file).hotspots[0].product = 'angels-nope'; }), /not a catalogue piece/);
  assert.match(problems(file => { first(file).hotspots[0].x = 101; }), /between 0 and 100/);
  assert.match(problems(file => { first(file).hotspots[0].y = -1; }), /between 0 and 100/);
  assert.match(problems(file => { first(file).image.width = 1234; }), /hotspots would not line up/);
  assert.match(problems(file => { delete (first(file).image as { standIn?: boolean }).standIn; }), /standIn must be true or false/);
  assert.match(problems(file => { first(file).id = file.looks[1].id; }), /duplicate id/);
  assert.match(problems(file => { first(file).order = file.looks[1].order; }), /order .* is used by another look/);
  assert.match(problems(file => { first(file).image.src = '/media/campaign/angels.webp'; }), /under \/media\/lookbook/);
  assert.match(problems(file => { first(file).image.alt = 'photo'; }), /real description/);
  assert.match(problems(file => { first(file).hotspots = []; }), /at least one hotspot/);
  assert.match(problems(file => { first(file).side = 'angels'; }), /may only hold angels pieces/);
  assert.match(problems(file => { file.looks[1].side = 'both'; }), /needs a piece from each/);
  assert.match(problems(file => { first(file).drop = 'nonexistent'; }), /unknown drop/);
  assert.match(problems(file => { first(file).image.focal.x = 140; }), /focal/);
  assert.equal(validateLookbook({ looks: [] }, index)[0], 'the lookbook has no looks');
});
