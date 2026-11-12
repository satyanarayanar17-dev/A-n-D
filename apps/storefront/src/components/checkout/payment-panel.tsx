'use client';
import { startTransition, useActionState, useEffect, useRef, useState, type FormEvent } from 'react';
import { confirmPaymentAction, mockPaymentAction, paymentAction, startPaymentSession, type PaymentState } from '@/app/checkout/actions';
import type { PaymentConfig } from '@/lib/checkout-api';

type Props = { config: PaymentConfig | null; orderId: string; orderCode: string; total: string; contact: { name: string; email: string } | null };
const idle: PaymentState = { ok: false, message: '' };

/** How the visitor pays. The mode comes from the commerce server: a local simulator, a mock Razorpay gateway, or Razorpay test mode. */
export function PaymentPanel(props: Props) {
  const { config } = props;
  if (!config) return <div className="ad-pay" data-mode="offline"><p className="ad-form-message" data-state="error" role="status">Payments are unavailable right now. Nothing has been charged. Please reload this page in a moment.</p></div>;
  if (config.mode === 'razorpay-mock') return <MockGateway {...props} simulatorEnabled={config.simulatorEnabled} />;
  if (config.mode === 'razorpay-test') return <RazorpayCheckout {...props} config={config} />;
  return <SimulatorPanel {...props} />;
}

function Feedback({ state, pending, waiting }: { state: PaymentState; pending: boolean; waiting?: string }) {
  const message = pending && waiting ? waiting : state.message;
  return <p className="ad-form-message" data-state={message ? (pending ? 'busy' : state.ok ? 'ok' : state.pending ? 'busy' : 'error') : undefined} role="status" aria-live="polite">{message}</p>;
}

/** While a payment is confirming, ask again every few seconds (the gateway or its webhook may settle it at any moment). */
function PendingPoller({ state, submit }: { state: PaymentState; submit: (form: FormData) => void }) {
  const attempts = useRef(0);
  useEffect(() => {
    if (!state.pending || !state.proof) { attempts.current = 0; return; }
    if (attempts.current >= 12) return;
    const timer = setTimeout(() => {
      attempts.current += 1;
      const form = new FormData();
      const proof = state.proof!;
      form.set('orderCode', proof.orderCode); form.set('razorpayOrderId', proof.razorpayOrderId); form.set('razorpayPaymentId', proof.razorpayPaymentId); form.set('razorpaySignature', proof.razorpaySignature);
      submit(form);
    }, 4000);
    return () => clearTimeout(timer);
  }, [state, submit]);
  return null;
}

/** One action for both "pay" and "check again", so the latest result is always the one on screen. */
function useGatewayAction(start: (previous: PaymentState, form: FormData) => Promise<PaymentState>) {
  return useActionState(async (previous: PaymentState, form: FormData) => (form.has('razorpayPaymentId') ? confirmPaymentAction(previous, form) : start(previous, form)), idle);
}

// ------------------------------------------------------------------ mock gateway (development)

function MockGateway({ orderId, orderCode, total, simulatorEnabled }: Props & { simulatorEnabled: boolean }) {
  const [state, action, pending] = useGatewayAction(mockPaymentAction);
  return (
    <div className="ad-pay" data-mode="razorpay-mock">
      <form action={action} className="ad-pay-form">
        <input type="hidden" name="orderId" value={orderId} />
        <input type="hidden" name="orderCode" value={orderCode} />
        <div className="ad-pay-head">
          <p className="ad-eyebrow ad-eyebrow--accent">Pay securely</p>
          <span className="ad-chip" title="The Razorpay gateway is replaced by a local mock. No card is charged.">Mock gateway · no real money</span>
        </div>
        <fieldset className="ad-pay-methods" disabled={pending}>
          <legend>How would you like to pay?</legend>
          <label className="ad-choice"><input type="radio" name="method" value="card" defaultChecked /><span className="ad-choice-title">Card</span><small>Credit or debit</small></label>
          <label className="ad-choice"><input type="radio" name="method" value="upi" /><span className="ad-choice-title">UPI</span><small>Any UPI app</small></label>
        </fieldset>
        <button type="submit" name="outcome" value="success" className="ad-button ad-button--primary ad-pay-submit" disabled={pending || !!state.pending}>{pending ? 'Confirming your payment…' : `Pay ${total}`}<span aria-hidden="true">↗</span></button>
        <details className="ad-pay-dev">
          <summary>Developer: test a failed payment</summary>
          <p className="ad-muted">The mock gateway declines this attempt. No money moves and your bag stays as it is.</p>
          <button type="submit" name="outcome" value="failed" className="ad-button" disabled={pending}>Simulate a declined payment</button>
        </details>
        <Feedback state={state} pending={pending} waiting="Confirming your payment with the gateway…" />
      </form>
      <PendingPoller state={state} submit={form => startTransition(() => action(form))} />
      {simulatorEnabled && <details className="ad-pay-dev"><summary>Developer: use the offline simulator instead</summary><SimulatorPanel orderId={orderId} orderCode={orderCode} total={total} contact={null} config={null} compact /></details>}
    </div>
  );
}

