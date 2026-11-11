'use client';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { useCart } from './cart-provider';
import { useRealm, type Realm } from './realm-provider';
import { RealmIcon } from './realm-icon';
import { UiIcon } from './ui-icon';

type RealmProduct = { id: string; realm: Realm };
export function Header({ realm: explicitRealm, onRealmChange, realmProducts, currentProductId }: {
  realm?: string;
  onRealmChange?: (realm: Realm) => void;
  realmProducts?: RealmProduct[];
  currentProductId?: string;
}) {
  const { realm: activeRealm, requestedRealm, transitionRealm, phase } = useRealm();
  const realm = explicitRealm === 'angels' || explicitRealm === 'demons' ? explicitRealm : activeRealm;
  const { cart, openBag } = useCart();
  const [menuOpen, setMenuOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const searchButton = useRef<HTMLButtonElement>(null);
  const searchInput = useRef<HTMLInputElement>(null);
  const toggle = useRef<HTMLButtonElement>(null);
  const menuButton = useRef<HTMLButtonElement>(null);
  const pathname = usePathname();
  const previousPath = useRef(pathname);
  const searchParams = useSearchParams();
  const searchable = pathname === '/collections' || pathname.startsWith('/products/');
  const router = useRouter();
  useEffect(() => { if (searchOpen) searchInput.current?.focus(); }, [searchOpen]);
  useEffect(() => {
    // An initial effect must not close a search opened by the first replayed click.
    if (previousPath.current !== pathname || !searchable) setSearchOpen(false);
    previousPath.current = pathname;
    if (searchable && location.hash === '#collection-search') setSearchOpen(true);
  }, [pathname, searchable]);

  useEffect(() => {
    setMenuOpen(false);
    try {
      if (currentProductId) {
        const stored = JSON.parse(localStorage.getItem('ad-wardrobe-selection') ?? '{}');
        localStorage.setItem('ad-wardrobe-selection', JSON.stringify({ ...stored, [realm]: currentProductId }));
      }
      if (sessionStorage.getItem('ad-restore-realm-focus') === 'true') {
        sessionStorage.removeItem('ad-restore-realm-focus'); toggle.current?.focus({ preventScroll: true });
      }
    } catch { /* Optional storage never blocks navigation. */ }
  }, [pathname, currentProductId, realm]);

  function switchRealm() {
    const next: Realm = requestedRealm === 'angels' ? 'demons' : 'angels';
    setMenuOpen(false);
    transitionRealm(next, () => {
      if (onRealmChange) { onRealmChange(next); return; }
      if (pathname.startsWith('/products/') && realmProducts) {
        let remembered = '';
        try { remembered = JSON.parse(localStorage.getItem('ad-wardrobe-selection') ?? '{}')?.[next] ?? ''; sessionStorage.setItem('ad-restore-realm-focus', 'true'); } catch { /* Optional storage. */ }
        const product = realmProducts.find(item => item.realm === next && item.id === remembered) ?? realmProducts.find(item => item.realm === next);
        router.push(product ? `/products/${encodeURIComponent(product.id)}?view=3d` : `/collections?realm=${next}`, { scroll: false });
      }
    }, pathname.startsWith('/products/') && !!realmProducts && next !== realm);
  }
  const checkout = pathname === '/checkout';
  return <div className="site-chrome" onKeyDown={event => { if (event.key !== 'Escape') return; if (searchOpen) { setSearchOpen(false); searchButton.current?.focus(); } else if (menuOpen) { setMenuOpen(false); menuButton.current?.focus(); } }}>
    <header className="site-header">
      <div className="brand-navigation"><Link className="brand" href={`/?realm=${realm}`} aria-label="Angels and Demons home">
        <img src={`/legacy/assets/angels-demons-brand/mark-${realm}.svg`} width="35" height="42" alt="" />
        <span>Angels <i>&</i> Demons</span>
      </Link><nav className="editorial-navigation" aria-label="Shop navigation"><Link href={`/collections?realm=${realm}`}>Shop</Link><Link href={`/?realm=${realm}#story`}>Our story</Link></nav></div>
        <button ref={toggle} type="button" role="switch" aria-checked={realm === 'demons'} aria-label="Demons realm" className="realm-toggle" onClick={switchRealm} title={`${checkout ? 'Switch to' : 'Explore'} ${requestedRealm === 'angels' ? 'Demons' : 'Angels'}${checkout ? ' theme' : ''}`}>
          <RealmIcon realm={realm} phase={phase} paused={false} />
          <span className="realm-toggle-caption">{realm}</span>
        </button>
      <nav aria-label="Main navigation">
        {searchable && <button ref={searchButton} className="search-nav" type="button" aria-label="Open search" aria-expanded={searchOpen} aria-controls="top-search" onClick={() => { setSearchOpen(value => !value); setMenuOpen(false); }}><UiIcon name="search" /><span>Search</span></button>}
        <Link className="account-nav" href="/account"><UiIcon name="user" /><span>Account</span></Link>
        <button type="button" className="bag-link" onClick={() => openBag()} aria-haspopup="dialog" aria-label={`Open bag, ${cart.order?.totalQuantity ?? 0} pieces`}><UiIcon name="bag" /><span className="bag-word">Bag</span><span className="bag-count">{cart.order?.totalQuantity ?? 0}</span></button>
        <button ref={menuButton} type="button" className="mobile-menu-toggle" aria-label={menuOpen ? 'Close menu' : 'Open menu'} aria-expanded={menuOpen} aria-controls="mobile-navigation" onClick={() => setMenuOpen(value => !value)}><UiIcon name={menuOpen ? 'close' : 'menu'} /></button>
      </nav>
    </header>
    <nav id="mobile-navigation" className="mobile-navigation" aria-label="Mobile navigation" hidden={!menuOpen}>{[
      ['All pieces', `/collections?realm=${realm}`], ['Signature', `/collections?realm=${realm}&style=slogan`], ['Bloom', `/collections?realm=${realm}&style=bloom`], ['Our story', `/?realm=${realm}#story`], ['Your account', '/account'], ['Your bag', '/cart'],
    ].map(([label, href]) => <Link key={label} onClick={() => setMenuOpen(false)} href={href}>{label}<UiIcon name="arrow" /></Link>)}</nav>
    {searchable && <form id="top-search" className="top-search" role="search" aria-label="Collection search" action="/collections" hidden={!searchOpen}><input type="hidden" name="realm" value={realm} /><UiIcon name="search" /><label className="sr-only" htmlFor="top-search-input">Search by name or artwork</label><input key={searchParams.get('q') ?? ''} ref={searchInput} id="top-search-input" type="search" name="q" defaultValue={searchParams.get('q') ?? ''} placeholder="Search the collection" maxLength={120} /><button type="submit" aria-label="Search collection"><UiIcon name="arrow" /></button><button type="button" aria-label="Close search" onClick={() => { setSearchOpen(false); searchButton.current?.focus(); }}><UiIcon name="close" /></button></form>}
    {(menuOpen || searchOpen) && <button type="button" className="navigation-scrim" aria-label="Close navigation" onClick={() => { setMenuOpen(false); setSearchOpen(false); (searchOpen ? searchButton : menuButton).current?.focus(); }} />}
  </div>;
}

export function Footer() {
  const { realm } = useRealm();
  const groups = [
    { title: 'Shop', links: [['All pieces', `/collections?realm=${realm}`], ['Signature', `/collections?realm=${realm}&style=slogan`], ['Bloom', `/collections?realm=${realm}&style=bloom`], ['The living wardrobe', `/?realm=${realm}#wardrobe`]] },
    { title: 'Your account', links: [['Sign in', '/account'], ['Create account', '/account?mode=register'], ['Orders & addresses', '/account#orders'], ['Your bag', '/cart']] },
    { title: 'Customer care', links: [['Sizing & product views', '/help#sizing'], ['Delivery & returns', '/help#delivery'], ['Payments', '/help#payments'], ['The two realms', '/help#preview']] },
  ];
  return <footer className="site-footer"><div className="footer-main"><div className="footer-signature"><img src={`/legacy/assets/angels-demons-brand/mark-${realm}.svg`} width="45" height="50" alt="" /><div><p>Two sides.<br /><em>One you.</em></p><span>Angels & Demons</span></div></div>{groups.map(group => <nav className="footer-link-group" aria-label={group.title} key={group.title}><h2>{group.title}</h2>{group.links.map(([label, href]) => <Link href={href} key={label}>{label}</Link>)}</nav>)}</div><div className="footer-bottom"><span>© {new Date().getFullYear()} Angels & Demons</span><span className="footer-realm">Currently in {realm}</span><Link href="/help#credits">Credits</Link><a href="#top">Back to top ↑</a></div></footer>;
}

export function OfflineNotice() {
  return <div className="service-notice" role="status">The shop is temporarily unavailable. You can still explore the artwork; prices and bag changes will return when the shop reconnects.</div>;
}
