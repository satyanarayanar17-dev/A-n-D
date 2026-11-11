import type { Realm } from '@/lib/side';

/**
 * Copy for the two worlds. Angels are warmth, balance, purpose, quiet confidence, clarity and calm
 * strength. Demons are intensity, rebellion, freedom, release, creativity and power. Neither is a
 * religion, a villain or "the good one": they are two expressions of the same person.
 */
export const worldCopy: Record<Realm, {
  name: string;
  heading: string;
  line: string;
  body: string;
  qualities: readonly string[];
  cta: string;
  wardrobeEyebrow: string;
  dropsTitle: string;
  otherSideTitle: string;
  otherSideBody: string;
  otherSideCta: string;
}> = {
  angels: {
    name: 'Angels',
    heading: 'Angels.',
    line: 'The side of peace, balance and purpose.',
    body: 'Warmth, colour and the quiet confidence of feeling at home in your own skin. Angels is for the days you want to arrive calm, clear and unhurried, and to let people see you as you are becoming.',
    qualities: ['Warmth', 'Balance', 'Purpose', 'Quiet confidence', 'Clarity', 'Calm strength'],
    cta: 'Shop Angels',
    wardrobeEyebrow: 'Angels · the wardrobe',
    dropsTitle: 'The Angel side of every theme.',
    otherSideTitle: 'The other side is a piece away.',
    otherSideBody: 'Every Angel piece has a Demon counterpart: the same human idea, read the other way. You can wear one, or both.',
    otherSideCta: 'Meet the Demons',
  },
  demons: {
    name: 'Demons',
    heading: 'Demons.',
    line: 'The side of passion, rebellion and power.',
    body: 'Intensity, rebellion and the relief of letting something out after you have held it in all day. Demons is for the days you want to be felt: freer, louder, creative and unapologetic.',
    qualities: ['Intensity', 'Rebellion', 'Freedom', 'Release', 'Creativity', 'Power'],
    cta: 'Shop Demons',
    wardrobeEyebrow: 'Demons · the wardrobe',
    dropsTitle: 'The Demon side of every theme.',
    otherSideTitle: 'The other side is a piece away.',
    otherSideBody: 'Every Demon piece has an Angel counterpart: the same human idea, read the other way. You can wear one, or both.',
    otherSideCta: 'Meet the Angels',
  },
};

export const openingCopy = {
  eyebrow: 'Angels & Demons',
  headline: 'Choose your side.',
  line: 'Light & shadow. Creation & chaos.',
  explainer: 'A&D makes T-shirts in pairs. Every piece has an Angel side and a Demon side: two expressions of one person. Pick the one that fits today, and wear the other tomorrow.',
  both: 'Both are you.',
  angels: { label: 'Angels', line: 'The side of peace, balance and purpose.', cta: 'Enter Angels' },
  demons: { label: 'Demons', line: 'The side of passion, rebellion and power.', cta: 'Enter Demons' },
} as const;
