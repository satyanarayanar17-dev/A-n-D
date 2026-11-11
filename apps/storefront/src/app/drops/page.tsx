import type { Metadata } from 'next';
import Link from 'next/link';
import { activeDrops, piecesOfDrop } from '@angels-demons/catalog/pairs';
import { PageShell } from '@/components/site/page-shell';
import { NextDrop } from '@/components/shop/next-drop';
import '@/styles/pages/shop.css';

export const metadata: Metadata = {
  title: 'Drops',
  description: 'Each drop starts with one human theme and asks it from both sides: an Angel piece and its Demon counterpart.',
};

export default function DropsPage() {
  const drops = activeDrops();
  return (
    <PageShell side="both">
      <div className="ad-container">
        <header className="ad-page-head">
          <p className="ad-eyebrow ad-eyebrow--accent">Human-theme drops</p>
          <h1 className="ad-h1">One idea, <em>both sides.</em></h1>
          <p className="ad-lead">A drop starts with a human theme: freedom, identity, desire, control. We ask what it feels like from each side, and make a piece for each answer.</p>
        </header>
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
    </PageShell>
  );
}
