import type { ReactNode } from 'react';
import { InHouse } from '@/house/scene';
import type { Side } from '@/lib/side';
import { SideSurface } from './side-surface';
import { SiteHeader, type Chrome } from './site-header';
import { SiteFooter } from './site-footer';

/**
 * Every page's frame: themed surface, header, main landmark and footer, over the house. `scene` pages are laid out
 * around what stands in the room; every other page is read, so the room steps back behind it.
 * Moving between pages is a walk through the house (src/house), which is why nothing crossfades here.
 */
export function PageShell({ side = 'both', chrome = 'full', counterpartHref, notice, className, landmark = true, scene = false, children }: {
  side?: Side;
  chrome?: Chrome;
  counterpartHref?: string | null;
  notice?: ReactNode;
  className?: string;
  /** Pages that render their own <main id="main-content"> pass false. */
  landmark?: boolean;
  scene?: boolean;
  children: ReactNode;
}) {
  return (
    <SideSurface side={side} scene={scene} className={className}>
      <InHouse place={side === 'both' ? 'hall' : side} quiet={!scene} />
      <SiteHeader side={side} chrome={chrome} counterpartHref={counterpartHref} />
      {notice}
      {landmark ? <main id="main-content" className="ad-main">{children}</main> : <div className="ad-main">{children}</div>}
      <SiteFooter chrome={chrome} />
    </SideSurface>
  );
}
