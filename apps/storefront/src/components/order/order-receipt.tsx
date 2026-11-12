import type { ReactNode } from 'react';
import Link from 'next/link';
import { Fact } from '@/components/ui/fact';
import { OrderLines } from '@/components/checkout/order-lines';
import type { OrderView } from '@/lib/checkout-api';
import { orderStage, paymentLabel, type ViewLine } from '@/lib/order-view';
import { BUILT_PHASE } from '@/lib/site-map';
import { money } from '@/lib/validation';

const STEPS = ['Confirmed', 'On its way', 'Delivered'];

/** Everything about one order, as shown on the confirmation page, in the email link and after a tracking lookup. */
export function OrderReceipt({ order, lines, context, claim }: { order: OrderView; lines: ViewLine[]; context: 'confirmation' | 'track'; claim?: ReactNode }) {
  const stage = orderStage(order.state);
  const placed = order.placedAt ? new Date(order.placedAt).toLocaleDateString('en-IN', { day: 'numeric', month: 'long', year: 'numeric' }) : null;
  const address = order.shippingAddress;
  const country = address.countryCode ? (() => { try { return new Intl.DisplayNames(['en'], { type: 'region' }).of(address.countryCode!) ?? address.countryCode; } catch { return address.countryCode; } })() : '';
  return (
    <div className="ad-receipt">
      <header className="ad-receipt-head">
        <p className="ad-eyebrow ad-eyebrow--accent">Order <span className="ad-order-code" data-testid="order-code">{order.code}</span></p>
        {context === 'confirmation'
          ? <h1 className="ad-h1">Thank you, <em>it&rsquo;s yours.</em></h1>
          : <h1 className="ad-h1">Your order, <em>{stage.label.toLowerCase()}.</em></h1>}
        <p className="ad-lead">
          {context === 'confirmation' ? <>A confirmation is on its way to <strong>{order.emailMasked}</strong>. </> : null}
          {placed ? <>Placed on {placed}. </> : null}
          <span className="ad-chip ad-chip--planned" data-testid="order-status">{stage.label}</span>
        </p>
      </header>

      {context === 'confirmation' && order.community.eligible && <AfterHoursWelcome accountRequired={order.community.accountRequired} />}
      {claim}

      <div className="ad-receipt-grid">
        <div className="ad-receipt-main">
          {stage.step >= 0 && (
            <ol className="ad-timeline" aria-label="Order progress">
              {STEPS.map((label, index) => <li key={label} data-state={index < stage.step ? 'done' : index === stage.step ? 'current' : 'todo'} aria-current={index === stage.step ? 'step' : undefined}><span>{label}</span></li>)}
            </ol>
          )}
          <section aria-labelledby="receipt-pieces">
            <h2 id="receipt-pieces" className="ad-h3">{order.totalQuantity} {order.totalQuantity === 1 ? 'piece' : 'pieces'}</h2>
            <OrderLines lines={lines} />
          </section>
          <dl className="ad-totals ad-totals--receipt">
            <div><dt>Items</dt><dd>{money(order.subTotalWithTax, order.currencyCode)}</dd></div>
            <div><dt>Delivery</dt><dd>{money(order.shippingWithTax, order.currencyCode)}</dd></div>
            {order.refundedTotal > 0 && <div><dt>Refunded</dt><dd>&minus;{money(order.refundedTotal, order.currencyCode)}</dd></div>}
            <div className="ad-total"><dt>Total</dt><dd>{money(order.totalWithTax, order.currencyCode)}</dd></div>
          </dl>
        </div>
        <aside className="ad-receipt-side" aria-label="Delivery and payment">
          <section>
            <h2 className="ad-eyebrow">Delivering to</h2>
            <address className="ad-address">
              {address.fullName}<br />{address.streetLine1}{address.streetLine2 ? <>, {address.streetLine2}</> : null}<br />
              {[address.city, address.province, address.postalCode].filter(Boolean).join(', ')}<br />{country}
            </address>
            <p className="ad-muted"><Fact id="delivery.window" /></p>
            {order.fulfillments.map((fulfillment, index) => (
              <p key={index} className="ad-muted">{fulfillment.method}{fulfillment.trackingCode ? <> · Tracking <strong className="ad-order-code">{fulfillment.trackingCode}</strong></> : null}</p>
            ))}
          </section>
          <section>
            <h2 className="ad-eyebrow">Payment</h2>
            {order.payments.length ? order.payments.map((payment, index) => (
              <p key={index}>{paymentLabel(payment.method, payment.simulation)} · {payment.state === 'Settled' ? 'Paid' : payment.state} · {money(payment.amount, order.currencyCode)}</p>
            )) : <p className="ad-muted">No payment recorded.</p>}
          </section>
          <section>
            <h2 className="ad-eyebrow">Need a hand?</h2>
            <p className="ad-muted">Quote your order number. <Fact id="support.email" /></p>
          </section>
        </aside>
      </div>

      <div className="ad-receipt-actions">
        <Link className="ad-button ad-button--primary" href="/shop">Keep exploring <span aria-hidden="true">↗</span></Link>
        {context === 'confirmation' && <Link className="ad-button" href="/track">Track another order</Link>}
      </div>
    </div>
  );
}

/** The order that opens the members' side of A&D. After Hours itself arrives in a later phase; until then this is an honest preview. */
function AfterHoursWelcome({ accountRequired }: { accountRequired: boolean }) {
  const open = BUILT_PHASE >= 6;
  return (
    <section className="ad-welcome" aria-labelledby="welcome-title" data-testid="after-hours-welcome">
      <p className="ad-eyebrow ad-eyebrow--accent">Your first order opens a door</p>
      <h2 id="welcome-title" className="ad-display">Welcome to A&amp;D After Hours</h2>
      <p className="ad-lead">The members&rsquo; side of A&amp;D. Vote on what we make next, share ideas, join events and show how you wear it.</p>
      {accountRequired
        ? <p className="ad-muted">Create your account below to step inside: it only needs a password.</p>
        : open
          ? <Link className="ad-button ad-button--primary" href="/after-hours">Enter After Hours <span aria-hidden="true">↗</span></Link>
          : <p className="ad-muted">The doors open soon. Your invitation will arrive at your email address.</p>}
    </section>
  );
}
