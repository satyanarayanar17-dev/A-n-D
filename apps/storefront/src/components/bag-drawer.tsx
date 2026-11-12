'use client';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { catalog } from '@angels-demons/catalog';
import { orderProductImage } from '@/lib/product-data';
import { sizeLabel } from '@/lib/order-lines';
import { realmLabel } from '@/lib/side';
import { money } from '@/lib/validation';
import { useCart } from './cart-provider';
import { CartControls } from './cart-controls';
import { ProductImage } from './product-image';
import { BrandMark } from './brand/brand-mark';
import '@/styles/bag.css';

export function BagDrawer() {
  const { cart, isOpen, refreshing, mutationPending, closeBag, refreshCart, returnFocusRef } = useCart();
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
        : document.querySelector<HTMLElement>('.ad-header .ad-bag-link');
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
  const count = order?.totalQuantity ?? 0;
  return <dialog ref={dialog} className="ad-drawer" data-side="both" aria-labelledby="drawer-title" onCancel={event => { event.preventDefault(); closeBag(); }} onClick={event => { if (event.target === event.currentTarget && (event.clientX < event.currentTarget.getBoundingClientRect().left || event.clientY < event.currentTarget.getBoundingClientRect().top)) closeBag(); }}>
    {(isOpen || present) && <>
      <header className="ad-drawer-head">
        <h2 id="drawer-title">Your bag <span className="ad-drawer-count">{count}</span></h2>
        <button type="button" className="ad-drawer-close" onClick={closeBag} aria-label="Close bag" autoFocus>&times;</button>
      </header>
      <div className="ad-drawer-body" aria-busy={refreshing || mutationPending}>
        {refreshing && <p className="ad-drawer-status" role="status">Updating your selection…</p>}
        {!cart.online && <div className="ad-drawer-service" role="status"><p>The shop is taking a moment. Your saved bag has not been cleared.</p><button type="button" className="ad-link" onClick={() => void refreshCart()} disabled={refreshing || mutationPending}>Try again <span aria-hidden="true">↗</span></button></div>}
        {order?.lines.length ? <ul className="ad-drawer-lines">{order.lines.map(line => {
          const product = line.productVariant.product;
          const side = line.display?.side ?? null;
          const name = line.display?.name ?? product.name;
          return <li className="ad-drawer-line" key={line.id} data-line-side={side ?? undefined}>
            <Link className="ad-drawer-art" href={`/products/${product.slug}`} onClick={closeBag}><ProductImage source={orderProductImage(product, line.featuredAsset, catalog)} alt={name} width="160" height="190" /></Link>
            <div className="ad-drawer-copy">
              {side && <span className="ad-side-tag">{realmLabel(side)}</span>}
              <Link className="ad-drawer-name" href={`/products/${product.slug}`} onClick={closeBag}>{name}</Link>
              <span className="ad-drawer-meta">{sizeLabel(line.productVariant.name)}{line.display?.dropLabel ? ` · ${line.display.dropLabel}` : ''}</span>
              <strong className="ad-drawer-price">{money(line.linePriceWithTax, order.currencyCode)}</strong>
              <CartControls id={line.id} quantity={line.quantity} title={name} idPrefix="drawer" />
            </div>
          </li>;
        })}</ul> : cart.online && !refreshing ? <div className="ad-drawer-empty"><BrandMark className="ad-drawer-emblem" /><p className="ad-eyebrow">Room for your next expression</p><h3>A wardrobe begins<br />with <em>one piece.</em></h3><p className="ad-muted">Find the side that speaks to you.</p><button type="button" className="ad-button" onClick={closeBag}>Keep exploring</button></div> : null}
      </div>
      {order?.lines.length ? <footer className="ad-drawer-foot">
        <div className="ad-drawer-subtotal"><span>Subtotal · {count} {count === 1 ? 'piece' : 'pieces'}</span><strong>{money(order.subTotalWithTax, order.currencyCode)}</strong></div>
        <p className="ad-muted">Delivery is added at checkout, once you choose a method.</p>
        <Link href="/checkout" className="ad-button ad-button--primary" onClick={closeBag}>Checkout <span aria-hidden="true">↗</span></Link>
        <div className="ad-drawer-secondary">
          <Link href="/cart" className="ad-button" onClick={closeBag}>View bag</Link>
          <button type="button" className="ad-button" onClick={closeBag}>Continue shopping</button>
        </div>
      </footer> : <p className="ad-drawer-footnote">Two sides. One you.</p>}
    </>}
  </dialog>;
}
