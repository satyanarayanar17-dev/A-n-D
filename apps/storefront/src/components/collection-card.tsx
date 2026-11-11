'use client';

import { useState } from 'react';
import Link from 'next/link';
import type { Product } from '@/lib/commerce';
import { garmentAsset } from '@/lib/garment-assets';
import { money } from '@/lib/validation';
import { GarmentPoster } from './garment-poster';

export function CollectionCard({ product, index }: { product: Product; index: number }) {
  const [back, setBack] = useState(false);
  const media = garmentAsset(product);
  const hasBack = !!(media?.back || product.backCutout);
  return <article className="product-card">
    <div className="card-media"><Link href={`/products/${product.id}`} className="product-art" data-has-back={hasBack} data-show-back={back}>
      <GarmentPoster className="card-front" rendered={media?.front} original={product.frontCutout} alt={`${product.title}, front artwork`} width="480" height="580" loading="lazy" />
      {hasBack && <GarmentPoster className="card-back" rendered={media?.back} original={product.backCutout} alt={`${product.title}, back artwork`} width="480" height="580" loading="lazy" />}
      <span>{String(index + 1).padStart(2, '0')} / {product.type === 'bloom' ? 'Bloom' : product.type === 'slogan' ? 'Signature' : 'Collection'}</span><span className="card-open" aria-hidden="true">↗</span>
    </Link>{hasBack && <button type="button" className="card-back-control" aria-label={`Show ${back ? 'front' : 'back'} of ${product.title}`} aria-pressed={back} onClick={() => setBack(value => !value)}>{back ? 'Front' : 'Back'}</button>}</div>
    <div className="card-heading"><h3><Link href={`/products/${product.id}`}>{product.title}</Link></h3><p>{product.commerce?.variants[0] ? money(product.commerce.variants[0].priceWithTax, product.commerce.variants[0].currencyCode) : 'Price unavailable'}</p></div><p className="card-slogan">{product.slogan}</p>
  </article>;
}
