'use client';
import { useActionState, useEffect, useState, type FormEvent } from 'react';
import { paymentAction } from '@/app/checkout/actions';

type Attempt = { key: string; outcome: 'success' | 'decline' | null; declined: boolean };

export function PaymentSimulator({ orderId, orderCode }: { orderId: string; orderCode: string }) {
  const [attempt, setAttempt] = useState<Attempt>({ key: '', outcome: null, declined: false });
  const [state, action, pending] = useActionState(paymentAction, { ok: false, message: '', declined: false });
  const storageKey = `ad-local-payment-attempt:${orderId}`;
  function persist(next: Attempt) { try { sessionStorage.setItem(storageKey, JSON.stringify(next)); } catch {} setAttempt(next); }
  useEffect(() => {
    let next: Attempt = { key: crypto.randomUUID(), outcome: null, declined: false };
    try { const saved = JSON.parse(sessionStorage.getItem(storageKey) ?? 'null') as Attempt | null; if (saved && /^[0-9a-f-]{36}$/i.test(saved.key) && [null, 'success', 'decline'].includes(saved.outcome)) next = { key: saved.key, outcome: saved.outcome, declined: saved.declined === true }; } catch {}
    persist(next);
  }, [storageKey]);
  useEffect(() => { if (state.declined) persist({ ...attempt, declined: true }); }, [state]);
  function rememberOutcome(event: FormEvent<HTMLFormElement>) {
    const submitter = (event.nativeEvent as SubmitEvent).submitter as HTMLButtonElement | null;
    const outcome = submitter?.value;
    if (outcome === 'success' || outcome === 'decline') persist({ ...attempt, outcome });
  }
  return <div className="simulator-panel"><p className="eyebrow">Payment simulation</p><h3>Try the complete journey.</h3><p>This checkout uses a payment simulator. No card is charged and no real money moves.</p><form action={action} onSubmit={rememberOutcome}><input type="hidden" name="orderId" value={orderId} /><input type="hidden" name="orderCode" value={orderCode} /><input type="hidden" name="idempotencyKey" value={attempt.key} /><div className="simulator-actions"><button className="primary-button" name="outcome" value="success" disabled={!attempt.key || pending || attempt.declined || attempt.outcome === 'decline'}>{pending ? 'Confirming simulation…' : 'Simulate successful payment'}<span aria-hidden="true">↗</span></button><button className="secondary-button" name="outcome" value="decline" disabled={!attempt.key || pending || attempt.declined || attempt.outcome === 'success'}>{attempt.outcome === 'decline' && !attempt.declined ? 'Retry decline result' : 'Simulate decline'}</button></div></form><p className="form-message" role="status">{state.message || (attempt.declined ? 'The previous local simulation was declined. Start a new attempt to continue.' : '')}</p>{attempt.declined && <button className="text-link" onClick={() => persist({ key: crypto.randomUUID(), outcome: null, declined: false })}>Start a new simulation attempt ↗</button>}<noscript>This local simulator needs JavaScript to maintain a safe retry key. Account and order information remains available.</noscript></div>;
}
