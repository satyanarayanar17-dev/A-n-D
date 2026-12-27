'use client';

import Link from 'next/link';
import { useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import { useCart } from '@/components/cart-provider';
import { useHouse, useWish } from '@/house/bridge';
import { otherRealm, realmLabel, type Realm } from '@/lib/side';
import { shopHref } from '@/lib/site-map';
import type { RailPiece } from '@/lib/rail-pieces';
import { DoorLink } from './door-link';
import '@/styles/pages/boutique.css';

const STORAGE_KEY = 'ad-wardrobe-rail';

/**
 * The wardrobe wall: seven lit bays, one garment in each. Every bay is a button over the real thing. Pressing one
 * takes the shirt off its rail and holds it in front of the visitor, with its name, price and story beside it.
 * `bays` gives the garment (by id) in each bay; `null` is a hanger that waits for a piece that is still being made.
 */
export function Wardrobe({ realm, pieces, bays }: { realm: Realm; pieces: RailPiece[]; bays: (string | null)[] }) {
  const { isOpen: bagOpen } = useCart();
  const slots = useMemo(() => bays.map(id => pieces.find(piece => piece.id === id) ?? null), [bays, pieces]);
  const order = useMemo(() => slots.flatMap((piece, slot) => piece ? [slot] : []), [slots]);
  // The visitor walks up to the middle of the wall. `slot` is the piece being looked at, `stand` the bay they stand in front of.
  const middle = order.reduce((best, at) => Math.abs(at - (bays.length - 1) / 2) < Math.abs(best - (bays.length - 1) / 2) ? at : best, order[0] ?? 0);
  const [slot, setSlot] = useState(middle), [stand, setStand] = useState(middle), [open, setOpen] = useState(false), [back, setBack] = useState(false), [touched, setTouched] = useState(false);
  const section = useRef<HTMLElement>(null), card = useRef<HTMLDivElement>(null), buttons = useRef<(HTMLButtonElement | null)[]>([]);
  const position = Math.max(0, order.indexOf(slot)), piece = slots[slot] ?? slots[order[0]] ?? null, count = order.length, other = otherRealm(realm);
  useWish('wardrobe', useMemo(() => ({ ids: slots.map(item => item?.id ?? null), active: slot, at: stand, open, back }), [slots, slot, stand, open, back]));

  // Remember where this visitor stood, per side.
  useEffect(() => {
    try { const kept = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? '{}')?.[realm], at = slots.findIndex(item => item && item.id === kept); if (at >= 0) { setSlot(at); setStand(at); } } catch { /* Storage is optional. */ }
  }, [realm, slots]);
  useEffect(() => {
    if (!touched || !piece) return;
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify({ ...JSON.parse(localStorage.getItem(STORAGE_KEY) ?? '{}'), [realm]: piece.id })); } catch { /* Storage is optional. */ }
  }, [piece, realm, touched]);

  // Without the live room a phone shows the wall as a row of pictures that slides: keep the chosen one in its middle.
  const mode = useHouse(news => news.mode);
  useEffect(() => {
    const bay = buttons.current[stand], row = bay?.parentElement; if (mode === 'live' || !bay || !row || row.scrollWidth <= row.clientWidth) return;
    const at = bay.getBoundingClientRect(), all = row.getBoundingClientRect(); row.scrollLeft += at.left + at.width / 2 - all.left - all.width / 2;
  }, [stand, mode]);

  // Walking away puts the shirt back.
  useEffect(() => {
    if (!open) return; const from = scrollY;
    const away = () => { if (Math.abs(scrollY - from) > innerHeight * .34) setOpen(false); };
    addEventListener('scroll', away, { passive: true }); return () => removeEventListener('scroll', away);
  }, [open, slot]);

  const look = (next: number) => { setTouched(true); setSlot(next); setBack(false); };
  const show = (next: number) => { look(next); setStand(next); };
  const step = (by: number) => { if (count > 1) show(order[(position + by + count) % count]); };
  function take(next: number) {
    show(next); setOpen(true);
    section.current?.querySelector('.hs-wardrobe-pin')?.scrollIntoView({ block: 'center', behavior: 'instant' });
    requestAnimationFrame(() => card.current?.focus({ preventScroll: true }));
  }
  const putBack = () => { setOpen(false); requestAnimationFrame(() => buttons.current[slot]?.focus({ preventScroll: true })); };

  if (!piece) return <section id="wardrobe" className="hs-wardrobe ad-container" aria-labelledby="wardrobe-heading"><h2 id="wardrobe-heading" className="ad-h2">A little anticipation.</h2><p role="status">No pieces are published on this side yet.</p></section>;
  return (
    <section ref={section} id="wardrobe" className="hs-wardrobe" data-view="wardrobe" data-hold=".3" data-realm={realm} data-open={open} data-side-view={back ? 'back' : 'front'} aria-labelledby="wardrobe-heading" inert={bagOpen}
      onKeyDown={event => {
        if (event.target instanceof HTMLInputElement) return;
        if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') { event.preventDefault(); step(event.key === 'ArrowRight' ? 1 : -1); }
        if (event.key === 'Escape' && open) { event.stopPropagation(); putBack(); }
      }}>
      <div className="hs-wardrobe-pin" data-pin="">
        <header className="hs-wardrobe-head" data-cover="">
          <p className="ad-eyebrow">{realmLabel(realm)} · the wardrobe</p>
          <h2 id="wardrobe-heading" className="ad-h2">The living <em>wardrobe.</em></h2>
        </header>

        <div className="hs-bays" role="group" aria-label={`${realmLabel(realm)} wardrobe`}>
          {slots.map((item, index) => item ? (
            <button key={item.id} ref={node => { buttons.current[index] = node; }} type="button" className="rail-piece hs-bay" data-anchor={`bay:${index}`} data-near="no" data-active={index === slot} aria-pressed={index === slot} aria-label={`Open ${item.title}`} tabIndex={open ? -1 : undefined}
              onClick={() => take(index)} onPointerEnter={event => { if (event.pointerType === 'mouse' && !open) look(index); }} onFocus={event => { if (!open && event.currentTarget.matches(':focus-visible')) show(index); }}>
              <img className="hs-picture" src={item.front.rendered ?? undefined} alt="" loading="lazy" decoding="async" width="680" height="820" />
            </button>
          ) : <p key={`empty-${index}`} className="hs-bay hs-bay--empty" data-anchor={`bay:${index}`} data-near="no"><span>Still being made</span></p>)}
        </div>

        <div className="hs-wardrobe-bar" data-cover="" inert={open}>
          <div className="selected-piece" aria-live="polite">
            {piece.dropLabel && <p className="ad-eyebrow">{piece.dropLabel}</p>}
            <h3>{piece.title}</h3>
            <p>{piece.priceLabel}</p>
          </div>
          <div className="hs-wardrobe-controls">
            <button type="button" className="hs-round" onClick={() => step(-1)} aria-label="Previous piece" disabled={count < 2}>←</button>
            <div className="rail-scrubber">
              <input aria-label="Browse the wardrobe" type="range" min="0" max={Math.max(0, count - 1)} value={position} disabled={count < 2} style={{ '--at': count > 1 ? position / (count - 1) : 0 } as CSSProperties} onChange={event => show(order[Number(event.target.value)])} />
              <span>{String(position + 1).padStart(2, '0')} / {String(count).padStart(2, '0')}</span>
            </div>
            <button type="button" className="hs-round" onClick={() => step(1)} aria-label="Next piece" disabled={count < 2}>→</button>
          </div>
          <p className="hs-wardrobe-go"><button type="button" className="ad-link" onClick={() => take(slot)}>Take it off the rail</button><Link className="ad-link" href={shopHref(realm)}>Shop {realmLabel(realm)} <span className="ad-arrow" aria-hidden="true">↗</span></Link></p>
        </div>

        {open && (
          <div ref={card} className="hs-hand" data-under="" role="dialog" aria-label={piece.title} tabIndex={-1} data-cover="">
            <button type="button" className="hs-round hs-hand-close" onClick={putBack} aria-label="Put it back">×</button>
            <img className="hs-picture hs-hand-picture" src={(back ? piece.back.rendered : piece.front.rendered) ?? undefined} alt={`${piece.title}, ${back ? 'back' : 'front'} view`} width="680" height="820" />
            {piece.dropLabel && <p className="ad-eyebrow ad-eyebrow--accent">{piece.dropLabel}</p>}
            <h3 className="ad-h1">{piece.title}</h3>
            {piece.line && <p className="hs-hand-line">{piece.line}</p>}
            <p className="hs-hand-price">{piece.priceLabel}</p>
            <div className="hs-choice" role="group" aria-label="Garment view">
              <button type="button" aria-pressed={!back} onClick={() => setBack(false)}>Front</button>
              <button type="button" aria-pressed={back} onClick={() => setBack(true)}>Back</button>
            </div>
            <Link className="ad-button ad-button--primary" href={`/products/${encodeURIComponent(piece.id)}`}>Try it on <span aria-hidden="true">↗</span></Link>
            {piece.counterpart
              ? <p className="rail-pair"><DoorLink to={other} href={`/products/${encodeURIComponent(piece.counterpart.id)}`}>Pairs with {piece.counterpart.title} ⇄</DoorLink></p>
              : <p className="rail-pair">Its other side is still being made.</p>}
            <div className="hs-hand-steps"><button type="button" className="hs-round" onClick={() => step(-1)} aria-label="Previous piece" disabled={count < 2}>←</button><span>{String(position + 1).padStart(2, '0')} / {String(count).padStart(2, '0')}</span><button type="button" className="hs-round" onClick={() => step(1)} aria-label="Next piece" disabled={count < 2}>→</button></div>
          </div>
        )}
      </div>
    </section>
  );
}
