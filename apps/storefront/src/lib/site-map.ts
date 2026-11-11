/**
 * One information-architecture registry feeding the header, mobile menu, footer,
 * sitemap and the link-crawl test. A link is shown once its phase has been built,
 * so the site never links to a page that does not exist yet.
 */
export type NavGroup = 'shop' | 'ad' | 'help' | 'legal';

export interface SiteLink {
  id: string;
  href: string;
  label: string;
  group: NavGroup;
  /** First build phase in which the target exists. */
  phase: number;
  /** Shown in the primary header navigation as well as the footer. */
  primary?: boolean;
}

/** Highest revamp phase whose routes exist. Bumped as each phase lands. */
export const BUILT_PHASE = 2;

export const SITE_LINKS: readonly SiteLink[] = [
  { id: 'shop-all', href: '/shop', label: 'Shop All', group: 'shop', phase: 3, primary: true },
  { id: 'angels', href: '/angels', label: 'Angels', group: 'shop', phase: 2 },
  { id: 'demons', href: '/demons', label: 'Demons', group: 'shop', phase: 2 },
  { id: 'lookbook', href: '/lookbook', label: 'Lookbook', group: 'shop', phase: 5, primary: true },
  { id: 'our-story', href: '/our-story', label: 'Our Story', group: 'ad', phase: 5, primary: true },
  { id: 'the-system', href: '/the-system', label: 'The A&D System', group: 'ad', phase: 5 },
  { id: 'after-hours', href: '/after-hours', label: 'After Hours', group: 'ad', phase: 6, primary: true },
  { id: 'faqs', href: '/help/faqs', label: 'FAQs', group: 'help', phase: 5 },
  { id: 'size-guide', href: '/help/size-guide', label: 'Size Guide', group: 'help', phase: 5 },
  { id: 'track', href: '/track', label: 'Track Order', group: 'help', phase: 4 },
  { id: 'shipping', href: '/help/shipping', label: 'Shipping', group: 'help', phase: 5 },
  { id: 'returns', href: '/help/returns', label: 'Returns', group: 'help', phase: 5 },
  { id: 'privacy', href: '/privacy', label: 'Privacy', group: 'legal', phase: 5 },
  { id: 'terms', href: '/terms', label: 'Terms', group: 'legal', phase: 5 },
  { id: 'credits', href: '/credits', label: 'Credits', group: 'legal', phase: 5 },
];

/** The shop entry point for a side. `/collections` stands in until Shop All (phase 3) exists. */
export function shopHref(side?: 'angels' | 'demons' | null, built: number = BUILT_PHASE): string {
  if (built >= 3) return side ? `/shop?side=${side}` : '/shop';
  return side ? `/collections?realm=${side}` : '/collections';
}

export const GROUP_TITLES: Record<NavGroup, string> = { shop: 'Shop', ad: 'A&D', help: 'Help', legal: 'Legal' };
export const GROUP_ORDER: readonly NavGroup[] = ['shop', 'ad', 'help', 'legal'];

export function readyLinks(built: number = BUILT_PHASE): SiteLink[] {
  return SITE_LINKS.filter(link => link.phase <= built);
}

export function linksByGroup(group: NavGroup, built: number = BUILT_PHASE): SiteLink[] {
  return readyLinks(built).filter(link => link.group === group);
}

export function primaryLinks(built: number = BUILT_PHASE): SiteLink[] {
  return readyLinks(built).filter(link => link.primary);
}
