import { agoLabel, groupComments, type AhComment } from '@/lib/community';
import { CommentItem } from './comment-item';

/** The conversation under a thread: comments oldest first, each with its replies one level below (never deeper). */
export function CommentThread({ comments, threadId, locked }: { comments: AhComment[]; threadId: string; locked: boolean }) {
  const now = Date.now();
  const nodes = groupComments(comments);
  return (
    <ol className="co-comments" aria-label="Replies">
      {nodes.map(({ comment, replies }) => (
        <li key={comment.id}>
          <CommentItem comment={comment} when={agoLabel(comment.createdAt, now)} threadId={threadId} canReply={!locked} />
          {replies.length ? (
            <ol className="co-replies" aria-label={`Replies to ${comment.authorName}`}>
              {replies.map(reply => (
                <li key={reply.id}><CommentItem comment={reply} when={agoLabel(reply.createdAt, now)} threadId={threadId} canReply={false} isReply /></li>
              ))}
            </ol>
          ) : null}
        </li>
      ))}
    </ol>
  );
}
