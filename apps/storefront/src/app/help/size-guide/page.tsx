import type { Metadata } from 'next';
import { PageShell } from '@/components/site/page-shell';
import { Section } from '@/components/ui/section';
import { TbcBanner } from '@/components/ui/fact';
import { PageHead } from '@/components/editorial/page-head';
import { Inline } from '@/components/editorial/inline';
import { HelpNav } from '@/components/editorial/help-nav';
import { SizeTable } from '@/components/editorial/size-table';
import { FactRows } from '@/components/editorial/fact-value';
import { Steps } from '@/components/editorial/blocks';
import { SIZE_GUIDE } from '@/content/pages/size-guide';
import { MATERIALS_PLAN, MATERIALS_PLAN_NOTE } from '@/content/pages/materials-plan';
import '@/styles/pages/editorial.css';

export const metadata: Metadata = {
  title: 'Size guide',
  description: 'How to measure, and how the relaxed fit of an Angels & Demons T-shirt is meant to feel. Measurements follow once samples are validated.',
};

export default function SizeGuidePage() {
  const guide = SIZE_GUIDE;
  return (
    <PageShell side="both" className="ed-page">
      <PageHead eyebrow={guide.head.eyebrow} title={guide.head.title} lead={guide.head.lead}>
        <HelpNav current="size-guide" />
        <div className="ed-banner-wrap"><TbcBanner ids={['size.chart', 'size.fit', 'care.instructions']}>{guide.banner}</TbcBanner></div>
      </PageHead>

      <Section id="sizes" eyebrow={guide.chart.eyebrow} title={<Inline text={guide.chart.title} />} lead={guide.chart.lead}>
        <SizeTable caption={guide.chart.caption} />
      </Section>

      <Section id="how-to-measure" eyebrow={guide.measure.eyebrow} title={<Inline text={guide.measure.title} />} lead={guide.measure.lead}>
        <Steps items={guide.measure.steps} />
      </Section>

      <Section id="how-it-should-feel" eyebrow={guide.feel.eyebrow} title={<Inline text={guide.feel.title} />}>
        <div className="ed-stack" style={{ gap: 28 }}>
          <div className="ed-prose ed-prose--large">
            {guide.feel.paragraphs.map(paragraph => <p key={paragraph}>{paragraph}</p>)}
          </div>
          <FactRows items={[{ id: 'size.fit' }, { id: 'care.instructions' }]} />
        </div>
      </Section>

      <Section id="planned" eyebrow={guide.planned.eyebrow} title={<Inline text={guide.planned.title} />} lead={guide.planned.lead}>
        <div className="ed-stack" style={{ gap: 22 }}>
          <ul className="ed-planned" data-planned="">
            {MATERIALS_PLAN.map(item => (
              <li key={item.id} data-plan={item.id} data-status={item.status}>
                <span className={`ad-chip${item.status === 'planned' ? ' ad-chip--planned' : ''}`}>{item.status === 'planned' ? 'Planned' : 'Confirmed'}</span>
                <span><strong style={{ fontWeight: 500 }}>{item.label}.</strong> {item.text}</span>
              </li>
            ))}
          </ul>
          <p className="ed-small">{MATERIALS_PLAN_NOTE}</p>
        </div>
      </Section>
    </PageShell>
  );
}
