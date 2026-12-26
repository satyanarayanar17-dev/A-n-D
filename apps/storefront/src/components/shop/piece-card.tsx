import Link from 'next/link';
import { ProductImage } from '@/components/product-image';
import { listPicture } from '@/lib/garment-assets';
import { dropLabel } from '@/lib/story';
import { realmLabel } from '@/lib/side';
import { money } from '@/lib/validation';
import type { Product } from '@/lib/product-data';

export function priceLabel(product: Product): string {
  const variant = product.commerce?.variants[0];
  return variant ? money(variant.priceWithTax, variant.currencyCode) : 'Price unavailable';
}

/** One garment: side and pair, name, its one-line idea, price, and a door to the other side of its pair. */
export function PieceCard({ product, counterpart, priority = false }: { product: Product; counterpart?: Product | null; priority?: boolean }) {
  const story = product.story;
  return (
    <article className="ad-piece" data-realm={product.realm}>
      <Link className="ad-piece-link" href={`/products/${encodeURIComponent(product.id)}`}>
        <span className="ad-piece-art"><ProductImage source={listPicture(product)} alt={`${product.title}, front view`} width="560" height="680" loading={priority ? 'eager' : 'lazy'} decoding="async" /></span>
        <span className="ad-piece-copy">
          <span className="ad-pair-side">{realmLabel(product.realm)}{story ? ` · ${story.pairName}` : ''}</span>
          <span className="ad-piece-title">{product.title}</span>
          {story && <span className="ad-piece-line">{story.shortLine}</span>}
          <span className="ad-piece-meta">{story ? <span>{dropLabel(story)}</span> : null}<span>{priceLabel(product)}</span></span>
        </span>
      </Link>
      {counterpart
        ? <Link className="ad-piece-other" href={`/products/${encodeURIComponent(counterpart.id)}`}>The other side: {counterpart.title} <span aria-hidden="true">⇄</span></Link>
        : story && !story.counterpartId ? <p className="ad-piece-other ad-piece-other--soon">The other side is coming.</p> : null}
    </article>
  );
}
