import { TokenPage } from '@/components/site/token-page';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Confirm your subscription', robots: { index: false }, referrer: 'no-referrer' as const };

export default function Page({ searchParams }: { searchParams: Promise<{ token?: string | string[] }> }) {
  return <TokenPage searchParams={searchParams} mode="confirm" eyebrow="One last step" title={<>Confirm your <em>subscription.</em></>} lead="Press the button to finish signing up. Nothing is sent until you do." />;
}
