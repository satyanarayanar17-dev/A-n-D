import { RealmSurface } from '@/components/realm-surface';
import Link from 'next/link';
import { catalog } from '@angels-demons/catalog';
import { ProductImage } from '@/components/product-image';
import { orderProductImage } from '@/lib/product-data';
import { getOrder } from '@/lib/commerce';
import { money } from '@/lib/validation';
import { Header, Footer } from '@/components/shell';
import { CartControls } from '@/components/cart-controls';
import { RealmEmblem } from '@/components/realm-icon';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Your bag' };

export default async function CartPage() {
  const { order, online } = await getOrder();
  return <RealmSurface><Header /><main className="bag-page" id="main-content"><div className="section-heading"><div><p className="eyebrow">A little of each side</p><h1>Your bag.</h1></div><Link className="text-link" href="/collections">Continue exploring <span aria-hidden="true">↗</span></Link></div>{!online ? <div className="empty-bag" role="status"><h2>Your bag is taking a moment.</h2><p>We could not connect to the shop. Your saved bag has not been cleared.</p><a className="primary-button" href="/cart">Try again <span aria-hidden="true">↗</span></a></div> : !order?.lines.length ? <div className="empty-bag"><RealmEmblem className="empty-symbol" /><p className="eyebrow">Room for your next expression</p><h2>A wardrobe begins<br />with <em>one piece.</em></h2><p>Your bag is empty. Find the side that speaks to you.</p><Link className="primary-button" href="/collections">Explore the collection <span aria-hidden="true">↗</span></Link></div> : <div className="bag-layout"><div className="bag-lines">{order.lines.map(line => {
    
    return <article key={line.id} className="bag-line"><Link className="bag-item-art" href={`/products/${line.productVariant.product.slug}`}><ProductImage source={orderProductImage(line.productVariant.product, line.featuredAsset, catalog)} alt={line.productVariant.product.name} width="220" height="260" /></Link><div className="bag-item-copy"><p className="eyebrow">{line.productVariant.product.customFields?.realm ?? 'Collection'}</p><h2><Link href={`/products/${line.productVariant.product.slug}`}>{line.productVariant.product.name}</Link></h2><p>{line.productVariant.name}</p><p className="bag-unit-price">{money(line.unitPriceWithTax, order.currencyCode)} / piece</p><CartControls id={line.id} quantity={line.quantity} title={line.productVariant.product.name} /></div><p className="bag-line-total">{money(line.linePriceWithTax, order.currencyCode)}</p></article>;
  })}</div><aside className="bag-summary" aria-label="Bag summary"><p className="eyebrow">Your selection</p><h2>{order.totalQuantity} {order.totalQuantity === 1 ? 'piece' : 'pieces'}.</h2><dl><div><dt>Item subtotal</dt><dd>{money(order.subTotalWithTax, order.currencyCode)}</dd></div><div><dt>Shipping</dt><dd>Not calculated</dd></div></dl><p className="summary-note">Delivery and your final total are shown at checkout.</p><Link className="primary-button" href="/checkout">Continue to checkout <span aria-hidden="true">↗</span></Link><p className="purchase-note">A verified account is required.</p></aside></div>}</main><Footer /></RealmSurface>;
}
