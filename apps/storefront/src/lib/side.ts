/**
 * Side model. `Realm` is the product-level binary (Vendure, cookie, catalogue).
 * `Side` adds the neutral "both" state used by pages that belong to neither side.
 * Neutral belongs to the page, not the visitor, so "both" is never stored.
 */
export type Realm = 'angels' | 'demons';
export type Side = Realm | 'both';

export const SIDE_COOKIE = 'ad-realm';
export const SIDE_COOKIE_MAX_AGE = 60 * 60 * 24 * 365;
export const REALMS: readonly Realm[] = ['angels', 'demons'];

export function isRealm(value: unknown): value is Realm {
  return value === 'angels' || value === 'demons';
}

export function normalizeRealm(value: string | null | undefined, fallback: Realm | null = null): Realm | null {
  return isRealm(value) ? value : fallback;
}

export function otherRealm(realm: Realm): Realm {
  return realm === 'angels' ? 'demons' : 'angels';
}

export function realmLabel(realm: Realm): string {
  return realm === 'angels' ? 'Angels' : 'Demons';
}

/** Value for `document.cookie` remembering the last side a visitor chose. */
export function sideCookie(realm: Realm, secure = false): string {
  return `${SIDE_COOKIE}=${realm}; Path=/; Max-Age=${SIDE_COOKIE_MAX_AGE}; SameSite=Lax${secure ? '; Secure' : ''}`;
}

/** The side a route belongs to. A product carries its own realm; everything else is neutral. */
export function sideForPath(pathname: string, productRealm?: Realm | null): Side {
  const path = pathname.split(/[?#]/)[0].replace(/\/+$/, '') || '/';
  if (path === '/angels' || path.startsWith('/angels/')) return 'angels';
  if (path === '/demons' || path.startsWith('/demons/')) return 'demons';
  if (path.startsWith('/products/') && productRealm) return productRealm;
  return 'both';
}

export interface SwitchTargets {
  angels: string;
  demons: string;
  /** The segment that is current, or null on a neutral page. */
  active: Realm | null;
  /** View-transition type for a move to the given realm. */
  transition: Record<Realm, string>;
}

/**
 * Where each ANGELS | DEMONS segment leads.
 * - Neutral page: the two worlds, nothing active.
 * - On a side: the current segment stays put; the other goes to the pair counterpart
 *   (carrying the chosen size) when there is one, otherwise to the other world.
 */
export function switchTargets(input: { side: Side; pathname: string; counterpartHref?: string | null }): SwitchTargets {
  const transition = { angels: 'side-to-angels', demons: 'side-to-demons' } as const;
  const { side, pathname, counterpartHref } = input;
  if (side === 'both') return { angels: '/angels', demons: '/demons', active: null, transition };
  const other = otherRealm(side);
  const targets: Record<Realm, string> = { angels: '', demons: '' };
  targets[side] = pathname;
  targets[other] = counterpartHref || `/${other}`;
  return { angels: targets.angels, demons: targets.demons, active: side, transition };
}
