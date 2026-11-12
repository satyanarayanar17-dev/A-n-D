import Link from 'next/link';
import { StepForm } from './checkout/step-form';
import { Field } from './checkout/fields';
import { PasswordInput } from './password-input';
import { loginAction, registerAction, resendAction } from '@/app/account/actions';

export function LoginForm({ next }: { next?: string }) {
  return (
    <>
      <StepForm action={loginAction} label="Sign in">
        <input type="hidden" name="next" value={next === '/checkout' ? '/checkout' : '/account'} />
        <Field id="login-email" label="Email address" wide><input id="login-email" type="email" name="emailAddress" autoComplete="username" required maxLength={254} /></Field>
        <PasswordInput />
        <Link className="ad-text-link ad-auth-recovery" href="/account/forgot">Forgot password?</Link>
      </StepForm>
      <details className="ad-disclosure ad-auth-verify">
        <summary>Need to verify your email?</summary>
        <div className="ad-disclosure-body">
          <p className="ad-muted">Request a new verification message, or enter the token you already have.</p>
          <StepForm action={resendAction} label="Request verification" tone="quiet">
            <Field id="resend-email" label="Email address" wide><input id="resend-email" type="email" name="emailAddress" autoComplete="email" required maxLength={254} /></Field>
          </StepForm>
          <Link className="ad-text-link" href="/account/verify">Enter verification token</Link>
        </div>
      </details>
    </>
  );
}

export function RegisterForm() {
  return (
    <StepForm action={registerAction} label="Create account">
      <div className="ad-form-grid">
        <Field id="register-first" label="First name"><input id="register-first" name="firstName" autoComplete="given-name" required maxLength={80} /></Field>
        <Field id="register-last" label="Last name"><input id="register-last" name="lastName" autoComplete="family-name" required maxLength={80} /></Field>
      </div>
      <input type="hidden" name="phoneNumber" value="" />
      <Field id="register-email" label="Email address" wide><input id="register-email" type="email" name="emailAddress" autoComplete="email" required maxLength={254} /></Field>
      <p className="ad-muted ad-fine">We will email you a link to choose your password.</p>
    </StepForm>
  );
}
