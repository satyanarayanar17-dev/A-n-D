import type { Metadata } from 'next';
import Link from 'next/link';
import { PageShell } from '@/components/site/page-shell';
import { Section } from '@/components/ui/section';
import { TbcBanner } from '@/components/ui/fact';
import { PageHead } from '@/components/editorial/page-head';
import { Inline } from '@/components/editorial/inline';
import { HelpNav } from '@/components/editorial/help-nav';
import { FactRows } from '@/components/editorial/fact-value';
import { Steps } from '@/components/editorial/blocks';
import { RETURNS } from '@/content/pages/help';
import '@/styles/pages/editorial.css';

export const metadata: Metadata = RETURNS.meta;

export default function ReturnsPage() {
  const page = RETURNS;
  return (
    <PageShell side="both" className="ed-page">
      <PageHead eyebrow={page.head.eyebrow} title={page.head.title} lead={page.head.lead}>
        <HelpNav current="returns" />
        <div className="ed-banner-wrap">
          <TbcBanner ids={[...page.glance.items.map(item => item.id), ...page.help.facts.map(item => item.id)]}>{page.banner}</TbcBanner>
        </div>
      </PageHead>

      <Section id="at-a-glance" eyebrow={page.glance.eyebrow} title={<Inline text={page.glance.title} />}>
        <FactRows items={page.glance.items} />
      </Section>

      <Section id="how-a-return-works" eyebrow={page.how.eyebrow} title={<Inline text={page.how.title} />}>
        <div className="ed-stack" style={{ gap: 28 }}>
          <Steps items={page.how.steps} />
          <div className="ed-faq-links">
            {page.how.links.map(link => <Link key={link.href} className="ad-link" href={link.href}>{link.label} <span className="ad-arrow" aria-hidden="true">↗</span></Link>)}
          </div>
        </div>
      </Section>

      <Section id="not-sure" eyebrow={page.help.eyebrow} title={<Inline text={page.help.title} />}>
        <div className="ed-stack" style={{ gap: 24 }}>
          <p className="ed-prose">{page.help.text}</p>
          <FactRows items={page.help.facts} />
          <div className="ed-faq-links">
            {page.help.links.map(link => <Link key={link.href} className="ad-link" href={link.href}>{link.label} <span className="ad-arrow" aria-hidden="true">↗</span></Link>)}
          </div>
        </div>
      </Section>
    </PageShell>
  );
}
