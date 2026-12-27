import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page, type TestInfo } from '@playwright/test';

/**
 * Accessibility: an automated axe pass over the key pages of all three sides (WCAG 2.0 / 2.1 A and AA),
 * a keyboard-only walk through the chrome, the opening's doors and the bag drawer, and a reduced-motion check.
 *
 * Serious and critical violations fail the test. Moderate and minor ones are reported (console and an attachment
 * named "axe-nonblocking") and belong in docs/revamp/qa-findings.md; they never hide a serious one.
 * This file runs in the desktop project only (1440 px wide).
 */
const TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'];

type Violation = { id: string; impact?: string | null; help: string; helpUrl: string; nodes: { target: unknown; html: string; failureSummary?: string }[] };

function describeViolation(violation: Violation): string {
  const nodes = violation.nodes.slice(0, 4).map(node => `    - ${JSON.stringify(node.target)}  ${node.html.replace(/\s+/g, ' ').slice(0, 160)}\n      ${(node.failureSummary ?? '').replace(/\s+/g, ' ').slice(0, 220)}`).join('\n');
  return `[${violation.impact}] ${violation.id}: ${violation.help} (${violation.nodes.length} node${violation.nodes.length === 1 ? '' : 's'}) ${violation.helpUrl}\n${nodes}`;
}

async function settle(page: Page) {
  // The header's client components must be hydrated before a keyboard or axe pass means anything.
  await page.waitForFunction(() => {
    const bag = document.querySelector('.ad-bag-link');
    return Boolean(bag) && Object.keys(bag as object).some(key => key.startsWith('__reactProps'));
  }, undefined, { timeout: 20_000 });
  // Images in view settle quickly; lazy images far below the fold never start, so do not wait long for them.
  await page.waitForFunction(() => Array.from(document.images).every(image => image.complete || image.getBoundingClientRect().top > window.innerHeight * 2), undefined, { timeout: 4_000 }).catch(() => undefined);
}

async function audit(page: Page, testInfo: TestInfo, label: string) {
  const results = await new AxeBuilder({ page }).withTags(TAGS).exclude('nextjs-portal').analyze();
  const blocking = results.violations.filter(violation => violation.impact === 'serious' || violation.impact === 'critical');
  const other = results.violations.filter(violation => !blocking.includes(violation));
  if (other.length) {
    const text = other.map(violation => describeViolation(violation as Violation)).join('\n');
    console.log(`axe non-blocking findings on ${label}:\n${text}`);
    await testInfo.attach('axe-nonblocking', { body: `${label}\n${text}`, contentType: 'text/plain' });
  }
  expect(blocking.map(violation => describeViolation(violation as Violation)).join('\n'), `${label}: no serious or critical WCAG A/AA violations`).toBe('');
}

async function addToBag(page: Page, slug: string, size: string) {
  await page.goto(`/products/${slug}`);
  await settle(page);
  const buy = page.locator('.buy-box');
  await buy.getByRole('radio', { name: size, exact: true }).check();
  await buy.getByRole('button', { name: 'Add to bag', exact: true }).click();
  const drawer = page.getByRole('dialog', { name: /your bag/i });
  await expect(drawer).toBeVisible();
  await drawer.getByRole('button', { name: 'Continue shopping' }).click();
  await expect(drawer).toBeHidden();
}

