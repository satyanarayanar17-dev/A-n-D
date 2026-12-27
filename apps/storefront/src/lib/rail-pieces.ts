import type { Product } from './product-data.ts';
import { dropLabel } from './story.ts';
import type { Realm } from './side.ts';

type Poster = { rendered: string | null; original: string | null };

/** Serializable description of one garment on a world's rail (built on the server, used by the client rail). */
export type RailPiece = {
  id: string;
  title: string;
  /** One line about the piece, in our own words. */
  line: string;
  priceLabel: string;
  front: Poster;
  back: Poster;
  pairName: string | null;
  dropLabel: string | null;
  counterpart: { id: string; title: string } | null;
};

export type RailAsset = { front: string; back: string } | null;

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
    return {
      id: product.id,
      title: product.title,
      line: product.story?.shortLine ?? '',
      priceLabel: price(product),
      front: { rendered: asset?.front ?? null, original: product.frontCutout },
      back: { rendered: asset?.back ?? null, original: product.backCutout },
      pairName: product.story?.pairName ?? null,
      dropLabel: product.story ? dropLabel(product.story) : null,
      counterpart: other ? { id: other.id, title: other.title } : null,
    };
  });
}

type Pairing = { drops: readonly { pairs: readonly string[] }[]; pairs: Record<string, { angel: string | null; demon: string | null }> };
/** One bay for every pair, in the order of the drops, so a piece and its other side hang in the same bay of the two rooms. Null: that side is still being made, or is not published. */
export function baysForSide(index: Pairing, realm: Realm, published: readonly string[]): (string | null)[] {
  return index.drops.flatMap(drop => drop.pairs).map(slug => index.pairs[slug]?.[realm === 'angels' ? 'angel' : 'demon'] ?? null).map(id => id && published.includes(id) ? id : null);
}
