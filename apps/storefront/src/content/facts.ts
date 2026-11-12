/**
 * Business facts the site depends on but the founder has not confirmed yet.
 * Pages never hard-code these numbers or clauses: they render a fact through
 * <Fact> / <LegalClause>, which shows a visible "to be confirmed" chip while the
 * status is `tbc`. Flip a fact to `confirmed` (with a `source`) once it is real.
 *
 * `npm run content:tbc` lists everything still outstanding.
 */
export type FactStatus = 'tbc' | 'confirmed';

export interface FactInput {
  label: string;
  /** The confirmed text, or null while it is still to be confirmed. */
  value: string | null;
  status: FactStatus;
  /** Who or what confirmed it (required when `confirmed`). */
  source?: string;
  /** What the founder needs to supply. */
  hint: string;
}

export const facts = {
  // Delivery
  'delivery.regions': { label: 'Delivery regions', value: null, status: 'tbc', hint: 'Where A&D delivers at launch.' },
  'delivery.dispatch': { label: 'Dispatch time', value: null, status: 'tbc', hint: 'Working days from order to dispatch.' },
  'delivery.window': { label: 'Delivery window', value: null, status: 'tbc', hint: 'Days from dispatch to delivery, per region.' },
  'delivery.rate': { label: 'Delivery charge', value: null, status: 'tbc', hint: 'Flat or tiered delivery charge.' },
  'delivery.freeAbove': { label: 'Free-delivery threshold', value: null, status: 'tbc', hint: 'Order value above which delivery is free, if any.' },
  'delivery.tracking': { label: 'Tracking', value: null, status: 'tbc', hint: 'Carrier and how customers follow a parcel.' },
  // Returns and exchanges
  'returns.window': { label: 'Return window', value: null, status: 'tbc', hint: 'Days from delivery in which a return can be requested.' },
  'returns.eligibility': { label: 'Eligible products', value: null, status: 'tbc', hint: 'Which pieces and conditions are eligible.' },
  'returns.condition': { label: 'Condition required', value: null, status: 'tbc', hint: 'Unworn, tags attached, and so on.' },
  'returns.exchange': { label: 'Exchange process', value: null, status: 'tbc', hint: 'How a size or piece exchange works.' },
  'returns.refund': { label: 'Refund method and timing', value: null, status: 'tbc', hint: 'How and when a refund is paid.' },
  'returns.cost': { label: 'Return delivery cost', value: null, status: 'tbc', hint: 'Who pays for sending a piece back, and when.' },
  'returns.faulty': { label: 'Damaged or wrong items', value: null, status: 'tbc', hint: 'How a damaged, faulty or wrong item is put right.' },
  // Size, fit, care
  'size.chart': { label: 'Size chart', value: null, status: 'tbc', hint: 'Measurements per size (chest, length, shoulder, sleeve), from validated samples.' },
  'size.fit': { label: 'Fit note', value: null, status: 'tbc', hint: 'How the validated sample fits.' },
  'care.instructions': { label: 'Care instructions', value: null, status: 'tbc', hint: 'Washing and drying guidance, settled after wash testing.' },
  // Pricing and payment
  'pricing.final': { label: 'Final pricing', value: null, status: 'tbc', hint: 'Real prices. Until then the shop shows sample prices.' },
  'payments.methods': { label: 'Payment methods', value: null, status: 'tbc', hint: 'Which payment methods are accepted once the payment provider is live.' },
  // Business
  'founder.name': { label: 'Founder name', value: null, status: 'tbc', hint: 'Name and role of the founder, as they want it shown beside the founder note.' },
  'founder.portrait': { label: 'Founder portrait', value: null, status: 'tbc', hint: 'A portrait photograph of the founder for Our Story.' },
  'company.legalName': { label: 'Company name', value: null, status: 'tbc', hint: 'Registered business name.' },
  'company.address': { label: 'Registered address', value: null, status: 'tbc', hint: 'Registered business address.' },
  'support.email': { label: 'Support email', value: null, status: 'tbc', hint: 'Where customers reach A&D.' },
  'support.hours': { label: 'Support hours', value: null, status: 'tbc', hint: 'When someone replies.' },
  'social.instagram': { label: 'Instagram', value: null, status: 'tbc', hint: 'Profile link.' },
  'social.other': { label: 'Other social links', value: null, status: 'tbc', hint: 'Any further profiles.' },
  // Legal
  'legal.privacy.controller': { label: 'Privacy: data controller', value: null, status: 'tbc', hint: 'Who is responsible for personal data.' },
  'legal.privacy.retention': { label: 'Privacy: retention', value: null, status: 'tbc', hint: 'How long data is kept.' },
  'legal.privacy.rights': { label: 'Privacy: your rights and how to use them', value: null, status: 'tbc', hint: 'Access, correction, deletion and how to ask.' },
  'legal.privacy.processors': { label: 'Privacy: who else handles your data', value: null, status: 'tbc', hint: 'The named providers that process data for A&D (payments, delivery, email).' },
  'legal.privacy.updated': { label: 'Privacy: last updated', value: null, status: 'tbc', hint: 'Date of the reviewed policy.' },
  'legal.terms.accounts': { label: 'Terms: accounts', value: null, status: 'tbc', hint: 'Account responsibilities, and how an account is closed.' },
  'legal.terms.orders': { label: 'Terms: orders and acceptance', value: null, status: 'tbc', hint: 'When an order is accepted, and what happens if a piece cannot be supplied.' },
  'legal.terms.content': { label: 'Terms: designs and member content', value: null, status: 'tbc', hint: 'Who owns A&D designs, and the licence for anything members post.' },
  'legal.terms.liability': { label: 'Terms: liability', value: null, status: 'tbc', hint: 'The reviewed limits on what A&D is liable for.' },
  'legal.terms.governingLaw': { label: 'Terms: governing law', value: null, status: 'tbc', hint: 'Jurisdiction.' },
  'legal.terms.disputes': { label: 'Terms: disputes', value: null, status: 'tbc', hint: 'How disputes are handled.' },
  'legal.terms.updated': { label: 'Terms: last updated', value: null, status: 'tbc', hint: 'Date of the reviewed terms.' },
  // Community and launch
  'community.minAge': { label: 'After Hours: eligibility', value: null, status: 'tbc', hint: 'Minimum age or other eligibility rule for the community.' },
  'community.conductVersion': { label: 'After Hours: code of conduct version', value: null, status: 'tbc', hint: 'Reviewed code-of-conduct version members accept.' },
  'nextDrop.announcement': { label: 'Next drop', value: null, status: 'tbc', hint: 'Date and theme of the next drop.' },
  'launch.earlyAccess': { label: 'Launch early access', value: null, status: 'tbc', hint: 'If early shopping is offered at launch. Communicated separately from the community invitation.' },
} as const satisfies Record<string, FactInput>;

export type FactId = keyof typeof facts;
export interface Fact extends FactInput { id: FactId }

export function getFact(id: FactId): Fact {
  return { id, ...(facts[id] as FactInput) };
}

export function listFacts(): Fact[] {
  return (Object.keys(facts) as FactId[]).map(getFact);
}

export function outstandingFacts(): Fact[] {
  return listFacts().filter(fact => fact.status === 'tbc');
}

/** The text to show for a fact, or null while it is still to be confirmed. */
export function confirmedValue(id: FactId): string | null {
  const fact = getFact(id);
  return fact.status === 'confirmed' ? fact.value : null;
}
