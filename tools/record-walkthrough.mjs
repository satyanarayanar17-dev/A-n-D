#!/usr/bin/env node
// Records a narrated walkthrough of the whole storefront with Playwright's screencast (video + pointer + chapter titles).
//
//   node tools/record-walkthrough.mjs                       desktop 1440x900  ->  angels-demons-walkthrough.webm
//   node tools/record-walkthrough.mjs --mobile              phone 390x844     ->  angels-demons-walkthrough-mobile.webm
//   node tools/record-walkthrough.mjs --scenes shop,checkout --out my.webm --base http://127.0.0.1:3000 --slow 1.3
//
// The full local stack must be running (storefront, API, worker, mock gateway). For a clean video use a production
// storefront (`npm run build` then `npm run start --workspace @angels-demons/storefront`): the dev server shows a
// badge and compiles pages on first visit. Every scene is isolated: one that fails is reported and skipped, so a
// video is always produced. Optional pages (those a later phase adds) are skipped until they answer 200.
import { createRequire } from 'node:module';
import { mkdirSync, writeFileSync, existsSync, renameSync, rmSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const { chromium } = createRequire(path.join(root, 'package.json'))('@playwright/test');

const args = Object.fromEntries(process.argv.slice(2).map((arg, index, all) => arg.startsWith('--') ? [arg.slice(2), all[index + 1] && !all[index + 1].startsWith('--') ? all[index + 1] : true] : []).filter(entry => entry.length));
const mobile = args.mobile === true;
const base = String(args.base || 'http://127.0.0.1:3000').replace(/\/$/, '');
const slow = Number(args.slow || 1);
const only = typeof args.scenes === 'string' ? new Set(args.scenes.split(',')) : null;
const out = path.resolve(root, typeof args.out === 'string' ? args.out : mobile ? 'angels-demons-walkthrough-mobile.webm' : 'angels-demons-walkthrough.webm');
const size = mobile ? { width: 390, height: 844 } : { width: 1440, height: 900 };

const pause = ms => new Promise(resolve => setTimeout(resolve, ms * slow));
const unique = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
const report = { startedAt: new Date().toISOString(), mode: mobile ? 'mobile' : 'desktop', base, scenes: [] };
const shared = {}; // facts carried between scenes (the order placed in checkout, for tracking)

async function exists(pathname) {
  try { return (await fetch(base + pathname, { redirect: 'manual', signal: AbortSignal.timeout(15_000) })).status < 400; } catch { return false; }
}

/** Smooth, eased scroll so the viewer can follow. */
async function scrollTo(page, y, duration = 1400) {
  await page.evaluate(([target, ms]) => new Promise(resolve => {
    const from = window.scrollY, delta = target - from, start = performance.now();
    const ease = t => t < .5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;
    const step = now => { const t = Math.min(1, (now - start) / ms); window.scrollTo(0, from + delta * ease(t)); t < 1 ? requestAnimationFrame(step) : resolve(); };
    requestAnimationFrame(step);
  }), [Math.max(0, Math.round(y)), Math.round(duration * slow)]);
}

/** Walks down the page in screens, pausing on each, then returns to the top. */
async function tour(page, { screens = 4, dwell = 1100, back = true } = {}) {
  const total = await page.evaluate(() => document.documentElement.scrollHeight - innerHeight);
  if (total <= 40) { await pause(dwell); return; }
  const count = Math.min(screens, Math.max(1, Math.ceil(total / (size.height * .85))));
  for (let i = 1; i <= count; i++) { await scrollTo(page, (total * i) / count, 1500); await pause(dwell); }
  if (back) { await scrollTo(page, 0, 1300); await pause(400); }
}

/** Moves the pointer to an element so the viewer sees where we are about to act. */
async function glide(page, locator, { click = false, steps = 30 } = {}) {
  await locator.scrollIntoViewIfNeeded();
  const box = await locator.boundingBox();
  if (box) { await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2, { steps }); await pause(350); }
  if (click) await locator.click();
}

