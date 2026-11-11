'use client';
import { useActionState, useState, type FormEvent } from 'react';
import { adjustBag, removeFromBag, type CartActionState } from '@/app/actions';
import { useCart } from './cart-provider';

export function CartControls({ id, quantity, title, idPrefix = 'page' }: { id: string; quantity: number; title: string; idPrefix?: string }) {
  const { applyCart, beginMutation, endMutation, mutationPending } = useCart();
  const complete = async (action: typeof adjustBag, previous: CartActionState, form: FormData): Promise<CartActionState> => {
    try {
      const result = await action(previous, form);
      if (result.cart) applyCart(result.cart);
      return result;
    } catch { return { ok: false, message: 'The shop is taking a moment. Check your bag before trying again.' }; }
    finally { endMutation(); }
  };
  const [updateState, update, updating] = useActionState((previous: CartActionState, form: FormData) => complete(adjustBag, previous, form), { ok: false, message: '' });
  const [removeState, remove, removing] = useActionState((previous: CartActionState, form: FormData) => complete(removeFromBag, previous, form), { ok: false, message: '' });
  const [latestAction, setLatestAction] = useState<'update' | 'remove'>('update');
  const busy = updating || removing || mutationPending;
  const submit = (event: FormEvent<HTMLFormElement>, action: 'update' | 'remove') => { if (!beginMutation()) event.preventDefault(); else setLatestAction(action); };
  const inputId = `quantity-${idPrefix}-${id}`;
  return <div className="cart-controls"><form action={update} className="quantity-form" onSubmit={event => submit(event, 'update')}><input type="hidden" name="id" value={id} /><label htmlFor={inputId}>Quantity</label><select key={quantity} id={inputId} name="quantity" defaultValue={quantity} aria-label={`Quantity for ${title}`} disabled={busy}>{Array.from({ length: 10 }, (_, index) => <option key={index + 1} value={index + 1}>{index + 1}</option>)}</select><button type="submit" disabled={busy}>{updating ? 'Updating…' : 'Update'}</button></form><form action={remove} onSubmit={event => submit(event, 'remove')}><input type="hidden" name="id" value={id} /><button className="remove-item" disabled={busy}>{removing ? 'Removing…' : 'Remove'}</button></form><p className="form-message" role="status">{latestAction === 'update' ? updateState.message : removeState.message}</p></div>;
}
