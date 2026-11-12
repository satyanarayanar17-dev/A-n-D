import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { buildPairIndex, type PairsOverlay } from '@angels-demons/catalog/pair-index';
import { facts, getFact } from '../src/content/facts.ts';
import { findViolations } from '../src/content/copy-rules.ts';
import { FAQ_GROUPS } from '../src/content/pages/faqs.ts';
import { HELP_HUB, RETURNS, SHIPPING } from '../src/content/pages/help.ts';
import { CREDITS } from '../src/content/pages/credits.ts';
import { PRIVACY, TERMS } from '../src/content/pages/legal.ts';
import { MATERIALS_PLAN } from '../src/content/pages/materials-plan.ts';
import { MEASUREMENTS, SIZES, SIZE_CHART, SIZE_GUIDE } from '../src/content/pages/size-guide.ts';
import { OUR_STORY } from '../src/content/pages/our-story.ts';
import { THE_SYSTEM } from '../src/content/pages/the-system.ts';
import { SIDES } from '../src/content/pages/sides.ts';
import { HELP_ANCHOR_TARGETS, forwardTarget } from '../src/lib/help-anchors.ts';
import { splitEmphasis, stripEmphasis } from '../src/lib/inline-text.ts';
import { dropViews, pairView } from '../src/lib/system-view.ts';
import { SITE_LINKS } from '../src/lib/site-map.ts';

const catalogRoot = new URL('../../../packages/catalog/', import.meta.url);
const overlay: PairsOverlay = JSON.parse(readFileSync(new URL('pairs.json', catalogRoot), 'utf8'));
const index = buildPairIndex(overlay);
const packageJson = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8')) as { dependencies: Record<string, string> };

/** Every string inside a content object, with a readable path. */
function strings(value: unknown, path = ''): { path: string; text: string }[] {
  if (typeof value === 'string') return [{ path, text: value }];
  if (Array.isArray(value)) return value.flatMap((item, position) => strings(item, `${path}[${position}]`));
  if (value && typeof value === 'object') return Object.entries(value).flatMap(([key, inner]) => strings(inner, path ? `${path}.${key}` : key));
  return [];
}

/** Routes a page may link to: the site map, plus the account and help hub that are not in the footer. */
const ROUTES = new Set([...SITE_LINKS.map(link => link.href), '/', '/help', '/account', '/credits', '/privacy', '/terms', '/track', '/lookbook']);
const routeOf = (href: string) => href.split('#')[0].split('?')[0];

test('every fact a page names exists in the registry and is still to be confirmed or properly sourced', () => {
  const named = [
    ...FAQ_GROUPS.flatMap(group => group.items.flatMap(item => item.facts ?? [])),
    ...HELP_HUB.contact.facts, ...SHIPPING.glance.items, ...SHIPPING.trouble.facts, ...RETURNS.glance.items, ...RETURNS.help.facts,
    ...PRIVACY.sections.flatMap(section => section.facts ?? []), ...TERMS.sections.flatMap(section => section.facts ?? []),
  ].map(item => item.id);
  const clauses = [...PRIVACY.sections, ...TERMS.sections].flatMap(section => section.clauses ?? []);
  assert.ok(named.length >= 30 && clauses.length >= 6);
  for (const id of [...named, ...clauses]) {
    assert.ok(id in facts, `${id} is in the facts registry`);
    const fact = getFact(id);
    assert.ok(fact.status === 'tbc' ? fact.value === null : Boolean(fact.value && fact.source), `${id} is consistent`);
  }
});

test('prose never carries a delivery time, fee, window, measurement or date: those are facts', () => {
  // The planned material figures live in materials-plan.ts and are shown only with a "Planned" marker; the word "3D" is not a figure.
  const scanned = { faqs: FAQ_GROUPS, hub: HELP_HUB, shipping: SHIPPING, returns: RETURNS, size: SIZE_GUIDE, privacy: PRIVACY, terms: TERMS, story: OUR_STORY };
  const offenders = strings(scanned).filter(entry => /\d/.test(entry.text.replace(/\b3D\b/g, ''))).map(entry => `${entry.path}: ${entry.text}`);
  assert.deepEqual(offenders, []);
});

test('the material plan is marked planned, never final, and a confirmed item names its source', () => {
  assert.ok(MATERIALS_PLAN.length >= 6);
  for (const item of MATERIALS_PLAN) {
    assert.ok(item.text.trim() && item.label.trim());
    assert.ok(item.status === 'planned' || (item.status === 'confirmed' && item.source), `${item.id} is planned or sourced`);
  }
  const text = MATERIALS_PLAN.map(item => item.text).join(' ');
  for (const wanted of [/220 and 240/, /Giza/, /overlock/i, /coverstitch/i, /rib collar/i, /3%/, /five/i]) assert.match(text, wanted);
  assert.ok(MATERIALS_PLAN.every(item => item.status === 'planned'), 'nothing in the profile has been tested yet');
});

