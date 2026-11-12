import { Button, FullWidthPageBlock, Textarea } from '@vendure/dashboard';
import { useEffect, useState } from 'react';
import { barPercent, dateLabel, isoToLocalInput, LEVELS, leaders, nextPollStatus, pollFormToInput, statusLabel, type PollForm } from './community-model';
import {
  CommunityPage, Empty, ErrorLine, Field, Notice, OutcomeNotice, Panel, SelectField, StatusBadge, TextField, useCommunityData, usePermissionFlags, useStaffAction,
} from './community-ui';

type PollOption = { id: string; position: number; label: string; refType: string; refSlug: string | null; votes: number };
type Poll = {
  id: string; slug: string; title: string; description: string | null; status: string; opensAt: string; closesAt: string; minLevel: string; maxChoices: number;
  resultsVisibility: string; totalVoters: number; options: PollOption[]; createdAt: string;
};
type PollsResult = { ahPollResults: Poll[] };

const query = `query CommunityPolls { ahPollResults(take: 60) {
  id slug title description status opensAt closesAt minLevel maxChoices resultsVisibility totalVoters createdAt options { id position label refType refSlug votes }
} }`;
const saveMutation = `mutation SavePoll($input: AhPollInput!) { ahSavePoll(input: $input) { ok code message } }`;
const statusMutation = `mutation SetPollStatus($id: ID!, $status: String!) { ahSetPollStatus(id: $id, status: $status) { ok code message } }`;

const blankForm = (): PollForm => ({
  title: '', description: '', opensAt: isoToLocalInput(new Date().toISOString()), closesAt: isoToLocalInput(new Date(Date.now() + 7 * 86_400_000).toISOString()),
  minLevel: 'MEMBER', maxChoices: '1', resultsVisibility: 'AFTER_VOTE', options: '',
});

export function PollsPage() {
  const flags = usePermissionFlags();
  const data = useCommunityData<PollsResult>('polls', query);
  const polls = data.data?.ahPollResults;
  return <CommunityPage pageId="angels-demons-community-polls" title="After Hours: polls and results" flags={flags} refresh={data.refresh} busy={data.isFetching}>
    <FullWidthPageBlock blockId="community-polls-list"><Panel title="Polls" description="Members vote once per poll and can change their vote while it is open. A poll starts as a draft, opens (it needs two options and a close time in the future), closes, has its results published, and is archived. It only moves forward. Staff always see live results.">
      <ErrorLine error={data.isError} />
      {!polls ? <Empty>{data.isPending ? 'Loading polls…' : 'No data.'}</Empty> : polls.length === 0 ? <Empty>No polls yet. Create the first one below.</Empty>
        : <div className="divide-y">{polls.map(poll => <PollRow key={`${poll.id}:${poll.status}`} poll={poll} canManage={flags.manage} />)}</div>}
    </Panel></FullWidthPageBlock>
    {flags.manage
      ? <FullWidthPageBlock blockId="community-polls-create"><NewPoll /></FullWidthPageBlock>
      : <FullWidthPageBlock blockId="community-polls-create"><Notice kind="info">Creating and running polls needs the ManageCommunity permission.</Notice></FullWidthPageBlock>}
  </CommunityPage>;
}

function PollRow({ poll, canManage }: { poll: Poll; canManage: boolean }) {
  const advance = useStaffAction<{ id: string; status: string }>(statusMutation, 'ahSetPollStatus');
  const next = nextPollStatus(poll.status);
  const winners = leaders(poll.options);
  return <article className="grid gap-5 p-5 lg:grid-cols-[minmax(0,1fr)_minmax(260px,0.6fr)]">
    <div className="min-w-0">
      <div className="flex flex-wrap items-center gap-3"><h3 className="font-medium">{poll.title}</h3><StatusBadge value={poll.status} /><span className="text-xs text-muted-foreground">/{poll.slug}</span></div>
      {poll.description && <p className="mt-2 text-sm text-muted-foreground">{poll.description}</p>}
      <p className="mt-2 text-xs text-muted-foreground">Voting {dateLabel(poll.opensAt)} to {dateLabel(poll.closesAt)} · {statusLabel(poll.minLevel)} and above · up to {poll.maxChoices} choice{poll.maxChoices === 1 ? '' : 's'} · results {poll.resultsVisibility === 'AFTER_VOTE' ? 'after a member votes' : 'after it closes'}</p>
      <ul className="mt-4 space-y-3" aria-label={`Results for ${poll.title}`}>{poll.options.map(option => <li key={option.id}>
        <div className="flex justify-between gap-3 text-sm"><span className="min-w-0 break-words">{option.label}{option.refSlug ? <span className="ml-2 text-xs text-muted-foreground">{option.refType.toLowerCase()}: {option.refSlug}</span> : null}</span><span className="tabular-nums text-muted-foreground">{option.votes} · {barPercent(option.votes, poll.totalVoters)}%</span></div>
        <div className="mt-1 h-2 rounded bg-muted" role="img" aria-label={`${barPercent(option.votes, poll.totalVoters)} percent of ${poll.totalVoters} voters`}><div className="h-2 rounded bg-foreground/70" style={{ width: `${barPercent(option.votes, poll.totalVoters)}%` }} /></div>
      </li>)}</ul>
      <p className="mt-3 text-xs text-muted-foreground">{poll.totalVoters} voter{poll.totalVoters === 1 ? '' : 's'}{winners.length ? ` · leading: ${winners.join(', ')}` : ''}</p>
    </div>
    <div className="space-y-3">
      {canManage && next && <>
        <Button type="button" disabled={advance.pending} onClick={() => advance.run({ id: poll.id, status: next.status })}>{advance.pending ? 'Saving…' : next.label}</Button>
        <p className="text-xs text-muted-foreground">{next.status === 'OPEN' ? 'Members can vote as soon as the poll opens (and its start time has passed).' : next.status === 'CLOSED' ? 'Voting stops at once.' : next.status === 'PUBLISHED' ? 'Results show to every member.' : 'Archived polls leave the member pages.'}</p>
      </>}
      {!canManage && next && <p className="text-sm text-muted-foreground">Needs ManageCommunity to move this poll on.</p>}
      <OutcomeNotice outcome={advance.outcome} />
    </div>
  </article>;
}

