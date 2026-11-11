import type { CSSProperties } from 'react';
import type { Side } from '@/lib/side';

/**
 * Soft background movement. Pure CSS, decorative, at most 12 compositor-only elements:
 * two slow light fields everywhere, feather-like drift for Angels, restrained embers and
 * smoke for Demons. Reduced motion hides the movement entirely.
 */
export function SideAtmosphere({ side }: { side: Side }) {
  const particles = side === 'both' ? [] : Array.from({ length: 8 }, (_, i) => ({
    x: `${(i * 37 + 9) % 94}%`,
    d: `${-(i * 4.3).toFixed(1)}s`,
    t: `${26 + (i % 5) * 4}s`,
    sway: `${(i % 2 ? -1 : 1) * (22 + ((i * 7) % 38))}px`,
  }));
  return (
    <div className="ad-atmosphere" data-side={side} aria-hidden="true">
      <span className="ad-glow ad-glow-a" />
      <span className="ad-glow ad-glow-b" />
      {particles.map((p, i) => <i key={i} className="ad-particle" style={{ '--x': p.x, '--d': p.d, '--t': p.t, '--sway': p.sway } as CSSProperties} />)}
      {side === 'demons' && <>
        <span className="ad-smoke" style={{ '--x': '-12vmax' } as CSSProperties} />
        <span className="ad-smoke" style={{ '--x': '40vmax', '--d': '-38s' } as CSSProperties} />
      </>}
    </div>
  );
}
