import { expect, test } from '@playwright/test';

test.describe('Shop all', () => {
  test('ALL | ANGELS | DEMONS show 13, 7 and 6 pieces, grouped by drop and pair', async ({ page }) => {
    await page.goto('/shop');
    await expect(page.getByRole('heading', { level: 1, name: /shop all/i })).toBeVisible();
    const tabs = page.getByRole('navigation', { name: 'Filter by side' });
    await expect(tabs.getByRole('link', { name: /^All\s*13$/ })).toHaveAttribute('aria-current', 'page');
    await expect(tabs.getByRole('link', { name: /^Angels\s*7$/ })).toBeVisible();
    await expect(tabs.getByRole('link', { name: /^Demons\s*6$/ })).toBeVisible();
    // Grouped view: 4 drops, 7 pair groups (6 complete pairs and one half-pair), 13 pieces.
    await expect(page.locator('.ad-drop-section')).toHaveCount(4);
    await expect(page.locator('.ad-pair')).toHaveCount(7);
    await expect(page.locator('.ad-pair-card article a[href^="/products/"]')).toHaveCount(13);
    await expect(page.getByText('The other side is coming.', { exact: true })).toHaveCount(1);
    await tabs.getByRole('link', { name: /^Angels/ }).click();
    await expect(page).toHaveURL(/side=angels/);
    await expect(page.locator('.ad-piece')).toHaveCount(7);
    await page.getByRole('navigation', { name: 'Filter by side' }).getByRole('link', { name: /^Demons/ }).click();
    await expect(page).toHaveURL(/side=demons/);
    await expect(page.locator('.ad-piece')).toHaveCount(6);
    await expect(page.locator('.ad-piece[data-realm="angels"]')).toHaveCount(0);
  });

  test('every piece card shows its name, side and a door to the other side of its pair', async ({ page }) => {
    await page.goto('/shop?side=angels');
    const card = page.locator('.ad-piece', { hasText: 'Cloud Nine' });
    await expect(card.getByRole('link', { name: /Cloud Nine/ }).first()).toHaveAttribute('href', '/products/angels-heaven');
    await expect(card.getByRole('link', { name: /The other side: Sweet Hunger/ })).toHaveAttribute('href', '/products/demons-sin');
    await expect(page.locator('.ad-piece', { hasText: 'Fall & Bloom' }).getByText('The other side is coming.')).toBeVisible();
  });

  test('drop filter, search and the empty state', async ({ page }) => {
    await page.goto('/shop');
    await page.locator('select[name="drop"]').selectOption('desire');
    await expect(page).toHaveURL(/drop=desire/);
    await expect(page.locator('.ad-pair-card article a[href^="/products/"]')).toHaveCount(2);
    await page.getByRole('searchbox', { name: /search/i }).fill('bloom');
    await page.getByRole('searchbox', { name: /search/i }).press('Enter');
    await expect(page).toHaveURL(/q=bloom/);
    await page.goto('/shop?q=bloom');
    await expect(page.locator('.ad-piece')).toHaveCount(3);
    await page.goto('/shop?q=zzzz');
    await expect(page.getByRole('heading', { name: /different expression/i })).toBeVisible();
    await page.getByRole('link', { name: /show everything/i }).click();
    await expect(page).toHaveURL(/\/shop$/);
  });

  test('the old collection URL redirects and its realm still selects a side', async ({ page }) => {
    await page.goto('/collections?realm=demons');
    await expect(page).toHaveURL(/\/shop\?realm=demons$/);
    await expect(page.getByRole('navigation', { name: 'Filter by side' }).getByRole('link', { name: /^Demons/ })).toHaveAttribute('aria-current', 'page');
    await expect(page.locator('.ad-piece')).toHaveCount(6);
  });

  test('prices are honestly marked as sample prices until final pricing is confirmed', async ({ page }) => {
    await page.goto('/shop');
    await expect(page.locator('[data-tbc-banner]').getByText(/sample prices/i)).toBeVisible();
  });
});

test.describe('Drops', () => {
  test('the index lists four drops; a drop shows its theme from both sides and its pairs', async ({ page }) => {
    await page.goto('/drops');
    await expect(page.locator('.ad-drop-tile')).toHaveCount(4);
    await page.getByRole('link', { name: /Control/ }).first().click();
    await expect(page).toHaveURL(/\/drops\/control$/);
    await expect(page.getByRole('heading', { level: 1, name: 'Control' })).toBeVisible();
    const lines = page.locator('.ad-drop-section > header p');
    await expect(lines.filter({ hasText: 'The side I hold together' })).toHaveCount(1);
    await expect(lines.filter({ hasText: 'The side I let loose' })).toHaveCount(1);
    await expect(page.locator('.ad-pair')).toHaveCount(1);
    await expect(page.getByRole('link', { name: /Drop 03 · Desire/ })).toBeVisible();
    await page.goto('/drops/not-a-drop');
    await expect(page.getByText(/page not found|this piece of the story/i).first()).toBeVisible();
  });
});
