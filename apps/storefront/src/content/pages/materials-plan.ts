/**
 * The material and construction plan from the Company Profile (V04, November 2026).
 *
 * Every entry is PLANNED, never final: the founder will settle the material, construction and
 * care instructions after finished samples have been worn and tested. Pages show these only with
 * a visible "Planned" marker, never as a specification and never as a size chart. When a detail
 * is confirmed, change its status to `confirmed` and add the `source` that confirmed it.
 */
export type PlanStatus = 'planned' | 'confirmed';

export interface PlanItem {
  id: string;
  label: string;
  text: string;
  status: PlanStatus;
  /** Required once `confirmed`: who or what confirmed it. */
  source?: string;
}

export const MATERIALS_PLAN: readonly PlanItem[] = [
  { id: 'jersey', label: 'Cotton jersey', text: 'Two weights, 220 and 240 grams per square metre (GSM), compared on finished samples.', status: 'planned' },
  { id: 'cotton', label: 'Cotton', text: 'Traceable Giza cotton and other long-staple cottons are being explored.', status: 'planned' },
  { id: 'seams', label: 'Seams', text: 'Four-thread overlock on the main seams, so they sit evenly and feel comfortable against the skin.', status: 'planned' },
  { id: 'hems', label: 'Hems', text: 'Two-needle coverstitching on the body and sleeve hems, checked for even stitching and a hem that stays flat.', status: 'planned' },
  { id: 'neckline', label: 'Neckline', text: 'A soft rib collar that settles back into shape, with soft tape inside the back neck.', status: 'planned' },
  { id: 'washing', label: 'After washing', text: 'A proposed benchmark of no more than 3% change in length or width after five agreed wash cycles.', status: 'planned' },
];

export const MATERIALS_PLAN_NOTE =
  'These are plans, not specifications. The final material, construction and care instructions are settled after the samples have been worn and tested.';