test.describe('axe: WCAG 2 A/AA on the key pages, all three sides', () => {
  const pages: { label: string; path: string }[] = [
    { label: 'opening (neutral)', path: '/' },
    { label: 'Angels world', path: '/angels' },
    { label: 'Demons world', path: '/demons' },
    { label: 'Shop All (neutral)', path: '/shop' },
    { label: 'Shop, Angels filter', path: '/shop?side=angels' },
    { label: 'Shop, Demons filter', path: '/shop?side=demons' },
    { label: 'product page, Angels piece', path: '/products/angels-heaven' },
    { label: 'product page, Demons piece', path: '/products/demons-sin' },
    { label: 'track an order (neutral)', path: '/track' },
    { label: 'lookbook (neutral)', path: '/lookbook' },
    { label: 'our story (neutral)', path: '/our-story' },
    { label: 'FAQs (neutral)', path: '/help/faqs' },
    { label: 'After Hours landing (neutral)', path: '/after-hours' },
  ];
  for (const { label, path } of pages) {
    test(`${label} (${path})`, async ({ page }, testInfo) => {
      await page.goto(path);
      await settle(page);
      await audit(page, testInfo, `${label} ${path}`);
    });
  }

  test('the bag page with a piece in the bag', async ({ page }, testInfo) => {
    await addToBag(page, 'angels-heaven', 'M');
    await page.goto('/cart');
    await settle(page);
    await expect(page.locator('.ad-cart-line')).toHaveCount(1);
    await audit(page, testInfo, 'bag page /cart with one piece');
  });

  test('the bag drawer, open, with a piece in it', async ({ page }, testInfo) => {
    await page.goto('/products/demons-sin');
    await settle(page);
    const buy = page.locator('.buy-box');
    await buy.getByRole('radio', { name: 'M', exact: true }).check();
    await buy.getByRole('button', { name: 'Add to bag', exact: true }).click();
    await expect(page.getByRole('dialog', { name: /your bag/i })).toBeVisible();
    await audit(page, testInfo, 'bag drawer open on a Demons product page');
  });

  test('checkout, step 1 (contact), with a piece in the bag', async ({ page }, testInfo) => {
    await addToBag(page, 'demons-fire', 'L');
    await page.goto('/checkout');
    await expect(page.getByRole('heading', { level: 1, name: /Make it yours/ })).toBeVisible();
    await expect(page.getByLabel('Email address')).toBeVisible();
    await audit(page, testInfo, 'checkout step 1 /checkout');
  });
});

/** The header's bag button: its accessible name starts with the visible "Bag" and the count ("Bag 2 pieces, open"). */
const isBag = (name: string) => /^bag [0-9]+ pieces?, open$/i.test(name);

/** Where focus is: inside the named dialog, on the page behind it, or nowhere (the browser's own controls). */
async function where(page: Page, dialog: string): Promise<'dialog' | 'page' | 'browser'> {
  return page.evaluate(selector => {
    const element = document.activeElement;
    if (!element || element === document.body || element === document.documentElement) return 'browser';
    return element.closest(selector) ? 'dialog' : 'page';
  }, dialog);
}

