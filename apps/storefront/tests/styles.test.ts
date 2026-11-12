import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync, readdirSync } from 'node:fs';

const src = new URL('../src/', import.meta.url);
const files = (readdirSync(src, { recursive: true }) as string[]).map(file => file.split('\\').join('/'));
const sheets = files.filter(file => file.endsWith('.css'));
const sources = files.filter(file => /\.tsx?$/.test(file)).map(file => ({ file, text: readFileSync(new URL(file, src), 'utf8') }));

test('every stylesheet is imported by the code that needs it, and no legacy global stylesheet is left', () => {
  assert.ok(sheets.length > 10, 'found the stylesheets');
  const orphans = sheets.filter(sheet => {
    const name = sheet.split('/').at(-1)!;
    return !sources.some(({ text }) => new RegExp(`import\\s+['"][^'"]*${name.replace('.', '\\.')}['"]`).test(text));
  });
  assert.deepEqual(orphans, [], 'a stylesheet nothing imports is dead weight: delete it or import it');
  for (const legacy of ['globals.css', 'shared-shell.css', 'customer-pages.css', 'eclipse.css', 'instinct.css', 'wardrobe.css', 'product-gallery.css']) {
    assert.ok(!sheets.some(sheet => sheet.endsWith(`/${legacy}`) || sheet === legacy), `${legacy} was retired with the old design`);
  }
});

test('the root layout loads only the shared design-system stylesheets, tokens first after the base', () => {
  const layout = sources.find(({ file }) => file === 'app/layout.tsx')!.text;
  const imports = [...layout.matchAll(/import\s+'([^']+\.css)'/g)].map(match => match[1]);
  assert.deepEqual(imports.slice(0, 2), ['../styles/base.css', '../styles/tokens.css']);
  assert.ok(imports.every(path => path.startsWith('../styles/')), 'no stylesheet next to the app files');
});
