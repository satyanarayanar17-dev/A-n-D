import type { MetadataRoute } from 'next';
import { catalog } from '@angels-demons/catalog';
import { activeDrops } from '@angels-demons/catalog/pairs';
import { absoluteUrl, sitemapPaths } from '@/lib/indexing';
import { readyLinks } from '@/lib/site-map';

export const dynamic = 'force-dynamic';

/**
 * Every public page that exists: home, the ready information-architecture links, the live drops and the 13 pieces,
 * as absolute URLs on NEXT_PUBLIC_SITE_URL. The sitemap is only announced in robots.txt when SITE_INDEXING=on.
 */
export default function sitemap(): MetadataRoute.Sitemap {
  const paths = sitemapPaths({
    links: readyLinks(),
    dropSlugs: activeDrops().map(drop => drop.slug),
    productSlugs: catalog.map(product => product.id),
  });
  return paths.map(path => ({
    url: absoluteUrl(path),
    changeFrequency: path === '/' || path.startsWith('/drops') || path === '/shop' ? 'weekly' : 'monthly',
    priority: path === '/' ? 1 : path.startsWith('/products/') ? 0.6 : 0.8,
  }));
}