test.describe('keyboard only', () => {
  /** Focus must be drawn: an outline or a ring, never `outline: none` without a replacement. */
  async function focusIndicator(page: Page) {
    return page.evaluate(() => {
      const element = document.activeElement as HTMLElement | null;
      if (!element || element === document.body) return { ok: false, label: 'nothing is focused' };
      const style = getComputedStyle(element);
      const outline = style.outlineStyle !== 'none' && parseFloat(style.outlineWidth) > 0;
      const ring = style.boxShadow !== 'none' && style.boxShadow !== '';
      const label = (element.getAttribute('aria-label') || element.textContent || element.tagName).replace(/\s+/g, ' ').trim().slice(0, 40);
      return { ok: outline || ring, label };
    });
  }

  async function tabUntil(page: Page, matches: (active: { text: string; href: string; cls: string; tag: string }) => boolean, limit = 40) {
    const seen: string[] = [];
    for (let step = 0; step < limit; step += 1) {
      await page.keyboard.press('Tab');
      const active = await page.evaluate(() => {
        const element = document.activeElement as HTMLElement | null;
        return { text: (element?.getAttribute('aria-label') || element?.textContent || '').replace(/\s+/g, ' ').trim(), href: element?.getAttribute('href') ?? '', cls: String(element?.className ?? ''), tag: element?.tagName ?? '' };
      });
      seen.push(`${active.tag.toLowerCase()}:${active.text.slice(0, 24) || active.href}`);
      if (matches(active)) return { found: true as const, seen };
    }
    return { found: false as const, seen };
  }

  test('the header, the side switch and the opening doors are reached in a sensible order, each with a visible focus', async ({ page }) => {
    await page.goto('/');
    await settle(page);
    const expected: { name: string; test: (a: { text: string; href: string; cls: string }) => boolean }[] = [
      { name: 'skip link', test: a => a.href === '#main-content' },
      { name: 'brand', test: a => a.href === '/' && /home/i.test(a.text) },
      { name: 'Shop All', test: a => a.href === '/shop' },
      { name: 'Lookbook', test: a => a.href === '/lookbook' },
      { name: 'Our Story', test: a => a.href === '/our-story' },
      { name: 'switch: Angels', test: a => a.href === '/angels' && /^angels$/i.test(a.text) },
      { name: 'switch: Demons', test: a => a.href === '/demons' && /^demons$/i.test(a.text) },
      { name: 'Account', test: a => a.href === '/account' },
      { name: 'Bag', test: a => isBag(a.text) },
      { name: 'door: Enter Angels', test: a => a.href === '/angels' && /enter angels/i.test(a.text) },
      { name: 'door: Enter Demons', test: a => a.href === '/demons' && /enter demons/i.test(a.text) },
    ];
    // The page may or may not offer "After Hours" in the primary navigation, so each stop is searched for in order.
    for (const stop of expected) {
      const result = await tabUntil(page, stop.test, 8);
      expect(result.found, `Tab reaches "${stop.name}" next (saw ${result.seen.join(' > ')})`).toBe(true);
      const indicator = await focusIndicator(page);
      expect(indicator.ok, `"${stop.name}" shows a visible focus indicator (${indicator.label})`).toBe(true);
    }
  });

  test('Enter on a door walks into that side; Enter on the other door walks into the other', async ({ page }) => {
    for (const [door, path] of [['Enter Angels', '/angels'], ['Enter Demons', '/demons']] as const) {
      await page.goto('/');
      await settle(page);
      const result = await tabUntil(page, a => new RegExp(door, 'i').test(a.text), 20);
      expect(result.found, `Tab reaches "${door}"`).toBe(true);
      await page.keyboard.press('Enter');
      await expect(page).toHaveURL(new RegExp(`${path}$`));
      await expect(page.getByRole('heading', { level: 1, name: path === '/angels' ? 'Angels.' : 'Demons.' })).toBeVisible();
    }
  });

  test('the side switch works from the keyboard and marks the current side', async ({ page }) => {
    await page.goto('/angels');
    await settle(page);
    const result = await tabUntil(page, a => a.href === '/demons' && /^demons$/i.test(a.text), 20);
    expect(result.found, `Tab reaches the Demons link of the switch (saw ${result.seen.join(' > ')})`).toBe(true);
    await page.keyboard.press('Enter');
    await expect(page).toHaveURL(/\/demons$/);
    await expect(page.getByRole('navigation', { name: 'Choose a side' }).locator('[aria-current="page"]')).toHaveText('Demons');
  });

  test('the bag drawer opens from the keyboard, holds focus, closes with Escape and gives focus back to the bag button', async ({ page }) => {
    await page.goto('/shop');
    await settle(page);
    const found = await tabUntil(page, a => isBag(a.text), 20);
    expect(found.found, `Tab reaches the bag button (saw ${found.seen.join(' > ')})`).toBe(true);
    await page.keyboard.press('Enter');
    const drawer = page.getByRole('dialog', { name: /your bag/i });
    await expect(drawer).toBeVisible();
    // Focus moves into the drawer (the close button first) and never reaches the page behind while tabbing around.
    // A native modal dialog may hand focus to the browser's own controls between its last and first stop; that is fine.
    await expect.poll(() => where(page, 'dialog.ad-drawer')).toBe('dialog');
    // While the bag is being fetched, its close button is the only control.
    await expect(drawer.locator('.ad-drawer-body')).toHaveAttribute('aria-busy', 'false');
    const visited = new Set<string>();
    for (let step = 0; step < 8; step += 1) {
      await page.keyboard.press(step < 5 ? 'Tab' : 'Shift+Tab');
      const place = await where(page, 'dialog.ad-drawer');
      expect(place, `stop ${step + 1} is never the page behind the open drawer`).not.toBe('page');
      if (place === 'dialog') visited.add(await page.evaluate(() => (document.activeElement?.getAttribute('aria-label') || document.activeElement?.textContent || '').trim()));
    }
    expect(visited.size, 'keyboard can reach more than one control inside the drawer').toBeGreaterThan(1);
    for (let step = 0; step < 4 && (await where(page, 'dialog.ad-drawer')) !== 'dialog'; step += 1) await page.keyboard.press('Tab');
    await page.keyboard.press('Escape');
    await expect(drawer).toBeHidden();
    await expect.poll(() => page.evaluate(() => (document.activeElement as HTMLElement | null)?.classList.contains('ad-bag-link') ?? false), { message: 'focus returns to the bag button' }).toBe(true);
    // Page behind is usable again: Tab moves on from the bag button.
    await page.keyboard.press('Tab');
    expect(await page.evaluate(() => document.activeElement !== document.body)).toBe(true);
  });

  test.describe('on a phone', () => {
    test.use({ viewport: { width: 390, height: 844 }, hasTouch: true });
    test('the menu opens from the keyboard, traps focus, closes with Escape and returns focus to its button', async ({ page }) => {
      await page.goto('/');
      await settle(page);
      const found = await tabUntil(page, a => /open menu/i.test(a.text), 6);
      expect(found.found, `Tab reaches the menu button (saw ${found.seen.join(' > ')})`).toBe(true);
      await page.keyboard.press('Enter');
      const menu = page.getByRole('dialog', { name: 'Menu' });
      await expect(menu).toBeVisible();
      const visited = new Set<string>();
      for (let step = 0; step < 8; step += 1) {
        await page.keyboard.press('Tab');
        const place = await where(page, 'dialog.ad-menu');
        expect(place, `stop ${step + 1} is never the page behind the open menu`).not.toBe('page');
        if (place === 'dialog') visited.add(await page.evaluate(() => (document.activeElement?.getAttribute('aria-label') || document.activeElement?.textContent || '').trim()));
      }
      expect(visited.size, 'keyboard can reach more than one control inside the menu').toBeGreaterThan(1);
      await page.keyboard.press('Escape');
      await expect(menu).toBeHidden();
      await expect.poll(() => page.evaluate(() => (document.activeElement as HTMLElement | null)?.classList.contains('ad-menu-toggle') ?? false), { message: 'focus returns to the menu button' }).toBe(true);
    });
  });
});

