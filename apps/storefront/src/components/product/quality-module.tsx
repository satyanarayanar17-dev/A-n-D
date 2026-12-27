import { QUALITY_NOTE, qualityItems } from '@/content/quality';

/** Quality told through how it is made. Every item stays marked as planned until samples have been worn and tested. */
export function QualityModule() {
  return (
    <>
      <h2 id="quality-title" className="ad-h2">Built to be reached for <em>again.</em></h2>
      <dl className="hs-quality">
        {qualityItems.map(item => (
          <div key={item.id} data-status={item.status}>
            <dt>{item.title} <span className={`ad-chip ${item.status === 'planned' ? 'ad-chip--planned' : ''}`}>{item.status === 'planned' ? 'Planned' : 'Confirmed'}</span></dt>
            <dd>{item.detail}</dd>
          </div>
        ))}
      </dl>
      <p className="hs-muted">{QUALITY_NOTE}</p>
    </>
  );
}
