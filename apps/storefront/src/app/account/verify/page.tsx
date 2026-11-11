import { RealmSurface } from '@/components/realm-surface';
import Link from 'next/link';
import { Header, Footer } from '@/components/shell';
import { ActionForm } from '@/components/action-form';
import { verifyAction } from '../actions';
export const dynamic = 'force-dynamic';
export const metadata = { title: 'Verify your email', referrer: 'no-referrer' as const };
export default async function VerifyPage({ searchParams }: { searchParams: Promise<{ token?: string }> }) { const { token } = await searchParams; return <RealmSurface><Header /><main id="main-content" className="customer-page narrow-page"><p className="eyebrow">A space of your own</p><h1>Verify your email.</h1><p>Use the verification token from your message to activate your account.</p><ActionForm action={verifyAction} label="Verify account"><label>Verification token<input name="token" defaultValue={token?.slice(0, 1000) ?? ''} required maxLength={1000} autoComplete="off" spellCheck={false} /></label></ActionForm><Link className="text-link" href="/account">Back to account ↗</Link></main><Footer /></RealmSurface>; }
