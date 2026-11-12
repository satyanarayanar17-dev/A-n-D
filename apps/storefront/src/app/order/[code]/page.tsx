import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { PageShell } from '@/components/site/page-shell';
import { OrderReceipt } from '@/components/order/order-receipt';
import { ClaimAccount } from '@/components/order/claim-account';
import { getOrderView } from '@/lib/checkout-api';
import { viewLines } from '@/lib/order-view';
import { readReceipt, validOrderCode, validReceipt } from '@/lib/receipt';
import '@/styles/pages/purchase.css';

export const dynamic = 'force-dynamic';
// An order page is private to whoever holds its receipt: never indexed, and the emailed link's token is never sent on as a referrer.
export const metadata: Metadata = { title: 'Your order', robots: { index: false, follow: false }, referrer: 'no-referrer' };

/**
 * The confirmation. It opens for the browser that paid (an HttpOnly receipt cookie) or from the link in the
 * confirmation email (?t=). Anyone else is sent to the tracking form, which asks for the order's email address.
 */
export default async function OrderPage({ params, searchParams }: { params: Promise<{ code: string }>; searchParams: Promise<{ t?: string | string[] }> }) {
  const { code } = await params;
  if (!validOrderCode(code)) notFound();
  const { t } = await searchParams;
  const link = typeof t === 'string' && validReceipt(t) ? t : null;
  const receipt = (await readReceipt(code)) ?? link;
  const view = receipt ? await getOrderView(code, { receipt }) : null;

  if (!view?.ok || !view.order) {
    const offline = view?.code === 'UNAVAILABLE';
    return (
      <PageShell chrome="minimal" landmark={false}>
        <main id="main-content" className="ad-container ad-order">
          <div className="ad-empty" role="status">
            <p className="ad-eyebrow ad-eyebrow--accent">Order {code}</p>
            <h1 className="ad-h1">{offline ? <>This order is <em>taking a moment.</em></> : <>We can&rsquo;t open this order <em>from here.</em></>}</h1>
            <p className="ad-muted">{offline ? 'The shop could not be reached. Nothing about your order has changed.' : 'For your privacy an order opens only for the browser that placed it, or with the email address it was placed with.'}</p>
            <div className="ad-empty-actions">
              {offline ? <a className="ad-button ad-button--primary" href={`/order/${code}`}>Try again <span aria-hidden="true">↗</span></a> : <Link className="ad-button ad-button--primary" href={`/track?code=${encodeURIComponent(code)}`}>Look up this order <span aria-hidden="true">↗</span></Link>}
              <Link className="ad-button" href="/shop">Keep exploring</Link>
            </div>
          </div>
        </main>
      </PageShell>
    );
  }

  const order = view.order;
  return (
    <PageShell chrome="minimal" landmark={false}>
      <main id="main-content" className="ad-container ad-order">
        <OrderReceipt order={order} lines={viewLines(order)} context="confirmation"
          claim={order.canClaim && order.claim ? <ClaimAccount code={order.code} emailMasked={order.emailMasked} token={link} /> : null} />
      </main>
    </PageShell>
  );
}
