export type GarmentView = '3d' | 'front' | 'back' | 'texture';

/** Keep existing shared artwork links useful while exposing only the four current views. */
export function normalizeGarmentView(value: string | null | undefined, fallback: GarmentView = '3d'): GarmentView {
  if (value === 'artwork') return 'texture';
  return value === '3d' || value === 'front' || value === 'back' || value === 'texture' ? value : fallback;
}

/** The slots a rail shows around the selected piece: centred on it, never more than `limit` and never a repeat. */
export function railOffsets(count: number, limit: number) {
  const visible = Math.min(count, limit);
  return Array.from({ length: visible }, (_, i) => i - Math.floor((visible - 1) / 2));
}

export function wrapIndex(index: number, count: number) { return count ? ((index % count) + count) % count : 0; }
