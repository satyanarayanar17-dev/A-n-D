import { TokenPage } from '@/components/site/token-page';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Unsubscribe', robots: { index: false }, referrer: 'no-referrer' as const };

export default function Page({ searchParams }: { searchParams: Promise<{ token?: string | string[] }> }) {
  return <TokenPage searchParams={searchParams} mode="unsubscribe" eyebrow="Newsletter" title={<>Unsubscribe from <em>the newsletter.</em></>} lead="Press the button and we will stop emailing you the A&D newsletter." />;
}
