import { Button, FullWidthPageBlock, Table, TableBody, TableCell, TableHead, TableHeader, TableRow, Textarea } from '@vendure/dashboard';
import { useEffect, useState } from 'react';
import { challengeSummary, dateLabel, eventFormToInput, eventNextActions, isoToLocalInput, LEVELS, statusLabel, type EventForm } from './community-model';
import {
  CommunityPage, Empty, ErrorLine, Field, Notice, OutcomeNotice, Panel, SelectField, StatusBadge, TextField, useCommunityData, usePermissionFlags, useStaffAction,
} from './community-ui';

type AdminEvent = {
  id: string; slug: string; title: string; description: string | null; kind: string; status: string; startsAt: string; endsAt: string; city: string | null; venueDetails: string | null;
  capacity: number | null; minLevel: string; hostMemberId: string | null; hostName: string | null; isChallenge: boolean; challengeResult: unknown; seatsTaken: number; going: number; waitlist: number;
};
type Rsvp = { id: string; eventId: string; memberId: string; memberName: string; email: string; status: string; side: string | null; guests: number; queuedAt: string };
type EventsResult = { ahAdminEvents: AdminEvent[] };
type RsvpsResult = { ahEventRsvps: Rsvp[] };

const KINDS = ['PHOTO_WALK', 'WORKSHOP', 'RUN', 'LISTENING', 'MUSIC', 'STYLING_CHALLENGE', 'OTHER'];
const query = `query CommunityEvents { ahAdminEvents(take: 60) {
  id slug title description kind status startsAt endsAt city venueDetails capacity minLevel hostMemberId hostName isChallenge challengeResult seatsTaken going waitlist
} }`;
const rsvpQuery = `query CommunityRsvps($eventId: ID!) { ahEventRsvps(eventId: $eventId) { id eventId memberId memberName email status side guests queuedAt } }`;
const saveMutation = `mutation SaveEvent($input: AhEventInput!) { ahSaveEvent(input: $input) { ok code message } }`;
const statusMutation = `mutation SetEventStatus($id: ID!, $status: String!) { ahSetEventStatus(id: $id, status: $status) { ok code message } }`;
const attendanceMutation = `mutation MarkAttendance($rsvpId: ID!, $status: String!) { ahMarkAttendance(rsvpId: $rsvpId, status: $status) { ok code message } }`;
const closeMutation = `mutation CloseChallenge($eventId: ID!) { ahCloseChallenge(eventId: $eventId) { ok code message } }`;

const blankForm = (): EventForm => ({
  title: '', description: '', kind: 'OTHER', startsAt: isoToLocalInput(new Date(Date.now() + 14 * 86_400_000).toISOString()), endsAt: isoToLocalInput(new Date(Date.now() + 14 * 86_400_000 + 3 * 3_600_000).toISOString()),
  city: '', venueDetails: '', capacity: '', minLevel: 'MEMBER', isChallenge: false, hostMemberId: '',
});
const formFor = (event: AdminEvent): EventForm => ({
  title: event.title, description: event.description ?? '', kind: event.kind, startsAt: isoToLocalInput(event.startsAt), endsAt: isoToLocalInput(event.endsAt), city: event.city ?? '', venueDetails: event.venueDetails ?? '',
  capacity: event.capacity === null ? '' : String(event.capacity), minLevel: event.minLevel, isChallenge: event.isChallenge, hostMemberId: event.hostMemberId ?? '',
});

export function EventsPage() {
  const flags = usePermissionFlags();
  const data = useCommunityData<EventsResult>('events', query);
  const events = data.data?.ahAdminEvents;
  const [editing, setEditing] = useState<AdminEvent | null>(null);
  const [rsvpFor, setRsvpFor] = useState<AdminEvent | null>(null);
  return <CommunityPage pageId="angels-demons-community-events" title="After Hours: events and RSVPs" flags={flags} refresh={data.refresh} busy={data.isFetching}>
    <FullWidthPageBlock blockId="community-events-list"><Panel title="Events" description="An event is a draft until it is published. Capacity is enforced when members RSVP; when it is full they join a waitlist in order, and a cancelled place or a larger capacity moves the queue up. The venue is shown only to members who are going.">
      <ErrorLine error={data.isError} />
      {!events ? <Empty>{data.isPending ? 'Loading events…' : 'No data.'}</Empty> : events.length === 0 ? <Empty>No events yet. Create the first one below.</Empty> : <div className="overflow-x-auto"><Table>
        <TableHeader><TableRow><TableHead>Event</TableHead><TableHead>When</TableHead><TableHead>Status</TableHead><TableHead className="text-right">Seats</TableHead><TableHead>Actions</TableHead></TableRow></TableHeader>
        <TableBody>{events.map(event => <EventRow key={`${event.id}:${event.status}:${event.seatsTaken}:${event.waitlist}`} event={event} canManage={flags.manage}
          onEdit={() => setEditing(event)} onRsvps={() => setRsvpFor(event)} />)}</TableBody>
      </Table></div>}
    </Panel></FullWidthPageBlock>
    {rsvpFor && <FullWidthPageBlock blockId="community-event-rsvps"><RsvpPanel event={rsvpFor} canModerate={flags.moderate} canManage={flags.manage} onClose={() => setRsvpFor(null)} /></FullWidthPageBlock>}
    {flags.manage
      ? <FullWidthPageBlock blockId="community-event-form"><EventEditor key={editing?.id ?? 'new'} editing={editing} onDone={() => setEditing(null)} /></FullWidthPageBlock>
      : <FullWidthPageBlock blockId="community-event-form"><Notice kind="info">Creating and publishing events needs the ManageCommunity permission.</Notice></FullWidthPageBlock>}
  </CommunityPage>;
}

