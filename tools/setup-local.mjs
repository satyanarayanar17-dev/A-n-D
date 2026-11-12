import { mkdir, writeFile, access, readFile, appendFile } from 'node:fs/promises';
import { randomBytes } from 'node:crypto';
import path from 'node:path';
import { root, localDirectory, parseEnv } from './local-config.mjs';

await mkdir(localDirectory, { recursive: true });
const secret = () => randomBytes(32).toString('hex');

// Settings added with the checkout, payment and mail work. A new .env gets all of them; an existing .env only
// gains the names it does not define yet (existing values are never overwritten, read back or printed).
// Mock gateway keys exist only while the effective mode is razorpay-mock, so a razorpay-test .env never
// receives made-up "test keys". The commerce code default stays "simulator" when PAYMENT_MODE is absent.
function commerceDefaults(existingMode) {
  const mode = existingMode ?? 'razorpay-mock';
  return {
    PAYMENT_MODE: 'razorpay-mock',
    ...(mode === 'razorpay-mock' ? {
      RAZORPAY_KEY_ID: `rzp_test_${randomBytes(7).toString('hex')}`,
      RAZORPAY_KEY_SECRET: secret(),
      RAZORPAY_WEBHOOK_SECRET: secret(),
      RAZORPAY_API_BASE: 'http://127.0.0.1:3003/v1',
    } : {}),
    PAYMENT_HOLD_MINUTES: '15',
    FORWARD_SECRET: secret(),
    MAIL_TRANSPORT: 'local-file',
  };
}
const lines = values => Object.entries(values).map(([name, value]) => `${name}=${value}`);

const environments = {
  commerce: {
    template: () => `# Generated local secrets. Never commit this file.\nAPP_ENV=development\nVENDURE_DISABLE_TELEMETRY=true\nDATABASE_URL=postgresql://ad_dev:${secret()}@127.0.0.1:55432/angels_demons\nSUPERADMIN_USERNAME=admin@angels-demons.local\nSUPERADMIN_PASSWORD=${secret()}\nCOOKIE_SECRET=${secret()}\nSHOP_ORIGIN=http://127.0.0.1:3000\nORIGINAL_MEDIA_ORIGIN=http://127.0.0.1:3000\nPUBLIC_API_URL=http://127.0.0.1:3001\nPORT=3001\n\n# Payments (local mock gateway), mail and forwarded-client trust.\n${lines(commerceDefaults()).join('\n')}\n`,
    defaults: commerceDefaults,
  },
  storefront: {
    template: () => '# Local development storefront.\nNEXT_TELEMETRY_DISABLED=1\nCOMMERCE_API_URL=http://127.0.0.1:3001/shop-api\nNEXT_PUBLIC_SITE_URL=http://127.0.0.1:3000\n',
    defaults: () => ({}),
  },
};
for (const [app, environment] of Object.entries(environments)) {
  const destination = path.join(root, 'apps', app, '.env');
  await mkdir(path.dirname(destination), { recursive: true });
  let existing;
  try { await access(destination); existing = await readFile(destination, 'utf8'); } catch { existing = undefined; }
  if (existing === undefined) {
    await writeFile(destination, environment.template(), { flag: 'wx', mode: 0o600 });
    console.log(`${app}: created local .env; secret values are not printed.`);
    continue;
  }
  const present = parseEnv(existing);
  const additions = Object.entries(environment.defaults(present.PAYMENT_MODE)).filter(([name]) => !(name in present));
  if (!additions.length) { console.log(`${app}: existing .env preserved.`); continue; }
  const eol = existing.includes('\r\n') ? '\r\n' : '\n';
  const separator = existing.length === 0 || existing.endsWith('\n') ? '' : eol;
  await appendFile(destination, `${separator}${['# Added by setup:local; existing values were left untouched.', ...lines(Object.fromEntries(additions))].join(eol)}${eol}`);
  console.log(`${app}: existing .env preserved; appended missing keys ${additions.map(([name]) => name).join(', ')}. Values are not printed.`);
}
await import('./sync-assets.mjs');
console.log('Next: npm run db:start, npm run schema:init (fresh database) or npm run db:migrate (existing), npm run seed, then npm run dev.');
