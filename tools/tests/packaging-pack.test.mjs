import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';
import path from 'node:path';
import sharp from 'sharp';
import { root } from '../local-config.mjs';
import { findViolations } from '../../apps/storefront/src/content/copy-rules.ts';

/*
 * Packaging identity pack (website spec item #36): docs/brand/packaging-identity-pack.md and the true-size
 * SVG templates in assets/brand/packaging/. These tests keep the pack consistent with the traced mark, the
 * design tokens, the catalogue overlay (pairs.json) and the storefront copy rules.
 */

const packDir = path.join(root, 'assets/brand/packaging');
const guidePath = path.join(root, 'docs/brand/packaging-identity-pack.md');
const SVG_FILES = ['hang-tag.svg', 'hang-tag-demons.svg', 'box-label.svg', 'insert-card.svg'];
const MARK_IDS = ['angel-wing', 'dagger', 'demon-wing'];
const MARK_TOKENS = { 'angel-wing': '--ad-mark-angel', dagger: '--ad-mark-dagger', 'demon-wing': '--ad-mark-demon' };
const BLEED = 3;
const MARK_W = 594;
const MARK_H = 430;
const DROP_SEPARATOR = '·';

/* ---------------------------------------------------------------- a small strict XML parser */

const WHITESPACE = new Set([' ', '\t', '\n', '\r']);
const isNameStart = ch => (ch >= 'A' && ch <= 'Z') || (ch >= 'a' && ch <= 'z') || ch === '_' || ch === ':';
const isNameChar = ch => isNameStart(ch) || (ch >= '0' && ch <= '9') || ch === '-' || ch === '.';
const ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };

/** Parses a document into { name, attrs, children, text } nodes, or throws if it is not well-formed. */
function parseXml(source) {
  let pos = 0;
  const fail = message => {
    const line = source.slice(0, pos).split('\n').length;
    throw new Error(`XML is not well-formed (line ${line}): ${message}`);
  };
  const skipWhitespace = () => { while (pos < source.length && WHITESPACE.has(source[pos])) pos++; };
  const readName = () => {
    const start = pos;
    if (pos >= source.length || !isNameStart(source[pos])) fail('a name was expected');
    while (pos < source.length && isNameChar(source[pos])) pos++;
    return source.slice(start, pos);
  };
  const decode = raw => {
    if (!raw.includes('&')) return raw;
    let out = '';
    let at = 0;
    while (at < raw.length) {
      const amp = raw.indexOf('&', at);
      if (amp < 0) { out += raw.slice(at); break; }
      out += raw.slice(at, amp);
      const semi = raw.indexOf(';', amp);
      if (semi < 0) fail('unterminated entity reference');
      const name = raw.slice(amp + 1, semi);
      if (Object.hasOwn(ENTITIES, name)) out += ENTITIES[name];
      else if (name[0] === '#') {
        const code = name[1] === 'x' ? Number(`0x${name.slice(2)}`) : Number(name.slice(1));
        if (!Number.isInteger(code) || code <= 0 || code > 0x10ffff) fail(`bad character reference &${name};`);
        out += String.fromCodePoint(code);
      } else fail(`unknown entity &${name};`);
      at = semi + 1;
    }
    return out;
  };
  const skipComment = () => {
    const end = source.indexOf('-->', pos + 4);
    if (end < 0) fail('unterminated comment');
    if (source.slice(pos + 4, end).includes('--')) fail('"--" inside a comment');
    pos = end + 3;
  };

  function parseElement() {
    if (source[pos] !== '<') fail('"<" was expected');
    pos++;
    const node = { name: readName(), attrs: {}, children: [], text: '' };
    for (;;) {
      const before = pos;
      skipWhitespace();
      if (source.startsWith('/>', pos)) { pos += 2; return node; }
      if (source[pos] === '>') { pos++; break; }
      if (pos >= source.length) fail(`unterminated start tag <${node.name}>`);
      if (pos === before) fail('whitespace is required between attributes');
      const attr = readName();
      skipWhitespace();
      if (source[pos] !== '=') fail(`"=" expected after attribute ${attr}`);
      pos++;
      skipWhitespace();
      const quote = source[pos];
      if (quote !== '"' && quote !== "'") fail(`attribute ${attr} must have a quoted value`);
      pos++;
      const end = source.indexOf(quote, pos);
      if (end < 0) fail(`unterminated value for attribute ${attr}`);
      const raw = source.slice(pos, end);
      if (raw.includes('<')) fail(`"<" in the value of attribute ${attr}`);
      pos = end + 1;
      if (Object.hasOwn(node.attrs, attr)) fail(`duplicate attribute ${attr}`);
      node.attrs[attr] = decode(raw);
    }
    for (;;) {
      if (pos >= source.length) fail(`<${node.name}> is never closed`);
      if (source.startsWith('</', pos)) {
        pos += 2;
        const closing = readName();
        if (closing !== node.name) fail(`</${closing}> closes <${node.name}>`);
        skipWhitespace();
        if (source[pos] !== '>') fail('">" was expected');
        pos++;
        return node;
      }
      if (source.startsWith('<!--', pos)) skipComment();
      else if (source.startsWith('<![CDATA[', pos)) {
        const end = source.indexOf(']]>', pos);
        if (end < 0) fail('unterminated CDATA section');
        node.text += source.slice(pos + 9, end);
        pos = end + 3;
      } else if (source[pos] === '<') node.children.push(parseElement());
      else {
        const next = source.indexOf('<', pos);
        const stop = next < 0 ? source.length : next;
        node.text += decode(source.slice(pos, stop));
        pos = stop;
      }
    }
  }

  if (source.charCodeAt(0) === 0xfeff) pos = 1;
  if (source.startsWith('<?xml', pos)) {
    const end = source.indexOf('?>', pos);
    if (end < 0) fail('unterminated XML declaration');
    pos = end + 2;
  }
  for (;;) {
    skipWhitespace();
    if (source.startsWith('<!--', pos)) skipComment();
    else break;
  }
  if (pos >= source.length) fail('there is no root element');
  const rootNode = parseElement();
  for (;;) {
    skipWhitespace();
    if (source.startsWith('<!--', pos)) skipComment();
    else break;
  }
  if (pos < source.length) fail('content after the root element');
  checkNamespaces(rootNode, new Set(['xml', 'xmlns']));
  return rootNode;
}

