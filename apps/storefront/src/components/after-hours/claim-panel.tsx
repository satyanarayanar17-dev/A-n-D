'use client';
import { useActionState } from 'react';
import { claimAction } from '@/app/after-hours/actions';
import { idleState } from '@/lib/community';
import { FormMessage, Submit } from './form-bits';

/**
 * One step from guest to member. The order already holds the email and names, so the account is created from those
 * (never from anything typed here) and a link to choose a password goes to the masked address shown.
 */
export function ClaimPanel({ token, emailMasked }: { token: string; emailMasked: string }) {
  const [state, claim, pending] = useActionState(claimAction, idleState);
  if (state.ok) return <p className="ad-form-message co-message co-message--block" data-state="ok" role="status" data-testid="claim-sent">{state.message}</p>;
  return (
    <form action={claim} className="ad-form co-form" data-testid="claim-form">
      <input type="hidden" name="token" value={token} />
      <fieldset disabled={pending}>
        <p className="ad-muted">We will send a link to <strong>{emailMasked}</strong> so you can choose a password. Your orders, addresses and After Hours membership then live in one account.</p>
        <Submit label="Create my account" pending={pending} pendingLabel="Sending…" />
      </fieldset>
      <FormMessage state={state} />
    </form>
  );
}
