// Typed payload helpers. Expected conditions are `{ ok, code, message, ... }`, never GraphQL errors.

export type Failure = { ok: false; code: string; message: string };
export const fail = (code: string, message: string): Failure => ({ ok: false, code, message });
export const success = <T extends object>(extra: T, code = 'OK', message = 'OK'): { ok: true; code: string; message: string } & T => ({ ok: true, code, message, ...extra });

export const RATE_LIMITED_MESSAGE = 'You are doing that too quickly. Please try again in a little while.';
export const rateLimited = (): Failure => fail('RATE_LIMITED', RATE_LIMITED_MESSAGE);
export const notFound = (what = 'That'): Failure => fail('NOT_FOUND', `${what} could not be found.`);
export const invalid = (message: string): Failure => fail('INVALID_INPUT', message);

/** Ids arrive as strings over GraphQL. Anything that is not a positive 32-bit integer is simply "not found". */
export function toId(value: unknown): number | null {
  const text = typeof value === 'number' ? String(value) : typeof value === 'string' ? value : '';
  if (!/^[1-9]\d{0,9}$/.test(text)) return null;
  const id = Number(text);
  return id <= 2_147_483_647 ? id : null;
}

/** Bounds a client-supplied page size. */
export function pageSize(value: number | null | undefined, fallback: number, max: number): number {
  return Number.isInteger(value) && (value as number) > 0 ? Math.min(value as number, max) : fallback;
}
export function pageSkip(value: number | null | undefined): number {
  return Number.isInteger(value) && (value as number) > 0 ? Math.min(value as number, 100_000) : 0;
}
