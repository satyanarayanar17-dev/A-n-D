/**
 * Our Story. Grounded in the founder's note in the Company Profile (V04, November 2026): the
 * first-person words are the founder's, lightly trimmed. The founder's name and portrait are not
 * invented: they render as visible "to be confirmed" placeholders until supplied.
 */
export const OUR_STORY = {
  meta: {
    title: 'Our Story',
    description: 'Why Angels & Demons exists: one person, two expressions, clothing in Angel and Demon pairs, and a larger world beyond the T-shirt.',
  },
  head: {
    eyebrow: 'Our story',
    title: 'Two sides. *One person.*',
    lead: 'It began with a small ritual: changing your T-shirt before you leave the house, and feeling a little more ready to go.',
  },
  banner: 'The founder’s name and portrait are still to be added to this page.',
  founder: {
    eyebrow: 'A note from the founder',
    title: 'How it *began.*',
    paragraphs: [
      'I like that moment before you leave the house when you change your T-shirt and suddenly feel a little more ready to go. The plans are the same. You just feel different about how you are going to show up.',
      'That feeling is where Angels & Demons began.',
      'We are starting with T-shirts because a piece you can reach for on an ordinary day gives the idea somewhere to live. I want to make clothes for people who enjoy choosing what they show of themselves, even when that choice changes from one day to the next.',
    ],
    portraitAlt: 'Portrait of the founder',
    portraitLabel: 'Founder portrait coming',
  },
  meaning: {
    eyebrow: 'The idea',
    title: 'What “Both are *you*” means.',
    paragraphs: [
      'Nobody is only one thing. Some days you are warm, settled and sure. Other days you are restless, loud and ready to break something open. Both are you.',
      'Angels and Demons are not two kinds of people, and you never have to pick one for good. They are two expressions of one person, and what each side means when you wear it is up to you.',
      'That is why the switch at the top of every page never locks you in. Cross it whenever you like. Your bag comes with you.',
    ],
    contrastsLabel: 'One person, two expressions',
    contrasts: [['Light', 'Dark'], ['Softness', 'Intensity'], ['Restraint', 'Release']],
  },
  sides: {
    eyebrow: 'The two sides',
    title: 'Angels and *Demons.*',
    lead: 'Two moods of one wardrobe. One leans toward calm, the other toward release.',
    note: 'Neither side is a belief or a character you play, and neither is better than the other. They are two ways of showing up that already belong to you.',
  },
  pairs: {
    eyebrow: 'Why pairs',
    title: 'Every piece has a *counterpart.*',
    paragraphs: [
      'Every T-shirt belongs to an Angel and Demon pair. We begin with an idea, like freedom, and ask what it feels like from each side.',
      'One piece might be about opening up and letting people see you. Its counterpart might be about putting down an expectation you have carried for too long.',
      'Each piece should give you a reason to wear it on its own. Seeing the two together should give you a different way to read the same idea.',
    ],
    exampleDrop: 'freedom',
    cta: { label: 'See how the system works', href: '/the-system' },
  },
  world: {
    eyebrow: 'A larger world',
    title: 'Clothing is *where it starts.*',
    paragraphs: [
      'A T-shirt is the part you can hold. The rest is what happens around it: the people you meet, the ideas you swap and the pairs you help decide.',
      'Our plan is to invite you into a private community, A&D After Hours, after your first piece. There you can meet people in your city, see how someone else wears a piece and suggest a future pairing.',
      'The people who come help decide what happens next. At some gatherings, Angels and Demons might even become a friendly challenge: the same theme given to both teams, to see what each comes back with.',
    ],
    momentsLabel: 'Things we might do together',
    moments: ['A photo walk through the city', 'A styling workshop', 'A morning run', 'A listening session', 'A night of live music', 'A handful of people around a table'],
    cta: { label: 'Read about After Hours', href: '/after-hours' },
  },
  closing: {
    line: 'Both are *you.*',
    lead: 'Start with the side that speaks to you today. Come back for the other.',
    actions: [
      { label: 'Enter Angels', href: '/angels', primary: true },
      { label: 'Enter Demons', href: '/demons', primary: true },
      { label: 'Shop all', href: '/shop' },
    ],
  },
} as const;
