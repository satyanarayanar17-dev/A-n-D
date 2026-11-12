import Link from 'next/link';
import type { DropView, PieceView } from '@/lib/system-view';

function PieceLink({ piece }: { piece: PieceView | null }) {
  return piece ? <Link href={piece.href}>{piece.name}</Link> : <span className="ed-pairlist-coming">The other side is coming</span>;
}

/** The drops, one human theme at a time: its Angel line and Demon line, and the pairs inside it. */
export function DropList({ drops }: { drops: readonly DropView[] }) {
  return (
    <ol className="ed-drops">
      {drops.map(drop => (
        <li key={drop.slug} className="ed-drop" id={`drop-${drop.slug}`}>
          <div>
            <p className="ad-eyebrow ad-eyebrow--accent">{drop.numberLabel}</p>
            <h3 className="ed-drop-title">{drop.name}</h3>
            {drop.status === 'upcoming' && <span className="ad-chip ad-chip--planned">Next drop</span>}
          </div>
          <div>
            <ul className="ed-lines">
              <li><span className="ad-eyebrow">Angels</span><strong>{drop.angelLine}</strong></li>
              <li><span className="ad-eyebrow">Demons</span><strong>{drop.demonLine}</strong></li>
            </ul>
            <p className="ed-drop-idea">{drop.idea}</p>
          </div>
          <ul className="ed-pairlist" aria-label={`Pairs in ${drop.numberLabel}, ${drop.name}`}>
            {drop.pairs.map(pair => (
              <li key={pair.slug}>
                <span className="ad-eyebrow">{pair.name}</span>
                <p className="ed-pairlist-names"><PieceLink piece={pair.angel} /><i aria-hidden="true">⇄</i><PieceLink piece={pair.demon} /></p>
              </li>
            ))}
          </ul>
        </li>
      ))}
    </ol>
  );
}
