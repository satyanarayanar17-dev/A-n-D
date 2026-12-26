'use client';

import { useSearchParams } from 'next/navigation';
import { DoorLink } from '@/components/house/door-link';
import { otherRealm, realmLabel, type Realm } from '@/lib/side';

export type OtherSideView = {
  id: string;
  title: string;
  line: string;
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
    <section className="hs-other" aria-labelledby="the-other-side" data-realm={other}>
      <p className="ad-eyebrow ad-eyebrow--accent">The other side</p>
      <h2 id="the-other-side" className="ad-h1">{counterpart ? counterpart.title : <>Still being <em>made.</em></>}</h2>
      {counterpart ? (
        <>
          <p className="ad-lead">{counterpart.line}</p>
          <p className="hs-other-price">{counterpart.price}</p>
          {note && <p className="ad-otherside-note" role="status">{note}</p>}
          <DoorLink className="ad-button ad-button--primary" to={other} href={href}>Move to {realmLabel(other)} <span aria-hidden="true">↗</span></DoorLink>
        </>
      ) : (
        <>
          <p className="ad-lead">Every A&amp;D piece has a counterpart that reads the same idea the other way. For {title}, an empty hanger is waiting in the {realmLabel(other)} wardrobe.</p>
          <DoorLink className="ad-button" to={other} href={href}>Visit {realmLabel(other)} <span aria-hidden="true">↗</span></DoorLink>
        </>
      )}
    </section>
  );
}
