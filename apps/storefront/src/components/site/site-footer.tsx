import Link from 'next/link';
import { BrandMark } from '@/components/brand/brand-mark';
import { BUILT_PHASE, GROUP_ORDER, GROUP_TITLES, linksByGroup } from '@/lib/site-map';
import type { Chrome } from './site-header';
import { NewsletterForm } from './newsletter-form';
import { Fact } from '@/components/ui/fact';

/** Footer: SHOP, A&D, HELP, LEGAL, social links and the newsletter. Minimal chrome keeps only the essentials. */
export function SiteFooter({ chrome = 'full' }: { chrome?: Chrome }) {
  const year = new Date().getFullYear();
  const minimalLinks = linksByGroup('help').filter(link => ['shipping', 'returns', 'track'].includes(link.id));
  if (chrome === 'minimal') {
    return (
      <footer className="ad-footer">
        <div className="ad-footer-inner">
          <div className="ad-footer-bottom" style={{ marginTop: 0, borderTop: 0, paddingTop: 0 }}>
            <span>© {year} Angels &amp; Demons</span>
            <span>{minimalLinks.map((link, index) => <span key={link.id}>{index > 0 && ' · '}<Link href={link.href}>{link.label}</Link></span>)}</span>
          </div>
        </div>
      </footer>
    );
  }
  return (
    <footer className="ad-footer">
      <div className="ad-footer-inner">
        <div className="ad-footer-top">
          <div className="ad-footer-brand">
            <BrandMark detail="lite" />
            <p className="ad-footer-line">Both are <em>you.</em></p>
            <p className="ad-footer-note">Clothing is where it starts. Two sides, one person: wear one, or both.</p>
          </div>
          {GROUP_ORDER.map(group => {
            const links = linksByGroup(group);
            if (!links.length) return null;
            return (
              <nav className="ad-footer-group" aria-label={GROUP_TITLES[group]} key={group}>
                <h2>{GROUP_TITLES[group]}</h2>
                {links.map(link => <Link key={link.id} href={link.href}>{link.label}</Link>)}
              </nav>
            );
          })}
        </div>
        {BUILT_PHASE >= 5 && (
          <div className="ad-footer-letter">
            <div>
              <h2>Stay close to <em>both sides.</em></h2>
              <p className="ad-footer-note">New drops, pairs and gatherings. Nothing else. <Fact id="social.instagram" /></p>
            </div>
            <NewsletterForm />
          </div>
        )}
        <div className="ad-footer-bottom">
          <span>© {year} Angels &amp; Demons</span>
          <a href="#top">Back to top ↑</a>
        </div>
      </div>
    </footer>
  );
}
