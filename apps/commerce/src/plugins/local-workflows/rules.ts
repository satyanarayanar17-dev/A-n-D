export const LOCAL_PAYMENT_CODE = 'local-payment-simulator';
export const LOCAL_SHIPPING_CODE = 'local-test-shipping';

export function validateCustomerPassword(password: string): true | string {
  if ([...password].length < 12) return 'Use at least 12 characters for your password.';
  if (Buffer.byteLength(password, 'utf8') > 72) return 'Your password must fit within 72 UTF-8 bytes.';
  return true;
}

export function validateAttempt(outcome: string, key: string) {
  if (!['success', 'decline'].includes(outcome)) throw new Error('Choose success or decline for the local payment simulation.');
  if (!/^[a-zA-Z0-9_-]{12,100}$/.test(key)) throw new Error('Provide an idempotency key of 12–100 letters, digits, underscores or hyphens.');
}

export function addressComplete(address: Record<string, unknown> | undefined | null): boolean {
  return !!address && ['fullName', 'streetLine1', 'city', 'postalCode', 'countryCode'].every(key =>
    typeof address[key] === 'string' && String(address[key]).trim().length > 0,
  ) && address.countryCode === 'IN';
}

export function allowedReturnTransition(from: string, to: string): boolean {
  const next: Record<string, string[]> = {
    REQUESTED: ['APPROVED', 'REJECTED'], APPROVED: ['RECEIVED'], RECEIVED: ['COMPLETED'],
    REJECTED: [], COMPLETED: [],
  };
  return from === to || !!next[from]?.includes(to);
}

export function boundedText(value: string, label: string, maximum = 2000): string {
  if (typeof value !== 'string' || value.trim().length < 5 || value.trim().length > maximum) {
    throw new Error(`${label} must contain 5–${maximum} characters.`);
  }
  return value.trim();
}
