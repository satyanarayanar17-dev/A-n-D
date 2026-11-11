import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { getProduct, getProducts } from '@/lib/commerce';
import { PageShell } from '@/components/site/page-shell';
import { OfflineNotice } from '@/components/site/offline-notice';
import { ProductGallery } from '@/components/product-gallery';
import { ProductPurchase } from '@/components/product-purchase';
import { ProductStory } from '@/components/product/story-sections';
import { OtherSide, type OtherSideView } from '@/components/product/other-side';
import { QualityModule } from '@/components/product/quality-module';
import { DeliverySummary } from '@/components/product/delivery-summary';
import { priceLabel } from '@/components/shop/piece-card';
import { garmentAsset } from '@/lib/garment-assets';
import { variantSizeLabel } from '@/lib/buy-box-selection';
import { dropLabel } from '@/lib/story';
import { realmLabel } from '@/lib/side';
import { shopHref } from '@/lib/site-map';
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
    front: other.frontCutout,
    price: priceLabel(other),
    sizes: (other.commerce?.variants ?? []).map(variantSizeLabel),
    stock: Object.fromEntries((other.commerce?.variants ?? []).map(variant => [variantSizeLabel(variant), variant.stockLevel !== 'OUT_OF_STOCK'])),
  } : null;

  return (
    <PageShell side={product.realm} counterpartHref={other ? `/products/${encodeURIComponent(other.id)}` : null} notice={!online ? <OfflineNotice /> : undefined}>
      <div className="ad-container">
        <nav className="ad-crumbs" aria-label="Breadcrumb">
          <Link href={shopHref(product.realm)}>← The {realmLabel(product.realm)} pieces</Link>
          {story && <Link href={`/drops/${story.dropSlug}`}>{dropLabel(story)}</Link>}
        </nav>
        <article className="ad-pdp">
          <ProductGallery title={product.title} front={product.frontCutout} back={product.backCutout} asset={garmentAsset(product)} realm={product.realm} />
          <div className="ad-pdp-info">
            <p className="ad-eyebrow ad-eyebrow--accent">{realmLabel(product.realm)}{story ? ` · ${story.pairName}` : ''}</p>
            <h1 className="ad-h1 ad-pdp-title">{product.title}</h1>
            {story && <p className="ad-pdp-line">{story.shortLine}</p>}
            {story ? <p className="ad-muted">{story.artworkNote}</p> : product.description && <p className="ad-muted">{product.description}</p>}
            <ProductPurchase variants={product.commerce?.variants ?? []} />
            {product.slogan && <p className="ad-printed">Printed on the front: <q data-printed-slogan="">{product.slogan}</q></p>}
            <DeliverySummary />
          </div>
        </article>
      </div>
      <ProductStory product={product} />
      {story && <OtherSide realm={product.realm} title={product.title} counterpart={counterpart} />}
      <QualityModule />
      <section className="ad-section" aria-label="Both are you">
        <div className="ad-container ad-signoff">
          <p className="ad-h2">Both are <em>you.</em></p>
          <Link className="ad-link" href={story ? `/drops/${story.dropSlug}` : shopHref(product.realm)}>{story ? 'See the whole drop' : 'Continue exploring'} <span className="ad-arrow" aria-hidden="true">↗</span></Link>
        </div>
      </section>
    </PageShell>
  );
}
