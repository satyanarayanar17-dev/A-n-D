'use client';
import { useState, useTransition } from 'react';
import { reactToFitAction } from '@/app/after-hours/actions';
import { idleState, pluralize } from '@/lib/community';

/**
 * A reaction on a member's fit. On a styling-challenge entry the same tap is a vote (a few per challenge, never your own
 * entry, none once it has closed), so the label says "Vote". The count settles at once and rolls back with a plain
 * message if the API refuses.
 */
export function ReactButton({ fitId, count, reacted, challenge = false, closed = false }: { fitId: string; count: number; reacted: boolean; challenge?: boolean; closed?: boolean }) {
  const [view, setView] = useState({ count, reacted });
  const [note, setNote] = useState<{ text: string; error: boolean } | null>(null);
  const [pending, start] = useTransition();

  function toggle() {
    const next = !view.reacted;
    const before = view;
    setView({ count: Math.max(0, view.count + (next ? 1 : -1)), reacted: next });
    setNote(null);
    const data = new FormData();
    data.set('fitId', fitId);
    data.set('on', String(next));
    start(async () => {
      const result = await reactToFitAction(idleState, data);
      if (!result.ok) { setView(before); setNote({ text: result.message, error: true }); return; }
      setView({ count: result.count ?? before.count + (next ? 1 : -1), reacted: result.reacted ?? next });
      if (challenge && typeof result.votesRemaining === 'number') setNote({ text: `${pluralize(result.votesRemaining, 'vote')} left for this challenge.`, error: false });
    });
  }

  const label = challenge ? (view.reacted ? 'Voted' : 'Vote') : view.reacted ? 'Liked' : 'Like';
  return (
    <div className="co-react">
      <button type="button" className="co-reactbtn" aria-pressed={view.reacted} onClick={toggle} disabled={pending || (closed && !view.reacted)} data-testid="react-button">
        <svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true" focusable="false"><path d="M12 20.5s-7.5-4.6-7.5-10.2A4.3 4.3 0 0 1 12 7.6a4.3 4.3 0 0 1 7.5 2.7c0 5.6-7.5 10.2-7.5 10.2Z" fill={view.reacted ? 'currentColor' : 'none'} stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round" /></svg>
        <span>{label}</span>
        <span className="co-reactcount" aria-label={pluralize(view.count, challenge ? 'vote' : 'like')}>{view.count}</span>
      </button>
      {note ? <p className="ad-form-message co-message" data-state={note.error ? 'error' : 'ok'} role="status" aria-live="polite">{note.text}</p> : null}
    </div>
  );
}
