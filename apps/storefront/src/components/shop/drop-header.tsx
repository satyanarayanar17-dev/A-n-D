import Link from 'next/link';

type DropLike = { slug: string; number: number; name: string; angelLine: string; demonLine: string; idea: string };

/** DROP 01 · FREEDOM, its two readings (Angels / Demons) and its idea. Over the long rail (`brief`) the idea waits for the list below. */
export function DropHeader({ drop, headingId, link = false, level = 2, brief = false }: { drop: DropLike; headingId: string; link?: boolean; level?: 1 | 2; brief?: boolean }) {
  const Heading = level === 1 ? 'h1' : 'h2';
  return (
    <header className={brief ? 'ad-drop-head ad-drop-head--brief' : 'ad-drop-head'}>
      <p className="ad-eyebrow ad-eyebrow--accent">Drop {String(drop.number).padStart(2, '0')}</p>
      <Heading id={headingId} className={level === 1 ? 'ad-h1' : 'ad-h2'}>{drop.name}</Heading>
      <div className="ad-drop-lines">
        <p><span className="ad-pair-side">Angels</span> {drop.angelLine}</p>
        <p><span className="ad-pair-side">Demons</span> {drop.demonLine}</p>
      </div>
      {!brief && <p className="ad-prose ad-muted">{drop.idea}</p>}
      {link && <Link className="ad-link" href={`/drops/${drop.slug}`}>See the drop <span className="ad-arrow" aria-hidden="true">↗</span></Link>}
    </header>
  );
}
