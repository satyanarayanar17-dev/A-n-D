'use client';

import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { ProductImage } from '@/components/product-image';
import { BrandMark } from '@/components/brand/brand-mark';
import { sideCookie, otherRealm, realmLabel, type Realm } from '@/lib/side';

export type OtherSideView = {
  id: string;
  title: string;
  line: string;
  front: string | null;
  price: string;
  sizes: string[];
  /** Size label to "has stock". */
  stock: Record<string, boolean>;
};

/**
 * THE OTHER SIDE: the matching counterpart of this piece, one click away, in the size you already chose.
 * It is a core feature of the pairing system, not a "related products" strip.
 */
export function OtherSide({ realm, title, counterpart }: { realm: Realm; title: string; counterpart: OtherSideView | null }) {
  const params = useSearchParams();
  const other = otherRealm(realm);
  const size = params.get('size') ?? '';
  const view = params.get('view') ?? '';
  const carried = new URLSearchParams();
  if (size) carried.set('size', size);
  if (view) carried.set('view', view);
  const query = carried.toString();
  const href = counterpart ? `/products/${encodeURIComponent(counterpart.id)}${query ? `?${query}` : ''}` : `/${other}`;
  const note = !counterpart ? null
    : !size ? null
    : counterpart.stock[size] === undefined ? null
    : counterpart.stock[size] ? `Available in size ${size}.`
    : `Size ${size} is out of stock on this side. Choose another size once you are there.`;
  return (
    <section className="ad-section ad-otherside-product" aria-labelledby="the-other-side">
      <div className="ad-container">
        <p className="ad-eyebrow ad-eyebrow--accent">The other side</p>
        <h2 id="the-other-side" className="ad-h2">{realmLabel(realm)} {title} <span className="ad-swap" aria-hidden="true">⇄</span> {counterpart ? `${realmLabel(other)} ${counterpart.title}` : <em>coming soon</em>}</h2>
        <div className="ad-otherside-card" data-realm={other}>
          <div className="ad-otherside-art">
            {counterpart ? <ProductImage source={counterpart.front} alt={`${counterpart.title}, front view`} width="560" height="680" loading="lazy" decoding="async" /> : <BrandMark className="ad-otherside-emblem" />}
          </div>
          <div className="ad-stack">
            {counterpart ? (
              <>
                <p className="ad-eyebrow">{realmLabel(other)} counterpart</p>
                <h3 className="ad-h3">{counterpart.title}</h3>
                <p className="ad-muted">{counterpart.line}</p>
                <p className="ad-otherside-price">{counterpart.price}</p>
                {note && <p className="ad-otherside-note" role="status">{note}</p>}
                <Link className="ad-button ad-button--primary" href={href} transitionTypes={[`side-to-${other}`]} onClick={() => { try { document.cookie = sideCookie(other, location.protocol === 'https:'); } catch { /* A visual preference only. */ } }}>
                  Move to {realmLabel(other)} <span aria-hidden="true">↗</span>
                </Link>
              </>
            ) : (
              <>
                <p className="ad-eyebrow">The {realmLabel(other)} counterpart</p>
                <h3 className="ad-h3">The other side is coming.</h3>
                <p className="ad-muted">Every A&amp;D piece has a counterpart that reads the same idea the other way. This one is still being made.</p>
                <Link className="ad-button" href={href}>Visit {realmLabel(other)} <span aria-hidden="true">↗</span></Link>
              </>
            )}
          </div>
        </div>
      </div>
    </section>
  );
}
