import type { Metadata } from 'next';
import { CoEmpty, CoNote, CoSection, CoUnavailable, FilterNav, LevelBadge, Pager } from '@/components/after-hours/co-bits';
import { CommunityPage } from '@/components/after-hours/community-page';
import { FitForm } from '@/components/after-hours/fit-form';
import { FitGrid, MyFits } from '@/components/after-hours/fit-grid';
import { getProducts } from '@/lib/commerce';
import { enforceGate, getEvents, getFits, getMyFits, requireMember } from '@/lib/after-hours';
import { canEnterChallenge, friendlyMessage, idValue, isSide, pageNumber } from '@/lib/community';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Fits' };

const PER_PAGE = 12;
const first = (value: string | string[] | undefined) => Array.isArray(value) ? value[0] : value;

export default async function FitsPage({ searchParams }: { searchParams: Promise<{ side?: string | string[]; event?: string | string[]; page?: string | string[] }> }) {
  const member = await requireMember();
  const params = await searchParams;
  const sideParam = first(params.side)?.toLowerCase();
  const side = isSide(sideParam) ? sideParam : undefined;
  const eventId = idValue(first(params.event)) ?? undefined;
  const page = pageNumber(first(params.page));

  const [wall, mine, events, catalogue] = await Promise.all([getFits(side, eventId, PER_PAGE, (page - 1) * PER_PAGE), getMyFits(), getEvents('UPCOMING'), getProducts()]);
  [wall, mine, events].forEach(enforceGate);

  const fits = wall.ok && 'fits' in wall ? wall.fits : [];
  const total = wall.ok && 'total' in wall ? wall.total : 0;
  const pages = Math.max(1, Math.ceil(total / PER_PAGE));
  const myFits = mine.ok && 'fits' in mine ? mine.fits : [];
  const challenges = events.ok && 'events' in events ? events.events : [];
  const pieces = Object.fromEntries(catalogue.products.map(product => [product.id, product.title]));
  const entering = challenges.filter(canEnterChallenge).map(event => ({ id: event.id, title: event.title }));
  const closed = challenges.filter(event => event.isChallenge && event.challengeClosed).map(event => event.id);

  const query = (next: { side?: string; event?: string; page?: number }) => {
    const search = new URLSearchParams();
    const nextSide = 'side' in next ? next.side : side;
    const nextEvent = 'event' in next ? next.event : eventId;
    if (nextSide) search.set('side', nextSide);
    if (nextEvent) search.set('event', nextEvent);
    if (next.page && next.page > 1) search.set('page', String(next.page));
    const text = search.toString();
    return `/after-hours/fits${text ? `?${text}` : ''}`;
  };
  const challengeFilters = challenges.filter(event => event.isChallenge).slice(0, 3);

  return (
    <CommunityPage
      eyebrow="After Hours"
      title="How it’s *worn.*"
      lead="Share how you wear a piece and see how other members do. Every photo is looked at by a person before it is shown to anyone else."
      section="fits"
      who={<><span>{member.displayName}</span><LevelBadge level={member.level} /></>}
    >
      <div className="co-two">
        <CoSection id="share" title="Share a *fit*">
          <div className="co-card">
            <FitForm pieces={Object.entries(pieces).map(([slug, name]) => ({ slug, name }))} challenges={entering} memberSide={member.side} />
          </div>
        </CoSection>
        <CoSection id="yours" title="Your *fits*" lead="Only you can see a photo while it waits for review.">
          {mine.code === 'UNAVAILABLE' ? <CoUnavailable what="Your fits" retryHref="/after-hours/fits" /> : myFits.length
            ? <MyFits fits={myFits} />
            : <CoEmpty title="No fits yet." text="Your first photo will show here with where it stands: waiting for review, live, or taken down." />}
        </CoSection>
      </div>

      <CoSection id="wall" title="The *wall*">
        <FilterNav
          label="Filter fits"
          items={[
            { href: query({ side: undefined, event: undefined }), label: 'Everyone', current: !side && !eventId },
            { href: query({ side: 'angels', event: undefined }), label: 'Angels', current: side === 'angels' && !eventId },
            { href: query({ side: 'demons', event: undefined }), label: 'Demons', current: side === 'demons' && !eventId },
            ...challengeFilters.map(event => ({ href: query({ side: undefined, event: event.id }), label: event.title, current: eventId === event.id })),
          ]}
        />
        {wall.code === 'UNAVAILABLE' ? <CoUnavailable what="The wall" retryHref="/after-hours/fits" /> : !wall.ok ? <CoNote tone="error">{friendlyMessage(wall.code, 'fit')}</CoNote> : fits.length ? (
          <>
            <FitGrid fits={fits} pieces={pieces} closedChallenges={closed} />
            <Pager page={page} pages={pages} hrefFor={target => query({ page: target })} />
          </>
        ) : <CoEmpty title={side || eventId ? 'No fits here yet.' : 'The wall is waiting for its first photo.'} text={side || eventId ? 'Try another filter, or be the one who starts it.' : 'Photos appear here once our team has approved them. Yours could be the first.'} />}
      </CoSection>
    </CommunityPage>
  );
}
