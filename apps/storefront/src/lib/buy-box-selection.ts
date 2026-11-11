import type { Variant } from './product-data.ts';

export function variantSizeLabel(variant: Variant): string {
  return variant.options[0]?.name ?? variant.name.split(' ').at(-1) ?? '';
}

export function availableVariantForSize(variants: Variant[], size: string): string {
  return variants.find(variant => variantSizeLabel(variant) === size && variant.stockLevel !== 'OUT_OF_STOCK')?.id ?? '';
}

/** A data refresh must not silently replace the size the shopper chose. */
export function reconcileVariantSelection(variants: Variant[], selectedId: string, requestedSize: string, requestChanged: boolean): string {
  if (requestChanged) return availableVariantForSize(variants, requestedSize);
  return variants.some(variant => variant.id === selectedId && variant.stockLevel !== 'OUT_OF_STOCK') ? selectedId : '';
}
