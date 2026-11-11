import { counterpartId, dropSlugOf, pairSlugOf, type PairIndex } from '@angels-demons/catalog/pair-index';

/** Everything the product page needs to tell the story of a piece and its pair. Pure: no framework imports. */
export type PieceStory = {
  pairSlug: string;
  pairName: string;
  pairIdea: string;
  /** Position of the pair inside its drop (0-based). */
  pairPosition: number;
  dropSlug: string;
  dropNumber: number;
  dropName: string;
  dropIdea: string;
  dropStatus: 'live' | 'upcoming';
  angelLine: string;
  demonLine: string;
  angelId: string | null;
  demonId: string | null;
  angelStory: string | null;
  demonStory: string | null;
  /** The piece on the other side of this pair, or null for a half-pair. */
  counterpartId: string | null;
  shortLine: string;
  artworkNote: string;
};

export function describePiece(index: PairIndex, id: string): PieceStory | null {
  const pairSlug = pairSlugOf(index, id);
  const piece = index.pieces[id];
  const pair = pairSlug ? index.pairs[pairSlug] : undefined;
  const dropSlug = dropSlugOf(index, id);
  const drop = index.drops.find(item => item.slug === dropSlug);
  if (!pairSlug || !pair || !piece || !drop) return null;
  return {
    pairSlug,
    pairName: pair.name,
    pairIdea: pair.idea,
    pairPosition: Math.max(0, drop.pairs.indexOf(pairSlug)),
    dropSlug: drop.slug,
    dropNumber: drop.number,
    dropName: drop.name,
    dropIdea: drop.idea,
    dropStatus: drop.status,
    angelLine: drop.angelLine,
    demonLine: drop.demonLine,
    angelId: pair.angel,
    demonId: pair.demon,
    angelStory: pair.angelStory,
    demonStory: pair.demonStory,
    counterpartId: counterpartId(index, id),
    shortLine: piece.shortLine,
    artworkNote: piece.artworkNote,
  };
}

/** "DROP 01 · FREEDOM" */
export function dropLabel(story: Pick<PieceStory, 'dropNumber' | 'dropName'>): string {
  return `Drop ${String(story.dropNumber).padStart(2, '0')} · ${story.dropName}`;
}
