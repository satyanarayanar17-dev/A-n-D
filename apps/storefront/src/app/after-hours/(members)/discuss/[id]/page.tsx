import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { CoNote, CoUnavailable, LevelBadge } from '@/components/after-hours/co-bits';
import { CommentForm } from '@/components/after-hours/comment-form';
import { CommentThread } from '@/components/after-hours/comment-thread';
import { CommunityPage } from '@/components/after-hours/community-page';
import { ReportButton } from '@/components/after-hours/report-button';
import { enforceGate, getComments, getThread, requireMember } from '@/lib/after-hours';
import { agoLabel, categoryLabel, friendlyMessage, idValue } from '@/lib/community';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Discussion' };

export default async function ThreadPage({ params }: { params: Promise<{ id: string }> }) {
  const member = await requireMember();
  const id = idValue((await params).id);
  if (!id) notFound();
  const [found, replies] = await Promise.all([getThread(id), getComments(id, 200, 0)]);
  enforceGate(found);
  enforceGate(replies);
  if (found.code === 'NOT_FOUND') notFound();

  const thread = found.ok && 'thread' in found ? found.thread : null;
  const comments = replies.ok && 'comments' in replies ? replies.comments : [];
  const now = Date.now();

  if (!thread) {
    return (
      <CommunityPage eyebrow="After Hours" title="This conversation is *taking a moment.*" section="discuss" who={<><span>{member.displayName}</span><LevelBadge level={member.level} /></>}>
        {found.code === 'UNAVAILABLE' ? <CoUnavailable what="This discussion" retryHref={`/after-hours/discuss/${id}`} /> : <CoNote tone="error">{friendlyMessage(found.code, 'thread')}</CoNote>}
        <p><Link className="ad-link" href="/after-hours/discuss"><span aria-hidden="true">←</span> Back to the discussions</Link></p>
      </CommunityPage>
    );
  }

  const locked = thread.status === 'LOCKED';
  return (
    <CommunityPage
      eyebrow={`${categoryLabel(thread.category)}${thread.category === 'CITY' && thread.city ? ` · ${thread.city}` : ''}`}
      title={thread.title}
      rawTitle
      section="discuss"
      who={<><span>{member.displayName}</span><LevelBadge level={member.level} /></>}
    >
      <p className="co-back"><Link className="ad-link" href="/after-hours/discuss"><span aria-hidden="true">←</span> All discussions</Link></p>
      <article className="co-card co-thread-head" data-testid="thread" aria-label="The thread">
        <header className="co-comment-head">
          <span className="co-comment-name">{thread.mine ? 'You' : thread.authorName}</span>
          <span className="ad-muted co-small">started {agoLabel(thread.createdAt, now)}</span>
          {thread.pinned ? <span className="co-chip" data-tone="ok">Pinned</span> : null}
          {locked ? <span className="co-chip" data-tone="quiet">Locked</span> : null}
        </header>
        <p className="co-comment-body co-thread-body">{thread.body}</p>
        {thread.mine ? null : <div className="co-comment-actions"><ReportButton targetType="THREAD" targetId={thread.id} noun="thread" /></div>}
      </article>

      <section className="co-section" aria-labelledby="replies-title">
        <div className="co-section-head"><h2 id="replies-title" className="ad-h2 co-h2">{comments.length === 1 ? '1 reply' : `${comments.length} replies`}</h2></div>
        {replies.code === 'UNAVAILABLE' ? <CoUnavailable what="The replies" retryHref={`/after-hours/discuss/${id}`} /> : comments.length
          ? <CommentThread comments={comments} threadId={thread.id} locked={locked} />
          : <p className="ad-muted" data-testid="no-replies">No replies yet. Be the first.</p>}
        {locked
          ? <p className="co-lock" role="note">This thread is locked, so new replies are not possible. You can still read it.</p>
          : <div className="co-card co-reply-main"><CommentForm threadId={thread.id} /></div>}
      </section>
    </CommunityPage>
  );
}
