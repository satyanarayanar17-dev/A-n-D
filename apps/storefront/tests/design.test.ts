import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync, readdirSync } from 'node:fs';
import { contrastRatio, parseColor } from '../src/lib/contrast.ts';
import { MARK_HEIGHT, MARK_IDS, MARK_VIEWBOX, MARK_WIDTH, markSource } from '../src/lib/brand.ts';

const read = (path: string) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');

function tokens(side: string): Record<string, string> {
  const css = read('src/styles/tokens.css');
  const block = css.match(new RegExp(`\\[data-side='${side}'\\]\\s*\\{([^}]*)\\}`));
  assert.ok(block, `tokens for ${side}`);
  const map: Record<string, string> = {};
  for (const [, name, value] of block[1].matchAll(/(--ad-[a-z0-9-]+):\s*([^;]+);/g)) map[name] = value.trim();
  return map;
}

test('the logo geometry in code matches the generated brand manifest', () => {
  const manifest = JSON.parse(read('public/brand/brand.json'));
  assert.equal(MARK_VIEWBOX, manifest.viewBox);
  assert.equal(`${MARK_WIDTH}`, manifest.width);
  assert.equal(`${MARK_HEIGHT}`, manifest.height);
  assert.deepEqual([...MARK_IDS], manifest.ids);
  for (const detail of ['lite', 'full'] as const) {
    const svg = read(`public${markSource(detail)}`);
    for (const id of MARK_IDS) assert.ok(svg.includes(`id="${id}"`), `${detail} mark has ${id}`);
  }
});

for (const side of ['both', 'angels', 'demons'] as const) {
  test(`${side}: text and controls pass WCAG AA contrast`, () => {
    const t = tokens(side);
    const color = (name: string) => { const c = parseColor(t[name] ?? ''); assert.ok(c, `${side} ${name} is a colour`); return c; };
    const check = (fore: string, back: string, minimum: number, what: string) => {
      const ratio = contrastRatio(color(fore), color(back));
      assert.ok(ratio >= minimum, `${side}: ${what} (${fore} on ${back}) is ${ratio.toFixed(2)}:1, needs ${minimum}:1`);
    };
    check('--ad-ink', '--ad-bg', 7, 'body text');
    check('--ad-ink', '--ad-surface', 7, 'text on cards');
    check('--ad-ink', '--ad-surface-2', 4.5, 'text on raised cards');
    check('--ad-muted', '--ad-bg', 4.5, 'secondary text');
    check('--ad-muted', '--ad-surface', 4.5, 'secondary text on cards');
    check('--ad-accent', '--ad-bg', 4.5, 'accent text');
    check('--ad-accent', '--ad-surface', 4.5, 'accent text on cards');
    check('--ad-button-ink', '--ad-button-bg', 7, 'button label');
    for (const state of ['--ad-danger', '--ad-success']) {
      check(state, '--ad-bg', 4.5, 'form state text');
      check(state, '--ad-surface', 4.5, 'form state text on cards');
      check(state, '--ad-surface-2', 4.5, 'form state text on raised cards');
    }
    // Decorative lines only need to be present; the emblem's active wing is a meaningful graphic (3:1).
    check('--ad-deco', '--ad-bg', 1.8, 'decorative accent');
    check('--ad-mark-dagger', '--ad-bg', 7, 'emblem dagger');
    if (side !== 'demons') check('--ad-mark-angel', '--ad-bg', side === 'angels' ? 3 : 7, 'emblem angel wing');
    if (side !== 'angels') check('--ad-mark-demon', '--ad-bg', side === 'demons' ? 3 : 7, 'emblem demon wing');
  });
}

test('the three sides stay visually distinct', () => {
  const bg = (side: string) => parseColor(tokens(side)['--ad-bg'])!;
  assert.ok(contrastRatio(bg('angels'), bg('demons')) > 10, 'Angels is light and Demons is dark');
  assert.ok(contrastRatio(bg('both'), bg('demons')) < 1.2, 'neutral and Demons are both dark');
});

test('stylesheets never hand-write -webkit-backdrop-filter: the CSS pipeline adds the prefix itself and drops the standard property when both are authored', () => {
  const root = new URL('../src/', import.meta.url);
  const sheets = (readdirSync(root, { recursive: true }) as string[]).filter(file => file.endsWith('.css'));
  assert.ok(sheets.length > 5, 'found the stylesheets');
  const offenders = sheets.filter(file => /-webkit-backdrop-filter/.test(readFileSync(new URL(file, root), 'utf8')));
  assert.deepEqual(offenders, [], 'write only backdrop-filter; Chrome ignores the -webkit- form and would get no blur');
});
