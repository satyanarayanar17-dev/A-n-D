import type { Metadata } from 'next';
import { CoEmpty, CoNote, CoSection, CoUnavailable, LevelBadge } from '@/components/after-hours/co-bits';
import { CommunityPage } from '@/components/after-hours/community-page';
import { EventCard } from '@/components/after-hours/event-card';
import { enforceGate, getEvents, getLeaderboard, requireMember } from '@/lib/after-hours';
import { friendlyMessage, type AhEvent, type AhLeaderboard } from '@/lib/community';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Events' };

/** Standings for a handful of challenges (the board is a small extra, so a slow or failed call never blocks the page). */
async function boards(events: AhEvent[]): Promise<Map<string, AhLeaderboard>> {
  const found = new Map<string, AhLeaderboard>();
  // the member's own challenges first, then the rest, so the standings that matter to them are never the ones dropped
  const challenges = events.filter(event => event.isChallenge).sort((a, b) => Number(!!b.myRsvp) - Number(!!a.myRsvp)).slice(0, 6);
  const results = await Promise.all(challenges.map(event => getLeaderboard(event.id)));
  results.forEach((result, index) => {
    enforceGate(result);
    if (result.ok && 'leaderboard' in result && result.leaderboard) found.set(challenges[index].id, result.leaderboard);
  });
  return found;
}

export default async function EventsPage() {
  const member = await requireMember();
  const [upcoming, past] = await Promise.all([getEvents('UPCOMING'), getEvents('PAST')]);
  enforceGate(upcoming);
  enforceGate(past);
  const coming = upcoming.ok && 'events' in upcoming ? upcoming.events : [];
  const gone = past.ok && 'events' in past ? past.events.slice(0, 6) : [];
  const standings = await boards([...coming, ...gone]);

  return (
    <CommunityPage
      eyebrow="After Hours"
      title="Gatherings, *in person.*"
      lead="Photo walks, workshops, morning runs, listening sessions and small gatherings. Places are limited, and there is a waitlist when one fills up."
      section="events"
      who={<><span>{member.displayName}</span><LevelBadge level={member.level} /></>}
    >
      {upcoming.code === 'UNAVAILABLE' ? <CoUnavailable what="Events" retryHref="/after-hours/events" /> : !upcoming.ok ? <CoNote tone="error">{friendlyMessage(upcoming.code, 'rsvp')}</CoNote> : (
        <>
          <CoSection id="upcoming" title="Coming *up*">
            {coming.length ? (
              <div className="co-stack">
                {coming.map(event => <EventCard key={event.id} event={event} memberSide={member.side} board={standings.get(event.id)} />)}
              </div>
            ) : <CoEmpty title="Nothing is planned just yet." text="New gatherings appear here first, before anywhere else." />}
          </CoSection>
          {gone.length ? (
            <CoSection id="past" title="Already *happened*">
              <div className="co-stack">
                {gone.map(event => <EventCard key={event.id} event={event} memberSide={member.side} board={standings.get(event.id)} past />)}
              </div>
            </CoSection>
          ) : null}
        </>
      )}
    </CommunityPage>
  );
}
