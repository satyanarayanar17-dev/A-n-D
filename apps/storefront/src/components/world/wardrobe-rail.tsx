'use client';

import { useCallback, useEffect, useRef, useState, type CSSProperties, type PointerEvent } from 'react';
import Link from 'next/link';
import dynamic from 'next/dynamic';
import { useRouter } from 'next/navigation';
import { GarmentPoster } from '@/components/garment-poster';
import { useCart } from '@/components/cart-provider';
import { railOffsets, wrapIndex, type GarmentView } from '@/lib/wardrobe-state';
import { wardrobePresentation, wardrobeSlotPixels } from '@/lib/wardrobe-presentation';
import { publicMediaUrl } from '@/lib/media';
import { otherRealm, realmLabel, type Realm } from '@/lib/side';
import { shopHref } from '@/lib/site-map';
import type { RailPiece } from '@/lib/rail-pieces';
import '@/styles/rail.css';

const Scene = dynamic(() => import('../wardrobe-scene').then(module => module.WardrobeScene), { ssr: false });
const STORAGE_KEY = 'ad-wardrobe-rail';

/**
 * The Living Wardrobe as an editorial rail. Browse with a drag, swipe, wheel, the arrow keys or the
 * scrubber; select a piece to centre it and open it to read its story on its product page.
 * (The old in-rail focus mode is gone: the product page already has the 3D, front, back and texture views.)
 */
