import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { chromium, expect } from '@playwright/test';
import sharp from 'sharp';

const origin = process.env.PREVIEW_URL || 'http://127.0.0.1:3002';
const output = path.resolve('eed/design-review/instinct-rebuild/final');
await mkdir(output, { recursive: true });
const browser = await chromium.launch({ headless: true, ...(process.platform === 'win32' ? { channel: 'chrome' } : {}) });
const results = [], errors = [], destinations = new Set(), captures = [];
try {
  for (const realm of ['angels', 'demons']) {
    const context = await browser.newContext({ reducedMotion: 'no-preference' });
    await context.addCookies([{ name: 'ad-realm', value: realm, url: origin }]);
    const page = await context.newPage();
    page.on('pageerror', error => errors.push(error.message));
    for (const width of [320, 390, 768, 1440]) {
      await page.setViewportSize({ width, height: width < 760 ? 844 : 1000 });
      for (const [name, route] of [['home', `/?realm=${realm}`], ['collection', `/collections?realm=${realm}`], ['login', '/account'], ['register', '/account?mode=register'], ['product', `/products/${realm === 'angels' ? 'angels-heaven' : 'demons-fire'}`], ['bag', '/cart'], ['checkout', '/checkout'], ['help', '/help']]) {
        await page.goto(`${origin}${route}`, { waitUntil: 'networkidle' });
        if (name === 'home') await page.waitForTimeout(1100);
        assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true, `${name}/${realm}/${width} overflows`);
        const toggle = page.getByRole('switch', { name: 'Demons realm', exact: true });
        const box = await toggle.boundingBox();
        assert.ok(Math.abs(box.x + box.width / 2 - width / 2) <= 1, `${name} switch not centred`);
        assert.ok(box.width >= 44 && box.height >= 44);
        assert.equal(await page.locator('.realm-root').getAttribute('data-realm'), realm);
        assert.equal(await page.locator('.preview-notice').count(), 0);
        assert.equal(await page.getByRole('button', { name: /background motion/ }).count(), 0);
        if (name === 'home') assert.equal(await page.getByRole('button', { name: 'Open search', exact: true }).count(), 0);
        const broken = await page.evaluate(() => [...document.images].filter(image => image.complete && !image.naturalWidth).map(image => image.getAttribute('src')));
        assert.deepEqual(broken, [], 'Broken image');
        for (const href of await page.locator('.site-chrome a,.site-footer a').evaluateAll(links => links.map(link => link.getAttribute('href')))) if (href?.startsWith('/')) destinations.add(href);
        results.push({ name, realm, width, overflow: false, switchCentreError: +(box.x + box.width / 2 - width / 2).toFixed(2), brokenImages: broken.length });
        if (width === 390 || width === 1440 || name === 'home') {
          const file = `${name}-${realm}-${width}.png`;
          await page.screenshot({ path: path.join(output, file), fullPage: true }); captures.push(file);
        }
        if (name === 'home') {
          assert.equal(await page.locator('.product-card').count(), 0, 'Home repeats its complete catalogue');
          await page.locator('#wardrobe').scrollIntoViewIfNeeded();
          await expect(page.locator('.rail-piece[data-active=true]')).toHaveAttribute('data-loaded', 'true');
          await page.waitForTimeout(220);
          if (width === 390 || width === 1440) { const file = `rail-${realm}-${width}.png`; await page.screenshot({ path: path.join(output, file) }); captures.push(file); }
        }
        if (name === 'collection' || name === 'product') {
          await page.getByRole('button', { name: 'Open search', exact: true }).click();
          await expect(page.getByRole('searchbox')).toBeFocused();
          assert.ok((await page.getByRole('searchbox').boundingBox()).y < 180);
          if (name === 'collection' && (width === 390 || width === 1440)) { const file = `search-${realm}-${width}.png`; await page.screenshot({ path: path.join(output, file) }); captures.push(file); }
          await page.keyboard.press('Escape');
          await expect(page.getByRole('searchbox')).toBeHidden();
        }
      }
      console.log(`Reviewed ${realm} at ${width}px.`);
    }
    await context.close();
  }
  // Normal-motion evidence uses the actual flowing image pair, after both are ready.
  for (const width of [390, 1440]) {
    const page = await browser.newPage({ viewport: { width, height: width === 390 ? 844 : 1000 }, reducedMotion: 'no-preference' });
    page.on('pageerror', error => errors.push(error.message));
    await page.goto(`${origin}/?realm=angels`, { waitUntil: 'networkidle' });
    await expect(page.locator('.particle-transition')).toHaveAttribute('data-ready', 'true');
    for (const target of ['demons', 'angels']) {
      await page.getByRole('switch', { name: 'Demons realm', exact: true }).click();
      await expect(page.locator('.particle-transition')).toHaveAttribute('data-blending', 'true');
      await page.waitForTimeout(target === 'demons' ? 630 : 780);
      const file = `flow-to-${target}-${width}.png`;
      await page.screenshot({ path: path.join(output, file) }); captures.push(file);
      await expect(page.locator('.storefront-root')).toHaveAttribute('data-realm-phase', 'idle');
      await expect(page.locator('.campaign-image img')).toHaveAttribute('src', `/media/campaign/${target}.webp`);
      await expect(page.locator('main')).not.toHaveAttribute('data-flow-hidden');
    }
    await page.locator('#wardrobe').scrollIntoViewIfNeeded();
    await expect(page.locator('.rail-piece[data-active=true]')).toHaveAttribute('data-loaded', 'true');
    for (const target of ['demons', 'angels']) {
      await page.getByRole('switch', { name: 'Demons realm', exact: true }).click();
      await expect(page.locator('.particle-transition')).toHaveAttribute('data-kind', 'garments');
      await expect(page.locator('.wardrobe-canvas')).toHaveAttribute('data-realm-handover', 'true');
      await page.waitForTimeout(180);
      const file = `garment-exchange-to-${target}-${width}.png`; await page.screenshot({ path: path.join(output, file) }); captures.push(file);
      await expect(page.locator('main')).not.toHaveAttribute('data-flow-hidden');
      await expect(page.locator('.storefront-root')).toHaveAttribute('data-realm-phase', 'idle');
      await expect(page.locator('.wardrobe')).toHaveAttribute('data-realm', target);
    }
    await page.close();
  }
  const page = await browser.newPage({ reducedMotion: 'reduce' });
  for (const destination of destinations) {
    const response = await page.request.get(`${origin}${destination}`);
    assert.equal(response.ok(), true, `Broken navigation destination: ${destination}`);
  }
  // Progressive fallback: complete campaigns, collection filtering and auth links.
  const fallback = await browser.newContext({ javaScriptEnabled: false, viewport: { width: 390, height: 844 } });
  const staticPage = await fallback.newPage();
  await staticPage.goto(`${origin}/?realm=angels`);
  await expect(staticPage.locator('.campaign-cta')).toBeVisible();
  await staticPage.goto(`${origin}/collections?realm=angels&category=bloom`);
  await expect(staticPage.locator('.product-card')).toHaveCount(2);
  await staticPage.goto(`${origin}/account`);
  await staticPage.getByRole('tab', { name: 'Create account', exact: true }).click();
  await expect(staticPage.locator('.registration-panel')).toBeVisible();
  await expect(staticPage.locator('.registration-panel').getByLabel('First name')).toBeVisible();
  await fallback.close();
  assert.deepEqual(errors, [], 'Uncaught browser errors');
  for (const [name, files, tileWidth, tileHeight] of [
    ['mobile-contact', ['home-angels-390.png', 'home-demons-390.png', 'login-angels-390.png', 'register-demons-390.png', 'collection-angels-390.png', 'product-demons-390.png'], 390, 844],
    ['desktop-contact', ['home-angels-1440.png', 'home-demons-1440.png', 'login-angels-1440.png', 'register-demons-1440.png', 'collection-angels-1440.png', 'help-demons-1440.png'], 640, 445],
  ]) {
    const composites = [];
    for (let i = 0; i < files.length; i++) {
      const source = sharp(path.join(output, files[i])); const meta = await source.metadata();
      const input = await source.extract({ left: 0, top: 0, width: meta.width, height: Math.min(meta.height, files[i].includes('390') ? 844 : 1000) }).resize(tileWidth, tileHeight, { fit: 'contain', background: '#eee8df' }).png().toBuffer();
      composites.push({ input, left: i % 2 * tileWidth, top: Math.floor(i / 2) * tileHeight });
    }
    await sharp({ create: { width: tileWidth * 2, height: tileHeight * 3, channels: 3, background: '#eee8df' } }).composite(composites).jpeg({ quality: 88 }).toFile(path.join(output, `${name}.jpg`));
  }
  await writeFile(path.join(output, 'review.json'), JSON.stringify({ origin, normalMotion: true, results, destinations: [...destinations], captures, uncaughtErrors: errors, noJavaScript: ['campaign', 'collection category', 'auth navigation'] }, null, 2));
  console.log(`Passed ${results.length} rendered page checks; ${destinations.size} navigation destinations; both flow directions; no-JavaScript fallbacks; ${errors.length} uncaught errors.`);
} finally { await browser.close(); }
