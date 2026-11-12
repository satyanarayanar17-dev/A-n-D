import Link from 'next/link';
import type { PairView, PieceView } from '@/lib/system-view';

function Side({ side, piece }: { side: 'angels' | 'demons'; piece: PieceView }) {
  return (
    <article className="ed-pair-side" data-side={side}>
      <p className="ad-eyebrow">{side === 'angels' ? 'Angels' : 'Demons'}</p>
      <h3 className="ed-pair-name"><Link href={piece.href}>{piece.name}</Link></h3>
      <p className="ed-pair-story">{piece.story}</p>
    </article>
  );
}

/**
 * One pair as a composition: the Angel piece, THE OTHER SIDE, the Demon piece. A half-pair says
 * so plainly instead of hiding the missing side.
 */
export function PairExample({ pair }: { pair: PairView }) {
  return (
    <div className="ed-pair" data-pair={pair.slug}>
      {pair.angel
        ? <Side side="angels" piece={pair.angel} />
        : <div className="ed-pair-coming"><p className="ad-eyebrow">Angels</p><strong>The other side is coming</strong></div>}
      <div className="ed-pair-mid"><p className="ed-pair-label"><span>The other side</span></p></div>
      {pair.demon
        ? <Side side="demons" piece={pair.demon} />
        : <div className="ed-pair-coming"><p className="ad-eyebrow">Demons</p><strong>The other side is coming</strong></div>}
    </div>
  );
}
