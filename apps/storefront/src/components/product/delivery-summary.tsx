import Link from 'next/link';
import { Fact } from '@/components/ui/fact';
import { BUILT_PHASE } from '@/lib/site-map';

/** Delivery, returns and sizing at a glance on every product page. The facts stay visibly "to be confirmed" until supplied. */
export function DeliverySummary() {
  const pages = BUILT_PHASE >= 5;
  return (
    <section className="ad-delivery" aria-labelledby="delivery-title">
      <h2 id="delivery-title" className="ad-eyebrow">Delivery, returns and size</h2>
      <dl>
        <div><dt>Delivery</dt><dd><Fact id="delivery.window" /></dd></div>
        <div><dt>Delivery charge</dt><dd><Fact id="delivery.rate" /></dd></div>
        <div><dt>Returns</dt><dd><Fact id="returns.window" /></dd></div>
        <div><dt>Exchanges</dt><dd><Fact id="returns.exchange" /></dd></div>
      </dl>
      {pages && (
        <p className="ad-delivery-links">
          <Link className="ad-link" href="/help/size-guide">Size guide</Link>
          <Link className="ad-link" href="/help/shipping">Shipping</Link>
          <Link className="ad-link" href="/help/returns">Returns</Link>
        </p>
      )}
    </section>
  );
}
