import { isMadeUp } from '@/house/plan';
import type { RailWalkPiece } from '@/components/house/rail-walk';
import { garmentAsset } from './garment-assets';
import type { Product } from './product-data';
import { orderedForSide } from './rail-pieces';

/** The pieces that hang on the long rail, Angels first, then Demons: the wall behind them turns from stone to black in the same place. */
export function railWalkPieces(products: readonly Product[], price: (product: Product) => string): RailWalkPiece[] {
  return (['angels', 'demons'] as const).flatMap(realm => orderedForSide(products, realm)).filter(product => isMadeUp(product.id)).map(product => ({ id: product.id, title: product.title, price: price(product), realm: product.realm, picture: garmentAsset(product)?.front ?? product.frontCutout }));
}