export function WardrobeRail({ realm, pieces }: { realm: Realm; pieces: RailPiece[] }) {
  const router = useRouter();
  const { isOpen: bagOpen } = useCart();
  const [savedId, setSavedId] = useState(pieces[0]?.id ?? '');
  const [storageReady, setStorageReady] = useState(false);
  const [browseView, setBrowseView] = useState<'front' | 'back'>('front');
  const [hoveredId, setHoveredId] = useState<string | null>(null);
  const [dragOffset, setDragOffset] = useState(0);
  const [viewport, setViewport] = useState({ width: 1440, height: 800 });
  const [ready, setReady] = useState<Record<string, boolean>>({});
  const stage = useRef<HTMLDivElement>(null);
  const pointer = useRef<{ id: number; x: number; y: number; direction: 'pending' | 'horizontal' | 'vertical' } | null>(null);
  const dragged = useRef(false);

  const count = pieces.length;
  const narrow = viewport.width < 760;
  const offsets = railOffsets(count, narrow ? 3 : 7);
  const index = Math.max(0, pieces.findIndex(piece => piece.id === savedId));
  const active = pieces[index];
  const activeId = active?.id ?? '';
  const visible = offsets.map(offset => ({ piece: pieces[wrapIndex(index + offset, count)], offset }));
  const previewId = hoveredId && visible.some(item => item.piece.id === hoveredId) ? hoveredId : activeId;
  const preview = pieces.find(piece => piece.id === previewId) ?? active;
  const previewOffset = visible.find(item => item.piece.id === previewId)?.offset ?? 0;
  const view: GarmentView = browseView === 'back' && !active?.back.original ? 'front' : browseView;
  const scenePieces = visible.map(({ piece, offset }) => ({ id: piece.id, model: piece.model, offset }));
  const preloadPieces = active?.counterpart ? [{ id: active.counterpart.id, model: active.counterpart.model, offset: 0 }] : [];
  const onStatus = useCallback((id: string, loaded: boolean) => setReady(previous => (previous[id] === loaded ? previous : { ...previous, [id]: loaded })), []);

  useEffect(() => {
    const node = stage.current;
    if (!node) return;
    const observer = new ResizeObserver(([entry]) => setViewport({ width: entry.contentRect.width, height: entry.contentRect.height }));
    observer.observe(node);
    return () => observer.disconnect();
  }, []);

  // Remember where this visitor left the rail, per side.
  useEffect(() => {
    try {
      const remembered = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? '{}')?.[realm];
      if (typeof remembered === 'string' && pieces.some(piece => piece.id === remembered)) setSavedId(remembered);
    } catch { /* Storage is optional. */ }
    finally { setStorageReady(true); }
  }, [pieces, realm]);
  useEffect(() => {
    if (!storageReady || !savedId) return;
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify({ ...JSON.parse(localStorage.getItem(STORAGE_KEY) ?? '{}'), [realm]: savedId })); } catch { /* Storage is optional. */ }
  }, [savedId, realm, storageReady]);

  function select(piece: RailPiece) {
    setSavedId(piece.id);
    setHoveredId(null);
    setBrowseView('front');
  }
  function move(direction: number) {
    if (count < 2) return;
    select(pieces[wrapIndex(index + direction, count)]);
  }
  const moveRef = useRef(move);
  moveRef.current = move;
  function choose(piece: RailPiece) {
    if (piece.id === activeId) router.push(`/products/${encodeURIComponent(piece.id)}`);
    else select(piece);
  }

  function pointerDown(event: PointerEvent<HTMLDivElement>) {
    if (event.button !== 0 || bagOpen) return;
    pointer.current = { id: event.pointerId, x: event.clientX, y: event.clientY, direction: 'pending' };
    dragged.current = false;
  }
  function pointerMove(event: PointerEvent<HTMLDivElement>) {
    const start = pointer.current;
    if (!start || start.id !== event.pointerId) return;
    const dx = event.clientX - start.x, dy = event.clientY - start.y;
    if (start.direction === 'pending' && Math.max(Math.abs(dx), Math.abs(dy)) > 10) start.direction = Math.abs(dx) > Math.abs(dy) ? 'horizontal' : 'vertical';
    if (start.direction === 'horizontal') {
      dragged.current = true;
      event.currentTarget.setPointerCapture(event.pointerId);
      setHoveredId(null);
      setDragOffset(Math.max(-2, Math.min(2, dx / wardrobeSlotPixels(viewport.width, viewport.height))));
    }
  }
  function pointerUp(event: PointerEvent<HTMLDivElement>) {
    const start = pointer.current;
    pointer.current = null;
    setDragOffset(0);
    if (event.currentTarget.hasPointerCapture(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId);
    if (!start) return;
    const dx = event.clientX - start.x, dy = event.clientY - start.y;
    if (start.direction !== 'vertical' && Math.abs(dx) > 35 && Math.abs(dx) > Math.abs(dy) * 1.15) {
      const slots = Math.max(1, Math.round(Math.abs(dx) / wardrobeSlotPixels(viewport.width, viewport.height)));
      move(dx < 0 ? slots : -slots);
    }
  }

  useEffect(() => {
    const node = stage.current;
    if (!node) return;
    let total = 0, last = 0;
    const wheel = (event: WheelEvent) => {
      if (Math.abs(event.deltaX) <= Math.abs(event.deltaY)) return;
      event.preventDefault();
      total += event.deltaX;
      if (Math.abs(total) > 45 && performance.now() - last > 280) { moveRef.current(total > 0 ? 1 : -1); last = performance.now(); total = 0; }
    };
    node.addEventListener('wheel', wheel, { passive: false });
    return () => node.removeEventListener('wheel', wheel);
  }, []);

  const other = otherRealm(realm);
  return (
    <div className="ad-rail">
      <section
        id="wardrobe"
        className="living-wardrobe"
        data-realm={realm}
        aria-labelledby="wardrobe-heading"
        onKeyDown={event => {
          if (bagOpen || event.target instanceof HTMLInputElement) return;
          if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') { event.preventDefault(); move(event.key === 'ArrowRight' ? 1 : -1); }
        }}
      >
        <div className="ad-rail-intro">
          <div>
            <p className="ad-eyebrow ad-rail-kicker">{realmLabel(realm)} · the wardrobe</p>
            <h2 id="wardrobe-heading">The living <em>wardrobe.</em></h2>
          </div>
          <p className="ad-rail-hint">Move along the rail.<br />Find the piece that feels like you.</p>
        </div>
        <div
          ref={stage}
          role="group"
          className="wardrobe-stage"
          data-view={view}
          data-rotation="0"
          data-ready={!!ready[activeId]}
          data-dragging={!!dragOffset}
          inert={bagOpen}
          tabIndex={-1}
          onPointerDown={pointerDown}
          onPointerMove={pointerMove}
          onPointerUp={pointerUp}
          onPointerCancel={() => { pointer.current = null; dragged.current = false; setDragOffset(0); }}
          onPointerLeave={() => { if (!pointer.current) setHoveredId(null); }}
          onClickCapture={event => { if (dragged.current) { event.preventDefault(); event.stopPropagation(); dragged.current = false; } }}
          aria-label={`${realmLabel(realm)} garment rail`}
        >
          <div className="ad-rail-rod" aria-hidden="true" />
          <Scene pieces={scenePieces} preloadPieces={preloadPieces} activeId={activeId} hoveredId={hoveredId} dragOffset={dragOffset} realm={realm} focused={false} view={view} rotation={0} paused={bagOpen} onStatus={onStatus} />
          {visible.map(({ piece, offset }) => {
            const selected = piece.id === activeId, inspected = piece.id === previewId;
            const pose = wardrobePresentation({ ...viewport, offset, previewOffset, preview: inspected, focused: false, selected, view, rotation: 0, dragOffset });
            const showBack = view === 'back' && selected;
            return (
              <button
                key={piece.id}
                className="rail-piece"
                data-position={offset}
                data-loaded={!!ready[piece.id]}
                data-active={selected}
                data-inspected={inspected}
                style={{ left: pose.left, top: pose.top, width: pose.width, height: pose.height, '--poster-width': `${pose.fullWidth}px`, '--turn': `${Math.acos(Math.abs(Math.cos(pose.turn)))}rad`, '--piece-opacity': pose.opacity } as CSSProperties}
                onClick={() => choose(piece)}
                onPointerEnter={event => { if (event.pointerType === 'mouse' && !pointer.current) setHoveredId(piece.id); }}
                aria-label={`${selected ? 'Open' : 'Select'} ${piece.title}${publicMediaUrl(showBack ? piece.back.original : piece.front.original) || publicMediaUrl(showBack ? piece.back.rendered : piece.front.rendered) ? '' : ', image pending'}`}
                aria-pressed={selected}
              >
                <div className="ad-rail-fallback">
                  <svg className="ad-rail-hanger" viewBox="0 0 100 65" fill="none" aria-hidden="true"><path d="M50 28V17c0-9 11-8 11-1 0 4-3 5-5 5" stroke="currentColor" strokeWidth="1.3" /><path d="M50 28 7 51c-3 2-2 5 1 5h84c3 0 4-3 1-5L50 28Z" stroke="currentColor" strokeWidth="2.5" /></svg>
                  <GarmentPoster rendered={showBack ? piece.back.rendered : piece.front.rendered} original={showBack ? piece.back.original : piece.front.original} alt={`${piece.title}, ${showBack ? 'back' : 'front'} view`} width="680" height="820" fetchPriority={selected ? 'high' : 'auto'} draggable={false} />
                </div>
              </button>
            );
          })}
        </div>
        {!active && <div className="ad-rail-empty" role="status"><h2>A little anticipation.</h2><p>No pieces are published on this side yet.</p></div>}
        {active && preview && (
          <>
            <div className="ad-rail-bar" inert={bagOpen}>
              <div className="selected-piece" aria-live="polite">
                {preview.dropLabel && <p className="ad-eyebrow ad-rail-drop">{preview.dropLabel}</p>}
                <h2>{preview.title}</h2>
                <p>{preview.priceLabel}</p>
                {preview.counterpart && <p className="rail-pair"><Link href={`/${other}`}>Pairs with {preview.counterpart.title} ⇄</Link></p>}
              </div>
              <div className="ad-rail-controls">
                <button onClick={() => move(-1)} aria-label="Previous piece" disabled={count < 2}>←</button>
                <div className="rail-scrubber">
                  <input aria-label="Browse the wardrobe" type="range" min="0" max={Math.max(0, count - 1)} value={index} disabled={count < 2} onChange={event => select(pieces[Number(event.target.value)])} />
                  <span>{String(index + 1).padStart(2, '0')} / {String(count).padStart(2, '0')}</span>
                </div>
                <button onClick={() => move(1)} aria-label="Next piece" disabled={count < 2}>→</button>
              </div>
              <div className="ad-rail-more">
                <Link className="ad-rail-more-link" href={`/products/${encodeURIComponent(preview.id)}`}>Read its story <span aria-hidden="true">↗</span></Link>
              </div>
            </div>
            <div className="ad-rail-caption">
              <span>Drag to browse · Select to open</span>
              <div className="ad-rail-views" role="group" aria-label="Garment view">
                <button aria-pressed={view === 'front'} onClick={() => setBrowseView('front')}>Front</button>
                <button aria-pressed={view === 'back'} onClick={() => setBrowseView('back')} disabled={!active.back.original}>Back</button>
              </div>
              <Link href={shopHref(realm)}>Shop {realmLabel(realm)} ↗</Link>
            </div>
          </>
        )}
      </section>
    </div>
  );
}
