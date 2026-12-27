import { expect, test } from '@playwright/test';

/** The fitting alcove without WebGL: the four views are four pictures. The live version is checked in house.live.spec.ts. */
const VIEWS = [['Front', 'front'], ['Back', 'back'], ['Print', 'print'], ['Cloth', 'cloth']] as const;

test('a piece has four views, kept in the address, and changing them never touches the chosen size', async ({ page }) => {
  await page.goto('/products/demons-fire?size=M');
  const fitting = page.locator('.hs-fitting'), views = fitting.getByRole('group', { name: 'Garment views', exact: true });
  await expect(fitting).toHaveAttribute('data-view-name', 'front');
  await expect(fitting).toHaveAttribute('data-live', 'false');
  await expect(views.getByRole('button')).toHaveText(VIEWS.map(([label]) => label));
  const size = page.locator('.buy-box').getByRole('radio', { name: 'M', exact: true });
  await expect(size).toBeChecked();
  const seen = new Set<string>();
  for (const [name, view] of VIEWS) {
    await views.getByRole('button', { name, exact: true }).click();
    await expect(fitting).toHaveAttribute('data-view-name', view);
    await expect(views.getByRole('button', { name, exact: true })).toHaveAttribute('aria-pressed', 'true');
    await expect(page).toHaveURL(new RegExp(`[?&]view=${view}(&|$)`));
    const picture = fitting.getByRole('img', { name: new RegExp(`${name} view`, 'i') });
    await expect(picture).toHaveAttribute('src', new RegExp(`/media/house/pieces/demons-fire-${view}\\.webp$`));
    expect(await picture.evaluate((image: HTMLImageElement) => image.decode().then(() => image.naturalWidth)), `${name} is a real picture`).toBeGreaterThan(600);
    seen.add((await picture.getAttribute('src'))!);
    await expect(size).toBeChecked();
  }
  expect(seen.size, 'four different pictures').toBe(4);
  for (const width of [320, 390, 768, 1440]) {
    await page.setViewportSize({ width, height: 1000 });
    await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), { message: `no sideways scroll at ${width}` }).toBe(true);
    await expect(views.getByRole('button', { name: 'Cloth', exact: true })).toBeVisible();
  }
});

test('links shared before the house was built still open the same view', async ({ page }) => {
  for (const [old, view] of [['3d', 'front'], ['front', 'front'], ['back', 'back'], ['artwork', 'print'], ['texture', 'cloth'], ['nonsense', 'front']] as const) {
    await page.goto(`/products/angels-heaven?view=${old}`);
    await expect(page.locator('.hs-fitting'), `?view=${old}`).toHaveAttribute('data-view-name', view);
  }
});

test('a piece can be sized and bought without WebGL', async ({ page }) => {
  await page.goto('/products/angels-heaven');
  await expect(page.locator('html')).toHaveAttribute('data-house', 'still');
  const buy = page.locator('.buy-box');
  await buy.locator('input[type=radio]:enabled').first().check();
  await expect(buy.getByRole('button', { name: 'Add to bag', exact: true })).toBeEnabled();
});

test('vertical touch scrolling over the garment remains native', async ({ browser }) => {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, reducedMotion: 'reduce' });
  try {
    const page = await context.newPage();
    await page.goto('http://127.0.0.1:3000/products/angels-heaven');
    await expect(page.locator('html')).toHaveAttribute('data-house', 'still');
    const input = await context.newCDPSession(page), x = 195, y = 560;
    await input.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] });
    for (let delta = 20; delta <= 220; delta += 20) await input.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x, y: y - delta }] });
    await input.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await expect.poll(() => page.evaluate(() => scrollY)).toBeGreaterThan(60);
  } finally { await context.close(); }
});
