import Link from 'next/link';
import type { FaqGroup } from '@/content/pages/faqs';
import { FactRows } from './fact-value';

/**
 * Questions as native disclosure elements: keyboard and screen-reader friendly with no script, and
 * every answer stays in the page for search and for people who print it. A group is one h2.
 */
export function FaqList({ groups }: { groups: readonly FaqGroup[] }) {
  return (
    <>
      {groups.map(group => (
        <section key={group.id} id={group.id} className="ed-faq-group" aria-labelledby={`${group.id}-title`}>
          <h2 id={`${group.id}-title`} className="ad-h3" style={{ marginBottom: 18 }}>{group.title}</h2>
          <div className="ed-faq">
            {group.items.map(item => (
              <details key={item.id} id={item.id}>
                <summary>{item.question}</summary>
                <div className="ed-faq-body">
                  {item.answer.map(paragraph => <p key={paragraph}>{paragraph}</p>)}
                  {item.facts && <FactRows items={item.facts} />}
                  {item.links && (
                    <div className="ed-faq-links">
                      {item.links.map(link => <Link key={link.href} className="ad-link" href={link.href}>{link.label} <span className="ad-arrow" aria-hidden="true">↗</span></Link>)}
                    </div>
                  )}
                </div>
              </details>
            ))}
          </div>
        </section>
      ))}
    </>
  );
}
