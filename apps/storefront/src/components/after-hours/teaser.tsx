import Link from 'next/link';
import { closesLabel, dayParts, eventKindLabel, formatClock, pluralize, type AhTeaserResult, type Unavailable } from '@/lib/community';

type TeaserCopy = { emptyPolls: string; emptyEvents: string; offline: string };

/**
 * The public glimpse of the community: how many members (rounded down by the API), the polls that are open and the
 * gatherings coming up. No option labels, venues or names reach a visitor, so there is nothing here to hide from them.
 */
export function Teaser({ result, copy, member }: { result: AhTeaserResult | Unavailable; copy: TeaserCopy; member: boolean }) {
  const teaser = 'teaser' in result ? result.teaser : null;
  if (!result.ok || !teaser) return <p className="co-aside" role="status" data-testid="teaser-offline">{copy.offline}</p>;
  const now = Date.now();
  return (
    <div className="co-live" data-testid="teaser">
      <div className="co-card co-live-count">
        <p className="ad-eyebrow">Members</p>
        {teaser.memberCount >= 5
          ? <p className="co-count-big" data-testid="teaser-count">{teaser.memberCount}<span className="co-count-plus">+</span></p>
          : <p className="co-count-big co-count-big--word">Opening</p>}
        <p className="ad-muted">{teaser.memberCount >= 5 ? 'people have stepped inside.' : 'Be among the first to step inside.'}</p>
      </div>

      <div className="co-card">
        <p className="ad-eyebrow">Open votes</p>
        {teaser.openPolls.length ? (
          <ul className="co-minilist">
            {teaser.openPolls.map((poll, index) => (
              <li key={`${poll.title}-${index}`}>
                <span className="co-minilist-title">{poll.title}</span>
                <span className="ad-muted co-small">{pluralize(poll.optionCount, 'option')} · {closesLabel(poll.closesAt, now)}</span>
              </li>
            ))}
          </ul>
        ) : <p className="ad-muted">{copy.emptyPolls}</p>}
        {member ? <Link className="ad-link" href="/after-hours/vote">Go and vote <span className="ad-arrow" aria-hidden="true">↗</span></Link> : null}
      </div>

      <div className="co-card">
        <p className="ad-eyebrow">Coming up</p>
        {teaser.upcomingEvents.length ? (
          <ul className="co-minilist">
            {teaser.upcomingEvents.map(event => {
              const day = dayParts(event.startsAt);
              return (
                <li key={event.slug} className="co-mini-event">
                  <time className="co-mini-date" dateTime={event.startsAt}><span>{day.day}</span><span>{day.month}</span></time>
                  <span>
                    <span className="co-minilist-title">{event.title}</span>
                    <span className="ad-muted co-small">{eventKindLabel(event.kind)}{event.city ? ` · ${event.city}` : ''} · {formatClock(event.startsAt)} IST{event.isChallenge ? ' · Angels against Demons' : ''}</span>
                  </span>
                </li>
              );
            })}
          </ul>
        ) : <p className="ad-muted">{copy.emptyEvents}</p>}
        {member ? <Link className="ad-link" href="/after-hours/events">See the events <span className="ad-arrow" aria-hidden="true">↗</span></Link> : null}
      </div>
    </div>
  );
}
