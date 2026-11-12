'use client';
import { useActionState, type ReactNode } from 'react';
import type { FormState } from '@/lib/customer';

/** A server-action form for one checkout step: disables itself while it works and reports the outcome politely. */
export function StepForm({ action, label, children, className = '' }: { action: (state: FormState, form: FormData) => Promise<FormState>; label: string; children: ReactNode; className?: string }) {
  const [state, submit, pending] = useActionState(action, { ok: false, message: '' });
  return (
    <form action={submit} className={`ad-form ${className}`.trim()}>
      <fieldset disabled={pending}>
        {children}
        <button type="submit" className="ad-button ad-button--primary ad-form-submit">{pending ? 'Please wait…' : label}<span aria-hidden="true">↗</span></button>
      </fieldset>
      <p className="ad-form-message" data-state={state.message ? (state.ok ? 'ok' : 'error') : undefined} role="status" aria-live="polite">{state.message}</p>
    </form>
  );
}
