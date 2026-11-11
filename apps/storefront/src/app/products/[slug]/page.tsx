import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { getProduct, getProducts } from '@/lib/commerce';
import { Header, Footer, OfflineNotice } from '@/components/shell';
import { ProductGallery } from '@/components/product-gallery';
import { ProductPurchase } from '@/components/product-purchase';
import { RealmSurface } from '@/components/realm-surface';
import { garmentAsset } from '@/lib/garment-assets';

export const dynamic = 'force-dynamic';

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const { slug } = await params;
  const { product, online } = await getProduct(slug);
  return { title: product?.title ?? (online ? 'Piece not found' : 'Shop unavailable'), description: product?.slogan };
}

export default async function ProductPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const [{ product, online }, collection] = await Promise.all([getProduct(slug), getProducts()]);
  if (!product) {
    if (online) notFound();
    return <RealmSurface><Header /><OfflineNotice /><main id="main-content" className="empty-bag"><h1>This piece is taking a moment.</h1><p>The shop is unavailable. Product details will return when the connection is restored.</p><a className="primary-button" href={`/products/${encodeURIComponent(slug)}`}>Try again ↗</a><Link href="/">Return to the wardrobe</Link></main><Footer /></RealmSurface>;
  }
  const realmProducts = collection.online ? collection.products.map(({ id, realm }) => ({ id, realm })) : [];
  return <RealmSurface realm={product.realm}>
    <Header realm={product.realm} currentProductId={product.id} realmProducts={realmProducts} />
    {!online && <OfflineNotice />}
    <main id="main-content">
      <div className="product-breadcrumb"><Link href={`/collections?realm=${product.realm}`}>← The {product.realm} collection</Link><span>{product.label}</span></div>
      <article className="product-detail">
        <ProductGallery title={product.title} front={product.frontCutout} back={product.backCutout} asset={garmentAsset(product)} realm={product.realm} />
        <div className="product-information">
          <p className="eyebrow">{product.type === 'bloom' ? 'Bloom collection' : product.type === 'slogan' ? 'Signature collection' : 'Collection'} / {product.realm}</p>
          <h1>{product.title}</h1><p className="product-slogan">{product.slogan}</p><p className="product-description">{product.description}</p>
          <ProductPurchase variants={product.commerce?.variants ?? []} />
          <details className="product-disclosure"><summary>About this preview <span aria-hidden="true">+</span></summary><p>Explore the original collection artwork and try the connected bag. Product specifications, size measurements, shipping and return policies will be published before launch.</p></details>
        </div>
      </article>
      <section className="product-signoff"><p className="eyebrow">Angels & Demons</p><p>{product.realm === 'angels' ? <>Find your <em>lighter side.</em></> : <>Follow your <em>other side.</em></>}</p><Link className="text-link" href={`/collections?realm=${product.realm}`}>Continue exploring <span aria-hidden="true">↗</span></Link></section>
    </main><Footer />
  </RealmSurface>;
}

