import type { ReactNode } from 'react';

/** A page section with an optional eyebrow, title and lead, on the shared grid. */
export function Section({ id, eyebrow, title, lead, children, className = '' }: {
  id?: string;
  eyebrow?: string;
  title?: ReactNode;
  lead?: ReactNode;
  children?: ReactNode;
  className?: string;
}) {
  return (
    <section id={id} className={`ad-section ${className}`.trim()}>
      <div className="ad-container">
        {(eyebrow || title || lead) && (
          <header className="ad-stack" style={{ marginBottom: 'clamp(28px, 4vw, 56px)' }}>
            {eyebrow && <p className="ad-eyebrow ad-eyebrow--accent">{eyebrow}</p>}
            {title && <h2 className="ad-h2">{title}</h2>}
            {lead && <p className="ad-lead">{lead}</p>}
          </header>
        )}
        {children}
      </div>
    </section>
  );
}
