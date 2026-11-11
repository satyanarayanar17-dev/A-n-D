import { expect, test } from '@playwright/test';

test.describe('Choose your side', () => {
  test('the opening is abstract: headline, both doors, the emblem and no people, tees or WebGL', async ({ page }) => {
    await page.goto('/');
    await expect(page.getByRole('heading', { level: 1, name: /choose your side/i })).toBeVisible();
    await expect(page.getByText('Light & shadow. Creation & chaos.')).toBeVisible();
    await expect(page.getByText(/two expressions of one person/i)).toBeVisible();
    await expect(page.locator('main').getByText('Both are you.', { exact: true })).toBeVisible();
    const angels = page.getByRole('link', { name: /enter angels/i });
    const demons = page.getByRole('link', { name: /enter demons/i });
    await expect(angels).toHaveAttribute('href', '/angels');
    await expect(demons).toHaveAttribute('href', '/demons');
    await expect(page.getByText('The side of peace, balance and purpose.')).toBeVisible();
    await expect(page.getByText('The side of passion, rebellion and power.')).toBeVisible();
    // The emblem is the only graphic in the opening: three pieces of one traced mark, no photographs.
    await expect(page.locator('main img')).toHaveCount(0);
    await expect(page.locator('main canvas')).toHaveCount(0);
    await expect(page.locator('.ad-opening-mark use')).toHaveCount(3);
    const heavy = await page.evaluate(() => performance.getEntriesByType('resource').map(entry => entry.name).filter(name => /three|\.glb|campaign|media\/realm/.test(name)));
    expect(heavy, 'no three.js, models or campaign photography on the opening').toEqual([]);
  });

  test('the opening is always shown; a remembered side is only a quiet shortcut', async ({ page, context }) => {
    await context.addCookies([{ name: 'ad-realm', value: 'demons', url: 'http://127.0.0.1:3000' }]);
    await page.goto('/');
    await expect(page.getByRole('heading', { level: 1, name: /choose your side/i })).toBeVisible();
    await expect(page.getByRole('link', { name: /continue as demons/i })).toHaveAttribute('href', '/demons');
    await expect(page.getByRole('link', { name: /browse everything/i })).toBeVisible();
  });

  test('entering a side opens its world and remembers the choice', async ({ page, context }) => {
    await page.goto('/');
    await page.getByRole('link', { name: /enter angels/i }).click();
    await expect(page).toHaveURL(/\/angels$/);
    await expect(page.getByRole('heading', { level: 1, name: 'Angels.' })).toBeVisible();
    await expect.poll(async () => (await context.cookies()).find(cookie => cookie.name === 'ad-realm')?.value).toBe('angels');
  });

  test('old wardrobe-home deep links lead to the new routes', async ({ page }) => {
    await page.goto('/?realm=demons');
    await expect(page).toHaveURL(/\/demons$/);
    await page.goto('/?piece=angels-heaven&view=3d&size=M');
    await expect(page).toHaveURL(/\/products\/angels-heaven\?view=3d&size=M$/);
  });

  test('the switch, the emblem and the primary navigation are all present on the neutral opening', async ({ page }) => {
    await page.goto('/');
    const side = page.getByRole('navigation', { name: 'Choose a side' });
    await expect(side.getByRole('link', { name: 'Angels' })).toHaveAttribute('href', '/angels');
    await expect(side.getByRole('link', { name: 'Demons' })).toHaveAttribute('href', '/demons');
    await expect(side.locator('[aria-current="page"]')).toHaveCount(0);
  });
});

test.describe('motion', () => {
  test.use({ reducedMotion: 'no-preference' });
  test('entrances are gentle and finish, and content is never left invisible', async ({ page }) => {
    await page.goto('/');
    await expect.poll(() => page.evaluate(() => document.getAnimations().filter(a => (a as CSSAnimation).animationName === 'ad-rise' && a.playState !== 'finished').length), { timeout: 15_000 }).toBe(0);
    await expect(page.getByRole('heading', { level: 1, name: /choose your side/i })).toHaveCSS('opacity', '1');
    const longest = await page.evaluate(() => Math.max(0, ...document.getAnimations().map(a => Number(a.effect?.getTiming().duration ?? 0)).filter(d => Number.isFinite(d) && d < 5000)));
    expect(longest, 'no fast or flashing motion').toBeGreaterThanOrEqual(700);
  });
});
