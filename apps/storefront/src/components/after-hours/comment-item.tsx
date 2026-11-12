'use client';
import { useActionState, useState } from 'react';
import { deleteCommentAction, editCommentAction } from '@/app/after-hours/actions';
import { LIMITS, commentPlaceholder, idleState, type AhComment } from '@/lib/community';
import { ActionButton } from './action-button';
import { CommentForm } from './comment-form';
import { FormMessage, Submit } from './form-bits';
import { ReportButton } from './report-button';
import { TextField } from './text-field';

/**
 * One comment. Yours can be edited for a short while and deleted at any time; other people's can be reported. A comment
 * that is hidden, removed or deleted keeps its place (so replies stay attached) and says so instead of showing text.
 * `when` is worded on the server so it matches in the browser.
 */
export function CommentItem({ comment, when, threadId, canReply, isReply = false }: { comment: AhComment; when: string; threadId: string; canReply: boolean; isReply?: boolean }) {
  const [mode, setMode] = useState<'view' | 'edit' | 'reply'>('view');
  const visible = comment.status === 'VISIBLE' && comment.body != null;
  return (
    <article className="co-comment" data-testid="comment" data-reply={isReply || undefined} data-mine={comment.mine || undefined} id={`comment-${comment.id}`}>
      <header className="co-comment-head">
        <span className="co-comment-name">{comment.mine ? 'You' : comment.authorName}</span>
        <span className="ad-muted co-small">{when}{comment.editedAt ? ' · edited' : ''}</span>
      </header>
      {mode === 'edit' && visible
        ? <EditForm comment={comment} onDone={() => setMode('view')} />
        : visible ? <p className="co-comment-body">{comment.body}</p> : <p className="co-comment-body co-comment-gone">{commentPlaceholder(comment.status)}</p>}
      {visible && mode !== 'edit' ? (
        <div className="co-comment-actions">
          {canReply && !isReply ? <button type="button" className="co-linkbutton" onClick={() => setMode(mode === 'reply' ? 'view' : 'reply')} aria-expanded={mode === 'reply'}>Reply</button> : null}
          {comment.mine && comment.canEdit ? <button type="button" className="co-linkbutton" onClick={() => setMode('edit')}>Edit</button> : null}
          {comment.mine ? <ActionButton action={deleteCommentAction} fields={{ id: comment.id }} label="Delete" confirmLabel="Yes, delete" /> : <ReportButton targetType="COMMENT" targetId={comment.id} noun="comment" />}
        </div>
      ) : null}
      {mode === 'reply' ? (
        <div className="co-reply-box">
          <CommentForm threadId={threadId} parentId={comment.id} label={`Reply to ${comment.mine ? 'yourself' : comment.authorName}`} submitLabel="Post reply" idSuffix={comment.id} onDone={() => setMode('view')} />
        </div>
      ) : null}
    </article>
  );
}

function EditForm({ comment, onDone }: { comment: AhComment; onDone: () => void }) {
  const [state, save, pending] = useActionState(async (previous: typeof idleState, form: FormData) => {
    const result = await editCommentAction(previous, form);
    if (result.ok) onDone();
    return result;
  }, idleState);
  return (
    <form action={save} className="ad-form co-form">
      <input type="hidden" name="id" value={comment.id} />
      <fieldset disabled={pending}>
        <TextField id={`edit-${comment.id}`} name="body" label="Edit your comment" multiline rows={3} maxLength={LIMITS.comment.max} minLength={LIMITS.comment.min} required defaultValue={state.fields?.body ?? comment.body ?? ''} />
        <div className="co-comment-actions">
          <Submit label="Save" pending={pending} pendingLabel="Saving…" small />
          <button type="button" className="co-linkbutton" onClick={onDone}>Cancel</button>
        </div>
      </fieldset>
      <FormMessage state={state.ok ? { ok: true, message: '' } : state} />
    </form>
  );
}
