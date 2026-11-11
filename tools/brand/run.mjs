// Runs the logo extraction with the project venv when it exists, else the system Python.
import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '../..');
const venv = process.platform === 'win32' ? path.join(here, '.venv/Scripts/python.exe') : path.join(here, '.venv/bin/python');
const python = existsSync(venv) ? venv : process.platform === 'win32' ? 'python' : 'python3';
const result = spawnSync(python, [path.join(here, 'extract-logo.py'), ...process.argv.slice(2)], { cwd: root, stdio: 'inherit' });
if (result.error) {
  console.error(`Could not start Python (${python}). Create the venv first: see tools/brand/README.md`);
  process.exit(1);
}
process.exit(result.status ?? 1);
