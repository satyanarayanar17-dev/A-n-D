'use client';

import Link from 'next/link';
import { usePathname, useSearchParams } from 'next/navigation';
import { BrandMark } from '@/components/brand/brand-mark';
import { sideCookie, switchTargets, type Realm, type Side } from '@/lib/side';

/** Carry the chosen size and view across a pair swap so "the other side" opens in the same size. */
function withCarry(href: string | null | undefined, params: URLSearchParams): string | null {
  if (!href) return null;
  const carry = new URLSearchParams();
  for (const key of ['size', 'view']) { const value = params.get(key); if (value) carry.set(key, value); }
  const suffix = carry.toString();
  return suffix ? `${href}${href.includes('?') ? '&' : '?'}${suffix}` : href;
}

function remember(realm: Realm) {
  try { document.cookie = sideCookie(realm, location.protocol === 'https:'); } catch { /* A visual preference only. */ }
}

/**
 * ANGELS | DEMONS, always visible while shopping. Two links and the emblem between them. Moving
 * between sides never touches the bag (the cart lives in the commerce session, not in the page).
 */
export function SideSwitch({ side, counterpartHref }: { side: Side; counterpartHref?: string | null }) {
  const pathname = usePathname();
  const params = useSearchParams();
  const targets = switchTargets({ side, pathname, counterpartHref: withCarry(counterpartHref, params) });
  const link = (realm: Realm, label: string) => (
    <Link
      href={targets[realm]}
      transitionTypes={targets.active === realm ? undefined : [targets.transition[realm]]}
      aria-current={targets.active === realm ? 'page' : undefined}
      data-realm={realm}
      onClick={() => remember(realm)}
    >{label}</Link>
  );
  return (
    <nav className="ad-switch" aria-label="Choose a side">
      {link('angels', 'Angels')}
      <BrandMark />
      {link('demons', 'Demons')}
    </nav>
  );
}
