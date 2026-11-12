import type { Metadata } from 'next';
import { PageShell } from '@/components/site/page-shell';
import { PageHead } from '@/components/editorial/page-head';
import { CREDITS } from '@/content/pages/credits';
import lookbookData from '@/content/lookbook.json';
import { hasStandIns, type LookbookFile } from '@/lib/lookbook';
import '@/styles/pages/editorial.css';

export const metadata: Metadata = CREDITS.meta;

const isExternal = (href: string) => /^https?:\/\//.test(href);
const standIns = hasStandIns((lookbookData as unknown as LookbookFile).looks);

/** Credits and licence notices. The Solar icon attribution (CC BY 4.0) stays here, as the licence requires. */
export default function CreditsPage() {
  const credits = CREDITS;
  return (
    <PageShell side="both" className="ed-page">
      <PageHead eyebrow={credits.head.eyebrow} title={credits.head.title} lead={credits.head.lead} />
      <div className="ad-container" style={{ paddingBlock: 'clamp(32px, 5vw, 72px)' }}>
        <ul className="ed-credits">
          {credits.items.filter(item => item.id !== 'images' || standIns).map(item => (
            <li key={item.id} id={item.id} className="ed-credit" data-credit={item.id}>
              <h2 className="ad-h3">{item.title}</h2>
              <div>
                {item.paragraphs.map(paragraph => <p key={paragraph}>{paragraph}</p>)}
                <div className="ed-credit-links">
                  {item.links.map(link => (
                    <a
                      key={link.href}
                      className="ad-link"
                      href={link.href}
                      {...(isExternal(link.href) ? { rel: 'noopener noreferrer', target: '_blank' } : {})}
                    >
                      {link.label} <span className="ad-arrow" aria-hidden="true">↗</span>
                    </a>
                  ))}
                </div>
              </div>
            </li>
          ))}
        </ul>
      </div>
    </PageShell>
  );
}
