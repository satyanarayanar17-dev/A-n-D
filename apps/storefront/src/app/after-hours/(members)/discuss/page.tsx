import type { Metadata } from 'next';
import { CoEmpty, CoNote, CoSection, CoUnavailable, FilterNav, LevelBadge, Pager } from '@/components/after-hours/co-bits';
import { CommunityPage } from '@/components/after-hours/community-page';
import { ThreadForm } from '@/components/after-hours/thread-form';
import { ThreadList } from '@/components/after-hours/thread-list';
import { enforceGate, getThreads, requireMember } from '@/lib/after-hours';
import { CATEGORY_LABELS, THREAD_CATEGORIES, categoryParam, friendlyMessage, pageNumber } from '@/lib/community';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Discussions' };

const PER_PAGE = 20;
const first = (value: string | string[] | undefined) => Array.isArray(value) ? value[0] : value;

export default async function DiscussPage({ searchParams }: { searchParams: Promise<{ category?: string | string[]; city?: string | string[]; page?: string | string[] }> }) {
  const member = await requireMember();
  const params = await searchParams;
  const category = categoryParam(first(params.category));
  const cityRaw = (first(params.city) ?? '').replace(/\s+/g, ' ').trim().slice(0, 60);
  const city = category === 'CITY' && cityRaw ? cityRaw : undefined;
  const page = pageNumber(first(params.page));
  const result = await getThreads(category, city, PER_PAGE, (page - 1) * PER_PAGE);
  enforceGate(result);

  const threads = result.ok && 'threads' in result ? result.threads : [];
  const total = result.ok && 'total' in result ? result.total : 0;
  const pages = Math.max(1, Math.ceil(total / PER_PAGE));
  const link = (next: { category?: string; city?: string; page?: number }) => {
    const search = new URLSearchParams();
    if (next.category) search.set('category', next.category.toLowerCase());
    if (next.city) search.set('city', next.city);
    if (next.page && next.page > 1) search.set('page', String(next.page));
    const text = search.toString();
    return `/after-hours/discuss${text ? `?${text}` : ''}`;
  };

  return (
    <CommunityPage
      eyebrow="After Hours"
      title="Talk it *through.*"
      lead="Pairs, themes, what you are wearing and what is happening in your city. Replies stay one level deep, so every conversation is easy to follow."
      section="discuss"
      who={<><span>{member.displayName}</span><LevelBadge level={member.level} /></>}
    >
      <details className="co-card co-start" id="start" open={!threads.length && result.ok ? true : undefined}>
        <summary className="co-start-summary"><span className="ad-h3">Start a <em>thread</em></span><span className="co-start-plus" aria-hidden="true" /></summary>
        <ThreadForm defaultCity={member.city ?? ''} defaultCategory={category ?? 'GENERAL'} />
      </details>

      <CoSection id="threads" title="The *board*">
        <FilterNav
          label="Filter discussions"
          items={[
            { href: link({}), label: 'All', current: !category },
            ...THREAD_CATEGORIES.map(item => ({ href: link({ category: item, city: item === 'CITY' && member.city ? member.city : undefined }), label: CATEGORY_LABELS[item], current: category === item })),
          ]}
        />
        {category === 'CITY' ? (
          <form className="co-cityfilter" method="get" action="/after-hours/discuss">
            <input type="hidden" name="category" value="city" />
            <label className="ad-field co-field">
              <span className="ad-eyebrow">Show one city</span>
              <input name="city" defaultValue={cityRaw} maxLength={60} autoComplete="address-level2" />
            </label>
            <button type="submit" className="ad-button co-button--small">Filter</button>
          </form>
        ) : null}
        {result.code === 'UNAVAILABLE' ? <CoUnavailable what="The discussion board" retryHref="/after-hours/discuss" /> : !result.ok ? <CoNote tone="error">{friendlyMessage(result.code, 'thread')}</CoNote> : threads.length ? (
          <>
            <ThreadList threads={threads} />
            <Pager page={page} pages={pages} hrefFor={target => link({ category, city, page: target })} />
          </>
        ) : <CoEmpty title={category ? 'Nothing here yet.' : 'It is quiet in here.'} text={category ? 'Try another topic, or start the conversation yourself.' : 'Be the first to start a conversation about a pair, a theme or what you are wearing.'} />}
      </CoSection>
    </CommunityPage>
  );
}
