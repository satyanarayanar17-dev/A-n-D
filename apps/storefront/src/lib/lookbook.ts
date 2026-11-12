import type { PairIndex } from '@angels-demons/catalog/pair-index';
import { describePiece, dropLabel } from './story.ts';

/**
 * Lookbook data model and rules. Pure: no framework imports, so it runs under plain node tests.
 * The looks themselves live in content/lookbook.json; real photography replaces the temporary
 * stand-ins by editing that file (see docs/revamp/lookbook-standins.md).
 */
export type LookSide = 'angels' | 'demons' | 'both';
export type LookbookFilter = 'all' | 'angels' | 'demons';
export type PhotoRatio = '4/5' | '3/2' | '1/1' | '16/9';

export const LOOKBOOK_FILTERS: readonly LookbookFilter[] = ['all', 'angels', 'demons'];
export const LOOK_SIDES: readonly LookSide[] = ['angels', 'demons', 'both'];

export interface LookImage {
  /** Path under public/, for example /media/lookbook/standin/angels-pair-4x5.webp. */
  src: string;
  /** A neutral description of what the photograph shows. */
  alt: string;
  width: number;
  height: number;
  /** Where the subject sits, in percent, used as the image's object position if it is ever cropped. */
  focal: { x: number; y: number };
  /** True while the image is a temporary concept image rather than real photography. */
  standIn: boolean;
}

export interface LookHotspot {
  /** Position over the image, in percent from the top-left (0 to 100). */
  x: number;
  y: number;
  /** A catalogue slug such as angels-heaven. The name shown always comes from the overlay display name. */
  product: string;
  /** A short note shown with the piece, for example "Worn by both models". */
  label?: string;
}

export interface Look {
  id: string;
  side: LookSide;
  title: string;
  caption: string;
  image: LookImage;
  hotspots: LookHotspot[];
  order: number;
  /** A drop slug, only when the look should name a drop other than the one its pieces belong to. */
  drop?: string;
  credit?: string;
}

export interface LookbookFile { looks: Look[] }

/** True while any of the given looks still uses a temporary stand-in image. */
export function hasStandIns(looks: readonly Look[]): boolean {
  return looks.some(look => look.image.standIn);
}

/** The side filter from a query string. Anything unknown means all looks. */
export function parseLookbookFilter(value: string | readonly string[] | null | undefined): LookbookFilter {
  const raw = Array.isArray(value) ? value[0] : value;
  const text = typeof raw === 'string' ? raw.trim().toLowerCase() : '';
  return (LOOKBOOK_FILTERS as readonly string[]).includes(text) ? (text as LookbookFilter) : 'all';
}

/**
 * The looks to show for a filter, in editorial order. A look that belongs to both sides appears under
 * every filter, because it carries a piece from each.
 */
export function looksFor(file: LookbookFile, filter: LookbookFilter): Look[] {
  return file.looks
    .filter(look => filter === 'all' || look.side === 'both' || look.side === filter)
    .slice()
    .sort((a, b) => a.order - b.order || a.id.localeCompare(b.id));
}

const RATIOS: readonly (readonly [PhotoRatio, number])[] = [['4/5', 4 / 5], ['3/2', 3 / 2], ['1/1', 1], ['16/9', 16 / 9]];

/** The photo-slot ratio that matches an image's size, or null when it fits none (hotspots would drift). */
export function photoRatio(width: number, height: number): PhotoRatio | null {
  if (!(width > 0) || !(height > 0)) return null;
  const ratio = width / height;
  const hit = RATIOS.find(([, value]) => Math.abs(ratio - value) / value < 0.015);
  return hit ? hit[0] : null;
}

export interface LookPiece {
  slug: string;
  /** The number on the image hotspot and in the SHOP THIS LOOK list. */
  number: number;
  /** The overlay display name. The legacy title is never used. */
  name: string;
  side: 'angels' | 'demons';
  /** "Drop 03 · Desire" */
  dropLabel: string | null;
  /** The display name of the piece on the other side of the pair, or null for a half-pair. */
  counterpartName: string | null;
  note?: string;
  href: string;
}

/**
 * The pieces of a look, one per product in order of first appearance, numbered from 1.
 * A hotspot whose product has no overlay entry is skipped: it could only be shown by its raw slug.
 */
export function lookPieces(look: Look, index: PairIndex): LookPiece[] {
  const pieces: LookPiece[] = [];
  for (const hotspot of look.hotspots) {
    if (pieces.some(piece => piece.slug === hotspot.product)) continue;
    const overlay = index.pieces[hotspot.product];
    const story = describePiece(index, hotspot.product);
    if (!overlay || !story) continue;
    const counterpart = story.counterpartId ? index.pieces[story.counterpartId]?.displayName ?? null : null;
    pieces.push({
      slug: hotspot.product,
      number: pieces.length + 1,
      name: overlay.displayName,
      side: story.angelId === hotspot.product ? 'angels' : 'demons',
      dropLabel: dropLabel(story),
      counterpartName: counterpart,
      note: hotspot.label,
      href: `/products/${hotspot.product}`,
    });
  }
  return pieces;
}

