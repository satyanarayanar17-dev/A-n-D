import { TokenPage } from '@/components/site/token-page';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Cancel your reminder', robots: { index: false }, referrer: 'no-referrer' as const };

export default function Page({ searchParams }: { searchParams: Promise<{ token?: string | string[] }> }) {
  return <TokenPage searchParams={searchParams} mode="unsubscribe" eyebrow="Drop reminders" title={<>Cancel your <em>reminder.</em></>} lead="Press the button and we will not email you about this drop." />;
}
