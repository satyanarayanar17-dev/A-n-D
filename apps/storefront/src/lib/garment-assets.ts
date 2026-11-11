import { catalog } from '@angels-demons/catalog';
import type { Product } from './product-data';

export type GarmentAsset = { id: string; model: string; front: string; back: string; side: string; threeQuarter: string; detail: string; artwork: string };

/** Optional presentation assets. Published products and stock always come from commerce. */
export function garmentAsset(product: Pick<Product, 'id' | 'commerce'>): GarmentAsset | null {
  const original = catalog.find(item => item.id === product.commerce?.customFields?.legacyId || item.id === product.id);
  if (!original) return null;
  const base = `/media/wardrobe/${original.id}`;
  return { id: original.id, model: `${base}/garment.glb`, front: `${base}/front.webp`, back: `${base}/back.webp`, side: `${base}/side.webp`, threeQuarter: `${base}/three-quarter.webp`, detail: `${base}/detail.webp`, artwork: `/legacy/${original.base}-detail.${original.extension}` };
}
