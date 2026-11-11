import type { CatalogProduct } from '@angels-demons/catalog';
import { publicMediaUrl } from './media.ts';
import { resolveDisplayName, type PairIndex } from '@angels-demons/catalog/pair-index';
import { describePiece, type PieceStory } from './story.ts';

export type Variant = { id: string; name: string; priceWithTax: number; currencyCode: string; stockLevel: string; options: { code: string; name: string }[] };
export type ShopProduct = { id: string; slug: string; name: string; description: string; enabled: boolean; featuredAsset: { preview: string } | null; assets: { preview: string }[]; variants: Variant[]; customFields: { legacyId?: string | null; realm?: string | null; slogan?: string | null; frontCutout?: string | null; backCutout?: string | null } | null };
export type Product = { id: string; realm: 'angels' | 'demons'; label: string; title: string; slogan: string; description: string; type: string; frontCutout: string | null; backCutout: string | null; commerce: ShopProduct | null; story: PieceStory | null };
export type LineProduct = { slug: string; name: string; featuredAsset?: { preview: string } | null; customFields?: { legacyId?: string | null; realm?: string | null; frontCutout?: string | null } | null };

export function validProductSlug(slug: string) { return /^[\p{L}\p{N}][\p{L}\p{N}_-]{0,199}$/u.test(slug); }

/** Vendure descriptions are rich text. This presentation intentionally renders plain text, never HTML. */
export function plainDescription(value: string): string {
  const entities: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };
  return value.replace(/<(script|style)\b[^>]*>[\s\S]*?<\/\1>/gi, '').replace(/<\/?(?:p|div|br|li|h[1-6]|section|article|ul|ol|blockquote|pre)\b[^>]*>/gi, ' ').replace(/<[^>]*>/g, '').replace(/&(#x[\da-f]+|#\d+|amp|lt|gt|quot|apos|nbsp);/gi, (match, entity: string) => {
    if (!entity.startsWith('#')) return entities[entity.toLowerCase()] ?? match;
    const point = Number.parseInt(entity.replace(/^#x?/i, ''), /^#x/i.test(entity) ? 16 : 10);
    return point > 0 && point <= 0x10ffff ? String.fromCodePoint(point) : '';
  }).replace(/\s+/g, ' ').trim();
}

export function mapCommerceProduct(product: ShopProduct, originals: readonly CatalogProduct[], index?: PairIndex): Product | null {
  const realm = product.customFields?.realm;
  if (!product.enabled || !validProductSlug(product.slug) || (realm !== 'angels' && realm !== 'demons')) return null;
  const original = originals.find(item => item.id === product.customFields?.legacyId || item.id === product.slug);
  const nativeMedia = publicMediaUrl(product.featuredAsset?.preview) ?? product.assets.map(asset => publicMediaUrl(asset.preview)).find(Boolean) ?? null;
  const front = original ? publicMediaUrl(original.frontCutout) : publicMediaUrl(product.customFields?.frontCutout) ?? nativeMedia;
  const back = original ? publicMediaUrl(original.backCutout) : publicMediaUrl(product.customFields?.backCutout);
  const key = original?.id ?? product.slug;
  const title = index ? resolveDisplayName(index, key, product.name) ?? product.name : product.name;
  return { id: product.slug, realm, label: original ? original.label.replace(/^(ANGELS|DEMONS)/, realm.toUpperCase()) : `${realm.toUpperCase()} / COLLECTION`, title, story: index ? describePiece(index, key) : null, slogan: product.customFields?.slogan ?? '', description: plainDescription(product.description), type: original?.type ?? 'collection', frontCutout: front, backCutout: back, commerce: product };
}

export function offlineProduct(original: CatalogProduct, index?: PairIndex): Product {
  const title = index ? resolveDisplayName(index, original.id, original.title) ?? original.title : original.title;
  return { ...original, title, story: index ? describePiece(index, original.id) : null, frontCutout: publicMediaUrl(original.frontCutout), backCutout: publicMediaUrl(original.backCutout), commerce: null };
}

export function orderProductImage(product: LineProduct, featuredAsset: { preview: string } | null | undefined, originals: readonly CatalogProduct[]): string | null {
  const original = originals.find(item => item.id === product.customFields?.legacyId || item.id === product.slug);
  return (original ? publicMediaUrl(original.frontCutout) : null) ?? publicMediaUrl(product.customFields?.frontCutout) ?? publicMediaUrl(featuredAsset?.preview) ?? publicMediaUrl(product.featuredAsset?.preview);
}
