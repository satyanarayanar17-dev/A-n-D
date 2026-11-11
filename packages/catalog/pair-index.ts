/**
 * Pure pairing logic for the Angel/Demon overlay. No JSON import and no framework
 * imports, so it runs under plain `node --experimental-strip-types` tests.
 *
 * The counterpart of a piece is derived from `pairs` (a pair names its angel and
 * its demon), so the relationship is symmetric by construction.
 */
export type PairRealm = 'angels' | 'demons';

export interface DropOverlay {
  slug: string;
  number: number;
  name: string;
  status: 'live' | 'upcoming';
  angelLine: string;
  demonLine: string;
  idea: string;
  pairs: string[];
}

export interface PairOverlay {
  name: string;
  angel: string | null;
  demon: string | null;
  idea: string;
  angelStory: string | null;
  demonStory: string | null;
}

export interface PieceOverlay {
  displayName: string;
  legacyTitle: string;
  artworkNote: string;
  shortLine: string;
}

export interface PairsOverlay {
  version: 1;
  drops: DropOverlay[];
  pairs: Record<string, PairOverlay>;
  pieces: Record<string, PieceOverlay>;
}

export interface CatalogPieceRef {
  id: string;
  realm: string;
  title: string;
}

export interface PairIndex {
  drops: readonly DropOverlay[];
  pairs: Readonly<Record<string, PairOverlay>>;
  pieces: Readonly<Record<string, PieceOverlay>>;
  pairOfPiece: ReadonlyMap<string, string>;
  dropOfPair: ReadonlyMap<string, string>;
}

const nonEmpty = (value: unknown): value is string => typeof value === 'string' && value.trim().length > 0;

/** Returns every problem found; an empty list means the overlay is consistent with the catalogue. */
export function validateOverlay(overlay: PairsOverlay, catalog: readonly CatalogPieceRef[]): string[] {
  const problems: string[] = [];
  const add = (message: string) => problems.push(message);
  if (overlay.version !== 1) add(`unsupported overlay version ${String(overlay.version)}`);

  const catalogById = new Map(catalog.map(item => [item.id, item]));
  const unique = (label: string, values: string[]) => {
    const seen = new Set<string>();
    for (const value of values) {
      const key = value.toLowerCase();
      if (seen.has(key)) add(`duplicate ${label}: ${value}`);
      seen.add(key);
    }
  };

  // pieces
  for (const item of catalog) if (!overlay.pieces[item.id]) add(`catalogue piece ${item.id} has no overlay entry`);
  for (const [id, piece] of Object.entries(overlay.pieces)) {
    const source = catalogById.get(id);
    if (!source) { add(`overlay piece ${id} is not in the catalogue`); continue; }
    if (piece.legacyTitle !== source.title) add(`${id}: legacyTitle "${piece.legacyTitle}" must equal the catalogue title "${source.title}"`);
    for (const key of ['displayName', 'artworkNote', 'shortLine'] as const) if (!nonEmpty(piece[key])) add(`${id}: ${key} is empty`);
  }
  unique('display name', Object.values(overlay.pieces).map(piece => piece.displayName ?? ''));

  // pairs
  const pieceUse = new Map<string, number>();
  for (const [slug, pair] of Object.entries(overlay.pairs)) {
    if (!nonEmpty(pair.name) || !nonEmpty(pair.idea)) add(`pair ${slug}: name and idea are required`);
    if (!pair.angel && !pair.demon) add(`pair ${slug}: needs at least one piece`);
    for (const side of ['angel', 'demon'] as const) {
      const id = pair[side];
      const story = pair[`${side}Story` as const];
      const realm: PairRealm = side === 'angel' ? 'angels' : 'demons';
      if (id === null) {
        if (story !== null) add(`pair ${slug}: ${side}Story must be null when there is no ${side}`);
        continue;
      }
      const source = catalogById.get(id);
      if (!source) { add(`pair ${slug}: ${side} ${id} is not in the catalogue`); continue; }
      if (source.realm !== realm) add(`pair ${slug}: ${id} is a ${source.realm} piece but sits in the ${side} slot`);
      if (!nonEmpty(story)) add(`pair ${slug}: ${side}Story is required`);
      pieceUse.set(id, (pieceUse.get(id) ?? 0) + 1);
    }
  }
  unique('pair name', Object.values(overlay.pairs).map(pair => pair.name ?? ''));
  for (const item of catalog) {
    const uses = pieceUse.get(item.id) ?? 0;
    if (uses !== 1) add(`${item.id} appears in ${uses} pairs; it must appear in exactly one`);
  }

  // drops
  unique('drop slug', overlay.drops.map(drop => drop.slug));
  const numbers = overlay.drops.map(drop => drop.number);
  if (new Set(numbers).size !== numbers.length) add('duplicate drop number');
  const dropUse = new Map<string, number>();
  for (const drop of overlay.drops) {
    if (!/^[a-z0-9-]+$/.test(drop.slug)) add(`drop slug "${drop.slug}" must be lowercase letters, digits or hyphens`);
    if (!Number.isInteger(drop.number) || drop.number < 1) add(`drop ${drop.slug}: number must be a positive integer`);
    if (drop.status !== 'live' && drop.status !== 'upcoming') add(`drop ${drop.slug}: status must be live or upcoming`);
    for (const key of ['name', 'angelLine', 'demonLine', 'idea'] as const) if (!nonEmpty(drop[key])) add(`drop ${drop.slug}: ${key} is empty`);
    if (!drop.pairs.length) add(`drop ${drop.slug}: has no pairs`);
    for (const slug of drop.pairs) {
      if (!overlay.pairs[slug]) add(`drop ${drop.slug}: unknown pair ${slug}`);
      dropUse.set(slug, (dropUse.get(slug) ?? 0) + 1);
    }
  }
  for (const slug of Object.keys(overlay.pairs)) {
    const uses = dropUse.get(slug) ?? 0;
    if (uses !== 1) add(`pair ${slug} belongs to ${uses} drops; it must belong to exactly one`);
  }
  return problems;
}

