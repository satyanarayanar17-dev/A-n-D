'use client';

import { usePathname } from 'next/navigation';
import { useState } from 'react';
import { useHouse } from '@/house/bridge';
import { readingView } from '@/house/plan';

/** The photograph a page starts from: the same choice as `--first` in house.css, known before the style sheets have been read. */
function pictureOf(path: string) {
  if (path === '/') return 'hall';
  const boutique = /^\/(angels|demons)\/?$/.exec(path)?.[1], piece = /^\/products\/(angels|demons)-/.exec(path)?.[1];
  if (boutique) return boutique; if (piece) return `${piece}-fitting`; if (/^\/(shop|drops)/.test(path)) return 'rail';
  return /^\/account/.test(path) ? null : readingView(path);
}
const LETTERS = ['cormorant-garamond-latin-400-normal', 'dm-sans-latin-400-normal', 'dm-sans-latin-500-normal'];

/** While the first room is being lit: a picture of its very first moment, and a line that fills. */
export function Overture() {
  const mode = useHouse(news => news.mode), progress = useHouse(news => Math.round(news.progress * 50) / 50), path = usePathname(), [picture] = useState(() => pictureOf(path));
  return (
    <>
      {LETTERS.map(name => <link key={name} rel="preload" as="font" type="font/woff2" crossOrigin="anonymous" href={`/legacy/preview/fonts/${name}.woff2`} />)}
      {picture && <link rel="preload" as="image" type="image/webp" fetchPriority="high" media="(min-aspect-ratio: 8201/10000)" href={`/media/house/first/${picture}.webp`} />}
      {picture && <link rel="preload" as="image" type="image/webp" fetchPriority="high" media="(max-aspect-ratio: 82/100)" href={`/media/house/first/${picture}-tall.webp`} />}
      <div className="house-still" aria-hidden="true" />
      {mode === 'waiting' && <div className="house-wait" aria-hidden="true"><span>Opening the house</span><i style={{ transform: `scaleX(${Math.max(.04, progress)})` }} /></div>}
    </>
  );
}
