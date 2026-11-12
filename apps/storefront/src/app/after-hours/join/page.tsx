import type { Metadata } from 'next';
import Link from 'next/link';
import type { ReactNode } from 'react';
import { Inline } from '@/components/editorial/inline';
import { ClaimPanel } from '@/components/after-hours/claim-panel';
import { CommunityPage } from '@/components/after-hours/community-page';
import { ConductForm } from '@/components/after-hours/conduct-form';
import { ConductSummary } from '@/components/after-hours/conduct';
import { SignInPanel } from '@/components/after-hours/sign-in-panel';
import { TbcBanner } from '@/components/ui/fact';
import { getCommunity, getInvitation } from '@/lib/after-hours';
import { GATE_COPY, friendlyMessage, joinState, type AhInvitation, type JoinState } from '@/lib/community';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = {
  title: 'Join After Hours',
  description: 'Open your invitation, read the Code of Conduct and step into After Hours.',
  robots: { index: false, follow: false },
};

/** An invitation token as the API mints it: URL-safe characters only. Anything else is the same as an unknown token. */
const tokenShape = /^[A-Za-z0-9_-]{8,300}$/;

type Screen = { eyebrow: string; title: string; lead: string };
const SCREENS: Record<JoinState, Screen> = {
  claim: { eyebrow: 'Your invitation', title: 'Claim your *place.*', lead: 'Your first order has opened the door to After Hours. Create your account with the email address you ordered with, and your place is yours.' },
  'sign-in': { eyebrow: 'Members only', title: 'Sign in to step *inside.*', lead: 'After Hours is for A&D customers. Sign in with the account you ordered with.' },
  'wrong-account': { eyebrow: 'Your invitation', title: 'This invitation is for *another account.*', lead: 'Sign in with the account the invitation was sent to, and you can step inside.' },
  conduct: { eyebrow: 'One last step', title: 'Before you *step inside.*', lead: 'Read how we look after each other, then confirm and you are in.' },
  member: { eyebrow: 'Your place is ready', title: 'You are *in.*', lead: 'Welcome to After Hours. Vote, share, meet and talk, with people who see both sides.' },
  order: { eyebrow: GATE_COPY.order.eyebrow, title: GATE_COPY.order.title, lead: GATE_COPY.order.text },
  paused: { eyebrow: GATE_COPY.paused.eyebrow, title: GATE_COPY.paused.title, lead: GATE_COPY.paused.text },
  invalid: { eyebrow: 'Your invitation', title: 'We could not open *this invitation.*', lead: 'The link may have expired or already been used. If you have an account, signing in takes you straight to After Hours.' },
  'rate-limited': { eyebrow: 'Just a moment', title: 'Slow *down a moment.*', lead: friendlyMessage('RATE_LIMITED') },
  offline: { eyebrow: GATE_COPY.offline.eyebrow, title: GATE_COPY.offline.title, lead: GATE_COPY.offline.text },
};

const CARD_TITLES: Record<JoinState, string> = {
  claim: 'Create your *account*', 'sign-in': 'Sign *in*', 'wrong-account': 'Sign *in*', conduct: 'The Code of *Conduct*', member: 'Your place is *ready*',
  order: 'What *next*', paused: 'What *next*', invalid: 'What *next*', 'rate-limited': 'Try *again*', offline: 'Try *again*',
};

const first = (value: string | string[] | undefined) => Array.isArray(value) ? value[0] : value;

