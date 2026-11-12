import Link from 'next/link';
import { LOOKBOOK_FILTERS, type LookbookFilter } from '@/lib/lookbook';

const LABELS: Record<LookbookFilter, string> = { all: 'All', angels: 'Angels', demons: 'Demons' };

/**
 * ALL | ANGELS | DEMONS. Plain links to /lookbook?side=…, so the filter works without script, can be
 * bookmarked and shared, and keeps the reader's place on the page when it changes.
 */
export function LookbookFilterNav({ active, counts }: { active: LookbookFilter; counts: Readonly<Record<LookbookFilter, number>> }) {
  return (
    <nav className="lb-filter" aria-label="Show looks from">
      {LOOKBOOK_FILTERS.map(filter => (
        <Link
          key={filter}
          href={`/lookbook?side=${filter}`}
          scroll={false}
          aria-current={filter === active ? 'true' : undefined}
          data-filter={filter}
        >
          {LABELS[filter]}<span className="lb-count" aria-hidden="true">{counts[filter]}</span>
        </Link>
      ))}
    </nav>
  );
}
