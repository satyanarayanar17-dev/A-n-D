import Link from 'next/link';
import type { ReactNode } from 'react';
import { LegalClause } from '@/components/ui/fact';
import type { PolicySectionCopy } from '@/content/pages/legal';
import { FactRows } from './fact-value';
import { PolicySection } from './policy';

/**
 * Renders a policy from its copy: plain-language paragraphs first, then any list, any fact rows
 * and any clauses that still need confirmed wording (each a visible "to be confirmed" block).
 * `extra` appends a custom block (such as the cookie table) to the section with that id.
 */
export function PolicySections({ sections, extra = {} }: { sections: readonly PolicySectionCopy[]; extra?: Readonly<Record<string, ReactNode>> }) {
  return (
    <>
      {sections.map(section => (
        <PolicySection key={section.id} id={section.id} title={section.title}>
          {section.paragraphs?.map(paragraph => <p key={paragraph}>{paragraph}</p>)}
          {section.list && (
            <ul className="ed-list">
              {section.list.map(item => <li key={item.label}><strong>{item.label}.</strong> {item.text}</li>)}
            </ul>
          )}
          {extra[section.id]}
          {section.facts && <FactRows items={section.facts} />}
          {section.clauses?.map(id => <LegalClause key={id} id={id} />)}
          {section.links && (
            <div className="ed-faq-links" style={{ marginTop: 14 }}>
              {section.links.map(link => <Link key={link.href} className="ad-link" href={link.href}>{link.label} <span className="ad-arrow" aria-hidden="true">↗</span></Link>)}
            </div>
          )}
        </PolicySection>
      ))}
    </>
  );
}
