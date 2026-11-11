import { getProducts } from '@/lib/commerce';
import { Wardrobe } from '@/components/wardrobe';
import { cookies } from 'next/headers';

export const dynamic = 'force-dynamic';

export default async function Home({ searchParams }: { searchParams: Promise<{ realm?: string }> }) {
  const [params, data, jar] = await Promise.all([searchParams, getProducts(), cookies()]);
  const preferred = params.realm ?? jar.get('ad-realm')?.value;
  return <Wardrobe products={data.products} online={data.online} limited={data.limited} initialRealm={preferred === 'demons' ? 'demons' : 'angels'} />;
}
