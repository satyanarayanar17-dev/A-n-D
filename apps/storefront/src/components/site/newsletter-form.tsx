'use client';
import { useActionState, useId } from 'react';
import { newsletterAction, notifyAction } from '@/app/marketing/actions';
import { BUILT_PHASE } from '@/lib/site-map';

const idle = { ok: false, message: '' };

/**
 * Footer newsletter signup, and (with `dropSlug`) the "tell me when it is live" signup of a drop. Both are double opt-in:
 * nothing is sent until the confirmation link is used. The hidden `website` field is a honeypot for bots.
 */
export function NewsletterForm({ dropSlug, source = 'footer', label = 'Email' }: { dropSlug?: string; source?: string; label?: string }) {
  const [state, action, pending] = useActionState(dropSlug ? notifyAction : newsletterAction, idle);
  const id = useId();
  if (state.ok) return <p className="ad-form-message" data-state="ok" role="status" data-testid="subscribe-done">{state.message}</p>;
  return (
    <form action={action} className="ad-newsletter">
      <label className="ad-eyebrow" htmlFor={`${id}-email`}>{label}</label>
      <div className="ad-newsletter-row">
        <input id={`${id}-email`} type="email" name="emailAddress" autoComplete="email" placeholder="you@example.com" required maxLength={254} disabled={pending} />
        <button type="submit" className="ad-button" disabled={pending}>{pending ? 'Sending…' : dropSlug ? 'Notify me' : 'Join'}</button>
      </div>
      <label className="ad-newsletter-consent">
        <input type="checkbox" name="consent" required disabled={pending} />
        <span>I agree to receive emails from A&amp;D{dropSlug ? ' about this drop' : ''}. I can unsubscribe at any time.{BUILT_PHASE >= 5 ? <> See the <a className="ad-text-link" href="/privacy">privacy policy</a>.</> : null}</span>
      </label>
      <input type="hidden" name="source" value={source} />
      {dropSlug ? <input type="hidden" name="dropSlug" value={dropSlug} /> : null}
      <input className="ad-visually-hidden" name="website" tabIndex={-1} autoComplete="off" aria-hidden="true" defaultValue="" />
      <p className="ad-form-message" data-state={state.message ? 'error' : undefined} role="status" aria-live="polite">{state.message}</p>
    </form>
  );
}
