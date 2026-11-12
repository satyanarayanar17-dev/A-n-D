import type { Metadata } from 'next';
import Link from 'next/link';
import { pairIndex } from '@angels-demons/catalog/pairs';
import { PageShell } from '@/components/site/page-shell';
import { Section } from '@/components/ui/section';
import { Fact } from '@/components/ui/fact';
import { PageHead } from '@/components/editorial/page-head';
import { Inline } from '@/components/editorial/inline';
import { SideCards } from '@/components/editorial/side-cards';
import { PairExample } from '@/components/editorial/pair-example';
import { DropList } from '@/components/editorial/drop-list';
import { AnchorNav, ClosingCta, Tags } from '@/components/editorial/blocks';
import { THE_SYSTEM } from '@/content/pages/the-system';
import { dropViews, pairView } from '@/lib/system-view';
import '@/styles/pages/editorial.css';

export const metadata: Metadata = THE_SYSTEM.meta;

export default function TheSystemPage() {
  const system = THE_SYSTEM;
  const drops = dropViews(pairIndex);
  const example = pairView(pairIndex, system.pairs.example);
  const half = pairView(pairIndex, system.pairs.half.example);
  return (
    <PageShell side="both" className="ed-page">
      <PageHead eyebrow={system.head.eyebrow} title={system.head.title} lead={system.head.lead}>
        <AnchorNav label="The four parts of the system" items={system.parts} />
      </PageHead>

      <Section id="sides" eyebrow={system.sides.eyebrow} title={<Inline text={system.sides.title} />} lead={system.sides.lead}>
        <SideCards compact idPrefix="system-side" />
        {system.sides.paragraphs.map(paragraph => <p key={paragraph} className="ed-small" style={{ marginTop: 22 }}>{paragraph}</p>)}
      </Section>

      <Section id="pairs" eyebrow={system.pairs.eyebrow} title={<Inline text={system.pairs.title} />} lead={system.pairs.lead}>
        <div className="ed-stack" style={{ gap: 28 }}>
          <div className="ed-prose">
            {system.pairs.paragraphs.map(paragraph => <p key={paragraph}>{paragraph}</p>)}
          </div>
          {example && (
            <div>
              <PairExample pair={example} />
              <p className="ed-pair-caption">{system.pairs.exampleCaption} <strong>{example.idea}</strong></p>
            </div>
          )}
          {half && (
            <div>
              <h3 className="ad-h3" style={{ marginBottom: 12 }}>{system.pairs.half.title}</h3>
              <p className="ed-small" style={{ marginBottom: 18 }}>{system.pairs.half.text}</p>
              <PairExample pair={half} />
            </div>
          )}
        </div>
      </Section>

      <Section id="drops" eyebrow={system.drops.eyebrow} title={<Inline text={system.drops.title} />} lead={system.drops.lead}>
        <DropList drops={drops} />
        <p className="ed-small" style={{ marginTop: 26 }}>
          {system.drops.closing} <Fact id="nextDrop.announcement" />
        </p>
      </Section>

      <Section id="after-hours" eyebrow={system.afterHours.eyebrow} title={<Inline text={system.afterHours.title} />} lead={system.afterHours.lead}>
        <div className="ed-stack" style={{ gap: 40 }}>
          <ul className="ed-cards ed-cards--four" aria-label="What happens in After Hours">
            {system.afterHours.activities.map(activity => (
              <li key={activity.title}>
                <div className="ed-card" style={{ minHeight: 0 }}>
                  <h3>{activity.title}</h3>
                  <p style={{ maxWidth: 'none' }}>{activity.text}</p>
                </div>
              </li>
            ))}
          </ul>
          <div className="ed-stack">
            <Tags items={system.afterHours.experiences} label="Experiences" />
            <p className="ed-small">{system.afterHours.challenge}</p>
          </div>
          <div className="ed-stack">
            <h3 className="ad-h3">{system.afterHours.levelsTitle}</h3>
            <p className="ed-small">{system.afterHours.levelsLead}</p>
            <ol className="ed-levels" aria-label="Community levels">
              {system.afterHours.levels.map(level => (
                <li key={level.name} className="ed-level">
                  <h4 className="ed-level-name">{level.name}</h4>
                  <p>{level.text}</p>
                </li>
              ))}
            </ol>
          </div>
          <div className="ed-note" role="note">
            <strong>{system.afterHours.earlyAccess.title}</strong>
            <p>{system.afterHours.earlyAccess.text} <Fact id="launch.earlyAccess" /> <Fact id="community.minAge" /></p>
          </div>
          <p>
            <Link className="ad-link" href={system.afterHours.cta.href}>{system.afterHours.cta.label} <span className="ad-arrow" aria-hidden="true">↗</span></Link>
          </p>
        </div>
      </Section>

      <Section className="ed-closing">
        <ClosingCta line={system.closing.line} lead={system.closing.lead} actions={system.closing.actions} />
      </Section>
    </PageShell>
  );
}