/** Every prefix used on an element or attribute must be declared with xmlns:prefix on it or an ancestor. */
function checkNamespaces(node, inherited) {
  const scope = new Set(inherited);
  for (const attr of Object.keys(node.attrs)) if (attr.startsWith('xmlns:')) scope.add(attr.slice(6));
  const prefixes = [node.name, ...Object.keys(node.attrs)].filter(name => name.includes(':')).map(name => name.split(':')[0]);
  for (const prefix of prefixes) if (!scope.has(prefix)) throw new Error(`XML namespace prefix "${prefix}" is not declared (on <${node.name}>)`);
  for (const child of node.children) checkNamespaces(child, scope);
}

function walk(node, visit, ancestors = []) {
  visit(node, ancestors);
  for (const child of node.children) walk(child, visit, [...ancestors, node]);
}

function collect(node, predicate) {
  const found = [];
  walk(node, (current, ancestors) => { if (predicate(current, ancestors)) found.push({ node: current, ancestors }); });
  return found;
}

const byId = (tree, id) => collect(tree, node => node.attrs.id === id)[0]?.node;
const insideGroup = (ancestors, id) => ancestors.some(ancestor => ancestor.attrs.id === id);

/* ---------------------------------------------------------------- tokens, colours and data */

function parseTokens(css) {
  const sides = {};
  for (const side of ['both', 'angels', 'demons']) {
    const start = css.indexOf(`[data-side='${side}']`);
    assert.ok(start >= 0, `tokens.css has a ${side} block`);
    const open = css.indexOf('{', start);
    const close = css.indexOf('}', open);
    const vars = {};
    for (const declaration of css.slice(open + 1, close).split(';')) {
      const colon = declaration.indexOf(':');
      if (colon < 0) continue;
      const name = declaration.slice(0, colon).trim();
      if (name.startsWith('--')) vars[name] = declaration.slice(colon + 1).trim();
    }
    sides[side] = vars;
  }
  return sides;
}

