'use client';
import { useActionState } from 'react';
import { trackOrderAction, type TrackState } from '@/app/track/actions';
import { Field } from '@/components/checkout/fields';
import { OrderReceipt } from './order-receipt';

const idle: TrackState = { ok: false, message: '' };

export function TrackForm({ initialCode = '' }: { initialCode?: string }) {
  const [state, action, pending] = useActionState(trackOrderAction, idle);
  if (state.ok && state.order && state.lines) return <OrderReceipt order={state.order} lines={state.lines} context="track" />;
  return (
    <form action={action} className="ad-form ad-track-form">
      <fieldset disabled={pending}>
        <div className="ad-form-grid">
          <Field id="track-code" label="Order number" wide><input id="track-code" name="orderCode" defaultValue={initialCode} autoComplete="off" autoCapitalize="characters" spellCheck={false} required maxLength={64} /></Field>
          <Field id="track-email" label="Email address" wide hint="The address you used at checkout."><input id="track-email" name="emailAddress" type="email" autoComplete="email" required maxLength={254} /></Field>
        </div>
        <button type="submit" className="ad-button ad-button--primary ad-form-submit">{pending ? 'Looking…' : 'Find my order'}<span aria-hidden="true">↗</span></button>
      </fieldset>
      <p className="ad-form-message" data-state={state.message ? 'error' : undefined} role="status" aria-live="polite">{state.message}</p>
    </form>
  );
}
