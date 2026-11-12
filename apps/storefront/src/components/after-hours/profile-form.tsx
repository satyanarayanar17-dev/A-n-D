'use client';
import { useActionState } from 'react';
import { updateProfileAction } from '@/app/after-hours/actions';
import { LIMITS, idleState, type AhMember } from '@/lib/community';
import { FormMessage, Submit } from './form-bits';
import { TextField } from './text-field';

/**
 * How you appear to other members: a display name (never your real name or email), and optionally a side, a city and a
 * short bio. Nothing else about you is shown to anyone. Reply emails are on by default and can be turned off here.
 */
export function ProfileForm({ member }: { member: AhMember }) {
  const [state, save, pending] = useActionState(updateProfileAction, idleState);
  const values = state.fields ?? {};
  const notify = state.fields ? values.notifyReplies === 'on' : member.notifyReplies;
  return (
    <form action={save} className="ad-form co-form" data-testid="profile-form">
      <fieldset disabled={pending}>
        <TextField id="profile-name" name="displayName" label="Display name" maxLength={LIMITS.displayName.max} minLength={LIMITS.displayName.min} required defaultValue={values.displayName ?? member.displayName} hint="This is the only name other members see." autoComplete="nickname" />
        <div className="ad-form-grid">
          <div className="ad-field co-field">
            <label htmlFor="profile-side"><span>Your side</span></label>
            <select id="profile-side" name="side" defaultValue={values.side ?? member.side ?? ''}>
              <option value="">Both of me</option>
              <option value="angels">Angels</option>
              <option value="demons">Demons</option>
            </select>
          </div>
          <TextField id="profile-city" name="city" label="Your city" maxLength={LIMITS.city.max} wide={false} counter={false} defaultValue={values.city ?? member.city ?? ''} hint="Optional. Helps people find gatherings near them." autoComplete="address-level2" />
        </div>
        <TextField id="profile-bio" name="bio" label="A line about you" multiline rows={3} maxLength={LIMITS.bio.max} defaultValue={values.bio ?? member.bio ?? ''} hint="Optional. Plain words only: no links, email addresses or phone numbers." />
        <label className="co-check co-check--top">
          <input type="checkbox" name="notifyReplies" defaultChecked={notify} />
          <span>Email me when someone replies to my threads or comments. At most one email per thread an hour.</span>
        </label>
        <Submit label="Save profile" pending={pending} pendingLabel="Saving…" />
      </fieldset>
      <FormMessage state={state} />
    </form>
  );
}
