'use client';

import { useRef, useState, type PointerEvent } from 'react';
import { GarmentPoster } from './garment-poster';

/** Magnification stays inside the Texture view; vertical scrolling remains native. */
export function TextureDetail({ rendered, original, title }: { rendered?: string | null; original?: string | null; title: string }) {
  const [zoomed, setZoomed] = useState(false);
  const image = useRef<HTMLDivElement>(null);
  const drag = useRef<{ x: number; y: number; origin: number } | null>(null);
  const origin = useRef(50);
  function move(event: PointerEvent<HTMLDivElement>) {
    if (!zoomed || !image.current) return;
    const bounds = event.currentTarget.getBoundingClientRect();
    if (event.pointerType === 'mouse' && !drag.current) {
      image.current.style.transformOrigin = `${Math.max(0, Math.min(100, (event.clientX - bounds.left) / bounds.width * 100))}% ${Math.max(0, Math.min(100, (event.clientY - bounds.top) / bounds.height * 100))}%`;
    } else if (drag.current) {
      const dx = event.clientX - drag.current.x, dy = event.clientY - drag.current.y;
      if (Math.abs(dx) <= Math.abs(dy) || Math.abs(dx) < 8) return;
      if (!event.currentTarget.hasPointerCapture(event.pointerId)) event.currentTarget.setPointerCapture(event.pointerId);
      origin.current = Math.max(0, Math.min(100, drag.current.origin - dx / bounds.width * 100));
      image.current.style.transformOrigin = `${origin.current}% 50%`;
    }
  }
  function finish(event: PointerEvent<HTMLDivElement>) {
    drag.current = null;
    if (event.currentTarget.hasPointerCapture(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId);
  }
  return <div className="texture-detail" data-zoomed={zoomed} onPointerDown={event => { if (zoomed) drag.current = { x: event.clientX, y: event.clientY, origin: origin.current }; }} onPointerMove={move} onPointerUp={finish} onPointerCancel={finish} onLostPointerCapture={() => { drag.current = null; }}>
    <div ref={image} className="texture-detail-image"><GarmentPoster rendered={rendered} original={original ?? null} alt={`${title}, fabric texture and print detail`} width="1000" height="1000" draggable={false} /></div>
    <button type="button" className="texture-zoom" aria-pressed={zoomed} onClick={() => { setZoomed(value => !value); origin.current = 50; if (image.current) image.current.style.transformOrigin = '50% 50%'; }}>{zoomed ? 'Reset detail' : 'Magnify detail'}<span aria-hidden="true">{zoomed ? '−' : '+'}</span></button>
  </div>;
}
