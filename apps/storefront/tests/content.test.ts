import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { confirmedValue, facts, getFact, listFacts, outstandingFacts, type FactId } from '../src/content/facts.ts';
import { COPY_RULES, findViolations } from '../src/content/copy-rules.ts';

const root = new URL('../../../', import.meta.url);
const read = (path: string) => JSON.parse(readFileSync(new URL(path, root), 'utf8'));

test('every fact is either to be confirmed or confirmed with a value and a source', () => {
  const all = listFacts();
  assert.ok(all.length >= 25);
  for (const fact of all) {
    assert.ok(fact.label.trim() && fact.hint.trim(), `${fact.id} has a label and a hint`);
    if (fact.status === 'confirmed') assert.ok(fact.value && fact.source, `${fact.id}: a confirmed fact needs a value and a source`);
    else assert.equal(fact.value, null, `${fact.id}: a to-be-confirmed fact carries no value`);
  }
  assert.equal(new Set(all.map(fact => fact.id)).size, all.length);
});

test('facts resolve by id and report what is outstanding', () => {
  const id: FactId = 'returns.window';
  assert.equal(getFact(id).label, 'Return window');
  assert.equal(confirmedValue(id), null);
  assert.equal(outstandingFacts().length, Object.keys(facts).length, 'nothing is confirmed yet');
});

test('copy rules reject religious, devil-coded, horror, good-versus-bad and discount-led wording', () => {
  const bad = ['Heaven looks good on you', 'a divine piece', 'let your halo shine', 'a little sin', 'embrace the devil', 'wicked side', 'the rapture', 'horror night', 'good people and bad people', 'Summer SALE', '20% off today', 'a holy grail'];
  for (const text of bad) assert.ok(findViolations(text).length > 0, `"${text}" should be rejected`);
  const fine = ['Choose your side.', 'Both are you.', 'Light & shadow. Creation & chaos.', 'The side of peace, balance and purpose.', 'ANGELS', 'DEMONS', 'single', 'hello', 'shell', 'resale value', 'Enter Angels', 'passion, rebellion and power', 'Sweet Hunger', 'Cloud Nine'];
  for (const text of fine) assert.deepEqual(findViolations(text), [], `"${text}" should pass`);
  assert.ok(COPY_RULES.length >= 5);
});

test('an allowed phrase (a printed slogan) is ignored but the rest of the sentence is still checked', () => {
  assert.deepEqual(findViolations('Embrace the devil in you.', ['Embrace the devil in you.']), []);
  assert.equal(findViolations('The slogan "Embrace the devil in you." is on sale', ['Embrace the devil in you.']).map(v => v.rule).join(), 'discount');
});

test('every printed catalogue slogan is something only the allowlist can carry', () => {
  const catalog: { slogan: string }[] = read('packages/catalog/catalog.json');
  const flagged = catalog.filter(item => findViolations(item.slogan).length > 0).map(item => item.slogan);
  assert.ok(flagged.length >= 6, 'the existing artwork uses the words the site copy must avoid, so slogans stay confined to <q data-printed-slogan>');
  for (const item of catalog) assert.deepEqual(findViolations(item.slogan, [item.slogan]), []);
});
