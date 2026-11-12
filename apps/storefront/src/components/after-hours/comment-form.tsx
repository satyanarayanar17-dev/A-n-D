'use client';
import { useActionState, useEffect, useRef } from 'react';
import { postCommentAction } from '@/app/after-hours/actions';
import { LIMITS, idleState } from '@/lib/community';
import { FormMessage, Submit } from './form-bits';
import { TextField } from './text-field';

/** A reply to the thread, or (with `parentId`) to one comment. Clears itself once posted. */
export function CommentForm({ threadId, parentId, label = 'Join the conversation', submitLabel = 'Post reply', onDone, idSuffix = 'main' }: { threadId: string; parentId?: string; label?: string; submitLabel?: string; onDone?: () => void; idSuffix?: string }) {
  const [state, submit, pending] = useActionState(postCommentAction, idleState);
  const form = useRef<HTMLFormElement>(null);
  useEffect(() => {
    if (state.ok) { form.current?.reset(); onDone?.(); }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state.stamp]);
  return (
    <form ref={form} action={submit} className="ad-form co-form co-comment-form" data-testid="comment-form">
      <input type="hidden" name="threadId" value={threadId} />
      {parentId ? <input type="hidden" name="parentId" value={parentId} /> : null}
      <fieldset disabled={pending}>
        <TextField id={`${parentId ? 'reply' : 'comment'}-field-${idSuffix}`} name="body" label={label} multiline rows={parentId ? 3 : 4} maxLength={LIMITS.comment.max} minLength={LIMITS.comment.min} required defaultValue={state.fields?.body} />
        <Submit label={submitLabel} pending={pending} pendingLabel="Posting…" small />
      </fieldset>
      <FormMessage state={state.ok ? { ok: true, message: '' } : state} />
    </form>
  );
}
