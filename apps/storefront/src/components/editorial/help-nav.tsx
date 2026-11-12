import Link from 'next/link';

export const HELP_TOPICS = [
  { id: 'overview', href: '/help', label: 'Overview' },
  { id: 'faqs', href: '/help/faqs', label: 'FAQs' },
  { id: 'size-guide', href: '/help/size-guide', label: 'Size guide' },
  { id: 'shipping', href: '/help/shipping', label: 'Shipping' },
  { id: 'returns', href: '/help/returns', label: 'Returns' },
] as const;

export type HelpTopic = (typeof HELP_TOPICS)[number]['id'];

/** Moves between the help pages. The current page is marked for assistive technology as well as visually. */
export function HelpNav({ current }: { current: HelpTopic }) {
  return (
    <nav className="ed-subnav" aria-label="Help topics">
      {HELP_TOPICS.map(topic => (
        <Link key={topic.id} href={topic.href} aria-current={topic.id === current ? 'page' : undefined}>{topic.label}</Link>
      ))}
    </nav>
  );
}
