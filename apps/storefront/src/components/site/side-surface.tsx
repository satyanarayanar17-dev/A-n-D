'use client';

import { useEffect, type ReactNode } from 'react';
import { sideCookie, type Side } from '@/lib/side';

/**
 * The themed root of a page. `data-side` drives every colour token. When a page belongs to
 * a side, remember it (for the opening's "Continue as…" shortcut). Neutral never persists.
 */
export function SideSurface({ side, className = '', children }: { side: Side; className?: string; children: ReactNode }) {
  useEffect(() => {
    if (side === 'both') return;
    try { document.cookie = sideCookie(side, location.protocol === 'https:'); } catch { /* A visual preference only. */ }
  }, [side]);
  return <div className={`ad-surface ${className}`.trim()} data-side={side} data-side-surface="">{children}</div>;
}
