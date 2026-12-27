import { catalog } from '@angels-demons/catalog';
import { isMadeUp } from '../house/plan.ts';
import type { Product } from './product-data';

/** Pictures of the garment taken in the house (tools/house/pictures): for lists, the bag and browsers without WebGL. */
export type GarmentAsset = { id: string; front: string; back: string; print: string; detail: string };

/** Optional presentation assets. Published products and stock always come from commerce. */
export function garmentAsset(product: Pick<Product, 'id' | 'commerce'>): GarmentAsset | null {
  const original = catalog.find(item => item.id === product.commerce?.customFields?.legacyId || item.id === product.id);
  if (!original || !isMadeUp(original.id)) return null;
  const base = `/media/house/pieces/${original.id}`;
  return { id: original.id, front: `${base}-front.webp`, back: `${base}-back.webp`, print: `${base}-print.webp`, detail: `${base}-cloth.webp` };
}

/** The picture that stands for a product in a list: the garment as it hangs in the house, or the picture commerce has. */
export const listPicture = (product: Pick<Product, 'id' | 'commerce' | 'frontCutout'>) => garmentAsset(product)?.front ?? product.frontCutout;
