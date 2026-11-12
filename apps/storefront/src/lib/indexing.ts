/**
 * The discoverability switch. The site is development-only, so by default it asks search engines to stay away:
 * robots.txt disallows everything and every page carries `noindex`. Setting `SITE_INDEXING=on` (exactly that,
 * case-insensitive; "true", "1" and "yes" do NOT count) turns both around together, so they can never disagree.
 *
 * Pure functions with no framework imports so they run under plain `node --experimental-strip-types` tests.
 */
/** The two variables read are `SITE_INDEXING` and `NEXT_PUBLIC_SITE_URL`; `process.env` fits, and so does a plain object in a test. */
export type IndexingEnv = Readonly<Record<string, string | undefined>>;

export const DEFAULT_SITE_URL = 'http://127.0.0.1:3000';

/**
 * Pages that belong to one visitor, one order or the members' community. They are never listed for crawlers, even when
 * indexing is on. A trailing slash means "everything below": the public `/after-hours` landing stays open, its member pages do not.
 */
export const PRIVATE_PATHS: readonly string[] = ['/account', '/cart', '/checkout', '/order/', '/track', '/notify', '/newsletter', '/marketing', '/after-hours/'];

export function indexingOn(env: IndexingEnv = process.env): boolean {
  return env.SITE_INDEXING?.trim().toLowerCase() === 'on';
}

/** The `robots` value for the root layout's metadata. */
export function robotsMetadata(env: IndexingEnv = process.env): { index: boolean; follow: boolean } {
  const on = indexingOn(env);
  return { index: on, follow: on };
}

/** The public origin without a trailing slash. */
export function siteOrigin(env: IndexingEnv = process.env): string {
  const raw = env.NEXT_PUBLIC_SITE_URL?.trim() || DEFAULT_SITE_URL;
  return raw.replace(/\/+$/, '');
}

export function absoluteUrl(path: string, env: IndexingEnv = process.env): string {
  return `${siteOrigin(env)}${path === '/' ? '' : path.startsWith('/') ? path : `/${path}`}`;
}

export interface RobotsRules {
  rules: { userAgent: string; allow?: string | string[]; disallow?: string | string[] };
  sitemap?: string;
}

/** `Disallow: /` unless indexing is on; then everything public is allowed, private pages are not, and the sitemap is announced. */
export function robotsRules(env: IndexingEnv = process.env): RobotsRules {
  if (!indexingOn(env)) return { rules: { userAgent: '*', disallow: '/' } };
  return { rules: { userAgent: '*', allow: '/', disallow: [...PRIVATE_PATHS] }, sitemap: absoluteUrl('/sitemap.xml', env) };
}

export const isPrivatePath = (path: string): boolean => PRIVATE_PATHS.some(prefix => path === prefix || path.startsWith(prefix.endsWith('/') ? prefix : `${prefix}/`));

/**
 * The public paths for the sitemap, de-duplicated and in a stable order: home, the ready pages, drops, then pieces.
 * Private pages (bag, checkout, tracking, account) are left out because robots.txt disallows them.
 */
export function sitemapPaths(input: { links: readonly { href: string }[]; dropSlugs: readonly string[]; productSlugs: readonly string[] }): string[] {
  const paths = ['/', ...input.links.map(link => link.href), '/help', '/drops', ...input.dropSlugs.map(slug => `/drops/${slug}`), ...input.productSlugs.map(slug => `/products/${slug}`)];
  return [...new Set(paths.map(path => path.split('?')[0]))].filter(path => !isPrivatePath(path));
}
