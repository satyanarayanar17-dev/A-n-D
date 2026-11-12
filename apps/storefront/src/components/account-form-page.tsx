import type { ReactNode } from 'react';
import { PageShell } from '@/components/site/page-shell';
import '@/styles/pages/purchase.css';
import '@/styles/pages/account.css';

/** The frame of a single-form account page (forgot and reset password): one heading, one form, a way back. */
export function AccountFormPage({ eyebrow, title, lead, children, footer }: { eyebrow: string; title: ReactNode; lead?: string; children: ReactNode; footer?: ReactNode }) {
  return (
    <PageShell side="both" landmark={false}>
      <main id="main-content" className="ad-container ad-acct ad-track">
        <header className="ad-page-head">
          <p className="ad-eyebrow ad-eyebrow--accent">{eyebrow}</p>
          <h1 className="ad-h1">{title}</h1>
          {lead && <p className="ad-lead">{lead}</p>}
        </header>
        <div className="ad-track-body">
          {children}
          {footer && <div className="ad-acct-links">{footer}</div>}
        </div>
      </main>
    </PageShell>
  );
}
