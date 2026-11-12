'use server';
import { request } from '@/lib/commerce';
import { email, field } from '@/lib/customer-validation';
import type { FormState } from '@/lib/customer';
import type { MarketingResult } from '@/lib/checkout-api';

const fields = 'ok code message kind topic';
const UNAVAILABLE = 'The shop is unavailable right now. Please try again in a moment.';
const LABEL = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

/** Friendly wording for the API's codes. The uniform "check your email" answer is shown exactly as the API words it. */
function wording(result: MarketingResult): FormState {
  switch (result.code) {
    case 'CHECK_EMAIL': return { ok: true, message: 'Almost there. If this address can receive email, a confirmation link is on its way. Nothing is sent until you confirm.' };
    case 'CONSENT_REQUIRED': return { ok: false, message: 'Please tick the box to agree to receive emails from A&D.' };
    case 'INVALID_EMAIL': return { ok: false, message: 'Enter a valid email address.' };
    case 'RATE_LIMITED': return { ok: false, message: 'Too many attempts. Please try again later.' };
    default: return { ok: result.ok, message: result.ok ? result.message : 'That could not be done. Please try again.' };
  }
}

async function subscribe(form: FormData, mutation: 'subscribeNewsletter' | 'subscribeDropNotify'): Promise<FormState> {
  try {
    const source = field(form, 'source', 40), website = field(form, 'website', 200);
    const input: Record<string, unknown> = { email: email(form), consent: form.get('consent') === 'on', source: LABEL.test(source) ? source : 'site', website };
    if (mutation === 'subscribeDropNotify') {
      const dropSlug = field(form, 'dropSlug', 64);
      input.dropSlug = LABEL.test(dropSlug) ? dropSlug : 'next-drop';
    }
    const type = mutation === 'subscribeNewsletter' ? 'SubscribeNewsletterInput' : 'SubscribeDropNotifyInput';
    const data = await request<Record<string, MarketingResult>>(`mutation Subscribe($input: ${type}!) { ${mutation}(input: $input) { ${fields} } }`, { input }, { session: false });
    return wording(data[mutation]);
  } catch (error) { return { ok: false, message: error instanceof Error && error.message === 'Enter a valid email address.' ? error.message : UNAVAILABLE }; }
}

export async function newsletterAction(_previous: FormState, form: FormData) { return subscribe(form, 'subscribeNewsletter'); }
export async function notifyAction(_previous: FormState, form: FormData) { return subscribe(form, 'subscribeDropNotify'); }

export async function confirmSubscriptionAction(_previous: FormState, form: FormData): Promise<FormState> {
  try {
    const data = await request<{ confirmMarketingSubscription: MarketingResult }>(`mutation Confirm($token: String!) { confirmMarketingSubscription(token: $token) { ${fields} } }`, { token: field(form, 'token', 400) });
    const result = data.confirmMarketingSubscription;
    return result.code === 'CONFIRMED' ? { ok: true, message: result.kind === 'NEWSLETTER' ? 'You are subscribed. Thank you.' : 'We will let you know when it goes live.' } : { ok: false, message: result.code === 'RATE_LIMITED' ? 'Too many attempts. Please try again later.' : 'This link has expired or was already used. You can sign up again from the footer.' };
  } catch { return { ok: false, message: UNAVAILABLE }; }
}

export async function unsubscribeAction(_previous: FormState, form: FormData): Promise<FormState> {
  try {
    const data = await request<{ unsubscribeMarketing: MarketingResult }>(`mutation Unsubscribe($token: String!) { unsubscribeMarketing(token: $token) { ${fields} } }`, { token: field(form, 'token', 400) });
    const result = data.unsubscribeMarketing;
    return result.code === 'UNSUBSCRIBED' ? { ok: true, message: 'You are unsubscribed. We will not email you about this again.' } : { ok: false, message: result.code === 'RATE_LIMITED' ? 'Too many attempts. Please try again later.' : 'This link is not valid.' };
  } catch { return { ok: false, message: UNAVAILABLE }; }
}
