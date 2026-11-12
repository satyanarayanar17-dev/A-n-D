import type { Metadata } from 'next';
import Link from 'next/link';
import { CoEmpty, CoSection, CoUnavailable, LevelBadge } from '@/components/after-hours/co-bits';
import { CommunityPage } from '@/components/after-hours/community-page';
import { ThreadList } from '@/components/after-hours/thread-list';
import { enforceGate, getEvents, getMyFits, getMyIdeas, getPolls, getThreads, requireMember } from '@/lib/after-hours';
import {
  capabilityLabels, closesLabel, dayParts, eventKindLabel, fitStatus, formatClock, ideaStatus, levelName, plainName, pluralize, pollPhase, rsvpPhase, sideName,
  type AhEvent, type AhFit, type AhIdea,
} from '@/lib/community';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Your After Hours' };

const rsvpChip = (event: AhEvent) => {
  switch (rsvpPhase(event)) {
    case 'going': return <span className="co-chip" data-tone="ok">You are going</span>;
    case 'waitlist': return <span className="co-chip" data-tone="wait">On the waitlist</span>;
    default: return null;
  }
};

function tally<T>(items: T[], status: (item: T) => { label: string; tone: string }): { label: string; tone: string; count: number }[] {
  const counts = new Map<string, { label: string; tone: string; count: number }>();
  for (const item of items) {
    const { label, tone } = status(item);
    counts.set(label, { label, tone, count: (counts.get(label)?.count ?? 0) + 1 });
  }
  return [...counts.values()];
}

