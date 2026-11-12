import Link from 'next/link';
import { PageShell } from '@/components/site/page-shell';
import { BrandMark } from '@/components/brand/brand-mark';
import '@/styles/pages/purchase.css';

export default function NotFound() {
  return (
    <PageShell landmark={false}>
      <main id="main-content" className="ad-container">
        <div className="ad-empty ad-empty--bag">
          <BrandMark className="ad-empty-emblem" />
          <p className="ad-eyebrow ad-eyebrow--accent">Page not found</p>
          <h1 className="ad-h2">This piece of the story<br /><em>is missing.</em></h1>
          <p className="ad-muted">The page may have moved, or the link may be wrong.</p>
          <div className="ad-empty-actions">
            <Link className="ad-button ad-button--primary" href="/">Return to the wardrobe <span aria-hidden="true">↗</span></Link>
            <Link className="ad-button" href="/shop">Shop all</Link>
          </div>
        </div>
      </main>
    </PageShell>
  );
}
