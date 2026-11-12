import type { Metadata } from 'next';
import { CoEmpty, CoNote, CoSection, CoUnavailable, LevelBadge } from '@/components/after-hours/co-bits';
import { CommunityPage } from '@/components/after-hours/community-page';
import { PollCard } from '@/components/after-hours/poll-card';
import { enforceGate, getPolls, requireMember } from '@/lib/after-hours';
import { closesLabel, formatMoment, friendlyMessage, pollPhase, type AhPoll } from '@/lib/community';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Vote' };

const RECENT = 4;

function Polls({ polls, now }: { polls: AhPoll[]; now: number }) {
  return (
    <div className="co-stack">
      {polls.map(poll => <PollCard key={poll.id} poll={poll} closes={closesLabel(poll.closesAt, now)} closesOn={formatMoment(poll.closesAt)} />)}
    </div>
  );
}

export default async function VotePage() {
  const member = await requireMember();
  const result = await getPolls();
  enforceGate(result);
  const now = Date.now();
  const polls = result.ok && 'polls' in result ? result.polls : [];
  const open = polls.filter(poll => pollPhase(poll) !== 'closed');
  const closed = polls.filter(poll => pollPhase(poll) === 'closed');

  return (
    <CommunityPage
      eyebrow="After Hours"
      title="What should we create *next?*"
      lead="Members choose the themes and pairings we look at next. One clear question at a time, and you can change your vote until it closes."
      section="vote"
      who={<><span>{member.displayName}</span><LevelBadge level={member.level} /></>}
    >
      {result.code === 'UNAVAILABLE' ? <CoUnavailable what="Voting" retryHref="/after-hours/vote" /> : !result.ok ? <CoNote tone="error">{friendlyMessage(result.code, 'vote')}</CoNote> : (
        <>
          <CoSection id="open" title="Open *now*">
            {open.length ? <Polls polls={open} now={now} /> : <CoEmpty title="No vote is open right now." text="The next question is on its way. When it opens, it appears here, and your home page shows it too." />}
          </CoSection>
          {closed.length ? (
            <CoSection id="closed" title="Closed *votes*" lead="How the community chose.">
              <Polls polls={closed.slice(0, RECENT)} now={now} />
              {closed.length > RECENT ? (
                <details className="co-details co-earlier">
                  <summary className="co-linkbutton">Show {closed.length - RECENT} earlier {closed.length - RECENT === 1 ? 'vote' : 'votes'}</summary>
                  <Polls polls={closed.slice(RECENT)} now={now} />
                </details>
              ) : null}
            </CoSection>
          ) : null}
        </>
      )}
    </CommunityPage>
  );
}