function EventRow({ event, canManage, onEdit, onRsvps }: { event: AdminEvent; canManage: boolean; onEdit: () => void; onRsvps: () => void }) {
  const change = useStaffAction<{ id: string; status: string }>(statusMutation, 'ahSetEventStatus');
  const result = challengeSummary(event.challengeResult);
  return <TableRow>
    <TableCell><p className="font-medium">{event.title}</p>
      <p className="text-xs text-muted-foreground">/{event.slug} · {statusLabel(event.kind)}{event.city ? ` · ${event.city}` : ''} · {statusLabel(event.minLevel)} and above{event.hostName ? ` · hosted by ${event.hostName}` : ''}</p>
      {event.isChallenge && <p className="mt-1 text-xs">Angels versus Demons challenge{result ? ` · ${result}` : ' · open'}</p>}</TableCell>
    <TableCell className="whitespace-nowrap text-sm text-muted-foreground">{dateLabel(event.startsAt)}<br />to {dateLabel(event.endsAt)}</TableCell>
    <TableCell><StatusBadge value={event.status} /></TableCell>
    <TableCell className="text-right tabular-nums">{event.seatsTaken}{event.capacity === null ? ' (no limit)' : ` of ${event.capacity}`}<p className="text-xs text-muted-foreground">{event.going} going · {event.waitlist} waiting</p></TableCell>
    <TableCell className="min-w-56"><div className="flex flex-wrap gap-2">
      <Button type="button" variant="outline" onClick={onRsvps}>RSVPs</Button>
      {canManage && (event.status === 'DRAFT' || event.status === 'PUBLISHED') && <Button type="button" variant="outline" onClick={onEdit}>Edit</Button>}
      {canManage && eventNextActions(event.status).map(action => <Button key={action.status} type="button" variant={action.status === 'CANCELLED' ? 'outline' : 'default'} disabled={change.pending} onClick={() => change.run({ id: event.id, status: action.status })}>{action.label}</Button>)}
    </div><div className="mt-2"><OutcomeNotice outcome={change.outcome} /></div></TableCell>
  </TableRow>;
}

function RsvpPanel({ event, canModerate, canManage, onClose }: { event: AdminEvent; canModerate: boolean; canManage: boolean; onClose: () => void }) {
  const data = useCommunityData<RsvpsResult>(`rsvps-${event.id}`, rsvpQuery, { eventId: event.id });
  const mark = useStaffAction<{ rsvpId: string; status: string }>(attendanceMutation, 'ahMarkAttendance');
  const close = useStaffAction<{ eventId: string }>(closeMutation, 'ahCloseChallenge');
  const rsvps = data.data?.ahEventRsvps;
  const started = new Date(event.startsAt).getTime() <= Date.now();
  return <Panel title={`RSVPs: ${event.title}`} description={started ? 'The event has started, so attendance can be recorded.' : 'Attendance can be recorded once the event has started.'}
    actions={<div className="flex gap-2">{canManage && event.isChallenge && !event.challengeResult && <Button type="button" disabled={close.pending} onClick={() => close.run({ eventId: event.id })}>Close challenge and record the result</Button>}<Button type="button" variant="outline" onClick={onClose}>Close panel</Button></div>}>
    <div className="space-y-2 px-5 pt-4"><OutcomeNotice outcome={close.outcome} /><OutcomeNotice outcome={mark.outcome} /></div>
    <ErrorLine error={data.isError} />
    {!rsvps ? <Empty>{data.isPending ? 'Loading RSVPs…' : 'No data.'}</Empty> : rsvps.length === 0 ? <Empty>Nobody has responded yet.</Empty> : <div className="overflow-x-auto"><Table>
      <TableHeader><TableRow><TableHead>Member</TableHead><TableHead>Status</TableHead><TableHead>Side</TableHead><TableHead className="text-right">Guests</TableHead><TableHead>Joined the queue</TableHead><TableHead>Attendance</TableHead></TableRow></TableHeader>
      <TableBody>{rsvps.map(rsvp => <TableRow key={`${rsvp.id}:${rsvp.status}`}>
        <TableCell><p className="font-medium">{rsvp.memberName}</p><p className="break-all text-xs text-muted-foreground">{rsvp.email}</p></TableCell>
        <TableCell><StatusBadge value={rsvp.status} /></TableCell>
        <TableCell>{rsvp.side ? statusLabel(rsvp.side) : 'None'}</TableCell>
        <TableCell className="text-right tabular-nums">{rsvp.guests}</TableCell>
        <TableCell className="whitespace-nowrap text-muted-foreground">{dateLabel(rsvp.queuedAt)}</TableCell>
        <TableCell>{canModerate && started && ['GOING', 'ATTENDED', 'NO_SHOW'].includes(rsvp.status)
          ? <div className="flex gap-2"><Button type="button" variant="outline" disabled={mark.pending || rsvp.status === 'ATTENDED'} onClick={() => mark.run({ rsvpId: rsvp.id, status: 'ATTENDED' })}>Attended</Button><Button type="button" variant="outline" disabled={mark.pending || rsvp.status === 'NO_SHOW'} onClick={() => mark.run({ rsvpId: rsvp.id, status: 'NO_SHOW' })}>No-show</Button></div>
          : <span className="text-sm text-muted-foreground">{canModerate ? 'Not yet' : 'Needs ModerateCommunity'}</span>}</TableCell>
      </TableRow>)}</TableBody>
    </Table></div>}
  </Panel>;
}

