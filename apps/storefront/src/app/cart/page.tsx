import Link from 'next/link';
import { catalog } from '@angels-demons/catalog';
import { PageShell } from '@/components/site/page-shell';
import { ProductImage } from '@/components/product-image';
import { CartControls } from '@/components/cart-controls';
import { BrandMark } from '@/components/brand/brand-mark';
import { Fact } from '@/components/ui/fact';
import { getOrder } from '@/lib/commerce';
import { orderProductImage } from '@/lib/product-data';
import { sizeLabel } from '@/lib/order-lines';
import { realmLabel } from '@/lib/side';
import { money } from '@/lib/validation';
import '@/styles/pages/purchase.css';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Your bag' };

export default async function CartPage() {
  const { order, online } = await getOrder();
  return (
    <PageShell landmark={false}>
      <main id="main-content" className="ad-container ad-cart">
        <header className="ad-cart-head">
          <div>
            <p className="ad-eyebrow ad-eyebrow--accent">A little of each side</p>
            <h1 className="ad-h1">Your bag.</h1>
          </div>
          <Link className="ad-link" href="/shop">Continue shopping <span className="ad-arrow" aria-hidden="true">↗</span></Link>
        </header>

        {!online ? (
          <div className="ad-empty" role="status">
            <h2 className="ad-h2">Your bag is <em>taking a moment.</em></h2>
            <p className="ad-muted">We could not connect to the shop. Your saved bag has not been cleared.</p>
            <a className="ad-button ad-button--primary" href="/cart">Try again <span aria-hidden="true">↗</span></a>
          </div>
        ) : !order?.lines.length ? (
          <div className="ad-empty ad-empty--bag">
            <BrandMark className="ad-empty-emblem" />
            <p className="ad-eyebrow">Room for your next expression</p>
            <h2 className="ad-h2">A wardrobe begins <em>with one piece.</em></h2>
            <p className="ad-muted">Your bag is empty. Find the side that speaks to you.</p>
            <div className="ad-empty-actions">
              <Link className="ad-button ad-button--primary" href="/shop">Shop all <span aria-hidden="true">↗</span></Link>
              <Link className="ad-button" href="/track">Find an order</Link>
            </div>
          </div>
        ) : (
          <div className="ad-cart-grid">
            <ul className="ad-cart-lines" aria-label="Pieces in your bag">
              {order.lines.map(line => {
                const product = line.productVariant.product;
                const side = line.display?.side ?? null;
                const name = line.display?.name ?? product.name;
                const other = line.display?.otherSide ?? null;
                return (
                  <li className="ad-cart-line" key={line.id} data-line-side={side ?? undefined}>
                    <Link className="ad-cart-art" href={`/products/${product.slug}`}><ProductImage source={orderProductImage(product, line.featuredAsset, catalog)} alt={name} width="220" height="260" /></Link>
                    <div className="ad-cart-copy">
                      <div className="ad-cart-title">
                        {side && <span className="ad-side-tag">{realmLabel(side)}</span>}
                        <h2 className="ad-h3"><Link href={`/products/${product.slug}`}>{name}</Link></h2>
                        <p className="ad-muted">{sizeLabel(line.productVariant.name)}{line.display?.dropLabel ? ` · ${line.display.dropLabel}` : ''}</p>
                        <p className="ad-cart-unit">{money(line.unitPriceWithTax, order.currencyCode)} each</p>
                      </div>
                      <CartControls id={line.id} quantity={line.quantity} title={name} />
                      {other && <Link className="ad-cart-other" href={`/products/${other.slug}`}>Wear the other side: {other.name} <span aria-hidden="true">⇄</span></Link>}
                    </div>
                    <strong className="ad-cart-total">{money(line.linePriceWithTax, order.currencyCode)}</strong>
                  </li>
                );
              })}
            </ul>
            <aside className="ad-summary ad-summary--cart" aria-label="Bag summary">
              <div className="ad-summary-body">
                <p className="ad-eyebrow">Your selection</p>
                <h2 className="ad-h3">{order.totalQuantity} {order.totalQuantity === 1 ? 'piece' : 'pieces'}</h2>
                <dl className="ad-totals">
                  <div><dt>Items</dt><dd>{money(order.subTotalWithTax, order.currencyCode)}</dd></div>
                  <div><dt>Delivery</dt><dd>Added at checkout</dd></div>
                  <div className="ad-total"><dt>Subtotal</dt><dd>{money(order.subTotalWithTax, order.currencyCode)}</dd></div>
                </dl>
                <Link className="ad-button ad-button--primary ad-summary-cta" href="/checkout">Checkout <span aria-hidden="true">↗</span></Link>
                <p className="ad-summary-note">No account needed: check out as a guest, or sign in at checkout.</p>
                <p className="ad-summary-note"><Fact id="pricing.final" /> Prices are samples.</p>
              </div>
            </aside>
          </div>
        )}
      </main>
    </PageShell>
  );
}