// ------------------------------------------------------------------ Razorpay Checkout (test mode)

type RazorpayResponse = { razorpay_order_id: string; razorpay_payment_id: string; razorpay_signature: string };
type RazorpayInstance = { open: () => void; on: (event: string, handler: (response: unknown) => void) => void };
type RazorpayWindow = Window & { Razorpay?: new (options: Record<string, unknown>) => RazorpayInstance };

function loadCheckoutScript(): Promise<void> {
  return new Promise((resolve, reject) => {
    if ((window as RazorpayWindow).Razorpay) return resolve();
    const script = document.createElement('script');
    script.src = 'https://checkout.razorpay.com/v1/checkout.js';
    script.async = true;
    script.onload = () => resolve();
    script.onerror = () => reject(new Error('Razorpay Checkout did not load.'));
    document.head.appendChild(script);
  });
}

function RazorpayCheckout({ orderId, orderCode, total, contact }: Props & { config: PaymentConfig }) {
  const [state, action, pending] = useActionState(confirmPaymentAction, idle);
  const formRef = useRef<HTMLFormElement>(null);
  const [proof, setProof] = useState<RazorpayResponse | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');

  useEffect(() => { if (proof) formRef.current?.requestSubmit(); }, [proof]);
  useEffect(() => { if (state.message && !state.pending) setBusy(false); }, [state]);

  async function pay() {
    setBusy(true); setMessage('');
    const created = await startPaymentSession(orderId, orderCode);
    if (!created.ok || !created.session) { setMessage(created.message); setBusy(false); return; }
    try { await loadCheckoutScript(); } catch { setMessage('The payment window could not be loaded. Check your connection and try again.'); setBusy(false); return; }
    const session = created.session;
    const Razorpay = (window as RazorpayWindow).Razorpay!;
    const checkout = new Razorpay({
      key: session.keyId, amount: session.amountMinor, currency: session.currency, order_id: session.razorpayOrderId,
      name: 'Angels & Demons', description: `Order ${orderCode}`,
      prefill: { name: session.prefill.name ?? contact?.name ?? '', email: session.prefill.email ?? contact?.email ?? '', contact: session.prefill.contact ?? '' },
      theme: { color: '#d8b46a' },
      handler: (response: RazorpayResponse) => setProof(response),
      modal: { ondismiss: () => setBusy(false) },
    });
    checkout.on('payment.failed', () => { setMessage('The payment did not go through. You have not been charged for this order. You can try again.'); setBusy(false); });
    checkout.open();
  }

  return (
    <div className="ad-pay" data-mode="razorpay-test">
      <div className="ad-pay-head"><p className="ad-eyebrow ad-eyebrow--accent">Pay securely</p><span className="ad-chip">Razorpay test mode</span></div>
      <p className="ad-muted">You will pay in Razorpay&rsquo;s secure window. Test mode: use Razorpay&rsquo;s test cards. No real money moves.</p>
      <button type="button" className="ad-button ad-button--primary ad-pay-submit" onClick={pay} disabled={busy || pending}>{busy || pending ? 'Waiting for your payment…' : `Pay ${total}`}<span aria-hidden="true">↗</span></button>
      <form ref={formRef} action={action} hidden>
        <input type="hidden" name="orderCode" value={orderCode} />
        <input type="hidden" name="razorpayOrderId" value={proof?.razorpay_order_id ?? ''} />
        <input type="hidden" name="razorpayPaymentId" value={proof?.razorpay_payment_id ?? ''} />
        <input type="hidden" name="razorpaySignature" value={proof?.razorpay_signature ?? ''} />
      </form>
      <Feedback state={message ? { ok: false, message } : state} pending={pending} waiting="Confirming your payment…" />
      <PendingPoller state={state} submit={form => startTransition(() => action(form))} />
    </div>
  );
}

