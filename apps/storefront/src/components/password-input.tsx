'use client';

import { useId, useState } from 'react';
import { UiIcon } from './ui-icon';

/** A password field with a show/hide control. The label is real text above the control, like every other field. */
export function PasswordInput({ create = false, label = 'Password' }: { create?: boolean; label?: string }) {
  const [visible, setVisible] = useState(false);
  const id = useId();
  const hint = `${id}-hint`;
  return (
    <div className="ad-field ad-password">
      <label htmlFor={id}>{label}</label>
      <div className="ad-password-control">
        <input id={id} name="password" type={visible ? 'text' : 'password'} autoComplete={create ? 'new-password' : 'current-password'} aria-describedby={create ? hint : undefined} required minLength={create ? 12 : undefined} maxLength={72} />
        <button type="button" aria-label={visible ? 'Hide password' : 'Show password'} aria-pressed={visible} onClick={() => setVisible(value => !value)}><UiIcon name={visible ? 'eyeClosed' : 'eye'} /></button>
      </div>
      {create && <small id={hint}>At least 12 characters.</small>}
    </div>
  );
}
