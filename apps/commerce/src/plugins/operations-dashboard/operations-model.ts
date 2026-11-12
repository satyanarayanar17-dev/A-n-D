export type ReturnStatus = 'REQUESTED' | 'APPROVED' | 'REJECTED' | 'RECEIVED' | 'COMPLETED';

export const returnTransitions: Record<ReturnStatus, ReturnStatus[]> = {
  REQUESTED: ['APPROVED', 'REJECTED'],
  APPROVED: ['RECEIVED'],
  REJECTED: [],
  RECEIVED: ['COMPLETED'],
  COMPLETED: [],
};

export function statusLabel(value: string): string {
  return value.replace(/([a-z])([A-Z])/g, '$1 $2').replaceAll('_', ' ').toLowerCase().replace(/^./, first => first.toUpperCase());
}

export function moneyLabel(value: number, currency: string): string {
  if (!Number.isSafeInteger(value)) return 'Unavailable';
  try {
    const format = new Intl.NumberFormat('en-IN', { style: 'currency', currency });
    return format.format(value / 10 ** (format.resolvedOptions().maximumFractionDigits ?? 2));
  } catch {
    return 'Unavailable';
  }
}

type AccountLinkRoute = { path: RegExp; parameter: string | null };

/**
 * Every storefront route a development message may link to, with the one query parameter it takes (null: none).
 * Anything else, including any extra parameter or fragment, is not rendered as a link.
 */
const accountLinkRoutes: readonly AccountLinkRoute[] = [
  { path: /^\/account\/(?:verify|reset-password|verify-email)$/, parameter: 'token' },
  { path: /^\/order\/[A-Za-z0-9_-]{4,64}$/, parameter: 't' },
  { path: /^\/(?:newsletter|notify)\/(?:confirm|unsubscribe)$/, parameter: 'token' },
  { path: /^\/after-hours\/join$/, parameter: 'invite' },
  { path: /^\/after-hours\/threads\/\d{1,12}$/, parameter: null },
];

/** Verification secrets may only navigate to the local storefront's known routes (an allowlist, with the origin checked). */
export function localAccountLink(value: string | null | undefined): string | null {
  if (!value) return null;
  try {
    const url = new URL(value);
    if (url.origin !== 'http://127.0.0.1:3000' || url.username || url.password || url.hash) return null;
    const route = accountLinkRoutes.find(candidate => candidate.path.test(url.pathname));
    if (!route) return null;
    const keys = [...url.searchParams.keys()];
    if (route.parameter === null) return keys.length === 0 ? url.href : null;
    const secret = url.searchParams.get(route.parameter);
    if (!secret || secret.length > 2048 || keys.length !== 1 || keys[0] !== route.parameter) return null;
    return url.href;
  } catch {
    return null;
  }
}
