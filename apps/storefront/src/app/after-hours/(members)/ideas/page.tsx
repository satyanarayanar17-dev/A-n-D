import type { Metadata } from 'next';
import { CoEmpty, CoNote, CoSection, CoUnavailable, LevelBadge } from '@/components/after-hours/co-bits';
import { CommunityPage } from '@/components/after-hours/community-page';
import { IdeaForm } from '@/components/after-hours/idea-form';
import { IdeaList } from '@/components/after-hours/idea-list';
import { enforceGate, getMyIdeas, requireMember } from '@/lib/after-hours';
import { friendlyMessage, levelName } from '@/lib/community';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Ideas' };

export default async function IdeasPage() {
  const member = await requireMember();
  const result = await getMyIdeas();
  enforceGate(result);
  const ideas = result.ok && 'ideas' in result ? result.ideas : [];
  const canCreative = member.capabilities.includes('SUBMIT_CREATIVE');

  return (
    <CommunityPage
      eyebrow="After Hours"
      title="Your ideas, *read by people.*"
      lead="Suggest a theme, a pairing or a creative piece. Everything you share is read by someone at A&D, and you can follow what happens to it here."
      section="ideas"
      who={<><span>{member.displayName}</span><LevelBadge level={member.level} /></>}
    >
      <div className="co-two">
        <CoSection id="share" title="Share an *idea*">
          <div className="co-card">
            <IdeaForm canCreative={canCreative} creativeLevel={levelName('CREATOR')} />
          </div>
        </CoSection>
        <CoSection id="yours" title="What you have *shared*">
          {result.code === 'UNAVAILABLE' ? <CoUnavailable what="Your ideas" retryHref="/after-hours/ideas" /> : !result.ok ? <CoNote tone="error">{friendlyMessage(result.code, 'idea')}</CoNote> : ideas.length
            ? <IdeaList ideas={ideas} />
            : <CoEmpty title="Nothing here yet." text="Your first idea could be the next theme. Share one and it will appear here, with where it stands." />}
        </CoSection>
      </div>
    </CommunityPage>
  );
}
