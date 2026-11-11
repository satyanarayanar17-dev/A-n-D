import { ViewTransition, type ReactNode } from 'react';
import type { Side } from '@/lib/side';
import { SideSurface } from './side-surface';
import { SideAtmosphere } from './side-atmosphere';
import { SiteHeader, type Chrome } from './site-header';
import { SiteFooter } from './site-footer';

const crossfade = { 'side-to-angels': 'ad-side-fade', 'side-to-demons': 'ad-side-fade', default: 'none' } as const;

/**
 * Every page's frame: themed surface, atmosphere, header, main landmark and footer.
 * The side-change crossfade lives here (inside each page, not in a layout) so it plays when
 * navigation moves between pages of different sides.
 */
export function PageShell({ side = 'both', chrome = 'full', counterpartHref, variant, notice, className, landmark = true, children }: {
  side?: Side;
  chrome?: Chrome;
  counterpartHref?: string | null;
  variant?: 'overlay';
  notice?: ReactNode;
  className?: string;
  /** Pages that render their own <main id="main-content"> pass false. */
  landmark?: boolean;
  children: ReactNode;
}) {
  return (
    <ViewTransition enter={crossfade} exit={crossfade} default="none">
      <SideSurface side={side} className={className}>
        <SideAtmosphere side={side} />
        <SiteHeader side={side} chrome={chrome} counterpartHref={counterpartHref} variant={variant} />
        {notice}
        {landmark ? <main id="main-content" className="ad-main">{children}</main> : <div className="ad-main">{children}</div>}
        <SiteFooter chrome={chrome} />
      </SideSurface>
    </ViewTransition>
  );
}
