'use client';
import { useActionState } from 'react';
import type { FormState } from '@/lib/customer';

export function ActionForm({ action, children, label, className = '' }: { action: (state: FormState, form: FormData) => Promise<FormState>; children: React.ReactNode; label: string; className?: string }) {
  const [state, submit, pending] = useActionState(action, { ok: false, message: '' });
  return <form action={submit} className={`customer-form ${className}`}><fieldset disabled={pending}>{children}<button className="primary-button" disabled={pending}>{pending ? 'Please wait…' : label}<span aria-hidden="true">↗</span></button></fieldset><p className={`form-message ${state.ok ? 'success' : ''}`} role="status" aria-live="polite">{state.message}</p></form>;
}
