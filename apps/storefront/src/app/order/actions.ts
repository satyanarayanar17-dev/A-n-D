'use server';
import { request } from '@/lib/commerce';
import { getOrderView } from '@/lib/checkout-api';
import { readReceipt, validOrderCode, validReceipt } from '@/lib/receipt';
import { field } from '@/lib/customer-validation';
import type { FormState } from '@/lib/customer';

/**
 * Turns a guest order into an account: the order proves the email address and names, so the account is registered
 * from the order's own details (never from form fields) and only needs a password, set from the email link.
 */
export async function claimAccountAction(_previous: FormState, form: FormData): Promise<FormState> {
  try {
    const code = field(form, 'orderCode', 64);
    if (!validOrderCode(code)) return { ok: false, message: 'This order could not be found.' };
    const link = form.get('t');
    const receipt = (await readReceipt(code)) ?? (validReceipt(link) ? link : null);
    const view = await getOrderView(code, { receipt });
    const claim = view.ok ? view.order?.claim : null;
    if (!view.order || !view.order.canClaim || !claim) return { ok: false, message: 'This order can no longer be claimed here. You can create an account from the account page.' };
    const data = await request<{ registerCustomerAccount: { __typename: string; errorCode?: string; message?: string } }>(
      'mutation ClaimAccount($input: RegisterCustomerInput!) { registerCustomerAccount(input: $input) { __typename ... on Success { success } ... on ErrorResult { errorCode message } } }',
      { input: { emailAddress: claim.emailAddress, firstName: claim.firstName, lastName: claim.lastName } }, { session: true });
    if (data.registerCustomerAccount.errorCode) return { ok: false, message: 'We could not start your account just now. Please try again in a moment.' };
    return { ok: true, message: `Check ${view.order.emailMasked}: we have sent a link to set your password.` };
  } catch { return { ok: false, message: 'The shop is unavailable right now. Please try again in a moment.' }; }
}
