import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { activeDrops, drops as allDrops, pairIndex } from '@angels-demons/catalog/pairs';
import { RailWalk } from '@/components/house/rail-walk';
import { PageShell } from '@/components/site/page-shell';
import { OfflineNotice } from '@/components/site/offline-notice';
import { PairCard } from '@/components/ui/pair-card';
import { DropHeader } from '@/components/shop/drop-header';
import { NextDrop } from '@/components/shop/next-drop';
import { priceLabel } from '@/components/shop/piece-card';
import { railWalkPieces } from '@/lib/rail-walk';
import { getProducts } from '@/lib/commerce';
import { groupByDrop } from '@/lib/shop-params';
import '@/styles/pages/shop.css';

export const dynamic = 'force-dynamic';

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const { slug } = await params;
  const drop = allDrops.find(item => item.slug === slug);
  return drop ? { title: `Drop ${String(drop.number).padStart(2, '0')} · ${drop.name}`, description: `${drop.angelLine}, or ${drop.demonLine.charAt(0).toLowerCase()}${drop.demonLine.slice(1)}. One theme, both sides.` } : { title: 'Drop not found' };
}

export default async function DropPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const drop = allDrops.find(item => item.slug === slug);
  if (!drop) notFound();
  const data = await getProducts();
  const group = groupByDrop(data.products, pairIndex).drops.find(item => item.slug === slug);
  const live = activeDrops();
  const position = live.findIndex(item => item.slug === slug);
  const previous = position > 0 ? live[position - 1] : null;
  const next = position >= 0 && position < live.length - 1 ? live[position + 1] : null;

  const rail = railWalkPieces(group ? group.pairs.flatMap(pair => [pair.angel, pair.demon]).filter(product => product !== null && product !== undefined) : [], priceLabel);
  const head = <DropHeader drop={drop} headingId="drop-title" level={1} brief />;

  return (
    <PageShell side="both" scene notice={!data.online ? <OfflineNotice /> : undefined}>
      {rail.length > 0 ? <RailWalk pieces={rail} labelledBy="drop-title" decorative>{head}</RailWalk> : <header className="hs-rail-head hs-rail-head--alone">{head}</header>}
      <section className="hs-list" data-view="quiet" aria-label={`The pieces of ${drop.name}`}>
      <div className="ad-container">
        <nav className="ad-crumbs" aria-label="Breadcrumb"><Link href="/drops">← All drops</Link><Link href="/shop">Shop all</Link></nav>
        <p className="ad-lead">{drop.idea}</p>
        <div className="ad-drop-section">
          {group
            ? <div className="ad-pair-list">{group.pairs.map(pair => <PairCard key={pair.pairSlug} group={pair} />)}</div>
            : <p className="ad-muted" role="status">The pieces of this drop will appear here as soon as they are published.</p>}
        </div>
        <nav className="ad-drop-nav" aria-label="Other drops">
          {previous ? <Link href={`/drops/${previous.slug}`}>← Drop {String(previous.number).padStart(2, '0')} · {previous.name}</Link> : <span />}
          {next ? <Link href={`/drops/${next.slug}`}>Drop {String(next.number).padStart(2, '0')} · {next.name} →</Link> : <span />}
        </nav>
      </div>
      <NextDrop />
      </section>
    </PageShell>
  );
}
