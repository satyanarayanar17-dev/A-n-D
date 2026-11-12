import type { ReactNode } from 'react';
import { PageShell } from '@/components/site/page-shell';
import { Inline } from '@/components/editorial/inline';
import { MemberNav, type MemberSection } from './member-nav';
import '@/styles/pages/purchase.css';
import '@/styles/pages/community.css';

/**
 * The frame of every After Hours page: neutral side, one page head (eyebrow, the one h1, a lead, actions) and a body.
 * Members' pages add the section navigation. Titles take *emphasis* markers like the rest of the site's copy.
 */
export function CommunityPage({ eyebrow, title, rawTitle = false, lead, actions, banner, section, who, className = '', children }: {
  eyebrow: string;
  title: string;
  /** The title is someone's own words (a thread title): show it exactly, with no *emphasis* markers. */
  rawTitle?: boolean;
  lead?: ReactNode;
  actions?: ReactNode;
  banner?: ReactNode;
  /** Set on members' pages: shows the section navigation with this section current. */
  section?: MemberSection;
  /** The signed-in member, shown quietly beside the eyebrow. */
  who?: ReactNode;
  className?: string;
  children: ReactNode;
}) {
  return (
    <PageShell side="both" className={`co-page ${className}`.trim()}>
      <header className="ad-page-head co-head">
        <div className="ad-container">
          <div className="co-head-top">
            <p className="ad-eyebrow ad-eyebrow--accent">{eyebrow}</p>
            {who ? <p className="co-who">{who}</p> : null}
          </div>
          <h1 className="ad-h1">{rawTitle ? title : <Inline text={title} />}</h1>
          {lead ? <p className="ad-lead">{lead}</p> : null}
          {actions ? <div className="co-actions">{actions}</div> : null}
          {banner}
          {section ? <MemberNav current={section} /> : null}
        </div>
      </header>
      <div className="ad-container co-body">{children}</div>
    </PageShell>
  );
}
