'use client';
import { useActionState, useState, type FormEvent } from 'react';
import { adjustBag, removeFromBag, type CartActionState } from '@/app/actions';
import { useCart } from './cart-provider';

const MAX_QUANTITY = 10;

/** Quantity stepper and remove button for one bag line. Every change goes through the shop, which owns stock and price. */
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
  const message = latestAction === 'update' ? updateState.message : removeState.message;
  const failed = latestAction === 'update' ? !updateState.ok : !removeState.ok;
  return (
    <div className="ad-qty">
      <form action={update} className="ad-qty-form" onSubmit={event => submit(event, 'update')} aria-label={`Quantity for ${title}`}>
        <input type="hidden" name="id" value={id} />
        <button type="submit" name="quantity" value={quantity - 1} aria-label={`Decrease the quantity of ${title}`} disabled={busy || quantity <= 1}>&minus;</button>
        <output id={`quantity-${idPrefix}-${id}`} aria-label={`Quantity of ${title}`}>{quantity}</output>
        <button type="submit" name="quantity" value={quantity + 1} aria-label={`Increase the quantity of ${title}`} disabled={busy || quantity >= MAX_QUANTITY}>+</button>
      </form>
      <form action={remove} onSubmit={event => submit(event, 'remove')}>
        <input type="hidden" name="id" value={id} />
        <button type="submit" className="ad-qty-remove" disabled={busy}>{removing ? 'Removing…' : 'Remove'}</button>
      </form>
      <p className="ad-form-message" data-state={message ? (failed ? 'error' : 'ok') : undefined} role="status">{message}</p>
    </div>
  );
}
