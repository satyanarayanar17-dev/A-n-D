'use client';
import { startTransition, useActionState, useEffect, useRef, type FormEvent } from 'react';
import { submitFitAction } from '@/app/after-hours/actions';
import { LIMITS, idleState } from '@/lib/community';
import { FormMessage, Submit } from './form-bits';
import { ImagePicker } from './image-picker';
import { TextField } from './text-field';
import { useImageUpload } from './use-image-upload';

export type FitPieceOption = { slug: string; name: string };
export type FitChallengeOption = { id: string; title: string };

/**
 * Share how you wear a piece. The photo goes up through this site's own upload route (the browser never holds the
 * member's token), is kept for the next attempt if something else needs fixing, and then waits for a person at A&D to
 * approve it: until then only you can see it, and the form says so. Featuring consent is optional and separate.
 */
export function FitForm({ pieces, challenges, memberSide }: { pieces: FitPieceOption[]; challenges: FitChallengeOption[]; memberSide: string | null }) {
  const [state, submit, pending] = useActionState(submitFitAction, idleState);
  const upload = useImageUpload('FIT');
  const form = useRef<HTMLFormElement>(null);

  useEffect(() => {
    if (state.ok) { form.current?.reset(); upload.clear(); }
    else if (state.code === 'MEDIA_NOT_FOUND') upload.forget();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state.stamp]);

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const mediaId = await upload.ensure();
    if (!mediaId) return;
    data.set('mediaId', mediaId);
    startTransition(() => { submit(data); });
  }

  const busy = pending || upload.status === 'uploading';
  const side = state.fields?.side ?? memberSide ?? '';
  return (
    <form ref={form} onSubmit={onSubmit} className="ad-form co-form" data-testid="fit-form">
      <fieldset disabled={busy}>
        <ImagePicker upload={upload} label="Your photo" required hint="JPEG, PNG or WebP, up to 5 MB. Location details are removed from the photo." />
        <TextField id="fit-caption" name="caption" label="Caption" maxLength={LIMITS.caption.max} multiline rows={3} defaultValue={state.fields?.caption} hint="Optional. Plain words only: no links, email addresses or phone numbers." />
        <div className="ad-form-grid">
          <div className="ad-field co-field">
            <label htmlFor="fit-piece"><span>The piece you are wearing</span></label>
            <select id="fit-piece" name="productSlug" defaultValue={state.fields?.productSlug ?? ''}>
              <option value="">Not sure, or not an A&amp;D piece</option>
              {pieces.map(piece => <option key={piece.slug} value={piece.slug}>{piece.name}</option>)}
            </select>
          </div>
          <div className="ad-field co-field">
            <label htmlFor="fit-side"><span>Your side</span></label>
            <select id="fit-side" name="side" defaultValue={side}>
              <option value="">Both of me</option>
              <option value="angels">Angels</option>
              <option value="demons">Demons</option>
            </select>
          </div>
        </div>
        {challenges.length ? (
          <div className="ad-field co-field">
            <label htmlFor="fit-event"><span>Enter a styling challenge</span></label>
            <select id="fit-event" name="eventId" defaultValue={state.fields?.eventId ?? ''}>
              <option value="">Not for a challenge</option>
              {challenges.map(challenge => <option key={challenge.id} value={challenge.id}>{challenge.title}</option>)}
            </select>
            <small>Entries take the side you chose when you said you were going.</small>
          </div>
        ) : null}
        <label className="co-check co-check--top">
          <input type="checkbox" name="consentToFeature" />
          <span>A&amp;D may ask to feature this photo, with my display name, in the future. This is optional, and it does not change who can see the photo today.</span>
        </label>
        <p className="co-note-line ad-muted">Every photo is looked at by a person before other members can see it. Until then only you can.</p>
        <Submit label="Share my fit" pending={busy} pendingLabel={upload.status === 'uploading' ? 'Uploading…' : 'Sending…'} />
      </fieldset>
      <FormMessage state={state} />
    </form>
  );
}
