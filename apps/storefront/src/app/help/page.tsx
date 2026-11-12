import type { Metadata } from 'next';
import Link from 'next/link';
import { PageShell } from '@/components/site/page-shell';
import { Section } from '@/components/ui/section';
import { PageHead } from '@/components/editorial/page-head';
import { Inline } from '@/components/editorial/inline';
import { HelpNav } from '@/components/editorial/help-nav';
import { HelpAnchorForwarder } from '@/components/editorial/hash-forwarder';
import { FactRows } from '@/components/editorial/fact-value';
import { HELP_HUB } from '@/content/pages/help';
import '@/styles/pages/editorial.css';

export const metadata: Metadata = HELP_HUB.meta;

/** The help hub. Old /help#sizing style bookmarks are forwarded to the page that now holds them. */
export default function HelpPage() {
  const hub = HELP_HUB;
  return (
    <PageShell side="both" className="ed-page">
      <HelpAnchorForwarder />
      <PageHead eyebrow={hub.head.eyebrow} title={hub.head.title} lead={hub.head.lead}>
        <HelpNav current="overview" />
      </PageHead>

      <Section id="topics" eyebrow="Topics" title={<Inline text="Find *an answer.*" />}>
        <ul className="ed-cards">
          {hub.topics.map(topic => (
            <li key={topic.href}>
              <Link className="ed-card" href={topic.href}>
                <h3>{topic.title}</h3>
                <p>{topic.text}</p>
                <span className="ed-card-go">Open <span aria-hidden="true">↗</span></span>
              </Link>
            </li>
          ))}
        </ul>
      </Section>

      <Section id="contact" eyebrow={hub.contact.eyebrow} title={<Inline text={hub.contact.title} />} lead={hub.contact.lead}>
        <FactRows items={hub.contact.facts} />
      </Section>

      <Section id="policies" eyebrow={hub.policies.eyebrow} title={<Inline text={hub.policies.title} />}>
        <ul className="ed-anchors" style={{ marginTop: 0 }}>
          {hub.policies.links.map(link => (
            <li key={link.href}><Link className="ad-link" href={link.href}>{link.label} <span className="ad-arrow" aria-hidden="true">↗</span></Link></li>
          ))}
        </ul>
      </Section>
    </PageShell>
  );
}
