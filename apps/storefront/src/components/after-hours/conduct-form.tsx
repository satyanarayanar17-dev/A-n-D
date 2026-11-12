'use client';
import { useActionState } from 'react';
import { acceptConductAction } from '@/app/after-hours/actions';
import { idleState } from '@/lib/community';
import { FormMessage, Submit } from './form-bits';

/** The last step of joining: confirm you have read the Code of Conduct and meet the eligibility rule. It is recorded, then After Hours opens. */
export function ConductForm() {
  const [state, accept, pending] = useActionState(acceptConductAction, idleState);
  return (
    <form action={accept} className="ad-form co-form" data-testid="conduct-form">
      <fieldset disabled={pending}>
        <label className="co-check co-check--top">
          <input type="checkbox" name="agree" required />
          <span>I have read the Code of Conduct above, and I meet the eligibility rule.</span>
        </label>
        <Submit label="Enter After Hours" pending={pending} pendingLabel="Opening the doors…" />
      </fieldset>
      <FormMessage state={state} />
    </form>
  );
}
