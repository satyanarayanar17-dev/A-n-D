import type { FactId } from '@/content/facts';

/**
 * Privacy and Terms: marked drafts in plain language. The prose only describes how the site and the
 * shop already work. Every legal clause, retention period, jurisdiction and named provider is a
 * <LegalClause> or fact row that shows a visible "to be confirmed" placeholder until it has been
 * written and reviewed. Nothing here is legal advice, and nothing is invented to look final.
 */
export interface LegalFact { id: FactId; note?: string }
export interface LegalLink { label: string; href: string }

export interface PolicySectionCopy {
  id: string;
  title: string;
  paragraphs?: readonly string[];
  /** Bullet list shown after the paragraphs: a short label, then what it covers. */
  list?: readonly { label: string; text: string }[];
  /** Fact rows (label and a "to be confirmed" chip). */
  facts?: readonly LegalFact[];
  /** Block-level clauses that still need confirmed wording. */
  clauses?: readonly FactId[];
  links?: readonly LegalLink[];
}

export interface CookieRow { name: string; purpose: string; kind: 'Essential' | 'Preference' }

export const PRIVACY = {
  meta: {
    title: 'Privacy',
    description: 'What Angels & Demons collects, why, and how you can ask about it. A plain-language draft.',
  },
  head: {
    eyebrow: 'Privacy',
    title: 'Your details, *plainly.*',
    lead: 'What A&D collects, why, and what you can ask us to do. This is a draft in plain language: the parts that need a confirmed detail or a legal review are marked.',
  },
  banner: 'This privacy notice is a draft. It explains how the site works today. The marked parts need confirmed details and a legal review before launch.',
  sections: [
    {
      id: 'who',
      title: 'Who is responsible',
      paragraphs: ['The shop and the community are run by A&D. The legal details are being confirmed.'],
      facts: [{ id: 'company.legalName' }, { id: 'company.address' }, { id: 'support.email' }],
      clauses: ['legal.privacy.controller'],
    },
    {
      id: 'collect',
      title: 'What we collect, and why',
      paragraphs: ['The short version: only what the shop and the community need to work.'],
      list: [
        { label: 'Browsing', text: 'A small cookie remembers the side you last visited, and your browser remembers where you were in the Living Wardrobe. Both only change how a page looks and where it opens.' },
        { label: 'Your bag', text: 'A session cookie, set by the shop, keeps your bag and your sign-in together from page to page.' },
        { label: 'Your account', text: 'Your name, your email address and a password. The password is kept only in a protected, one-way form, so nobody can read it back.' },
        { label: 'Orders and delivery', text: 'The pieces you order, your delivery address and phone number, and whether the payment went through. Card details are entered with the payment provider, never on A&D pages.' },
        { label: 'Newsletter and drop notices', text: 'Your email address, and a record of when and how you agreed. Each signup is confirmed by email before anything is sent.' },
        { label: 'After Hours', text: 'When the community opens: the profile you choose to share, such as a display name, and anything you post. Other members can see it.' },
      ],
    },
    {
      id: 'others',
      title: 'Who else handles your data',
      paragraphs: ['A&D uses outside providers for payments, delivery and email. They handle your details only to do that job.'],
      clauses: ['legal.privacy.processors'],
    },
    {
      id: 'cookies',
      title: 'Cookies and similar storage',
      paragraphs: ['This is everything the site stores in your browser.'],
    },
    {
      id: 'keep',
      title: 'How long we keep it',
      paragraphs: ['How long each kind of detail is kept is being confirmed.'],
      clauses: ['legal.privacy.retention'],
    },
    {
      id: 'rights',
      title: 'Your rights',
      paragraphs: ['How to ask A&D what it holds about you, and how to have it corrected or deleted, is set out here once it is confirmed.'],
      clauses: ['legal.privacy.rights'],
    },
    {
      id: 'changes',
      title: 'Changes to this notice',
      paragraphs: ['Each revision of this notice is dated.'],
      facts: [{ id: 'legal.privacy.updated' }],
    },
  ] as readonly PolicySectionCopy[],
  cookies: [
    { name: 'Side preference', purpose: 'Remembers the side you last visited, so the opening can offer to take you back.', kind: 'Preference' },
    { name: 'Session', purpose: 'Keeps your bag and your sign-in together between pages.', kind: 'Essential' },
    { name: 'Order receipt', purpose: 'After checkout, lets you open your order page without signing in.', kind: 'Essential' },
    { name: 'Wardrobe position', purpose: 'Remembers the last piece you were looking at in the Living Wardrobe.', kind: 'Preference' },
    { name: 'Payment attempt', purpose: 'Holds a one-time key during checkout so a refresh cannot charge you twice.', kind: 'Essential' },
  ] as readonly CookieRow[],
  cookiesNote: 'In this preview the site does not use advertising trackers or analytics.',
} as const;

