import Link from 'next/link';
import { AccountFormPage } from '@/components/account-form-page';
import { StepForm } from '@/components/checkout/step-form';
import { Field } from '@/components/checkout/fields';
import { resetAction } from '../actions';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Choose a new password', referrer: 'no-referrer' as const };

export default async function ResetPage({ searchParams }: { searchParams: Promise<{ token?: string | string[] }> }) {
  const { token } = await searchParams;
  const given = typeof token === 'string' ? token.slice(0, 1000) : '';
  return (
    <AccountFormPage
      eyebrow="A fresh start"
      title={<>A new <em>password.</em></>}
      lead="Choose a password for your account. It needs at least 12 characters."
      footer={<><Link className="ad-text-link" href="/account/forgot">Request a new reset message</Link><Link className="ad-text-link" href="/account">Back to your account</Link></>}
    >
      <StepForm action={resetAction} label="Reset password">
        <div className="ad-form-grid">
          {given
            ? <input type="hidden" name="token" value={given} />
            : <Field id="reset-token" label="Reset token" wide><input id="reset-token" name="token" required maxLength={1000} autoComplete="off" spellCheck={false} /></Field>}
          <Field id="reset-password" label="New password" wide hint="At least 12 characters."><input id="reset-password" name="password" type="password" autoComplete="new-password" required minLength={12} maxLength={72} /></Field>
        </div>
      </StepForm>
    </AccountFormPage>
  );
}
