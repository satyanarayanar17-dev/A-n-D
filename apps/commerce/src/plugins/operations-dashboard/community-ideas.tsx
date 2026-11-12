import { Button, FullWidthPageBlock, Textarea } from '@vendure/dashboard';
import { useState } from 'react';
import { dateLabel, ideaNextStatuses, statusLabel } from './community-model';
import {
  CommunityPage, Empty, ErrorLine, Field, MediaPreview, OutcomeNotice, Pager, Panel, SelectField, StatusBadge, useCommunityData, usePermissionFlags, useStaffAction,
} from './community-ui';

type Idea = {
  id: string; memberId: string; memberName: string; kind: string; title: string; body: string; status: string; staffNote: string | null;
  mediaId: string | null; createdAt: string; updatedAt: string;
};
type IdeasResult = { ahIdeas: { totalItems: number; items: Idea[] } };

const query = `query CommunityIdeas($status: String, $take: Int, $skip: Int) { ahIdeas(status: $status, take: $take, skip: $skip) {
  totalItems items { id memberId memberName kind title body status staffNote mediaId createdAt updatedAt }
} }`;
const reviewMutation = `mutation ReviewIdea($id: ID!, $status: String!, $staffNote: String) { ahReviewIdea(id: $id, status: $status, staffNote: $staffNote) { ok code message } }`;
const TAKE = 20;
const FILTERS = [
  { value: '', label: 'Everything' }, { value: 'SUBMITTED', label: 'Submitted' }, { value: 'UNDER_REVIEW', label: 'Under review' }, { value: 'SHORTLISTED', label: 'Shortlisted' },
  { value: 'ACCEPTED', label: 'Accepted' }, { value: 'DECLINED', label: 'Declined' }, { value: 'WITHDRAWN', label: 'Withdrawn' },
];

export function IdeasPage() {
  const flags = usePermissionFlags();
  const [status, setStatus] = useState('SUBMITTED');
  const [skip, setSkip] = useState(0);
  const data = useCommunityData<IdeasResult>('ideas', query, { status: status || null, take: TAKE, skip });
  const ideas = data.data?.ahIdeas;
  return <CommunityPage pageId="angels-demons-community-ideas" title="After Hours: idea review" flags={flags} refresh={data.refresh} busy={data.isFetching}>
    <FullWidthPageBlock blockId="community-ideas"><Panel title="Ideas and creative work" description="Members send plain-text ideas (and, from the Creator level, creative work). Ideas move forward only: submitted, under review, shortlisted, accepted or declined. The note you write is shown to the member who sent the idea.">
      <div className="border-b p-5 sm:max-w-xs"><Field label="Show" htmlFor="idea-filter"><SelectField id="idea-filter" value={status} onChange={value => { setStatus(value); setSkip(0); }} options={FILTERS} /></Field></div>
      <ErrorLine error={data.isError} />
      {!ideas ? <Empty>{data.isPending ? 'Loading ideas…' : 'No data.'}</Empty> : ideas.items.length === 0 ? <Empty>Nothing here. Ideas appear when members submit them.</Empty>
        : <div className="divide-y">{ideas.items.map(idea => <IdeaRow key={`${idea.id}:${idea.status}`} idea={idea} canModerate={flags.moderate} />)}</div>}
      {ideas && <Pager skip={skip} take={TAKE} total={ideas.totalItems} onChange={setSkip} />}
    </Panel></FullWidthPageBlock>
  </CommunityPage>;
}

function IdeaRow({ idea, canModerate }: { idea: Idea; canModerate: boolean }) {
  const next = ideaNextStatuses(idea.status);
  const [note, setNote] = useState(idea.staffNote ?? '');
  const review = useStaffAction<{ id: string; status: string; staffNote: string | null }>(reviewMutation, 'ahReviewIdea');
  return <article className="grid gap-5 p-5 lg:grid-cols-[minmax(0,1fr)_minmax(280px,0.7fr)]">
    <div className="min-w-0">
      <div className="flex flex-wrap items-center gap-3"><h3 className="font-medium">{idea.title}</h3><StatusBadge value={idea.status} /><StatusBadge value={idea.kind} /></div>
      <p className="mt-1 text-xs text-muted-foreground">{idea.memberName} (member #{idea.memberId}) · sent {dateLabel(idea.createdAt)}</p>
      <p className="mt-3 whitespace-pre-wrap break-words text-sm">{idea.body}</p>
      {idea.mediaId && <div className="mt-4"><MediaPreview mediaId={idea.mediaId} label={`Image sent with the idea "${idea.title}"`} /></div>}
      {!next.length && idea.staffNote && <p className="mt-3 whitespace-pre-wrap break-words text-sm text-muted-foreground">Note shown to the member: {idea.staffNote}</p>}
    </div>
    {canModerate && next.length > 0 && <div className="space-y-3">
      <Field label="Note for the member" htmlFor={`idea-note-${idea.id}`} hint="optional"><Textarea id={`idea-note-${idea.id}`} rows={2} maxLength={500} value={note} onChange={event => setNote(event.target.value)} disabled={review.pending} /></Field>
      <div className="flex flex-wrap gap-2">{next.map(target => <Button key={target} type="button" variant={target === 'DECLINED' ? 'outline' : 'default'} disabled={review.pending} onClick={() => review.run({ id: idea.id, status: target, staffNote: note.trim() || null })}>{statusLabel(target)}</Button>)}</div>
      <OutcomeNotice outcome={review.outcome} />
    </div>}
    {!canModerate && next.length > 0 && <p className="text-sm text-muted-foreground">Needs ModerateCommunity to review ideas.</p>}
  </article>;
}
