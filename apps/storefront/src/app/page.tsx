import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { Opening } from '@/components/opening/opening';
import { PageShell } from '@/components/site/page-shell';
import { legacyHomeTarget } from '@/lib/legacy-urls';
import { normalizeRealm, SIDE_COOKIE } from '@/lib/side';

export const dynamic = 'force-dynamic';

export default async function Home({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  // Old wardrobe-home deep links (/?realm=…, /?piece=…) lead to the new worlds and product pages.
  const legacy = legacyHomeTarget(await searchParams);
  if (legacy) redirect(legacy.href);
  const remembered = normalizeRealm((await cookies()).get(SIDE_COOKIE)?.value);
  return <PageShell side="both" variant="overlay"><Opening remembered={remembered} /></PageShell>;
}
