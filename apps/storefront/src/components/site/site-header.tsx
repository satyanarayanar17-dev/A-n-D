'use client';

import { useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { BrandMark } from '@/components/brand/brand-mark';
import { UiIcon } from '@/components/ui-icon';
import { useCart } from '@/components/cart-provider';
import { primaryLinks } from '@/lib/site-map';
import type { Side } from '@/lib/side';
import { SideSwitch } from './side-switch';
import { MobileMenu } from './mobile-menu';

export type Chrome = 'full' | 'minimal';

/**
 * Shared header. `full`: brand, primary navigation, ANGELS | DEMONS, account and bag.
 * `minimal` (checkout and confirmation): brand and bag only, to keep the point of purchase quiet.
 */
export function SiteHeader({ side, chrome = 'full', counterpartHref, variant }: { side: Side; chrome?: Chrome; counterpartHref?: string | null; variant?: 'overlay' }) {
  const { cart, openBag } = useCart();
  const pathname = usePathname();
  const [menuOpen, setMenuOpen] = useState(false);
  const quantity = cart.order?.totalQuantity ?? 0;
  const wordmark = <span className="ad-wordmark">Angels <i>&amp;</i> Demons</span>;
  const bag = (
    <button type="button" className="ad-bag-link" onClick={() => openBag()} aria-haspopup="dialog" aria-label={`Bag ${quantity} ${quantity === 1 ? 'piece' : 'pieces'}, open`}>
      {/* The accessible name starts with the visible text ("Bag" and the count), as WCAG 2.5.3 asks. */}
      <UiIcon name="bag" /><span className="ad-label">Bag</span>{' '}<span className="ad-bag-count">{quantity}</span>
    </button>
  );
  if (chrome === 'minimal') {
    return (
      <header className="ad-header" data-chrome="minimal">
        <div className="ad-header-inner">
          <Link className="ad-brand" href="/" aria-label="Angels &amp; Demons, home"><BrandMark />{wordmark}</Link>
          <div className="ad-actions"><span className="ad-secure">Checkout</span>{bag}</div>
        </div>
      </header>
    );
  }
  return (
    <header className="ad-header" data-chrome="full" data-variant={variant}>
      <div className="ad-header-inner">
        <button type="button" className="ad-menu-toggle" onClick={() => setMenuOpen(true)} aria-label="Open menu" aria-haspopup="dialog"><UiIcon name="menu" /></button>
        <Link className="ad-brand" href="/" aria-label="Angels &amp; Demons, home"><BrandMark />{wordmark}</Link>
        <nav className="ad-nav" aria-label="Primary">
          {primaryLinks().map(link => <Link key={link.id} href={link.href} aria-current={pathname === link.href || pathname.startsWith(`${link.href}/`) ? 'page' : undefined}>{link.label}</Link>)}
        </nav>
        <SideSwitch side={side} counterpartHref={counterpartHref} />
        <div className="ad-actions">
          <Link href="/account" aria-label="Account"><UiIcon name="user" /><span className="ad-label">Account</span></Link>
          {bag}
        </div>
      </div>
      <MobileMenu open={menuOpen} onClose={() => setMenuOpen(false)} />
    </header>
  );
}
