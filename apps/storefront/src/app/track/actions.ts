'use server';
import { getOrderView, type OrderView } from '@/lib/checkout-api';
import { validOrderCode } from '@/lib/receipt';
import { email, field } from '@/lib/customer-validation';
import { viewLines, type ViewLine } from '@/lib/order-view';

export type TrackState = { ok: boolean; message: string; order?: OrderView; lines?: ViewLine[] };

/**
 * Looks an order up by its number and the email address it was placed with. The API answers every wrong guess the same way
 * and rate-limits repeated attempts, so this form cannot be used to discover orders or addresses.
 */
export async function trackOrderAction(_previous: TrackState, form: FormData): Promise<TrackState> {
  try {
    const code = field(form, 'orderCode', 64);
    if (!validOrderCode(code)) return { ok: false, message: 'Enter the order number from your confirmation, for example ABCD1234EFGH5678.' };
    const emailAddress = email(form);
    const view = await getOrderView(code, { email: emailAddress });
    if (!view.ok || !view.order) {
      return { ok: false, message: view.code === 'RATE_LIMITED' ? 'Too many attempts. Please wait a few minutes and try again.' : view.code === 'UNAVAILABLE' ? view.message : 'We could not find an order with that number and email address. Please check both and try again.' };
    }
    return { ok: true, message: '', order: view.order, lines: viewLines(view.order) };
  } catch (error) {
    return { ok: false, message: error instanceof Error && /email|order/i.test(error.message) && error.message.length < 80 ? error.message : 'The shop is unavailable right now. Please try again in a moment.' };
  }
}