function EventEditor({ editing, onDone }: { editing: AdminEvent | null; onDone: () => void }) {
  const [form, setForm] = useState<EventForm>(() => (editing ? formFor(editing) : blankForm()));
  const [problem, setProblem] = useState<string | null>(null);
  const save = useStaffAction<{ input: Record<string, unknown> }>(saveMutation, 'ahSaveEvent');
  const set = (key: keyof EventForm) => (value: string) => { setForm(current => ({ ...current, [key]: value })); setProblem(null); };
  useEffect(() => { if (save.outcome?.ok) { setForm(blankForm()); onDone(); } }, [save.outcome]); // eslint-disable-line react-hooks/exhaustive-deps
  return <Panel title={editing ? `Edit: ${editing.title}` : 'New event'} description={editing ? 'Raising the capacity moves people up the waitlist at once. A published event cannot become a challenge.' : 'Saved as a draft. Publish it from the list when it is ready.'}
    actions={editing ? <Button type="button" variant="outline" onClick={onDone}>Cancel editing</Button> : undefined}>
    <form className="grid gap-4 p-5 lg:grid-cols-2" onSubmit={event => {
      event.preventDefault();
      const result = eventFormToInput(form);
      if (!result.ok) { setProblem(result.message); return; }
      save.run({ input: editing ? { ...result.input, id: editing.id } : result.input });
    }}>
      <Field label="Title" htmlFor="event-title"><TextField id="event-title" value={form.title} onChange={set('title')} maxLength={120} required /></Field>
      <Field label="Kind" htmlFor="event-kind"><SelectField id="event-kind" value={form.kind} onChange={set('kind')} options={KINDS.map(kind => ({ value: kind, label: statusLabel(kind) }))} /></Field>
      <div className="lg:col-span-2"><Field label="Description" htmlFor="event-description" hint="optional, plain text"><Textarea id="event-description" rows={2} maxLength={4000} value={form.description} onChange={event => set('description')(event.target.value)} /></Field></div>
      <Field label="Starts" htmlFor="event-starts"><TextField id="event-starts" type="datetime-local" value={form.startsAt} onChange={set('startsAt')} required /></Field>
      <Field label="Ends" htmlFor="event-ends"><TextField id="event-ends" type="datetime-local" value={form.endsAt} onChange={set('endsAt')} required /></Field>
      <Field label="City" htmlFor="event-city" hint="optional"><TextField id="event-city" value={form.city} onChange={set('city')} maxLength={60} /></Field>
      <Field label="Capacity" htmlFor="event-capacity" hint="empty means no limit"><TextField id="event-capacity" type="number" value={form.capacity} onChange={set('capacity')} /></Field>
      <div className="lg:col-span-2"><Field label="Venue details" htmlFor="event-venue" hint="shown only to members who are going"><Textarea id="event-venue" rows={2} maxLength={500} value={form.venueDetails} onChange={event => set('venueDetails')(event.target.value)} /></Field></div>
      <Field label="Minimum level" htmlFor="event-level"><SelectField id="event-level" value={form.minLevel} onChange={set('minLevel')} options={LEVELS.map(level => ({ value: level, label: statusLabel(level) }))} /></Field>
      <Field label="Host member id" htmlFor="event-host" hint="optional; must be an active City host"><TextField id="event-host" value={form.hostMemberId} onChange={set('hostMemberId')} placeholder="e.g. 12" /></Field>
      <label className="flex items-center gap-3 text-sm lg:col-span-2"><input type="checkbox" className="size-4" checked={form.isChallenge} onChange={event => { setForm(current => ({ ...current, isChallenge: event.target.checked })); setProblem(null); }} disabled={!!editing && editing.status === 'PUBLISHED'} />
        Angels versus Demons challenge (members join a side, enter photos and vote)</label>
      <div className="space-y-3 lg:col-span-2">
        <Button type="submit" disabled={save.pending}>{save.pending ? 'Saving…' : editing ? 'Save changes' : 'Save draft event'}</Button>
        {problem && <Notice kind="error">{problem}</Notice>}
        <OutcomeNotice outcome={save.outcome} />
      </div>
    </form>
  </Panel>;
}