test.describe('reduced motion', () => {
  const surfaces = ['/', '/angels', '/demons', '/shop'];

  async function runningAnimations(page: Page) {
    return page.evaluate(() => {
      const surface = document.querySelector('.ad-surface');
      return document.getAnimations()
        .filter(animation => animation.playState === 'running')
        .filter(animation => {
          const target = (animation.effect as KeyframeEffect | null)?.target ?? null;
          return Boolean(target && surface && surface.contains(target));
        })
        .map(animation => {
          const target = (animation.effect as KeyframeEffect).target as Element;
          const name = (animation as CSSAnimation).animationName ?? (animation as CSSTransition).transitionProperty ?? animation.constructor.name;
          return `${target.tagName.toLowerCase()}.${String(target.className).split(' ')[0]} ${name}`;
        });
    });
  }

  test.describe('reduce', () => {
    test.use({ reducedMotion: 'reduce' });
    test('a shirt taken off the rail shows its card at once', async ({ page }) => {
      await page.goto('/angels');
      await settle(page);
      await page.locator('#wardrobe .rail-piece').first().click();
      expect(await runningAnimations(page)).toEqual([]);
      await expect(page.locator('.hs-hand')).toHaveCSS('opacity', '1');
    });
    for (const path of surfaces) {
      test(`${path}: nothing inside the page surface is animating`, async ({ page }) => {
        await page.goto(path);
        await settle(page);
        // Give any entrance that is NOT disabled time to start; then nothing may be running.
        await page.waitForTimeout(400);
        expect(await runningAnimations(page), `running CSS animations under .ad-surface on ${path}`).toEqual([]);
        const moving = await page.evaluate(() => Array.from(document.querySelectorAll('.ad-surface, .ad-surface *'))
          .filter(element => { const style = getComputedStyle(element); return style.animationName !== 'none' && style.animationPlayState === 'running' && parseFloat(style.animationDuration) > 0; })
          .map(element => `${element.tagName.toLowerCase()}.${String(element.className).split(' ')[0]} ${getComputedStyle(element).animationName}`));
        expect(moving, `elements that still declare a running animation on ${path}`).toEqual([]);
        // Content is never left invisible by a disabled entrance.
        await expect(page.getByRole('heading', { level: 1 }).first()).toHaveCSS('opacity', '1');
      });
    }
  });

  test.describe('no preference (control: the check can see motion when it is allowed)', () => {
    test.use({ reducedMotion: 'no-preference' });
    test('a shirt taken off the rail brings its card in with a movement when motion is allowed', async ({ page }) => {
      await page.goto('/angels');
      await settle(page);
      await page.locator('#wardrobe .rail-piece').first().click();
      expect((await runningAnimations(page)).some(name => /hs-hand/.test(name)), 'the card beside the shirt slides in').toBe(true);
    });
  });
});
