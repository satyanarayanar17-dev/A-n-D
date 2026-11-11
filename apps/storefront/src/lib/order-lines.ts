import { dropSlugOf, resolveDisplayName, type PairIndex } from '@angels-demons/catalog/pair-index';

export type LineDisplay = {
  /** The name to show: the overlay display name unless staff renamed the product in commerce. */
  name: string;
  side: 'angels' | 'demons' | null;
  dropLabel: string | null;
  pairName: string | null;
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
  return {
    name: resolveDisplayName(index, key, product.name) ?? product.name,
    side,
    dropLabel: drop ? `Drop ${String(drop.number).padStart(2, '0')} · ${drop.name}` : null,
    pairName: pairs ? pairs[1].name : null,
  };
}
