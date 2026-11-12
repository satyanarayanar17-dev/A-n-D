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
import { SHIPPING } from '@/content/pages/help';
import '@/styles/pages/editorial.css';

export const metadata: Metadata = SHIPPING.meta;

export default function ShippingPage() {
  const page = SHIPPING;
  return (
    <PageShell side="both" className="ed-page">
      <PageHead eyebrow={page.head.eyebrow} title={page.head.title} lead={page.head.lead}>
        <HelpNav current="shipping" />
        <div className="ed-banner-wrap">
          <TbcBanner ids={[...page.glance.items.map(item => item.id), ...page.trouble.facts.map(item => item.id)]}>{page.banner}</TbcBanner>
        </div>
      </PageHead>

      <Section id="at-a-glance" eyebrow={page.glance.eyebrow} title={<Inline text={page.glance.title} />}>
        <FactRows items={page.glance.items} />
      </Section>

      <Section id="how-delivery-works" eyebrow={page.how.eyebrow} title={<Inline text={page.how.title} />}>
        <div className="ed-stack" style={{ gap: 28 }}>
          <Steps items={page.how.steps} />
          <div className="ed-faq-links">
            {page.how.links.map(link => <Link key={link.href} className="ad-link" href={link.href}>{link.label} <span className="ad-arrow" aria-hidden="true">↗</span></Link>)}
          </div>
        </div>
      </Section>

      <Section id="if-something-is-wrong" eyebrow={page.trouble.eyebrow} title={<Inline text={page.trouble.title} />}>
        <div className="ed-stack" style={{ gap: 24 }}>
          <p className="ed-prose">{page.trouble.text}</p>
          <FactRows items={page.trouble.facts} />
          <div className="ed-faq-links">
            {page.trouble.links.map(link => <Link key={link.href} className="ad-link" href={link.href}>{link.label} <span className="ad-arrow" aria-hidden="true">↗</span></Link>)}
          </div>
        </div>
      </Section>
    </PageShell>
  );
}
