import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { activeDrops, drops as allDrops, pairIndex } from '@angels-demons/catalog/pairs';
import { PageShell } from '@/components/site/page-shell';
import { OfflineNotice } from '@/components/site/offline-notice';
import { PairCard } from '@/components/ui/pair-card';
import { DropHeader } from '@/components/shop/drop-header';
import { NextDrop } from '@/components/shop/next-drop';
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

  return (
    <PageShell side="both" notice={!data.online ? <OfflineNotice /> : undefined}>
      <div className="ad-container">
        <nav className="ad-crumbs" aria-label="Breadcrumb"><Link href="/drops">← All drops</Link><Link href="/shop">Shop all</Link></nav>
        <div className="ad-drop-section" data-pairs={group?.pairs.length ?? 0}>
          <DropHeader drop={drop} headingId="drop-title" level={1} />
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
    </PageShell>
  );
}
