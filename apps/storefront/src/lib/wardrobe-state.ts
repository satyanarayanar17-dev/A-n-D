export type Realm = 'angels' | 'demons';
export type GarmentView = '3d' | 'front' | 'back' | 'texture';
type Piece = { id: string; realm: Realm };

/** Keep existing shared artwork links useful while exposing only the four current views. */
export function normalizeGarmentView(value: string | null | undefined, fallback: GarmentView = '3d'): GarmentView {
  if (value === 'artwork') return 'texture';
  return value === '3d' || value === 'front' || value === 'back' || value === 'texture' ? value : fallback;
}

export function resolveWardrobe(params: URLSearchParams, products: readonly Piece[], fallbackRealm: Realm) {
  const requested = params.get('piece');
  const focused = products.find(piece => piece.id === requested) ?? null;
  const realm = focused?.realm ?? (params.get('realm') === 'demons' ? 'demons' : params.get('realm') === 'angels' ? 'angels' : fallbackRealm);
  const view = normalizeGarmentView(params.get('view'), focused ? '3d' : 'front');
  const size = (params.get('size') ?? '').slice(0, 30);
  return { realm, focused, view, size };
}

export function railOffsets(count: number, limit: number) {
  const visible = Math.min(count, limit);
  return Array.from({ length: visible }, (_, i) => i - Math.floor((visible - 1) / 2));
}

export function wrapIndex(index: number, count: number) { return count ? ((index % count) + count) % count : 0; }

export function rememberedPiece(products: readonly Piece[], realm: Realm, saved?: string) {
  return products.find(item => item.realm === realm && item.id === saved)?.id
    ?? products.find(item => item.realm === realm && item.id === (realm === 'angels' ? 'angels-heaven' : 'demons-fire'))?.id
    ?? products.find(item => item.realm === realm)?.id ?? '';
}
