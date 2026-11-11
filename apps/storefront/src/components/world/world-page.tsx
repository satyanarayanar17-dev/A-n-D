import Link from 'next/link';
import { activeDrops, piecesOfDrop } from '@angels-demons/catalog/pairs';
import { PageShell } from '@/components/site/page-shell';
import { OfflineNotice } from '@/components/site/offline-notice';
import { BrandMark } from '@/components/brand/brand-mark';
import { worldCopy } from '@/content/worlds';
import { getProducts } from '@/lib/commerce';
import { garmentAsset } from '@/lib/garment-assets';
import { buildRailPieces } from '@/lib/rail-pieces';
import { otherRealm, realmLabel, type Realm } from '@/lib/side';
import { BUILT_PHASE, shopHref } from '@/lib/site-map';
import { money } from '@/lib/validation';
import { WardrobeRail } from './wardrobe-rail';
import '@/styles/pages/world.css';

/** One side's world: its statement, the Living Wardrobe rail, the drops from its point of view, and a door to the other side. */
export async function WorldPage({ realm }: { realm: Realm }) {
  const copy = worldCopy[realm];
  const other = otherRealm(realm);
  const data = await getProducts();
  const byId = new Map(data.products.map(product => [product.id, product]));
  const pieces = buildRailPieces(
    data.products,
    realm,
    product => { const asset = garmentAsset(product); return asset ? { model: asset.model, front: asset.front, back: asset.back } : null; },
    product => { const variant = product.commerce?.variants[0]; return variant ? money(variant.priceWithTax, variant.currencyCode) : 'Price unavailable'; },
  );
  const drops = activeDrops().map(drop => ({
    drop,
    line: realm === 'angels' ? drop.angelLine : drop.demonLine,
    items: piecesOfDrop(drop.slug).map(id => byId.get(id)).filter((product): product is NonNullable<typeof product> => !!product && product.realm === realm),
  })).filter(entry => entry.items.length);

  return (
    <PageShell side={realm} notice={!data.online ? <OfflineNotice /> : undefined}>
      <section className="ad-world-hero" aria-labelledby="world-title">
        <div className="ad-container ad-world-hero-inner">
          <div>
            <p className="ad-eyebrow ad-eyebrow--accent ad-rise">A&amp;D · {copy.name}</p>
            <h1 id="world-title" className="ad-display ad-world-title ad-rise" style={{ '--ad-delay': '80ms' } as React.CSSProperties}>{copy.heading}</h1>
            <p className="ad-world-line ad-rise" style={{ '--ad-delay': '160ms' } as React.CSSProperties}>{copy.line}</p>
          </div>
          <div className="ad-stack ad-rise" style={{ '--ad-delay': '240ms' } as React.CSSProperties}>
            <p className="ad-lead">{copy.body}</p>
            <ul className="ad-qualities" aria-label={`${copy.name} qualities`}>{copy.qualities.map(quality => <li key={quality}>{quality}</li>)}</ul>
            <div className="ad-world-actions">
              <Link className="ad-button ad-button--primary" href={shopHref(realm)}>{copy.cta} <span aria-hidden="true">↗</span></Link>
              <a className="ad-link" href="#wardrobe">See the wardrobe <span aria-hidden="true">↓</span></a>
            </div>
          </div>
        </div>
      </section>

      <WardrobeRail realm={realm} pieces={pieces} />

      {drops.length > 0 && (
        <section id="collection" className="ad-section" aria-labelledby="drops-title">
          <div className="ad-container">
            <header className="ad-stack" style={{ marginBottom: 'clamp(24px, 3.5vw, 48px)' }}>
              <p className="ad-eyebrow ad-eyebrow--accent">Human-theme drops</p>
              <h2 id="drops-title" className="ad-h2">{copy.dropsTitle}</h2>
            </header>
            <div className="ad-drops">
              {drops.map(({ drop, line, items }) => (
                <article className="ad-drop" key={drop.slug}>
                  <p className="ad-drop-number" aria-hidden="true">{String(drop.number).padStart(2, '0')}</p>
                  <div>
                    <p className="ad-eyebrow">Drop {String(drop.number).padStart(2, '0')} · {drop.name}</p>
                    <h3 className="ad-h3" style={{ marginTop: 6 }}>{line}</h3>
                  </div>
                  <div className="ad-drop-pieces">
                    {items.map(product => (
                      <Link className="ad-drop-piece" key={product.id} href={`/products/${encodeURIComponent(product.id)}`}>
                        {product.frontCutout && <img src={product.frontCutout} alt="" loading="lazy" decoding="async" />}
                        <span>{product.title}</span>
                      </Link>
                    ))}
                  </div>
                </article>
              ))}
            </div>
          </div>
        </section>
      )}

      <section className="ad-section" aria-labelledby="other-side-title">
        <div className="ad-container ad-otherside">
          <div className="ad-stack">
            <p className="ad-eyebrow ad-eyebrow--accent">The other side</p>
            <h2 id="other-side-title" className="ad-h2">{copy.otherSideTitle}</h2>
            <p className="ad-lead">{copy.otherSideBody}</p>
            <Link className="ad-button" href={`/${other}`} transitionTypes={[`side-to-${other}`]}>{copy.otherSideCta} <span aria-hidden="true">↗</span></Link>
          </div>
          <div className="ad-otherside-mark" aria-hidden="true"><BrandMark detail="full" /></div>
        </div>
      </section>

      {BUILT_PHASE >= 5 && (
        <section className="ad-section" aria-labelledby="look-title">
          <div className="ad-container ad-stack">
            <p className="ad-eyebrow ad-eyebrow--accent">Lookbook</p>
            <h2 id="look-title" className="ad-h2">See how {realmLabel(realm)} is worn.</h2>
            <Link className="ad-link" href={`/lookbook?side=${realm}`}>Open the lookbook <span aria-hidden="true">↗</span></Link>
          </div>
        </section>
      )}
    </PageShell>
  );
}
