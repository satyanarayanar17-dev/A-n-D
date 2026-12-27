import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { getProduct, getProducts } from '@/lib/commerce';
import { PageShell } from '@/components/site/page-shell';
import { OfflineNotice } from '@/components/site/offline-notice';
import { DoorLink } from '@/components/house/door-link';
import { Fitting } from '@/components/house/fitting';
import { ProductPurchase } from '@/components/product-purchase';
import { OtherSide, type OtherSideView } from '@/components/product/other-side';
import { QualityModule } from '@/components/product/quality-module';
import { DeliverySummary } from '@/components/product/delivery-summary';
import { priceLabel } from '@/components/shop/piece-card';
import { isMadeUp } from '@/house/plan';
import { garmentAsset } from '@/lib/garment-assets';
import { variantSizeLabel } from '@/lib/buy-box-selection';
import { dropLabel } from '@/lib/story';
import { realmLabel } from '@/lib/side';
import '@/styles/pages/product.css';

export const dynamic = 'force-dynamic';

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const { slug } = await params;
  const { product, online } = await getProduct(slug);
  // Descriptions come from our own copy, never from the slogan printed on the garment.
  return { title: product?.title ?? (online ? 'Piece not found' : 'Shop unavailable'), description: product?.story?.shortLine };
}

export default async function ProductPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const [{ product, online }, collection] = await Promise.all([getProduct(slug), getProducts()]);
  if (!product) {
    if (online) notFound();
    return (
      <PageShell side="both" notice={<OfflineNotice />}>
        <div className="ad-container ad-empty">
          <h1 className="ad-h1">This piece is <em>taking a moment.</em></h1>
          <p className="ad-muted">The shop is unavailable. Product details will return when the connection is restored.</p>
          <a className="ad-button ad-button--primary" href={`/products/${encodeURIComponent(slug)}`}>Try again <span aria-hidden="true">↗</span></a>
        </div>
      </PageShell>
    );
  }

  const story = product.story;
  const other = story?.counterpartId ? collection.products.find(item => item.id === story.counterpartId) ?? null : null;
  const counterpart: OtherSideView | null = other ? {
    id: other.id,
    title: other.title,
    line: other.story?.shortLine ?? '',
    price: priceLabel(other),
    sizes: (other.commerce?.variants ?? []).map(variantSizeLabel),
    stock: Object.fromEntries((other.commerce?.variants ?? []).map(variant => [variantSizeLabel(variant), variant.stockLevel !== 'OUT_OF_STOCK'])),
  } : null;

  const asset = garmentAsset(product), picture = (source: string | null | undefined, alt: string) => source ? <img className="hs-picture hs-chapter-picture" src={source} alt={alt} loading="lazy" decoding="async" width="1020" height="1230" /> : null;
  const readings = story ? [
    { realm: 'angels' as const, line: story.angelLine, text: story.angelStory ?? 'The Angel side of this pair is coming.' },
    { realm: 'demons' as const, line: story.demonLine, text: story.demonStory ?? 'The Demon side of this pair is coming.' },
  ] : [];

  return (
    <PageShell side={product.realm} scene counterpartHref={other ? `/products/${encodeURIComponent(other.id)}` : null} notice={!online ? <OfflineNotice /> : undefined}>
      <article className="hs-piece" data-view="product" aria-labelledby="piece-title">
        <Fitting id={product.id} other={other && isMadeUp(other.id) ? other.id : null} title={product.title} front={product.frontCutout} back={product.backCutout} asset={asset} madeUp={isMadeUp(product.id)} />
        <div className="hs-piece-panel" data-cover="">
          <nav className="hs-piece-crumbs" aria-label="Breadcrumb">
            <DoorLink to={product.realm} href={`/${product.realm}#wardrobe`}>← Back to the wardrobe</DoorLink>
          </nav>
          <p className="ad-eyebrow ad-eyebrow--accent">{story ? <Link href={`/drops/${story.dropSlug}`}>{dropLabel(story)}</Link> : realmLabel(product.realm)}</p>
          <h1 id="piece-title" className="ad-h1 ad-pdp-title">{product.title}</h1>
          {story && <p className="ad-pdp-line">{story.shortLine}</p>}
          <ProductPurchase variants={product.commerce?.variants ?? []} />
          {other
            ? <p className="hs-piece-other"><DoorLink to={other.realm} href={`/products/${encodeURIComponent(other.id)}`}>Turn it into {other.title} <span aria-hidden="true">⇄</span></DoorLink></p>
            : story && <p className="hs-piece-other">Its other side is still being made.</p>}
        </div>
      </article>

      {story && (
        <section className="hs-chapter" data-view="product-print" aria-labelledby="idea-title">
          {picture(asset?.print, `${product.title}, the print up close`)}
          <div className="hs-chapter-copy" data-cover="">
            <h2 id="idea-title" className="ad-h2">{story.dropName}, <em>asked from both sides.</em></h2>
            <p className="ad-lead">{story.pairIdea}</p>
            <p className="hs-muted">{story.artworkNote}</p>
            {product.slogan && <p className="ad-printed">Printed on the front: <q data-printed-slogan="">{product.slogan}</q></p>}
          </div>
        </section>
      )}

      {story && (
        <section className="hs-chapter hs-chapter--left" data-view="product-back" aria-labelledby="readings-title">
          {picture(asset?.back, `${product.title}, back view`)}
          <div className="hs-chapter-copy" data-cover="">
            <h2 id="readings-title" className="ad-eyebrow ad-eyebrow--accent">Two readings of one idea</h2>
            {readings.map(reading => (
              <div key={reading.realm} className="hs-reading" data-realm={reading.realm} data-current={reading.realm === product.realm || undefined}>
                <p className="hs-reading-side">{realmLabel(reading.realm)}{reading.realm === product.realm && <span>This piece</span>}</p>
                <h3 className="ad-h3">{reading.line}</h3>
                <p>{reading.text}</p>
              </div>
            ))}
          </div>
        </section>
      )}

      <section className="hs-chapter" data-view="product-cloth" aria-labelledby="quality-title">
        {picture(asset?.detail, `${product.title}, the cloth and the hem up close`)}
        <div className="hs-chapter-copy" data-cover=""><QualityModule /></div>
      </section>

      <section className="hs-after" data-view="portal" aria-label="The other side, delivery and returns">
        <div className="ad-container hs-after-grid">
          {story && <OtherSide realm={product.realm} title={product.title} counterpart={counterpart} />}
          {other && picture(garmentAsset(other)?.front, `${other.title}, front view`)}
          <DeliverySummary />
        </div>
      </section>
    </PageShell>
  );
}
