import type { FactId } from '@/content/facts';

/**
 * Frequently asked questions. Plain data, so a unit test can check it: answers are short
 * paragraphs, and anything that is still to be confirmed (a delivery window, a return window,
 * payment methods, prices) is a fact row that renders a visible "to be confirmed" chip.
 * Nothing numeric or legal is written into an answer.
 */
export interface FaqLink { label: string; href: string }
export interface FaqFact { id: FactId; note?: string }

export interface FaqItem {
  id: string;
  question: string;
  answer: readonly string[];
  facts?: readonly FaqFact[];
  links?: readonly FaqLink[];
}

export interface FaqGroup {
  id: string;
  title: string;
  items: readonly FaqItem[];
}

export const FAQ_GROUPS: readonly FaqGroup[] = [
  {
    id: 'sides-and-pairs',
    title: 'Sides and pairs',
    items: [
      {
        id: 'both-are-you',
        question: 'What does “Both are you” mean?',
        answer: [
          'Angels and Demons are two expressions of one person, not two kinds of people. Some days you are warm, settled and sure; other days you are restless and ready to break something open. Both are you.',
        ],
        links: [{ label: 'Read our story', href: '/our-story' }],
      },
      {
        id: 'choose-a-side',
        question: 'Do I have to choose Angels or Demons?',
        answer: [
          'No. The side you start on is only where you begin. The ANGELS | DEMONS switch is always in the header, and the bag stays with you when you cross it.',
        ],
      },
      {
        id: 'what-is-a-pair',
        question: 'What is a pair?',
        answer: [
          'Every T-shirt belongs to an Angel and Demon pair built on one human theme. Each piece is meant to be worn on its own. Seen together, the two give you a different way to read the same idea.',
        ],
        links: [{ label: 'How pairs work', href: '/the-system#pairs' }],
      },
      {
        id: 'the-other-side',
        question: 'What is THE OTHER SIDE?',
        answer: [
          'A section on each piece that shows its counterpart and lets you move between the two in one click. When a counterpart has not arrived yet, the piece says so: the other side is coming.',
        ],
      },
      {
        id: 'what-is-a-drop',
        question: 'What is a drop?',
        answer: [
          'A drop is a release built on one human theme, such as Freedom or Identity. Each drop has an Angel line and a Demon line, and the pieces inside it are made to answer each other.',
        ],
        links: [{ label: 'See the drops', href: '/the-system#drops' }],
      },
    ],
  },
  {
    id: 'fit-fabric-care',
    title: 'Fit, fabric and care',
    items: [
      {
        id: 'how-should-it-fit',
        question: 'How should the T-shirts fit?',
        answer: [
          'Relaxed: room through the shoulders and sleeve, body lengths that feel balanced, a neckline that sits comfortably and side seams that hang straight. Measurements for each size will come from finished samples.',
        ],
        facts: [{ id: 'size.chart' }],
        links: [{ label: 'Size guide', href: '/help/size-guide' }],
      },
      {
        id: 'what-are-they-made-from',
        question: 'What are the T-shirts made from?',
        answer: [
          'We are still choosing. We plan to compare two weights of cotton jersey on finished samples, and we are exploring traceable Giza and other long-staple cottons. The final material, construction and care are settled after the samples have been worn and tested.',
        ],
        links: [{ label: 'What we plan, and what is still open', href: '/help/size-guide#planned' }],
      },
      {
        id: 'how-to-care',
        question: 'How do I care for a T-shirt?',
        answer: ['Care instructions are settled after wash testing, so they are not published yet.'],
        facts: [{ id: 'care.instructions' }],
      },
      {
        id: 'size-guide',
        question: 'Where is the size guide?',
        answer: ['There is a dedicated size guide under Help, and each piece links to it.'],
        links: [{ label: 'Open the size guide', href: '/help/size-guide' }],
      },
    ],
  },
  {
    id: 'ordering-and-payment',
    title: 'Ordering and payment',
    items: [
      {
        id: 'guest-checkout',
        question: 'Do I need an account to order?',
        answer: [
          'No. You can check out as a guest with an email address. An account lets you follow your orders in one place.',
        ],
        links: [{ label: 'Track an order', href: '/track' }],
      },
      {
        id: 'payment-methods',
        question: 'Which payment methods can I use?',
        answer: [
          'The accepted methods will be listed once the payment provider is live. Until then the shop is a preview: checkout uses a test payment service and no real payment is taken.',
        ],
        facts: [{ id: 'payments.methods' }],
      },
      {
        id: 'final-prices',
        question: 'Are the prices final?',
        answer: ['Not yet. The shop shows sample prices while it is in preview.'],
        facts: [{ id: 'pricing.final' }],
      },
      {
        id: 'after-paying',
        question: 'What happens after I pay?',
        answer: ['The confirmation page shows your order number, the pieces, the payment status and your delivery details.'],
      },
    ],
  },
  {
    id: 'delivery-and-returns',
    title: 'Delivery and returns',
    items: [
      {
        id: 'delivery-time',
        question: 'How long will delivery take?',
        answer: ['Dispatch and delivery times are being confirmed and will be published before launch.'],
        facts: [{ id: 'delivery.dispatch' }, { id: 'delivery.window' }],
        links: [{ label: 'Shipping', href: '/help/shipping' }],
      },
      {
        id: 'track-order',
        question: 'How do I track my order?',
        answer: ['Use Track order with your order number and the email you used at checkout, or open the order from your account.'],
        links: [{ label: 'Track an order', href: '/track' }, { label: 'Your account', href: '/account' }],
      },
      {
        id: 'returns-and-exchanges',
        question: 'Can I return or exchange a piece?',
        answer: ['The return window, the exchange process and which pieces are eligible are being confirmed and will be published before launch.'],
        facts: [{ id: 'returns.window' }, { id: 'returns.exchange' }],
        links: [{ label: 'Returns', href: '/help/returns' }],
      },
    ],
  },
  {
    id: 'after-hours',
    title: 'After Hours',
    items: [
      {
        id: 'what-is-after-hours',
        question: 'What is After Hours?',
        answer: [
          'A private community that continues A&D after your purchase: fits, discussions, ideas, voting and small gatherings. Angels and Demons members share one space.',
        ],
        links: [{ label: 'How it fits into the system', href: '/the-system#after-hours' }],
      },
      {
        id: 'when-invited',
        question: 'When will I be invited?',
        answer: [
          'Our plan is to invite you after your first piece. If early shopping is offered at a launch, that window is communicated separately from the invitation to join the community.',
        ],
        facts: [{ id: 'launch.earlyAccess' }, { id: 'community.minAge' }],
      },
    ],
  },
  {
    id: 'privacy-and-contact',
    title: 'Privacy and contact',
    items: [
      {
        id: 'your-details',
        question: 'What does A&D do with my details?',
        answer: ['The privacy notice explains what is collected and why, in plain language.'],
        links: [{ label: 'Privacy', href: '/privacy' }],
      },
      {
        id: 'contact',
        question: 'How do I reach A&D?',
        answer: ['Contact details are being confirmed and will be published before launch.'],
        facts: [{ id: 'support.email' }, { id: 'support.hours' }],
      },
    ],
  },
];
