import type { ReactNode } from 'react';
import { PageShell } from './page-shell';
import { TokenAction } from './token-action';
import '@/styles/pages/purchase.css';

/** Shell for the pages behind emailed confirm and unsubscribe links. */
export async function TokenPage({ searchParams, eyebrow, title, lead, mode }: { searchParams: Promise<{ token?: string | string[] }>; eyebrow: string; title: ReactNode; lead: string; mode: 'confirm' | 'unsubscribe' }) {
  const { token } = await searchParams;
  const given = typeof token === 'string' && token.length <= 400 && /^[A-Za-z0-9._~-]+$/.test(token) ? token : '';
  return (
    <PageShell side="both">
      <div className="ad-container ad-track">
        <header className="ad-page-head">
          <p className="ad-eyebrow ad-eyebrow--accent">{eyebrow}</p>
          <h1 className="ad-h1">{title}</h1>
          <p className="ad-lead">{lead}</p>
        </header>
        <div className="ad-track-body"><TokenAction mode={mode} token={given} /></div>
      </div>
    </PageShell>
  );
}