export default async function MemberHome() {
  const member = await requireMember();
  const [polls, events, threads, ideas, fits] = await Promise.all([getPolls(), getEvents('UPCOMING'), getThreads(undefined, undefined, 4, 0), getMyIdeas(), getMyFits()]);
  [polls, events, threads, ideas, fits].forEach(enforceGate);
  const now = Date.now();

  const openPolls = polls.ok && 'polls' in polls ? polls.polls.filter(poll => pollPhase(poll) !== 'closed').slice(0, 2) : [];
  const upcoming = events.ok && 'events' in events ? events.events.slice(0, 3) : [];
  const myIdeas: AhIdea[] = ideas.ok && 'ideas' in ideas ? ideas.ideas : [];
  const myFits: AhFit[] = fits.ok && 'fits' in fits ? fits.fits : [];
  const abilities = capabilityLabels(member.capabilities);

  return (
    <CommunityPage
      eyebrow="After Hours"
      title={`Welcome back, *${plainName(member.displayName)}.*`}
      lead="Here is what is open to you today."
      section="home"
      who={<><span>{member.displayName}</span><LevelBadge level={member.level} /></>}
      banner={!member.conductAccepted ? (
        <aside className="co-gate" role="note" data-testid="conduct-banner">
          <p className="ad-eyebrow ad-eyebrow--accent">One thing first</p>
          <p className="co-gate-title">Read the Code of Conduct to <em>finish joining.</em></p>
          <p className="ad-muted">It only takes a minute, and it is how we look after each other.</p>
          <Link className="ad-button ad-button--primary" href="/after-hours/join">Read and confirm <span aria-hidden="true">↗</span></Link>
        </aside>
      ) : null}
    >
      <div className="co-home-grid">
        <CoSection id="votes" title="Open *votes*" action={<Link className="ad-link" href="/after-hours/vote">All votes <span className="ad-arrow" aria-hidden="true">↗</span></Link>}>
          {!polls.ok ? <CoUnavailable what="Voting" retryHref="/after-hours/home" /> : openPolls.length ? (
            <ul className="co-minicards">
              {openPolls.map(poll => (
                <li key={poll.id}>
                  <Link className="co-minicard" href="/after-hours/vote">
                    <span className="co-tags">
                      <span className="co-chip" data-tone={poll.myOptionIds.length ? 'ok' : 'wait'}>{poll.myOptionIds.length ? 'You voted' : 'Waiting for your vote'}</span>
                    </span>
                    <span className="co-minicard-title">{poll.title}</span>
                    <span className="ad-muted co-small">{closesLabel(poll.closesAt, now)}</span>
                  </Link>
                </li>
              ))}
            </ul>
          ) : <CoEmpty title="No vote is open right now." text="The next question is on its way. We will put it here as soon as it is ready." />}
        </CoSection>

        <CoSection id="events" title="Coming *up*" action={<Link className="ad-link" href="/after-hours/events">All events <span className="ad-arrow" aria-hidden="true">↗</span></Link>}>
          {!events.ok ? <CoUnavailable what="Events" retryHref="/after-hours/home" /> : upcoming.length ? (
            <ul className="co-minicards">
              {upcoming.map(event => {
                const day = dayParts(event.startsAt);
                return (
                  <li key={event.id}>
                    <Link className="co-minicard co-minicard--event" href={`/after-hours/events#${event.slug}`}>
                      <time className="co-mini-date" dateTime={event.startsAt}><span>{day.day}</span><span>{day.month}</span></time>
                      <span className="co-minicard-text">
                        <span className="co-minicard-title">{event.title}</span>
                        <span className="ad-muted co-small">{eventKindLabel(event.kind)}{event.city ? ` · ${event.city}` : ''} · {formatClock(event.startsAt)} IST</span>
                        {rsvpChip(event)}
                      </span>
                    </Link>
                  </li>
                );
              })}
            </ul>
          ) : <CoEmpty title="Nothing is planned just yet." text="Gatherings are announced here first. Check back soon, or start a discussion about what you would love to see." action={<Link className="ad-link" href="/after-hours/discuss">Open the discussions <span className="ad-arrow" aria-hidden="true">↗</span></Link>} />}
        </CoSection>
      </div>

      <CoSection id="discussions" title="From the *discussions*" action={<Link className="ad-link" href="/after-hours/discuss">All discussions <span className="ad-arrow" aria-hidden="true">↗</span></Link>}>
        {!threads.ok ? <CoUnavailable what="The discussion board" retryHref="/after-hours/home" /> : 'threads' in threads && threads.threads.length
          ? <ThreadList threads={threads.threads} />
          : <CoEmpty title="It is quiet in here." text="Be the first to start a conversation about a pair, a theme or what you are wearing." action={<Link className="ad-button co-button--small" href="/after-hours/discuss">Start a thread</Link>} />}
      </CoSection>

      <div className="co-home-grid">
        <CoSection id="submissions" title="Your *submissions*">
          <div className="co-card co-summary">
            <div>
              <p className="ad-eyebrow">Ideas</p>
              {myIdeas.length ? <ul className="co-tally">{tally(myIdeas, idea => ideaStatus(idea.status)).map(row => <li key={row.label}><span className="co-chip" data-tone={row.tone}>{row.label}</span> {row.count}</li>)}</ul> : <p className="ad-muted">You have not shared an idea yet.</p>}
              <Link className="ad-link" href="/after-hours/ideas">{myIdeas.length ? 'See your ideas' : 'Share an idea'} <span className="ad-arrow" aria-hidden="true">↗</span></Link>
            </div>
            <div>
              <p className="ad-eyebrow">Fits</p>
              {myFits.length ? <ul className="co-tally">{tally(myFits, fit => fitStatus(fit.status)).map(row => <li key={row.label}><span className="co-chip" data-tone={row.tone}>{row.label}</span> {row.count}</li>)}</ul> : <p className="ad-muted">You have not shared a fit yet.</p>}
              <Link className="ad-link" href="/after-hours/fits">{myFits.length ? 'See your fits' : 'Share a fit'} <span className="ad-arrow" aria-hidden="true">↗</span></Link>
            </div>
          </div>
        </CoSection>

        <CoSection id="level" title="Your *level*">
          <div className="co-card co-level-panel">
            <p className="co-level-line"><LevelBadge level={member.level} /> {member.side ? <span className="ad-muted">· {sideName(member.side)}</span> : null}{member.city ? <span className="ad-muted"> · {member.city}</span> : null}</p>
            <p className="ad-muted">{pluralize(abilities.length, 'thing')} you can do as a {levelName(member.level).toLowerCase()}:</p>
            <ul className="co-tags co-tags--wrap">{abilities.map(label => <li key={label} className="co-chip">{label}</li>)}</ul>
            <p className="ad-muted co-small">Levels recognise how you take part. The team promotes members who join in, so there is nothing to buy or apply for.</p>
          </div>
        </CoSection>
      </div>
    </CommunityPage>
  );
}
