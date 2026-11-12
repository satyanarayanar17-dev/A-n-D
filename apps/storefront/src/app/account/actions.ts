'use server';
import { redirect } from 'next/navigation';
import { revalidatePath } from 'next/cache';
import { request, clearSession } from '@/lib/commerce';
import { getCustomer, type FormState } from '@/lib/customer';
import { address, email, field, password, person } from '@/lib/customer-validation';
import { idInput } from '@/lib/validation';

type Result = { __typename: string; errorCode?: string; success?: boolean };
const resultFields = '__typename ... on ErrorResult { errorCode }';
const write = { session: true, writeSession: true };
function failure(error: unknown): FormState { return { ok: false, message: error instanceof Error && !error.message.startsWith('Commerce') ? error.message : 'The shop is unavailable. Please try again.' }; }
function check(result: Result, fallback: string) { if (result.errorCode) throw new Error(result.errorCode === 'NOT_VERIFIED_ERROR' ? 'Verify your email before signing in. You can request another verification message below.' : fallback); }

export async function loginAction(_previous: FormState, form: FormData): Promise<FormState> {
  let next = '/account';
  try {
    const data = await request<{ login: Result }>(`mutation Login($username: String!, $password: String!) { login(username: $username, password: $password) { ${resultFields} ... on CurrentUser { id } } }`, { username: email(form), password: password(form, 'password', false) }, write);
    check(data.login, 'Email or password could not be verified.');
    if (form.get('next') === '/checkout') next = '/checkout';
  } catch (error) { return failure(error); }
  revalidatePath('/account'); redirect(next);
}
export async function registerAction(_previous: FormState, form: FormData): Promise<FormState> {
  try {
    // No password at registration: it is chosen when the emailed link is opened, so whoever registers an address first cannot keep a password on it.
    const input = { ...person(form), emailAddress: email(form) };
    const data = await request<{ registerCustomerAccount: Result }>(`mutation Register($input: RegisterCustomerInput!) { registerCustomerAccount(input: $input) { ${resultFields} ... on Success { success } } }`, { input }, write);
    check(data.registerCustomerAccount, 'Registration could not be completed. Check the password requirements.');
    return { ok: true, message: 'If this address can be registered, we have sent a link to choose your password. In this local environment the message is in the private email outbox: no external email is sent.' };
  } catch (error) { return failure(error); }
}
export async function forgotAction(_previous: FormState, form: FormData): Promise<FormState> {
  try { await request(`mutation ResetRequest($email: String!) { requestPasswordReset(emailAddress: $email) { ${resultFields} ... on Success { success } } }`, { email: email(form) }, write); return { ok: true, message: 'If an eligible account exists, its reset message has been created in the private local email outbox. Ask the development operator for your message. No external email is sent.' }; } catch (error) { return failure(error); }
}
export async function resendAction(_previous: FormState, form: FormData): Promise<FormState> {
  try { await request(`mutation Resend($email: String!) { refreshCustomerVerification(emailAddress: $email) { ${resultFields} ... on Success { success } } }`, { email: email(form) }, write); return { ok: true, message: 'If verification is pending, a fresh message is available to the development operator in the private local email outbox.' }; } catch (error) { return failure(error); }
}
export async function verifyAction(_previous: FormState, form: FormData): Promise<FormState> {
  try {
    const token = field(form, 'token', 1000); if (!token) throw new Error('Open the link from your email, or paste the token from it.');
    const data = await request<{ verifyCustomerAccount: Result }>(`mutation Verify($token: String!, $password: String!) { verifyCustomerAccount(token: $token, password: $password) { ${resultFields} ... on CurrentUser { id } } }`, { token, password: password(form) }, write);
    // Fail closed: a password set earlier (by whoever registered first) is never kept. The only way forward is to choose a new one through a reset.
    if (data.verifyCustomerAccount.errorCode === 'PASSWORD_ALREADY_SET_ERROR') throw new Error('A password was already set on this account, so it cannot be verified from here. Use "Forgot password" to choose your own.');
    check(data.verifyCustomerAccount, 'This link is invalid or has expired. Request a fresh verification message from the sign-in page.');
  } catch (error) { return failure(error); }
  revalidatePath('/account'); redirect('/account');
}
export async function resetAction(_previous: FormState, form: FormData): Promise<FormState> {
  try {
    const token = field(form, 'token', 1000); if (!token) throw new Error('Enter the token from your reset message.');
    const data = await request<{ resetPassword: Result }>(`mutation Reset($token: String!, $password: String!) { resetPassword(token: $token, password: $password) { ${resultFields} ... on CurrentUser { id } } }`, { token, password: password(form) }, write);
    check(data.resetPassword, 'This reset link is invalid or expired, or the password does not meet the requirements.');
  } catch (error) { return failure(error); }
  revalidatePath('/account'); redirect('/account');
}
export async function logoutAction() {
  let revoked = false;
  try { const data = await request<{ logout: { success: boolean } }>('mutation SignOut { logout { success } }', {}, write); revoked = data.logout.success; } catch { /* Clear this browser even if server revocation is unavailable. */ }
  await clearSession(); revalidatePath('/account'); revalidatePath('/cart'); redirect(revoked ? '/account?loggedout=1' : '/account?loggedout=local');
}
export async function profileAction(_previous: FormState, form: FormData): Promise<FormState> {
  try { if (!(await getCustomer()).customer) throw new Error('Sign in to update your profile.'); await request('mutation Profile($input: UpdateCustomerInput!) { updateCustomer(input: $input) { id } }', { input: person(form) }, write); revalidatePath('/account'); return { ok: true, message: 'Your profile has been updated.' }; } catch (error) { return failure(error); }
}
export async function addressAction(_previous: FormState, form: FormData): Promise<FormState> {
  try {
    const { customer } = await getCustomer(); if (!customer) throw new Error('Sign in to manage addresses.');
    const id = idInput(form.get('id'));
    if (id && !customer.addresses.some(item => item.id === id)) throw new Error('Address not found.');
    if (form.get('operation') === 'delete') {
      if (!id) throw new Error('Address not found.');
      await request('mutation DeleteAddress($id: ID!) { deleteCustomerAddress(id: $id) { success } }', { id }, write);
    } else {
      const input = { ...address(form), defaultShippingAddress: form.get('defaultShippingAddress') === 'on' };
      if (id) await request('mutation EditAddress($input: UpdateAddressInput!) { updateCustomerAddress(input: $input) { id } }', { input: { id, ...input } }, write);
      else await request('mutation SaveAddress($input: CreateAddressInput!) { createCustomerAddress(input: $input) { id } }', { input }, write);
    }
    revalidatePath('/account'); return { ok: true, message: 'Your address book has been updated.' };
  } catch (error) { return failure(error); }
}
