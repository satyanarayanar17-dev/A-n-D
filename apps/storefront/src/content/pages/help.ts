import type { FactId } from '@/content/facts';

/**
 * Help pages: the hub, Shipping and Returns. Anything that is a number, a date, a fee or a policy
 * term is a fact row (a visible "to be confirmed" chip), never prose. The prose only describes how
 * the shop already works: delivery methods are shown before payment, the confirmation page lists the
 * order, an order can be tracked, and a return is a request that the team reviews.
 */
export interface HelpFact { id: FactId; note?: string }
export interface HelpStep { title: string; text: string }

export const HELP_HUB = {
  meta: {
    title: 'Help',
    description: 'Help for Angels & Demons: FAQs, the size guide, shipping, returns and how to track an order.',
  },
  head: {
    eyebrow: 'Help',
    title: 'A little *clarity.*',
    lead: 'Sizing, delivery, returns and the answers to the questions people ask first. Where a detail is still being confirmed, the page says so.',
  },
  topics: [
    { href: '/help/faqs', title: 'FAQs', text: 'The questions people ask first, about sides, pairs, fit, ordering and After Hours.' },
    { href: '/help/size-guide', title: 'Size guide', text: 'How to measure, and how the relaxed fit is meant to feel.' },
    { href: '/help/shipping', title: 'Shipping', text: 'Where we deliver, how long it takes and how to follow a parcel.' },
    { href: '/help/returns', title: 'Returns and exchanges', text: 'The return window, exchanges, eligible pieces and refunds.' },
    { href: '/track', title: 'Track an order', text: 'Follow an order with its number and your email.' },
    { href: '/account', title: 'Your account', text: 'Orders, addresses and return requests in one place.' },
  ],
  contact: {
    eyebrow: 'Talk to us',
    title: 'Still need *a hand?*',
    lead: 'Write to A&D. The contact details are being confirmed and will be published before launch.',
    facts: [{ id: 'support.email' }, { id: 'support.hours' }] as readonly HelpFact[],
  },
  policies: {
    eyebrow: 'The small print',
    title: 'Policies and *credits.*',
    links: [
      { href: '/privacy', label: 'Privacy' },
      { href: '/terms', label: 'Terms' },
      { href: '/credits', label: 'Credits' },
    ],
  },
} as const;

export const SHIPPING = {
  meta: {
    title: 'Shipping',
    description: 'Delivery regions, dispatch and delivery times, charges and tracking for Angels & Demons orders.',
  },
  head: {
    eyebrow: 'Help · Shipping',
    title: 'Getting it *to you.*',
    lead: 'Where A&D delivers, how long it takes, what it costs and how to follow your parcel. Every detail that is still being confirmed is marked.',
  },
  banner: 'Delivery details are still being confirmed and will be published before launch. Until then the shop is a preview: orders are test orders and nothing is shipped.',
  glance: {
    eyebrow: 'At a glance',
    title: 'The *details.*',
    items: [
      { id: 'delivery.regions' },
      { id: 'delivery.dispatch' },
      { id: 'delivery.window' },
      { id: 'delivery.rate' },
      { id: 'delivery.freeAbove' },
      { id: 'delivery.tracking' },
    ] as readonly HelpFact[],
  },
  how: {
    eyebrow: 'How delivery works',
    title: 'From bag to *doorstep.*',
    steps: [
      { title: 'Choose your pieces and sizes', text: 'Add what you want to your bag. Angels and Demons pieces can share one order.' },
      { title: 'Enter your delivery address', text: 'At checkout you enter your address and a phone number. The delivery methods and charges that apply to that address are shown before you pay.' },
      { title: 'Pay and see your order', text: 'After payment, the confirmation page shows your order number, the pieces, the payment status and your delivery details.' },
      { title: 'Follow it', text: 'Use Track order with your order number and the email you used at checkout, or open the order from your account.' },
    ] as readonly HelpStep[],
    links: [
      { label: 'Track an order', href: '/track' },
      { label: 'Your account', href: '/account' },
    ],
  },
  trouble: {
    eyebrow: 'If something is wrong',
    title: 'Late, damaged or *not here?*',
    text: 'If a parcel is late, arrives damaged or is not the piece you ordered, tell A&D with your order number. How a damaged or wrong item is put right is set out on the Returns page.',
    facts: [{ id: 'returns.faulty' }, { id: 'support.email' }] as readonly HelpFact[],
    links: [{ label: 'Returns and exchanges', href: '/help/returns' }],
  },
} as const;

export const RETURNS = {
  meta: {
    title: 'Returns',
    description: 'The return window, exchange process, eligible pieces and refunds for Angels & Demons orders.',
  },
  head: {
    eyebrow: 'Help · Returns',
    title: 'Returns and *exchanges.*',
    lead: 'The window, the process, which pieces are eligible and how refunds are paid. Anything still being confirmed is marked, and nothing here is a promise until it is.',
  },
  banner: 'The return window, exchange process, eligibility and refund terms are still being confirmed and will be published before launch. Until then the shop is a preview and nothing is shipped.',
  glance: {
    eyebrow: 'At a glance',
    title: 'The *terms.*',
    items: [
      { id: 'returns.window' },
      { id: 'returns.eligibility' },
      { id: 'returns.condition' },
      { id: 'returns.exchange' },
      { id: 'returns.refund' },
      { id: 'returns.cost' },
      { id: 'returns.faulty' },
    ] as readonly HelpFact[],
  },
  how: {
    eyebrow: 'How a return works',
    title: 'Ask, and *we look.*',
    steps: [
      { title: 'Open your order', text: 'Sign in and open the order from your account, then choose to request a return and tell us why. If you checked out as a guest, contact A&D with your order number.' },
      { title: 'We review it', text: 'A member of the team reviews every request and updates its status on the order page, with a note when there is something to tell you.' },
      { title: 'A request is not yet a refund', text: 'Sending a request does not by itself confirm a refund or an exchange. The status on your order page shows where it stands.' },
      { title: 'Exchange or refund', text: 'Once a return is accepted, it ends in an exchange or a refund, as set out in the terms above.' },
    ] as readonly HelpStep[],
    links: [{ label: 'Your account', href: '/account' }],
  },
  help: {
    eyebrow: 'Not sure?',
    title: 'Ask before *you send.*',
    text: 'If you are unsure whether a piece qualifies, or the size is not right, contact A&D before sending anything back.',
    facts: [{ id: 'support.email' }, { id: 'support.hours' }] as readonly HelpFact[],
    links: [{ label: 'Size guide', href: '/help/size-guide' }, { label: 'Shipping', href: '/help/shipping' }],
  },
} as const;
