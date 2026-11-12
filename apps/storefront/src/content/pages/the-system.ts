/**
 * The A&D System: how sides, pairs, drops and After Hours fit together. The drops and pairs come
 * from the catalogue overlay (packages/catalog/pairs.json), not from this file. After Hours is
 * described as a plan: the community opens after a first purchase, and early shopping for a launch,
 * if it is offered, is communicated separately from the invitation.
 */
export const THE_SYSTEM = {
  meta: {
    title: 'The A&D System',
    description: 'How Angels & Demons fits together: two sides, pairs of pieces, human-theme drops and the private After Hours community.',
  },
  head: {
    eyebrow: 'The A&D system',
    title: 'How the two sides *fit together.*',
    lead: 'Every piece belongs to a pair. Every pair belongs to a theme. Every theme is looked at from both sides. Here is the whole idea, in four parts.',
  },
  parts: [
    { id: 'sides', label: 'Sides' },
    { id: 'pairs', label: 'Pairs' },
    { id: 'drops', label: 'Drops' },
    { id: 'after-hours', label: 'After Hours' },
  ],
  sides: {
    eyebrow: '01 · Sides',
    title: 'One person, *two expressions.*',
    lead: 'Angels and Demons are the two sides of A&D. They are not opposites to pick between: you can wear one, the other or both.',
    paragraphs: [
      'The ANGELS | DEMONS switch is always in the header. Cross it whenever you like, and the bag you have started stays with you.',
    ],
  },
  pairs: {
    eyebrow: '02 · Pairs',
    title: 'Every piece has *the other side.*',
    lead: 'Every T-shirt belongs to an Angel and Demon pair, built on one human theme.',
    paragraphs: [
      'Each piece is meant to be worn on its own. Seen together, the two give you a different way to read the same idea.',
      'On every piece you will find THE OTHER SIDE: the matching counterpart, one click away.',
    ],
    example: 'appetite',
    exampleCaption: 'An example from Drop 03: one idea, read from each side.',
    half: {
      title: 'When one side arrives first',
      text: 'Sometimes a piece launches before its counterpart. Where the other side is not here yet, the piece says so instead of hiding the gap.',
      example: 'fall-bloom',
    },
  },
  drops: {
    eyebrow: '03 · Drops',
    title: 'A human theme, *told twice.*',
    lead: 'A drop starts with a human theme and looks at it from both sides. Each drop has an Angel line and a Demon line, and the pieces inside it are made to answer each other.',
    closing: 'New themes can be added without changing how any of this works.',
  },
  afterHours: {
    eyebrow: '04 · After Hours',
    title: 'The private *continuation.*',
    lead: 'A&D does not end at checkout. Our plan is to invite you into After Hours after your first piece: a private community where Angels and Demons members share one space.',
    activities: [
      { title: 'Fits', text: 'See how other people wear a piece, and share how you wear yours.' },
      { title: 'Discussions', text: 'Talk about pairs, themes and what you are wearing.' },
      { title: 'Ideas and voting', text: 'WHAT SHOULD WE CREATE NEXT? Members vote on future themes and Angel and Demon pairings, and suggest ideas of their own.' },
      { title: 'Experiences', text: 'Photo walks, styling workshops, morning runs, listening sessions, live music and small creative gatherings.' },
    ],
    challenge: 'Some gatherings may turn into a friendly styling challenge: the same theme given to two teams, to see what each comes back with.',
    experiences: ['Photo walks', 'Styling workshops', 'Morning runs', 'Listening sessions', 'Live music', 'Small creative gatherings'],
    levelsTitle: 'Four levels',
    levelsLead: 'Levels recognise how you take part in the community.',
    levels: [
      { name: 'Member', text: 'A customer who enters after a purchase.' },
      { name: 'Insider', text: 'An active participant in gatherings, discussions and experiences.' },
      { name: 'Creator', text: 'Contributes ideas, styling, content or future pairings.' },
      { name: 'City host', text: 'A trusted member who helps propose and coordinate local gatherings.' },
    ],
    earlyAccess: {
      title: 'Joining and early access are separate',
      text: 'The invitation to the community comes after your first piece. If early shopping is offered to people at a launch, that window is communicated separately from the invitation.',
    },
    cta: { label: 'More about After Hours', href: '/after-hours' },
  },
  closing: {
    line: 'Start with a side. *Keep both.*',
    lead: 'Choose the side that fits today. The other one is a click away.',
    actions: [
      { label: 'Enter Angels', href: '/angels', primary: true },
      { label: 'Enter Demons', href: '/demons', primary: true },
      { label: 'Shop all', href: '/shop' },
    ],
  },
} as const;
