import type { Metadata } from 'next';
import Link from 'next/link';
import { activeDrops, piecesOfDrop } from '@angels-demons/catalog/pairs';
import { RailWalk } from '@/components/house/rail-walk';
import { PageShell } from '@/components/site/page-shell';
import { NextDrop } from '@/components/shop/next-drop';
import { priceLabel } from '@/components/shop/piece-card';
import { getProducts } from '@/lib/commerce';
import { railWalkPieces } from '@/lib/rail-walk';
import '@/styles/pages/shop.css';

export const metadata: Metadata = {
  title: 'Drops',
  description: 'Each drop starts with one human theme and asks it from both sides: an Angel piece and its Demon counterpart.',
};

export const dynamic = 'force-dynamic';

export default async function DropsPage() {
  const drops = activeDrops(), rail = railWalkPieces((await getProducts()).products, priceLabel);
  const head = <><h1 id="drops-title" className="ad-h1">One idea, <em>both sides.</em></h1><p>A drop starts with a human theme: freedom, identity, desire, control. We ask what it feels like from each side, and make a piece for each answer.</p></>;
  return (
    <PageShell side="both" scene>
      {rail.length > 0 ? <RailWalk pieces={rail} labelledBy="drops-title" decorative>{head}</RailWalk> : <header className="hs-rail-head hs-rail-head--alone">{head}</header>}
      <section className="hs-list" data-view="quiet" aria-label="The drops">
      <div className="ad-container">
        <div className="ad-drop-index">
          {drops.map(drop => (
            <Link key={drop.slug} className="ad-drop-tile" href={`/drops/${drop.slug}`}>
              <span className="ad-drop-tile-number" aria-hidden="true">{String(drop.number).padStart(2, '0')}</span>
              <span className="ad-eyebrow">Drop {String(drop.number).padStart(2, '0')}</span>
              <span className="ad-h2">{drop.name}</span>
              <span className="ad-drop-tile-lines">
                <span><span className="ad-pair-side">Angels</span> {drop.angelLine}</span>
                <span><span className="ad-pair-side">Demons</span> {drop.demonLine}</span>
              </span>
              <span className="ad-muted">{piecesOfDrop(drop.slug).length} pieces</span>
            </Link>
          ))}
        </div>
      </div>
      <NextDrop />
      </section>
    </PageShell>
  );
}
