import type { ReactNode } from 'react';

/** A long policy: a contents list beside the sections. On small screens the contents become a scrolling row. */
export function PolicyLayout({ toc, children }: { toc: readonly { id: string; title: string }[]; children: ReactNode }) {
  return (
    <div className="ad-container">
      <div className="ed-legal">
        <nav className="ed-toc" aria-label="On this page">
          <p className="ad-eyebrow ed-toc-title">On this page</p>
          {toc.map(item => <a key={item.id} href={`#${item.id}`}>{item.title}</a>)}
        </nav>
        <div className="ed-policy">{children}</div>
      </div>
    </div>
  );
}

export function PolicySection({ id, title, children }: { id: string; title: string; children: ReactNode }) {
  return (
    <section id={id} className="ed-policy-section" aria-labelledby={`${id}-title`}>
      <h2 id={`${id}-title`}>{title}</h2>
      {children}
    </section>
  );
}
