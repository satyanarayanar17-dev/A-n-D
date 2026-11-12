import Link from 'next/link';
import { agoLabel, categoryLabel, type AhThread } from '@/lib/community';

/** The discussion board: pinned threads first, then the most recently active. Each row is one link. */
export function ThreadList({ threads }: { threads: AhThread[] }) {
  const now = Date.now();
  return (
    <ul className="co-threads" aria-label="Discussions">
      {threads.map(thread => (
        <li key={thread.id}>
          <Link className="co-thread" href={`/after-hours/discuss/${thread.id}`} data-testid="thread-row">
            <span className="co-thread-main">
              <span className="co-tags">
                {thread.pinned ? <span className="co-chip" data-tone="ok">Pinned</span> : null}
                {thread.status === 'LOCKED' ? <span className="co-chip" data-tone="quiet">Locked</span> : null}
                <span className="co-chip">{categoryLabel(thread.category)}{thread.category === 'CITY' && thread.city ? ` · ${thread.city}` : ''}</span>
              </span>
              <span className="co-thread-title">{thread.title}</span>
              <span className="ad-muted co-small">{thread.mine ? 'You' : thread.authorName} · started {agoLabel(thread.createdAt, now)}</span>
            </span>
            <span className="co-thread-side">
              {thread.commentCount ? (
                <>
                  <span className="co-thread-count">{thread.commentCount}</span>
                  <span className="ad-muted co-small">{thread.commentCount === 1 ? 'reply' : 'replies'}</span>
                  <span className="ad-muted co-small">last {agoLabel(thread.lastPostAt, now)}</span>
                </>
              ) : <span className="ad-muted co-small">No replies yet</span>}
            </span>
          </Link>
        </li>
      ))}
    </ul>
  );
}
