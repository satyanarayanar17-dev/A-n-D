import { pairIndex } from '@angels-demons/catalog/pairs';
import type { OrderView } from './checkout-api';
import { describeSlug, sizeLabel } from './order-lines';
import { money } from './validation';

/** One line of the public order view, ready to render: display name, side, drop, size and a formatted price. */
export type ViewLine = {
  id: string; href: string | null; image: string | null; name: string; side: 'angels' | 'demons' | null; drop: string | null;
  variant: string; quantity: number; price: string;
};

export function viewLines(order: OrderView): ViewLine[] {
  return order.lines.map(line => {
    const display = describeSlug(pairIndex, line.productSlug, line.productName);
    return {
      id: line.id,
      href: line.productSlug ? `/products/${encodeURIComponent(line.productSlug)}` : null,
      image: line.imageUrl,
      name: display.name,
      side: display.side,
      drop: display.dropLabel,
      variant: sizeLabel(line.variantName),
      quantity: line.quantity,
      price: money(line.linePriceWithTax, order.currencyCode),
    };
  });
}

export type OrderStage = { key: 'confirmed' | 'shipped' | 'delivered' | 'cancelled' | 'awaiting'; label: string; step: number };

/** The customer's word for where an order is. Vendure's state names are internal. */
export function orderStage(state: string): OrderStage {
  switch (state) {
    case 'PaymentAuthorized': case 'PaymentSettled': return { key: 'confirmed', label: 'Confirmed', step: 0 };
    case 'PartiallyShipped': case 'Shipped': return { key: 'shipped', label: 'On its way', step: 1 };
    case 'PartiallyDelivered': case 'Delivered': return { key: 'delivered', label: 'Delivered', step: 2 };
    case 'Cancelled': return { key: 'cancelled', label: 'Cancelled', step: -1 };
    default: return { key: 'awaiting', label: 'Awaiting payment', step: -1 };
  }
}

export function paymentLabel(method: string, simulation: boolean): string {
  const name = /razorpay/i.test(method) ? 'Razorpay' : /simulat|local/i.test(method) ? 'Payment simulator' : method;
  return simulation && !/simulat/i.test(name) ? `${name} (test)` : name;
}
