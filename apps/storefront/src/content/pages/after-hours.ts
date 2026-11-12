/**
 * After Hours, the public page. The community is described as it works: it opens with a first order, joining is a
 * separate step that includes the Code of Conduct, and early shopping at a launch (if it is offered) is announced on
 * its own. Numbers, ages and legal clauses never appear here: they come from <Fact> placeholders until confirmed.
 */
export const AFTER_HOURS = {
  meta: {
    title: 'After Hours',
    description: 'The private community for Angels & Demons customers: vote on what comes next, share ideas, join events, show how you wear it and talk with people who see both sides.',
  },
  head: {
    eyebrow: 'The members’ side of A&D',
    title: 'After *Hours.*',
    lead: 'A&D does not end at checkout. After Hours is the private place where Angels and Demons members share one space: they choose what we make next, meet in person, show how they wear it and talk it through.',
  },
  inside: {
    eyebrow: 'What happens inside',
    title: 'Six ways to *take part.*',
    items: [
      { title: 'Votes', text: 'What should we create next? Members vote on future themes and on Angel and Demon pairings, one clear question at a time.' },
      { title: 'Ideas', text: 'Suggest a theme, a pairing or a creative piece. Every idea is read by a person, and you can follow what happens to it.' },
      { title: 'Events', text: 'Photo walks, styling workshops, morning runs, listening sessions and small gatherings, with a waitlist when places fill up.' },
      { title: 'Fits', text: 'Share how you wear a piece and see how others do. A person at A&D looks at every photo before anyone else sees it.' },
      { title: 'Discussions', text: 'Talk about pairs, themes and what you are wearing, by topic or by city. Replies stay one level deep, so conversations stay easy to follow.' },
      { title: 'Levels', text: 'Levels recognise how you take part and open up more of it, from Member to City host. Only the team promotes: nobody can buy a level.' },
    ],
    challenge: 'Some gatherings turn into a friendly styling challenge: the same theme given to two sides, Angels and Demons, to see what each comes back with.',
  },
  levels: { title: 'Four *levels.*', lead: 'Each one includes everything below it.' },
  how: {
    eyebrow: 'How you get in',
    title: 'It opens with *your first order.*',
    lead: 'There is nothing to apply for. Membership follows your first order, and the way in is an invitation by email.',
    steps: [
      { title: 'Place your first order', text: 'Any order that has been paid opens the door. You do not need an account to check out.' },
      { title: 'Open your invitation', text: 'We email you a link to join. If you checked out as a guest, the same link helps you create the account that claims your place.' },
      { title: 'Read the Code of Conduct', text: 'Before you enter, read how we look after each other and confirm that you meet the eligibility rule.' },
      { title: 'Step inside', text: 'Your display name is the only name other members see. We suggest one, and you can change it any time.' },
    ],
    earlyAccess: {
      title: 'Joining and early access are separate',
      text: 'The invitation to the community comes after your first order. If early shopping is offered at a launch, that window is announced on its own and does not depend on being a member.',
    },
  },
  live: {
    eyebrow: 'Right now',
    title: 'What is happening *inside.*',
    lead: 'A glimpse for visitors. The details, the options and the people are for members.',
    emptyPolls: 'No poll is open at the moment. The next question is on its way.',
    emptyEvents: 'No gathering is announced yet. The first ones are being planned.',
    offline: 'Live details return when the community reconnects. Everything else on this page is current.',
  },
  conduct: {
    eyebrow: 'Looking after each other',
    title: 'The Code of *Conduct.*',
    lead: 'A short version of how everyone behaves. You read the full text and confirm it when you join.',
    banner: 'The age and eligibility rule, and the reviewed version of the Code of Conduct, are still being confirmed. They will be published before the community opens to everyone.',
  },
  closing: {
    line: 'Start with a side. *Keep both.*',
    lead: 'The way into After Hours is the first piece you choose.',
  },
} as const;

/** The Code of Conduct in short. The reviewed full text and its version are founder-supplied facts, shown as such until confirmed. */
export const CONDUCT_POINTS: readonly { title: string; text: string }[] = [
  { title: 'Be kind and curious.', text: 'Disagree with ideas, never with people. Angels and Demons share one space, and neither side is better than the other.' },
  { title: 'No hate, harassment or bullying.', text: 'Not towards a person, a body, a background or a side.' },
  { title: 'Keep private things private.', text: 'Never share anyone’s personal details, and only post photos you are happy for other members to see.' },
  { title: 'Plain words only.', text: 'Links, email addresses and phone numbers are not allowed in posts. It keeps everyone safe from spam and scams.' },
  { title: 'Photos wait for review.', text: 'A person at A&D looks at every photo before other members can see it.' },
  { title: 'Tell us if something is wrong.', text: 'Every post has a Report button, and a person reads each report.' },
];
