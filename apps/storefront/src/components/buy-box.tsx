'use client';

import { useActionState, useEffect, useId, useRef, useState, type FormEvent } from 'react';
import Link from 'next/link';
import { addToBag, type CartActionState } from '@/app/actions';
import type { Variant } from '@/lib/commerce';
import { money } from '@/lib/validation';
import { availableVariantForSize, reconcileVariantSelection, variantSizeLabel } from '@/lib/buy-box-selection';
import { useCart } from './cart-provider';
import '@/styles/buy-box.css';

export function BuyBox({ variants, initialSize = '', onSizeChange, onAdded }: { variants: Variant[]; initialSize?: string; onSizeChange?: (size: string) => void; onAdded?: () => void | Promise<void> }) {
  const { applyCart, openBag, beginMutation, endMutation, mutationPending } = useCart();
  const submitOrigin = useRef<HTMLElement | null>(null);
  const form = useRef<HTMLFormElement>(null);
  const primary = useRef<HTMLButtonElement>(null);
  const formId = useId();
  const [showDock, setShowDock] = useState(false);
  const requestedSize = useRef(initialSize);
  const [selected, setSelected] = useState(() => availableVariantForSize(variants, initialSize));
  useEffect(() => {
    const requestChanged = requestedSize.current !== initialSize;
    requestedSize.current = initialSize;
    setSelected(current => reconcileVariantSelection(variants, current, initialSize, requestChanged));
  }, [initialSize, variants]);
  const [state, action, pending] = useActionState(async (previous: CartActionState, form: FormData): Promise<CartActionState> => {
    try {
      const result = await addToBag(previous, form);
      if (result.cart) applyCart(result.cart);
      if (result.ok) {
        // Decorative motion must never turn a successful order change into an error.
        try { await onAdded?.(); } catch { /* Continue to the authoritative bag. */ }
        openBag(false, submitOrigin.current);
      }
      return result;
    } catch {
      return { ok: false, message: 'The shop is taking a moment. Check your bag before trying again.' };
    } finally { endMutation(); }
  }, { ok: false, message: '' });
  const active = variants.find(variant => variant.id === selected && variant.stockLevel !== 'OUT_OF_STOCK');
  const price = active ?? variants[0];
  const busy = pending || mutationPending;
  useEffect(() => {
    const node = form.current, button = primary.current;
    if (!node || !button) return;
    const update = () => {
      const action = button.getBoundingClientRect(), bounds = node.getBoundingClientRect();
      setShowDock(bounds.bottom > 122 && !(action.top >= 104 && action.bottom <= innerHeight - 76));
    };
    const observer = new IntersectionObserver(update, { rootMargin: '-104px 0px -76px 0px', threshold: [0, 1] });
    observer.observe(node); observer.observe(button); update();
    window.addEventListener('resize', update);
    return () => { observer.disconnect(); window.removeEventListener('resize', update); };
  }, []);
  const submit = (event: FormEvent<HTMLFormElement>) => {
    if (!beginMutation()) { event.preventDefault(); return; }
    const submitter = (event.nativeEvent as SubmitEvent).submitter;
    submitOrigin.current = submitter instanceof HTMLElement ? submitter : event.currentTarget.querySelector('button');
  };
  return <><form ref={form} id={formId} action={action} className="buy-box" onSubmit={submit}>
    <div className="price-row"><p>{price ? money(price.priceWithTax, price.currencyCode) : 'Price unavailable'}</p><span>Sample price</span></div>
    {variants.length > 0 && <fieldset disabled={busy}><legend>Choose a size</legend><div className="size-options">{variants.map(variant => {
      const size = variantSizeLabel(variant);
      const unavailable = variant.stockLevel === 'OUT_OF_STOCK';
      return <label key={variant.id} className={unavailable ? 'size-option unavailable' : 'size-option'}><input type="radio" name="id" value={variant.id} checked={selected === variant.id} onChange={() => { setSelected(variant.id); onSizeChange?.(size); }} disabled={unavailable} required /><span>{size}</span>{unavailable && <span className="ad-visually-hidden">, unavailable</span>}</label>;
    })}</div></fieldset>}
    <input type="hidden" name="quantity" value="1" />
    <button ref={primary} className="ad-button ad-button--primary ad-buy-submit" disabled={!active || busy || !variants.length}>{pending ? 'Adding to bag…' : !variants.length ? 'Currently unavailable' : active ? 'Add to bag' : 'Choose your size'}<span aria-hidden="true">↗</span></button>
    <div className="ad-form-message" data-state={state.message ? (state.ok ? 'ok' : 'error') : undefined} role="status" aria-live="polite">{state.message}{state.ok && <> <Link href="/cart">View your bag →</Link></>}</div>
  </form><div className="purchase-dock" data-visible={showDock}>
    <div><strong>{price ? money(price.priceWithTax, price.currencyCode) : 'Price unavailable'}</strong><span>{active ? `Size ${variantSizeLabel(active)}` : 'Select your size'}</span></div>
    <button type="button" className="ad-button ad-button--primary" aria-label={pending || !variants.length ? undefined : active ? 'Add to bag, selected piece' : 'Choose size for this piece'} disabled={busy || !variants.length} onClick={() => {
      if (active) form.current?.requestSubmit(primary.current ?? undefined);
      else {
        const sizes = form.current?.querySelector('fieldset');
        sizes?.scrollIntoView({ block: 'center', behavior: 'instant' });
        sizes?.querySelector<HTMLInputElement>('input:not(:disabled)')?.focus({ preventScroll: true });
      }
    }}>{pending ? 'Adding…' : !variants.length ? 'Unavailable' : active ? 'Add to bag ↗' : 'Choose size ↗'}</button>
  </div></>;
}
