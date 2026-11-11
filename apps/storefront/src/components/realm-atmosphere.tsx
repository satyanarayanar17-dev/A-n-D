'use client';

import { useEffect, useState, type CSSProperties } from 'react';
import type { Realm } from './realm-provider';

export function RealmAtmosphere({ realm, paused, quiet }: { realm: Realm; paused: boolean; quiet: boolean }) {
  const [hidden, setHidden] = useState(false);
  useEffect(() => {
    const change = () => setHidden(document.hidden);
    change(); document.addEventListener('visibilitychange', change);
    return () => document.removeEventListener('visibilitychange', change);
  }, []);
  return <div className="realm-atmosphere" data-realm={realm} data-paused={paused || hidden} data-quiet={quiet} aria-hidden="true">
    <div className="atmosphere-light atmosphere-light-one" /><div className="atmosphere-light atmosphere-light-two" />
    <div className="atmosphere-grain" />
    <div className="atmosphere-particles">{Array.from({ length: 18 }, (_, i) => <i key={i} data-near={i % 5 === 0} style={{ '--x': `${(i * 37 + 7) % 100}%`, '--delay': `${-i * 1.7}s`, '--duration': `${11 + i % 6 * 2}s`, '--drift': `${(i % 2 ? -1 : 1) * (38 + i * 4)}px`, '--size': `${i % 5 === 0 ? 9 : 3 + i % 3}px` } as CSSProperties} />)}</div>
  </div>;
}