/** "Drop 03 · Desire" for a look: its own drop, else the shared drop of its pieces, else null. */
export function lookDropLabel(look: Look, index: PairIndex): string | null {
  if (look.drop) {
    const drop = index.drops.find(item => item.slug === look.drop);
    return drop ? dropLabel({ dropNumber: drop.number, dropName: drop.name }) : null;
  }
  const labels = new Set(lookPieces(look, index).map(piece => piece.dropLabel));
  return labels.size === 1 ? [...labels][0] : null;
}

const finite = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value);
const text = (value: unknown): value is string => typeof value === 'string' && value.trim().length > 0;

/** Every problem found in a lookbook file; an empty list means it is safe to render. */
export function validateLookbook(file: LookbookFile, index: PairIndex): string[] {
  const problems: string[] = [];
  const add = (message: string) => problems.push(message);
  if (!Array.isArray(file.looks) || !file.looks.length) return ['the lookbook has no looks'];

  const ids = new Set<string>();
  const orders = new Set<number>();
  for (const look of file.looks) {
    const at = `look "${look.id}"`;
    if (!text(look.id) || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(look.id)) add(`${at}: id must be lowercase words joined by hyphens`);
    if (ids.has(look.id)) add(`${at}: duplicate id`);
    ids.add(look.id);
    if (!(LOOK_SIDES as readonly string[]).includes(look.side)) add(`${at}: side must be angels, demons or both`);
    if (!text(look.title)) add(`${at}: title is empty`);
    if (!text(look.caption)) add(`${at}: caption is empty`);
    if (!finite(look.order)) add(`${at}: order must be a number`);
    else if (orders.has(look.order)) add(`${at}: order ${look.order} is used by another look`);
    else orders.add(look.order);
    if (look.drop !== undefined && !index.drops.some(drop => drop.slug === look.drop)) add(`${at}: unknown drop "${look.drop}"`);
    if (look.credit !== undefined && !text(look.credit)) add(`${at}: credit is empty`);

    const image = look.image;
    if (!image) { add(`${at}: image is missing`); continue; }
    if (!text(image.src) || !/^\/media\/lookbook\/[A-Za-z0-9._/-]+\.(webp|jpe?g|png|avif)$/.test(image.src) || image.src.includes('..')) add(`${at}: image.src must be a file under /media/lookbook/`);
    if (!text(image.alt) || image.alt.trim().length < 12) add(`${at}: image.alt needs a real description`);
    if (typeof image.standIn !== 'boolean') add(`${at}: image.standIn must be true or false`);
    if (!Number.isInteger(image.width) || !Number.isInteger(image.height) || image.width <= 0 || image.height <= 0) add(`${at}: image width and height must be positive whole numbers`);
    else if (!photoRatio(image.width, image.height)) add(`${at}: ${image.width}x${image.height} is not 4:5, 3:2, 1:1 or 16:9, so hotspots would not line up`);
    if (!image.focal || !finite(image.focal.x) || !finite(image.focal.y) || image.focal.x < 0 || image.focal.x > 100 || image.focal.y < 0 || image.focal.y > 100) add(`${at}: image.focal needs x and y between 0 and 100`);

    if (!Array.isArray(look.hotspots) || !look.hotspots.length) { add(`${at}: needs at least one hotspot`); continue; }
    const realms = new Set<string>();
    for (const [position, hotspot] of look.hotspots.entries()) {
      const spot = `${at} hotspot ${position + 1}`;
      if (!finite(hotspot.x) || !finite(hotspot.y) || hotspot.x < 0 || hotspot.x > 100 || hotspot.y < 0 || hotspot.y > 100) add(`${spot}: x and y must be between 0 and 100`);
      if (hotspot.label !== undefined && !text(hotspot.label)) add(`${spot}: label is empty`);
      const story = index.pieces[hotspot.product] ? describePiece(index, hotspot.product) : null;
      if (!story) { add(`${spot}: "${hotspot.product}" is not a catalogue piece with a display name`); continue; }
      realms.add(story.angelId === hotspot.product ? 'angels' : 'demons');
    }
    if (look.side === 'angels' || look.side === 'demons') {
      if ([...realms].some(realm => realm !== look.side)) add(`${at}: a ${look.side} look may only hold ${look.side} pieces`);
    } else if (look.side === 'both' && realms.size < 2) add(`${at}: a look for both sides needs a piece from each`);
  }
  return problems;
}
