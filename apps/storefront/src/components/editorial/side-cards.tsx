import Link from 'next/link';
import { SIDES, SIDE_ORDER } from '@/content/pages/sides';

/**
 * Angels and Demons side by side. Each card sets its own data-side, so it re-tints from the same
 * tokens while the page around it stays on the neutral palette: light and shadow, one brand world.
 */
export function SideCards({ compact = false, idPrefix = 'side' }: { compact?: boolean; idPrefix?: string }) {
  return (
    <div className={`ed-sides${compact ? ' ed-sides--compact' : ''}`}>
      {SIDE_ORDER.map(id => {
        const side = SIDES[id];
        return (
          <article key={id} className="ed-side" data-side={id} aria-labelledby={`${idPrefix}-${id}`}>
            <h3 id={`${idPrefix}-${id}`} className="ed-side-name">{side.name}</h3>
            <p className="ed-side-line">{side.line}</p>
            <ul className="ed-words" aria-label={`${side.name} in a few words`}>
              {side.words.map(word => <li key={word}>{word}</li>)}
            </ul>
            <p>{side.text}</p>
            <Link className="ad-link" href={side.cta.href}>{side.cta.label} <span className="ad-arrow" aria-hidden="true">↗</span></Link>
          </article>
        );
      })}
    </div>
  );
}
