import { RealmSurface } from '@/components/realm-surface';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { catalog } from '@angels-demons/catalog';
import { Header, Footer } from '@/components/shell';
import { ActionForm } from '@/components/action-form';
import { AddressFields } from '@/components/address-fields';
import { PaymentSimulator } from '@/components/payment-simulator';
import { ProductImage } from '@/components/product-image';
import { CheckoutSummary } from '@/components/checkout-summary';
import { getCustomer, getCheckout } from '@/lib/customer';
import { orderProductImage } from '@/lib/product-data';
import { money } from '@/lib/validation';
import { checkoutAddressAction, shippingAction } from './actions';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Checkout' };

export default async function CheckoutPage() {
  const { customer, online: accountOnline } = await getCustomer();
  if (accountOnline && !customer?.user?.verified) redirect('/account?next=/checkout');
  const { order, methods, countries, online } = await getCheckout();
  const hasAddress = !!order?.shippingAddress?.streetLine1;
  const hasDelivery = !!order?.shippingLines.length;
  const currentStep = !hasAddress ? 1 : !hasDelivery ? 2 : 3;

  return <RealmSurface><Header /><main id="main-content" className="customer-page checkout-page">
    <div className="section-heading">
      <div><p className="eyebrow">Checkout</p><h1>Make it <em>yours.</em></h1></div>
      <Link href="/cart" className="text-link">Back to your bag ↗</Link>
    </div>
    {!online || !accountOnline ? <div className="empty-bag">
      <h2>Checkout is taking a moment.</h2><p>The shop could not be reached. No payment result has been confirmed.</p>
      <a className="primary-button" href="/checkout">Try again ↗</a>
    </div> : !order?.lines.length ? <div className="empty-bag">
      <h2>Your bag is empty.</h2><p>If you just completed a simulation, your order will appear in your account.</p>
      <Link className="primary-button" href="/account#orders">View your orders ↗</Link>
      <Link href="/collections">Explore the collection</Link>
    </div> : <>
      <ol className="checkout-progress" aria-label="Checkout progress">
        <li><a href="#checkout-address" aria-current={currentStep === 1 ? 'step' : undefined}><span className="step-number">01</span>Address</a></li>
        <li><a href="#checkout-delivery" aria-current={currentStep === 2 ? 'step' : undefined}><span className="step-number">02</span>Delivery</a></li>
        <li><a href="#checkout-review" aria-current={currentStep === 3 ? 'step' : undefined}><span className="step-number">03</span>Review</a></li>
      </ol>
      <div className="checkout-layout">
        <div className="checkout-steps">
          <section className="checkout-step" id="checkout-address" aria-labelledby="address-heading">
            <p className="eyebrow">01 / Address</p><h2 id="address-heading">A place to arrive.</h2>
            <p className="muted-copy">Signed in as {customer?.emailAddress}. For this local preview, the shipping address is also the billing address.</p>
            {order.state === 'AddingItems' ? <>
              {customer?.addresses.length ? <ActionForm action={checkoutAddressAction} label="Use saved address">
                <label>Saved address<select name="savedAddressId" defaultValue={customer.addresses.find(item => item.defaultShippingAddress)?.id ?? customer.addresses[0].id}>
                  {customer.addresses.map(item => <option key={item.id} value={item.id}>{item.fullName} · {item.streetLine1} · {item.city}</option>)}
                </select></label>
              </ActionForm> : null}
              <details className="product-disclosure" open={!hasAddress}>
                <summary>{hasAddress ? 'Edit shipping address' : 'Enter a shipping address'}<span>+</span></summary>
                <ActionForm action={checkoutAddressAction} label="Save checkout address">
                  <AddressFields countries={countries} values={order.shippingAddress ? { ...order.shippingAddress } : { fullName: `${customer?.firstName ?? ''} ${customer?.lastName ?? ''}` }} prefix="checkout" />
                </ActionForm>
              </details>
            </> : <p className="muted-copy">The address is locked while this order awaits a simulation result.</p>}
            {hasAddress && <address className="address-summary">
              {order.shippingAddress!.fullName}<br />{order.shippingAddress!.streetLine1}<br />
              {order.shippingAddress!.city}, {order.shippingAddress!.province} {order.shippingAddress!.postalCode}<br />{order.shippingAddress!.country}
            </address>}
          </section>
          <section className="checkout-step" id="checkout-delivery" aria-labelledby="delivery-heading">
            <p className="eyebrow">02 / Delivery</p><h2 id="delivery-heading">The journey to you.</h2>
            {!hasAddress ? <p className="muted-copy">Save an address to choose delivery.</p>
              : order.state !== 'AddingItems' && hasDelivery ? <p>{order.shippingLines[0].shippingMethod.name}</p>
              : methods.length ? <ActionForm action={shippingAction} label="Confirm delivery">
                <fieldset className="delivery-options"><legend>Available delivery methods</legend>
                  {methods.map(method => <label key={method.id}>
                    <input type="radio" name="shippingMethodId" value={method.id} defaultChecked={order.shippingLines[0]?.shippingMethod.id === method.id || methods.length === 1} required />
                    <span>{method.name}<small>{money(method.priceWithTax, order.currencyCode)} · Local delivery fixture</small></span>
                  </label>)}
                </fieldset>
              </ActionForm> : <p className="muted-copy">No delivery method is available for this address.</p>}
          </section>
          <section className="checkout-step" id="checkout-review" aria-label="Review and local simulation">
            <p className="eyebrow">03 / Review & local simulation</p>
            {hasAddress && hasDelivery ? <PaymentSimulator orderId={order.id} orderCode={order.code} />
              : <p className="muted-copy">Save your address and confirm delivery before starting the payment simulation.</p>}
          </section>
        </div>
        <CheckoutSummary quantity={order.totalQuantity} total={money(order.totalWithTax, order.currencyCode)}>
          <p className="eyebrow">Your selection</p><h2>{order.totalQuantity} {order.totalQuantity === 1 ? 'piece' : 'pieces'}.</h2>
          <div className="checkout-summary-lines">{order.lines.map(line => <div className="checkout-line" key={line.id}>
            <Link className="checkout-line-art" href={`/products/${line.productVariant.product.slug}`} tabIndex={-1} aria-hidden="true">
              <ProductImage source={orderProductImage(line.productVariant.product, line.featuredAsset, catalog)} alt="" width="90" height="110" />
            </Link>
            <div className="checkout-line-copy">
              <Link href={`/products/${line.productVariant.product.slug}`}>{line.productVariant.product.name}</Link>
              <span>{line.productVariant.name} · Qty {line.quantity}</span>
              <strong>{money(line.linePriceWithTax, order.currencyCode)}</strong>
            </div>
          </div>)}</div>
          <dl>
            <div><dt>Items</dt><dd>{money(order.subTotalWithTax, order.currencyCode)}</dd></div>
            <div><dt>Delivery</dt><dd>{hasDelivery ? money(order.shippingWithTax, order.currencyCode) : 'Choose a method'}</dd></div>
            <div className="checkout-total"><dt>Total</dt><dd>{money(order.totalWithTax, order.currencyCode)}</dd></div>
          </dl>
          <p className="purchase-note">Prices, taxes, inventory and delivery are local test fixtures. All totals are calculated by the commerce server. This is not a live sale.</p>
        </CheckoutSummary>
      </div>
    </>}
  </main><Footer /></RealmSurface>;
}
