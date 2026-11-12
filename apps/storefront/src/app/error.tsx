'use client';
import Link from 'next/link';
import { PageShell } from '@/components/site/page-shell';
import '@/styles/pages/purchase.css';

export default function ErrorPage({ reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <PageShell landmark={false}>
      <main id="main-content" className="ad-container">
        <div className="ad-empty ad-empty--bag">
          <p className="ad-eyebrow ad-eyebrow--accent">A moment of pause</p>
          <h1 className="ad-h2">We could not open<br /><em>this page.</em></h1>
          <p className="ad-muted">Please try again. If you were changing your bag, check it before repeating the change.</p>
          <div className="ad-empty-actions">
            <button type="button" className="ad-button ad-button--primary" onClick={reset}>Try again <span aria-hidden="true">↗</span></button>
            <Link className="ad-button" href="/cart">Check your bag</Link>
          </div>
        </div>
      </main>
    </PageShell>
  );
}
