import Link from 'next/link';
import type { LookPiece } from '@/lib/lookbook';

/**
 * SHOP THIS LOOK: every piece in the look, always visible, each a link to its page. This is the
 * complete, no-script, small-screen way to shop a look; the image hotspots only add to it.
 */
export function ShopLookList({ lookId, pieces }: { lookId: string; pieces: readonly LookPiece[] }) {
  if (!pieces.length) return null;
  return (
    <div className="lb-shop" data-shop-look={lookId}>
      <h3 id={`${lookId}-shop`} className="lb-shop-title">Shop this look</h3>
      <ol aria-labelledby={`${lookId}-shop`}>
        {pieces.map(piece => (
          <li key={piece.slug}>
            <Link className="lb-piece" href={piece.href} data-piece={piece.slug}>
              <span className="lb-num" aria-hidden="true">{piece.number}</span>
              <span className="lb-name">{piece.name}</span>
              <span className="lb-meta">
                <span className="lb-side-tag">{piece.side === 'angels' ? 'Angels' : 'Demons'}</span>
                {piece.dropLabel && <span>{piece.dropLabel}</span>}
                {piece.note && <span>{piece.note}</span>}
              </span>
              <span className="lb-go">View piece <span aria-hidden="true">↗</span></span>
            </Link>
            {piece.counterpartName && <p className="lb-pairs-with">The other side: {piece.counterpartName}</p>}
          </li>
        ))}
      </ol>
    </div>
  );
}
