import Link from 'next/link';
import { ProductImage } from '@/components/product-image';
import { priceLabel } from '@/components/shop/piece-card';
import { listPicture } from '@/lib/garment-assets';
import type { ShopPairGroup } from '@/lib/shop-params';
import type { Product } from '@/lib/product-data';

function Side({ product, label }: { product: Product; label: string }) {
  return (
    <article data-realm={product.realm}>
      <Link href={`/products/${encodeURIComponent(product.id)}`}>
        <span className="ad-pair-art"><ProductImage source={listPicture(product)} alt={`${product.title}, front view`} width="560" height="680" loading="lazy" decoding="async" /></span>
        <span className="ad-pair-copy">
          <span className="ad-pair-side">{label}</span>
          <span className="ad-pair-title">{product.title}</span>
          {product.story && <span className="ad-pair-line">{product.story.shortLine}</span>}
          <span className="ad-pair-price">{priceLabel(product)}</span>
        </span>
      </Link>
    </article>
  );
}

/**
 * An Angel piece and its Demon counterpart side by side: the pairing system as a feature, not a "related products" widget.
 * A half-pair shows the piece that exists and says the other side is coming.
 */
export function PairCard({ group }: { group: ShopPairGroup }) {
  const half = !group.angel || !group.demon;
  return (
    <section className="ad-pair" aria-label={`${group.pairName}: ${[group.angel?.title, group.demon?.title].filter(Boolean).join(' and ')}`}>
      <header className="ad-pair-head">
        <p className="ad-eyebrow">Pair · {group.pairName}</p>
        <p className="ad-pair-idea">{group.pairIdea}</p>
      </header>
      <div className="ad-pair-card" data-half={half || undefined}>
        {group.angel ? <Side product={group.angel} label="Angels" /> : <article className="ad-pair-missing"><p className="ad-pair-side">Angels</p><p>The Angel side is coming.</p></article>}
        {group.demon ? <Side product={group.demon} label="Demons" /> : <article className="ad-pair-missing"><p className="ad-pair-side">Demons</p><p>The other side is coming.</p></article>}
      </div>
    </section>
  );
}
