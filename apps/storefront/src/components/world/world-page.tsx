import Link from 'next/link';
import { activeDrops, pairIndex, piecesOfDrop } from '@angels-demons/catalog/pairs';
import { DoorLink } from '@/components/house/door-link';
import { Wardrobe } from '@/components/house/wardrobe';
import { priceLabel } from '@/components/shop/piece-card';
import { OfflineNotice } from '@/components/site/offline-notice';
import { PageShell } from '@/components/site/page-shell';
import { worldCopy } from '@/content/worlds';
import { getProducts } from '@/lib/commerce';
import { garmentAsset } from '@/lib/garment-assets';
import { baysForSide, buildRailPieces } from '@/lib/rail-pieces';
import { otherRealm, realmLabel, type Realm } from '@/lib/side';
import { BUILT_PHASE, shopHref } from '@/lib/site-map';
import '@/styles/pages/world.css';

/** One side's boutique: the sculpture, the wardrobe wall, the drops from its point of view, and the doorway to the other side. */
export async function WorldPage({ realm }: { realm: Realm }) {
  const copy = worldCopy[realm];
  const other = otherRealm(realm);
  const data = await getProducts();
  const pieces = buildRailPieces(
    data.products,
    realm,
    garmentAsset,
    priceLabel,
  );
  const byId = new Map(pieces.map(piece => [piece.id, piece])), bays = baysForSide(pairIndex, realm, pieces.map(piece => piece.id));
  const drops = activeDrops().map(drop => ({ drop, line: realm === 'angels' ? drop.angelLine : drop.demonLine, items: piecesOfDrop(drop.slug).flatMap(id => byId.get(id) ?? []) })).filter(entry => entry.items.length);
  const more = pieces.filter(piece => !bays.includes(piece.id));

  return (
    <PageShell side={realm} scene notice={!data.online ? <OfflineNotice /> : undefined}>
      <section className="hs-arrival" data-view="arrival" aria-labelledby="world-title">
        <div className="hs-arrival-title" data-cover="">
          <h1 id="world-title" className="ad-display">{copy.heading}</h1>
          <p className="hs-arrival-line">{copy.line}</p>
        </div>
        <p className="hs-arrival-go" data-cover="">
          <a className="ad-button ad-button--primary" href="#wardrobe">See the wardrobe <span aria-hidden="true">↓</span></a>
          <Link className="ad-link" href={shopHref(realm)}>{copy.cta} <span className="ad-arrow" aria-hidden="true">↗</span></Link>
        </p>
      </section>

      <section className="hs-feeling" data-view="sculpture" aria-label={`What ${copy.name} feels like`}>
        <div className="ad-container">
          <div className="hs-feeling-copy hs-pool" data-cover="">
            <p className="hs-feeling-body">{copy.body}</p>
            <ul className="ad-qualities" aria-label={`${copy.name} qualities`}>{copy.qualities.map(quality => <li key={quality}>{quality}</li>)}</ul>
          </div>
        </div>
      </section>

      <Wardrobe realm={realm} pieces={pieces} bays={bays} />

      {drops.length > 0 && (
        <section id="collection" className="hs-drops" data-view="shelf" aria-labelledby="drops-title">
          <div className="ad-container" data-cover="">
            <h2 id="drops-title" className="ad-h2">{copy.dropsTitle}</h2>
            <ol className="hs-drop-list">
              {drops.map(({ drop, line, items }) => (
                <li key={drop.slug} className="hs-drop">
                  <p className="hs-drop-number" aria-hidden="true">{String(drop.number).padStart(2, '0')}</p>
                  <h3><Link href={`/drops/${drop.slug}`}>{drop.name}</Link></h3>
                  <p className="hs-drop-line">{line}</p>
                  <ul>{items.map(piece => <li key={piece.id}><Link href={`/products/${encodeURIComponent(piece.id)}`}>{piece.title}<span aria-hidden="true">↗</span></Link></li>)}</ul>
                </li>
              ))}
            </ol>
            {more.length > 0 && <p className="hs-drop-more">Also on this side: {more.map((piece, index) => <span key={piece.id}>{index > 0 && ', '}<Link className="ad-text-link" href={`/products/${encodeURIComponent(piece.id)}`}>{piece.title}</Link></span>)}</p>}
          </div>
        </section>
      )}

      <section className="hs-crossing" data-view="portal" data-hold=".24" aria-labelledby="other-side-title">
        <DoorLink className="hs-crossing-door hs-live" data-anchor="portal" data-near="no" to={other} href={`/${other}`} tabIndex={-1} aria-hidden="true" />
        <div className="ad-container">
          <div className="hs-crossing-copy hs-pool" data-cover="">
            <h2 id="other-side-title" className="ad-h1">{copy.otherSideTitle}</h2>
            <p className="ad-lead">{copy.otherSideBody}</p>
            <p className="hs-crossing-go">
              <DoorLink className="ad-button ad-button--primary" to={other} href={`/${other}`}>{copy.otherSideCta} <span aria-hidden="true">↗</span></DoorLink>
              {BUILT_PHASE >= 5 && <Link className="ad-link" href={`/lookbook?side=${realm}`}>See how {realmLabel(realm)} is worn <span className="ad-arrow" aria-hidden="true">↗</span></Link>}
            </p>
          </div>
        </div>
      </section>
    </PageShell>
  );
}
