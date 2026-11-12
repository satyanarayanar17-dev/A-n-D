import type { Metadata } from 'next';
import Link from 'next/link';
import { pairIndex } from '@angels-demons/catalog/pairs';
import { PageShell } from '@/components/site/page-shell';
import { Section } from '@/components/ui/section';
import { PhotoSlot } from '@/components/ui/photo-slot';
import { Fact, TbcBanner } from '@/components/ui/fact';
import { PageHead } from '@/components/editorial/page-head';
import { Inline } from '@/components/editorial/inline';
import { SideCards } from '@/components/editorial/side-cards';
import { ClosingCta, Contrasts, Moments } from '@/components/editorial/blocks';
import { OUR_STORY } from '@/content/pages/our-story';
import { dropViews } from '@/lib/system-view';
import '@/styles/pages/editorial.css';

export const metadata: Metadata = OUR_STORY.meta;

export default function OurStoryPage() {
  const story = OUR_STORY;
  const drop = dropViews(pairIndex).find(item => item.slug === story.pairs.exampleDrop);
  return (
    <PageShell side="both" className="ed-page">
      <PageHead eyebrow={story.head.eyebrow} title={story.head.title} lead={story.head.lead}>
        <div className="ed-banner-wrap"><TbcBanner ids={['founder.name', 'founder.portrait']}>{story.banner}</TbcBanner></div>
      </PageHead>

      <Section id="how-it-began" eyebrow={story.founder.eyebrow} title={<Inline text={story.founder.title} />}>
        <div className="ed-split">
          <PhotoSlot ratio="4/5" alt={story.founder.portraitAlt} label={story.founder.portraitLabel} />
          <div className="ed-note-from">
            <div className="ed-note-body">
              {story.founder.paragraphs.map(paragraph => <p key={paragraph}>{paragraph}</p>)}
            </div>
            <p className="ed-byline">
              <span className="ed-byline-dash" aria-hidden="true" />
              <Fact id="founder.name" />
            </p>
          </div>
        </div>
      </Section>

      <Section id="both-are-you" eyebrow={story.meaning.eyebrow} title={<Inline text={story.meaning.title} />}>
        <div className="ed-split ed-split--text-first ed-split--center">
          <div className="ed-prose ed-prose--large">
            {story.meaning.paragraphs.map(paragraph => <p key={paragraph}>{paragraph}</p>)}
          </div>
          <Contrasts items={story.meaning.contrasts} label={story.meaning.contrastsLabel} />
        </div>
      </Section>

      <Section id="the-two-sides" eyebrow={story.sides.eyebrow} title={<Inline text={story.sides.title} />} lead={story.sides.lead}>
        <SideCards />
        <p className="ed-small" style={{ marginTop: 22 }}>{story.sides.note}</p>
      </Section>

      <Section id="why-pairs" eyebrow={story.pairs.eyebrow} title={<Inline text={story.pairs.title} />}>
        <div className="ed-split ed-split--even">
          <div className="ed-prose">
            {story.pairs.paragraphs.map(paragraph => <p key={paragraph}>{paragraph}</p>)}
            <p style={{ marginTop: 22 }}>
              <Link className="ad-link" href={story.pairs.cta.href}>{story.pairs.cta.label} <span className="ad-arrow" aria-hidden="true">↗</span></Link>
            </p>
          </div>
          {drop && (
            <div className="ed-stack" role="group" aria-label={`${drop.numberLabel}, ${drop.name}`}>
              <p className="ad-eyebrow ad-eyebrow--accent">{`${drop.numberLabel} · ${drop.name}`}</p>
              <ul className="ed-lines">
                <li><span className="ad-eyebrow">Angels</span><strong>{drop.angelLine}</strong></li>
                <li><span className="ad-eyebrow">Demons</span><strong>{drop.demonLine}</strong></li>
              </ul>
              <p className="ed-small">{drop.idea}</p>
            </div>
          )}
        </div>
      </Section>

      <Section id="a-larger-world" eyebrow={story.world.eyebrow} title={<Inline text={story.world.title} />}>
        <div className="ed-split ed-split--text-first ed-split--center">
          <div className="ed-prose ed-prose--large">
            {story.world.paragraphs.map(paragraph => <p key={paragraph}>{paragraph}</p>)}
            <p style={{ marginTop: 22 }}>
              <Link className="ad-link" href={story.world.cta.href}>{story.world.cta.label} <span className="ad-arrow" aria-hidden="true">↗</span></Link>
            </p>
          </div>
          <Moments items={story.world.moments} label={story.world.momentsLabel} />
        </div>
      </Section>

      <Section className="ed-closing">
        <ClosingCta line={story.closing.line} lead={story.closing.lead} actions={story.closing.actions} />
      </Section>
    </PageShell>
  );
}
