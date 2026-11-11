/** Only quantities supported by this preview; all stock/price authority remains in commerce. */
export function quantityInput(value: unknown): number | null {
  const text = typeof value === 'string' ? value : '';
  if (!/^[1-9][0-9]?$/.test(text)) return null;
  const quantity = Number(text);
  return quantity <= 10 ? quantity : null;
}

export function idInput(value: unknown): string | null {
  return typeof value === 'string' && /^[A-Za-z0-9_-]{1,80}$/.test(value) ? value : null;
}

export function money(amount: number, currency: string): string {
  if (!Number.isSafeInteger(amount)) throw new Error('Money must use integer minor units.');
  const formatter = new Intl.NumberFormat('en-IN', { style: 'currency', currency });
  const places = formatter.resolvedOptions().maximumFractionDigits ?? 2;
  return formatter.format(amount / 10 ** places);
}
