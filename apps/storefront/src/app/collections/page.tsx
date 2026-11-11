import { cookies } from 'next/headers';
import { getProducts } from '@/lib/commerce';
import { CollectionStore } from '@/components/collection-store';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'The collection' };
export default async function Collections({ searchParams }: { searchParams: Promise<{ realm?: string }> }) {
  const [params, data, jar] = await Promise.all([searchParams, getProducts(), cookies()]);
  const preferred = params.realm ?? jar.get('ad-realm')?.value;
  return <CollectionStore {...data} initialRealm={preferred === 'demons' ? 'demons' : 'angels'} />;
}
