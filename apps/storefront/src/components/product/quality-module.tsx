import { QUALITY_NOTE, qualityItems } from '@/content/quality';

/** Quality communicated through construction detail instead of the word "premium". Every item is shown as planned until validated. */
export function QualityModule() {
  return (
    <section className="ad-section" aria-labelledby="quality-title">
      <div className="ad-container">
        <header className="ad-stack" style={{ marginBottom: 'clamp(24px, 3.5vw, 48px)' }}>
          <p className="ad-eyebrow ad-eyebrow--accent">How it is made</p>
          <h2 id="quality-title" className="ad-h2">Built to be reached for <em>again.</em></h2>
          <p className="ad-lead">We care how it feels the first time you pull it on, and a month later. Here is the direction, in detail.</p>
        </header>
        <dl className="ad-quality">
          {qualityItems.map(item => (
            <div className="ad-quality-item" key={item.id} data-status={item.status}>
              <dt>{item.title} <span className={`ad-chip ${item.status === 'planned' ? 'ad-chip--planned' : ''}`}>{item.status === 'planned' ? 'Planned' : 'Confirmed'}</span></dt>
              <dd>{item.detail}</dd>
            </div>
          ))}
        </dl>
        <p className="ad-banner" role="note" style={{ marginTop: 28 }}><span className="ad-chip">After sample testing</span><span>{QUALITY_NOTE}</span></p>
      </div>
    </section>
  );
}
