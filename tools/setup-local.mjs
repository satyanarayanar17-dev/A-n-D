import { mkdir, writeFile, access } from 'node:fs/promises';
import { randomBytes } from 'node:crypto';
import path from 'node:path';
import { root, localDirectory } from './local-config.mjs';

await mkdir(localDirectory, { recursive: true });
const secret = () => randomBytes(32).toString('hex');
const environments = {
  commerce: `# Generated local secrets. Never commit this file.\nAPP_ENV=development\nVENDURE_DISABLE_TELEMETRY=true\nDATABASE_URL=postgresql://ad_dev:${secret()}@127.0.0.1:55432/angels_demons\nSUPERADMIN_USERNAME=admin@angels-demons.local\nSUPERADMIN_PASSWORD=${secret()}\nCOOKIE_SECRET=${secret()}\nSHOP_ORIGIN=http://127.0.0.1:3000\nORIGINAL_MEDIA_ORIGIN=http://127.0.0.1:3000\nPUBLIC_API_URL=http://127.0.0.1:3001\nPORT=3001\n`,
  storefront: '# Local development storefront.\nNEXT_TELEMETRY_DISABLED=1\nCOMMERCE_API_URL=http://127.0.0.1:3001/shop-api\nNEXT_PUBLIC_SITE_URL=http://127.0.0.1:3000\n'
};
for (const [app, content] of Object.entries(environments)) {
  const destination = path.join(root, 'apps', app, '.env');
  await mkdir(path.dirname(destination), { recursive: true });
  try { await access(destination); console.log(`${app}: existing .env preserved.`); }
  catch { await writeFile(destination, content, { flag: 'wx', mode: 0o600 }); console.log(`${app}: created local .env; secret values are not printed.`); }
}
await import('./sync-assets.mjs');
console.log('Next: npm run db:start, npm run schema:init, npm run seed, then npm run dev.');
