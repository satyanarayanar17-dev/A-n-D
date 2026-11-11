import Link from 'next/link';
import type { CSSProperties } from 'react';
import { BrandMark } from '@/components/brand/brand-mark';
import { openingCopy } from '@/content/worlds';
import { realmLabel, type Realm } from '@/lib/side';
import { shopHref } from '@/lib/site-map';
import '@/styles/pages/opening.css';

const delay = (ms: number) => ({ '--ad-delay': `${ms}ms` }) as CSSProperties;

/**
 * Choose your side. Dark, abstract and quiet: a warm gold light on one half, a burgundy atmosphere
 * on the other, and the emblem where they meet. No photographs, no figures, no tee imagery.
 * The visitor is never forced into a side: "Both are you." and a way to browse everything stay in reach.
 */
export function Opening({ remembered }: { remembered: Realm | null }) {
  const c = openingCopy;
  return (
    <section className="ad-opening" aria-labelledby="opening-title">
      <div className="ad-opening-field" aria-hidden="true">
        <div className="ad-opening-light" />
        <div className="ad-opening-dark" />
      </div>

      <div className="ad-opening-copy">
        <p className="ad-eyebrow ad-eyebrow--accent ad-rise">{c.eyebrow}</p>
        <h1 id="opening-title" className="ad-display ad-rise" style={delay(90)}>{c.headline}</h1>
        <p className="ad-opening-line ad-rise" style={delay(180)}>{c.line}</p>
        <p className="ad-lead ad-opening-explainer ad-rise" style={delay(270)}>{c.explainer}</p>
      </div>

      <div className="ad-opening-axis" aria-hidden="true">
        <BrandMark className="ad-opening-mark ad-rise" style={delay(360)} />
      </div>

      <Link className="ad-door ad-door--angels ad-rise" style={delay(420)} href="/angels" transitionTypes={['side-to-angels']}>
        <span className="ad-door-label">{c.angels.label}</span>
        <span className="ad-door-line">{c.angels.line}</span>
        <span className="ad-door-cta">{c.angels.cta} <span aria-hidden="true">↗</span></span>
      </Link>
      <Link className="ad-door ad-door--demons ad-rise" style={delay(480)} href="/demons" transitionTypes={['side-to-demons']}>
        <span className="ad-door-label">{c.demons.label}</span>
        <span className="ad-door-line">{c.demons.line}</span>
        <span className="ad-door-cta">{c.demons.cta} <span aria-hidden="true">↗</span></span>
      </Link>

      <div className="ad-opening-foot ad-rise" style={delay(560)}>
        <p className="ad-both">{c.both}</p>
        <p className="ad-opening-quiet">
          {remembered && <Link href={`/${remembered}`} transitionTypes={[`side-to-${remembered}`]}>Continue as {realmLabel(remembered)} →</Link>}
          <Link href={shopHref()}>Browse everything →</Link>
        </p>
      </div>
    </section>
  );
}
