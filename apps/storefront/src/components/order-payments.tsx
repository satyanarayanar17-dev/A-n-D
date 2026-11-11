import type { CheckoutOrder } from '@/lib/customer';
import { statusLabel } from '@/lib/customer';
import { money } from '@/lib/validation';

export function OrderPayments({ order }: { order: CheckoutOrder }) {
  const captured = (order.payments ?? []).filter(payment => payment.state === 'Settled').reduce((sum, payment) => sum + payment.amount, 0);
  const refunded = (order.payments ?? []).flatMap(payment => payment.refunds).filter(refund => refund.state === 'Settled').reduce((sum, refund) => sum + refund.total, 0);
  return <section className="account-section" aria-labelledby="order-payments"><p className="eyebrow">Local payment records</p><h2 id="order-payments">Payments & refunds.</h2>{order.payments?.length ? <><dl className="payment-summary"><div><dt>Simulated settled payment</dt><dd>{money(captured, order.currencyCode)}</dd></div><div><dt>Simulated settled refunds</dt><dd>{money(refunded, order.currencyCode)}</dd></div><div><dt>Net simulated payment</dt><dd>{money(captured - refunded, order.currencyCode)}</dd></div></dl>{order.payments.map(payment => <article className="tracking-card" key={payment.id}><strong>Test payment · {statusLabel(payment.state)}</strong><p>{money(payment.amount, order.currencyCode)}</p>{payment.refunds.map(refund => <p className="refund-record" key={refund.id}>Refund · {statusLabel(refund.state)} · {money(refund.total, order.currencyCode)}</p>)}</article>)}</> : <p className="muted-copy">No payment has been recorded.</p>}<p className="purchase-note">These are local simulation records. No money has been charged or returned. A return request and a settled refund are separate events.</p></section>;
}
