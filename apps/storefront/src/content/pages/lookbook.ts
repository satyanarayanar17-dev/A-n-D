/** Page copy for the Lookbook. The looks themselves live in content/lookbook.json. */
export const LOOKBOOK_PAGE = {
  meta: {
    title: 'Lookbook',
    description: 'How Angels & Demons is worn and styled. Each look lists its pieces, so you can shop the look.',
  },
  head: {
    eyebrow: 'Lookbook',
    title: 'How A&D is *worn.*',
    lead: 'Looks, not a gallery. Each one shows how pieces are worn and styled, and lists every piece in it so you can shop the look.',
  },
  notice: {
    title: 'Temporary imagery',
    text: 'Until photography with real people is ready, these looks use concept images. Each one is tagged. Trousers, chains and other accessories in the images are styling only.',
  },
  empty: 'No looks here yet. Try another side.',
  closing: {
    line: 'One world, *two sides.*',
    lead: 'Find the piece you reach for, then find the one that answers it.',
    actions: [
      { label: 'Shop all', href: '/shop', primary: true },
      { label: 'Enter Angels', href: '/angels' },
      { label: 'Enter Demons', href: '/demons' },
    ],
  },
} as const;
