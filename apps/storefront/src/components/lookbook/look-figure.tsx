'use client';

import { Fragment, useEffect, useRef, useState, type CSSProperties } from 'react';
import Link from 'next/link';
import { PhotoSlot, type PhotoRatio } from '@/components/ui/photo-slot';
import type { LookPiece } from '@/lib/lookbook';

export interface FigureHotspot {
  x: number;
  y: number;
  piece: LookPiece;
}

const sideName = (side: LookPiece['side']) => (side === 'angels' ? 'Angels' : 'Demons');

/**
 * A look's photograph with numbered hotspots. Activating a dot (tap, click, Enter or Space) reveals
 * the piece's name and a link to it: a card beside the dot on wide screens, a bottom sheet on phones.
 * Escape or a tap elsewhere closes it. The SHOP THIS LOOK list beside the image always shows every
 * piece, so the hotspots are a convenience and nothing depends on them.
 */
export function LookFigure({ lookId, src, alt, ratio, focal, standIn, priority = false, hotspots }: {
  lookId: string;
  src: string;
  alt: string;
  ratio: PhotoRatio;
  focal: { x: number; y: number };
  standIn: boolean;
  priority?: boolean;
  hotspots: readonly FigureHotspot[];
}) {
  const [open, setOpen] = useState<number | null>(null);
  const root = useRef<HTMLDivElement>(null);
  const dots = useRef<(HTMLButtonElement | null)[]>([]);

  useEffect(() => {
    if (open === null) return;
    const away = (event: PointerEvent) => {
      if (root.current && event.target instanceof Node && !root.current.contains(event.target)) setOpen(null);
    };
    const escape = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      dots.current[open]?.focus();
      setOpen(null);
    };
    document.addEventListener('pointerdown', away);
    document.addEventListener('keydown', escape);
    return () => {
      document.removeEventListener('pointerdown', away);
      document.removeEventListener('keydown', escape);
    };
  }, [open]);

  const frame = { '--lb-fx': `${focal.x}%`, '--lb-fy': `${focal.y}%` } as CSSProperties;
  return (
    <div ref={root} className="lb-figure" style={frame} data-look-figure={lookId}>
      <PhotoSlot ratio={ratio} src={src} alt={alt} standIn={standIn} priority={priority}>
        {hotspots.map((spot, index) => {
          const popId = `${lookId}-pop-${index}`;
          const isOpen = open === index;
          const position = { '--x': `${spot.x}%`, '--y': `${spot.y}%` } as CSSProperties;
          const label = `Piece ${spot.piece.number}: ${spot.piece.name}`;
          return (
            <Fragment key={`${spot.piece.slug}-${index}`}>
              <button
                type="button"
                ref={element => { dots.current[index] = element; }}
                className="lb-hotspot"
                style={position}
                aria-expanded={isOpen}
                aria-controls={popId}
                aria-label={label}
                data-hotspot={spot.piece.slug}
                onClick={() => setOpen(isOpen ? null : index)}
              >
                {spot.piece.number}
              </button>
              <div
                id={popId}
                className="lb-pop"
                style={position}
                role="group"
                aria-label={label}
                data-open={isOpen}
                data-h={spot.x < 38 ? 'left' : spot.x > 62 ? 'right' : 'center'}
                data-v={spot.y > 60 ? 'above' : 'below'}
              >
                <p className="ad-eyebrow">{`Piece ${spot.piece.number} · ${sideName(spot.piece.side)}`}</p>
                <p className="lb-pop-name">{spot.piece.name}</p>
                <p className="lb-pop-meta">{[spot.piece.dropLabel, spot.piece.note].filter(Boolean).join(' · ')}</p>
                <Link className="lb-pop-link" href={spot.piece.href}>View piece <span aria-hidden="true">↗</span></Link>
                <button
                  type="button"
                  className="lb-pop-close"
                  aria-label="Close"
                  onClick={() => { dots.current[index]?.focus(); setOpen(null); }}
                >
                  <span aria-hidden="true">×</span>
                </button>
              </div>
            </Fragment>
          );
        })}
      </PhotoSlot>
    </div>
  );
}
