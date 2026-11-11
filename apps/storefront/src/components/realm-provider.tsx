'use client';

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { usePathname } from 'next/navigation';
import { RealmAtmosphere } from './realm-atmosphere';
import { ParticleTransition } from './particle-transition';
import type { RealmPhase } from '@/lib/realm-motion';

export type Realm = 'angels' | 'demons';
type RealmContextValue = {
  realm: Realm;
  requestedRealm: Realm;
  setRealm: (realm: Realm) => void;
  transitionRealm: (realm: Realm, apply?: () => void, awaitRoute?: boolean) => void;
  transitioning: boolean;
  phase: RealmPhase;
  motionPaused: boolean;
};
const RealmContext = createContext<RealmContextValue | null>(null);

export function RealmProvider({ initialRealm, children }: { initialRealm: Realm; children: ReactNode }) {
  const [realm, updateRealm] = useState<Realm>(initialRealm);
  const [requestedRealm, setRequestedRealm] = useState<Realm>(initialRealm);
  const [phase, setPhase] = useState<RealmPhase>('idle');
  const [sequence, setSequence] = useState(0);
  const motionPaused = false;
  const [announcement, setAnnouncement] = useState('');
  const pending = useRef<{ realm: Realm; committed: boolean; awaitRoute: boolean; apply?: () => void } | null>(null);
  const timers = useRef<ReturnType<typeof setTimeout>[]>([]);
  const pathname = usePathname();

  const clearTimers = useCallback(() => { timers.current.forEach(clearTimeout); timers.current = []; }, []);
  const reveal = useCallback(() => {
    setPhase('reveal');
  }, []);
  const writeRealm = useCallback((next: Realm) => {
    if (next !== 'angels' && next !== 'demons') return;
    updateRealm(next);
    // Visual preference only; the commerce session remains HttpOnly.
    document.cookie = `ad-realm=${next}; Path=/; Max-Age=31536000; SameSite=Lax${location.protocol === 'https:' ? '; Secure' : ''}`;
  }, []);
  const setRealm = useCallback((next: Realm) => {
    writeRealm(next);
    if (!pending.current) setRequestedRealm(next);
    // The destination server page confirms its own product realm after navigation.
    // Keep the shared veil present until that page actually mounts.
    else if (pending.current.awaitRoute && pending.current.committed && pending.current.realm === next) {
      pending.current.awaitRoute = false;
      reveal();
    }
  }, [reveal, writeRealm]);

  const transitionRealm = useCallback((next: Realm, apply?: () => void, awaitRoute = false) => {
    if (next !== 'angels' && next !== 'demons') return;
    clearTimers();
    pending.current = { realm: next, committed: false, awaitRoute, apply };
    setRequestedRealm(next);
    // Pausing continuous ambience does not suppress deliberate switch feedback.
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (reduced) {
      writeRealm(next); apply?.(); setAnnouncement(`${next === 'angels' ? 'Angels' : 'Demons'} theme`);
      pending.current = null; setPhase('idle');
      return;
    }
    setSequence(value => value + 1);
    setPhase('cover');
  }, [clearTimers, writeRealm]);

  const covered = useCallback(() => {
    const request = pending.current;
    if (!request || request.committed) return;
    request.committed = true;
    writeRealm(request.realm);
    request.apply?.();
    setAnnouncement(`${request.realm === 'angels' ? 'Angels' : 'Demons'} theme`);
    if (!request.awaitRoute) reveal();
    else timers.current.push(setTimeout(() => {
      if (pending.current === request && request.awaitRoute) { request.awaitRoute = false; reveal(); }
    }, 1800));
  }, [reveal, writeRealm]);
  const revealed = useCallback(() => { clearTimers(); pending.current = null; setPhase('idle'); }, [clearTimers]);
  const settleTransition = useCallback(() => {
    const request = pending.current;
    if (request) {
      writeRealm(request.realm);
      if (!request.committed) request.apply?.();
      setAnnouncement(`${request.realm === 'angels' ? 'Angels' : 'Demons'} theme`);
    }
    clearTimers(); pending.current = null; setPhase('idle');
  }, [clearTimers, writeRealm]);
  useEffect(() => {
    const preference = matchMedia('(prefers-reduced-motion: reduce)');
    const changed = () => { if (preference.matches) settleTransition(); };
    preference.addEventListener('change', changed);
    return () => preference.removeEventListener('change', changed);
  }, [settleTransition]);

  useEffect(() => {
    return clearTimers;
  }, [clearTimers]);
  useEffect(() => {
    const timer = setTimeout(() => {
      for (const name of ['angels', 'demons']) {
        const campaign = new Image(); campaign.src = `/media/campaign/${name}.webp`;
        const sculpture = new Image(); sculpture.src = `/media/realm/${name}.png`;
      }
    }, 900);
    return () => clearTimeout(timer);
  }, []);
  const value = useMemo(() => ({ realm, requestedRealm, setRealm, transitionRealm, transitioning: phase !== 'idle', phase, motionPaused }), [realm, requestedRealm, setRealm, transitionRealm, phase, motionPaused]);
  const quiet = pathname.startsWith('/checkout') || pathname.startsWith('/account') || pathname === '/cart';
  return <RealmContext.Provider value={value}>
    <div className="storefront-root" data-realm={realm} data-requested-realm={requestedRealm} data-realm-phase={phase} data-motion-paused={motionPaused} data-quiet-atmosphere={quiet}>
      <div className="storefront-content">{children}</div>
      <RealmAtmosphere realm={realm} paused={motionPaused} quiet={quiet} />
      <ParticleTransition target={requestedRealm} phase={phase} sequence={sequence} onCovered={covered} onRevealed={revealed} onInterrupted={settleTransition} />
      <span className="sr-only" role="status" aria-live="polite">{announcement}</span>
    </div>
  </RealmContext.Provider>;
}

export function useRealm() {
  const value = useContext(RealmContext);
  if (!value) throw new Error('Realm controls must be inside the storefront.');
  return value;
}
