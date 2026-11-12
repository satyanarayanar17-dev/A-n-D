import type { CheckoutOrder } from '@/lib/customer';
import { statusLabel } from '@/lib/customer';
import { money } from '@/lib/validation';

/** What was paid for an order, and what has been refunded. A return request and a refund are separate events. */
export function OrderPayments({ order }: { order: CheckoutOrder }) {
  const payments = order.payments ?? [];
  const captured = payments.filter(payment => payment.state === 'Settled').reduce((sum, payment) => sum + payment.amount, 0);
  const refunded = payments.flatMap(payment => payment.refunds).filter(refund => refund.state === 'Settled').reduce((sum, refund) => sum + refund.total, 0);
  return (
    <section className="ad-acct-block" aria-labelledby="order-payments">
      <header><p className="ad-eyebrow">What was paid</p><h2 id="order-payments" className="ad-h3">Payments &amp; <em>refunds.</em></h2></header>
      {payments.length ? (
        <>
          <dl className="ad-totals ad-totals--flat">
            <div><dt>Settled payment</dt><dd>{money(captured, order.currencyCode)}</dd></div>
            <div><dt>Settled refunds</dt><dd>{money(refunded, order.currencyCode)}</dd></div>
            <div className="ad-total"><dt>Net payment</dt><dd>{money(captured - refunded, order.currencyCode)}</dd></div>
          </dl>
          {payments.map(payment => (
            <article className="ad-acct-record" key={payment.id}>
              <strong>Payment · {statusLabel(payment.state)}</strong>
              <p>{money(payment.amount, order.currencyCode)}</p>
              {payment.refunds.map(refund => <p className="ad-acct-refund refund-record" key={refund.id}>Refund · {statusLabel(refund.state)} · {money(refund.total, order.currencyCode)}</p>)}
            </article>
          ))}
        </>
      ) : <p className="ad-muted">No payment has been recorded.</p>}
      <p className="ad-muted ad-fine">A return request and a refund are separate steps. A request does not confirm a refund.</p>
    </section>
  );
}
