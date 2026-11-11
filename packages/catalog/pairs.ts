import source from './pairs.json';
import { catalog } from './index.ts';
import {
  buildPairIndex, counterpartId, dropSlugOf, liveDrops, pairSlugOf, piecesInDrop, resolveDisplayName, validateOverlay,
  type DropOverlay, type PairOverlay, type PairsOverlay, type PieceOverlay,
} from './pair-index.ts';

export type { DropOverlay, PairOverlay, PairsOverlay, PieceOverlay } from './pair-index.ts';

/** Pairs, drops, display names and stories. Artwork, IDs and prices stay in the catalogue and commerce. */
export const overlay = source as PairsOverlay;

const problems = validateOverlay(overlay, catalog);
if (problems.length) throw new Error(`pairs.json is inconsistent with the catalogue:\n- ${problems.join('\n- ')}`);

export const pairIndex = buildPairIndex(overlay);

export const drops: readonly DropOverlay[] = overlay.drops;
export const pieceOverlay = (id: string): PieceOverlay | null => overlay.pieces[id] ?? null;
export const pairOverlay = (slug: string): PairOverlay | null => overlay.pairs[slug] ?? null;
export const pairOf = (id: string): string | null => pairSlugOf(pairIndex, id);
export const counterpartOf = (id: string): string | null => counterpartId(pairIndex, id);
export const dropOf = (id: string): DropOverlay | null => {
  const slug = dropSlugOf(pairIndex, id);
  return overlay.drops.find(drop => drop.slug === slug) ?? null;
};
export const activeDrops = (): DropOverlay[] => liveDrops(pairIndex);
export const piecesOfDrop = (slug: string): string[] => piecesInDrop(pairIndex, slug);
export const displayNameFor = (id: string, commerceName?: string | null): string | null => resolveDisplayName(pairIndex, id, commerceName);