// ------------------------------------------------------------------ the offline simulator (development)

type Attempt = { key: string; outcome: 'success' | 'decline' | null; declined: boolean };

function SimulatorPanel({ orderId, orderCode, compact = false }: Props & { compact?: boolean }) {
  const [attempt, setAttempt] = useState<Attempt>({ key: '', outcome: null, declined: false });
  const [state, action, pending] = useActionState(paymentAction, idle);
  const storageKey = `ad-local-payment-attempt:${orderId}`;
  function persist(next: Attempt) { try { sessionStorage.setItem(storageKey, JSON.stringify(next)); } catch { /* the retry key then lives in memory only */ } setAttempt(next); }
  useEffect(() => {
    let next: Attempt = { key: crypto.randomUUID(), outcome: null, declined: false };
    try {
      const saved = JSON.parse(sessionStorage.getItem(storageKey) ?? 'null') as Attempt | null;
      if (saved && /^[0-9a-f-]{36}$/i.test(saved.key) && [null, 'success', 'decline'].includes(saved.outcome)) next = { key: saved.key, outcome: saved.outcome, declined: saved.declined === true };
    } catch { /* start a fresh attempt */ }
    persist(next);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [storageKey]);
  useEffect(() => { if (state.declined) persist({ ...attempt, declined: true }); /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, [state]);
  function rememberOutcome(event: FormEvent<HTMLFormElement>) {
    const submitter = (event.nativeEvent as SubmitEvent).submitter as HTMLButtonElement | null;
    const outcome = submitter?.value;
    if (outcome === 'success' || outcome === 'decline') persist({ ...attempt, outcome });
  }
  return (
    <div className="ad-pay" data-mode="simulator" data-compact={compact || undefined}>
      {!compact && <div className="ad-pay-head"><p className="ad-eyebrow ad-eyebrow--accent">Payment</p><span className="ad-chip">Simulator · no real money</span></div>}
      <p className="ad-muted">This checkout uses a payment simulator. No card is charged and no real money moves.</p>
      <form action={action} onSubmit={rememberOutcome} className="ad-pay-form">
        <input type="hidden" name="orderId" value={orderId} />
        <input type="hidden" name="orderCode" value={orderCode} />
        <input type="hidden" name="idempotencyKey" value={attempt.key} />
        <div className="ad-pay-actions">
          <button className="ad-button ad-button--primary" name="outcome" value="success" disabled={!attempt.key || pending || attempt.declined || attempt.outcome === 'decline'}>{pending ? 'Confirming…' : 'Simulate a successful payment'}<span aria-hidden="true">↗</span></button>
          <button className="ad-button" name="outcome" value="decline" disabled={!attempt.key || pending || attempt.declined || attempt.outcome === 'success'}>{attempt.outcome === 'decline' && !attempt.declined ? 'Retry the declined result' : 'Simulate a decline'}</button>
        </div>
      </form>
      <Feedback state={state.message ? state : { ok: false, message: attempt.declined ? 'The previous simulation was declined. Start a new attempt to continue.' : '' }} pending={pending} />
      {attempt.declined && <button type="button" className="ad-link" onClick={() => persist({ key: crypto.randomUUID(), outcome: null, declined: false })}>Start a new attempt <span aria-hidden="true">↗</span></button>}
    </div>
  );
}
