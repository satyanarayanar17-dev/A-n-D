import Link from 'next/link';
import { AccountFormPage } from '@/components/account-form-page';
import { StepForm } from '@/components/checkout/step-form';
import { Field } from '@/components/checkout/fields';
import { forgotAction } from '../actions';

export const metadata = { title: 'Reset your password' };

export default function ForgotPage() {
  return (
    <AccountFormPage
      eyebrow="Return to your space"
      title={<>Forgot your <em>password?</em></>}
      lead="Enter your account email to request a reset message."
      footer={<><Link className="ad-text-link" href="/account/reset-password">Enter a reset token</Link><Link className="ad-text-link" href="/account">Back to sign in</Link></>}
    >
      <StepForm action={forgotAction} label="Request reset">
        <div className="ad-form-grid">
          <Field id="forgot-email" label="Email address" wide><input id="forgot-email" name="emailAddress" type="email" required maxLength={254} autoComplete="email" /></Field>
        </div>
      </StepForm>
      <p className="ad-muted ad-fine">Messages are written to the private local email outbox for an administrator to retrieve. No external email is sent.</p>
    </AccountFormPage>
  );
}