async function type(locator, text) { await locator.click(); await locator.pressSequentially(text, { delay: 35 }); }
async function chapter(page, title, description, ms = 2300) { await page.screencast.showChapter(title, { description, duration: ms }); await pause(ms + 200); }

/** The newest development-outbox message link for an address whose path matches, read through the admin API. */
async function outboxLink(email, pathname) {
  const { readFileSync } = await import('node:fs');
  const env = Object.fromEntries(readFileSync(path.join(root, 'apps/commerce/.env'), 'utf8').split(/\r?\n/).filter(line => /^[A-Z][A-Z0-9_]*=/.test(line)).map(line => { const at = line.indexOf('='); return [line.slice(0, at), line.slice(at + 1).replace(/^['"]|['"]$/g, '')]; }));
  const call = async (query, variables, token) => {
    const response = await fetch('http://127.0.0.1:3001/admin-api', { method: 'POST', headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) }, body: JSON.stringify({ query, variables }) });
    return { json: await response.json(), token: response.headers.get('vendure-auth-token') };
  };
  const login = await call('mutation($u:String!,$p:String!){login(username:$u,password:$p){__typename}}', { u: env.SUPERADMIN_USERNAME, p: env.SUPERADMIN_PASSWORD });
  for (let attempt = 0; attempt < 15; attempt++) {
    const list = await call('{localDevelopmentMessages(take:100){recipient url createdAt}}', {}, login.token);
    const match = (list.json.data?.localDevelopmentMessages ?? []).filter(item => item.recipient === email && new URL(item.url).pathname === pathname).sort((a, b) => b.createdAt.localeCompare(a.createdAt))[0];
    if (match) return match.url;
    await new Promise(resolve => setTimeout(resolve, 1000));
  }
  return null;
}
async function tinyPhoto() {
  const sharp = createRequire(path.join(root, 'package.json'))('sharp');
  const svg = '<svg xmlns="http://www.w3.org/2000/svg" width="480" height="600"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#d8b46a"/><stop offset="1" stop-color="#6b1424"/></linearGradient></defs><rect width="480" height="600" fill="url(#g)"/></svg>';
  return sharp(Buffer.from(svg)).png().toBuffer();
}
const PASSWORD = 'Walkthrough-Only-Password-42!';
/** Runs an optional interaction; a changed page must never cost the rest of the scene. */
const soft = async step => { try { await step(); } catch (error) { console.log('   (skipped a step: ' + String(error?.message || error).split('\n')[0].slice(0, 120) + ')'); } };

const scenes = [];
const scene = (id, title, fn, { needs = [], mobileToo = true } = {}) => scenes.push({ id, title, fn, needs, mobileToo });

// ------------------------------------------------------------------------------------------------ the story, in order

scene('opening', 'Choose your side', async page => {
  await page.goto(base + '/', { waitUntil: 'load' });
  await chapter(page, 'Angels & Demons', 'A walkthrough of the whole site');
  await pause(1200);
  const angels = page.getByRole('link', { name: /enter angels/i }), demons = page.getByRole('link', { name: /enter demons/i });
  await glide(page, angels); await pause(1600);
  await glide(page, demons); await pause(1600);
  if (!mobile) { await page.mouse.move(size.width / 2, size.height / 2, { steps: 20 }); await pause(900); }
});

scene('angels', 'The Angels world', async page => {
  await page.getByRole('link', { name: /enter angels/i }).click();
  await page.waitForURL('**/angels');
  await chapter(page, 'Angels', 'The side of peace, balance and purpose');
  await tour(page, { screens: 2, dwell: 900, back: false });
  const rail = page.locator('#wardrobe.living-wardrobe');
  await rail.scrollIntoViewIfNeeded(); await pause(1500);
  for (let i = 0; i < 3; i++) { await rail.getByRole('button', { name: 'Next piece' }).click(); await pause(1500); }
  await rail.getByRole('button', { name: 'Previous piece' }).click(); await pause(1300);
  await tour(page, { screens: 3, dwell: 1000, back: false });
});

scene('demons', 'The Demons world', async page => {
  await scrollTo(page, 0, 900);
  const side = page.getByRole('navigation', { name: 'Choose a side' });
  await glide(page, side.getByRole('link', { name: 'Demons' }), { click: true });
  await page.waitForURL('**/demons');
  await chapter(page, 'Demons', 'The side of passion, rebellion and power');
  await tour(page, { screens: 2, dwell: 900, back: false });
  const rail = page.locator('#wardrobe.living-wardrobe');
  await rail.scrollIntoViewIfNeeded(); await pause(1500);
  for (let i = 0; i < 3; i++) { await rail.getByRole('button', { name: 'Next piece' }).click(); await pause(1500); }
  await tour(page, { screens: 3, dwell: 1000, back: false });
});

scene('product', 'A product, and the other side', async page => {
  await page.goto(base + '/products/demons-sin', { waitUntil: 'load' });
  await chapter(page, 'Every piece has a pair', 'Sweet Hunger and Cloud Nine: one idea, read two ways');
  const gallery = page.locator('.four-view-gallery');
  await gallery.waitFor(); await page.waitForFunction(() => document.querySelector('.four-view-gallery')?.getAttribute('data-ready') === 'true', null, { timeout: 30_000 }).catch(() => {});
  const stage = page.locator('.product-view-stage');
  const box = await stage.boundingBox();
  if (box && !mobile) {
    await page.mouse.move(box.x + box.width * .2, box.y + box.height * .5, { steps: 15 });
    await page.mouse.move(box.x + box.width * .85, box.y + box.height * .5, { steps: 70 }); await pause(900);
    await page.mouse.move(box.x + box.width * .15, box.y + box.height * .5, { steps: 70 }); await pause(600);
  } else await pause(1800);
  for (const name of ['Front', 'Back', 'Texture', '3D']) { await gallery.getByRole('button', { name, exact: true }).click(); await pause(1500); }
  await tour(page, { screens: 5, dwell: 1100, back: false });
  const otherSide = page.locator('#the-other-side').locator('xpath=ancestor::section[1]');
  await otherSide.scrollIntoViewIfNeeded(); await pause(1500);
  await glide(page, otherSide.getByRole('link', { name: /^Move to Angels/ }), { click: true });
  await page.waitForURL(/\/products\/angels-heaven/, { timeout: 90_000 }); await pause(1800);
  await scrollTo(page, 0, 900); await pause(1200);
});

scene('bag', 'Add to bag', async page => {
  await page.goto(base + '/products/angels-heaven', { waitUntil: 'load' });
  await chapter(page, 'Choose a size, add to bag', 'The bag survives every switch between sides', 2000);
  const buy = page.locator('.buy-box');
  await glide(page, buy.getByRole('radio', { name: 'M', exact: true }), { click: true }); await pause(700);
  await glide(page, buy.getByRole('button', { name: 'Add to bag', exact: true }), { click: true });
  await page.getByRole('dialog', { name: /your bag/i }).waitFor(); await pause(2400);
  await page.getByRole('button', { name: 'Continue shopping' }).click(); await pause(800);
  await page.goto(base + '/products/demons-fire', { waitUntil: 'load' });
  await glide(page, page.locator('.buy-box').getByRole('radio', { name: 'L', exact: true }), { click: true });
  await glide(page, page.locator('.buy-box').getByRole('button', { name: 'Add to bag', exact: true }), { click: true });
  await page.getByRole('dialog', { name: /your bag/i }).waitFor(); await pause(2000);
  await glide(page, page.getByRole('dialog').getByRole('link', { name: 'View bag' }), { click: true });
  await page.waitForURL('**/cart');
});

scene('cart', 'The bag', async page => {
  if (!page.url().endsWith('/cart')) await page.goto(base + '/cart', { waitUntil: 'load' });
  await chapter(page, 'Your bag', 'Quantities, the other side of each piece, and a guest-friendly checkout', 2200);
  const row = page.locator('.ad-cart-line').first();
  await glide(page, row.getByRole('button', { name: /Increase the quantity/ }), { click: true }); await pause(1300);
  await glide(page, row.getByRole('button', { name: /Decrease the quantity/ }), { click: true }); await pause(1300);
  await tour(page, { screens: 2, dwell: 900, back: true });
}, { needs: ['/cart'] });

scene('shop', 'Shop all', async page => {
  await page.goto(base + '/shop', { waitUntil: 'load' });
  await chapter(page, 'Shop all', 'Thirteen pieces, grouped into drops and pairs');
  await tour(page, { screens: 5, dwell: 1000, back: true });
  const tabs = page.getByRole('navigation', { name: 'Filter by side' });
  await glide(page, tabs.getByRole('link', { name: /^Angels/ }), { click: true }); await page.waitForURL('**side=angels**'); await pause(1800);
  await glide(page, page.getByRole('navigation', { name: 'Filter by side' }).getByRole('link', { name: /^Demons/ }), { click: true }); await page.waitForURL('**side=demons**'); await pause(1800);
  await glide(page, page.getByRole('navigation', { name: 'Filter by side' }).getByRole('link', { name: /^All/ }), { click: true }); await page.waitForURL(/\/shop$/); await pause(1200);
  await page.locator('select[name="drop"]').selectOption('desire'); await page.waitForURL('**drop=desire**'); await pause(1800);
});

scene('drops', 'Drops', async page => {
  await page.goto(base + '/drops', { waitUntil: 'load' });
  await chapter(page, 'Four drops', 'Freedom, identity, desire and control', 2000);
  await tour(page, { screens: 2, dwell: 900, back: true });
  await glide(page, page.locator('.ad-drop-tile', { hasText: 'Control' }), { click: true }); await page.waitForURL('**/drops/control'); await pause(1500);
  await tour(page, { screens: 2, dwell: 1000, back: true });
});

const pages = [
  ['lookbook', '/lookbook', 'Lookbook', 'Looks, and the pieces in them'],
  ['our-story', '/our-story', 'Our story', 'Why A&D exists'],
  ['the-system', '/the-system', 'The A&D system', 'Sides, pairs, drops and After Hours'],
  ['help', '/help', 'Help', 'Questions, sizes, delivery and returns'],
  ['faqs', '/help/faqs', 'FAQs', null],
  ['size-guide', '/help/size-guide', 'Size guide', null],
  ['shipping', '/help/shipping', 'Shipping', null],
  ['returns', '/help/returns', 'Returns', null],
  ['privacy', '/privacy', 'Privacy', null],
  ['terms', '/terms', 'Terms', null],
  ['credits', '/credits', 'Credits', null],
];
for (const [id, route, title, description] of pages) {
  scene(id, title, async page => {
    await page.goto(base + route, { waitUntil: 'load' });
    await chapter(page, title, description ?? 'Draft wording: every to-be-confirmed fact is marked on the page', 1800);
    if (id === 'lookbook') {
      const hotspot = page.locator('.lb-hotspot').first();
      if (await hotspot.count()) { await glide(page, hotspot, { click: true }); await pause(1800); }
    }
    await tour(page, { screens: id === 'lookbook' || id === 'our-story' ? 5 : 3, dwell: 900, back: false });
  }, { needs: [route] });
}

scene('checkout', 'Guest checkout', async page => {
  const email = `walkthrough-${unique()}@example.com`;
  await page.goto(base + '/checkout', { waitUntil: 'load' });
  await chapter(page, 'Checkout', 'No account needed. Contact, address, delivery, payment.', 2300);
  await type(page.getByLabel('First name'), 'Mira'); await type(page.getByLabel('Last name'), 'Sen');
  await type(page.getByLabel('Email address'), email); await pause(500);
  await glide(page, page.getByRole('button', { name: /Continue to address/ }), { click: true });
  const address = page.locator('#checkout-address');
  await address.getByLabel('Full name').waitFor();
  await type(address.getByLabel('Full name'), 'Mira Sen'); await type(address.getByLabel('Street address'), '12 Lantern Lane');
  await type(address.getByLabel('City'), 'Bengaluru'); await type(address.getByLabel('State / province'), 'Karnataka'); await type(address.getByLabel('Postal code'), '560001'); await pause(500);
  await glide(page, address.getByRole('button', { name: /Save address and continue/ }), { click: true });
  const delivery = page.locator('#checkout-delivery');
  await delivery.getByRole('button', { name: /Continue to payment/ }).waitFor(); await pause(900);
  await glide(page, delivery.getByRole('button', { name: /Continue to payment/ }), { click: true });
  const payment = page.locator('#checkout-payment');
  await payment.getByRole('button', { name: /^Pay ₹/ }).waitFor(); await pause(1200);
  await page.screencast.showChapter('Payment', { description: 'Razorpay, against a local mock gateway: no real money moves', duration: 2300 }); await pause(2500);
  await glide(page, payment.getByRole('button', { name: /^Pay ₹/ }), { click: true });
  await page.waitForURL(/\/order\//, { timeout: 60_000 });
  shared.email = email;
  shared.code = (await page.getByTestId('order-code').innerText()).trim();
  await chapter(page, 'Confirmed', 'The order confirmation, the welcome to After Hours, and a way to keep it all in one account', 2400);
  await tour(page, { screens: 3, dwell: 1100, back: true });
  const create = page.getByRole('button', { name: /Create my account/ });
  if (await create.count()) { await glide(page, create, { click: true }); await pause(2200); }
}, { needs: ['/checkout'] });

scene('track', 'Track an order', async page => {
  await page.goto(base + '/track', { waitUntil: 'load' });
  await chapter(page, 'Track an order', 'Order number and email: no account needed', 1900);
  await type(page.getByLabel('Order number'), shared.code || 'ABCD1234EFGH5678');
  await type(page.getByLabel('Email address'), shared.email || 'someone@example.com'); await pause(500);
  await glide(page, page.getByRole('button', { name: /Find my order/ }), { click: true }); await pause(2200);
  await tour(page, { screens: 2, dwell: 1000, back: true });
}, { needs: ['/track'] });

scene('after-hours', 'A&D After Hours', async page => {
  await page.goto(base + '/after-hours', { waitUntil: 'load' });
  await chapter(page, 'After Hours', 'The members\u2019 side of A&D: votes, ideas, events, fits and conversation', 2300);
  await tour(page, { screens: 5, dwell: 1000, back: true });
}, { needs: ['/after-hours'] });

scene('membership', 'Becoming a member', async page => {
  if (!shared.email) throw new Error('needs the order placed in the checkout scene');
  const verify = await outboxLink(shared.email, '/account/verify');
  if (!verify) throw new Error('no verification message in the local outbox');
  await page.goto(verify, { waitUntil: 'load' });
  await chapter(page, 'Your first order opens the door', 'Choose a password, read the Code of Conduct, step inside', 2400);
  await type(page.getByLabel('New password'), PASSWORD); await pause(500);
  await glide(page, page.getByRole('button', { name: /Activate my account/ }), { click: true });
  await page.waitForURL(/\/account(\?|$)/, { timeout: 60_000 }); await pause(1800);
  await page.goto(base + '/after-hours/join', { waitUntil: 'load' }); await pause(1500);
  await tour(page, { screens: 2, dwell: 900, back: true });
  await soft(async () => {
    await glide(page, page.getByLabel(/I have read the Code of Conduct/), { click: true }); await pause(700);
    await glide(page, page.getByRole('button', { name: /Enter After Hours/ }), { click: true });
    await page.waitForURL('**/after-hours/home', { timeout: 60_000 });
  });
  await pause(1500);
}, { needs: ['/after-hours'] });

scene('members-home', 'Inside After Hours', async page => {
  await page.goto(base + '/after-hours/home', { waitUntil: 'load' });
  await chapter(page, 'Your home in After Hours', 'Open votes, what is coming up, your level', 2100);
  await tour(page, { screens: 3, dwell: 1000, back: true });
}, { needs: ['/after-hours'] });

scene('members-vote', 'Votes', async page => {
  await page.goto(base + '/after-hours/vote', { waitUntil: 'load' });
  await chapter(page, 'Vote on what comes next', 'One voice each; results once you have voted', 2000);
  await soft(async () => {
    const card = page.locator('form').filter({ has: page.getByRole('button', { name: /Cast my vote/ }) }).first();
    await glide(page, card.getByRole('radio').first(), { click: true }); await pause(700);
    await glide(page, card.getByRole('button', { name: /Cast my vote/ }), { click: true }); await pause(2200);
  });
  await tour(page, { screens: 2, dwell: 900, back: true });
}, { needs: ['/after-hours'] });

scene('members-ideas', 'Ideas', async page => {
  await page.goto(base + '/after-hours/ideas', { waitUntil: 'load' });
  await chapter(page, 'Share an idea', 'The team reads every one', 1900);
  await soft(async () => {
    await type(page.getByLabel('Title', { exact: true }), 'A piece for the first hour of the day');
    await type(page.getByLabel('Tell us more'), 'Soft light on one side, a little more weight on the other. Something to put on without thinking.');
    await glide(page, page.getByRole('button', { name: /Share with the team/ }), { click: true }); await pause(2200);
  });
  await tour(page, { screens: 2, dwell: 900, back: true });
}, { needs: ['/after-hours'] });

scene('members-events', 'Events', async page => {
  await page.goto(base + '/after-hours/events', { waitUntil: 'load' });
  await chapter(page, 'Events', 'RSVP, a waitlist when it is full, sides for the challenges', 2000);
  await soft(async () => { await glide(page, page.getByRole('button', { name: /I am going/ }).first(), { click: true }); await pause(2200); });
  await tour(page, { screens: 2, dwell: 900, back: true });
}, { needs: ['/after-hours'] });

scene('members-fits', 'Fits', async page => {
  await page.goto(base + '/after-hours/fits', { waitUntil: 'load' });
  await chapter(page, 'Fits', 'Photos wait for a human review before anyone sees them', 2100);
  await soft(async () => {
    await page.locator('input[type=file]').setInputFiles({ name: 'fit.png', mimeType: 'image/png', buffer: await tinyPhoto() }); await pause(1000);
    await type(page.getByLabel('Caption'), 'Cloud Nine, first day out');
    await soft(async () => { await page.getByLabel('Your side').selectOption('angels'); });
    await glide(page, page.getByRole('button', { name: /Share my fit/ }), { click: true }); await pause(2600);
  });
  await tour(page, { screens: 2, dwell: 900, back: true });
}, { needs: ['/after-hours'] });

scene('members-discuss', 'Discussions', async page => {
  await page.goto(base + '/after-hours/discuss', { waitUntil: 'load' });
  await chapter(page, 'Talk it through', 'Threads with one level of replies, and a way to report', 2000);
  await tour(page, { screens: 2, dwell: 900, back: true });
  await soft(async () => {
    const existing = page.locator('main a[href^="/after-hours/discuss/"]');
    if (await existing.count()) await glide(page, existing.first(), { click: true });
    else {
      // an empty community: start the first thread, as a member would
      // the panel is already open on an empty community; clicking its summary would close it
      if (!(await page.locator('#start[open]').count())) { await glide(page, page.locator('#start summary'), { click: true }); await pause(700); }
      const form = page.getByTestId('thread-form');
      await soft(async () => { await form.getByLabel('Topic').selectOption('STYLING'); });
      await type(form.getByLabel('Title', { exact: true }), 'What should the next drop ask?');
      await type(form.getByLabel('Your message'), 'The last one asked who we are. What do you want a drop to answer?');
      await glide(page, page.getByRole('button', { name: /Start the thread/ }), { click: true });
    }
    await page.waitForURL('**/after-hours/discuss/**', { timeout: 30_000 }); await pause(1500);
    await type(page.getByLabel('Join the conversation'), 'That is the part I keep coming back to.');
    await glide(page, page.getByRole('button', { name: /Post reply/ }), { click: true }); await pause(2200);
    await tour(page, { screens: 2, dwell: 900, back: false });
  });
}, { needs: ['/after-hours'] });

scene('members-profile', 'Profile', async page => {
  await page.goto(base + '/after-hours/profile', { waitUntil: 'load' });
  await chapter(page, 'Your profile', 'A display name, a side, a city: nothing more is shown to other members', 2100);
  await tour(page, { screens: 2, dwell: 900, back: true });
}, { needs: ['/after-hours'] });

scene('account', 'Your account', async page => {
  await page.goto(base + '/account', { waitUntil: 'load' });
  await chapter(page, 'Your account', 'Sign in, or create one: the password is chosen from the emailed link', 2100);
  await tour(page, { screens: 2, dwell: 900, back: true });
}, { needs: ['/account'] });

scene('closing', 'Both are you', async page => {
  await page.goto(base + '/', { waitUntil: 'load' });
  await chapter(page, 'Both are you.', 'Angels & Demons', 2600);
  await pause(800);
});

// ------------------------------------------------------------------------------------------------ run

const browser = await chromium.launch({ ...(process.platform === 'win32' ? { channel: 'chrome' } : {}) });
const context = await browser.newContext({
  viewport: size, deviceScaleFactor: 1, reducedMotion: 'no-preference', hasTouch: mobile, isMobile: mobile,
  recordVideo: undefined,
});
// the dev server's badge is not part of the site
await context.addInitScript(() => { const hide = () => { const style = document.createElement('style'); style.textContent = 'nextjs-portal{display:none!important}'; document.documentElement.appendChild(style); }; document.readyState === 'loading' ? document.addEventListener('DOMContentLoaded', hide) : hide(); });
const page = await context.newPage();
mkdirSync(path.dirname(out), { recursive: true });
const tmp = out + '.recording.webm';
await page.screencast.start({ path: tmp, size, quality: 88 });
await page.screencast.showActions({ cursor: mobile ? 'none' : 'pointer', duration: 650, position: 'bottom-right', style: { title: 'display:none', point: 'width:22px;height:22px;border-radius:50%;border:2px solid #d8b46a;background:rgba(216,180,106,.25)' } });

const startedAll = Date.now();
for (const entry of scenes) {
  if (only && !only.has(entry.id)) continue;
  if (mobile && !entry.mobileToo) continue;
  const row = { id: entry.id, title: entry.title, ok: false, skipped: false, seconds: 0 };
  report.scenes.push(row);
  const begin = Date.now();
  try {
    const missing = [];
    for (const need of entry.needs) if (!(await exists(need))) missing.push(need);
    if (missing.length) { row.skipped = true; row.reason = `not available yet: ${missing.join(', ')}`; console.log(`- ${entry.id}: skipped (${row.reason})`); continue; }
    await entry.fn(page);
    row.ok = true; console.log(`✓ ${entry.id}`);
  } catch (error) {
    row.error = String(error?.message || error).split('\n')[0].slice(0, 300);
    console.log(`✗ ${entry.id}: ${row.error}`);
    try { await page.screencast.hideOverlays?.(); } catch { /* ignore */ }
  } finally { row.seconds = Math.round((Date.now() - begin) / 1000); }
}
report.totalSeconds = Math.round((Date.now() - startedAll) / 1000);
await page.screencast.stop();
await context.close();
await browser.close();
if (existsSync(tmp)) { if (existsSync(out)) rmSync(out); renameSync(tmp, out); }
report.output = path.relative(root, out);
writeFileSync(out.replace(/\.webm$/, '.report.json'), JSON.stringify(report, null, 2));
console.log(`\nSaved ${out}\n${report.scenes.filter(row => row.ok).length} of ${report.scenes.length} scenes recorded in ${report.totalSeconds}s.`);
