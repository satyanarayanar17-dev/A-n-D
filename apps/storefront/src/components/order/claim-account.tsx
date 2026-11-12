'use client';
import { useActionState } from 'react';
import { claimAccountAction } from '@/app/order/actions';

/** One step from guest to member: the order already holds the email and names, so only a password is left. */
export function ClaimAccount({ code, emailMasked, token }: { code: string; emailMasked: string; token?: string | null }) {
  const [state, action, pending] = useActionState(claimAccountAction, { ok: false, message: '' });
  return (
    <section className="ad-claim" aria-labelledby="claim-title">
      <div>
        <p className="ad-eyebrow ad-eyebrow--accent">Keep it all in one place</p>
        <h2 id="claim-title" className="ad-h3">Save your details and follow this order.</h2>
        <p className="ad-muted">We will send a link to <strong>{emailMasked}</strong> to choose a password. Your orders, addresses and After Hours membership then live in one account.</p>
      </div>
      {state.ok
        ? <p className="ad-form-message" data-state="ok" role="status" data-testid="claim-sent">{state.message}</p>
        : (
          <form action={action} className="ad-claim-form">
            <input type="hidden" name="orderCode" value={code} />
            {token ? <input type="hidden" name="t" value={token} /> : null}
            <button type="submit" className="ad-button ad-button--primary" disabled={pending}>{pending ? 'Sending…' : 'Create my account'}<span aria-hidden="true">↗</span></button>
            <p className="ad-form-message" data-state={state.message ? 'error' : undefined} role="status" aria-live="polite">{state.message}</p>
          </form>
        )}
    </section>
  );
}
