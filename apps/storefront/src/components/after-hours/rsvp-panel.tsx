'use client';
import { useActionState } from 'react';
import { rsvpAction } from '@/app/after-hours/actions';
import { idleState, isSide, rsvpPhase, sideName, type AhEvent } from '@/lib/community';
import { FormMessage, Submit } from './form-bits';

/**
 * The RSVP controls for one event. Capacity, the waitlist and who may come are the API's rules; this panel shows the
 * state you are in (going, on the waitlist, cancelled) and the one thing you can do next. A challenge asks which side
 * you are on, and an event that is full says so plainly and offers the waitlist.
 */
export function RsvpPanel({ event, memberSide, lock }: { event: AhEvent; memberSide: string | null; lock: string | null }) {
  const [state, go, going] = useActionState(rsvpAction, idleState);
  const [left, leave, leaving] = useActionState(rsvpAction, idleState);
  const phase = rsvpPhase(event);
  const mine = event.myRsvp;
  const full = event.seatsLeft != null && event.seatsLeft <= 0;
  const defaultSide = isSide(mine?.side) ? mine.side : isSide(memberSide) ? memberSide : 'angels';
  const message = (left.stamp ?? 0) > (state.stamp ?? 0) ? left : state;

  if (phase === 'attended') return <p className="co-rsvp-status"><span className="co-chip" data-tone="ok">You were there</span></p>;
  if (phase === 'missed') return <p className="co-rsvp-status"><span className="co-chip" data-tone="quiet">Marked as not attended</span></p>;

  const cancelForm = (label: string) => (
    <form action={leave} className="co-inline">
      <input type="hidden" name="eventId" value={event.id} />
      <input type="hidden" name="status" value="CANCELLED" />
      <button type="submit" className="co-linkbutton" disabled={leaving}>{leaving ? 'Please wait…' : label}</button>
    </form>
  );

  if (phase === 'going' || phase === 'waitlist') {
    return (
      <div className="co-rsvp" data-testid="rsvp-panel" data-phase={phase}>
        <p className="co-rsvp-status">
          {phase === 'going'
            ? <span className="co-chip" data-tone="ok">You are going{mine && mine.guests > 0 ? ' with a guest' : ''}{event.isChallenge && isSide(mine?.side) ? ` · ${sideName(mine.side)}` : ''}</span>
            : <span className="co-chip" data-tone="wait">On the waitlist{mine?.waitlistPosition ? ` · place ${mine.waitlistPosition}` : ''}</span>}
        </p>
        {phase === 'waitlist' ? <p className="ad-muted co-small">If a place opens up you will be moved into it automatically. Check back here.</p> : null}
        {event.canRsvp && phase === 'going' ? (
          <details className="co-details">
            <summary className="co-linkbutton">Change guest or side</summary>
            <RsvpFields event={event} action={go} pending={going} defaultSide={defaultSide} defaultGuest={(mine?.guests ?? 0) > 0} label="Save changes" />
          </details>
        ) : null}
        {event.canRsvp ? cancelForm(phase === 'going' ? 'Cancel my RSVP' : 'Leave the waitlist') : null}
        <FormMessage state={message} />
      </div>
    );
  }

  if (!event.canRsvp) return <p className="co-lock" role="note">{lock ?? 'RSVPs are not open for this event.'}</p>;
  return (
    <div className="co-rsvp" data-testid="rsvp-panel" data-phase="none">
      {phase === 'cancelled' ? <p className="ad-muted co-small">You cancelled before. You are welcome to come back.</p> : null}
      <RsvpFields event={event} action={go} pending={going} defaultSide={defaultSide} defaultGuest={false} label={full ? 'Join the waitlist' : 'I am going'} />
      <FormMessage state={message} />
    </div>
  );
}

function RsvpFields({ event, action, pending, defaultSide, defaultGuest, label }: { event: AhEvent; action: (form: FormData) => void; pending: boolean; defaultSide: string; defaultGuest: boolean; label: string }) {
  return (
    <form action={action} className="ad-form co-form co-rsvp-form">
      <input type="hidden" name="eventId" value={event.id} />
      <input type="hidden" name="status" value="GOING" />
      <fieldset disabled={pending}>
        {event.isChallenge ? (
          <div className="co-segment" role="radiogroup" aria-label="Which side are you on?">
            <label><input type="radio" name="side" value="angels" defaultChecked={defaultSide === 'angels'} /><span>Angels</span></label>
            <label><input type="radio" name="side" value="demons" defaultChecked={defaultSide === 'demons'} /><span>Demons</span></label>
          </div>
        ) : null}
        <label className="co-check">
          <input type="checkbox" name="guests" value="1" defaultChecked={defaultGuest} />
          <span>Bring one guest</span>
        </label>
        <Submit label={label} pending={pending} pendingLabel="Saving…" small />
      </fieldset>
    </form>
  );
}
