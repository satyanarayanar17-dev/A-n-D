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

/** Verification secrets may only navigate to the local storefront's known account routes. */
export function localAccountLink(value: string | null | undefined): string | null {
  if (!value) return null;
  try {
    const url = new URL(value);
    if (url.origin !== 'http://127.0.0.1:3000' || url.username || url.password || url.hash) return null;
    if (!['/account/verify', '/account/reset-password'].includes(url.pathname)) return null;
    const token = url.searchParams.get('token');
    if (!token || token.length > 2048 || [...url.searchParams.keys()].some(key => key !== 'token')) return null;
    return url.href;
  } catch {
    return null;
  }
}
