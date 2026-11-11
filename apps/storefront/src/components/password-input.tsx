'use client';

import { useId, useState } from 'react';
import { UiIcon } from './ui-icon';

export function PasswordInput({ create = false }: { create?: boolean }) {
  const [visible, setVisible] = useState(false);
  const id = useId();
  return <div className="password-field"><div className="password-label"><label htmlFor={id}>Password</label>{create && <span id={`${id}-hint`} className="field-note">At least 12 characters</span>}</div><div className="password-control"><input id={id} name="password" type={visible ? 'text' : 'password'} autoComplete={create ? 'new-password' : 'current-password'} aria-describedby={create ? `${id}-hint` : undefined} required minLength={create ? 12 : undefined} maxLength={72} /><button type="button" aria-label={visible ? 'Hide password' : 'Show password'} aria-pressed={visible} onClick={() => setVisible(value => !value)}><UiIcon name={visible ? 'eyeClosed' : 'eye'} /></button></div></div>;
}
