import Link from 'next/link';

export type MemberSection = 'home' | 'vote' | 'ideas' | 'events' | 'fits' | 'discuss' | 'profile';

const SECTIONS: { id: MemberSection; label: string; href: string }[] = [
  { id: 'home', label: 'Home', href: '/after-hours/home' },
  { id: 'vote', label: 'Vote', href: '/after-hours/vote' },
  { id: 'ideas', label: 'Ideas', href: '/after-hours/ideas' },
  { id: 'events', label: 'Events', href: '/after-hours/events' },
  { id: 'fits', label: 'Fits', href: '/after-hours/fits' },
  { id: 'discuss', label: 'Discuss', href: '/after-hours/discuss' },
  { id: 'profile', label: 'Profile', href: '/after-hours/profile' },
];

/** The members' section navigation: a quiet, scrollable strip under the page head. */
export function MemberNav({ current }: { current: MemberSection }) {
  return (
    <nav className="co-nav" aria-label="After Hours sections">
      <ul>
        {SECTIONS.map(section => (
          <li key={section.id}>
            <Link href={section.href} aria-current={section.id === current ? 'page' : undefined}>{section.label}</Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}