test('the size guide shows the shop sizes and the measurement columns, and no chart until it is confirmed', () => {
  assert.deepEqual([...SIZES], ['S', 'M', 'L', 'XL', 'XXL']);
  assert.deepEqual(MEASUREMENTS.map(item => item.label), ['Chest', 'Length', 'Shoulder', 'Sleeve']);
  const confirmed = getFact('size.chart').status === 'confirmed';
  assert.equal(SIZE_CHART !== null, confirmed, 'chart data and the size.chart fact are confirmed together');
  const copy = strings(SIZE_GUIDE).map(entry => entry.text).join(' ');
  assert.ok(!/\b(cm|inch|inches)\b/i.test(copy), 'no units, so nothing reads as a measurement');
});

test('every FAQ is a real question with a short answer, unique ids and links that exist', () => {
  const ids = FAQ_GROUPS.flatMap(group => group.items.map(item => item.id));
  assert.equal(new Set(ids).size, ids.length);
  assert.equal(new Set(FAQ_GROUPS.map(group => group.id)).size, FAQ_GROUPS.length);
  assert.equal(new Set([...ids, ...FAQ_GROUPS.map(group => group.id)]).size, ids.length + FAQ_GROUPS.length, 'group and question ids never collide');
  assert.ok(ids.length >= 18);
  for (const group of FAQ_GROUPS) {
    assert.ok(group.items.length >= 2, `${group.id} has questions`);
    for (const item of group.items) {
      assert.match(item.question, /\?$/, `${item.id} is a question`);
      assert.ok(item.answer.length >= 1 && item.answer.every(paragraph => paragraph.length > 20 && paragraph.length < 420), `${item.id} has a short answer`);
      for (const link of item.links ?? []) assert.ok(ROUTES.has(routeOf(link.href)), `${item.id} links to ${link.href}`);
    }
  }
  const anchors = FAQ_GROUPS.flatMap(group => group.items.flatMap(item => (item.links ?? []).map(link => link.href))).filter(href => href.includes('#'));
  assert.ok(anchors.includes('/the-system#pairs') && anchors.includes('/help/size-guide#planned'));
});

test('policy sections have unique ids and only use facts and clauses from the registry', () => {
  for (const policy of [PRIVACY, TERMS]) {
    const ids = policy.sections.map(section => section.id);
    assert.equal(new Set(ids).size, ids.length);
    assert.ok(policy.sections.every(section => section.title.trim() && (section.paragraphs?.length || section.list?.length || section.clauses?.length)));
  }
  const privacy = PRIVACY.sections.map(section => section.id);
  for (const id of ['who', 'collect', 'cookies', 'keep', 'rights', 'changes']) assert.ok(privacy.includes(id), `privacy covers ${id}`);
  const terms = TERMS.sections.map(section => section.id);
  for (const id of ['about', 'accounts', 'orders', 'liability', 'law', 'changes']) assert.ok(terms.includes(id), `terms cover ${id}`);
  assert.ok(PRIVACY.cookies.length >= 4 && PRIVACY.cookies.every(row => row.purpose.length > 20));
});

test('credits keep the Solar icon attribution, the font licences and a credit for every shipped library', () => {
  const icons = CREDITS.items.find(item => item.id === 'icons')!;
  const text = icons.paragraphs.join(' ');
  assert.match(text, /Solar by 480 Design/);
  assert.match(text, /CC BY 4\.0/);
  const links = icons.links.map(link => link.href);
  assert.ok(links.includes('https://icon-sets.iconify.design/solar/') && links.includes('https://creativecommons.org/licenses/by/4.0/'));
  const fonts = CREDITS.items.find(item => item.id === 'fonts')!;
  assert.match(fonts.paragraphs.join(' '), /Cormorant Garamond/);
  assert.match(fonts.paragraphs.join(' '), /DM Sans/);
  assert.match(fonts.paragraphs.join(' '), /SIL Open Font License/);
  assert.ok(fonts.links.some(link => link.href.endsWith('cormorant-garamond-LICENSE.txt')) && fonts.links.some(link => link.href.endsWith('dm-sans-LICENSE.txt')));
  const credited = new Set(CREDITS.items.flatMap(item => item.packages ?? []));
  for (const name of ['three', 'gsap', 'next', 'react', 'react-dom']) if (name in packageJson.dependencies) assert.ok(credited.has(name), `${name} is credited`);
  assert.ok(CREDITS.items.some(item => item.id === 'images' && /not real/.test(item.paragraphs.join(' '))), 'the temporary images are disclosed as concept images');
});

