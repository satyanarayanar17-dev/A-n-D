'use client';
import Link from 'next/link';
import { useActionState } from 'react';
import { confirmSubscriptionAction, unsubscribeAction } from '@/app/marketing/actions';

const idle = { ok: false, message: '' };

/**
 * The page behind an emailed confirm or unsubscribe link. It asks for one deliberate click rather than acting on page load,
 * so a mail scanner or link preview can never confirm or cancel anything on someone's behalf.
 */
export function TokenAction({ mode, token }: { mode: 'confirm' | 'unsubscribe'; token: string }) {
  const [state, action, pending] = useActionState(mode === 'confirm' ? confirmSubscriptionAction : unsubscribeAction, idle);
  if (state.ok) return (
    <div className="ad-stack">
      <p className="ad-form-message" data-state="ok" role="status" data-testid="token-done">{state.message}</p>
      <Link className="ad-button ad-button--primary" href="/shop">Shop all <span aria-hidden="true">↗</span></Link>
    </div>
  );
  return (
    <form action={action} className="ad-form">
      <input type="hidden" name="token" value={token} />
      <button type="submit" className="ad-button ad-button--primary ad-form-submit" disabled={pending || !token}>{pending ? 'Please wait…' : mode === 'confirm' ? 'Confirm my subscription' : 'Unsubscribe'}<span aria-hidden="true">↗</span></button>
      <p className="ad-form-message" data-state={state.message ? 'error' : undefined} role="status" aria-live="polite">{state.message || (token ? '' : 'This link is missing its token. Please use the link from your email.')}</p>
    </form>
  );
}
