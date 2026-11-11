import path from 'node:path';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';

const directory = path.dirname(fileURLToPath(import.meta.url));
const configFile = ts.readConfigFile(path.join(directory, 'tsconfig.json'), ts.sys.readFile);
const parsed = ts.parseJsonConfigFileContent(configFile.config ?? {}, ts.sys, directory);
const program = ts.createProgram({ rootNames: parsed.fileNames, options: parsed.options });
const diagnostics = [configFile.error, ...parsed.errors, ...ts.getPreEmitDiagnostics(program)].filter(Boolean);

// Vendure publishes its React implementation as its type entry point. Checking
// imports therefore also checks upstream TSX despite skipLibCheck. Record only
// these known upstream errors; never weaken our component types or ignore a new
// error category. Remove each exception after the upstream dependency fixes it.
const knownUpstream = new Map([
  ['/node_modules/@vendure/dashboard/src/lib/components/shared/customer-address-form.tsx', 2322],
  ['/node_modules/@vendure/dashboard/src/lib/components/shared/customer-selector.tsx', 2322],
  ['/node_modules/@vendure/dashboard/src/lib/framework/page/detail-page.tsx', 2322],
]);
function isKnownUpstream(diagnostic) {
  const file = diagnostic.file?.fileName.replaceAll('\\', '/') ?? '';
  if ([...knownUpstream].some(([suffix, code]) => file.endsWith(suffix) && diagnostic.code === code)) return true;
  return file.endsWith('/node_modules/@vendure/dashboard/src/lib/index.ts')
    && diagnostic.code === 2306
    && ts.flattenDiagnosticMessageText(diagnostic.messageText, '\n').includes('/lib/lib/trans.tsx');
}
const upstream = diagnostics.filter(isKnownUpstream);
const failures = diagnostics.filter(diagnostic => !isKnownUpstream(diagnostic));
const host = { getCanonicalFileName: file => file, getCurrentDirectory: () => process.cwd(), getNewLine: () => '\n' };
if (failures.length) {
  console.error(ts.formatDiagnosticsWithColorAndContext(failures, host));
  process.exitCode = 1;
} else {
  console.log('Operations extension: strict TypeScript check passed against actual Dashboard types.');
}
if (upstream.length) {
  console.warn(`Vendure dependency source: ${upstream.length} known upstream diagnostics remain (not an application-wide clean typecheck).`);
  for (const diagnostic of upstream) console.warn(`  TS${diagnostic.code}: ${path.relative(process.cwd(), diagnostic.file.fileName)}`);
}
