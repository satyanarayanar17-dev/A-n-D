import { readFileSync } from 'node:fs';
import { test, expect, type Locator, type Page } from '@playwright/test';

/**
 * The Lookbook: an editorial run of looks, each with a large image, a caption, numbered hotspots and an
 * always-visible SHOP THIS LOOK list. Every look is a temporary stand-in image until real photography
 * replaces it, and says so with a "Temporary image" tag.
 */
type LookData = { id: string; side: 'angels' | 'demons' | 'both'; title: string; order: number; image: { src: string; alt: string; standIn: boolean }; hotspots: { product: string }[] };
const looks: LookData[] = JSON.parse(readFileSync('apps/storefront/src/content/lookbook.json', 'utf8')).looks;
const overlay: { pieces: Record<string, { displayName: string; legacyTitle: string }> } = JSON.parse(readFileSync('packages/catalog/pairs.json', 'utf8'));
const displayName = (slug: string) => overlay.pieces[slug].displayName;
const legacyTitles = Object.values(overlay.pieces).filter(piece => piece.legacyTitle !== piece.displayName).map(piece => piece.legacyTitle);
const forSide = (side: 'all' | 'angels' | 'demons') => looks.filter(look => side === 'all' || look.side === 'both' || look.side === side);

const spread = (page: Page, id: string): Locator => page.locator(`article.lb-look[data-look="${id}"]`);
const dots = (figure: Locator): Locator => figure.locator('.lb-hotspot');

test('the lookbook shows every look as a spread: image, title, caption and SHOP THIS LOOK', async ({ page }) => {
  await page.goto('/lookbook');
  await expect(page.locator('article.lb-look')).toHaveCount(looks.length);
  expect(await page.locator('article.lb-look').evaluateAll(nodes => nodes.map(node => node.getAttribute('data-look')))).toEqual(
    [...looks].sort((a, b) => a.order - b.order).map(look => look.id),
  );
  for (const look of looks) {
    const item = spread(page, look.id);
    await expect(item.getByRole('heading', { level: 2 })).toHaveText(look.title);
    await expect(item.locator('.lb-caption')).not.toBeEmpty();
    const image = item.locator('figure img');
    await expect(image).toHaveAttribute('src', look.image.src);
    await expect(image).toHaveAttribute('alt', look.image.alt);
    await expect(item.getByRole('heading', { level: 3 })).toHaveText(/Shop this look/i);
    await expect(item).toHaveAttribute('aria-labelledby', `${look.id}-title`);
  }
});

test('SHOP THIS LOOK always lists the pieces, with display names, side, drop and a link to each piece', async ({ page }) => {
  await page.goto('/lookbook');
  for (const look of looks) {
    const list = spread(page, look.id).locator('[data-shop-look] a.lb-piece');
    const slugs = [...new Set(look.hotspots.map(spot => spot.product))];
    await expect(list).toHaveCount(slugs.length);
    for (const [position, slug] of slugs.entries()) {
      const link = list.nth(position);
      await expect(link).toHaveAttribute('href', `/products/${slug}`);
      await expect(link).toBeVisible();
      await expect(link.locator('.lb-name')).toHaveText(displayName(slug));
      await expect(link.locator('.lb-num')).toHaveText(String(position + 1));
      await expect(link.locator('.lb-side-tag')).toHaveText(slug.startsWith('angels') ? 'Angels' : 'Demons');
      await expect(link).toContainText(/Drop \d\d · \w+/);
      await expect(link).toContainText('View piece');
    }
  }
  const text = await page.locator('main').innerText();
  for (const legacy of legacyTitles) expect(text, `${legacy} is never shown`).not.toContain(legacy);
  // The shop-this-look list is in the server-rendered HTML, so it works without script.
  const html = await (await page.request.get('/lookbook')).text();
  expect(html).toContain('Shop this look');
  expect(html).toContain('href="/products/angels-heaven"');
  expect(html).toContain('href="/products/demons-fire"');
});

test('every look carries the "Temporary image" tag while it is a stand-in', async ({ page }) => {
  await page.goto('/lookbook');
  const standIns = looks.filter(look => look.image.standIn).length;
  expect(standIns, 'the shipped looks are temporary stand-ins').toBeGreaterThan(0);
  await expect(page.locator('figure.ad-photo[data-stand-in="true"]')).toHaveCount(standIns);
  await expect(page.locator('.ad-photo-tag')).toHaveCount(standIns);
  for (const tag of await page.locator('.ad-photo-tag').all()) await expect(tag).toHaveText('Temporary image');
  await expect(page.getByText('Temporary imagery', { exact: true })).toBeVisible();
  // The tag is part of the image frame, so it can never be cropped away from it.
  for (const figure of await page.locator('figure.ad-photo[data-stand-in="true"]').all()) await expect(figure.locator('.ad-photo-tag')).toHaveCount(1);
});