export function buildPairIndex(overlay: PairsOverlay): PairIndex {
  const pairOfPiece = new Map<string, string>();
  for (const [slug, pair] of Object.entries(overlay.pairs)) {
    if (pair.angel) pairOfPiece.set(pair.angel, slug);
    if (pair.demon) pairOfPiece.set(pair.demon, slug);
  }
  const dropOfPair = new Map<string, string>();
  for (const drop of overlay.drops) for (const slug of drop.pairs) dropOfPair.set(slug, drop.slug);
  return { drops: overlay.drops, pairs: overlay.pairs, pieces: overlay.pieces, pairOfPiece, dropOfPair };
}

export function pairSlugOf(index: PairIndex, id: string): string | null {
  return index.pairOfPiece.get(id) ?? null;
}

/** The piece on the other side of the same pair, or null for a half-pair or an unknown piece. */
export function counterpartId(index: PairIndex, id: string): string | null {
  const slug = index.pairOfPiece.get(id);
  const pair = slug ? index.pairs[slug] : undefined;
  if (!pair) return null;
  return pair.angel === id ? pair.demon : pair.demon === id ? pair.angel : null;
}

export function dropSlugOf(index: PairIndex, id: string): string | null {
  const pair = index.pairOfPiece.get(id);
  return pair ? index.dropOfPair.get(pair) ?? null : null;
}

export function liveDrops(index: PairIndex): DropOverlay[] {
  return index.drops.filter(drop => drop.status === 'live').sort((a, b) => a.number - b.number);
}

/** Every piece id of a drop, angels first within each pair, in pair order. */
export function piecesInDrop(index: PairIndex, dropSlug: string): string[] {
  const drop = index.drops.find(item => item.slug === dropSlug);
  if (!drop) return [];
  return drop.pairs.flatMap(slug => {
    const pair = index.pairs[slug];
    return [pair?.angel, pair?.demon].filter((id): id is string => !!id);
  });
}

/**
 * Display-name join rule. The overlay name wins only while commerce still carries the
 * legacy title, so a name edited by staff in the Vendure dashboard is never overwritten.
 */
export function resolveDisplayName(index: PairIndex, id: string, commerceName?: string | null): string | null {
  const piece = index.pieces[id];
  if (!piece) return commerceName ?? null;
  if (!commerceName || commerceName === piece.legacyTitle) return piece.displayName;
  return commerceName;
}
