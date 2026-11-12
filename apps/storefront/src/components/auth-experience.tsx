'use client';

import { useEffect, useRef, useState, type ReactNode } from 'react';
import { AccountCampaign } from './account-campaign';

type Mode = 'login' | 'register';

/** Sign in and create account share one split layout: the emblem on one side, two tabs on the other. */
export function AuthExperience({ initialMode, login, register, next }: { initialMode: Mode; login: ReactNode; register: ReactNode; next?: string }) {
  const [mode, setMode] = useState(initialMode);
  const tabs = useRef<HTMLDivElement>(null);
  const observedMode = useRef(initialMode);
  useEffect(() => { if (observedMode.current !== initialMode) { observedMode.current = initialMode; setMode(initialMode); } }, [initialMode]);
  useEffect(() => { const sync = () => setMode(new URL(location.href).searchParams.get('mode') === 'register' ? 'register' : 'login'); window.addEventListener('popstate', sync); return () => window.removeEventListener('popstate', sync); }, []);
  function change(next: Mode) {
    setMode(next);
    const url = new URL(location.href); url.searchParams.set('mode', next);
    history.pushState(null, '', url);
  }
  return (
    <div className="ad-auth">
      <AccountCampaign />
      <div className="ad-auth-side">
        <div className="ad-auth-inner">
          <p className="ad-eyebrow ad-eyebrow--accent">Your own space</p>
          <div ref={tabs} className="ad-tabs" role="tablist" aria-label="Account access" onKeyDown={event => {
            if (event.key === ' ') { event.preventDefault(); const mode = (event.target as HTMLElement).dataset.mode; if (mode === 'login' || mode === 'register') change(mode); return; }
            if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return;
            event.preventDefault(); const next = event.key === 'Home' ? 'login' : event.key === 'End' ? 'register' : mode === 'login' ? 'register' : 'login'; change(next); tabs.current?.querySelector<HTMLAnchorElement>(`[data-mode="${next}"]`)?.focus();
          }}>
            {(['login', 'register'] as const).map(item => (
              <a key={item} href={`?mode=${item}${next === '/checkout' ? '&next=%2Fcheckout' : ''}`} id={`auth-tab-${item}`} data-mode={item} role="tab" aria-selected={mode === item} aria-controls={`auth-panel-${item}`} tabIndex={mode === item ? 0 : -1} onClick={event => { event.preventDefault(); change(item); }}>{item === 'login' ? 'Sign in' : 'Create account'}</a>
            ))}
          </div>
          <section className="ad-auth-panel login-panel" id="auth-panel-login" role="tabpanel" aria-labelledby="auth-tab-login" hidden={mode !== 'login'}>
            <h1 className="ad-h2 ad-auth-title">Good to have<br /><em>you back.</em></h1>
            <p className="ad-muted ad-auth-intro">Your orders, saved addresses and whatever comes next.</p>
            {login}
          </section>
          <section className="ad-auth-panel registration-panel" id="auth-panel-register" role="tabpanel" aria-labelledby="auth-tab-register" hidden={mode !== 'register'}>
            <h1 className="ad-h2 ad-auth-title">Make yourself<br /><em>at home.</em></h1>
            <p className="ad-muted ad-auth-intro">One account for both sides. Keep your details and follow every order.</p>
            {register}
          </section>
          <p className="ad-auth-signoff">Two sides. One you.</p>
        </div>
      </div>
    </div>
  );
}
