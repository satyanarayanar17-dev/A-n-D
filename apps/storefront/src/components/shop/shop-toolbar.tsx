'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { SORTS, shopUrl, type ShopParams } from '@/lib/shop-params';

/**
 * Drop, search and sort for Shop All. The URL is the state: submitting (or changing a select) navigates to
 * `/shop?...`. Without JavaScript the same form submits as a plain GET, so the page still works.
 */
export function ShopToolbar({ params, drops, count }: { params: ShopParams; drops: { slug: string; label: string }[]; count: number }) {
  const router = useRouter();
  const [query, setQuery] = useState(params.q);
  const go = (patch: Partial<ShopParams>) => router.push(shopUrl(params, patch));
  return (
    <form className="ad-toolbar" action="/shop" method="get" role="search" aria-label="Filter and search the shop" onSubmit={event => { event.preventDefault(); go({ q: query.trim() }); }}>
      {params.side !== 'all' && <input type="hidden" name="side" value={params.side} />}
      <label className="ad-toolbar-field">
        <span className="ad-eyebrow">Drop</span>
        <select name="drop" value={params.drop ?? ''} onChange={event => go({ drop: event.target.value || null })}>
          <option value="">All drops</option>
          {drops.map(drop => <option key={drop.slug} value={drop.slug}>{drop.label}</option>)}
        </select>
      </label>
      <label className="ad-toolbar-field ad-toolbar-search">
        <span className="ad-eyebrow">Search</span>
        <input type="search" name="q" value={query} maxLength={80} placeholder="A name, a theme, an idea" onChange={event => setQuery(event.target.value)} />
      </label>
      <label className="ad-toolbar-field">
        <span className="ad-eyebrow">Sort</span>
        <select name="sort" value={params.sort} onChange={event => go({ sort: event.target.value as ShopParams['sort'] })}>
          {SORTS.map(sort => <option key={sort.value} value={sort.value}>{sort.label}</option>)}
        </select>
      </label>
      <noscript><button type="submit" className="ad-button ad-toolbar-apply">Apply</button></noscript>
      <p className="ad-toolbar-count" role="status" aria-live="polite">{count} {count === 1 ? 'piece' : 'pieces'}</p>
    </form>
  );
}
