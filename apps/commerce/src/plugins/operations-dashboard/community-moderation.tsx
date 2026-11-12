import { Button, FullWidthPageBlock, Textarea } from '@vendure/dashboard';
import { useState } from 'react';
import { commentActions, dateLabel, fitDecisions, statusLabel, threadActions } from './community-model';
import {
  CommunityPage, Empty, ErrorLine, Field, MediaPreview, ModerationControls, Notice, OutcomeNotice, Pager, Panel, SelectField, StatusBadge, useCommunityData, usePermissionFlags,
  useStaffAction,
} from './community-ui';

type Fit = {
  id: string; memberId: string; memberName: string; caption: string | null; productSlug: string | null; pairSlug: string | null; side: string | null; eventId: string | null; status: string;
  consentToFeature: boolean; mediaId: string; reactionCount: number; openReports: number; moderationNote: string | null; createdAt: string;
};
type Thread = {
  id: string; authorId: string; authorName: string; category: string; city: string | null; title: string; body: string; status: string; pinned: boolean; commentCount: number;
  openReports: number; lastPostAt: string; createdAt: string;
};
type Comment = { id: string; threadId: string; threadTitle: string; parentId: string | null; authorId: string; authorName: string; body: string; status: string; openReports: number; createdAt: string };
type Report = { id: string; reporterId: string; reporterName: string; targetType: string; targetId: string; reason: string; detail: string | null; status: string; resolutionNote: string | null; preview: string | null; createdAt: string; resolvedAt: string | null };
type AuditEntry = { id: string; createdAt: string; actorName: string | null; action: string; targetType: string | null; targetId: string | null; detail: Record<string, unknown> | null };

const TAKE = 15;
const TABS = [
  { key: 'photos', label: 'Photos' }, { key: 'threads', label: 'Threads' }, { key: 'comments', label: 'Comments' }, { key: 'reports', label: 'Reports' }, { key: 'audit', label: 'Audit log' },
] as const;
type Tab = typeof TABS[number]['key'];

const fitQuery = `query CommunityFits($status: String, $take: Int, $skip: Int) { ahFitQueue(status: $status, take: $take, skip: $skip) {
  totalItems items { id memberId memberName caption productSlug pairSlug side eventId status consentToFeature mediaId reactionCount openReports moderationNote createdAt }
} }`;
const threadQuery = `query CommunityThreads($status: String, $take: Int, $skip: Int) { ahThreadQueue(status: $status, take: $take, skip: $skip) {
  totalItems items { id authorId authorName category city title body status pinned commentCount openReports lastPostAt createdAt }
} }`;
const commentQuery = `query CommunityComments($status: String, $take: Int, $skip: Int) { ahCommentQueue(status: $status, take: $take, skip: $skip) {
  totalItems items { id threadId threadTitle parentId authorId authorName body status openReports createdAt }
} }`;
const reportQuery = `query CommunityReports($status: String, $take: Int, $skip: Int) { ahReports(status: $status, take: $take, skip: $skip) {
  totalItems items { id reporterId reporterName targetType targetId reason detail status resolutionNote preview createdAt resolvedAt }
} }`;
const auditQuery = `query CommunityAudit($take: Int, $skip: Int) { ahAuditLog(take: $take, skip: $skip) { totalItems items { id createdAt actorName action targetType targetId detail } } }`;
const fitMutation = `mutation ModerateFit($id: ID!, $decision: String!, $reason: String) { ahModerateFit(id: $id, decision: $decision, reason: $reason) { ok code message } }`;
const threadMutation = `mutation ModerateThread($id: ID!, $action: String!, $reason: String) { ahModerateThread(id: $id, action: $action, reason: $reason) { ok code message } }`;
const commentMutation = `mutation ModerateComment($id: ID!, $action: String!, $reason: String) { ahModerateComment(id: $id, action: $action, reason: $reason) { ok code message } }`;
const resolveMutation = `mutation ResolveReport($id: ID!, $resolution: String!, $note: String) { ahResolveReport(id: $id, resolution: $resolution, note: $note) { ok code message } }`;