export default async function JoinPage({ searchParams }: { searchParams: Promise<{ invite?: string | string[] }> }) {
  const params = await searchParams;
  const rawInvite = first(params.invite);
  const provided = typeof rawInvite === 'string' && rawInvite.length > 0;
  const token = provided && tokenShape.test(rawInvite) ? rawInvite : '';

  const [community, inviteResult] = await Promise.all([getCommunity(), token ? getInvitation(token) : Promise.resolve(null)]);
  const member = community.kind === 'member' ? community.member : null;
  const viewer = community.kind === 'member' ? 'member' : community.reason;
  const invitation: AhInvitation | null = inviteResult && 'invitation' in inviteResult ? inviteResult.invitation : null;
  const invite = inviteResult
    ? { code: inviteResult.code, ok: inviteResult.ok, invitation }
    : provided ? { code: 'INVALID_OR_EXPIRED', ok: false, invitation: null } : null;
  const state = joinState({ viewer, conductAccepted: member?.conductAccepted, invite });
  const screen = SCREENS[state];
  const returnTo = token ? `/after-hours/join?invite=${token}` : '/after-hours/join';
  const title = state === 'conduct' && member ? `Welcome, *${member.displayName}.*` : screen.title;

  let panel: ReactNode = null;
  let showConduct = false;
  switch (state) {
    case 'claim':
      panel = (
        <>
          {invitation ? <ClaimPanel token={token} emailMasked={invitation.emailMasked} /> : null}
          <details className="co-details co-already">
            <summary className="co-linkbutton">Already created your account? Sign in</summary>
            <SignInPanel next={returnTo} heading="Sign in to continue" />
          </details>
        </>
      );
      showConduct = true;
      break;
    case 'sign-in':
      panel = <SignInPanel next={token ? returnTo : '/after-hours/home'} />;
      showConduct = true;
      break;
    case 'wrong-account':
      panel = (
        <>
          {invitation ? <p className="ad-muted">This invitation was sent for <strong>{invitation.emailMasked}</strong>.</p> : null}
          <SignInPanel next={returnTo} heading="Sign in with that account" />
        </>
      );
      showConduct = true;
      break;
    case 'conduct':
      break;
    case 'member':
      panel = <Link className="ad-button ad-button--primary" href="/after-hours/home" data-testid="enter-after-hours">Enter After Hours <span aria-hidden="true">↗</span></Link>;
      break;
    case 'order':
      panel = (
        <div className="co-actions">
          <Link className="ad-button ad-button--primary" href="/shop">Shop the pairs <span aria-hidden="true">↗</span></Link>
          <Link className="ad-button" href="/after-hours#how-you-get-in">How you get in</Link>
        </div>
      );
      break;
    case 'paused':
      panel = <Link className="ad-button" href="/help">Visit the Help pages</Link>;
      break;
    case 'invalid':
      panel = viewer === 'member'
        ? <Link className="ad-button ad-button--primary" href="/after-hours/home">Enter After Hours <span aria-hidden="true">↗</span></Link>
        : (
          <>
            <SignInPanel next="/after-hours/home" />
            <p className="ad-muted co-small">Ordered as a guest and not yet created your account? Look your order up on the <Link className="ad-text-link" href="/track">tracking page</Link>: it has a button to create your account.</p>
          </>
        );
      break;
    case 'rate-limited':
      panel = <Link className="ad-button" href={returnTo}>Try again</Link>;
      break;
    default:
      panel = <Link className="ad-button" href={returnTo}>Try again</Link>;
  }

  return (
    <CommunityPage eyebrow={screen.eyebrow} title={title} lead={screen.lead} className="co-join">
      <div className="co-join-grid" data-testid="join" data-state={state}>
        <section className="co-card co-join-card" aria-labelledby="join-title">
          <h2 id="join-title" className="ad-h3"><Inline text={CARD_TITLES[state]} /></h2>
          {state === 'conduct' ? (
            <>
              <TbcBanner ids={['community.minAge', 'community.conductVersion']}>The age and eligibility rule, and the reviewed Code of Conduct, are still being confirmed.</TbcBanner>
              <ConductSummary heading={false} />
              {member ? <ConductForm /> : null}
            </>
          ) : panel}
        </section>
        {showConduct ? (
          <aside className="co-card co-join-side" aria-label="The Code of Conduct">
            <TbcBanner ids={['community.minAge', 'community.conductVersion']}>The age and eligibility rule, and the reviewed Code of Conduct, are still being confirmed.</TbcBanner>
            <ConductSummary />
            <p className="ad-muted co-small">You will read and confirm this when you join.</p>
          </aside>
        ) : null}
      </div>
    </CommunityPage>
  );
}
