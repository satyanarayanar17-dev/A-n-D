/** Geometry of the traced logo (apps/storefront/public/brand/brand.json; checked by tests/brand.test.ts). */
export const MARK_WIDTH = 594;
export const MARK_HEIGHT = 430;
export const MARK_VIEWBOX = `0 0 ${MARK_WIDTH} ${MARK_HEIGHT}`;
export const MARK_IDS = ['angel-wing', 'dagger', 'demon-wing'] as const;
export type MarkDetail = 'lite' | 'full';

export function markSource(detail: MarkDetail = 'lite'): string {
  return detail === 'full' ? '/brand/mark-split.svg' : '/brand/mark-lite-split.svg';
}
