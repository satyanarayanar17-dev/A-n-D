import { useLayoutEffect, useSyncExternalStore } from 'react';
import type { Place } from './plan';

/** What a page asks of the house. Pages set it; the stage reads it every frame. */
export type Wish = {
  place: Place;
  /** Shirts in the seven bays, in order; `null` is an empty hanger. */
  /** `active`: the bay being looked at; `at`: the bay the visitor stands in front of. */
  wardrobe: { ids: (string | null)[]; active: number; at: number; open: boolean; back: boolean } | null;
  /** `other`: the piece on the other side of its pair, seen through the doorway. */
  product: { id: string; back: boolean; view: string | null; other?: string | null } | null;
  rail: { ids: string[]; active: number | null } | null;
  /** Reading pages: after a first look (`opening`) the room steps back. */
  quiet: boolean; opening: string;
};
/** What the house tells the page. */
export type News = { mode: 'waiting' | 'live' | 'still'; ready: boolean; progress: number; place: Place | null; hover: string | null; moving: boolean };

const wish: Wish = { place: 'hall', wardrobe: null, product: null, rail: null, quiet: true, opening: 'page' };
let news: News = { mode: 'waiting', ready: false, progress: 0, place: null, hover: null, moving: false };
const listeners = new Set<() => void>(), actions = new Map<string, () => void>();

export const house = {
  wish,
  ask(change: Partial<Wish>) { Object.assign(wish, change); },
  get news() { return news; },
  tell(change: Partial<News>) {
    if ((Object.keys(change) as (keyof News)[]).every(k => news[k] === change[k])) return;
    news = { ...news, ...change }; listeners.forEach(l => l());
  },
  subscribe(listener: () => void) { listeners.add(listener); return () => { listeners.delete(listener); }; },
  /** Direct requests to the running stage: turning a shirt by hand, a tap on the cloth. */
  on(name: string, run: (value: number) => void) { actions.set(name, run as () => void); return () => { if (actions.get(name) === run) actions.delete(name); }; },
  send(name: string, value = 0) { (actions.get(name) as ((value: number) => void) | undefined)?.(value); },
};
const waiting: News = { mode: 'waiting', ready: false, progress: 0, place: null, hover: null, moving: false };
export function useHouse<T>(pick: (news: News) => T): T { return useSyncExternalStore(house.subscribe, () => pick(news), () => pick(waiting)); }

/** What a component wants on show, for as long as it is on the page. Memoise `value`. */
export function useWish<K extends 'wardrobe' | 'product' | 'rail'>(key: K, value: Wish[K]) {
  useLayoutEffect(() => { house.ask({ [key]: value }); return () => { if (house.wish[key] === value) house.ask({ [key]: null }); }; }, [key, value]);
}
