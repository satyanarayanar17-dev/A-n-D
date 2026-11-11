import { Fact } from '@/components/ui/fact';

/** The "NEXT DROP" step of the journey: the promise of another human theme, announced when it is confirmed. */
export function NextDrop() {
  return (
    <section className="ad-section ad-nextdrop" aria-labelledby="next-drop-title">
      <div className="ad-container ad-stack">
        <p className="ad-eyebrow ad-eyebrow--accent">Next drop</p>
        <h2 id="next-drop-title" className="ad-h2">The next human theme <em>is on its way.</em></h2>
        <p className="ad-lead"><Fact id="nextDrop.announcement" /></p>
        <p className="ad-muted">Every drop starts with one idea, asked from both sides. Members of After Hours help choose what comes next.</p>
      </div>
    </section>
  );
}
