import { expect, test } from '@playwright/test';

/** The visitor walks up to the middle of the wall: bay four, which is the third piece in Demons, where one bay still waits for its shirt. */
const worlds = [
  { realm: 'angels', heading: 'Angels.', line: 'The side of peace, balance and purpose.', middle: 'Gilded Symmetry', at: '04 / 07', next: 'Pearl Origin', nextAt: '05 / 07', pairs: /pairs with dark symmetry/i, pieces: 7, waiting: 0, other: 'demons' },
  { realm: 'demons', heading: 'Demons.', line: 'The side of passion, rebellion and power.', middle: 'Dark Symmetry', at: '03 / 06', next: 'Quiet Allure', nextAt: '04 / 06', pairs: /pairs with gilded symmetry/i, pieces: 6, waiting: 1, other: 'angels' },
] as const;

for (const world of worlds) {
  test.describe(`${world.realm} world`, () => {
    test('statement, qualities, the wardrobe wall, drops and the door to the other side', async ({ page }) => {
      await page.goto(`/${world.realm}`);
      await expect(page.locator('.ad-surface')).toHaveAttribute('data-side', world.realm);
      await expect(page.getByRole('heading', { level: 1, name: world.heading })).toBeVisible();
      await expect(page.getByText(world.line, { exact: true })).toBeVisible();
      await expect(page.getByRole('list', { name: /qualities/i }).getByRole('listitem')).toHaveCount(6);
      const wall = page.locator('#wardrobe');
      await expect(wall.locator('.rail-piece')).toHaveCount(world.pieces);
      await expect(wall.locator('.hs-bay--empty')).toHaveCount(world.waiting);
      await expect(wall.locator('.selected-piece h3')).toHaveText(world.middle);
      await expect(wall.locator('.rail-scrubber span')).toHaveText(world.at);
      // four live drops, each with this side's pieces
      await expect(page.locator('.hs-drop')).toHaveCount(4);
      await expect(page.getByRole('link', { name: new RegExp(`meet the ${world.other}`, 'i') })).toHaveAttribute('href', `/${world.other}`);
      // neither side is framed as religion, evil or horror
      const text = (await page.locator('main').innerText()).toLowerCase();
      for (const word of ['heaven', 'holy', 'divine', 'devil', 'satan', 'hell', 'evil', 'wicked', 'horror', 'sale']) expect(text, word).not.toMatch(new RegExp(`\\b${word}\\b`));
    });

    test('the wall browses with the arrows, the slider and the keyboard', async ({ page }) => {
      await page.goto(`/${world.realm}`);
      const wall = page.locator('#wardrobe'), title = wall.locator('.selected-piece h3'), place = wall.locator('.hs-wardrobe-bar .rail-scrubber span');
      await expect(title).toHaveText(world.middle);
      await wall.getByRole('button', { name: 'Next piece' }).click();
      await expect(title).toHaveText(world.next);
      await expect(place).toHaveText(world.nextAt);
      await wall.getByRole('button', { name: 'Previous piece' }).click();
      await expect(title).toHaveText(world.middle);
      await wall.getByRole('button', { name: `Open ${world.middle}` }).focus();
      await page.keyboard.press('ArrowRight');
      await expect(place).toHaveText(world.nextAt);
      await page.keyboard.press('ArrowLeft');
      await expect(title).toHaveText(world.middle);
      await wall.getByRole('slider', { name: 'Browse the wardrobe' }).fill('0');
      await expect(place).toHaveText(new RegExp(`^01 / 0${world.pieces}$`));
    });

    test('a shirt comes off the rail with its story, turns round, goes back, and leads to its page', async ({ page }) => {
      await page.goto(`/${world.realm}`);
      const wall = page.locator('#wardrobe'), bay = wall.getByRole('button', { name: `Open ${world.middle}` });
      await bay.click();
      const hand = page.getByRole('dialog', { name: world.middle });
      await expect(hand).toBeVisible();
      await expect(hand.getByRole('heading', { name: world.middle })).toBeVisible();
      await expect(hand.getByText(world.pairs)).toBeVisible();
      await hand.getByRole('button', { name: 'Back', exact: true }).click();
      await expect(hand.getByRole('button', { name: 'Back', exact: true })).toHaveAttribute('aria-pressed', 'true');
      await expect(hand.getByRole('img', { name: `${world.middle}, back view` })).toBeVisible();
      await page.keyboard.press('Escape');
      await expect(hand).toBeHidden();
      await expect(bay).toBeFocused();
      await bay.click();
      await hand.getByRole('link', { name: /try it on/i }).click();
      await expect(page).toHaveURL(new RegExp(`/products/${world.realm}-[a-z-]+$`));
    });

    test('the pair link leads to the counterpart, and the header switch to the other world', async ({ page }) => {
      await page.goto(`/${world.realm}`);
      await page.locator('#wardrobe').getByRole('button', { name: `Open ${world.middle}` }).click();
      await page.locator('#wardrobe .rail-pair a').click();
      await expect(page).toHaveURL(new RegExp(`/products/${world.other}-[a-z-]+$`));
      await page.getByRole('navigation', { name: 'Choose a side' }).getByRole('link', { name: world.realm === 'angels' ? 'Angels' : 'Demons' }).click();
      await expect(page).toHaveURL(new RegExp(`/(${world.realm}|products/${world.realm}-[a-z-]+)$`));
      await expect(page.locator('.ad-surface')).toHaveAttribute('data-side', world.realm);
    });
  });
}
