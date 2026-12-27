import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import ts from 'typescript';
import { findViolations, isIdentifierLike } from '../src/content/copy-rules.ts';
import { ALLOWED_PHRASES, LEGACY_COPY_EXEMPT } from '../src/content/copy-allowlist.ts';

const src = new URL('../src/', import.meta.url);
const srcPath = src.pathname.replace(/^\/([A-Za-z]:)/, '$1');
const root = new URL('../../../', import.meta.url);
const readJson = (path: string) => JSON.parse(readFileSync(new URL(path, root), 'utf8'));
const SELF = new Set(['content/copy-rules.ts', 'content/copy-allowlist.ts']);

function walk(dir: string, out: string[] = []): string[] {
  for (const name of readdirSync(dir)) {
    const full = join(dir, name);
    if (statSync(full).isDirectory()) walk(full, out);
    else if (/\.(ts|tsx)$/.test(name)) out.push(full);
  }
  return out;
}

function literals(file: string): { text: string; line: number }[] {
  const text = readFileSync(file, 'utf8');
  const source = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true, file.endsWith('x') ? ts.ScriptKind.TSX : ts.ScriptKind.TS);
  const found: { text: string; line: number }[] = [];
  const add = (node: ts.Node, value: string) => {
    const trimmed = value.replace(/\s+/g, ' ').trim();
    if (trimmed) found.push({ text: trimmed, line: source.getLineAndCharacterOfPosition(node.getStart(source)).line + 1 });
  };
  const visit = (node: ts.Node) => {
    if (ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) return; // module specifiers are not copy
    if ((ts.isTemplateExpression(node) || ts.isNoSubstitutionTemplateLiteral(node)) && /\/\*\s*glsl\s*\*\/\s*$/.test(text.slice(node.getFullStart(), node.getStart(source)))) return; // shader code: its sin() is a wave
    if (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)) add(node, node.text);
    else if (ts.isTemplateHead(node) || ts.isTemplateMiddle(node) || ts.isTemplateTail(node)) add(node, node.text);
    else if (ts.isJsxText(node)) add(node, node.text);
    ts.forEachChild(node, visit);
  };
  visit(source);
  return found;
}

function allowedPhrases(): string[] {
  const catalog: { slogan: string }[] = readJson('packages/catalog/catalog.json');
  return [...ALLOWED_PHRASES, ...catalog.map(item => item.slogan)];
}

test('no rendered string in the storefront breaks the copy rules (printed slogans excepted)', () => {
  const allowed = allowedPhrases();
  const offenders: string[] = [];
  const touched = new Set<string>();
  for (const file of walk(srcPath)) {
    const name = relative(srcPath, file).split('\\').join('/');
    if (SELF.has(name)) continue;
    const exempt = LEGACY_COPY_EXEMPT.includes(name);
    for (const { text, line } of literals(file)) {
      if (isIdentifierLike(text)) continue;
      const violations = findViolations(text, allowed);
      if (!violations.length) continue;
      touched.add(name);
      if (!exempt) offenders.push(`${name}:${line}  [${violations.map(v => v.match).join(', ')}]  "${text.slice(0, 90)}"`);
    }
  }
  if (process.env.COPY_LINT_REPORT) console.log(`FILES WITH VIOLATIONS (${touched.size}):\n${[...touched].sort().join('\n')}`);
  assert.deepEqual(offenders, [], `Rewrite these strings (the brand is not religion, evil or horror, and never discount-led):\n${offenders.join('\n')}`);
  // An exempt file that is clean or gone must leave the list, so the exemption can only shrink.
  for (const name of LEGACY_COPY_EXEMPT) assert.ok(touched.has(name), `${name} no longer needs a copy-lint exemption: remove it from LEGACY_COPY_EXEMPT`);
});

test('the pairs overlay copy follows the rules (the legacy title is the only exempt field)', () => {
  const overlay = readJson('packages/catalog/pairs.json');
  const bad: string[] = [];
  const walkJson = (value: unknown, path: string) => {
    if (typeof value === 'string') { if (!isIdentifierLike(value) && findViolations(value).length) bad.push(`${path}: ${value}`); return; }
    if (Array.isArray(value)) return value.forEach((item, i) => walkJson(item, `${path}[${i}]`));
    if (value && typeof value === 'object') for (const [key, inner] of Object.entries(value)) { if (key !== 'legacyTitle') walkJson(inner, `${path}.${key}`); }
  };
  walkJson(overlay, 'pairs.json');
  assert.deepEqual(bad, []);
});

test('the legacy title is never rendered: only data and join code may mention it', () => {
  const users = walk(srcPath).filter(file => /legacyTitle/.test(readFileSync(file, 'utf8'))).map(file => relative(srcPath, file).split('\\').join('/'));
  assert.deepEqual(users.filter(name => name.startsWith('components/') || name.startsWith('app/')), []);
});
