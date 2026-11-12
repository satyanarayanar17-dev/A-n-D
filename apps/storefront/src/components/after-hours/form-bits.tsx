import type { ActionState } from '@/lib/community';

/** The one place a form's outcome is announced: polite, never raw API text, green when it worked. */
export function FormMessage({ state, pending = false, busy }: { state: ActionState; pending?: boolean; busy?: string }) {
  const message = pending && busy ? busy : state.message;
  const tone = pending && busy ? 'busy' : state.message ? (state.ok ? 'ok' : 'error') : undefined;
  return <p className="ad-form-message co-message" data-state={tone} role="status" aria-live="polite">{message}</p>;
}

/** Submit button in the site's button style. `tone="quiet"` is the outlined secondary action. */
export function Submit({ label, pending, pendingLabel = 'Please wait\u2026', tone = 'primary', small = false, disabled = false }: { label: string; pending: boolean; pendingLabel?: string; tone?: 'primary' | 'quiet'; small?: boolean; disabled?: boolean }) {
  return (
    <button type="submit" className={`ad-button${tone === 'primary' ? ' ad-button--primary' : ''}${small ? ' co-button--small' : ''} ad-form-submit`} disabled={pending || disabled}>
      {pending ? pendingLabel : label}{pending ? null : <span aria-hidden="true">{'\u2197'}</span>}
    </button>
  );
}
