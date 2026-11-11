import Link from 'next/link';
import { ActionForm } from './action-form';
import { PasswordInput } from './password-input';
import { loginAction, registerAction, resendAction } from '@/app/account/actions';

export function LoginForm({ next }: { next?: string }) {
  return <><ActionForm action={loginAction} label="Sign in"><input type="hidden" name="next" value={next === '/checkout' ? '/checkout' : '/account'} /><label>Email address<input type="email" name="emailAddress" autoComplete="username" required maxLength={254} /></label><PasswordInput /><Link className="auth-recovery" href="/account/forgot">Forgot password?</Link></ActionForm><details className="auth-verification"><summary>Need to verify your email?</summary><p>Request a new verification message, or enter the token you already have.</p><ActionForm action={resendAction} label="Request verification"><label>Email address<input type="email" name="emailAddress" autoComplete="email" required maxLength={254} /></label></ActionForm><Link className="text-link" href="/account/verify">Enter verification token ↗</Link></details></>;
}
export function RegisterForm() {
  return <><ActionForm action={registerAction} label="Create account"><div className="form-grid"><label>First name<input name="firstName" autoComplete="given-name" required maxLength={80} /></label><label>Last name<input name="lastName" autoComplete="family-name" required maxLength={80} /></label></div><input type="hidden" name="phoneNumber" value="" /><label>Email address<input type="email" name="emailAddress" autoComplete="email" required maxLength={254} /></label><PasswordInput create /></ActionForm><Link className="text-link" href="/account/verify">Already have a verification token? ↗</Link></>;
}
