import type { Metadata } from 'next';
import Link from 'next/link';
import { drops as overlayDrops, pairIndex } from '@angels-demons/catalog/pairs';
import { PageShell } from '@/components/site/page-shell';
import { OfflineNotice } from '@/components/site/offline-notice';
import { PairCard } from '@/components/ui/pair-card';
import { PieceCard } from '@/components/shop/piece-card';
import { ShopToolbar } from '@/components/shop/shop-toolbar';
import { DropHeader } from '@/components/shop/drop-header';
import { NextDrop } from '@/components/shop/next-drop';
import { TbcBanner } from '@/components/ui/fact';
import { getProducts } from '@/lib/commerce';
import { filterAndSort, groupByDrop, parseShopParams, shopUrl } from '@/lib/shop-params';
import '@/styles/pages/shop.css';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = {
  title: 'Shop all',
  description: 'Every Angels & Demons piece in one place. Each belongs to a pair: an Angel and its Demon counterpart.',
};

export default async function ShopPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const params = parseShopParams(await searchParams, overlayDrops.map(drop => drop.slug));
  const data = await getProducts();
  const visible = filterAndSort(data.products, params);
  const byId = new Map(data.products.map(product => [product.id, product]));
  const counts = { all: data.products.length, angels: data.products.filter(p => p.realm === 'angels').length, demons: data.products.filter(p => p.realm === 'demons').length };
  const grouped = !params.q && params.side === 'all' && params.sort === 'featured' ? groupByDrop(visible, pairIndex) : null;
  const filtering = !!(params.q || params.drop || params.side !== 'all');
  const tabs = [
    { side: 'all' as const, label: 'All', count: counts.all },
    { side: 'angels' as const, label: 'Angels', count: counts.angels },
    { side: 'demons' as const, label: 'Demons', count: counts.demons },
  ];

  return (
    <PageShell side="both" notice={!data.online ? <OfflineNotice /> : undefined}>
      <div className="ad-container">
        <header className="ad-page-head">
          <p className="ad-eyebrow ad-eyebrow--accent">The complete drop</p>
          <h1 className="ad-h1">Shop <em>all.</em></h1>
          <p className="ad-lead">Every piece belongs to a pair: an Angel and its Demon counterpart, two readings of one human idea. Browse by side, by drop, or all at once.</p>
        </header>

        <nav className="ad-tabs" aria-label="Filter by side">
          {tabs.map(tab => (
            <Link key={tab.side} href={shopUrl(params, { side: tab.side })} aria-current={params.side === tab.side ? 'page' : undefined}>
              {tab.label}<span className="ad-tab-count">{tab.count}</span>
            </Link>
          ))}
        </nav>

        <ShopToolbar params={params} drops={overlayDrops.map(drop => ({ slug: drop.slug, label: `Drop ${String(drop.number).padStart(2, '0')} · ${drop.name}` }))} count={visible.length} />
        <TbcBanner ids={['pricing.final']}>Prices shown are sample prices until final pricing is confirmed.</TbcBanner>

        {visible.length === 0 && (
          <div className="ad-empty" role="status">
            <h2 className="ad-h2">A different <em>expression?</em></h2>
            <p className="ad-muted">Nothing matches that search. Try another name, theme or side.</p>
            <Link className="ad-button ad-button--primary" href="/shop">Show everything <span aria-hidden="true">↗</span></Link>
          </div>
        )}

        {grouped ? (
          <div className="ad-drop-list">
            {grouped.drops.map(drop => (
              <section key={drop.slug} className="ad-drop-section" data-pairs={drop.pairs.length} aria-labelledby={`drop-${drop.slug}`}>
                <DropHeader drop={drop} headingId={`drop-${drop.slug}`} link />
                <div className="ad-pair-list">{drop.pairs.map(pair => <PairCard key={pair.pairSlug} group={pair} />)}</div>
              </section>
            ))}
            {grouped.loose.length > 0 && (
              <section className="ad-drop-section" aria-labelledby="more-pieces">
                <header className="ad-drop-head"><p className="ad-eyebrow ad-eyebrow--accent">More</p><h2 id="more-pieces" className="ad-h2">More pieces</h2></header>
                <div className="ad-piece-grid">{grouped.loose.map(product => <PieceCard key={product.id} product={product} />)}</div>
              </section>
            )}
          </div>
        ) : visible.length > 0 && (
          <div className="ad-piece-grid" data-filtering={filtering || undefined}>
            {visible.map((product, index) => (
              <PieceCard key={product.id} product={product} priority={index < 4} counterpart={product.story?.counterpartId ? byId.get(product.story.counterpartId) ?? null : null} />
            ))}
          </div>
        )}
      </div>
      <NextDrop />
    </PageShell>
  );
}
