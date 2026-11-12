import Link from 'next/link';
import type { ReactNode } from 'react';
import { Inline } from '@/components/editorial/inline';
import { friendlyMessage, levelName } from '@/lib/community';

/** A page section: a title (with an optional action on the right) and its content. */
export function CoSection({ id, title, lead, action, children, className = '' }: { id?: string; title: string; lead?: ReactNode; action?: ReactNode; children: ReactNode; className?: string }) {
  const heading = id ? `${id}-title` : undefined;
  return (
    <section id={id} className={`co-section ${className}`.trim()} aria-labelledby={heading}>
      <div className="co-section-head">
        <div>
          <h2 id={heading} className="ad-h2 co-h2"><Inline text={title} /></h2>
          {lead ? <p className="ad-muted co-lead">{lead}</p> : null}
        </div>
        {action}
      </div>
      {children}
    </section>
  );
}

/** A warm empty state: what is missing, why that is fine, and one thing to do about it. */
export function CoEmpty({ title, text, action }: { title: string; text: string; action?: ReactNode }) {
  return (
    <div className="co-empty" data-testid="empty-state">
      <p className="co-empty-title">{title}</p>
      <p className="ad-muted">{text}</p>
      {action}
    </div>
  );
}

/** Shown in place of a section when the community service could not be reached. Never an error code, never a blank page. */
export function CoUnavailable({ what = 'This', retryHref }: { what?: string; retryHref?: string }) {
  return (
    <div className="co-empty co-empty--quiet" role="status" data-testid="unavailable">
      <p className="co-empty-title">{what} is taking a moment.</p>
      <p className="ad-muted">{friendlyMessage('UNAVAILABLE')}</p>
      {retryHref ? <Link className="ad-button co-button--small" href={retryHref}>Try again</Link> : null}
    </div>
  );
}

/** A refusal that is not a gate (a limit, a bad filter): said plainly, in place. */
export function CoNote({ children, tone }: { children: ReactNode; tone?: 'error' }) {
  return <p className="co-note" data-tone={tone} role="status">{children}</p>;
}

/** "Insider" with a small mark; the level is public to other members only as this label. */
export function LevelBadge({ level }: { level: string }) {
  return <span className="co-level" data-level={level}>{levelName(level)}</span>;
}

/** Previous / next links for a paged list. */
export function Pager({ page, pages, hrefFor }: { page: number; pages: number; hrefFor: (page: number) => string }) {
  if (pages <= 1) return null;
  return (
    <nav className="co-pager" aria-label="Pages">
      {page > 1 ? <Link className="ad-link" href={hrefFor(page - 1)} rel="prev"><span aria-hidden="true">{'←'}</span> Newer</Link> : <span />}
      <span className="ad-muted co-small">Page {page} of {pages}</span>
      {page < pages ? <Link className="ad-link" href={hrefFor(page + 1)} rel="next">Older <span aria-hidden="true">{'→'}</span></Link> : <span />}
    </nav>
  );
}

/** A filter strip of links (all, angels, demons…): the current one is marked for assistive technology. */
export function FilterNav({ label, items }: { label: string; items: { href: string; label: string; current: boolean }[] }) {
  return (
    <nav className="co-filters" aria-label={label}>
      <ul>
        {items.map(item => <li key={item.href}><Link href={item.href} aria-current={item.current ? 'true' : undefined} scroll={false}>{item.label}</Link></li>)}
      </ul>
    </nav>
  );
}
