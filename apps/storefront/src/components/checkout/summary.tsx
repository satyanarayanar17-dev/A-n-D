'use client';
import { useId, useState, type ReactNode } from 'react';

/**
 * The order summary beside (desktop) or above (phone) the checkout steps. On phones it opens from a one-line
 * total; its contents stay mounted either way, so nothing re-fetches when it opens.
 */
export function SummaryShell({ quantity, total, children }: { quantity: number; total: string; children: ReactNode }) {
  const [expanded, setExpanded] = useState(false);
  const id = useId();
  return (
    <aside className="ad-summary" aria-label="Order summary" data-expanded={expanded}>
      <button type="button" className="ad-summary-toggle" aria-expanded={expanded} aria-controls={id} onClick={() => setExpanded(value => !value)}>
        <span>{quantity} {quantity === 1 ? 'piece' : 'pieces'} · Order summary</span>
        <strong>{total}</strong>
        <small>{expanded ? 'Hide −' : 'Show +'}</small>
      </button>
      <div className="ad-summary-body" id={id}>{children}</div>
    </aside>
  );
}
