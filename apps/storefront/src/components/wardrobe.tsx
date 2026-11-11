'use client';

import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties, type PointerEvent } from 'react';
import Link from 'next/link';
import dynamic from 'next/dynamic';
import { useSearchParams } from 'next/navigation';
import type { Product } from '@/lib/commerce';
import { money } from '@/lib/validation';
import { garmentAsset } from '@/lib/garment-assets';
import { rememberedPiece, railOffsets, resolveWardrobe, wrapIndex, type Realm, type GarmentView } from '@/lib/wardrobe-state';
import { wardrobePresentation, wardrobeSlotPixels } from '@/lib/wardrobe-presentation';
import { Footer, Header, OfflineNotice } from './shell';
import { GarmentPoster } from './garment-poster';
import { BuyBox } from './buy-box';
import { useRealm } from './realm-provider';
import { RealmSurface } from './realm-surface';
import { useCart } from './cart-provider';
import { CampaignHero } from './campaign-hero';
import { BrandManifesto, ArtworkChapter } from './brand-chapters';
import { TextureDetail } from './texture-detail';
import { useMouseRotation } from './use-mouse-rotation';
import './wardrobe.css';

const Scene = dynamic(() => import('./wardrobe-scene').then(module => module.WardrobeScene), { ssr: false });

