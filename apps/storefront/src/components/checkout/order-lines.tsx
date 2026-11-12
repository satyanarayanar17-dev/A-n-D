import Link from 'next/link';
import { ProductImage } from '@/components/product-image';
import { realmLabel } from '@/lib/side';

export type SummaryLine = {
  id: string;
  href: string | null;
  image: string | null;
  name: string;
  side: 'angels' | 'demons' | null;
  drop: string | null;
  variant: string;
  quantity: number;
  /** The line total, already formatted. */
  price: string;
};

/** Pieces in an order, shared by the checkout summary, the confirmation and the tracking page. */
export function OrderLines({ lines, label = 'Pieces in this order' }: { lines: SummaryLine[]; label?: string }) {
  return (
    <ul className="ad-lines" aria-label={label}>
      {lines.map(line => {
        const art = <ProductImage source={line.image} alt="" width="90" height="110" loading="lazy" decoding="async" />;
        return (
          <li className="ad-line" key={line.id} data-line-side={line.side ?? undefined}>
            {line.href ? <Link className="ad-line-art" href={line.href} tabIndex={-1} aria-hidden="true">{art}</Link> : <span className="ad-line-art" aria-hidden="true">{art}</span>}
            <div className="ad-line-copy">
              {line.side && <span className="ad-side-tag">{realmLabel(line.side)}</span>}
              {line.href ? <Link className="ad-line-name" href={line.href}>{line.name}</Link> : <span className="ad-line-name">{line.name}</span>}
              <span className="ad-line-meta">{line.variant} · Qty {line.quantity}{line.drop ? ` · ${line.drop}` : ''}</span>
            </div>
            <strong className="ad-line-price">{line.price}</strong>
          </li>
        );
      })}
    </ul>
  );
}
