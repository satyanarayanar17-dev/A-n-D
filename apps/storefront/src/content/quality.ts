/**
 * How an A&D T-shirt is meant to be made, taken from the founder's profile (November 2026).
 * Everything here is PLANNED, not final: the material, construction and care instructions are
 * settled after finished samples have been worn and tested. Flip an item to `confirmed` (with a
 * source) only once it has been validated.
 */
export type QualityStatus = 'planned' | 'confirmed';

export interface QualityItem {
  id: string;
  title: string;
  detail: string;
  status: QualityStatus;
  /** Who or what confirmed it (required when `confirmed`). */
  source?: string;
}

export const QUALITY_NOTE = 'This is our current direction. The final material, construction and care instructions are settled after finished samples have been worn and tested.';

export const qualityItems: readonly QualityItem[] = [
  { id: 'fabric', title: 'Fabric', status: 'planned', detail: 'We are comparing cotton jerseys at 220 and 240 grams per square metre, and exploring traceable Giza and other long-staple cottons. The cloth is chosen after finished samples are compared on people, in light and dark shades.' },
  { id: 'fit', title: 'Fit', status: 'planned', detail: 'A relaxed T-shirt: room through the shoulders and sleeve, balanced body lengths, a neckline that sits comfortably and side seams that hang straight.' },
  { id: 'seams', title: 'Seams', status: 'planned', detail: 'Four-thread overlock on the main seams, so they sit evenly, move with the fabric and feel comfortable against the skin.' },
  { id: 'hems', title: 'Hems', status: 'planned', detail: 'Two-needle coverstitching on the body and sleeve hems, checked for even stitching and a hem that stays flat through wear and washing.' },
  { id: 'neckline', title: 'Neckline', status: 'planned', detail: 'A soft rib collar that settles back into shape after you pull it on, with a smooth finish and soft tape inside the back neck.' },
  { id: 'decoration', title: 'Print and embroidery', status: 'planned', detail: 'Each technique is chosen for the cloth and the effect. Prints should stay flexible, and any embroidery should sit neatly and feel comfortable on the inside.' },
  { id: 'wash', title: 'After wearing and washing', status: 'planned', detail: 'Colour transfer, coverage, pilling, seam twist, collar shape and decoration are checked after washing. The proposed benchmark is no more than 3% change in length or width after five agreed wash cycles.' },
];
