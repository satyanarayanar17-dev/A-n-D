'use client';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { catalog } from '@angels-demons/catalog';
import { orderProductImage } from '@/lib/product-data';
import { money } from '@/lib/validation';
import { useCart } from './cart-provider';
import { useRealm } from './realm-provider';
import { CartControls } from './cart-controls';
import { ProductImage } from './product-image';

export function BagDrawer() {
  const { cart, isOpen, refreshing, mutationPending, closeBag, refreshCart, returnFocusRef } = useCart();
  const { realm } = useRealm();
  const [present, setPresent] = useState(false);
  const dialog = useRef<HTMLDialogElement>(null);
  const openingOrigin = useRef<HTMLElement | null>(null);
  const previousOverflow = useRef<string | null>(null);
  const focusFrame = useRef(0);
  const focusObserver = useRef<MutationObserver | null>(null);
  const finishClose = () => {
    const element = dialog.current;
    if (element?.open) element.close();
    setPresent(false);
    if (previousOverflow.current !== null) {
      document.body.style.overflow = previousOverflow.current;
      previousOverflow.current = null;
    }
    const origin = openingOrigin.current;
    openingOrigin.current = null;
    cancelAnimationFrame(focusFrame.current);
    focusObserver.current?.disconnect();
    focusObserver.current = null;
    // Wait until the native modal and the wardrobe's inert state have both cleared.
    // Adding from product focus can also detach the original purchase button.
    const restoreFocus = () => {
      focusFrame.current = 0;
      if (dialog.current?.open) return;
      const preferred = origin?.isConnected
        ? origin.matches(':disabled') ? origin.closest('form')?.querySelector<HTMLElement>('input:not(:disabled):not([type=hidden]),a[href],button:not(:disabled)') : origin
        : null;
      const target = preferred && !preferred.closest('[inert]')
        ? preferred
        : document.querySelector<HTMLElement>('.site-header .bag-link');
      if (!target || target.closest('[inert]')) {
        // Query navigation can commit after the cart state. Observe that commit
        // instead of guessing a timeout or focusing an inert control.
        if (!focusObserver.current) {
          focusObserver.current = new MutationObserver(() => {
            if (!focusFrame.current) focusFrame.current = requestAnimationFrame(restoreFocus);
          });
          focusObserver.current.observe(document.body, { subtree: true, childList: true, attributes: true, attributeFilter: ['inert'] });
        }
        return;
      }
      focusObserver.current?.disconnect();
      focusObserver.current = null;
      target?.focus({ preventScroll: true });
    };
    focusFrame.current = requestAnimationFrame(restoreFocus);
  };
  useEffect(() => {
    const element = dialog.current;
    if (!element) return;
    if (!isOpen && !element.open) return;
    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    let cancelled = false;
    if (isOpen) {
      setPresent(true);
      cancelAnimationFrame(focusFrame.current);
      focusFrame.current = 0;
      focusObserver.current?.disconnect();
      focusObserver.current = null;
      openingOrigin.current = returnFocusRef.current;
      if (previousOverflow.current === null) previousOverflow.current = document.body.style.overflow;
      if (!element.open) element.showModal();
      document.body.style.overflow = 'hidden';
    } else if (reducedMotion) {
      finishClose();
      return;
    }
    if (reducedMotion) return;
    const animation = element.animate(
      isOpen ? [{ transform: 'translateX(100%)' }, { transform: 'translateX(0)' }] : [{ transform: 'translateX(0)' }, { transform: 'translateX(100%)' }],
      { duration: isOpen ? 350 : 220, easing: isOpen ? 'cubic-bezier(.22,1,.36,1)' : 'cubic-bezier(.4,0,1,1)', fill: 'forwards' },
    );
    if (!isOpen) void animation.finished.then(() => { if (!cancelled) finishClose(); }).catch(() => { /* A reopen or unmount cancels the closing animation. */ });
    return () => {
      cancelled = true;
      animation.cancel();
    };
  }, [isOpen, returnFocusRef]);
  useEffect(() => () => {
    cancelAnimationFrame(focusFrame.current);
    focusObserver.current?.disconnect();
    focusObserver.current = null;
    if (dialog.current?.open) dialog.current.close();
    if (previousOverflow.current !== null) document.body.style.overflow = previousOverflow.current;
    previousOverflow.current = null;
  }, []);
  const order = cart.order;
  return <dialog ref={dialog} className="bag-drawer" data-realm={realm} aria-labelledby="drawer-title" onCancel={event => { event.preventDefault(); closeBag(); }} onClick={event => { if (event.target === event.currentTarget && (event.clientX < event.currentTarget.getBoundingClientRect().left || event.clientY < event.currentTarget.getBoundingClientRect().top)) closeBag(); }}>
    {(isOpen || present) && <><div className="drawer-heading"><h2 id="drawer-title">Your bag <span>{order?.totalQuantity ?? 0}</span></h2><button type="button" className="drawer-close" onClick={closeBag} aria-label="Close bag" autoFocus>×</button></div>
    <div className="drawer-body" aria-busy={refreshing || mutationPending}>
      {refreshing && <p className="drawer-status" role="status">Updating your selection…</p>}
      {!cart.online && <div className="drawer-service" role="status"><p>The shop is taking a moment. Your saved bag has not been cleared.</p><button type="button" className="text-link" onClick={() => void refreshCart()} disabled={refreshing || mutationPending}>Try again ↗</button></div>}
      {order?.lines.length ? <div className="drawer-lines">{order.lines.map(line => <article className="drawer-line" key={line.id}>
        <Link className="drawer-art" href={`/products/${line.productVariant.product.slug}`} onClick={closeBag}><ProductImage source={orderProductImage(line.productVariant.product, line.featuredAsset, catalog)} alt={line.productVariant.product.name} width="160" height="190" /></Link>
        <div className="drawer-line-copy"><p className="eyebrow">{line.productVariant.product.customFields?.realm ?? 'Collection'}</p><h3><Link href={`/products/${line.productVariant.product.slug}`} onClick={closeBag}>{line.productVariant.product.name}</Link></h3><p className="drawer-variant">{line.productVariant.name}</p><p className="drawer-price">{money(line.linePriceWithTax, order.currencyCode)}</p><CartControls id={line.id} quantity={line.quantity} title={line.productVariant.product.name} idPrefix="drawer" /></div>
      </article>)}</div> : cart.online && !refreshing ? <div className="drawer-empty"><img className="empty-symbol" src={`/media/realm/${realm}.png`} width="72" height="76" alt="" /><span className="eyebrow">Room for your next expression</span><h3>A wardrobe begins<br />with <em>one piece.</em></h3><p>Find the side that speaks to you.</p><button type="button" className="text-link" onClick={closeBag}>Keep exploring ↗</button></div> : null}
    </div>
    {order?.lines.length ? <div className="drawer-summary"><div><span>Subtotal · {order.totalQuantity} {order.totalQuantity === 1 ? 'piece' : 'pieces'}</span><strong>{money(order.subTotalWithTax, order.currencyCode)}</strong></div><p>Delivery is calculated at checkout.</p><Link href="/checkout" className="primary-button" onClick={closeBag}>Continue to local checkout <span aria-hidden="true">↗</span></Link><Link href="/cart" className="drawer-full-bag" onClick={closeBag}>View your bag</Link><p className="purchase-note">Local test store · Sample prices · No real payments</p></div> : <p className="drawer-footnote">Two sides. One you.</p>}</>}
  </dialog>;
}
