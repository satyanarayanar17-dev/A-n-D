'use client';

import { useSearchParams } from 'next/navigation';
import { useEffect, useMemo, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react';
import { GarmentPoster } from '@/components/garment-poster';
import { house, useHouse, useWish } from '@/house/bridge';
import type { GarmentAsset } from '@/lib/garment-assets';
import { FITTING_VIEWS, normalizeFittingView, type FittingView } from '@/lib/fitting-view';

const CAMERA: Record<FittingView, string | null> = { front: null, back: null, print: 'product-print', cloth: 'product-cloth' };

/**
 * The garment in the fitting alcove. The empty part of the page over it is the place to take hold of it: drag to turn it,
 * or use the arrow keys. The four views are four places to stand. Without the live room the same views are pictures.
 */
export function Fitting({ id, other, title, front, back, asset, madeUp }: { id: string; other: string | null; title: string; front: string | null; back: string | null; asset: GarmentAsset | null; madeUp: boolean }) {
  const params = useSearchParams(), requested = normalizeFittingView(params.get('view'));
  const [view, setView] = useState<FittingView>(requested), [turning, setTurning] = useState(false);
  const mode = useHouse(news => news.mode), live = mode === 'live' && madeUp, [taken, setTaken] = useState(live), hold = useRef<{ id: number; x: number; y: number; going: boolean } | null>(null);
  useWish('product', useMemo(() => madeUp ? { id, other, back: view === 'back', view: CAMERA[view] } : null, [id, other, view, madeUp]));
  useEffect(() => { setView(requested); }, [requested]);
  // The picture hangs exactly where the shirt will be; it fades once the shirt itself is there.
  useEffect(() => { if (!live) { setTaken(false); return; } const id = setTimeout(() => setTaken(true), 900); return () => clearTimeout(id); }, [live]);

  function choose(next: FittingView) {
    setView(next); house.send('face');
    const url = new URL(location.href); url.searchParams.set('view', next); history.replaceState(null, '', url);
  }
  function down(event: PointerEvent<HTMLDivElement>) { if (event.button === 0) hold.current = { id: event.pointerId, x: event.clientX, y: event.clientY, going: false }; }
  function move(event: PointerEvent<HTMLDivElement>) {
    const start = hold.current; if (!start || start.id !== event.pointerId) return; const dx = event.clientX - start.x, dy = event.clientY - start.y;
    if (!start.going) { if (Math.hypot(dx, dy) < 7) return; if (Math.abs(dy) > Math.abs(dx)) { hold.current = null; return; } start.going = true; event.currentTarget.setPointerCapture(event.pointerId); setTurning(true); }
    house.send('drag', dx / Math.max(240, event.currentTarget.clientWidth) * Math.PI * 1.5); start.x = event.clientX;
  }
  function up(event: PointerEvent<HTMLDivElement>) { hold.current = null; setTurning(false); house.send('drop'); if (event.currentTarget.hasPointerCapture(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId); }
  function key(event: KeyboardEvent<HTMLDivElement>) { if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return; event.preventDefault(); house.send('turn', event.key === 'ArrowLeft' ? -Math.PI / 6 : Math.PI / 6); }

  const picture = view === 'back' ? { rendered: asset?.back, original: back } : view === 'front' ? { rendered: asset?.front, original: front } : { rendered: view === 'cloth' ? asset?.detail : asset?.print, original: front };
  const label = FITTING_VIEWS.find(item => item.id === view)!.label.toLowerCase();
  return (
    <div className="hs-fitting" data-view-name={view} data-live={live}>
      {live && <div className="hs-fitting-hold" role="group" tabIndex={0} aria-label={`${title}, ${label} view. Drag it, or use the left and right arrow keys, to turn it.`} data-turning={turning} onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up} onKeyDown={key} />}
      {!taken && <div className="hs-fitting-picture" aria-hidden={live || undefined}><GarmentPoster rendered={picture.rendered} original={picture.original} alt={`${title}, ${label} view`} width="1000" height="1200" fetchPriority="high" draggable={false} /></div>}
      <div className="hs-fitting-tools" data-cover="" data-under="">
        <div className="hs-choice" role="group" aria-label="Garment views">
          {FITTING_VIEWS.map(item => <button type="button" key={item.id} aria-pressed={view === item.id} disabled={item.id === 'back' && !back && !asset?.back} onClick={() => choose(item.id)}>{item.label}</button>)}
        </div>
        {madeUp && mode !== 'still' && <p className="hs-fitting-hint" data-ready={live}>Touch the cloth. Drag to turn it.</p>}
      </div>
    </div>
  );
}
