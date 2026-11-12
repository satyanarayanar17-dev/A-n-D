import type { Metadata } from 'next';
import Link from 'next/link';
import { Fact, TbcBanner } from '@/components/ui/fact';
import { Inline } from '@/components/editorial/inline';
import { CommunityPage } from '@/components/after-hours/community-page';
import { ConductSummary } from '@/components/after-hours/conduct';
import { Teaser } from '@/components/after-hours/teaser';
import { AFTER_HOURS } from '@/content/pages/after-hours';
import { THE_SYSTEM } from '@/content/pages/the-system';
import { getCommunity, getTeaser } from '@/lib/after-hours';
import { GATE_COPY, isGateReason, visitorCta, type Cta } from '@/lib/community';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: AFTER_HOURS.meta.title, description: AFTER_HOURS.meta.description };

function Actions({ cta }: { cta: Cta }) {
  return (
    <>
      {cta.primary ? <Link className="ad-button ad-button--primary" href={cta.primary.href}>{cta.primary.label} <span aria-hidden="true">↗</span></Link> : null}
      {cta.secondary ? <Link className="ad-button" href={cta.secondary.href}>{cta.secondary.label}</Link> : null}
    </>
  );
}

export default async function AfterHoursPage({ searchParams }: { searchParams: Promise<{ gate?: string | string[] }> }) {
  const params = await searchParams;
  const [community, teaser] = await Promise.all([getCommunity(), getTeaser()]);
  const viewer = community.kind === 'member' ? 'member' : community.reason;
  const cta = visitorCta(viewer);
  const gate = Array.isArray(params.gate) ? params.gate[0] : params.gate;
  const sent = isGateReason(gate) && gate !== 'signin' ? GATE_COPY[gate] : null;
  const page = AFTER_HOURS;

  return (
    <CommunityPage
      eyebrow={page.head.eyebrow}
      title={page.head.title}
      lead={page.head.lead}
      actions={<Actions cta={cta} />}
      banner={sent ? (
        <aside className="co-gate" role="status" data-testid="gate-notice" data-gate={gate}>
          <p className="ad-eyebrow ad-eyebrow--accent">{sent.eyebrow}</p>
          <p className="co-gate-title"><Inline text={sent.title} /></p>
          <p className="ad-muted">{sent.text}</p>
        </aside>
      ) : null}
    >
      <section className="co-section" id="inside" aria-labelledby="inside-title">
        <div className="co-section-head">
          <div>
            <p className="ad-eyebrow ad-eyebrow--accent">{page.inside.eyebrow}</p>
            <h2 id="inside-title" className="ad-h2 co-h2"><Inline text={page.inside.title} /></h2>
          </div>
        </div>
        <ul className="co-features" aria-label="What happens in After Hours">
          {page.inside.items.map(item => (
            <li key={item.title} className="co-feature">
              <h3 className="co-feature-title">{item.title}</h3>
              <p className="ad-muted">{item.text}</p>
            </li>
          ))}
        </ul>
        <p className="co-aside">{page.inside.challenge}</p>
      </section>

      <section className="co-section" id="levels" aria-labelledby="levels-title">
        <div className="co-section-head">
          <div>
            <h2 id="levels-title" className="ad-h2 co-h2"><Inline text={page.levels.title} /></h2>
            <p className="ad-muted co-lead">{page.levels.lead}</p>
          </div>
        </div>
        <ol className="co-levels" aria-label="Community levels">
          {THE_SYSTEM.afterHours.levels.map(level => (
            <li key={level.name} className="co-level-card">
              <h3 className="co-level-name">{level.name}</h3>
              <p className="ad-muted">{level.text}</p>
            </li>
          ))}
        </ol>
      </section>

      <section className="co-section" id="how-you-get-in" aria-labelledby="how-title">
        <div className="co-section-head">
          <div>
            <p className="ad-eyebrow ad-eyebrow--accent">{page.how.eyebrow}</p>
            <h2 id="how-title" className="ad-h2 co-h2"><Inline text={page.how.title} /></h2>
            <p className="ad-muted co-lead">{page.how.lead}</p>
          </div>
        </div>
        <ol className="co-steps">
          {page.how.steps.map(step => <li key={step.title}><strong>{step.title}</strong><span className="ad-muted">{step.text}</span></li>)}
        </ol>
        <aside className="co-aside co-aside--note" role="note">
          <strong>{page.how.earlyAccess.title}</strong>
          <p>{page.how.earlyAccess.text} <Fact id="launch.earlyAccess" /></p>
        </aside>
      </section>

      <section className="co-section" id="live" aria-labelledby="live-title">
        <div className="co-section-head">
          <div>
            <p className="ad-eyebrow ad-eyebrow--accent">{page.live.eyebrow}</p>
            <h2 id="live-title" className="ad-h2 co-h2"><Inline text={page.live.title} /></h2>
            <p className="ad-muted co-lead">{page.live.lead}</p>
          </div>
        </div>
        <Teaser result={teaser} copy={page.live} member={community.kind === 'member'} />
      </section>

      <section className="co-section" id="conduct" aria-labelledby="conduct-title">
        <div className="co-section-head">
          <div>
            <p className="ad-eyebrow ad-eyebrow--accent">{page.conduct.eyebrow}</p>
            <h2 id="conduct-title" className="ad-h2 co-h2"><Inline text={page.conduct.title} /></h2>
            <p className="ad-muted co-lead">{page.conduct.lead}</p>
          </div>
        </div>
        <TbcBanner ids={['community.minAge', 'community.conductVersion']}>{page.conduct.banner}</TbcBanner>
        <ConductSummary heading={false} />
      </section>

      <section className="co-section co-section--closing" aria-labelledby="closing-title">
        <div className="co-cta">
          <h2 id="closing-title" className="co-cta-line"><Inline text={page.closing.line} /></h2>
          <p className="ad-lead">{page.closing.lead}</p>
          <div className="co-actions co-actions--center">
            <Link className="ad-button ad-button--primary" href="/angels">Enter Angels <span aria-hidden="true">↗</span></Link>
            <Link className="ad-button ad-button--primary" href="/demons">Enter Demons <span aria-hidden="true">↗</span></Link>
          </div>
        </div>
      </section>
    </CommunityPage>
  );
}