export function ModerationPage() {
  const flags = usePermissionFlags();
  const [tab, setTab] = useState<Tab>('photos');
  return <CommunityPage pageId="angels-demons-community-moderation" title="After Hours: photos, threads and reports" flags={flags}>
    <FullWidthPageBlock blockId="community-moderation-tabs">
      <div role="tablist" aria-label="Moderation queues" className="flex flex-wrap gap-2">{TABS.map(entry => <Button key={entry.key} role="tab" aria-selected={tab === entry.key} type="button" variant={tab === entry.key ? 'default' : 'outline'} onClick={() => setTab(entry.key)}>{entry.label}</Button>)}</div>
      {!flags.moderate && <div className="mt-4"><Notice kind="info">You can read the queues. Deciding on photos, threads, comments and reports needs the ModerateCommunity permission.</Notice></div>}
    </FullWidthPageBlock>
    <FullWidthPageBlock blockId="community-moderation-panel">
      {tab === 'photos' && <PhotosPanel canModerate={flags.moderate} />}
      {tab === 'threads' && <ThreadsPanel canModerate={flags.moderate} />}
      {tab === 'comments' && <CommentsPanel canModerate={flags.moderate} />}
      {tab === 'reports' && <ReportsPanel canModerate={flags.moderate} />}
      {tab === 'audit' && <AuditPanel />}
    </FullWidthPageBlock>
  </CommunityPage>;
}

function StatusFilter({ id, value, onChange, options }: { id: string; value: string; onChange: (value: string) => void; options: Array<{ value: string; label: string }> }) {
  return <div className="border-b p-5 sm:max-w-xs"><Field label="Show" htmlFor={id}><SelectField id={id} value={value} onChange={onChange} options={options} /></Field></div>;
}

function PhotosPanel({ canModerate }: { canModerate: boolean }) {
  const [status, setStatus] = useState('PENDING_REVIEW');
  const [skip, setSkip] = useState(0);
  const data = useCommunityData<{ ahFitQueue: { totalItems: number; items: Fit[] } }>('fits', fitQuery, { status, take: TAKE, skip });
  const queue = data.data?.ahFitQueue;
  return <Panel title="Photos" description="Every photo waits here until a person approves it. Approve what is a person wearing the clothes and nothing else; reject or remove the rest with a reason. Rejecting or removing deletes the stored image at once. You see a reduced copy for review; there is no other staff image link.">
    <StatusFilter id="fit-status" value={status} onChange={value => { setStatus(value); setSkip(0); }} options={[{ value: 'PENDING_REVIEW', label: 'Waiting for review' }, { value: 'APPROVED', label: 'Approved (reported or to remove)' }, { value: 'REJECTED', label: 'Rejected' }, { value: 'REMOVED', label: 'Removed' }]} />
    <ErrorLine error={data.isError} />
    {!queue ? <Empty>{data.isPending ? 'Loading photos…' : 'No data.'}</Empty> : queue.items.length === 0 ? <Empty>Nothing here.</Empty> : <div className="divide-y">{queue.items.map(fit => <FitRow key={`${fit.id}:${fit.status}`} fit={fit} canModerate={canModerate} />)}</div>}
    {queue && <Pager skip={skip} take={TAKE} total={queue.totalItems} onChange={setSkip} />}
  </Panel>;
}

