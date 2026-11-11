import { RealmSurface } from '@/components/realm-surface';
import Link from 'next/link';
import { Header, Footer } from '@/components/shell';
import { ActionForm } from '@/components/action-form';
import { resetAction } from '../actions';
export const dynamic = 'force-dynamic';
export const metadata = { title: 'Choose a new password', referrer: 'no-referrer' as const };
export default async function ResetPage({ searchParams }: { searchParams: Promise<{ token?: string }> }) { const { token } = await searchParams; return <RealmSurface><Header /><main id="main-content" className="customer-page narrow-page"><p className="eyebrow">A fresh start</p><h1>A new password.</h1><ActionForm action={resetAction} label="Reset password"><label>Reset token<input name="token" defaultValue={token?.slice(0, 1000) ?? ''} required maxLength={1000} autoComplete="off" spellCheck={false} /></label><label>New password <span className="field-note">12+ characters</span><input name="password" type="password" autoComplete="new-password" required minLength={12} maxLength={72} /></label></ActionForm><Link className="text-link" href="/account">Back to account ↗</Link></main><Footer /></RealmSurface>; }
