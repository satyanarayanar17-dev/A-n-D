'use client';
import { useActionState, useState } from 'react';
import { idleState, type ActionState } from '@/lib/community';

/**
 * A small action with a second chance: "Withdraw" asks "Sure?" before it does anything. Used for taking back an idea or a
 * fit and for deleting a comment, so nothing is lost by a stray tap. The server action does the work and says how it went.
 */
export function ActionButton({ action, fields, label, confirmLabel, quiet = true }: {
  action: (state: ActionState, form: FormData) => Promise<ActionState>;
  fields: Record<string, string>;
  label: string;
  confirmLabel?: string;
  quiet?: boolean;
}) {
  const [state, run, pending] = useActionState(action, idleState);
  const [asking, setAsking] = useState(false);
  return (
    <form action={run} className="co-confirm">
      {Object.entries(fields).map(([name, value]) => <input key={name} type="hidden" name={name} value={value} />)}
      {asking ? (
        <span className="co-confirm-row" role="group" aria-label={`Confirm: ${label}`}>
          <span className="ad-muted">Sure?</span>
          <button type="submit" className="co-linkbutton co-linkbutton--strong" disabled={pending}>{pending ? 'Please wait…' : confirmLabel ?? `Yes, ${label.toLowerCase()}`}</button>
          <button type="button" className="co-linkbutton" onClick={() => setAsking(false)} disabled={pending}>Keep it</button>
        </span>
      ) : (
        <button type="button" className={quiet ? 'co-linkbutton' : 'ad-button co-button--small'} onClick={() => setAsking(true)}>{label}</button>
      )}
      {state.message && !state.ok ? <span className="ad-form-message co-message" data-state="error" role="status">{state.message}</span> : null}
    </form>
  );
}
