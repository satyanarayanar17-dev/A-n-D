import Link from 'next/link';
import type { Product } from '@/lib/product-data';
import { dropLabel } from '@/lib/story';

/**
 * THE IDEA, then the Angel reading and the Demon reading of it. Never "good versus bad": two
 * interpretations of one human theme, side by side, with the current piece marked.
 */
export function ProductStory({ product }: { product: Product }) {
  const story = product.story;
  if (!story) return null;
  const readings = [
    { realm: 'angels' as const, label: 'Angels', line: story.angelLine, text: story.angelStory, id: story.angelId, fallback: 'The Angel side of this pair is coming.' },
    { realm: 'demons' as const, label: 'Demons', line: story.demonLine, text: story.demonStory, id: story.demonId, fallback: 'The Demon side of this pair is coming.' },
  ];
  return (
    <>
      <section className="ad-section" aria-labelledby="idea-title">
        <div className="ad-container ad-story">
          <div className="ad-stack">
            <p className="ad-eyebrow ad-eyebrow--accent">The idea</p>
            <h2 id="idea-title" className="ad-h2">{story.dropName}, <em>asked from both sides.</em></h2>
            <p className="ad-eyebrow">{dropLabel(story)} · {story.pairName}</p>
          </div>
          <div className="ad-prose">
            <p className="ad-lead">{story.dropIdea}</p>
            <p className="ad-muted">{story.pairIdea}</p>
            <p><Link className="ad-link" href={`/drops/${story.dropSlug}`}>See the whole drop <span className="ad-arrow" aria-hidden="true">↗</span></Link></p>
          </div>
        </div>
      </section>
      <section className="ad-section" aria-labelledby="readings-title">
        <div className="ad-container">
          <h2 id="readings-title" className="ad-eyebrow ad-eyebrow--accent" style={{ marginBottom: 'clamp(20px, 3vw, 36px)' }}>Two readings of one idea</h2>
          <div className="ad-readings">
            {readings.map(reading => (
              <article key={reading.realm} className="ad-reading" data-realm={reading.realm} data-current={reading.realm === product.realm || undefined}>
                <p className="ad-eyebrow">{reading.label}{reading.realm === product.realm && <span className="ad-chip ad-chip--planned" style={{ marginLeft: 12 }}>This piece</span>}</p>
                <h3 className="ad-h3">{reading.line}</h3>
                <p className="ad-muted">{reading.text ?? reading.fallback}</p>
                {reading.id && reading.realm !== product.realm && <Link className="ad-link" href={`/products/${encodeURIComponent(reading.id)}`}>Open this piece <span className="ad-arrow" aria-hidden="true">↗</span></Link>}
              </article>
            ))}
          </div>
        </div>
      </section>
    </>
  );
}
