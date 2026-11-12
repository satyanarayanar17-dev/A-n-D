import { dayParts, eventKindLabel, eventLockMessage, formatRange, levelName, seatsLabel, type AhEvent, type AhLeaderboard } from '@/lib/community';
import { ChallengeBoard } from './challenge-board';
import { RsvpPanel } from './rsvp-panel';

/** One gathering: when and where, who is hosting, how many places are left, and your RSVP. The venue appears only once you are going. */
export function EventCard({ event, memberSide, board, past = false }: { event: AhEvent; memberSide: string | null; board?: AhLeaderboard | null; past?: boolean }) {
  const day = dayParts(event.startsAt);
  const lock = eventLockMessage(event);
  const range = formatRange(event.startsAt, event.endsAt);
  return (
    <article className="co-card co-event" id={event.slug} aria-labelledby={`event-${event.id}`} data-testid="event-card" data-past={past || undefined}>
      <time className="co-date" dateTime={event.startsAt} aria-label={range}>
        <span className="co-date-day">{day.day}</span>
        <span className="co-date-month">{day.month}</span>
        <span className="co-date-week">{day.weekday}</span>
      </time>
      <div className="co-event-body">
        <header className="co-card-head">
          <div className="co-tags">
            <span className="co-chip">{eventKindLabel(event.kind)}</span>
            {event.isChallenge ? <span className="co-chip" data-tone="ok">Angels against Demons</span> : null}
            {event.minLevel !== 'MEMBER' ? <span className="co-chip">{levelName(event.minLevel)} and above</span> : null}
          </div>
          <h3 id={`event-${event.id}`} className="ad-h3">{event.title}</h3>
          <p className="co-meta">
            <span>{range}</span>
            {event.city ? <span className="ad-muted">{event.city}</span> : null}
            {event.host ? <span className="ad-muted">Hosted by {event.host.displayName}</span> : null}
          </p>
        </header>
        {event.description ? <p className="co-prose">{event.description}</p> : null}
        {event.venueDetails ? (
          <div className="co-venue" data-testid="venue-details">
            <p className="ad-eyebrow ad-eyebrow--accent">Where to find us</p>
            <p>{event.venueDetails}</p>
          </div>
        ) : null}
        {past
          ? <p className="ad-muted co-small">{event.status === 'COMPLETED' ? 'This event has taken place.' : lock}</p>
          : (<>
              <p className="ad-muted co-small">{seatsLabel(event)}</p>
              <RsvpPanel event={event} memberSide={memberSide} lock={lock} />
            </>)}
        {board ? <ChallengeBoard board={board} /> : null}
      </div>
    </article>
  );
}
