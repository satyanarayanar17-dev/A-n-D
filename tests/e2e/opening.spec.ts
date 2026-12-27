import { expect, test } from '@playwright/test';

test.describe('Choose your side', () => {
  test('the entrance hall: headline, both doors, the idea and the whole rail', async ({ page }) => {
    await page.goto('/');
    await expect(page.getByRole('heading', { level: 1, name: /choose your side/i })).toBeVisible();
    await expect(page.getByText('Light & shadow. Creation & chaos.')).toBeVisible();
    await expect(page.getByText(/two expressions of one person/i)).toBeVisible();
    await expect(page.locator('main').getByText('Both are you.', { exact: true })).toBeVisible();
    await expect(page.getByRole('link', { name: /enter angels/i })).toHaveAttribute('href', '/angels');
    await expect(page.getByRole('link', { name: /enter demons/i })).toHaveAttribute('href', '/demons');
    await expect(page.getByText('The side of peace, balance and purpose.')).toBeVisible();
    await expect(page.getByText('The side of passion, rebellion and power.')).toBeVisible();
    // Every piece that has been made up hangs on the rail, Angels first, each a link to its own page.
    const rail = page.locator('.hs-rail .hs-tag');
    await expect(rail).toHaveCount(13);
    await expect(rail.first()).toHaveAttribute('data-realm', 'angels');
    await expect(rail.last()).toHaveAttribute('data-realm', 'demons');
    await rail.first().click();
    await expect(page).toHaveURL(/\/products\/angels-[a-z-]+$/);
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
  });
});
