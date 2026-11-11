'use client';

import { useId, useState, type ReactNode } from 'react';

/** The summary's contents stay mounted when its compact phone view is closed. */
export function CheckoutSummary({ quantity, total, children }: { quantity: number; total: string; children: ReactNode }) {
  const [expanded, setExpanded] = useState(false);
  const id = useId();
  return <aside className="bag-summary checkout-summary" aria-label="Order summary" data-expanded={expanded}>
    <button type="button" className="summary-toggle" aria-expanded={expanded} aria-controls={id} onClick={() => setExpanded(value => !value)}><span>{quantity} {quantity === 1 ? 'piece' : 'pieces'} · Order summary</span><strong>{total}</strong><small>{expanded ? 'Hide details −' : 'Show details +'}</small></button>
    <div className="checkout-summary-content" id={id}>{children}</div>
  </aside>;
}