function NewPoll() {
  const [form, setForm] = useState<PollForm>(blankForm);
  const [problem, setProblem] = useState<string | null>(null);
  const save = useStaffAction<{ input: Record<string, unknown> }>(saveMutation, 'ahSavePoll');
  const set = (key: keyof PollForm) => (value: string) => { setForm(current => ({ ...current, [key]: value })); setProblem(null); };
  // A saved draft clears the form; a refused one keeps what was typed.
  useEffect(() => { if (save.outcome?.ok) setForm(blankForm()); }, [save.outcome]);
  return <Panel title="New poll" description="Saved as a draft. Open it from the list above when it is ready. One option per line; add | DROP:slug or | PAIR:slug to point an option at a drop or a pair.">
    <form className="grid gap-4 p-5 lg:grid-cols-2" onSubmit={event => {
      event.preventDefault();
      const result = pollFormToInput(form);
      if (!result.ok) { setProblem(result.message); return; }
      save.run({ input: result.input });
    }}>
      <Field label="Title" htmlFor="poll-title"><TextField id="poll-title" value={form.title} onChange={set('title')} maxLength={120} placeholder="Which drop should open next?" required /></Field>
      <Field label="Minimum level" htmlFor="poll-level"><SelectField id="poll-level" value={form.minLevel} onChange={set('minLevel')} options={LEVELS.map(entry => ({ value: entry, label: statusLabel(entry) }))} /></Field>
      <div className="lg:col-span-2"><Field label="Description" htmlFor="poll-description" hint="optional, plain text"><Textarea id="poll-description" rows={2} maxLength={1000} value={form.description} onChange={event => set('description')(event.target.value)} /></Field></div>
      <Field label="Voting opens" htmlFor="poll-opens"><TextField id="poll-opens" type="datetime-local" value={form.opensAt} onChange={set('opensAt')} required /></Field>
      <Field label="Voting closes" htmlFor="poll-closes"><TextField id="poll-closes" type="datetime-local" value={form.closesAt} onChange={set('closesAt')} required /></Field>
      <Field label="Choices per member" htmlFor="poll-choices"><TextField id="poll-choices" type="number" value={form.maxChoices} onChange={set('maxChoices')} required /></Field>
      <Field label="Results are shown" htmlFor="poll-visibility"><SelectField id="poll-visibility" value={form.resultsVisibility} onChange={set('resultsVisibility')} options={[{ value: 'AFTER_VOTE', label: 'To a member once they have voted' }, { value: 'AFTER_CLOSE', label: 'Only after the poll closes' }]} /></Field>
      <div className="lg:col-span-2"><Field label="Options" htmlFor="poll-options" hint="one per line, 1 to 10"><Textarea id="poll-options" rows={4} value={form.options} onChange={event => set('options')(event.target.value)} placeholder={'Identity | DROP:identity\nDesire | DROP:desire\nSomething else'} /></Field></div>
      <div className="space-y-3 lg:col-span-2">
        <Button type="submit" disabled={save.pending}>{save.pending ? 'Saving…' : 'Save draft poll'}</Button>
        {problem && <Notice kind="error">{problem}</Notice>}
        <OutcomeNotice outcome={save.outcome} />
      </div>
    </form>
  </Panel>;
}
