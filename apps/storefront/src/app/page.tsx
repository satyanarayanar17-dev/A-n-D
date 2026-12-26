import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { Home } from '@/components/house/home';
import { priceLabel } from '@/components/shop/piece-card';
import { PageShell } from '@/components/site/page-shell';
import { getProducts } from '@/lib/commerce';
import { legacyHomeTarget } from '@/lib/legacy-urls';
import { railWalkPieces } from '@/lib/rail-walk';
import { normalizeRealm, SIDE_COOKIE } from '@/lib/side';

export const dynamic = 'force-dynamic';

export default async function HomePage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  // Old wardrobe-home deep links (/?realm=…, /?piece=…) lead to the new worlds and product pages.
  const legacy = legacyHomeTarget(await searchParams);
  if (legacy) redirect(legacy.href);
  const [jar, data] = await Promise.all([cookies(), getProducts()]);
  return <PageShell side="both" scene><Home remembered={normalizeRealm(jar.get(SIDE_COOKIE)?.value)} pieces={railWalkPieces(data.products, priceLabel)} /></PageShell>;
}
