import type { Metadata } from 'next';
import Link from 'next/link';
import { PageShell } from '@/components/site/page-shell';
import { TrackForm } from '@/components/order/track-form';
import { validOrderCode } from '@/lib/receipt';
import '@/styles/pages/purchase.css';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Track an order', description: 'Look up an order with its number and the email address it was placed with.', robots: { index: false } };

export default async function TrackPage({ searchParams }: { searchParams: Promise<{ code?: string | string[] }> }) {
  const { code } = await searchParams;
  return (
    <PageShell side="both">
      <div className="ad-container ad-track">
        <header className="ad-page-head">
          <p className="ad-eyebrow ad-eyebrow--accent">After you order</p>
          <h1 className="ad-h1">Track an <em>order.</em></h1>
          <p className="ad-lead">Enter your order number and the email address you used at checkout. No account needed.</p>
        </header>
        <div className="ad-track-body">
          <TrackForm initialCode={typeof code === 'string' && validOrderCode(code) ? code : ''} />
          <p className="ad-muted">Have an account? <Link className="ad-text-link" href="/account">Sign in</Link> to see every order in one place.</p>
        </div>
      </div>
    </PageShell>
  );
}
