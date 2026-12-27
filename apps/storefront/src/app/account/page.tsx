import Link from 'next/link';
import { PageShell } from '@/components/site/page-shell';
import { StepForm } from '@/components/checkout/step-form';
import { AddressFieldset, Field } from '@/components/checkout/fields';
import { AuthExperience } from '@/components/auth-experience';
import { LoginForm, RegisterForm } from '@/components/account-forms';
import { getCustomer } from '@/lib/customer';
import { orderStage } from '@/lib/order-view';
import { money } from '@/lib/validation';
import { profileAction, addressAction, logoutAction } from './actions';
import '@/styles/pages/purchase.css';
import '@/styles/pages/account.css';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Your account' };

const placed = (value: string | null) => value ? new Date(value).toLocaleDateString('en-IN', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Asia/Kolkata' }) : 'Order in progress';

export default async function Account({ searchParams }: { searchParams: Promise<{ next?: string; page?: string; loggedout?: string; mode?: string }> }) {
  const params = await searchParams;
  const page = Math.max(1, Math.min(10000, Number.parseInt(params.page ?? '1', 10) || 1));
  const { customer, online } = await getCustomer((page - 1) * 20);
  const notice = params.loggedout === 'local'
    ? <p className="ad-acct-notice" role="status">Signed out of this browser. The shop could not confirm server session revocation; try again when it reconnects if you use a shared device.</p>
    : params.loggedout === '1' ? <p className="ad-acct-notice" role="status">You have been signed out.</p> : null;

  if (!online) {
    return (
      <PageShell side="both" landmark={false}>
        <main id="main-content" className="ad-container ad-acct">
          {notice}
          <div className="ad-empty">
            <p className="ad-eyebrow ad-eyebrow--accent">A space of your own</p>
            <h1 className="ad-h1">Your account is <em>taking a moment.</em></h1>
            <p className="ad-muted">The shop is unavailable. Your account information has not been changed.</p>
            <a className="ad-button ad-button--primary" href="/account">Try again <span aria-hidden="true">↗</span></a>
          </div>
        </main>
      </PageShell>
    );
  }

  if (!customer) {
    return (
      <PageShell side="both" landmark={false} reads="account">
        <main id="main-content" className="ad-acct ad-acct--auth">
          {notice && <div className="ad-container ad-acct-notice-row">{notice}</div>}
          <AuthExperience next={params.next} initialMode={params.mode === 'register' ? 'register' : 'login'} login={<LoginForm next={params.next} />} register={<RegisterForm />} />
        </main>
      </PageShell>
    );
  }

  const orders = customer.orders.items.filter(order => !order.active);
  return (
    <PageShell side="both" landmark={false}>
      <main id="main-content" className="ad-container ad-acct">
        {notice && <div className="ad-acct-notice-row">{notice}</div>}
        <header className="ad-acct-head">
          <div>
            <p className="ad-eyebrow ad-eyebrow--accent">A space of your own</p>
            <h1 className="ad-h1">Hello, <em>{customer.firstName}.</em></h1>
          </div>
          <form action={logoutAction}><button type="submit" className="ad-button">Sign out <span aria-hidden="true">↗</span></button></form>
        </header>
        <nav className="ad-acct-nav" aria-label="Account sections">
          <a href="#orders">Your orders</a>
          <a href="#profile">Profile</a>
          <a href="#addresses">Address book</a>
          <Link href="/checkout">Checkout <span aria-hidden="true">↗</span></Link>
        </nav>

        <section id="orders" className="ad-acct-section" aria-labelledby="orders-title">
          <header className="ad-acct-section-head">
            <p className="ad-eyebrow">Your wardrobe, over time</p>
            <h2 id="orders-title" className="ad-h2">Order <em>history.</em></h2>
          </header>
          {orders.length ? (
            <div className="order-list">
              {orders.map(order => (
                <Link className="ad-order-row" href={`/account/orders/${order.code}`} key={order.id}>
                  <span className="ad-order-row-main"><strong>{order.code}</strong><small>{placed(order.orderPlacedAt)}</small></span>
                  <span className="ad-chip ad-chip--planned">{orderStage(order.state).label}</span>
                  <span className="ad-order-row-total">{money(order.totalWithTax, order.currencyCode)}</span>
                  <span className="ad-order-row-go" aria-hidden="true">↗</span>
                </Link>
              ))}
            </div>
          ) : (
            <div className="ad-acct-empty">
              <p className="ad-muted">No completed checkout yet. Your next expression is waiting in the collection.</p>
              <Link className="ad-button" href="/shop">Shop all <span aria-hidden="true">↗</span></Link>
            </div>
          )}
          {(page > 1 || customer.orders.totalItems > page * 20) && (
            <nav className="ad-pager" aria-label="Order pages">
              {page > 1 ? <Link className="ad-link" href={`/account?page=${page - 1}#orders`}>← Previous</Link> : <span />}
              {customer.orders.totalItems > page * 20 && <Link className="ad-link" href={`/account?page=${page + 1}#orders`}>More orders →</Link>}
            </nav>
          )}
        </section>

        <div className="ad-acct-cols">
          <section id="profile" className="ad-acct-card" aria-labelledby="profile-title">
            <h2 id="profile-title" className="ad-h3">Your <em>details.</em></h2>
            <p className="ad-acct-email">{customer.emailAddress} <span className="ad-chip ad-chip--planned">Verified account</span></p>
            <StepForm action={profileAction} label="Save profile">
              <div className="ad-form-grid">
                <Field id="profile-first" label="First name"><input id="profile-first" name="firstName" defaultValue={customer.firstName} required maxLength={80} autoComplete="given-name" /></Field>
                <Field id="profile-last" label="Last name"><input id="profile-last" name="lastName" defaultValue={customer.lastName} required maxLength={80} autoComplete="family-name" /></Field>
                <Field id="profile-phone" label="Phone (optional)" wide><input id="profile-phone" name="phoneNumber" type="tel" defaultValue={customer.phoneNumber ?? ''} maxLength={30} autoComplete="tel" /></Field>
              </div>
            </StepForm>
            <Link className="ad-text-link ad-acct-aside-link" href="/account/forgot">Reset your password</Link>
          </section>

          <section id="addresses" className="ad-acct-card" aria-labelledby="addresses-title">
            <h2 id="addresses-title" className="ad-h3">Address <em>book.</em></h2>
            {customer.addresses.map(item => (
              <details className="ad-acct-address" key={item.id}>
                <summary>
                  <span className="ad-acct-address-name"><strong>{item.fullName || item.streetLine1}</strong><small>{item.streetLine1} · {item.city} {item.postalCode}</small></span>
                  <span className="ad-acct-address-tag">{item.defaultShippingAddress ? 'Default' : 'Edit'}</span>
                </summary>
                <div className="ad-acct-address-body">
                  <StepForm action={addressAction} label="Update address">
                    <input type="hidden" name="id" value={item.id} />
                    <AddressFieldset values={{ ...item, countryCode: item.country.code }} countries={[]} prefix={`address-${item.id}`} />
                    <label className="ad-check"><input type="checkbox" name="defaultShippingAddress" defaultChecked={item.defaultShippingAddress} /><span>Default shipping address</span></label>
                  </StepForm>
                  <StepForm action={addressAction} label="Delete address" tone="quiet">
                    <input type="hidden" name="id" value={item.id} />
                    <input type="hidden" name="operation" value="delete" />
                  </StepForm>
                </div>
              </details>
            ))}
            <details className="ad-acct-address" open={!customer.addresses.length}>
              <summary>
                <span className="ad-acct-address-name"><strong>Add a new address</strong></span>
              </summary>
              <div className="ad-acct-address-body">
                <StepForm action={addressAction} label="Save address">
                  <AddressFieldset countries={[]} prefix="new-address" />
                  <label className="ad-check"><input type="checkbox" name="defaultShippingAddress" /><span>Default shipping address</span></label>
                </StepForm>
              </div>
            </details>
          </section>
        </div>
      </main>
    </PageShell>
  );
}