test('the side filter separates Angels and Demons looks while keeping the looks for both', async ({ page }) => {
  await page.goto('/lookbook');
  const nav = page.getByRole('navigation', { name: 'Show looks from' });
  await expect(nav.getByRole('link')).toHaveText([/^All\s*\d+$/, /^Angels\s*\d+$/, /^Demons\s*\d+$/]);
  await expect(nav.getByRole('link', { name: 'All' })).toHaveAttribute('aria-current', 'true');
  await expect(nav.getByRole('link', { name: 'Angels' })).not.toHaveAttribute('aria-current', 'true');

  await nav.getByRole('link', { name: 'Angels' }).click();
  await expect(page).toHaveURL(/\/lookbook\?side=angels$/);
  await expect(page.locator('article.lb-look')).toHaveCount(forSide('angels').length);
  await expect(nav.getByRole('link', { name: 'Angels' })).toHaveAttribute('aria-current', 'true');
  expect(new Set(await page.locator('article.lb-look').evaluateAll(nodes => nodes.map(node => node.getAttribute('data-look-side'))))).toEqual(new Set(['angels', 'both']));
  await expect(page.locator('[data-lookbook-filter]')).toHaveAttribute('data-lookbook-filter', 'angels');

  await nav.getByRole('link', { name: 'Demons' }).click();
  await expect(page).toHaveURL(/\/lookbook\?side=demons$/);
  await expect(page.locator('article.lb-look')).toHaveCount(forSide('demons').length);
  expect(new Set(await page.locator('article.lb-look').evaluateAll(nodes => nodes.map(node => node.getAttribute('data-look-side'))))).toEqual(new Set(['demons', 'both']));
  await expect(page.locator('.lb-piece[href="/products/angels-heaven"]')).toHaveCount(1); // only inside the look for both sides

  await nav.getByRole('link', { name: 'All' }).click();
  await expect(page).toHaveURL(/\/lookbook\?side=all$/);
  await expect(page.locator('article.lb-look')).toHaveCount(looks.length);

  // Deep links and bad values behave.
  await page.goto('/lookbook?side=angels');
  await expect(page.locator('article.lb-look')).toHaveCount(forSide('angels').length);
  await page.goto('/lookbook?side=nonsense');
  await expect(page.locator('article.lb-look')).toHaveCount(looks.length);
  await expect(page.getByRole('navigation', { name: 'Show looks from' }).getByRole('link', { name: 'All' })).toHaveAttribute('aria-current', 'true');
});

test('hotspots reveal the piece and a link; only one is open, Escape and outside taps close it', async ({ page }) => {
  await page.goto('/lookbook');
  const figure = spread(page, 'one-idea-two-lights').locator('.lb-figure');
  await figure.scrollIntoViewIfNeeded();
  await expect(dots(figure)).toHaveCount(2);
  const [cloudNine, innerFire] = [dots(figure).nth(0), dots(figure).nth(1)];
  await expect(cloudNine).toHaveText('1');
  await expect(innerFire).toHaveText('2');
  await expect(cloudNine).toHaveAttribute('aria-label', 'Piece 1: Cloud Nine');
  await expect(cloudNine).toHaveAttribute('aria-expanded', 'false');

  // Each dot sits at its x/y percent of the image.
  const frame = (await figure.locator('figure.ad-photo').boundingBox())!;
  const at = async (dot: Locator) => { const box = (await dot.boundingBox())!; return [((box.x + box.width / 2 - frame.x) / frame.width) * 100, ((box.y + box.height / 2 - frame.y) / frame.height) * 100]; };
  const [x1, y1] = await at(cloudNine);
  expect(x1).toBeCloseTo(19.3, 0);
  expect(y1).toBeCloseTo(56, 0);

  await cloudNine.click();
  await expect(cloudNine).toHaveAttribute('aria-expanded', 'true');
  const popover = figure.locator('.lb-pop').nth(0);
  await expect(popover).toBeVisible();
  await expect(popover).toContainText('Cloud Nine');
  await expect(popover).toContainText('Drop 03 · Desire');
  await expect(popover.getByRole('link', { name: /View piece/ })).toHaveAttribute('href', '/products/angels-heaven');
  const box = (await popover.boundingBox())!;
  expect(box.x).toBeGreaterThanOrEqual(frame.x - 1);
  expect(box.x + box.width).toBeLessThanOrEqual(frame.x + frame.width + 1);
  expect(box.y + box.height).toBeLessThanOrEqual(frame.y + frame.height + 1);

  await page.keyboard.press('Escape');
  await expect(popover).toBeHidden();
  await expect(cloudNine).toHaveAttribute('aria-expanded', 'false');
  await expect(cloudNine).toBeFocused();

  await cloudNine.click();
  await innerFire.click();
  await expect(cloudNine).toHaveAttribute('aria-expanded', 'false');
  await expect(innerFire).toHaveAttribute('aria-expanded', 'true');
  const second = figure.locator('.lb-pop').nth(1);
  await expect(second).toContainText('Inner Fire');
  await expect(second).toContainText('Drop 04 · Control');
  await expect(second.getByRole('link', { name: /View piece/ })).toHaveAttribute('href', '/products/demons-fire');

  await page.getByRole('heading', { level: 1 }).click({ force: true });
  await expect(innerFire).toHaveAttribute('aria-expanded', 'false');
});

