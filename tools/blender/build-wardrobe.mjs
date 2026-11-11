import { spawn } from 'node:child_process';
import { access } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const root = fileURLToPath(new URL('../../', import.meta.url));
const windowsDefault = 'C:/Program Files/Blender Foundation/Blender 5.2/blender.exe';
let executable = process.env.BLENDER_BIN || (process.platform === 'win32' ? windowsDefault : 'blender');
if (path.isAbsolute(executable)) {
  try { await access(executable); } catch { throw new Error('Blender executable unavailable. Set BLENDER_BIN to your installed Blender executable.'); }
}
function run(command, args) {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, { cwd: root, stdio: 'inherit', windowsHide: true });
    child.once('error', reject);
    child.once('exit', code => code === 0 ? resolve() : reject(new Error(`${path.basename(command)} exited with code ${code}`)));
  });
}
await run(process.execPath, ['tools/blender/prepare-textures.mjs']);
await run(executable, ['--background', '--factory-startup', '--python', 'tools/blender/build-wardrobe.py', '--', ...process.argv.slice(2)]);
if (!process.argv.includes('--no-renders')) {
  await run(process.execPath, ['tools/blender/finish-renders.mjs']);
  const idsIndex = process.argv.indexOf('--ids');
  const selected = [];
  if (idsIndex >= 0) for (const value of process.argv.slice(idsIndex + 1)) { if (value.startsWith('--')) break; selected.push(value); }
  await run(process.execPath, ['tools/blender/render-texture-studies.mjs', ...(selected.length ? ['--ids', ...selected] : [])]);
}
