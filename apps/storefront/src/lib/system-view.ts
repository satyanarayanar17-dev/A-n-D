import type { PairIndex } from '@angels-demons/catalog/pair-index';

/**
 * Read-only views of the pairs and drops overlay for The A&D System page. Pure: display names
 * come from the overlay (the legacy title is never exposed), and a half-pair keeps a null side.
 */
export interface PieceView {
  slug: string;
  name: string;
  story: string;
  shortLine: string;
  href: string;
}

export interface PairView {
  slug: string;
  name: string;
  idea: string;
  angel: PieceView | null;
  demon: PieceView | null;
}

export interface DropView {
  slug: string;
  number: number;
  /** "Drop 01" */
  numberLabel: string;
  name: string;
  status: 'live' | 'upcoming';
  angelLine: string;
  demonLine: string;
  idea: string;
  pairs: PairView[];
}

function pieceView(index: PairIndex, slug: string | null, story: string | null): PieceView | null {
  if (!slug) return null;
  const piece = index.pieces[slug];
  if (!piece) return null;
  return { slug, name: piece.displayName, story: story ?? '', shortLine: piece.shortLine, href: `/products/${slug}` };
}

export function pairView(index: PairIndex, slug: string): PairView | null {
  const pair = index.pairs[slug];
  if (!pair) return null;
  return { slug, name: pair.name, idea: pair.idea, angel: pieceView(index, pair.angel, pair.angelStory), demon: pieceView(index, pair.demon, pair.demonStory) };
}

/** Every drop in number order, each with its pairs. */
export function dropViews(index: PairIndex): DropView[] {
  return index.drops
    .slice()
    .sort((a, b) => a.number - b.number)
    .map(drop => ({
      slug: drop.slug,
      number: drop.number,
      numberLabel: `Drop ${String(drop.number).padStart(2, '0')}`,
      name: drop.name,
      status: drop.status,
      angelLine: drop.angelLine,
      demonLine: drop.demonLine,
      idea: drop.idea,
      pairs: drop.pairs.map(slug => pairView(index, slug)).filter((pair): pair is PairView => pair !== null),
    }));
}
