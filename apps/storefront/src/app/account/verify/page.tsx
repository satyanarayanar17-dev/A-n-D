import Link from 'next/link';
import { PageShell } from '@/components/site/page-shell';
import { StepForm } from '@/components/checkout/step-form';
import { Field } from '@/components/checkout/fields';
import { verifyAction } from '../actions';
import '@/styles/pages/purchase.css';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Choose your password', referrer: 'no-referrer' as const, robots: { index: false } };

/** The link in the email lands here. Choosing the password is what proves the mailbox is yours. */
export default async function VerifyPage({ searchParams }: { searchParams: Promise<{ token?: string | string[] }> }) {
  const { token } = await searchParams;
  const given = typeof token === 'string' ? token.slice(0, 1000) : '';
  return (
    <PageShell side="both">
      <div className="ad-container ad-track">
        <header className="ad-page-head">
          <p className="ad-eyebrow ad-eyebrow--accent">A space of your own</p>
          <h1 className="ad-h1">Choose your <em>password.</em></h1>
          <p className="ad-lead">One last step. Pick a password and your account is ready, with your orders and addresses in one place.</p>
        </header>
        <div className="ad-track-body">
          <StepForm action={verifyAction} label="Activate my account">
            <div className="ad-form-grid">
              {given
                ? <input type="hidden" name="token" value={given} />
                : <Field id="verify-token" label="Token from your email" wide><input id="verify-token" name="token" required maxLength={1000} autoComplete="off" spellCheck={false} /></Field>}
              <Field id="verify-password" label="New password" wide hint="At least 12 characters."><input id="verify-password" name="password" type="password" autoComplete="new-password" required minLength={12} maxLength={72} /></Field>
            </div>
          </StepForm>
          <p className="ad-muted">Link not working? <Link className="ad-text-link" href="/account">Request a new one from the sign-in page</Link>.</p>
        </div>
      </div>
    </PageShell>
  );
}
