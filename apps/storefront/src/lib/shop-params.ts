import type { PairIndex } from '@angels-demons/catalog/pair-index';
import type { Product } from './product-data.ts';

/** Shop All state lives in the URL: ?side=angels|demons &drop=slug &q=text &sort=name|price-low|price-high. Defaults are omitted. */
export type ShopSide = 'all' | 'angels' | 'demons';
export type ShopSort = 'featured' | 'name' | 'price-low' | 'price-high';
export interface ShopParams { side: ShopSide; drop: string | null; q: string; sort: ShopSort }

type Raw = Record<string, string | string[] | undefined> | URLSearchParams;
const pick = (raw: Raw, key: string): string | undefined => {
  if (raw instanceof URLSearchParams) return raw.get(key) ?? undefined;
  const value = raw[key];
  return Array.isArray(value) ? value[0] : value;
};

export const SORTS: readonly { value: ShopSort; label: string }[] = [
  { value: 'featured', label: 'Featured' },
  { value: 'name', label: 'Name' },
  { value: 'price-low', label: 'Price: low to high' },
  { value: 'price-high', label: 'Price: high to low' },
];

export function parseShopParams(raw: Raw, validDrops: readonly string[] = []): ShopParams {
  // `realm` is the old name for `side` (the previous collection links used it).
  const sideValue = pick(raw, 'side') ?? pick(raw, 'realm');
  const side: ShopSide = sideValue === 'angels' || sideValue === 'demons' ? sideValue : 'all';
  const dropValue = pick(raw, 'drop');
  const drop = dropValue && validDrops.includes(dropValue) ? dropValue : null;
  const q = (pick(raw, 'q') ?? '').replace(/\s+/g, ' ').trim().slice(0, 80);
  const sortValue = pick(raw, 'sort');
  const sort: ShopSort = SORTS.some(item => item.value === sortValue) ? (sortValue as ShopSort) : 'featured';
  return { side, drop, q, sort };
}

export function shopUrl(current: ShopParams, patch: Partial<ShopParams> = {}): string {
  const next = { ...current, ...patch };
  const query = new URLSearchParams();
  if (next.side !== 'all') query.set('side', next.side);
  if (next.drop) query.set('drop', next.drop);
  if (next.q) query.set('q', next.q);
  if (next.sort !== 'featured') query.set('sort', next.sort);
  const text = query.toString();
  return text ? `/shop?${text}` : '/shop';
}

const firstPrice = (product: Product): number => product.commerce?.variants[0]?.priceWithTax ?? Number.POSITIVE_INFINITY;
const featuredKey = (product: Product, fallback: number): number => product.story ? product.story.dropNumber * 100 + product.story.pairPosition * 2 + (product.realm === 'angels' ? 0 : 1) : 10_000 + fallback;

export function matchesQuery(product: Product, query: string): boolean {
  const needle = query.toLowerCase();
  if (!needle) return true;
  const story = product.story;
  return [product.title, story?.shortLine, story?.artworkNote, story?.pairName, story?.dropName, product.realm].filter(Boolean).join(' ').toLowerCase().includes(needle);
}

export function filterAndSort(products: readonly Product[], params: ShopParams): Product[] {
  const indexed = products.map((product, position) => ({ product, position }));
  const kept = indexed.filter(({ product }) =>
    (params.side === 'all' || product.realm === params.side)
    && (!params.drop || product.story?.dropSlug === params.drop)
    && matchesQuery(product, params.q));
  kept.sort((a, b) => {
    if (params.sort === 'name') return a.product.title.localeCompare(b.product.title);
    if (params.sort === 'price-low') return firstPrice(a.product) - firstPrice(b.product);
    if (params.sort === 'price-high') return firstPrice(b.product) - firstPrice(a.product);
    return featuredKey(a.product, a.position) - featuredKey(b.product, b.position);
  });
  return kept.map(item => item.product);
}

export interface ShopPairGroup { pairSlug: string; pairName: string; pairIdea: string; angel: Product | null; demon: Product | null }
export interface ShopDropGroup { slug: string; number: number; name: string; angelLine: string; demonLine: string; idea: string; pairs: ShopPairGroup[] }

/** Groups the visible pieces by drop and pair for the ALL view. Pieces without an overlay entry go to `loose`. */
export function groupByDrop(products: readonly Product[], index: PairIndex): { drops: ShopDropGroup[]; loose: Product[] } {
  const byId = new Map(products.map(product => [product.id, product]));
  const drops: ShopDropGroup[] = [];
  const placed = new Set<string>();
  for (const drop of [...index.drops].sort((a, b) => a.number - b.number)) {
    const pairs: ShopPairGroup[] = [];
    for (const slug of drop.pairs) {
      const pair = index.pairs[slug];
      if (!pair) continue;
      const angel = pair.angel ? byId.get(pair.angel) ?? null : null;
      const demon = pair.demon ? byId.get(pair.demon) ?? null : null;
      if (!angel && !demon) continue;
      if (angel) placed.add(angel.id);
      if (demon) placed.add(demon.id);
      pairs.push({ pairSlug: slug, pairName: pair.name, pairIdea: pair.idea, angel, demon });
    }
    if (pairs.length) drops.push({ slug: drop.slug, number: drop.number, name: drop.name, angelLine: drop.angelLine, demonLine: drop.demonLine, idea: drop.idea, pairs });
  }
  return { drops, loose: products.filter(product => !placed.has(product.id)) };
}
