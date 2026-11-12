import type { ReactNode } from 'react';
import { Inline } from './inline';

/**
 * The top of every editorial page: eyebrow, the one h1, a lead line and any extra controls
 * (anchor links, a sub-navigation, a notice). Uses the shared .ad-page-head block.
 */
export function PageHead({ eyebrow, title, lead, children }: { eyebrow?: string; title: string; lead?: string; children?: ReactNode }) {
  return (
    <header className="ad-page-head ed-head">
      <div className="ad-container">
        {eyebrow && <p className="ad-eyebrow ad-eyebrow--accent">{eyebrow}</p>}
        <h1 className="ad-h1"><Inline text={title} /></h1>
        {lead && <p className="ad-lead"><Inline text={lead} /></p>}
        {children}
      </div>
    </header>
  );
}
