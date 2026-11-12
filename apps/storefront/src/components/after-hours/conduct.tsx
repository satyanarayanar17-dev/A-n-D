import { Fact } from '@/components/ui/fact';
import { CONDUCT_POINTS } from '@/content/pages/after-hours';

/** The summary list, the eligibility rule and the conduct version. Pure content: safe on a server page and inside a form. */
export function ConductSummary({ heading = true }: { heading?: boolean }) {
  return (
    <div className="co-conduct" data-testid="conduct">
      {heading ? <h2 className="ad-h3">The Code of <em>Conduct</em></h2> : null}
      <ul className="co-points">
        {CONDUCT_POINTS.map(point => <li key={point.title}><strong>{point.title}</strong> <span className="ad-muted">{point.text}</span></li>)}
      </ul>
      <dl className="co-facts">
        <div><dt className="ad-eyebrow">Who can join</dt><dd><Fact id="community.minAge" /></dd></div>
        <div><dt className="ad-eyebrow">Code version</dt><dd><Fact id="community.conductVersion" /></dd></div>
      </dl>
    </div>
  );
}
