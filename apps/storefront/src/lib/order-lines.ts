import { counterpartId, dropSlugOf, resolveDisplayName, type PairIndex } from '@angels-demons/catalog/pair-index';

export type LineDisplay = {
  /** The name to show: the overlay display name unless staff renamed the product in commerce. */
  name: string;
  side: 'angels' | 'demons' | null;
  dropLabel: string | null;
  pairName: string | null;
  /** The counterpart of this piece, when it has one: the other side of its pair. */
  otherSide: { slug: string; name: string } | null;
};

type LineLike = {
  productVariant: { product: { slug: string; name: string; customFields?: { legacyId?: string | null; realm?: string | null } | null } };
};

/** Names, sides and drops for a bag/order line, so the client never needs the overlay or the catalogue. */
export function describeLine(index: PairIndex, line: LineLike): LineDisplay {
  const product = line.productVariant.product;
  const key = product.customFields?.legacyId || product.slug;
  const realm = product.customFields?.realm;
  const side = realm === 'angels' || realm === 'demons' ? realm : key.startsWith('angels-') ? 'angels' : key.startsWith('demons-') ? 'demons' : null;
  const dropSlug = dropSlugOf(index, key);
  const drop = index.drops.find(item => item.slug === dropSlug);
  const pairs = Object.entries(index.pairs).find(([, pair]) => pair.angel === key || pair.demon === key);
  const otherId = counterpartId(index, key);
  return {
    name: resolveDisplayName(index, key, product.name) ?? product.name,
    side,
    dropLabel: drop ? `Drop ${String(drop.number).padStart(2, '0')} · ${drop.name}` : null,
    pairName: pairs ? pairs[1].name : null,
    otherSide: otherId ? { slug: otherId, name: resolveDisplayName(index, otherId) ?? otherId } : null,
  };
}

/** The same facts for a line of the public order view, which carries a product slug and name rather than a product object. */
export function describeSlug(index: PairIndex, slug: string | null | undefined, name: string): LineDisplay {
  return describeLine(index, { productVariant: { product: { slug: slug ?? '', name, customFields: null } } });
}

/** "Cloud Nine — M" is shown as "Size M". Variant names that do not follow the pattern are shown as they are. */
export function sizeLabel(variantName: string): string {
  const size = variantName.split(' — ').at(-1)?.trim();
  return size && size !== variantName ? `Size ${size}` : variantName;
}
