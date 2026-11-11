/**
 * Phrases the copy lint must ignore.
 *
 * The garments print their slogans as artwork ("Embrace the devil in you." and so on).
 * Those are existing approved designs, not site copy. The lint test adds the exact
 * catalogue slogans to this list automatically; product pages render a slogan only inside
 * `<q data-printed-slogan>` so the rendered-page lint can strip it.
 *
 * Add a phrase here only when it is brand-approved and cannot be rewritten.
 */
export const ALLOWED_PHRASES: readonly string[] = [];

/** Source files still carrying legacy wording, to be deleted by the phase that replaces them. */
export const LEGACY_COPY_EXEMPT: readonly string[] = [
  'components/brand-chapters.tsx', // deleted with the old home in phase 2
  'components/campaign-hero.tsx', // deleted with the old home in phase 2
  'components/particle-transition.tsx', // shader source; deleted in phase 3
];
