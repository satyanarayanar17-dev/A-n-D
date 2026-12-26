import Link from 'next/link';
import { BrandMark } from '@/components/brand/brand-mark';
import { openingCopy } from '@/content/worlds';
import { realmLabel, type Realm } from '@/lib/side';
import { shopHref } from '@/lib/site-map';
import { DoorLink } from './door-link';
import { RailWalk, type RailWalkPiece } from './rail-walk';
import '@/styles/pages/home.css';

/**
 * The entrance hall. The emblem hangs between two doorways, and each doorway is a live view of the boutique
 * behind it. Scrolling walks up to the emblem, then along the rail with every piece of the collection.
 */
export function Home({ remembered, pieces }: { remembered: Realm | null; pieces: RailWalkPiece[] }) {
  const c = openingCopy;
  return (
    <>
      <section className="hs-hall" data-view="hall" aria-labelledby="opening-title">
        <DoorLink className="ad-door hs-door" data-anchor="door:angels" data-realm="angels" href="/angels" to="angels">
          <span className="hs-door-text"><span className="ad-door-label">{c.angels.label}</span><span className="ad-door-line">{c.angels.line}</span><span className="ad-door-cta">{c.angels.cta} <span aria-hidden="true">↗</span></span></span>
        </DoorLink>
        <div className="hs-hall-copy" data-cover="">
          <BrandMark className="hs-hall-mark" />
          <h1 id="opening-title" className="ad-display">{c.headline}</h1>
          <p className="hs-hall-line">{c.line}</p>
          <p className="hs-hall-quiet">
            {remembered && <DoorLink href={`/${remembered}`} to={remembered}>Continue as {realmLabel(remembered)} →</DoorLink>}
            <Link href={shopHref()}>Browse everything →</Link>
          </p>
        </div>
        <DoorLink className="ad-door hs-door" data-anchor="door:demons" data-realm="demons" href="/demons" to="demons">
          <span className="hs-door-text"><span className="ad-door-label">{c.demons.label}</span><span className="ad-door-line">{c.demons.line}</span><span className="ad-door-cta">{c.demons.cta} <span aria-hidden="true">↗</span></span></span>
        </DoorLink>
      </section>

      <section className="hs-idea" data-view="emblem" aria-labelledby="idea-title">
        <div className="ad-container">
          <div className="hs-idea-copy" data-cover="">
            <h2 id="idea-title" className="ad-h1">{c.both}</h2>
            <p className="ad-lead">{c.explainer}</p>
            <p><Link className="ad-link" href="/the-system">How the pairs work <span className="ad-arrow" aria-hidden="true">↗</span></Link></p>
          </div>
        </div>
      </section>

      {pieces.length > 0 && (
        <RailWalk pieces={pieces} labelledBy="rail-title">
          <h2 id="rail-title" className="ad-h2">One rail, <em>both sides.</em></h2>
          <Link className="ad-link" href={shopHref()}>Shop all <span className="ad-arrow" aria-hidden="true">↗</span></Link>
        </RailWalk>
      )}
    </>
  );
}
