'use server';

import { revalidatePath } from 'next/cache';
import { changeOrder, getOrder, type Order } from '@/lib/commerce';
import { idInput, quantityInput } from '@/lib/validation';

export type CartSnapshot = { order: Order | null; online: boolean };
export type CartActionState = { ok: boolean; message: string; cart?: CartSnapshot };

/** Read the current browser's bag without exposing its HttpOnly session token. */
export async function readBag(): Promise<CartSnapshot> { return getOrder(); }

async function mutate(action: 'add' | 'adjust' | 'remove', form: FormData): Promise<CartActionState> {
  const id = idInput(form.get('id'));
  const quantity = action === 'remove' ? 1 : quantityInput(form.get('quantity'));
  if (!id || !quantity) return { ok: false, message: 'Choose an available size and a quantity from 1 to 10.' };
  try {
    const result = await changeOrder(action, id, quantity);
    if ('errorCode' in result) {
      const message = result.errorCode === 'INSUFFICIENT_STOCK_ERROR' ? 'There is not enough stock for that quantity. Please choose a smaller quantity.' : result.errorCode === 'ORDER_LIMIT_ERROR' ? 'This bag has reached its item limit.' : 'This change could not be completed. Refresh your bag and try again.';
      // Some commerce errors can still return an adjusted order. Always refresh server state.
      revalidatePath('/cart');
      return { ok: false, message, cart: await getOrder() };
    }
    revalidatePath('/cart');
    return { ok: true, message: action === 'add' ? 'Added to your bag.' : action === 'remove' ? 'Piece removed from your bag.' : 'Your bag has been updated.', cart: { order: result, online: true } };
  } catch {
    return { ok: false, message: 'The shop is temporarily unavailable. Please check your bag before trying again.', cart: await getOrder() };
  }
}

export async function addToBag(_previous: CartActionState, form: FormData) { return mutate('add', form); }
export async function adjustBag(_previous: CartActionState, form: FormData) { return mutate('adjust', form); }
export async function removeFromBag(_previous: CartActionState, form: FormData) { return mutate('remove', form); }