test('old help anchors are forwarded to the page that now holds them', () => {
  assert.deepEqual({ ...HELP_ANCHOR_TARGETS }, { sizing: '/help/size-guide', delivery: '/help/shipping', payments: '/help/faqs', preview: '/the-system', credits: '/credits' });
  assert.equal(forwardTarget('#sizing'), '/help/size-guide');
  assert.equal(forwardTarget('#Delivery'), '/help/shipping');
  assert.equal(forwardTarget('payments'), '/help/faqs');
  assert.equal(forwardTarget('#preview'), '/the-system');
  assert.equal(forwardTarget('#credits'), '/credits');
  for (const other of ['', '#', '#unknown', '#constructor', '#__proto__', '#toString', null, undefined]) assert.equal(forwardTarget(other), null);
  for (const target of Object.values(HELP_ANCHOR_TARGETS)) assert.ok(ROUTES.has(target));
});

test('emphasis markers split and strip cleanly', () => {
  assert.deepEqual(splitEmphasis('Two sides. *One person.*'), [{ text: 'Two sides. ', emphasis: false }, { text: 'One person.', emphasis: true }]);
  assert.equal(stripEmphasis('What “Both are *you*” means.'), 'What “Both are you” means.');
  assert.equal(stripEmphasis('No markers here.'), 'No markers here.');
  assert.deepEqual(splitEmphasis(''), []);
});

test('The A&D System draws its drops and pairs from the overlay, with the half-pair kept honest', () => {
  const drops = dropViews(index);
  assert.deepEqual(drops.map(drop => [drop.numberLabel, drop.name, drop.angelLine, drop.demonLine]), [
    ['Drop 01', 'Freedom', 'Freedom to become', 'Freedom to break'],
    ['Drop 02', 'Identity', 'Who I am', 'Who I refuse to be'],
    ['Drop 03', 'Desire', 'What I want', 'What I should not want'],
    ['Drop 04', 'Control', 'The side I hold together', 'The side I let loose'],
  ]);
  const pairs = drops.flatMap(drop => drop.pairs);
  assert.equal(pairs.length, 7);
  assert.equal(pairs.filter(pair => pair.demon === null).length, 1);
  assert.equal(pairs.find(pair => pair.demon === null)!.angel!.name, 'Fall & Bloom');
  const legacy = Object.values(overlay.pieces).filter(piece => piece.legacyTitle !== piece.displayName).map(piece => piece.legacyTitle);
  for (const title of legacy) assert.ok(!JSON.stringify(drops).includes(title), `${title} is never exposed`);
  const appetite = pairView(index, THE_SYSTEM.pairs.example)!;
  assert.deepEqual([appetite.angel!.name, appetite.demon!.name], ['Cloud Nine', 'Sweet Hunger']);
  assert.equal(pairView(index, THE_SYSTEM.pairs.half.example)!.demon, null);
  assert.equal(pairView(index, 'nope'), null);
  assert.ok(drops.some(drop => drop.slug === OUR_STORY.pairs.exampleDrop));
});

test('the sides are described as warmth and intensity, never as good and bad, and the system names four levels', () => {
  assert.deepEqual([...SIDES.angels.words], ['Warmth', 'Balance', 'Purpose', 'Quiet confidence', 'Clarity', 'Calm strength']);
  assert.deepEqual([...SIDES.demons.words], ['Intensity', 'Rebellion', 'Freedom', 'Release', 'Creativity', 'Power']);
  assert.equal(SIDES.angels.line, 'The side of peace, balance and purpose.');
  assert.equal(SIDES.demons.line, 'The side of passion, rebellion and power.');
  assert.deepEqual(THE_SYSTEM.afterHours.levels.map(level => level.name.toUpperCase()), ['MEMBER', 'INSIDER', 'CREATOR', 'CITY HOST']);
  assert.match(THE_SYSTEM.afterHours.earlyAccess.text, /separately/);
  assert.deepEqual(THE_SYSTEM.parts.map(part => part.id), ['sides', 'pairs', 'drops', 'after-hours']);
});

test('the page copy follows the copy rules, in the data as well as in the markup', () => {
  const all = strings({ OUR_STORY, THE_SYSTEM, SIDES, FAQ_GROUPS, HELP_HUB, SHIPPING, RETURNS, SIZE_GUIDE, MATERIALS_PLAN, PRIVACY, TERMS, CREDITS });
  assert.ok(all.length > 300);
  for (const entry of all) assert.deepEqual(findViolations(stripEmphasis(entry.text)), [], `${entry.path}: ${entry.text}`);
  assert.match(OUR_STORY.closing.line, /Both are/);
  assert.ok(!/good people|bad people/i.test(JSON.stringify([OUR_STORY, THE_SYSTEM])));
});

test('Our Story keeps the founder unnamed until it is confirmed and explains all five things the brief asks for', () => {
  assert.ok(getFact('founder.name').status === 'tbc' && getFact('founder.portrait').status === 'tbc');
  const text = strings(OUR_STORY).map(entry => entry.text).join(' ');
  assert.match(text, /Both are/);
  assert.match(text, /Angels/);
  assert.match(text, /Demons/);
  assert.match(text, /counterpart/);
  assert.match(text, /where it starts|physical|community/i);
  assert.ok(OUR_STORY.founder.paragraphs.length >= 3);
});
