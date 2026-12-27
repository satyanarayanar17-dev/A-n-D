import { expect, test, type Page } from '@playwright/test';

/**
 * The house as it is seen where WebGL works. Everything here needs a real graphics processor: on a machine without one
 * the storefront shows pictures instead (every other spec runs that way), and these tests are skipped.
 */
type House = { stats: { place: string | null; view: string; veil: number }; floor: { fitting: { turnTarget: number } | null } | null };
const state = (page: Page) => page.evaluate(() => document.documentElement.dataset.house);
const still = (page: Page) => page.waitForFunction(() => !('moving' in document.documentElement.dataset), null, { timeout: 20_000 });
const canvas = (page: Page) => page.locator('canvas.house-canvas');

/** Opens a page and waits until the visitor stands in the room. */
async function enter(page: Page, path: string) {
  await page.goto(path);
  await page.waitForFunction(() => ['live', 'still'].includes(document.documentElement.dataset.house ?? ''), null, { timeout: 60_000 });
  test.skip(await state(page) === 'still', 'no graphics processor here: the storefront shows pictures');
  await still(page);
}
/** Follows a real link, the way a visitor does, so the room stays open. */
async function follow(page: Page, link: ReturnType<Page['locator']>, url: RegExp) { await link.click(); await expect(page).toHaveURL(url); await still(page); }

test('the hall: both doors stand under their own links, and a click walks through the door', async ({ page }) => {
  const errors: string[] = []; page.on('pageerror', error => errors.push(error.message)); page.on('console', message => { if (message.type() === 'error') errors.push(message.text()); });
  await enter(page, '/');
  const angels = page.getByRole('link', { name: /enter angels/i }), demons = page.getByRole('link', { name: /enter demons/i });
  await expect(angels).toHaveAttribute('data-near', 'yes'); await expect(demons).toHaveAttribute('data-near', 'yes');
  const left = (await angels.boundingBox())!, right = (await demons.boundingBox())!, width = page.viewportSize()!.width;
  for (const box of [left, right]) { expect(box.width).toBeGreaterThan(80); expect(box.height).toBeGreaterThan(200); }
  expect(left.x + left.width / 2, 'Angels is the door on the left').toBeLessThan(width / 2);
  expect(right.x + right.width / 2, 'Demons is the door on the right').toBeGreaterThan(width / 2);

  await page.mouse.click(right.x + right.width / 2, right.y + right.height / 2);
  await expect(page).toHaveURL(/\/demons$/);
  await still(page);
  await expect(page.getByRole('heading', { level: 1, name: 'Demons.' })).toBeVisible();
  expect(await page.evaluate(() => (window as unknown as { house?: House }).house?.stats.place ?? 'demons')).toBe('demons');
  expect(errors).toEqual([]);
});

test('one house stays open from page to page', async ({ page }) => {
  await enter(page, '/angels');
  await canvas(page).evaluate(element => { (element as HTMLElement & { kept?: boolean }).kept = true; });
  const header = page.locator('.ad-header');
  await follow(page, header.getByRole('link', { name: 'Demons', exact: true }), /\/demons$/);
  await follow(page, header.getByRole('link', { name: 'Shop all' }), /\/shop$/);
  await follow(page, header.getByRole('link', { name: 'Our Story' }), /\/our-story$/);
  await follow(page, header.getByRole('link', { name: /home/i }), /\/$/);
  expect(await canvas(page).evaluate(element => (element as HTMLElement & { kept?: boolean }).kept), 'the same canvas, never set up again').toBe(true);
  expect(await state(page)).toBe('live');
});

test('a shirt comes off the rail with a click, and goes back with Escape', async ({ page }) => {
  await enter(page, '/angels');
  const wall = page.locator('.hs-wardrobe');
  await wall.evaluate(element => { const box = element.getBoundingClientRect(); scrollTo(0, scrollY + box.top + (box.height - innerHeight) / 2); });
  const bay = page.locator('[data-anchor="bay:2"]');
  await expect(bay).toHaveAttribute('data-near', 'yes', { timeout: 20_000 });
  await bay.click();
  await expect(wall).toHaveAttribute('data-open', 'true');
  await page.keyboard.press('Escape');
  await expect(wall).toHaveAttribute('data-open', 'false');
});

test('a garment is turned by hand and from the keyboard, and has its four views', async ({ page }) => {
  await enter(page, '/products/angels-dawn-bloom');
  const hold = page.locator('.hs-fitting-hold'); await expect(hold).toBeVisible();
  const turned = () => page.evaluate(() => (window as unknown as { house?: House }).house?.floor?.fitting?.turnTarget ?? null);
  await expect.poll(turned, { timeout: 20_000 }).not.toBeNull();
  const box = (await hold.boundingBox())!, y = box.y + box.height * .5, before = (await turned())!;
  await page.mouse.move(box.x + box.width * .4, y); await page.mouse.down(); await page.mouse.move(box.x + box.width * .8, y, { steps: 12 }); await page.mouse.up();
  await expect.poll(async () => Math.abs((await turned())! - before)).toBeGreaterThan(.8);
  await hold.focus(); const now = (await turned())!; await page.keyboard.press('ArrowRight');
  await expect.poll(async () => (await turned())! - now).toBeGreaterThan(.3);
  for (const view of ['Back', 'Print', 'Cloth', 'Front']) {
    await page.getByRole('group', { name: 'Garment views' }).getByRole('button', { name: view }).click();
    await expect(page.locator('.hs-fitting')).toHaveAttribute('data-view-name', view.toLowerCase());
    await expect(page).toHaveURL(new RegExp(`view=${view.toLowerCase()}`));
  }
});

test('when the graphics processor is lost, the page carries on with pictures', async ({ page }) => {
  await enter(page, '/products/demons-bloom');
  await canvas(page).evaluate(element => (element as HTMLCanvasElement).getContext('webgl2')!.getExtension('WEBGL_lose_context')!.loseContext());
  await expect.poll(() => state(page)).toBe('still');
  await expect(page.locator('.hs-fitting-picture img')).toBeVisible();
  await page.locator('.buy-box input[type=radio]:enabled').first().check();
  await expect(page.locator('.buy-box').getByRole('button', { name: 'Add to bag', exact: true })).toBeEnabled();
});

test('?house=still shows the pictures and never downloads the renderer', async ({ page }) => {
  const files: string[] = []; page.on('request', request => files.push(new URL(request.url()).pathname));
  await page.goto('/?house=still');
  await expect.poll(() => state(page)).toBe('still');
  await page.waitForLoadState('networkidle');
  expect(files.filter(file => /\.(glb|bin|hdr|ktx2)$/i.test(file))).toEqual([]);
});