export const TERMS = {
  meta: {
    title: 'Terms',
    description: 'How buying from Angels & Demons and using the site works. A plain-language draft.',
  },
  head: {
    eyebrow: 'Terms',
    title: 'The terms, *plainly.*',
    lead: 'How buying from A&D and using this site works. This is a draft in plain language: the binding wording, and every detail marked to be confirmed, will be completed and reviewed before launch.',
  },
  banner: 'These terms are a draft. The marked clauses need confirmed details and a legal review before launch. Until then the shop is a preview: orders are test orders and no real payment is taken.',
  sections: [
    {
      id: 'about',
      title: 'About these terms',
      paragraphs: ['These terms cover your use of this website and anything you order from A&D.'],
      facts: [{ id: 'company.legalName' }, { id: 'company.address' }],
    },
    {
      id: 'site',
      title: 'Using the site',
      paragraphs: ['You can browse without an account. The site is for finding, buying and learning about A&D, and for taking part in After Hours once it opens.'],
    },
    {
      id: 'accounts',
      title: 'Accounts',
      paragraphs: ['An account needs a verified email address. Checkout also works as a guest.'],
      clauses: ['legal.terms.accounts'],
    },
    {
      id: 'pieces',
      title: 'Pieces, images and prices',
      paragraphs: [
        'Product images, 3D views and Lookbook photographs are visualisations and styling. They do not establish measurements, fabric specifications or fit. The size guide shows what has been confirmed.',
        'Prices shown are sample prices until final pricing is confirmed.',
      ],
      facts: [{ id: 'pricing.final' }],
      links: [{ label: 'Size guide', href: '/help/size-guide' }],
    },
    {
      id: 'orders',
      title: 'Orders and payment',
      paragraphs: ['An order is placed when payment succeeds. Your order number, the pieces and your delivery details then appear on the confirmation page.'],
      facts: [{ id: 'payments.methods' }],
      clauses: ['legal.terms.orders'],
    },
    {
      id: 'delivery-returns',
      title: 'Delivery, returns and refunds',
      paragraphs: ['How delivery works, and how returns, exchanges and refunds work, is explained on the Shipping and Returns pages.'],
      links: [{ label: 'Shipping', href: '/help/shipping' }, { label: 'Returns', href: '/help/returns' }],
    },
    {
      id: 'after-hours',
      title: 'After Hours',
      paragraphs: ['After Hours is a private community for customers, opened after a first purchase. Members follow its code of conduct.'],
      facts: [{ id: 'community.conductVersion' }, { id: 'community.minAge' }],
      clauses: ['legal.terms.content'],
    },
    {
      id: 'liability',
      title: 'Liability',
      paragraphs: ['The limits on what A&D is liable for are being confirmed.'],
      clauses: ['legal.terms.liability'],
    },
    {
      id: 'law',
      title: 'Governing law and disputes',
      paragraphs: ['Which law applies, and how a dispute is handled, is being confirmed.'],
      clauses: ['legal.terms.governingLaw', 'legal.terms.disputes'],
    },
    {
      id: 'changes',
      title: 'Changes to these terms',
      paragraphs: ['Each revision of these terms is dated.'],
      facts: [{ id: 'legal.terms.updated' }],
    },
  ] as readonly PolicySectionCopy[],
} as const;
