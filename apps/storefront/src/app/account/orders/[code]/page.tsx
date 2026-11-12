import Link from 'next/link';
import { notFound, redirect } from 'next/navigation';
import { catalog } from '@angels-demons/catalog';
import { PageShell } from '@/components/site/page-shell';
import { Fact } from '@/components/ui/fact';
import { StepForm } from '@/components/checkout/step-form';
import { Field } from '@/components/checkout/fields';
import { OrderLines, type SummaryLine } from '@/components/checkout/order-lines';
import { OrderPayments } from '@/components/order-payments';
import { getCustomer, getOwnedOrder, statusLabel } from '@/lib/customer';
import { decorateOrder, request } from '@/lib/commerce';
import { orderStage } from '@/lib/order-view';
import { sizeLabel } from '@/lib/order-lines';
import { orderProductImage } from '@/lib/product-data';
import { money } from '@/lib/validation';
import { returnAction } from '@/app/checkout/actions';
import '@/styles/pages/purchase.css';
import '@/styles/pages/account.css';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Your order' };
type ReturnRequest = { id: string; reason: string; status: string; staffNote: string | null; createdAt: string };

const STEPS = ['Confirmed', 'On its way', 'Delivered'];
const day = (value: string) => new Date(value).toLocaleDateString('en-IN', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Asia/Kolkata' });

export default async function OrderPage({ params }: { params: Promise<{ code: string }> }) {
  const [{ code }, account] = await Promise.all([params, getCustomer()]);
  if (account.online && !account.customer) redirect('/account');
  let found = null;
  let online = account.online;
  try { if (account.customer) found = await getOwnedOrder(code, account.customer.id); } catch { online = false; }
  if (online && !found) notFound();
  let returns: ReturnRequest[] = [], returnsOnline = true;
  if (found) { try { const data = await request<{ localMyReturnRequests: ReturnRequest[] }>('query MyReturns($id: ID!) { localMyReturnRequests(orderId: $id) { id reason status staffNote createdAt } }', { id: found.id }, { session: true }); returns = data.localMyReturnRequests; } catch { returnsOnline = false; } }

  if (!online || !found) {
    return (
      <PageShell side="both" landmark={false}>
        <main id="main-content" className="ad-container ad-acct">
          <div className="ad-empty">
            <p className="ad-eyebrow ad-eyebrow--accent">Order {code}</p>
            <h1 className="ad-h1">Your order is <em>taking a moment.</em></h1>
            <p className="ad-muted">The shop is unavailable. Please check again before repeating checkout.</p>
            <Link className="ad-button ad-button--primary" href="/account">Back to your account <span aria-hidden="true">↗</span></Link>
          </div>
        </main>
      </PageShell>
    );
  }

  const order = decorateOrder(found);
  const stage = orderStage(order.state);
  const confirmed = !order.active && ['PaymentAuthorized', 'PaymentSettled', 'Shipped', 'Delivered', 'PartiallyShipped', 'PartiallyDelivered'].includes(order.state);
  const refunded = (order.payments ?? []).flatMap(payment => payment.refunds).filter(refund => refund.state === 'Settled').reduce((sum, refund) => sum + refund.total, 0);
  const lines: SummaryLine[] = order.lines.map(line => {
    const product = line.productVariant.product;
    return {
      id: line.id,
      href: `/products/${encodeURIComponent(product.slug)}`,
      image: orderProductImage(product, line.featuredAsset, catalog),
      name: line.display?.name ?? product.name,
      side: line.display?.side ?? null,
      drop: line.display?.dropLabel ?? null,
      variant: sizeLabel(line.productVariant.name),
      quantity: line.quantity,
      price: money(line.linePriceWithTax, order.currencyCode),
    };
  });
  const address = order.shippingAddress;
  return (
    <PageShell side="both" landmark={false}>
      <main id="main-content" className="ad-container ad-acct ad-acct-order">
        <nav className="ad-crumbs" aria-label="Breadcrumb"><Link href="/account#orders">← All your orders</Link></nav>
        <header className="ad-acct-head">
          <div>
            <p className="ad-eyebrow ad-eyebrow--accent">Order <span className="ad-order-code">{order.code}</span></p>
            <h1 className="ad-h1">Your <em>order.</em></h1>
          </div>
          <div className="ad-acct-status">
            <span className="ad-chip ad-chip--planned">{stage.label}</span>
            <p className="ad-muted">{order.orderPlacedAt ? `Placed ${day(order.orderPlacedAt)}` : 'Checkout has not been completed.'}</p>
          </div>
        </header>

        <div className="ad-receipt-grid ad-acct-order-grid">
          <div className="ad-receipt-main">
            {stage.step >= 0 && (
              <ol className="ad-timeline" aria-label="Order progress">
                {STEPS.map((label, index) => <li key={label} data-state={index < stage.step ? 'done' : index === stage.step ? 'current' : 'todo'} aria-current={index === stage.step ? 'step' : undefined}><span>{label}</span></li>)}
              </ol>
            )}
            <section aria-labelledby="order-pieces">
              <h2 id="order-pieces" className="ad-h3">Your <em>pieces.</em></h2>
              <OrderLines lines={lines} />
            </section>
            <dl className="ad-totals ad-totals--receipt">
              <div><dt>Items</dt><dd>{money(order.subTotalWithTax, order.currencyCode)}</dd></div>
              <div><dt>Delivery</dt><dd>{money(order.shippingWithTax, order.currencyCode)}</dd></div>
              {refunded > 0 && <div><dt>Refunded</dt><dd>&minus;{money(refunded, order.currencyCode)}</dd></div>}
              <div className="ad-total"><dt>Total</dt><dd>{money(order.totalWithTax, order.currencyCode)}</dd></div>
            </dl>

            <OrderPayments order={order} />

            <section className="ad-acct-block" aria-labelledby="order-tracking">
              <header><p className="ad-eyebrow">From wardrobe to doorstep</p><h2 id="order-tracking" className="ad-h3">Delivery <em>tracking.</em></h2></header>
              {order.fulfillments?.length ? order.fulfillments.map(fulfillment => (
                <article className="ad-acct-record tracking-card" key={fulfillment.id}>
                  <strong>{statusLabel(fulfillment.state)}</strong>
                  <p>{fulfillment.method}</p>
                  <p className="ad-muted">Tracking reference: {fulfillment.trackingCode || 'Not assigned'}</p>
                </article>
              )) : <p className="ad-muted">No shipment has been created yet. Each update appears here as it is recorded.</p>}
            </section>

            <section className="ad-acct-block" aria-labelledby="order-returns">
              <header><p className="ad-eyebrow">After your order</p><h2 id="order-returns" className="ad-h3">Return <em>requests.</em></h2></header>
              {!returnsOnline && <p className="ad-muted" role="status">Return requests are temporarily unavailable.</p>}
              {returns.map(item => (
                <article className="ad-acct-record return-card" key={item.id} role="status" aria-label="Return request status">
                  <strong>{statusLabel(item.status)}</strong>
                  <p>{item.reason}</p>
                  {item.staffNote && <p className="ad-muted">Note from our team: {item.staffNote}</p>}
                  <small className="ad-muted">{day(item.createdAt)}</small>
                </article>
              ))}
              {confirmed && returnsOnline && !returns.length ? (
                <StepForm action={returnAction} label="Request a return">
                  <input type="hidden" name="orderCode" value={order.code} />
                  <Field id="return-reason" label="Reason for return" wide hint="Tell us what happened, in at least 10 characters."><textarea id="return-reason" name="reason" minLength={10} maxLength={1000} required rows={4} /></Field>
                  <p className="ad-muted ad-fine">This sends a request for review. It does not approve a refund or schedule a collection.</p>
                </StepForm>
              ) : !returns.length && <p className="ad-muted">A return can be requested once your order is confirmed.</p>}
            </section>
          </div>

          <aside className="ad-receipt-side" aria-label="Delivery and help">
            {address && (
              <section>
                <h2 className="ad-eyebrow">Delivering to</h2>
                <address className="ad-address">
                  {address.fullName}<br />{address.streetLine1}{address.streetLine2 ? <>, {address.streetLine2}</> : null}<br />
                  {[address.city, address.province, address.postalCode].filter(Boolean).join(', ')}<br />{address.country}
                </address>
              </section>
            )}
            <section>
              <h2 className="ad-eyebrow">Need a hand?</h2>
              <p className="ad-muted">Quote your order number. <Fact id="support.email" /></p>
            </section>
          </aside>
        </div>
      </main>
    </PageShell>
  );
}
