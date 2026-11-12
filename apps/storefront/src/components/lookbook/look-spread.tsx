import type { PairIndex } from '@angels-demons/catalog/pair-index';
import { lookDropLabel, lookPieces, photoRatio, type Look } from '@/lib/lookbook';
import { LookFigure, type FigureHotspot } from './look-figure';
import { ShopLookList } from './shop-look-list';

const SIDE_LABEL = { angels: 'Angels', demons: 'Demons', both: 'Angels & Demons' } as const;

/**
 * One look as an editorial spread: a large photograph, how it is worn, and the pieces in it.
 * Even-numbered looks flip so the page reads as a run of spreads, not a grid.
 */
export function LookSpread({ look, index, position, priority, pairIndex }: {
  look: Look;
  index: number;
  position: number;
  priority: boolean;
  pairIndex: PairIndex;
}) {
  const pieces = lookPieces(look, pairIndex);
  const hotspots: FigureHotspot[] = look.hotspots.flatMap(spot => {
    const piece = pieces.find(item => item.slug === spot.product);
    return piece ? [{ x: spot.x, y: spot.y, piece }] : [];
  });
  const drop = lookDropLabel(look, pairIndex);
  const ratio = photoRatio(look.image.width, look.image.height) ?? '4/5';
  return (
    <li>
      <article className="lb-look" data-look={look.id} data-look-side={look.side} data-ratio={ratio} data-flip={index % 2 === 1} aria-labelledby={`${look.id}-title`}>
        <LookFigure
          lookId={look.id}
          src={look.image.src}
          alt={look.image.alt}
          ratio={ratio}
          focal={look.image.focal}
          standIn={look.image.standIn}
          priority={priority}
          hotspots={hotspots}
        />
        <div className="lb-copy" data-side={look.side === 'both' ? undefined : look.side}>
          <div className="lb-kicker">
            <p className="ad-eyebrow">{`Look ${String(position).padStart(2, '0')}`}</p>
            <p className="ad-eyebrow">{SIDE_LABEL[look.side]}</p>
            {drop && <p className="ad-eyebrow">{drop}</p>}
          </div>
          <h2 id={`${look.id}-title`} className="lb-title">{look.title}</h2>
          <p className="lb-caption">{look.caption}</p>
          <ShopLookList lookId={look.id} pieces={pieces} />
          {look.credit && <p className="ed-small">Photograph: {look.credit}</p>}
        </div>
      </article>
    </li>
  );
}