function FitRow({ fit, canModerate }: { fit: Fit; canModerate: boolean }) {
  const decide = useStaffAction<{ id: string; decision: string; reason: string | null }>(fitMutation, 'ahModerateFit');
  const actions = fitDecisions(fit.status);
  return <article className="grid gap-5 p-5 lg:grid-cols-[minmax(0,1fr)_minmax(280px,0.7fr)]">
    <div className="min-w-0 space-y-3">
      <div className="flex flex-wrap items-center gap-3"><StatusBadge value={fit.status} />{fit.openReports > 0 && <span className="text-sm font-medium text-destructive">{fit.openReports} open report{fit.openReports === 1 ? '' : 's'}</span>}</div>
      <p className="text-sm">{fit.caption ?? <span className="text-muted-foreground">No caption</span>}</p>
      <p className="text-xs text-muted-foreground">{fit.memberName} (member #{fit.memberId}) · {dateLabel(fit.createdAt)}{fit.productSlug ? ` · product ${fit.productSlug}` : ''}{fit.pairSlug ? ` · pair ${fit.pairSlug}` : ''}{fit.side ? ` · ${statusLabel(fit.side)}` : ''}{fit.eventId ? ` · challenge entry (event #${fit.eventId})` : ''} · {fit.reactionCount} reaction{fit.reactionCount === 1 ? '' : 's'} · {fit.consentToFeature ? 'agreed to be featured' : 'not agreed to be featured'}</p>
      {fit.moderationNote && <p className="text-sm text-muted-foreground">Decision note: {fit.moderationNote}</p>}
      {(fit.status === 'PENDING_REVIEW' || fit.status === 'APPROVED') && <MediaPreview mediaId={fit.mediaId} label={`Photo submitted by ${fit.memberName}`} />}
    </div>
    <div className="space-y-3">
      {canModerate ? <ModerationControls id={`fit-${fit.id}`} actions={actions} busy={decide.pending} onAct={(action, reason) => decide.run({ id: fit.id, decision: action.action, reason: reason || null })} /> : <p className="text-sm text-muted-foreground">Needs ModerateCommunity.</p>}
      <OutcomeNotice outcome={decide.outcome} />
    </div>
  </article>;
}

function ThreadsPanel({ canModerate }: { canModerate: boolean }) {
  const [status, setStatus] = useState('HIDDEN');
  const [skip, setSkip] = useState(0);
  const data = useCommunityData<{ ahThreadQueue: { totalItems: number; items: Thread[] } }>('threads', threadQuery, { status, take: TAKE, skip });
  const queue = data.data?.ahThreadQueue;
  return <Panel title="Threads" description="Threads are visible the moment they are posted. Three different members reporting one hides it automatically; it appears here as hidden. Restore it if it is fine (the reports are closed as dismissed) or remove it.">
    <StatusFilter id="thread-status" value={status} onChange={value => { setStatus(value); setSkip(0); }} options={[{ value: 'HIDDEN', label: 'Hidden' }, { value: 'OPEN', label: 'Open' }, { value: 'LOCKED', label: 'Locked' }, { value: 'REMOVED', label: 'Removed' }]} />
    <ErrorLine error={data.isError} />
    {!queue ? <Empty>{data.isPending ? 'Loading threads…' : 'No data.'}</Empty> : queue.items.length === 0 ? <Empty>Nothing here.</Empty> : <div className="divide-y">{queue.items.map(thread => <ThreadRow key={`${thread.id}:${thread.status}:${thread.pinned}`} thread={thread} canModerate={canModerate} />)}</div>}
    {queue && <Pager skip={skip} take={TAKE} total={queue.totalItems} onChange={setSkip} />}
  </Panel>;
}

function ThreadRow({ thread, canModerate }: { thread: Thread; canModerate: boolean }) {
  const act = useStaffAction<{ id: string; action: string; reason: string | null }>(threadMutation, 'ahModerateThread');
  return <article className="grid gap-5 p-5 lg:grid-cols-[minmax(0,1fr)_minmax(280px,0.7fr)]">
    <div className="min-w-0">
      <div className="flex flex-wrap items-center gap-3"><h3 className="font-medium">{thread.title}</h3><StatusBadge value={thread.status} />{thread.pinned && <StatusBadge value="PINNED" />}{thread.openReports > 0 && <span className="text-sm font-medium text-destructive">{thread.openReports} open report{thread.openReports === 1 ? '' : 's'}</span>}</div>
      <p className="mt-1 text-xs text-muted-foreground">{statusLabel(thread.category)}{thread.city ? ` · ${thread.city}` : ''} · {thread.authorName} (member #{thread.authorId}) · {thread.commentCount} comment{thread.commentCount === 1 ? '' : 's'} · last post {dateLabel(thread.lastPostAt)}</p>
      <p className="mt-3 whitespace-pre-wrap break-words text-sm">{thread.body}</p>
    </div>
    <div className="space-y-3">
      {canModerate ? <ModerationControls id={`thread-${thread.id}`} actions={threadActions(thread.status, thread.pinned)} busy={act.pending} onAct={(action, reason) => act.run({ id: thread.id, action: action.action, reason: reason || null })} /> : <p className="text-sm text-muted-foreground">Needs ModerateCommunity.</p>}
      <OutcomeNotice outcome={act.outcome} />
    </div>
  </article>;
}

function CommentsPanel({ canModerate }: { canModerate: boolean }) {
  const [status, setStatus] = useState('HIDDEN');
  const [skip, setSkip] = useState(0);
  const data = useCommunityData<{ ahCommentQueue: { totalItems: number; items: Comment[] } }>('comments', commentQuery, { status, take: TAKE, skip });
  const queue = data.data?.ahCommentQueue;
  return <Panel title="Comments" description="A comment hidden by three reports (or by a moderator) stays in its thread as a placeholder so replies keep their place. Restore it or remove it here.">
    <StatusFilter id="comment-status" value={status} onChange={value => { setStatus(value); setSkip(0); }} options={[{ value: 'HIDDEN', label: 'Hidden' }, { value: 'VISIBLE', label: 'Visible' }, { value: 'REMOVED', label: 'Removed' }, { value: 'DELETED', label: 'Deleted by the author' }]} />
    <ErrorLine error={data.isError} />
    {!queue ? <Empty>{data.isPending ? 'Loading comments…' : 'No data.'}</Empty> : queue.items.length === 0 ? <Empty>Nothing here.</Empty> : <div className="divide-y">{queue.items.map(comment => <CommentRow key={`${comment.id}:${comment.status}`} comment={comment} canModerate={canModerate} />)}</div>}
    {queue && <Pager skip={skip} take={TAKE} total={queue.totalItems} onChange={setSkip} />}
  </Panel>;
}

function CommentRow({ comment, canModerate }: { comment: Comment; canModerate: boolean }) {
  const act = useStaffAction<{ id: string; action: string; reason: string | null }>(commentMutation, 'ahModerateComment');
  return <article className="grid gap-5 p-5 lg:grid-cols-[minmax(0,1fr)_minmax(280px,0.7fr)]">
    <div className="min-w-0">
      <div className="flex flex-wrap items-center gap-3"><StatusBadge value={comment.status} />{comment.parentId && <span className="text-xs text-muted-foreground">reply</span>}{comment.openReports > 0 && <span className="text-sm font-medium text-destructive">{comment.openReports} open report{comment.openReports === 1 ? '' : 's'}</span>}</div>
      <p className="mt-1 text-xs text-muted-foreground">In “{comment.threadTitle}” · {comment.authorName} (member #{comment.authorId}) · {dateLabel(comment.createdAt)}</p>
      <p className="mt-3 whitespace-pre-wrap break-words text-sm">{comment.body}</p>
    </div>
    <div className="space-y-3">
      {canModerate ? <ModerationControls id={`comment-${comment.id}`} actions={commentActions(comment.status)} busy={act.pending} onAct={(action, reason) => act.run({ id: comment.id, action: action.action, reason: reason || null })} /> : <p className="text-sm text-muted-foreground">Needs ModerateCommunity.</p>}
      <OutcomeNotice outcome={act.outcome} />
    </div>
  </article>;
}

function ReportsPanel({ canModerate }: { canModerate: boolean }) {
  const [status, setStatus] = useState('OPEN');
  const [skip, setSkip] = useState(0);
  const data = useCommunityData<{ ahReports: { totalItems: number; items: Report[] } }>('reports', reportQuery, { status, take: TAKE, skip });
  const queue = data.data?.ahReports;
  return <Panel title="Reports" description="What members flagged, oldest first. Hiding, removing or restoring a thread, comment or photo closes its reports for you. Use this list for member reports and for anything you decide without changing the content. A reporter can report an item only once.">
    <StatusFilter id="report-status" value={status} onChange={value => { setStatus(value); setSkip(0); }} options={[{ value: 'OPEN', label: 'Open' }, { value: 'ACTIONED', label: 'Actioned' }, { value: 'DISMISSED', label: 'Dismissed' }]} />
    <ErrorLine error={data.isError} />
    {!queue ? <Empty>{data.isPending ? 'Loading reports…' : 'No data.'}</Empty> : queue.items.length === 0 ? <Empty>Nothing here.</Empty> : <div className="divide-y">{queue.items.map(report => <ReportRow key={`${report.id}:${report.status}`} report={report} canModerate={canModerate} />)}</div>}
    {queue && <Pager skip={skip} take={TAKE} total={queue.totalItems} onChange={setSkip} />}
  </Panel>;
}

function ReportRow({ report, canModerate }: { report: Report; canModerate: boolean }) {
  const [note, setNote] = useState('');
  const resolve = useStaffAction<{ id: string; resolution: string; note: string | null }>(resolveMutation, 'ahResolveReport');
  return <article className="grid gap-5 p-5 lg:grid-cols-[minmax(0,1fr)_minmax(280px,0.7fr)]">
    <div className="min-w-0">
      <div className="flex flex-wrap items-center gap-3"><StatusBadge value={report.status} /><StatusBadge value={report.reason} /><span className="text-sm">{statusLabel(report.targetType)} #{report.targetId}</span></div>
      <p className="mt-2 break-words text-sm">{report.preview ?? <span className="text-muted-foreground">The reported item is no longer visible.</span>}</p>
      {report.detail && <p className="mt-2 whitespace-pre-wrap break-words text-sm text-muted-foreground">Reporter says: {report.detail}</p>}
      <p className="mt-2 text-xs text-muted-foreground">Reported by {report.reporterName} (member #{report.reporterId}) · {dateLabel(report.createdAt)}{report.resolvedAt ? ` · resolved ${dateLabel(report.resolvedAt)}` : ''}{report.resolutionNote ? ` · note: ${report.resolutionNote}` : ''}</p>
    </div>
    {canModerate && report.status === 'OPEN' && <div className="space-y-3">
      <Field label="Note" htmlFor={`report-note-${report.id}`} hint="optional"><Textarea id={`report-note-${report.id}`} rows={2} maxLength={300} value={note} onChange={event => setNote(event.target.value)} disabled={resolve.pending} /></Field>
      <div className="flex flex-wrap gap-2">
        <Button type="button" disabled={resolve.pending} onClick={() => resolve.run({ id: report.id, resolution: 'ACTIONED', note: note.trim() || null })}>Mark actioned</Button>
        <Button type="button" variant="outline" disabled={resolve.pending} onClick={() => resolve.run({ id: report.id, resolution: 'DISMISSED', note: note.trim() || null })}>Dismiss</Button>
      </div>
      <OutcomeNotice outcome={resolve.outcome} />
    </div>}
  </article>;
}

function AuditPanel() {
  const [skip, setSkip] = useState(0);
  const data = useCommunityData<{ ahAuditLog: { totalItems: number; items: AuditEntry[] } }>('audit', auditQuery, { take: 25, skip });
  const log = data.data?.ahAuditLog;
  return <Panel title="Audit log" description="Every staff decision, every automatic hide and every member created by the system, newest first. Entries are never edited.">
    <ErrorLine error={data.isError} />
    {!log ? <Empty>{data.isPending ? 'Loading the log…' : 'No data.'}</Empty> : log.items.length === 0 ? <Empty>Nothing recorded yet.</Empty> : <ul className="divide-y">{log.items.map(entry => <li key={entry.id} className="space-y-1 p-4 text-sm">
      <p><span className="font-medium">{statusLabel(entry.action)}</span>{entry.targetType ? ` · ${statusLabel(entry.targetType)}${entry.targetId ? ` #${entry.targetId}` : ''}` : ''} <span className="text-muted-foreground">by {entry.actorName ?? 'unknown'} · {dateLabel(entry.createdAt)}</span></p>
      {entry.detail && Object.keys(entry.detail).length > 0 && <p className="break-words text-xs text-muted-foreground">{JSON.stringify(entry.detail)}</p>}
    </li>)}</ul>}
    {log && <Pager skip={skip} take={25} total={log.totalItems} onChange={setSkip} />}
  </Panel>;
}