const HEX_DIGITS = '0123456789abcdefABCDEF';
const isHexDigit = ch => ch !== undefined && ch.length === 1 && HEX_DIGITS.includes(ch);
const isHex = value => value.length === 7 && value[0] === '#' && [...value.slice(1)].every(isHexDigit);

function hexToRgb(hex) {
  return [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16));
}

const rgbToHex = rgb => `#${rgb.map(v => Math.round(v).toString(16).padStart(2, '0')).join('')}`;

/** A token value (hex, or "rgb(r g b / a)") as a solid hex, flattened over `backdrop` when it has alpha. */
function solid(value, backdrop) {
  if (isHex(value)) return value.toLowerCase();
  assert.ok(value.startsWith('rgb(') && value.endsWith(')'), `unsupported colour ${value}`);
  const parts = value.slice(4, -1).replace('/', ' ').split(' ').filter(Boolean).map(Number);
  const [r, g, b, alpha = 1] = parts;
  const under = hexToRgb(backdrop);
  return rgbToHex([r, g, b].map((v, i) => v * alpha + under[i] * (1 - alpha)));
}

/** Every #rrggbb in a text, lower-cased. */
function hexesIn(text) {
  const found = new Set();
  for (let at = text.indexOf('#'); at >= 0; at = text.indexOf('#', at + 1)) {
    const candidate = text.slice(at, at + 7);
    if (isHex(candidate) && !isHexDigit(text[at + 7])) found.add(candidate.toLowerCase());
  }
  return found;
}

