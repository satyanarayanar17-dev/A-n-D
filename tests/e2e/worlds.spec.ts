import { expect, test } from '@playwright/test';

const worlds = [
  { realm: 'angels', heading: 'Angels.', line: 'The side of peace, balance and purpose.', first: 'The Awakening', pairs: 'Pairs with Fracture', pieces: 7, other: 'demons' },
  { realm: 'demons', heading: 'Demons.', line: 'The side of passion, rebellion and power.', first: 'Fracture', pairs: 'Pairs with The Awakening', pieces: 6, other: 'angels' },
] as const;

for (const world of worlds) {
  test.describe(`${world.realm} world`, () => {
    test('statement, qualities, wardrobe rail, drops and the door to the other side', async ({ page }) => {
      await page.goto(`/${world.realm}`);
      await expect(page.locator('.ad-surface')).toHaveAttribute('data-side', world.realm);
      await expect(page.getByRole('heading', { level: 1, name: world.heading })).toBeVisible();
      await expect(page.getByText(world.line, { exact: true })).toBeVisible();
      await expect(page.getByRole('list', { name: /qualities/i }).getByRole('listitem')).toHaveCount(6);
      const rail = page.locator('#wardrobe.living-wardrobe');
      await expect(rail).toBeVisible();
      await expect(rail.locator('.selected-piece h2')).toHaveText(world.first);
      await expect(rail.getByText(world.pairs)).toBeVisible();
      await expect(rail.locator('.rail-scrubber span')).toHaveText(`01 / ${String(world.pieces).padStart(2, '0')}`);
      // four live drops, each with this side's pieces
      await expect(page.locator('.ad-drop')).toHaveCount(4);
      await expect(page.getByRole('link', { name: new RegExp(`meet the ${world.other}`, 'i') })).toHaveAttribute('href', `/${world.other}`);
      // neither side is framed as religion, evil or horror
      const text = (await page.locator('main').innerText()).toLowerCase();
      for (const word of ['heaven', 'holy', 'divine', 'devil', 'satan', 'hell', 'evil', 'wicked', 'horror', 'sale']) expect(text, word).not.toMatch(new RegExp(`\\b${word}\\b`));
    });

    test('the rail browses with the arrows and keyboard, and a piece opens its story page', async ({ page }) => {
      await page.goto(`/${world.realm}`);
      const rail = page.locator('#wardrobe.living-wardrobe');
      const title = rail.locator('.selected-piece h2');
      await expect(title).toHaveText(world.first);
      await rail.getByRole('button', { name: 'Next piece' }).click();
      await expect(rail.locator('.rail-scrubber span')).toHaveText(`02 / ${String(world.pieces).padStart(2, '0')}`);
      const second = await title.innerText();
      expect(second).not.toBe(world.first);
      await rail.getByRole('button', { name: 'Previous piece' }).click();
      await expect(title).toHaveText(world.first);
      await rail.locator('.rail-piece[data-active="true"]').focus();
      await page.keyboard.press('ArrowRight');
      await expect(rail.locator('.rail-scrubber span')).toHaveText(`02 / ${String(world.pieces).padStart(2, '0')}`);
      await page.keyboard.press('ArrowLeft');
      await expect(title).toHaveText(world.first);
      await rail.getByRole('link', { name: /read its story/i }).click();
      await expect(page).toHaveURL(/\/products\/[a-z-]+$/);
    });

    test('the pair link and the header switch both lead to the other world', async ({ page }) => {
      await page.goto(`/${world.realm}`);
      await page.locator('#wardrobe .rail-pair a').click();
      await expect(page).toHaveURL(new RegExp(`/${world.other}$`));
      await page.getByRole('navigation', { name: 'Choose a side' }).getByRole('link', { name: world.realm === 'angels' ? 'Angels' : 'Demons' }).click();
      await expect(page).toHaveURL(new RegExp(`/${world.realm}$`));
      await expect(page.getByRole('navigation', { name: 'Choose a side' }).locator('[aria-current="page"]')).toHaveText(world.realm === 'angels' ? 'Angels' : 'Demons');
    });
  });
}
