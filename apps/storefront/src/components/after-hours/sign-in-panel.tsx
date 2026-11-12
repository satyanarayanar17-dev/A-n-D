'use client';
import { useActionState } from 'react';
import Link from 'next/link';
import { signInAction } from '@/app/after-hours/actions';
import { idleState } from '@/lib/community';
import { FormMessage, Submit } from './form-bits';

/**
 * Sign in without leaving the join step, then carry on to After Hours. Uses the same account sign-in as the rest of the
 * site, so a guest who has just claimed their account (and set a password) can come straight back here.
 */
export function SignInPanel({ next, defaultEmail = '', heading = 'Sign in' }: { next: string; defaultEmail?: string; heading?: string }) {
  const [state, signIn, pending] = useActionState(signInAction, idleState);
  return (
    <form action={signIn} className="ad-form co-form co-signin" data-testid="signin-form">
      <input type="hidden" name="next" value={next} />
      <fieldset disabled={pending}>
        <legend className="ad-visually-hidden">{heading}</legend>
        <div className="ad-field">
          <label htmlFor="ah-email"><span>Email address</span></label>
          <input id="ah-email" name="emailAddress" type="email" autoComplete="email" required maxLength={254} defaultValue={state.fields?.emailAddress ?? defaultEmail} />
        </div>
        <div className="ad-field">
          <label htmlFor="ah-password"><span>Password</span></label>
          <input id="ah-password" name="password" type="password" autoComplete="current-password" required maxLength={200} />
        </div>
        <Submit label="Sign in" pending={pending} pendingLabel="Signing in…" />
      </fieldset>
      <FormMessage state={state} />
      <p className="ad-muted co-small">Forgotten your password? <Link className="ad-text-link" href="/account/forgot">Reset it</Link>. No account yet? Your invitation arrives with your first order.</p>
    </form>
  );
}
