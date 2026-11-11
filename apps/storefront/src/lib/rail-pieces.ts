import type { Product } from './product-data.ts';
import { dropLabel } from './story.ts';
import type { Realm } from './side.ts';

type Poster = { rendered: string | null; original: string | null };

/** Serializable description of one garment on a world's rail (built on the server, used by the client rail). */
export type RailPiece = {
  id: string;
  title: string;
  priceLabel: string;
  model: string | null;
  front: Poster;
  back: Poster;
  pairName: string | null;
  dropLabel: string | null;
  counterpart: { id: string; title: string; model: string | null } | null;
};

export type RailAsset = { model: string; front: string; back: string } | null;

/** Pieces of one side in drop order (a piece without an overlay entry, such as a new product, goes last). */
export function orderedForSide(products: readonly Product[], realm: Realm): Product[] {
  const side = products.filter(product => product.realm === realm);
  const position = (product: Product, index: number) => product.story ? product.story.dropNumber * 100 + product.story.pairPosition : 10_000 + index;
  return side.map((product, index) => ({ product, key: position(product, index) })).sort((a, b) => a.key - b.key).map(item => item.product);
}

export function buildRailPieces(products: readonly Product[], realm: Realm, assetFor: (product: Product) => RailAsset, price: (product: Product) => string): RailPiece[] {
  const byId = new Map(products.map(product => [product.id, product]));
  return orderedForSide(products, realm).map(product => {
    const asset = assetFor(product);
    const other = product.story?.counterpartId ? byId.get(product.story.counterpartId) : undefined;
    const otherAsset = other ? assetFor(other) : null;
    return {
      id: product.id,
      title: product.title,
      priceLabel: price(product),
      model: asset?.model ?? null,
      front: { rendered: asset?.front ?? null, original: product.frontCutout },
      back: { rendered: asset?.back ?? null, original: product.backCutout },
      pairName: product.story?.pairName ?? null,
      dropLabel: product.story ? dropLabel(product.story) : null,
      counterpart: other ? { id: other.id, title: other.title, model: otherAsset?.model ?? null } : null,
    };
  });
}
