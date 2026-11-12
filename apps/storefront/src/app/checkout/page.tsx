import Link from 'next/link';
import { catalog } from '@angels-demons/catalog';
import { PageShell } from '@/components/site/page-shell';
import { Fact } from '@/components/ui/fact';
import { StepForm } from '@/components/checkout/step-form';
import { AddressFieldset, Field } from '@/components/checkout/fields';
import { Progress, Step, type StepState } from '@/components/checkout/step';
import { SummaryShell } from '@/components/checkout/summary';
import { OrderLines, type SummaryLine } from '@/components/checkout/order-lines';
import { PaymentPanel } from '@/components/checkout/payment-panel';
import { getCheckout, getCustomer } from '@/lib/customer';
import { getPaymentConfig } from '@/lib/checkout-api';
import { orderProductImage } from '@/lib/product-data';
import { sizeLabel } from '@/lib/order-lines';
import { BUILT_PHASE } from '@/lib/site-map';
import { money } from '@/lib/validation';
import { checkoutAddressAction, contactAction, shippingAction } from './actions';
import '@/styles/pages/purchase.css';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Checkout' };

export default async function CheckoutPage() {
  const [account, checkout, config] = await Promise.all([getCustomer(), getCheckout(), getPaymentConfig()]);
  const { customer } = account;
  const { order, methods, countries, online } = checkout;

  if (!online) {
    return (
      <PageShell chrome="minimal" landmark={false}>
        <main id="main-content" className="ad-container ad-checkout">
          <div className="ad-empty" role="status">
            <h1 className="ad-h1">Checkout is <em>taking a moment.</em></h1>
            <p className="ad-muted">The shop could not be reached. Nothing has been charged and your bag has not changed.</p>
            <a className="ad-button ad-button--primary" href="/checkout">Try again <span aria-hidden="true">↗</span></a>
          </div>
        </main>
      </PageShell>
    );
  }
  if (!order?.lines.length) {
    return (
      <PageShell chrome="minimal" landmark={false}>
        <main id="main-content" className="ad-container ad-checkout">
          <div className="ad-empty">
            <p className="ad-eyebrow ad-eyebrow--accent">Checkout</p>
            <h1 className="ad-h1">Your bag is <em>empty.</em></h1>
            <p className="ad-muted">Choose a piece first. If you have just paid, your confirmation is on its way to your email, and you can look an order up with its number.</p>
            <div className="ad-empty-actions">
              <Link className="ad-button ad-button--primary" href="/shop">Shop all <span aria-hidden="true">↗</span></Link>
              <Link className="ad-button" href="/track">Find an order</Link>
            </div>
          </div>
        </main>
      </PageShell>
    );
  }

  const awaiting = order.state !== 'AddingItems';
  const hasContact = !!order.customer;
  const hasAddress = !!order.shippingAddress?.streetLine1;
  const hasDelivery = order.shippingLines.length > 0;
  const stateOf = (done: boolean, ready: boolean): StepState => done ? 'done' : ready ? 'active' : 'todo';
  const states = {
    contact: stateOf(hasContact, true),
    address: stateOf(hasAddress, hasContact),
    delivery: stateOf(hasDelivery, hasAddress),
    payment: stateOf(false, hasContact && hasAddress && hasDelivery),
  };
  const lines: SummaryLine[] = order.lines.map(line => ({
    id: line.id,
    href: `/products/${encodeURIComponent(line.productVariant.product.slug)}`,
    image: orderProductImage(line.productVariant.product, line.featuredAsset, catalog),
    name: line.display?.name ?? line.productVariant.product.name,
    side: line.display?.side ?? null,
    drop: line.display?.dropLabel ?? null,
    variant: sizeLabel(line.productVariant.name),
    quantity: line.quantity,
    price: money(line.linePriceWithTax, order.currencyCode),
  }));
  const contactName = order.customer ? `${order.customer.firstName} ${order.customer.lastName}`.trim() : '';
  const savedAddress = customer?.addresses.find(item => item.defaultShippingAddress) ?? customer?.addresses[0];
  const legal = BUILT_PHASE >= 5;

  return (
    <PageShell chrome="minimal" landmark={false}>
      <main id="main-content" className="ad-container ad-checkout">
        <header className="ad-checkout-head">
          <div>
            <p className="ad-eyebrow ad-eyebrow--accent">Checkout</p>
            <h1 className="ad-h1">Make it <em>yours.</em></h1>
          </div>
          <Link className="ad-link" href="/cart">← Back to your bag</Link>
        </header>
        <Progress steps={[
          { id: 'checkout-contact', label: 'Contact', state: states.contact },
          { id: 'checkout-address', label: 'Address', state: states.address },
          { id: 'checkout-delivery', label: 'Delivery', state: states.delivery },
          { id: 'checkout-payment', label: 'Payment', state: states.payment },
        ]} />
        <div className="ad-checkout-grid">
          <div className="ad-steps">
            <Step id="checkout-contact" index={1} title="Contact" state={states.contact}
              summary={hasContact ? <p><strong>{contactName}</strong><br />{order.customer!.emailAddress}{customer ? <><br /><span className="ad-muted">Signed in to your account</span></> : null}</p> : <p className="ad-muted">No account needed. We use this to send your order confirmation.</p>}>
              {!hasContact && !awaiting ? (
                <>
                  <StepForm action={contactAction} label="Continue to address">
                    <div className="ad-form-grid">
                      <Field id="contact-first" label="First name"><input id="contact-first" name="firstName" autoComplete="given-name" required maxLength={80} /></Field>
                      <Field id="contact-last" label="Last name"><input id="contact-last" name="lastName" autoComplete="family-name" required maxLength={80} /></Field>
                      <Field id="contact-email" label="Email address" wide hint="Your confirmation and tracking link are sent here."><input id="contact-email" name="emailAddress" type="email" autoComplete="email" required maxLength={254} /></Field>
                      <Field id="contact-phone" label="Phone (optional)" wide><input id="contact-phone" name="phoneNumber" type="tel" autoComplete="tel" maxLength={30} /></Field>
                    </div>
                  </StepForm>
                  <p className="ad-step-aside">Already have an account? <Link className="ad-text-link" href="/account?next=/checkout">Sign in</Link></p>
                </>
              ) : hasContact && !customer && !awaiting ? (
                <details className="ad-step-edit">
                  <summary>Change contact details</summary>
                  <StepForm action={contactAction} label="Save contact details">
                    <div className="ad-form-grid">
                      <Field id="contact-first" label="First name"><input id="contact-first" name="firstName" autoComplete="given-name" defaultValue={order.customer!.firstName} required maxLength={80} /></Field>
                      <Field id="contact-last" label="Last name"><input id="contact-last" name="lastName" autoComplete="family-name" defaultValue={order.customer!.lastName} required maxLength={80} /></Field>
                      <Field id="contact-email" label="Email address" wide><input id="contact-email" name="emailAddress" type="email" autoComplete="email" defaultValue={order.customer!.emailAddress} required maxLength={254} /></Field>
                      <Field id="contact-phone" label="Phone (optional)" wide><input id="contact-phone" name="phoneNumber" type="tel" autoComplete="tel" maxLength={30} /></Field>
                    </div>
                  </StepForm>
                </details>
              ) : null}
            </Step>

            <Step id="checkout-address" index={2} title="Delivery address" state={states.address}
              summary={hasAddress ? <address className="ad-address">{order.shippingAddress!.fullName}<br />{order.shippingAddress!.streetLine1}{order.shippingAddress!.streetLine2 ? <>, {order.shippingAddress!.streetLine2}</> : null}<br />{order.shippingAddress!.city}, {order.shippingAddress!.province} {order.shippingAddress!.postalCode}<br />{order.shippingAddress!.country}</address> : !hasContact ? <p className="ad-muted">Add your contact details first.</p> : null}>
              {hasContact && !awaiting ? (
                hasAddress ? (
                  <details className="ad-step-edit">
                    <summary>Change address</summary>
                    <StepForm action={checkoutAddressAction} label="Save address"><AddressFieldset prefix="checkout" countries={countries} values={{ ...order.shippingAddress }} /></StepForm>
                  </details>
                ) : (
                  <>
                    {customer?.addresses.length ? (
                      <StepForm action={checkoutAddressAction} label="Use this saved address" className="ad-form--saved">
                        <Field id="saved-address" label="Saved addresses">
                          <select id="saved-address" name="savedAddressId" defaultValue={savedAddress?.id}>{customer.addresses.map(item => <option key={item.id} value={item.id}>{item.fullName} · {item.streetLine1} · {item.city}</option>)}</select>
                        </Field>
                      </StepForm>
                    ) : null}
                    <StepForm action={checkoutAddressAction} label="Save address and continue">
                      <AddressFieldset prefix="checkout" countries={countries} values={{ fullName: contactName, phoneNumber: undefined }} />
                    </StepForm>
                  </>
                )
              ) : null}
            </Step>

            <Step id="checkout-delivery" index={3} title="Delivery" state={states.delivery}
              summary={hasDelivery ? <p><strong>{order.shippingLines[0].shippingMethod.name}</strong><br /><span className="ad-muted">{money(order.shippingWithTax, order.currencyCode)} · <Fact id="delivery.window" /></span></p> : !hasAddress ? <p className="ad-muted">Save your address to choose a delivery method.</p> : null}>
              {hasAddress && !awaiting ? (
                methods.length ? (
                  <StepForm action={shippingAction} label={hasDelivery ? 'Update delivery' : 'Continue to payment'}>
                    <fieldset className="ad-choices">
                      <legend className="ad-visually-hidden">Delivery method</legend>
                      {methods.map(method => (
                        <label className="ad-choice" key={method.id}>
                          <input type="radio" name="shippingMethodId" value={method.id} defaultChecked={order.shippingLines[0]?.shippingMethod.id === method.id || methods.length === 1} required />
                          <span className="ad-choice-title">{method.name}</span>
                          <small>{method.description || 'Delivered to your address'}</small>
                          <strong>{money(method.priceWithTax, order.currencyCode)}</strong>
                        </label>
                      ))}
                    </fieldset>
                    <p className="ad-step-aside"><Fact id="delivery.window" /> <Fact id="delivery.rate" /></p>
                  </StepForm>
                ) : <p className="ad-muted">No delivery method is available for this address.</p>
              ) : null}
            </Step>

            <Step id="checkout-payment" index={4} title="Payment" state={states.payment}>
              {states.payment === 'active' ? (
                <>
                  <PaymentPanel config={config} orderId={order.id} orderCode={order.code} total={money(order.totalWithTax, order.currencyCode)} contact={order.customer ? { name: contactName, email: order.customer.emailAddress } : null} />
                  <p className="ad-step-aside">
                    {legal ? <>By paying you accept our <Link className="ad-text-link" href="/terms">Terms</Link> and <Link className="ad-text-link" href="/privacy">Privacy Policy</Link>.</> : <>Terms and privacy wording is being finalised.</>}
                  </p>
                </>
              ) : <p className="ad-muted">Complete your contact details, address and delivery to pay.</p>}
            </Step>
          </div>

          <SummaryShell quantity={order.totalQuantity} total={money(order.totalWithTax, order.currencyCode)}>
            <p className="ad-eyebrow">Your selection</p>
            <h2 className="ad-h3">{order.totalQuantity} {order.totalQuantity === 1 ? 'piece' : 'pieces'}</h2>
            <OrderLines lines={lines} />
            <dl className="ad-totals">
              <div><dt>Items</dt><dd>{money(order.subTotalWithTax, order.currencyCode)}</dd></div>
              <div><dt>Delivery</dt><dd>{hasDelivery ? money(order.shippingWithTax, order.currencyCode) : 'Chosen next'}</dd></div>
              <div className="ad-total"><dt>Total</dt><dd>{money(order.totalWithTax, order.currencyCode)}</dd></div>
            </dl>
            <p className="ad-summary-note"><Fact id="pricing.final" /> Prices are samples and totals are calculated by the shop. This store is in development: payments run against a test gateway and no real money moves.</p>
          </SummaryShell>
        </div>
      </main>
    </PageShell>
  );
}
