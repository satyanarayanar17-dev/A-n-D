import type { Metadata } from 'next';
import Link from 'next/link';
import { ChallengeBoard } from '@/components/after-hours/challenge-board';
import { CoSection, LevelBadge } from '@/components/after-hours/co-bits';
import { CommunityPage } from '@/components/after-hours/community-page';
import { ProfileForm } from '@/components/after-hours/profile-form';
import { enforceGate, getEvents, getLeaderboard, requireMember } from '@/lib/after-hours';
import { capabilityLabels, formatDay, levelName, sideName } from '@/lib/community';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Your profile' };

export default async function ProfilePage() {
  const member = await requireMember();
  const [coming, past] = await Promise.all([getEvents('UPCOMING'), getEvents('PAST')]);
  enforceGate(coming);
  const challenges = [...(coming.ok && 'events' in coming ? coming.events : []), ...(past.ok && 'events' in past ? past.events : [])].filter(event => event.isChallenge);
  const latest = challenges[0];
  const board = latest ? await getLeaderboard(latest.id) : null;
  const standing = board && board.ok && 'leaderboard' in board ? board.leaderboard : null;
  const abilities = capabilityLabels(member.capabilities);

  return (
    <CommunityPage
      eyebrow="After Hours"
      title="How you *appear.*"
      lead="Other members see your display name and nothing else about you: not your real name, your email or your orders."
      section="profile"
      who={<><span>{member.displayName}</span><LevelBadge level={member.level} /></>}
    >
      <div className="co-two">
        <CoSection id="profile" title="Your *profile*">
          <div className="co-card">
            <ProfileForm member={member} />
          </div>
        </CoSection>
        <div className="co-stack">
          <CoSection id="standing" title="Your *standing*">
            <div className="co-card co-level-panel">
              <p className="co-level-line"><LevelBadge level={member.level} /> <span className="ad-muted">· member since {formatDay(member.joinedAt)}</span></p>
              <p className="ad-muted">At {levelName(member.level)} level you can:</p>
              <ul className="co-tags co-tags--wrap">{abilities.map(label => <li key={label} className="co-chip">{label}</li>)}</ul>
              <p className="ad-muted co-small">Levels recognise how you take part. The team promotes members who join in: there is nothing to buy or apply for.</p>
            </div>
          </CoSection>
          {standing ? (
            <CoSection id="challenge" title={member.side ? `${sideName(member.side)} in the *challenge*` : 'The latest *challenge*'}>
              <ChallengeBoard board={standing} />
            </CoSection>
          ) : null}
          <p className="ad-muted co-small">Your account, orders and sign-in details live on <Link className="ad-text-link" href="/account">your account page</Link>.</p>
        </div>
      </div>
    </CommunityPage>
  );
}
