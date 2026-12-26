import { readFileSync } from 'node:fs';
import { expect, test } from '@playwright/test';

type Piece = { id: string; realm: 'angels' | 'demons' };
const catalog: Piece[] = JSON.parse(readFileSync('packages/catalog/catalog.json', 'utf8'));
const overlay = JSON.parse(readFileSync('packages/catalog/pairs.json', 'utf8')) as {
  pairs: Record<string, { name: string; angel: string | null; demon: string | null }>;
  pieces: Record<string, { displayName: string }>;
};
const counterpartOf = (id: string) => {
  const pair = Object.values(overlay.pairs).find(item => item.angel === id || item.demon === id)!;
  return (pair.angel === id ? pair.demon : pair.angel);
};

test.describe('every product tells its story and offers THE OTHER SIDE', () => {
  for (const piece of catalog) {
    test(`${piece.id}`, async ({ page }) => {
      const name = overlay.pieces[piece.id].displayName;
      const other = counterpartOf(piece.id);
      await page.goto(`/products/${piece.id}`);
      await expect(page.locator('.ad-surface')).toHaveAttribute('data-side', piece.realm);
      await expect(page.getByRole('heading', { level: 1, name })).toBeVisible();
      // THE IDEA, then the Angel and Demon readings of it, in that order.
      await expect(page.locator('#idea-title')).toContainText('asked from both sides');
      await expect(page.locator('#readings-title')).toHaveText('Two readings of one idea');
      await expect(page.locator('.hs-reading')).toHaveCount(2);
      await expect(page.locator('.hs-reading').first()).toHaveAttribute('data-realm', 'angels');
      await expect(page.locator('.hs-reading').last()).toHaveAttribute('data-realm', 'demons');
      await expect(page.locator('.hs-reading[data-current]')).toHaveCount(1);
      await expect(page.locator(`.hs-reading[data-current][data-realm="${piece.realm}"]`)).toContainText('This piece');
      const otherSide = page.locator('#the-other-side').locator('xpath=ancestor::section[1]');
      await expect(otherSide).toBeVisible();
      if (other) {
        await expect(otherSide.getByRole('link', { name: /^Move to/ })).toHaveAttribute('href', `/products/${other}`);
        await expect(page.getByRole('navigation', { name: 'Choose a side' }).getByRole('link', { name: piece.realm === 'angels' ? 'Demons' : 'Angels' })).toHaveAttribute('href', `/products/${other}`);
      } else {
        await expect(otherSide.getByRole('heading', { name: 'Still being made.' })).toBeVisible();
        await expect(page.getByRole('navigation', { name: 'Choose a side' }).getByRole('link', { name: piece.realm === 'angels' ? 'Demons' : 'Angels' })).toHaveAttribute('href', `/${piece.realm === 'angels' ? 'demons' : 'angels'}`);
      }
      // seven planned construction details; none presented as final
      await expect(page.locator('.hs-quality > div')).toHaveCount(7);
      await expect(page.locator('.hs-quality .ad-chip', { hasText: 'Planned' })).toHaveCount(7);
      await expect(page.getByText(/settled after finished samples have been worn and tested/i)).toBeVisible();
    });
  }

  test('the chosen size and view carry across to the other side', async ({ page }) => {
    await page.goto('/products/angels-heaven?size=M&view=front');
    await expect(page.locator('#the-other-side').locator('xpath=ancestor::section[1]').getByRole('link', { name: /^Move to Demons/ })).toHaveAttribute('href', '/products/demons-sin?size=M&view=front');
    await expect(page.getByRole('navigation', { name: 'Choose a side' }).getByRole('link', { name: 'Demons' })).toHaveAttribute('href', '/products/demons-sin?size=M&view=front');
  });

  test('moving to the other side keeps the visitor on the pair and flips the world', async ({ page }) => {
    await page.goto('/products/demons-fire');
    await page.locator('#the-other-side').locator('xpath=ancestor::section[1]').getByRole('link', { name: /^Move to Angels/ }).click();
    await expect(page).toHaveURL(/\/products\/angels-light$/);
    await expect(page.locator('.ad-surface')).toHaveAttribute('data-side', 'angels');
    await expect(page.getByRole('heading', { level: 1, name: 'Inner Radiance' })).toBeVisible();
  });

  test('the legacy title is never shown, and the printed slogan only appears as quoted artwork text', async ({ page }) => {
    await page.goto('/products/angels-heaven');
    const body = await page.locator('main').innerText();
    expect(body).not.toMatch(/Heaven Worn/);
    const quoted = await page.locator('q[data-printed-slogan]').allInnerTexts();
    expect(quoted.join(' ')).toContain('Heaven looks good on you');
    let outside = body;
    for (const text of quoted) outside = outside.split(text).join(' ');
    expect(outside.toLowerCase()).not.toMatch(/\bheaven\b/);
  });

  test('delivery, returns and size are summarised with visible to-be-confirmed facts', async ({ page }) => {
    await page.goto('/products/demons-wicked');
    const summary = page.locator('.ad-delivery');
    await expect(summary.locator('.ad-chip')).toHaveCount(4);
    await expect(summary.getByText('Delivery window: to be confirmed')).toBeVisible();
  });
});
