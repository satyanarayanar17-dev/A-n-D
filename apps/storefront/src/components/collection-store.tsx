'use client';

import { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import type { Product } from '@/lib/commerce';
import type { Realm } from './realm-provider';
import { RealmSurface } from './realm-surface';
import { Header, Footer, OfflineNotice } from './shell';
import { CollectionCard } from './collection-card';

export function CollectionStore({ products, online, limited, initialRealm }: { products: Product[]; online: boolean; limited: boolean; initialRealm: Realm }) {
  const search = useSearchParams();
  const realm: Realm = search.get('realm') === 'demons' ? 'demons' : search.get('realm') === 'angels' ? 'angels' : initialRealm;
  const [query, setQuery] = useState(search.get('q') ?? '');
  const style = search.get('style') ?? search.get('category') ?? 'all', sort = search.get('sort') ?? 'featured';
  useEffect(() => { setQuery(search.get('q') ?? ''); }, [search]);
  const collection = useMemo(() => products.filter(product => product.realm === realm), [products, realm]);
  const types = [...new Set(collection.map(product => product.type))];
  const effectiveStyle = types.includes(style) ? style : 'all';
  const displayed = collection.filter(product => (effectiveStyle === 'all' || product.type === effectiveStyle) && `${product.title} ${product.slogan} ${product.description}`.toLowerCase().includes(query.trim().toLowerCase())).sort((a, b) => {
    if (sort === 'name') return a.title.localeCompare(b.title);
    const priceA = a.commerce?.variants[0]?.priceWithTax ?? Infinity, priceB = b.commerce?.variants[0]?.priceWithTax ?? Infinity;
    return sort === 'price-low' ? priceA - priceB : sort === 'price-high' ? priceB - priceA : 0;
  });
  function update(values: Record<string, string>) {
    const url = new URL(location.href);
    if ('style' in values) url.searchParams.delete('category');
    for (const [key, value] of Object.entries(values)) value && value !== 'all' && value !== 'featured' ? url.searchParams.set(key, value) : url.searchParams.delete(key);
    history.pushState(null, '', url);
  }
  return <RealmSurface realm={realm}><Header realm={realm} onRealmChange={next => update({ realm: next, q: query })} />{!online && <OfflineNotice />}{limited && <p className="service-notice">This preview shows up to 1,000 published products. Further records remain available in administration.</p>}<main id="main-content" className="collection-store" data-realm={realm}><div className="section-heading"><div><p className="eyebrow">The {realm} collection</p><h1>{realm === 'angels' ? <>A lighter<br /><em>instinct.</em></> : <>After<br /><em>the light.</em></>}</h1></div><p className="collection-description">{realm === 'angels' ? 'Quiet expressions. Unmistakably yours. Find your piece in the Angels collection.' : 'For the part of you that refuses to disappear. Explore the Demons collection.'}</p></div><form className="collection-toolbar" action="/collections" onSubmit={event => { event.preventDefault(); update({ q: query }); }}><input type="hidden" name="realm" value={realm} /><input type="hidden" name="q" value={query} /><div><label>Style<select name="category" aria-label="Filter collection" value={effectiveStyle} onChange={event => update({ style: event.target.value, q: query })}><option value="all">All pieces</option>{types.map(type => <option value={type} key={type}>{type === 'bloom' ? 'Bloom' : type === 'slogan' ? 'Signature' : type}</option>)}</select></label><label>Sort<select name="sort" aria-label="Sort collection" value={sort} onChange={event => update({ sort: event.target.value, q: query })}><option value="featured">Featured</option><option value="name">Name</option><option value="price-low">Price: low to high</option><option value="price-high">Price: high to low</option></select></label></div></form><div className="collection-results"><p role="status" aria-live="polite">{displayed.length} {displayed.length === 1 ? 'piece' : 'pieces'}{query.trim() ? ` matching “${query.trim()}”` : ' to make your own'}</p>{(query || effectiveStyle !== 'all') && <button className="text-link" onClick={() => { setQuery(''); update({ q: '', style: 'all' }); }}>Clear filters ×</button>}</div><div className="product-grid">{displayed.map((product, index) => <CollectionCard key={product.id} product={product} index={index} />)}</div>{!displayed.length && <div className="empty-bag"><h2>A different expression?</h2><p>Try another name, style or realm to find your piece.</p><button className="primary-button" onClick={() => { setQuery(''); update({ q: '', style: 'all' }); }}>Show all {realm} pieces ↗</button></div>}</main><Footer /></RealmSurface>;
}
