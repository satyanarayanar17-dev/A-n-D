const path = require('node:path');
const { spawnSync } = require('node:child_process');

const mode = process.argv[2] || 'all';
if (!['all', 'dashboard', 'dashboard-dev'].includes(mode)) {
  throw new Error('Expected all, dashboard, or dashboard-dev.');
}
const environment = { ...process.env, AD_COMMERCE_METADATA_ONLY: '1' };
const cwd = path.resolve(__dirname, '..');

function run(packageName, entry, args) {
  const executable = path.join(path.dirname(require.resolve(`${packageName}/package.json`)), entry);
  const result = spawnSync(process.execPath, [executable, ...args], { cwd, env: environment, stdio: 'inherit' });
  if (result.error) throw result.error;
  if (result.status !== 0) process.exit(result.status ?? 1);
}

if (mode === 'all') run('typescript', 'bin/tsc', ['-p', 'tsconfig.json']);
run('vite', 'bin/vite.js', mode === 'dashboard-dev'
  ? ['--host', '127.0.0.1', '--port', '3002', '--strictPort']
  : ['build']);
