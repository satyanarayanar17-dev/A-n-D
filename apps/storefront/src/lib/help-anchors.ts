/**
 * The old single-page /help used in-page anchors. Each topic now has its own page, so a bookmarked
 * link such as /help#sizing is forwarded (in the browser: a URL fragment never reaches the server).
 */
export const HELP_ANCHOR_TARGETS: Readonly<Record<string, string>> = {
  sizing: '/help/size-guide',
  delivery: '/help/shipping',
  payments: '/help/faqs',
  preview: '/the-system',
  credits: '/credits',
};

/** Where an old /help fragment now lives, or null when the fragment is not one of the old anchors. */
export function forwardTarget(hash: string | null | undefined): string | null {
  const key = (hash ?? '').replace(/^#/, '').trim().toLowerCase();
  return Object.hasOwn(HELP_ANCHOR_TARGETS, key) ? HELP_ANCHOR_TARGETS[key] : null;
}
