import type { MetadataRoute } from 'next';
import { robotsRules } from '@/lib/indexing';

// Evaluated per request (not at build time) so SITE_INDEXING takes effect on restart, the same way the root layout's `robots` metadata does.
export const dynamic = 'force-dynamic';

/** `Disallow: /` unless SITE_INDEXING=on (see src/lib/indexing.ts). */
export default function robots(): MetadataRoute.Robots {
  return robotsRules();
}
