'use client';

import Link from 'next/link';
import { useEffect, useMemo, useRef, type CSSProperties, type PointerEvent, type ReactNode } from 'react';
import { useWish } from '@/house/bridge';
import type { Realm } from '@/lib/side';

export type RailWalkPiece = { id: string; title: string; price: string; realm: Realm; picture: string | null };

/**
 * The long rail in the hall. Scrolling the page walks along it, dragging sideways does the same, and every shirt
 * is a link that sits exactly over the garment. The full list below or behind it stays the accessible way in,
 * so `decorative` rails keep out of the tab order.
 */
export function RailWalk({ pieces, children, labelledBy, decorative = false }: { pieces: RailWalkPiece[]; children?: ReactNode; labelledBy: string; decorative?: boolean }) {
  const key = pieces.map(piece => piece.id).join();
  const rail = useMemo(() => ({ ids: key ? key.split(',') : [], active: null }), [key]);
  useWish('rail', rail);
  const section = useRef<HTMLElement>(null), meter = useRef<HTMLElement>(null);
  const drag = useRef<{ id: number; x: number; y: number; from: number; going: boolean } | null>(null), dragged = useRef(false);
  const count = pieces.length;

  const span = () => { const box = section.current!.getBoundingClientRect(); return { top: box.top + scrollY, length: Math.max(1, box.height - innerHeight) }; };
  const reach = (index: number) => { if (!section.current) return; const { top, length } = span(); window.scrollTo({ top: top + (count > 1 ? index / (count - 1) : 0) * length, behavior: 'instant' }); };

  useEffect(() => {
    const update = () => { const line = meter.current; if (!line || !section.current) return; const { top, length } = span(); line.style.setProperty('--walked', String(Math.max(0, Math.min(1, (scrollY - top) / length)))); };
    update(); addEventListener('scroll', update, { passive: true }); addEventListener('resize', update);
    return () => { removeEventListener('scroll', update); removeEventListener('resize', update); };
  }, [key]);

  function down(event: PointerEvent<HTMLDivElement>) { dragged.current = false; if (event.button !== 0 || event.pointerType === 'touch' && !matchMedia('(pointer: coarse)').matches) return; drag.current = { id: event.pointerId, x: event.clientX, y: event.clientY, from: scrollY, going: false }; }
  function move(event: PointerEvent<HTMLDivElement>) {
    const start = drag.current; if (!start || start.id !== event.pointerId) return; const dx = event.clientX - start.x, dy = event.clientY - start.y;
    if (!start.going) { if (Math.abs(dx) < 8 || Math.abs(dx) < Math.abs(dy)) return; start.going = true; dragged.current = true; event.currentTarget.setPointerCapture(event.pointerId); }
    const { top, length } = span(), pace = length / Math.max(innerWidth * .32 * (count - 1), 1);
    window.scrollTo({ top: Math.max(top, Math.min(top + length, start.from - dx * pace)), behavior: 'instant' });
  }
  function up(event: PointerEvent<HTMLDivElement>) { drag.current = null; if (event.currentTarget.hasPointerCapture(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId); }

  return (
    <section ref={section} className="hs-rail" data-view="rail" data-decorative={decorative || undefined} aria-labelledby={labelledBy} style={{ '--pieces': count } as CSSProperties}>
      <div className="hs-rail-pin" data-pin="" onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up}
        onClickCapture={event => { if (dragged.current) { event.preventDefault(); event.stopPropagation(); dragged.current = false; } }}>
        <div className="hs-rail-head" data-cover="" data-over="">{children}</div>
        <ul className="hs-rail-list" aria-hidden={decorative || undefined}>
          {pieces.map((piece, index) => (
            <li key={piece.id}>
              <Link className="hs-tag" data-anchor={`rail:${index}`} data-near="no" data-realm={piece.realm} href={`/products/${encodeURIComponent(piece.id)}`} draggable={false} tabIndex={decorative ? -1 : undefined}
                onFocus={event => { if (event.currentTarget.matches(':focus-visible')) reach(index); }}>
                {piece.picture && <img className="hs-picture" src={piece.picture} alt="" loading="lazy" decoding="async" width="1020" height="1230" />}
                <span className="hs-tag-label"><b>{piece.title}</b><small>{piece.price}</small></span>
              </Link>
            </li>
          ))}
        </ul>
        <div className="hs-meter" data-under="66" aria-hidden="true"><span>Walk the rail</span><i ref={meter} /></div>
      </div>
    </section>
  );
}
