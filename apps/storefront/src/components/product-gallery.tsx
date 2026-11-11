'use client';

import { useCallback, useEffect, useId, useRef, useState, type PointerEvent } from 'react';
import { useSearchParams } from 'next/navigation';
import dynamic from 'next/dynamic';
import { GarmentPoster } from './garment-poster';
import { TextureDetail } from './texture-detail';
import { useCart } from './cart-provider';
import { useMouseRotation } from './use-mouse-rotation';
import type { GarmentAsset } from '@/lib/garment-assets';
import { normalizeGarmentView, type GarmentView, type Realm } from '@/lib/wardrobe-state';
import './wardrobe.css';
import './product-gallery.css';

const Scene = dynamic(() => import('./wardrobe-scene').then(module => module.WardrobeScene), { ssr: false });
const views = [{ id: '3d', label: '3D' }, { id: 'front', label: 'Front' }, { id: 'back', label: 'Back' }, { id: 'texture', label: 'Texture' }] as const;

export function ProductGallery({ title, front, back, asset, realm = 'angels' }: {
  title: string; front: string | null; back: string | null; asset?: GarmentAsset | null; realm?: Realm;
}) {
  const params = useSearchParams();
  const requestedView = normalizeGarmentView(params.get('view'));
  const [selectedView, setSelectedView] = useState<GarmentView>(requestedView);
  const observedView = useRef(`${asset?.id ?? ''}:${requestedView}`);
  const view = selectedView === 'back' && !back && !asset?.back ? 'front' : selectedView;
  const [rotation, setRotation] = useState(0);
  const [status, setStatus] = useState<'loading' | 'ready' | 'fallback'>(asset ? 'loading' : 'fallback');
  const [dragging, setDragging] = useState(false);
  const pointer = useRef<{ id: number; x: number; y: number; angle: number; direction: 'pending' | 'horizontal' | 'vertical' } | null>(null);
  const panelId = useId();
  const helpId = useId();
  const { isOpen: bagOpen } = useCart();
  const onStatus = useCallback((id: string, ready: boolean) => {
    if (id === asset?.id) setStatus(ready ? 'ready' : 'fallback');
  }, [asset?.id]);
  const interactive = view === '3d' && status === 'ready' && !bagOpen;
  const ready = status === 'ready';
  const mouseRotation = useMouseRotation({ enabled: interactive, resetKey: `${asset?.id ?? title}:${view}`, onRotate: delta => setRotation(value => value + delta) });

  useEffect(() => {
    const key = `${asset?.id ?? ''}:${requestedView}`;
    // The initial state already owns the server view. A delayed mount effect must
    // not overwrite a customer's first click before history finishes notifying Next.
    if (observedView.current !== key) { observedView.current = key; setSelectedView(requestedView); }
  }, [requestedView, asset?.id]);
  useEffect(() => {
    const restore = () => setSelectedView(normalizeGarmentView(new URLSearchParams(window.location.search).get('view')));
    window.addEventListener('popstate', restore);
    return () => window.removeEventListener('popstate', restore);
  }, []);

  useEffect(() => {
    setRotation(0); pointer.current = null; setDragging(false);
  }, [view, asset?.id]);
  useEffect(() => { setStatus(asset ? 'loading' : 'fallback'); }, [asset?.id]);

  function changeView(next: GarmentView) {
    // Respond immediately even before Next's history subscription has settled.
    setSelectedView(next);
    setRotation(0);
    const url = new URL(window.location.href);
    url.searchParams.set('view', next);
    // Next synchronizes useSearchParams for public history writes. Its internal
    // history markers must not be copied into our data, or that sync is skipped.
    window.history.replaceState(null, '', url);
  }

  function pointerDown(event: PointerEvent<HTMLDivElement>) {
    if (!interactive || event.button !== 0 || event.pointerType === 'mouse') return;
    event.currentTarget.focus({ preventScroll: true });
    pointer.current = { id: event.pointerId, x: event.clientX, y: event.clientY, angle: rotation, direction: 'pending' };
  }
  function pointerMove(event: PointerEvent<HTMLDivElement>) {
    if (mouseRotation.move(event)) return;
    const start = pointer.current;
    if (!start || start.id !== event.pointerId || !interactive) return;
    const dx = event.clientX - start.x, dy = event.clientY - start.y;
    if (start.direction === 'pending' && Math.max(Math.abs(dx), Math.abs(dy)) > 8) {
      start.direction = Math.abs(dx) > Math.abs(dy) ? 'horizontal' : 'vertical';
    }
    if (start.direction !== 'horizontal') return;
    if (!event.currentTarget.hasPointerCapture(event.pointerId)) event.currentTarget.setPointerCapture(event.pointerId);
    setDragging(true);
    // Unbounded angle permits repeated full turns without a slider end stop.
    setRotation(start.angle + dx * .65);
  }
  function finishPointer(event: PointerEvent<HTMLDivElement>) {
    pointer.current = null; setDragging(false);
    if (event.currentTarget.hasPointerCapture(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId);
  }

  const poster = view === 'texture' ? asset?.detail : view === 'back' ? asset?.back : asset?.front;
  const original = view === 'texture' ? asset?.artwork ?? front : view === 'back' ? back : front;
  const imageLabel = view === 'texture' ? 'fabric and print texture detail' : `${view === 'back' ? 'back' : 'front'} view`;

  return <div className="product-gallery dimensional-gallery four-view-gallery" data-view={view} data-ready={ready} data-realm={realm} data-dragging={dragging}>
    <span className="eyebrow gallery-note">A closer look</span>
    <div className="product-view-stage" id={panelId} role="group" aria-label={`${title}, ${view === '3d' ? 'interactive 3D view' : imageLabel}`}
      aria-describedby={view === '3d' ? helpId : undefined} tabIndex={view === '3d' ? 0 : -1}
      data-interactive={interactive} data-rotation={Math.round(rotation)}
      onPointerEnter={mouseRotation.enter} onPointerLeave={mouseRotation.leave}
      onPointerDown={pointerDown} onPointerMove={pointerMove} onPointerUp={finishPointer} onPointerCancel={finishPointer}
      onLostPointerCapture={() => { pointer.current = null; setDragging(false); }}
      onKeyDown={event => {
        if (!interactive || !['ArrowLeft', 'ArrowRight'].includes(event.key)) return;
        event.preventDefault(); event.stopPropagation();
        setRotation(previous => previous + (event.key === 'ArrowLeft' ? -15 : 15));
      }}>
      <div className="product-stage-atmosphere" aria-hidden="true"><span /><span /><span /></div>
      {asset && <Scene standalone pieces={[{ id: asset.id, model: asset.model, offset: 0 }]} activeId={asset.id} realm={realm} focused view={view}
        rotation={rotation} paused={view !== '3d' || bagOpen} onStatus={onStatus} />}
      <div className="gallery-poster">{view === 'texture' ? <TextureDetail key={asset?.id ?? title} rendered={poster} original={original} title={title} /> : <GarmentPoster rendered={poster} original={original} alt={`${title}, ${imageLabel}`}
        width="800" height="1000" fetchPriority="high" draggable={false} />}</div>
    </div>
    <div className="gallery-tools">
      <div className="view-switch product-view-tabs" role="group" aria-label="Product views">
        {views.map(item => <button type="button" key={item.id} aria-pressed={view === item.id} aria-controls={panelId}
          disabled={item.id === 'back' && !back && !asset?.back} onClick={() => changeView(item.id)}>{item.label}</button>)}
      </div>
      <p id={helpId} className="product-interaction-note" aria-live="polite">{view === '3d'
        ? ready ? <><span className="mouse-rotation-hint">Move your mouse to explore 360°</span><span className="touch-rotation-hint">Swipe to explore 360°</span><span className="sr-only">. Use Left and Right arrow keys when the model is focused.</span></>
          : status === 'loading' ? 'Preparing the 3D view. You can explore the images now.' : '3D is unavailable. Explore the front, back and texture images.'
        : view === 'texture' ? 'Fabric and print, up close.' : `${view === 'back' ? 'Back' : 'Front'} view`}</p>
      <p className="image-note">{asset ? 'Design visualization · Illustrative fit and fabric' : 'Product imagery preview'}</p>
    </div>
  </div>;
}
