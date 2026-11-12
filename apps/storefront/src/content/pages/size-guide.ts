/**
 * Size guide copy. Structure only: the sizes match the shop, and every measurement stays an
 * empty cell until the founder confirms the size chart from validated samples. Nothing here is a
 * measurement, and the fit description is the intended fit, not a tested one.
 */
export const SIZES = ['S', 'M', 'L', 'XL', 'XXL'] as const;
export type SizeCode = (typeof SIZES)[number];

export const MEASUREMENTS = [
  { key: 'chest', label: 'Chest' },
  { key: 'length', label: 'Length' },
  { key: 'shoulder', label: 'Shoulder' },
  { key: 'sleeve', label: 'Sleeve' },
] as const;
export type MeasurementKey = (typeof MEASUREMENTS)[number]['key'];

export type SizeChart = Readonly<Record<SizeCode, Readonly<Record<MeasurementKey, string>>>>;

/**
 * Measurements per size. Leave this null until the `size.chart` fact is confirmed from validated
 * samples; the table only shows numbers when both are in place.
 */
export const SIZE_CHART: SizeChart | null = null;

export const SIZE_GUIDE = {
  head: {
    eyebrow: 'Size guide',
    title: 'Find your *fit.*',
    lead: 'A relaxed T-shirt with room through the shoulders and sleeve. Measurements will come from finished samples, so the chart is waiting for them. Until then, here is how to measure and what to expect.',
  },
  banner: 'The size chart, the fit note and the care instructions are still being confirmed from finished samples. Nothing on this page is a measurement yet.',
  chart: {
    eyebrow: 'The sizes',
    title: 'Five sizes, one *relaxed* cut.',
    lead: 'Sizes run S, M, L, XL and XXL, the same as in the shop. Each size will list its chest, length, shoulder and sleeve measurements once they are confirmed.',
    caption: 'Measurements are listed here once the validated samples have been measured.',
  },
  measure: {
    eyebrow: 'How to measure',
    title: 'Start with a T-shirt you *already love.*',
    lead: 'The simplest way to choose a size is to compare with something you own and know you like wearing.',
    steps: [
      { title: 'Lay it flat', text: 'Pick a T-shirt whose fit you already like. Lay it on a table and smooth out the cloth.' },
      { title: 'Measure it', text: 'Note the width across the chest, the length from the highest point of the shoulder to the hem, the width across the shoulders and the length of the sleeve.' },
      { title: 'Compare', text: 'When the chart is published, compare your measurements with the size that sits closest. A relaxed cut is meant to be roomier than a fitted one.' },
    ],
  },
  feel: {
    eyebrow: 'How it should feel',
    title: 'Room to move, *balanced* lengths.',
    paragraphs: [
      'The fit we are after is a relaxed T-shirt with room through the shoulders and sleeve, and body lengths that feel balanced. The neckline should sit comfortably, the side seams should hang straight and the fabric should move with you.',
      'We will also check coverage in the lighter shades and how comfortable each version is to wear. Angel and Demon pieces can feel very different in mood. They get the same attention to how they fit and wear.',
      'This is the intended fit. The fit note below is confirmed once finished samples have been tried on people.',
    ],
  },
  planned: {
    eyebrow: 'Materials and construction',
    title: 'What we plan, and what is *still open.*',
    lead: 'We would rather show you the plan than call a T-shirt premium and leave it there. Each detail stays marked as planned until it has been tested.',
  },
} as const;