export function Wardrobe({ products, online, initialRealm, limited = false }: { products: Product[]; online: boolean; initialRealm: Realm; limited?: boolean }) {
  const search = useSearchParams();
  const { setRealm, phase } = useRealm();
  const { isOpen: bagOpen } = useCart();
  const resolved = resolveWardrobe(new URLSearchParams(search.toString()), products, initialRealm);
  const realm = resolved.realm, focused = !!resolved.focused;
  const [saved, setSaved] = useState<Record<Realm, string>>({ angels: rememberedPiece(products, 'angels'), demons: rememberedPiece(products, 'demons') });
  const inspectedPieces = useRef<Record<Realm, string>>({ angels: rememberedPiece(products, 'angels'), demons: rememberedPiece(products, 'demons') });
  const [storageReady, setStorageReady] = useState(false);
  const [browseView, setBrowseView] = useState<GarmentView>('front');
  const [rotation, setRotation] = useState(0);
  const [hoveredId, setHoveredId] = useState<string | null>(null);
  const [dragOffset, setDragOffset] = useState(0);
  const [viewport, setViewport] = useState({ width: 1440, height: 800 });
  const [ready, setReady] = useState<Record<string, boolean>>({});
  const browseScroll = useRef(0);
  const realmScroll = useRef<Partial<Record<Realm, number>>>({});
  const focusPushed = useRef(false);
  const returnFocus = useRef<HTMLElement | null>(null);
  const closeButton = useRef<HTMLButtonElement>(null);
  const stage = useRef<HTMLDivElement>(null);
  const pointer = useRef<{ id: number; x: number; y: number; rotation: number; direction: 'pending' | 'horizontal' | 'vertical' } | null>(null);
  const dragged = useRef(false);
  const flights = useRef<Set<HTMLElement>>(new Set());
  const collection = useMemo(() => products.filter(product => product.realm === realm), [products, realm]);
  const featured = collection.find(product => garmentAsset(product)?.id === (realm === 'angels' ? 'angels-heaven' : 'demons-fire')) ?? collection[0];
  const anchorId = rememberedPiece(products, realm, saved[realm]);
  const anchorIndex = Math.max(0, collection.findIndex(item => item.id === anchorId));
  const narrow = viewport.width < 760;
  const offsets = railOffsets(collection.length, narrow ? 3 : 7);
  const focusedVisible = !resolved.focused || offsets.some(offset => collection[wrapIndex(anchorIndex + offset, collection.length)]?.id === resolved.focused?.id);
  const index = focusedVisible ? anchorIndex : Math.max(0, collection.findIndex(item => item.id === resolved.focused?.id));
  const active = collection.find(product => product.id === resolved.focused?.id) ?? collection[index];
  const activeId = active?.id ?? '';
  const visible = offsets.map(offset => ({ product: collection[wrapIndex(index + offset, collection.length)], offset }));
  const previewId = !focused && hoveredId && visible.some(item => item.product.id === hoveredId) ? hoveredId : activeId;
  const preview = collection.find(product => product.id === previewId) ?? active;
  const previewOffset = visible.find(item => item.product.id === previewId)?.offset ?? 0;
  const requestedView = focused ? resolved.view : browseView;
  const view = requestedView === 'back' && !active?.backCutout ? 'front' : requestedView;
  const asset = active ? garmentAsset(active) : null;
  const scenePieces = visible.map(({ product, offset }) => ({ id: product.id, model: garmentAsset(product)?.model ?? null, offset }));
  const oppositeRealm = realm === 'angels' ? 'demons' : 'angels';
  const oppositeId = rememberedPiece(products, oppositeRealm, inspectedPieces.current[oppositeRealm]);
  const oppositeProduct = products.find(product => product.id === oppositeId);
  const preloadPieces = oppositeProduct ? [{ id: oppositeProduct.id, model: garmentAsset(oppositeProduct)?.model ?? null, offset: 0 }] : [];
  const onStatus = useCallback((id: string, loaded: boolean) => setReady(previous => previous[id] === loaded ? previous : { ...previous, [id]: loaded }), []);
  const mouseRotation = useMouseRotation({ enabled: focused && view === '3d' && !!ready[activeId] && !bagOpen && phase === 'idle', resetKey: `${activeId}:${view}`, widthFraction: narrow ? 1 : .56, onRotate: delta => setRotation(value => value + delta) });

  useEffect(() => {
    const node = stage.current;
    if (!node) return;
    const observer = new ResizeObserver(([entry]) => setViewport({ width: entry.contentRect.width, height: entry.contentRect.height }));
    observer.observe(node);
    return () => observer.disconnect();
  }, []);
  useEffect(() => {
    try {
      const remembered = JSON.parse(localStorage.getItem('ad-wardrobe-rail') ?? localStorage.getItem('ad-wardrobe-selection') ?? '{}');
      setSaved({ angels: rememberedPiece(products, 'angels', remembered?.angels), demons: rememberedPiece(products, 'demons', remembered?.demons) });
      const inspected = JSON.parse(localStorage.getItem('ad-wardrobe-selection') ?? '{}');
      inspectedPieces.current = { angels: rememberedPiece(products, 'angels', inspected?.angels), demons: rememberedPiece(products, 'demons', inspected?.demons) };
    } catch { /* Storage is optional. */ }
    finally { setStorageReady(true); }
  }, [products]);
  useEffect(() => { setRealm(realm); }, [realm, setRealm]);
  useEffect(() => { if (!focused && location.hash === '#collection') location.replace(`/collections?realm=${realm}`); }, []);
  useEffect(() => {
    if (focused) {
      window.scrollTo({ top: 0, behavior: 'instant' });
      closeButton.current?.focus({ preventScroll: true });
    }
    else {
      setRotation(0);
      if (returnFocus.current) {
        window.scrollTo({ top: browseScroll.current, behavior: 'instant' });
        const target = returnFocus.current.isConnected ? returnFocus.current : stage.current?.querySelector<HTMLButtonElement>('.rail-piece[data-active="true"]');
        target?.focus({ preventScroll: true });
        returnFocus.current = null;
      }
    }
  }, [focused]);
  useEffect(() => { setRotation(0); pointer.current = null; dragged.current = false; }, [activeId, view]);
  useEffect(() => {
    if (!storageReady) return;
    try { localStorage.setItem('ad-wardrobe-rail', JSON.stringify(saved)); } catch { /* Storage is optional. */ }
  }, [saved, storageReady]);
  useEffect(() => {
    if (!storageReady || !focused || !activeId) return;
    inspectedPieces.current = { ...inspectedPieces.current, [realm]: activeId };
    try { localStorage.setItem('ad-wardrobe-selection', JSON.stringify(inspectedPieces.current)); } catch { /* Storage is optional. */ }
  }, [storageReady, focused, activeId, realm]);
  useEffect(() => {
    if (search.get('piece') && !resolved.focused) {
      const url = new URL(window.location.href);
      ['piece', 'view', 'size'].forEach(key => url.searchParams.delete(key));
      window.history.replaceState(null, '', url);
    }
  }, [search, resolved.focused]);
  useEffect(() => () => { flights.current.forEach(node => node.remove()); }, []);

  function updateParams(values: Record<string, string | null>, push = false) {
    const url = new URL(window.location.href);
    Object.entries(values).forEach(([key, value]) => value === null ? url.searchParams.delete(key) : url.searchParams.set(key, value));
    const state = push ? { wardrobeFocus: !!values.piece } : window.history.state?.wardrobeFocus ? { wardrobeFocus: true } : null;
    window.history[push ? 'pushState' : 'replaceState'](state, '', url);
  }
  function select(product: Product) {
    setSaved(previous => ({ ...previous, [product.realm]: product.id }));
    inspectedPieces.current = { ...inspectedPieces.current, [product.realm]: product.id };
    try { localStorage.setItem('ad-wardrobe-selection', JSON.stringify(inspectedPieces.current)); } catch { /* Storage is optional. */ }
    setHoveredId(null); setBrowseView('front'); setRotation(0);
  }
  function move(direction: number) {
    if (collection.length < 2 || focused) return;
    select(collection[wrapIndex(index + direction, collection.length)]);
  }
  function enter(product: Product) {
    returnFocus.current = document.activeElement as HTMLElement;
    browseScroll.current = window.scrollY;
    setHoveredId(null); setRotation(0); focusPushed.current = true;
    updateParams({ realm: product.realm, piece: product.id, view: '3d', size: null }, true);
  }
  function close() {
    if (focusPushed.current && window.history.state?.wardrobeFocus) {
      focusPushed.current = false; window.history.back();
    } else updateParams({ piece: null, view: null, size: null });
    setRotation(0);
  }
  function changeRealm(next: Realm) {
    if (next === realm) return;
    const section = document.getElementById('collection');
    const withinCollection = !focused && section && window.scrollY >= section.offsetTop - 160;
    if (withinCollection) realmScroll.current[realm] = window.scrollY - section.offsetTop;
    focusPushed.current = false;
    setRealm(next); setHoveredId(null); setBrowseView('front'); setRotation(0);
    const nextPiece = focused ? rememberedPiece(products, next, inspectedPieces.current[next]) : '';
    updateParams({ realm: next, piece: nextPiece || null, view: nextPiece ? '3d' : null, size: null }, true);
    if (withinCollection) requestAnimationFrame(() => {
      const target = document.getElementById('collection');
      if (target) window.scrollTo({ top: target.offsetTop + (realmScroll.current[next] ?? realmScroll.current[realm] ?? 0), behavior: 'instant' });
    });
  }
  function changeView(next: GarmentView) {
    setRotation(0); setHoveredId(null);
    if (focused) updateParams({ view: next }); else setBrowseView(next);
  }
  function pointerDown(event: PointerEvent<HTMLDivElement>) {
    if (event.button !== 0 || bagOpen) return;
    if (focused && event.pointerType === 'mouse') return;
    if (focused && (view !== '3d' || !ready[activeId])) return;
    pointer.current = { id: event.pointerId, x: event.clientX, y: event.clientY, rotation, direction: 'pending' };
    if (focused) event.currentTarget.focus({ preventScroll: true });
    dragged.current = false;
  }
  function pointerMove(event: PointerEvent<HTMLDivElement>) {
    if (mouseRotation.move(event)) return;
    const start = pointer.current;
    if (!start || start.id !== event.pointerId) return;
    const dx = event.clientX - start.x, dy = event.clientY - start.y;
    if (start.direction === 'pending' && Math.max(Math.abs(dx), Math.abs(dy)) > 10) start.direction = Math.abs(dx) > Math.abs(dy) ? 'horizontal' : 'vertical';
    if (start.direction === 'horizontal') {
      dragged.current = true; event.currentTarget.setPointerCapture(event.pointerId); setHoveredId(null);
      if (focused && view === '3d' && ready[activeId]) setRotation(start.rotation + dx * .65);
      else setDragOffset(Math.max(-2, Math.min(2, dx / wardrobeSlotPixels(viewport.width, viewport.height))));
    }
  }
  function pointerUp(event: PointerEvent<HTMLDivElement>) {
    const start = pointer.current;
    pointer.current = null; setDragOffset(0);
    if (event.currentTarget.hasPointerCapture(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId);
    if (!start) return;
    const dx = event.clientX - start.x, dy = event.clientY - start.y;
    if (!focused && start.direction !== 'vertical' && Math.abs(dx) > 35 && Math.abs(dx) > Math.abs(dy) * 1.15) {
      const slots = Math.max(1, Math.round(Math.abs(dx) / wardrobeSlotPixels(viewport.width, viewport.height)));
      move(dx < 0 ? slots : -slots);
    }
  }
  async function addedToBag() {
    if (!active) return;
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const bounds = stage.current?.getBoundingClientRect();
    const target = document.querySelector('.bag-link')?.getBoundingClientRect();
    if (!reduced && bounds && target) {
      const image = document.createElement('img');
      image.src = asset?.front ?? active.frontCutout ?? '';
      image.className = 'garment-bag-flight'; image.alt = ''; image.setAttribute('aria-hidden', 'true');
      const size = Math.min(bounds.width * .26, 210);
      const x = bounds.left + bounds.width * (narrow ? .5 : .28) - size / 2;
      const y = bounds.top + bounds.height * (narrow ? .44 : .5) - size / 2;
      Object.assign(image.style, { left: `${x}px`, top: `${y}px`, width: `${size}px`, height: `${size}px` });
      document.body.appendChild(image); flights.current.add(image);
      const dx = target.left + target.width / 2 - x - size / 2, dy = target.top + target.height / 2 - y - size / 2;
      const animation = image.animate([
        { transform: 'translate(0,0) scale(1)', opacity: 1 },
        { transform: `translate(${dx * .55}px,${dy - 60}px) scale(.5)`, opacity: .95, offset: .55 },
        { transform: `translate(${dx}px,${dy}px) scale(.08)`, opacity: 0 },
      ], { duration: 620, easing: 'cubic-bezier(.2,.7,.3,1)', fill: 'forwards' });
      void animation.finished.catch(() => {}).finally(() => { image.remove(); flights.current.delete(image); });
      await new Promise(resolve => setTimeout(resolve, 220));
    }
    focusPushed.current = false;
    updateParams({ piece: null, view: null, size: null });
    setRotation(0);
  }
  const moveRef = useRef(move); moveRef.current = move;
  useEffect(() => {
    const node = stage.current;
    if (!node) return;
    let total = 0, last = 0;
    const wheel = (event: WheelEvent) => {
      if (Math.abs(event.deltaX) <= Math.abs(event.deltaY) || focused) return;
      event.preventDefault(); total += event.deltaX;
      if (Math.abs(total) > 45 && performance.now() - last > 280) { moveRef.current(total > 0 ? 1 : -1); last = performance.now(); total = 0; }
    };
    node.addEventListener('wheel', wheel, { passive: false });
    return () => node.removeEventListener('wheel', wheel);
  }, [focused]);

  return <RealmSurface realm={realm}><div className="wardrobe-shell" data-focus={focused}>
    <div className="wardrobe-navigation" inert={bagOpen}><Header realm={realm} onRealmChange={changeRealm} /></div>
    {!online && <OfflineNotice />}
    {limited && <p className="service-notice">This preview displays up to 1,000 catalog records. Additional products are available in store administration.</p>}
    <main id="main-content">
      {!focused && <><CampaignHero realm={realm} /><BrandManifesto /></>}
      <section id="wardrobe" className={`wardrobe living-wardrobe${focused ? ' is-focused' : ''}`} data-focused={focused} data-realm={realm} aria-labelledby="wardrobe-heading" onKeyDown={event => {
        if (bagOpen) return;
        if (event.key === 'Escape' && focused) { event.preventDefault(); close(); }
        if (event.target instanceof HTMLInputElement || event.target instanceof HTMLSelectElement) return;
        if (!focused && (event.key === 'ArrowLeft' || event.key === 'ArrowRight')) { event.preventDefault(); move(event.key === 'ArrowRight' ? 1 : -1); }
      }}>
        <div className="rail-introduction" aria-hidden={focused}><div><p className="eyebrow">Your next nature</p><h2 id="wardrobe-heading">The living <em>wardrobe.</em></h2></div><p>Move along the rail.<br />Find the piece that feels like you.</p></div>
        <div ref={stage} className="wardrobe-stage realm-swap-surface" data-view={view} data-rotation={Math.round(rotation)} data-static={focused && view !== '3d'} data-ready={!!ready[activeId]} data-dragging={!!dragOffset} inert={bagOpen || phase !== 'idle'} tabIndex={focused && view === '3d' ? 0 : -1}
          onKeyDown={event => { if (focused && view === '3d' && ready[activeId] && (event.key === 'ArrowLeft' || event.key === 'ArrowRight')) { event.preventDefault(); event.stopPropagation(); setRotation(value => value + (event.key === 'ArrowRight' ? 30 : -30)); } }}
          onPointerEnter={mouseRotation.enter} onPointerDown={pointerDown} onPointerMove={pointerMove} onPointerUp={pointerUp} onPointerCancel={() => { mouseRotation.leave(); pointer.current = null; dragged.current = false; setDragOffset(0); }} onPointerLeave={() => { mouseRotation.leave(); if (!pointer.current) setHoveredId(null); }}
          onClickCapture={event => { if (dragged.current) { event.preventDefault(); event.stopPropagation(); dragged.current = false; } }} aria-label={focused && view === '3d' ? `${active?.title} interactive 3D view. Move your mouse, swipe horizontally or use left and right arrow keys.` : `${realm} garment rail`}>
          <div className="rail-fallback-rod" aria-hidden="true" />
          <Scene pieces={scenePieces} preloadPieces={preloadPieces} activeId={activeId} hoveredId={hoveredId} dragOffset={dragOffset} realm={realm} focused={focused} view={view} rotation={rotation} paused={(focused && view !== '3d') || bagOpen} onStatus={onStatus} />
          {visible.map(({ product, offset }) => {
            const selected = product.id === activeId, inspected = product.id === previewId;
            const pose = wardrobePresentation({ ...viewport, offset, previewOffset, preview: inspected, focused, selected, view, rotation, dragOffset });
            const productAsset = garmentAsset(product);
            return <button key={product.id} className="rail-piece" data-position={offset} data-loaded={!!ready[product.id]} data-active={selected} data-inspected={inspected}
              style={{ left: pose.left, top: pose.top, width: pose.width, height: pose.height, '--poster-width': `${pose.fullWidth}px`, '--turn': `${Math.acos(Math.abs(Math.cos(pose.turn)))}rad`, '--piece-opacity': pose.opacity } as CSSProperties}
              onClick={() => enter(product)} onPointerEnter={event => { if (event.pointerType === 'mouse' && !focused && !pointer.current) setHoveredId(product.id); }}
              aria-label={`${selected ? 'Explore' : 'Select'} ${product.title}`} aria-pressed={selected} tabIndex={focused ? -1 : 0} disabled={focused}>
              <div className="fallback-garment"><svg className="fallback-hanger" viewBox="0 0 100 65" fill="none" aria-hidden="true"><path d="M50 28V17c0-9 11-8 11-1 0 4-3 5-5 5" stroke="currentColor" strokeWidth="1.3" /><path d="M50 28 7 51c-3 2-2 5 1 5h84c3 0 4-3 1-5L50 28Z" stroke="currentColor" strokeWidth="2.5" /></svg><GarmentPoster rendered={view === 'back' && selected ? productAsset?.back : productAsset?.front} original={view === 'back' && selected ? product.backCutout : product.frontCutout} alt={`${product.title}, ${view === 'back' && selected ? 'back' : 'front'} view`} width="680" height="820" fetchPriority={selected ? 'high' : 'auto'} draggable={false} /></div>
            </button>;
          })}
          {focused && view !== '3d' && active && <div className="wardrobe-static-view" data-view={view}>{view === 'texture' ? <TextureDetail key={activeId} rendered={asset?.detail} original={asset?.artwork ?? active.frontCutout} title={active.title} /> : <GarmentPoster rendered={view === 'back' ? asset?.back : asset?.front} original={view === 'back' ? active.backCutout : active.frontCutout} alt={`${active.title}, ${view} view`} width="850" height="850" />}<span className="eyebrow">{view === 'texture' ? 'Up close / fabric & print' : `${view} view`}</span></div>}
          {focused && view === '3d' && <p className="canvas-hint">{ready[activeId] ? <><span className="mouse-rotation-hint">Move your mouse to explore 360°</span><span className="touch-rotation-hint">Swipe to explore 360°</span></> : 'Image preview · Explore Front, Back and Texture'}</p>}
        </div>
        {!active && <div className="wardrobe-empty" role="status"><h2>A little anticipation.</h2><p>No pieces are published in this realm yet.</p></div>}
        {!focused && active && <>
          <div className="wardrobe-bottom" inert={bagOpen}>
            <div className="selected-piece" aria-live="polite"><h2>{preview.title}</h2><p>{preview.commerce?.variants[0] ? money(preview.commerce.variants[0].priceWithTax, preview.commerce.variants[0].currencyCode) : 'Price unavailable'}</p></div>
            <div className="rail-controls"><button onClick={() => move(-1)} aria-label="Previous piece" disabled={collection.length < 2}>←</button><div className="rail-scrubber"><input aria-label="Browse collection" type="range" min="0" max={Math.max(0, collection.length - 1)} value={index} disabled={collection.length < 2} onChange={event => select(collection[Number(event.target.value)])} /><span>{String(index + 1).padStart(2, '0')} / {String(collection.length).padStart(2, '0')}</span></div><button onClick={() => move(1)} aria-label="Next piece" disabled={collection.length < 2}>→</button></div>
            <div className="rail-summary"><button className="text-link explore-piece" onClick={() => enter(preview)}>Explore this piece <span aria-hidden="true">↗</span></button></div>
          </div>
          <div className="wardrobe-caption"><span>Drag to browse · Select to explore</span><div className="view-switch" aria-label="Garment view"><button aria-pressed={view === 'front'} onClick={() => changeView('front')}>Front</button><button aria-pressed={view === 'back'} onClick={() => changeView('back')} disabled={!active.backCutout}>Back</button></div><Link href={`/collections?realm=${realm}`}>Shop all pieces ↗</Link></div>
        </>}
        {focused && active && <>
          <button ref={closeButton} className="focus-close" aria-label="Close product" onClick={close} inert={bagOpen}>Close <span aria-hidden="true">×</span></button>
          <section className="wardrobe-focus" aria-label={`${active.title} details`} inert={bagOpen}>
            <p className="eyebrow">{active.realm} / {active.type === 'bloom' ? 'Bloom' : 'Signature'}</p><h2>{active.title}</h2><p className="focus-description">{active.slogan}</p>
            <div className="view-switch product-view-tabs" aria-label="Product views">{(['3d', 'front', 'back', 'texture'] as const).map(mode => <button key={mode} aria-pressed={view === mode} onClick={() => changeView(mode)} disabled={mode === 'back' && !active.backCutout}>{mode === '3d' ? '3D' : mode === 'texture' ? 'Texture' : mode === 'front' ? 'Front' : 'Back'}</button>)}</div>
            <BuyBox key={active.id} variants={active.commerce?.variants ?? []} initialSize={resolved.size} onSizeChange={size => updateParams({ size })} onAdded={addedToBag} />
            <Link className="focus-product-link" href={`/products/${active.id}?view=${view}${resolved.size ? `&size=${encodeURIComponent(resolved.size)}` : ''}`}>View product details ↗</Link>
            <p className="visualization-note">{asset ? '3D design visualization · Illustrative fit and fabric' : 'Original product imagery'}</p>
          </section>
        </>}
      </section>
      {!focused && featured && <ArtworkChapter realm={realm} product={featured} onExplore={() => enter(featured)} />}
      {!focused && <section className="collection-invitation" id="collection" aria-labelledby="collection-heading"><div><p className="eyebrow">Keep following your instinct</p><h2 id="collection-heading">Find your <em>expression.</em></h2><p>{collection.length} published {realm} pieces. Explore the complete collection, your way.</p></div><Link className="primary-button" href={`/collections?realm=${realm}`}>Shop the {realm} collection<span aria-hidden="true">↗</span></Link></section>}
    </main><Footer />
  </div></RealmSurface>;
}
