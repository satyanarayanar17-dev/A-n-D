'use client';
import { startTransition, useActionState, useEffect, useRef, type FormEvent } from 'react';
import { submitIdeaAction } from '@/app/after-hours/actions';
import { LIMITS, idleState } from '@/lib/community';
import { FormMessage, Submit } from './form-bits';
import { ImagePicker } from './image-picker';
import { TextField } from './text-field';
import { useImageUpload } from './use-image-upload';

/**
 * Suggest a theme, a pairing or a creative piece. Plain text only (links, emails and phone numbers are refused to keep
 * everyone safe from spam). A reference image is optional; creative work needs the Creator level.
 */
export function IdeaForm({ canCreative, creativeLevel }: { canCreative: boolean; creativeLevel: string }) {
  const [state, submit, pending] = useActionState(submitIdeaAction, idleState);
  const upload = useImageUpload('IDEA');
  const form = useRef<HTMLFormElement>(null);

  useEffect(() => {
    if (state.ok) { form.current?.reset(); upload.clear(); }
    else if (state.code === 'MEDIA_NOT_FOUND') upload.forget();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state.stamp]);

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    if (upload.file) {
      const mediaId = await upload.ensure();
      if (!mediaId) return;
      data.set('mediaId', mediaId);
    }
    startTransition(() => { submit(data); });
  }

  const busy = pending || upload.status === 'uploading';
  return (
    <form ref={form} onSubmit={onSubmit} className="ad-form co-form" data-testid="idea-form">
      <fieldset disabled={busy}>
        <div className="co-segment" role="radiogroup" aria-label="What are you sharing?">
          <label><input type="radio" name="kind" value="IDEA" defaultChecked={(state.fields?.kind ?? 'IDEA') === 'IDEA'} /><span>An idea</span></label>
          <label data-disabled={!canCreative || undefined}>
            <input type="radio" name="kind" value="CREATIVE" disabled={!canCreative} defaultChecked={state.fields?.kind === 'CREATIVE'} /><span>Creative work</span>
          </label>
        </div>
        {!canCreative ? <p className="ad-muted co-note-line">Creative work unlocks at {creativeLevel} level.</p> : null}
        <TextField id="idea-title" name="title" label="Title" maxLength={LIMITS.ideaTitle.max} minLength={LIMITS.ideaTitle.min} required defaultValue={state.fields?.title} hint="A theme, a pairing, a piece you would like to see." />
        <TextField id="idea-body" name="body" label="Tell us more" multiline rows={6} maxLength={LIMITS.ideaBody.max} minLength={LIMITS.ideaBody.min} required defaultValue={state.fields?.body} hint="Plain words only: no links, email addresses or phone numbers." />
        <ImagePicker upload={upload} label="A reference image" hint="A mood, a sketch, a colour. JPEG, PNG or WebP, up to 5 MB." />
        <Submit label="Share with the team" pending={busy} pendingLabel={upload.status === 'uploading' ? 'Uploading…' : 'Sending…'} />
      </fieldset>
      <FormMessage state={state} />
    </form>
  );
}
