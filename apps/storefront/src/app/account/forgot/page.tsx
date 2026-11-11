import { RealmSurface } from '@/components/realm-surface';
import Link from 'next/link';
import { Header, Footer } from '@/components/shell';
import { ActionForm } from '@/components/action-form';
import { forgotAction } from '../actions';
export const metadata = { title: 'Reset your password' };
export default function ForgotPage() { return <RealmSurface><Header /><main id="main-content" className="customer-page narrow-page"><p className="eyebrow">Return to your space</p><h1>Forgot your password?</h1><p>Enter your account email to request a reset message.</p><ActionForm action={forgotAction} label="Request reset"><label>Email address<input name="emailAddress" type="email" required maxLength={254} autoComplete="email" /></label></ActionForm><p className="purchase-note">Messages are written to the private local email outbox for an administrator to retrieve. No external email is sent.</p><Link className="text-link" href="/account/reset-password">Enter a reset token ↗</Link><Link className="text-link" href="/account">Back to sign in ↗</Link></main><Footer /></RealmSurface>; }