function luminance(hex) {
  const [r, g, b] = hexToRgb(hex).map(v => { const c = v / 255; return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

const readText = file => readFile(file, 'utf8');
const loadSvg = async name => { const source = await readText(path.join(packDir, name)); return { source, tree: parseXml(source) }; };

async function loadFacts() {
  const tokens = parseTokens(await readText(path.join(root, 'apps/storefront/src/styles/tokens.css')));
  const pairs = JSON.parse(await readText(path.join(root, 'packages/catalog/pairs.json')));
  const markSource = parseXml(await readText(path.join(root, 'apps/storefront/public/brand/mark-split.svg')));
  const markPaths = Object.fromEntries(collect(markSource, node => node.name === 'path').map(({ node }) => [node.attrs.id, node.attrs.d]));
  return { tokens, pairs, markPaths };
}

/** Palette expected per template, derived from tokens.css: stock colour and the three mark fills. */
function expectedPalette(file, tokens) {
  const mark = (side, overrides = {}) => {
    const t = tokens[side];
    return {
      stock: solid(t['--ad-bg']),
      fills: {
        'angel-wing': solid(t['--ad-mark-angel'], t['--ad-bg']),
        dagger: solid(t['--ad-mark-dagger'], t['--ad-bg']),
        'demon-wing': solid(t['--ad-mark-demon'], t['--ad-bg']),
        ...overrides,
      },
    };
  };
  if (file === 'hang-tag.svg') return mark('angels');
  if (file === 'hang-tag-demons.svg') return mark('demons');
  if (file === 'box-label.svg') return mark('both');
  if (file === 'insert-card.svg') return mark('both', { dagger: solid(tokens.both['--ad-accent']) }); // two-colour: ivory wings, gold dagger
  throw new Error(`no expected palette for ${file}`);
}

/** Every colour the pack is allowed to use: the tokens, plus the mark tints flattened over their stock. */
function allowedColours(tokens) {
  const allowed = new Set();
  for (const vars of Object.values(tokens)) {
    for (const value of Object.values(vars)) if (isHex(value)) allowed.add(value.toLowerCase());
  }
  for (const side of ['angels', 'demons']) {
    for (const name of Object.values(MARK_TOKENS)) allowed.add(solid(tokens[side][name], tokens[side]['--ad-bg']));
  }
  return allowed;
}

/** Face geometry read from the guide rectangles. */
function rectsIn(tree, groupId) {
  const group = byId(tree, groupId);
  assert.ok(group, `group ${groupId} exists`);
  return collect(group, node => node.name === 'rect').map(({ node }) => ({
    x: Number(node.attrs.x), y: Number(node.attrs.y), w: Number(node.attrs.width), h: Number(node.attrs.height),
  }));
}

function trimSizes(tree) {
  return rectsIn(tree, 'guide-trim').map(rect => `${rect.w} × ${rect.h} mm`);
}

const near = (a, b, tolerance = 0.001) => Math.abs(a - b) <= tolerance;

/* ---------------------------------------------------------------- tests */

test('the XML checker accepts well-formed input and rejects malformed input', () => {
  assert.equal(parseXml('<?xml version="1.0"?><a x="1">&amp;&#169;<!-- c --><b/></a>').children.length, 1);
  assert.equal(parseXml('<a>&amp;&#169;</a>').text, '&©');
  const broken = [
    '', '<a', '<a><b></a>', '<a x=1/>', '<a x="1" x="2"/>', '<a>&bogus;</a>', '<a/><b/>', '<a x="<"/>',
    '<a:b xmlns:c="u"/>', '<a><!-- bad -- comment --></a>', '<a x="1"y="2"/>', '<a>text',
  ];
  for (const source of broken) assert.throws(() => parseXml(source), /XML/, `rejects ${JSON.stringify(source)}`);
});

test('the pack folder holds exactly the documented SVG templates', async () => {
  const files = (await readdir(packDir)).sort();
  assert.deepEqual(files.filter(name => name.endsWith('.svg')), [...SVG_FILES].sort());
  assert.ok(files.includes('README.md'), 'the folder README exists');
});

test('every template is well-formed XML with an svg root, a title and a description', async () => {
  for (const name of SVG_FILES) {
    const { tree } = await loadSvg(name);
    assert.equal(tree.name, 'svg', `${name} root`);
    assert.equal(tree.attrs.xmlns, 'http://www.w3.org/2000/svg', `${name} namespace`);
    const ids = collect(tree, node => 'id' in node.attrs).map(({ node }) => node.attrs.id);
    assert.equal(new Set(ids).size, ids.length, `${name} has unique ids`);
    for (const tag of ['title', 'desc']) {
      const element = tree.children.find(child => child.name === tag);
      assert.ok(element && element.text.trim().length > 10, `${name} has a ${tag}`);
    }
  }
});

test('every template is drawn at true size: a millimetre viewBox that matches width and height', async () => {
  for (const name of SVG_FILES) {
    const { tree } = await loadSvg(name);
    const viewBox = tree.attrs.viewBox.split(' ').filter(Boolean).map(Number);
    assert.equal(viewBox.length, 4, `${name} viewBox has four numbers`);
    assert.deepEqual(viewBox.slice(0, 2), [0, 0], `${name} viewBox starts at the origin`);
    for (const [attr, index] of [['width', 2], ['height', 3]]) {
      const value = tree.attrs[attr];
      assert.ok(value.endsWith('mm'), `${name} ${attr} is in mm (${value})`);
      assert.ok(near(Number(value.slice(0, -2)), viewBox[index]), `${name} ${attr} equals the viewBox ${attr}`);
    }
  }
});

test('the brand mark is the traced vector: same path data, the three ids, explicit token colours', async () => {
  const { tokens, markPaths } = await loadFacts();
  assert.deepEqual(Object.keys(markPaths), MARK_IDS, 'the source mark has the three ids');
  for (const name of SVG_FILES) {
    const { source, tree } = await loadSvg(name);
    assert.ok(!source.includes('currentColor') && !source.includes('var(--'), `${name} is standalone: no CSS variables or currentColor`);
    const group = byId(tree, 'mark');
    assert.ok(group, `${name} has a mark group`);
    const paths = group.children.filter(child => child.name === 'path');
    assert.deepEqual(paths.map(p => p.attrs.id), MARK_IDS, `${name} mark paths and order`);
    for (const id of MARK_IDS) assert.equal(collect(tree, node => node.attrs.id === id).length, 1, `${name} has exactly one ${id}`);
    const palette = expectedPalette(name, tokens);
    for (const path of paths) {
      assert.equal(path.attrs.d, markPaths[path.attrs.id], `${name} ${path.attrs.id} path data is the traced path`);
      assert.equal(path.attrs.fill, palette.fills[path.attrs.id], `${name} ${path.attrs.id} fill comes from the tokens`);
      assert.equal(path.attrs['data-token'], MARK_TOKENS[path.attrs.id], `${name} ${path.attrs.id} names its token`);
    }
    assert.equal(group.attrs['fill-rule'], 'evenodd', `${name} mark keeps the even-odd fill rule`);
  }
});

test('each template has bleed and safe-zone guides in a separate, toggleable group, and the geometry is consistent', async () => {
  for (const name of SVG_FILES) {
    const { tree } = await loadSvg(name);
    const guides = byId(tree, 'guides');
    assert.ok(guides, `${name} has a guides group`);
    assert.equal(tree.children.at(-1), guides, `${name} guides group sits on top of the artwork`);
    assert.equal(guides.attrs['inkscape:groupmode'], 'layer', `${name} guides are an Inkscape layer`);
    const inGuides = id => collect(guides, node => node.attrs.id === id).length === 1;
    for (const id of ['guide-bleed', 'guide-trim', 'guide-safe']) assert.ok(inGuides(id), `${name} has ${id} inside guides`);
    assert.equal(collect(guides, node => node.attrs.id === 'mark').length, 0, `${name} mark is not inside the guides`);

    const bleeds = rectsIn(tree, 'guide-bleed');
    const trims = rectsIn(tree, 'guide-trim');
    const safes = rectsIn(tree, 'guide-safe');
    const stocks = collect(tree, node => (node.attrs.id ?? '').endsWith('-stock')).map(({ node }) => ({
      x: Number(node.attrs.x), y: Number(node.attrs.y), w: Number(node.attrs.width), h: Number(node.attrs.height),
    }));
    assert.ok(bleeds.length >= 1, `${name} has at least one face`);
    assert.equal(trims.length, bleeds.length, `${name} one trim per face`);
    assert.equal(safes.length, bleeds.length, `${name} one safe zone per face`);
    assert.equal(stocks.length, bleeds.length, `${name} one stock rectangle per face`);
    bleeds.forEach((bleed, i) => {
      const trim = trims[i];
      const safe = safes[i];
      assert.ok(near(trim.x - bleed.x, BLEED) && near(trim.y - bleed.y, BLEED) && near(bleed.w - trim.w, 2 * BLEED) && near(bleed.h - trim.h, 2 * BLEED), `${name} face ${i + 1}: bleed is ${BLEED} mm outside trim`);
      const inset = safe.x - trim.x;
      assert.ok(inset >= 3, `${name} face ${i + 1}: safe zone is at least 3 mm inside trim`);
      assert.ok(near(safe.y - trim.y, inset) && near(trim.w - safe.w, 2 * inset) && near(trim.h - safe.h, 2 * inset), `${name} face ${i + 1}: safe zone is even on all sides`);
      assert.deepEqual(stocks[i], bleed, `${name} face ${i + 1}: artwork stock reaches the bleed edge`);
    });
  }
});

test('the mark sits inside a safe zone and the template text is large enough', async () => {
  const { tokens } = await loadFacts();
  for (const name of SVG_FILES) {
    const { tree } = await loadSvg(name);
    const group = byId(tree, 'mark');
    const transform = group.attrs.transform;
    const translate = transform.slice(transform.indexOf('translate(') + 10, transform.indexOf(')')).split(' ').map(Number);
    const scale = Number(transform.slice(transform.indexOf('scale(') + 6, transform.lastIndexOf(')')));
    assert.ok(translate.length === 2 && scale > 0, `${name} mark transform is translate + scale`);
    const box = { x: translate[0], y: translate[1], w: MARK_W * scale, h: MARK_H * scale };
    assert.ok(box.w >= 20, `${name} mark is at least the 20 mm minimum for the full mark (${box.w.toFixed(1)} mm)`);
    const safe = rectsIn(tree, 'guide-safe').find(rect => box.x >= rect.x && box.y >= rect.y && box.x + box.w <= rect.x + rect.w && box.y + box.h <= rect.y + rect.h);
    assert.ok(safe, `${name} mark lies inside a safe zone`);

    const stock = expectedPalette(name, tokens).stock;
    const minimum = luminance(stock) < 0.1 ? 6.5 : 5.5; // pt: light text on dark stock needs more weight and size
    const texts = collect(tree, (node, ancestors) => node.name === 'text' && !insideGroup(ancestors, 'guides'));
    assert.ok(texts.length >= 8, `${name} has its placeholder text`);
    for (const { node } of texts) {
      const sizePt = Number(node.attrs['font-size']) / 0.3528;
      assert.ok(sizePt >= minimum - 0.1, `${name} "${node.text}" is ${sizePt.toFixed(1)} pt, below the ${minimum} pt minimum`);
      assert.ok(isHex(node.attrs.fill), `${name} "${node.text}" has an explicit colour`);
    }
  }
});

test('fonts are declared with sensible fallbacks: Cormorant Garamond for display, DM Sans for text', async () => {
  for (const name of SVG_FILES) {
    const { tree } = await loadSvg(name);
    const texts = collect(tree, (node, ancestors) => node.name === 'text' && !insideGroup(ancestors, 'guides'));
    for (const { node } of texts) {
      const family = node.attrs['font-family'];
      assert.ok(family, `${name} "${node.text}" declares a font-family`);
      const stack = family.split(',').map(part => part.trim().replace(/'/g, ''));
      if (stack[0] === 'Cormorant Garamond') {
        assert.deepEqual(stack.slice(1), ['Cormorant', 'Georgia', 'Times New Roman', 'serif'], `${name} serif fallbacks`);
        assert.ok(['400', '500'].includes(node.attrs['font-weight']), `${name} uses a bundled Cormorant weight`);
      } else {
        assert.equal(stack[0], 'DM Sans', `${name} "${node.text}" uses DM Sans or Cormorant Garamond`);
        assert.deepEqual(stack.slice(1), ['DM', 'system-ui', 'Segoe UI', 'Arial', 'sans-serif'], `${name} sans fallbacks`);
        assert.ok(['400', '500'].includes(node.attrs['font-weight']), `${name} uses a bundled DM Sans weight`);
      }
    }
  }
});

test('colours in the templates and the guide are token colours or documented flattened mark tints', async () => {
  const { tokens } = await loadFacts();
  const allowed = allowedColours(tokens);
  const guide = await readText(guidePath);
  const guideHexes = hexesIn(guide);
  for (const hex of guideHexes) assert.ok(allowed.has(hex), `guide colour ${hex} is a token or a flattened tint`);
  for (const tint of [solid(tokens.angels['--ad-mark-demon'], tokens.angels['--ad-bg']), solid(tokens.demons['--ad-mark-angel'], tokens.demons['--ad-bg'])]) {
    assert.ok(guideHexes.has(tint), `the guide documents the flattened mark tint ${tint}`);
  }
  for (const name of SVG_FILES) {
    const { tree } = await loadSvg(name);
    const used = new Set();
    walk(tree, (node, ancestors) => {
      if (insideGroup(ancestors, 'guides') || node.attrs.id === 'guides') return;
      for (const attr of ['fill', 'stroke']) if (node.attrs[attr] && node.attrs[attr] !== 'none') used.add(node.attrs[attr].toLowerCase());
    });
    assert.ok(used.size >= 4, `${name} uses several colours`);
    for (const colour of used) {
      assert.ok(isHex(colour) && allowed.has(colour), `${name} uses ${colour}, which is not a token colour`);
      assert.ok(guideHexes.has(colour), `${name} colour ${colour} is listed in the guide's swatch tables`);
    }
  }
});

test('the template text matches pairs.json: side, display name, drop, pair and counterpart', async () => {
  const { pairs } = await loadFacts();
  const pad = number => String(number).padStart(2, '0');
  for (const name of SVG_FILES) {
    const { tree } = await loadSvg(name);
    const text = id => {
      const node = collect(tree, current => current.name === 'text' && current.attrs.id === id)[0]?.node;
      assert.ok(node, `${name} has text ${id}`);
      return node.text;
    };
    const piece = Object.entries(pairs.pieces).find(([, value]) => value.displayName === text('piece-name'));
    assert.ok(piece, `${name}: "${text('piece-name')}" is a display name in pairs.json`);
    const [pieceId, pieceData] = piece;
    const [pairKey, pair] = Object.entries(pairs.pairs).find(([, value]) => value.angel === pieceId || value.demon === pieceId);
    const side = pair.angel === pieceId ? 'angels' : 'demons';
    const other = side === 'angels' ? pair.demon : pair.angel;
    const drop = pairs.drops.find(candidate => candidate.pairs.includes(pairKey));
    assert.equal(text('piece-side'), side.toUpperCase(), `${name} side`);
    assert.equal(text('piece-drop'), `Drop ${pad(drop.number)} ${DROP_SEPARATOR} ${drop.name}`, `${name} drop line`);
    assert.equal(text('piece-pair'), `Pair: ${pair.name}`, `${name} pair line`);
    assert.ok(other, `${name} sample piece has a counterpart`);
    assert.equal(text('piece-counterpart'), `Its other side: ${pairs.pieces[other].displayName}`, `${name} counterpart line`);
    if (name === 'insert-card.svg') {
      assert.equal(text('pair-idea'), pair.idea, 'the card shows the pair idea');
      assert.equal(text('counterpart-line'), pairs.pieces[other].shortLine, 'the card shows the counterpart short line');
    }
    assert.ok(pieceData.displayName.length > 0);
  }
  // The hang tag exists for both sides, in matching stock colours.
  const angels = (await loadSvg('hang-tag.svg')).tree;
  const demons = (await loadSvg('hang-tag-demons.svg')).tree;
  const sideOf = tree => collect(tree, current => current.attrs.id === 'piece-side')[0].node.text;
  assert.deepEqual([sideOf(angels), sideOf(demons)], ['ANGELS', 'DEMONS']);
});

test('the guide names every current piece, pair and drop, with the naming format used on the templates', async () => {
  const { pairs } = await loadFacts();
  const guide = await readText(guidePath);
  for (const [id, piece] of Object.entries(pairs.pieces)) assert.ok(guide.includes(piece.displayName), `the guide lists ${id}'s display name "${piece.displayName}"`);
  for (const pair of Object.values(pairs.pairs)) assert.ok(guide.includes(`| ${pair.name} |`), `the guide lists the pair ${pair.name}`);
  for (const drop of pairs.drops) {
    const label = `Drop ${String(drop.number).padStart(2, '0')} ${DROP_SEPARATOR} ${drop.name}`;
    assert.ok(guide.includes(label), `the guide lists ${label}`);
  }
  assert.ok(guide.includes('Its other side:'), 'the guide specifies the counterpart wording');
  for (const heading of ['## 3. The mark', '## 4. Colour', '## 5. Type', '## 6. Pair and drop naming', '## 7. The packaging set', '## 8. Copy', '## 9. Checklist', '10.3 To confirm']) {
    assert.ok(guide.includes(heading), `the guide has the section "${heading}"`);
  }
  assert.ok(/Pantone/.test(guide) && /CMYK/.test(guide) && /confirmed by the printer/.test(guide), 'the guide leaves Pantone and CMYK to the printer');
  assert.ok(guide.includes('Proposal') && guide.includes('Decided') && guide.includes('To confirm'), 'the guide separates decisions, proposals and open items');
});

test('the guide and the folder README mention every file and every template size', async () => {
  const guide = await readText(guidePath);
  const readme = await readText(path.join(packDir, 'README.md'));
  for (const name of [...SVG_FILES, 'README.md']) assert.ok(guide.includes(`assets/brand/packaging/${name}`), `the guide mentions assets/brand/packaging/${name}`);
  for (const file of ['docs/brand/packaging-identity-pack.md', 'tools/tests/packaging-pack.test.mjs']) assert.ok(guide.includes(file), `the guide mentions ${file}`);
  for (const name of SVG_FILES) assert.ok(readme.includes(name), `the folder README mentions ${name}`);
  assert.ok(readme.includes('docs/brand/packaging-identity-pack.md'), 'the README points to the guide');
  for (const tool of ['Inkscape', 'Illustrator', 'Figma']) assert.ok(readme.includes(tool), `the README has ${tool} notes`);
  for (const name of SVG_FILES) {
    const { tree } = await loadSvg(name);
    for (const size of trimSizes(tree)) {
      assert.ok(guide.includes(size), `the guide states the ${name} trim size ${size}`);
      assert.ok(readme.includes(size), `the README states the ${name} trim size ${size}`);
    }
  }
  assert.ok(guide.includes('3 mm bleed') || guide.includes('**3 mm bleed**'), 'the guide states the 3 mm bleed');
  assert.ok(guide.includes('4 mm safe zone'), 'the guide states the 4 mm safe zone');
});

test('no word forbidden by the storefront copy rules appears in the guide, the README or any SVG text', async () => {
  assert.ok(findViolations('a holy and sacred place').length > 0, 'the copy rules are loaded and working');
  const offenders = [];
  const check = (where, text) => {
    for (const line of text.split('\n')) {
      const violations = findViolations(line);
      if (violations.length) offenders.push(`${where}: [${violations.map(v => v.match).join(', ')}] ${line.trim().slice(0, 90)}`);
    }
  };
  check('guide', await readText(guidePath));
  check('folder README', await readText(path.join(packDir, 'README.md')));
  for (const name of SVG_FILES) {
    const { tree } = await loadSvg(name);
    walk(tree, node => {
      if (node.text.trim()) check(`${name} <${node.name}>`, node.text);
      for (const [attr, value] of Object.entries(node.attrs)) {
        if (!['d', 'transform', 'viewBox', 'points'].includes(attr)) check(`${name} ${attr}`, value);
      }
    });
  }
  assert.deepEqual(offenders, [], `Rewrite these lines:\n${offenders.join('\n')}`);
});

test('every template rasterises to a non-empty picture with the mark in its token colours', async () => {
  const { tokens } = await loadFacts();
  for (const name of SVG_FILES) {
    const { source, tree } = await loadSvg(name);
    const { data, info } = await sharp(Buffer.from(source), { density: 96 }).flatten({ background: '#ffffff' }).raw().toBuffer({ resolveWithObject: true });
    const [vbW, vbH] = tree.attrs.viewBox.split(' ').filter(Boolean).slice(2).map(Number);
    assert.ok(info.width > 300 && info.height > 300, `${name} renders at a usable size (${info.width} x ${info.height})`);
    assert.ok(Math.abs(info.width / info.height - vbW / vbH) < 0.01 * (vbW / vbH), `${name} keeps its aspect ratio`);

    const countNear = hex => {
      const [r, g, b] = hexToRgb(hex);
      let count = 0;
      for (let i = 0; i < data.length; i += info.channels) {
        if (Math.abs(data[i] - r) <= 6 && Math.abs(data[i + 1] - g) <= 6 && Math.abs(data[i + 2] - b) <= 6) count++;
      }
      return count;
    };
    const total = info.width * info.height;
    const white = countNear('#ffffff');
    assert.ok(white < total * 0.6, `${name} is not mostly blank (${white} of ${total} pixels are white margin)`);
    const palette = expectedPalette(name, tokens);
    assert.ok(countNear(palette.stock) > total * 0.15, `${name} shows its stock colour ${palette.stock}`);
    for (const id of MARK_IDS) assert.ok(countNear(palette.fills[id]) > 100, `${name} draws ${id} in ${palette.fills[id]}`);
  }
});
