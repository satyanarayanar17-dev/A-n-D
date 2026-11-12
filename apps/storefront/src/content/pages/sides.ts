/**
 * The two sides, in one place. Our Story, The A&D System and later pages draw on the same words,
 * so the positioning stays consistent: Angels are warmth, balance, purpose, quiet confidence,
 * clarity and calm strength; Demons are intensity, rebellion, freedom, release, creativity and power.
 * Neither side is a belief, a character or a moral judgement: one person, two expressions.
 */
export type SideId = 'angels' | 'demons';

export interface SideCopy {
  id: SideId;
  name: string;
  /** The supporting idea shown under the name. */
  line: string;
  words: readonly string[];
  text: string;
  cta: { label: string; href: string };
}

export const SIDES: Readonly<Record<SideId, SideCopy>> = {
  angels: {
    id: 'angels',
    name: 'Angels',
    line: 'The side of peace, balance and purpose.',
    words: ['Warmth', 'Balance', 'Purpose', 'Quiet confidence', 'Clarity', 'Calm strength'],
    text: 'Angels is warmth, colour and the quiet confidence of feeling at home in your own skin. It is the side you show when you are sure.',
    cta: { label: 'Enter Angels', href: '/angels' },
  },
  demons: {
    id: 'demons',
    name: 'Demons',
    line: 'The side of passion, rebellion and power.',
    words: ['Intensity', 'Rebellion', 'Freedom', 'Release', 'Creativity', 'Power'],
    text: 'Demons is intensity, rebellion and the relief of letting something out after you have held it in all day. It is the side that has something to say.',
    cta: { label: 'Enter Demons', href: '/demons' },
  },
};

export const SIDE_ORDER: readonly SideId[] = ['angels', 'demons'];
