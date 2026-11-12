// Lists every business fact the site still shows as "to be confirmed" (apps/storefront/src/content/facts.ts).
// Usage: npm run content:tbc            human-readable list, exit code 0
//        npm run content:tbc -- --check  exit code 1 while anything is outstanding (a launch gate)
//        npm run content:tbc -- --json   machine-readable
// Facts are shown on the pages as visible "to be confirmed" chips until a fact is flipped to `confirmed` with a `source`.
import { facts } from '../apps/storefront/src/content/facts.ts';

const entries = Object.entries(facts).map(([id, fact]) => ({ id, ...fact }));
const outstanding = entries.filter(fact => fact.status !== 'confirmed' || fact.value === null);
const unsourced = entries.filter(fact => fact.status === 'confirmed' && !fact.source);

if (process.argv.includes('--json')) {
  console.log(JSON.stringify({ total: entries.length, outstanding: outstanding.map(({ id, label, hint }) => ({ id, label, hint })), unsourced: unsourced.map(fact => fact.id) }, null, 2));
} else {
  const groups = new Map();
  for (const fact of outstanding) {
    const group = fact.id.split('.')[0];
    if (!groups.has(group)) groups.set(group, []);
    groups.get(group).push(fact);
  }
  console.log(`${outstanding.length} of ${entries.length} facts are still to be confirmed.\n`);
  for (const [group, items] of groups) {
    console.log(`${group}`);
    for (const fact of items) console.log(`  ${fact.id.padEnd(34)} ${fact.label}: ${fact.hint}`);
    console.log('');
  }
  if (unsourced.length) console.log(`Confirmed without a source (add one): ${unsourced.map(fact => fact.id).join(', ')}`);
}

if (process.argv.includes('--check') && (outstanding.length || unsourced.length)) process.exitCode = 1;
