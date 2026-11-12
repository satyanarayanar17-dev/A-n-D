'use client';
import { useState, type ReactNode } from 'react';

/**
 * A labelled text input or textarea with a live character count. The label is real text above the control (never a
 * placeholder). Uncontrolled, so a form action's automatic reset still empties it; `defaultValue` comes from the action's
 * `fields` so a refused submit keeps what was typed.
 */
export function TextField({ id, name, label, hint, multiline = false, rows = 4, maxLength, minLength, defaultValue = '', required = false, autoComplete = 'off', wide = true, counter = true }: {
  id: string;
  name: string;
  label: string;
  hint?: ReactNode;
  multiline?: boolean;
  rows?: number;
  maxLength: number;
  minLength?: number;
  defaultValue?: string;
  required?: boolean;
  autoComplete?: string;
  wide?: boolean;
  counter?: boolean;
}) {
  const [length, setLength] = useState([...defaultValue].length);
  const shared = {
    id, name, required, maxLength, minLength, autoComplete, defaultValue,
    'aria-describedby': hint ? `${id}-hint` : undefined,
    onInput: (event: { currentTarget: { value: string } }) => setLength([...event.currentTarget.value].length),
  };
  return (
    <div className={`ad-field co-field${wide ? ' ad-field--wide' : ''}`}>
      <label htmlFor={id}><span>{label}</span></label>
      {multiline ? <textarea rows={rows} {...shared} /> : <input type="text" {...shared} />}
      <div className="co-field-foot">
        {hint ? <small id={`${id}-hint`}>{hint}</small> : <span />}
        {counter ? <small className="co-count" aria-hidden="true">{length} / {maxLength}</small> : null}
      </div>
    </div>
  );
}