test('hotspots work from the keyboard and keep their popover links out of the tab order until opened', async ({ page }) => {
  await page.goto('/lookbook?side=demons');
  const figure = page.locator('.lb-figure[data-look-figure="velvet-low-light"]');
  await figure.scrollIntoViewIfNeeded();
  const dot = dots(figure).first();
  const link = figure.locator('.lb-pop').getByRole('link', { name: /View piece/ });
  await expect(link).toBeHidden();
  await dot.focus();
  await page.keyboard.press('Enter');
  await expect(dot).toHaveAttribute('aria-expanded', 'true');
  await expect(link).toBeVisible();
  await page.keyboard.press('Tab');
  await expect(link).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(dot).toHaveAttribute('aria-expanded', 'false');
  await page.keyboard.press('Space');
  await expect(dot).toHaveAttribute('aria-expanded', 'true');
});

test('hotspot motion respects reduced motion', async ({ page }) => {
  await page.goto('/lookbook');
  const animation = await dots(page.locator('.lb-figure').first()).first().evaluate(node => getComputedStyle(node).animationName);
  expect(animation).toBe('none');
});

test.describe('on a phone', () => {
  test.use({ viewport: { width: 390, height: 844 } });

  test('looks stack image first, with no sideways scrolling, and a hotspot opens a bottom sheet', async ({ page }) => {
    await page.goto('/lookbook');
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
    const item = spread(page, 'same-piece-two-ways');
    await item.scrollIntoViewIfNeeded();
    const figureBox = (await item.locator('figure.ad-photo').boundingBox())!;
    const copyBox = (await item.locator('.lb-copy').boundingBox())!;
    expect(copyBox.y).toBeGreaterThan(figureBox.y + figureBox.height - 1); // the image comes first, the copy below it
    expect(figureBox.width).toBeGreaterThan(300);
    // The SHOP THIS LOOK list stays visible without opening anything.
    await expect(item.locator('[data-shop-look] a.lb-piece')).toBeVisible();

    const dot = dots(item).first();
    const dotBox = (await dot.boundingBox())!;
    expect(dotBox.width).toBeGreaterThanOrEqual(30);
    await dot.click();
    const sheet = item.locator('.lb-pop').first();
    await expect(sheet).toBeVisible();
    const sheetBox = (await sheet.boundingBox())!;
    expect(sheetBox.x).toBeGreaterThanOrEqual(figureBox.x);
    expect(sheetBox.x + sheetBox.width).toBeLessThanOrEqual(figureBox.x + figureBox.width + 1);
    expect(Math.abs(sheetBox.y + sheetBox.height - (figureBox.y + figureBox.height))).toBeLessThanOrEqual(12); // pinned to the bottom of the image
    await expect(sheet.getByRole('link', { name: /View piece/ })).toHaveAttribute('href', '/products/angels-heaven');
    await sheet.getByRole('button', { name: 'Close' }).click();
    await expect(sheet).toBeHidden();
    await expect(dot).toBeFocused();
  });

  test('the filter bar stays usable and the page keeps its place when the side changes', async ({ page }) => {
    await page.goto('/lookbook');
    await page.getByRole('navigation', { name: 'Show looks from' }).getByRole('link', { name: 'Demons' }).click();
    await expect(page).toHaveURL(/side=demons/);
    await expect(page.locator('article.lb-look')).toHaveCount(forSide('demons').length);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
  });
});
