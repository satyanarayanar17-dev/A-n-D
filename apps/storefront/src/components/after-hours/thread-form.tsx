'use client';
import { useActionState, useState } from 'react';
import { createThreadAction } from '@/app/after-hours/actions';
import { CATEGORY_LABELS, LIMITS, THREAD_CATEGORIES, idleState, isCategory } from '@/lib/community';
import { FormMessage, Submit } from './form-bits';
import { TextField } from './text-field';

/** Start a thread. A city thread names its city. Plain text only; the new thread opens as soon as it is posted. */
export function ThreadForm({ defaultCity = '', defaultCategory = 'GENERAL' }: { defaultCity?: string; defaultCategory?: string }) {
  const [state, submit, pending] = useActionState(createThreadAction, idleState);
  const [category, setCategory] = useState(isCategory(state.fields?.category) ? state.fields.category : isCategory(defaultCategory) ? defaultCategory : 'GENERAL');
  return (
    <form action={submit} className="ad-form co-form" data-testid="thread-form">
      <fieldset disabled={pending}>
        <div className="ad-form-grid">
          <div className="ad-field co-field">
            <label htmlFor="thread-category"><span>Topic</span></label>
            <select id="thread-category" name="category" value={category} onChange={event => setCategory(event.currentTarget.value as typeof category)}>
              {THREAD_CATEGORIES.map(item => <option key={item} value={item}>{CATEGORY_LABELS[item]}</option>)}
            </select>
          </div>
          {category === 'CITY' ? (
            <TextField id="thread-city" name="city" label="Your city" maxLength={LIMITS.city.max} required wide={false} counter={false} defaultValue={state.fields?.city ?? defaultCity} autoComplete="address-level2" />
          ) : null}
        </div>
        <TextField id="thread-title" name="title" label="Title" maxLength={LIMITS.threadTitle.max} minLength={LIMITS.threadTitle.min} required defaultValue={state.fields?.title} />
        <TextField id="thread-body" name="body" label="Your message" multiline rows={6} maxLength={LIMITS.threadBody.max} minLength={LIMITS.threadBody.min} required defaultValue={state.fields?.body} hint="Plain words only: no links, email addresses or phone numbers." />
        <Submit label="Start the thread" pending={pending} pendingLabel="Posting…" />
      </fieldset>
      <FormMessage state={state} />
    </form>
  );
}
