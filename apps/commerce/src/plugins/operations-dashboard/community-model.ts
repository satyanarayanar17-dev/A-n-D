// Pure helpers for the After Hours Dashboard pages. No React, no Vendure: unit-tested by community-model.test.mjs.
// The rules here only decide what the UI OFFERS. The server (@Allow permissions and the state machines in
// plugins/after-hours/rules.ts) is what enforces them, so a stale or tampered page can never do more than the API allows.

export const LEVELS = ['MEMBER', 'INSIDER', 'CREATOR', 'CITY_HOST'] as const;
export type Level = typeof LEVELS[number];

const words = (value: string) => value.replaceAll('_', ' ').toLowerCase().replace(/^./, first => first.toUpperCase());
/** "CITY_HOST" reads "City host". */
export function statusLabel(value: string | null | undefined): string {
  return value ? words(value) : 'None';
}

export type Tone = 'good' | 'warn' | 'bad' | 'neutral';
const tones: Record<string, Tone> = {
  ACTIVE: 'good', OPEN: 'good', PUBLISHED: 'good', APPROVED: 'good', ACCEPTED: 'good', GOING: 'good', ATTENDED: 'good', VISIBLE: 'good', ACTIONED: 'good', SHORTLISTED: 'good',
  PENDING_REVIEW: 'warn', SUBMITTED: 'warn', UNDER_REVIEW: 'warn', WAITLIST: 'warn', DRAFT: 'warn', HIDDEN: 'warn', LOCKED: 'warn', PENDING: 'warn',
  SUSPENDED: 'bad', REJECTED: 'bad', REMOVED: 'bad', DECLINED: 'bad', CANCELLED: 'bad', NO_SHOW: 'bad', DELETED: 'bad',
};
export const statusTone = (value: string): Tone => tones[value] ?? 'neutral';

// ------------------------------------------------------------------ permissions

export type PermissionFlags = { read: boolean; moderate: boolean; manage: boolean };
/** What this staff user may OPEN and DO. `has` is the Dashboard's `hasPermissions` (any-of). SuperAdmin passes everything. */
export function permissionFlags(has: (permissions: string[]) => boolean): PermissionFlags {
  const manage = has(['ManageCommunity', 'SuperAdmin']);
  const moderate = has(['ModerateCommunity', 'SuperAdmin']);
  // Reads accept any of the three permissions, exactly as the Admin API does.
  return { read: manage || moderate || has(['ReadCommunity']), moderate, manage };
}

// ------------------------------------------------------------------ status flows (mirror rules.ts; the server enforces them)

export const POLL_FLOW = ['DRAFT', 'OPEN', 'CLOSED', 'PUBLISHED', 'ARCHIVED'] as const;
export type PollStatus = typeof POLL_FLOW[number];
const pollActionLabels: Record<string, string> = { OPEN: 'Open voting', CLOSED: 'Close voting', PUBLISHED: 'Publish results', ARCHIVED: 'Archive' };
/** Polls only move forward, one step at a time. */
export function nextPollStatus(status: string): { status: PollStatus; label: string } | null {
  const index = POLL_FLOW.indexOf(status as PollStatus);
  if (index < 0 || index === POLL_FLOW.length - 1) return null;
  const next = POLL_FLOW[index + 1];
  return { status: next, label: pollActionLabels[next] };
}

const ideaTransitions: Record<string, string[]> = {
  SUBMITTED: ['UNDER_REVIEW', 'DECLINED'], UNDER_REVIEW: ['SHORTLISTED', 'ACCEPTED', 'DECLINED'], SHORTLISTED: ['ACCEPTED', 'DECLINED'],
};
export const ideaNextStatuses = (status: string): string[] => ideaTransitions[status] ?? [];

const eventTransitions: Record<string, string[]> = { DRAFT: ['PUBLISHED', 'CANCELLED'], PUBLISHED: ['COMPLETED', 'CANCELLED'] };
const eventActionLabels: Record<string, string> = { PUBLISHED: 'Publish', COMPLETED: 'Mark completed', CANCELLED: 'Cancel event' };
export const eventNextActions = (status: string) => (eventTransitions[status] ?? []).map(next => ({ status: next, label: eventActionLabels[next] }));

export type ModerationAction = { action: string; label: string; needsReason: boolean };
const reasonRequired = new Set(['HIDE', 'REMOVE', 'REJECT']);
const named = (action: string, label: string): ModerationAction => ({ action, label, needsReason: reasonRequired.has(action) });

/** The decisions a photo in this state can take. Pending photos are approved or rejected; approved ones can only be removed. */
export function fitDecisions(status: string): ModerationAction[] {
  if (status === 'PENDING_REVIEW') return [named('APPROVE', 'Approve'), named('REJECT', 'Reject')];
  if (status === 'APPROVED') return [named('REMOVE', 'Remove')];
  return [];
}
export function threadActions(status: string, pinned: boolean): ModerationAction[] {
  switch (status) {
    case 'OPEN': return [named(pinned ? 'UNPIN' : 'PIN', pinned ? 'Unpin' : 'Pin'), named('LOCK', 'Lock'), named('HIDE', 'Hide'), named('REMOVE', 'Remove')];
    case 'LOCKED': return [named(pinned ? 'UNPIN' : 'PIN', pinned ? 'Unpin' : 'Pin'), named('UNLOCK', 'Unlock'), named('HIDE', 'Hide'), named('REMOVE', 'Remove')];
    case 'HIDDEN': return [named('RESTORE', 'Restore'), named('REMOVE', 'Remove')];
    default: return [];
  }
}
export function commentActions(status: string): ModerationAction[] {
  if (status === 'VISIBLE') return [named('HIDE', 'Hide'), named('REMOVE', 'Remove')];
  if (status === 'HIDDEN') return [named('RESTORE', 'Restore'), named('REMOVE', 'Remove')];
  return [];
}
export const memberActions = (status: string): ModerationAction[] => (status === 'ACTIVE' ? [{ action: 'SUSPEND', label: 'Suspend', needsReason: true }] : status === 'SUSPENDED' ? [{ action: 'RESTORE', label: 'Restore', needsReason: true }] : []);

export const REASON_MIN = 5;
export const REASON_MAX = 300;
/** A staff reason is optional for harmless decisions and 5 to 300 characters when required. Null means acceptable. */
export function reasonProblem(text: string, required: boolean): string | null {
  const length = Array.from(text.trim()).length;
  if (length === 0) return required ? `Give a reason of at least ${REASON_MIN} characters.` : null;
  if (length < REASON_MIN) return `The reason needs at least ${REASON_MIN} characters.`;
  if (length > REASON_MAX) return `The reason can be at most ${REASON_MAX} characters.`;
  return null;
}

// ------------------------------------------------------------------ poll form

export type OptionInput = { label: string; refType: 'FREE' | 'DROP' | 'PAIR'; refSlug: string | null };
const slugShape = /^[a-z0-9]+(-[a-z0-9]+)*$/;
/**
 * One option per line. "Label" is a free option; "Label | DROP:identity" or "Label | PAIR:bloom" points at a drop or pair.
 */
export function parsePollOptions(text: string): { ok: true; options: OptionInput[] } | { ok: false; message: string } {
  const lines = text.split(/\r?\n/).map(line => line.trim()).filter(Boolean);
  if (lines.length < 1) return { ok: false, message: 'Add at least one option, one per line.' };
  if (lines.length > 10) return { ok: false, message: 'A poll can have at most 10 options.' };
  const options: OptionInput[] = [];
  for (const [index, line] of lines.entries()) {
    const [labelPart, referencePart] = line.split('|').map(part => part.trim());
    if (!labelPart) return { ok: false, message: `Option ${index + 1} has no label.` };
    if (referencePart === undefined || referencePart === '') { options.push({ label: labelPart, refType: 'FREE', refSlug: null }); continue; }
    const match = /^(DROP|PAIR):([a-z0-9-]+)$/i.exec(referencePart);
    const slug = match?.[2].toLowerCase();
    if (!match || !slug || !slugShape.test(slug)) return { ok: false, message: `Option ${index + 1}: write the reference as DROP:slug or PAIR:slug.` };
    options.push({ label: labelPart, refType: match[1].toUpperCase() as 'DROP' | 'PAIR', refSlug: slug });
  }
  return { ok: true, options };
}

/** `datetime-local` inputs hold a local wall-clock time without a zone; the API takes an ISO instant. */
export function localInputToIso(value: string): string | null {
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(value)) return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
}
export function isoToLocalInput(value: string | null | undefined): string {
  if (!value) return '';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  const pad = (number: number) => String(number).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

export type PollForm = { title: string; description: string; opensAt: string; closesAt: string; minLevel: string; maxChoices: string; resultsVisibility: string; options: string };
export function pollFormToInput(form: PollForm): { ok: true; input: Record<string, unknown> } | { ok: false; message: string } {
  if (form.title.trim().length < 3) return { ok: false, message: 'The title needs at least 3 characters.' };
  const opensAt = localInputToIso(form.opensAt);
  const closesAt = localInputToIso(form.closesAt);
  if (!opensAt || !closesAt) return { ok: false, message: 'Choose when voting opens and closes.' };
  if (new Date(closesAt).getTime() <= new Date(opensAt).getTime()) return { ok: false, message: 'Voting must close after it opens.' };
  const options = parsePollOptions(form.options);
  if (!options.ok) return options;
  const maxChoices = Number(form.maxChoices);
  if (!Number.isInteger(maxChoices) || maxChoices < 1 || maxChoices > options.options.length) return { ok: false, message: 'Choices per member must be between 1 and the number of options.' };
  if (!(LEVELS as readonly string[]).includes(form.minLevel)) return { ok: false, message: 'Choose a minimum level.' };
  return { ok: true, input: { title: form.title.trim(), description: form.description.trim() || null, opensAt, closesAt, minLevel: form.minLevel, maxChoices, resultsVisibility: form.resultsVisibility, options: options.options } };
}

export type EventForm = {
  title: string; description: string; kind: string; startsAt: string; endsAt: string; city: string; venueDetails: string; capacity: string; minLevel: string; isChallenge: boolean; hostMemberId: string;
};
export function eventFormToInput(form: EventForm): { ok: true; input: Record<string, unknown> } | { ok: false; message: string } {
  if (form.title.trim().length < 3) return { ok: false, message: 'The title needs at least 3 characters.' };
  const startsAt = localInputToIso(form.startsAt);
  const endsAt = localInputToIso(form.endsAt);
  if (!startsAt || !endsAt) return { ok: false, message: 'Choose when the event starts and ends.' };
  if (new Date(endsAt).getTime() <= new Date(startsAt).getTime()) return { ok: false, message: 'The event must end after it starts.' };
  let capacity: number | null = null;
  if (form.capacity.trim() !== '') {
    capacity = Number(form.capacity);
    if (!Number.isInteger(capacity) || capacity < 1 || capacity > 10_000) return { ok: false, message: 'Capacity must be a whole number from 1 to 10,000, or empty for unlimited.' };
  }
  const host = form.hostMemberId.trim();
  if (host !== '' && !/^[1-9]\d{0,9}$/.test(host)) return { ok: false, message: 'The host is a member id (a whole number), or empty.' };
  return {
    ok: true,
    input: {
      title: form.title.trim(), description: form.description.trim() || null, kind: form.kind, startsAt, endsAt, city: form.city.trim() || null, venueDetails: form.venueDetails.trim() || null,
      capacity, minLevel: form.minLevel, isChallenge: form.isChallenge, hostMemberId: host === '' ? null : host,
    },
  };
}

// ------------------------------------------------------------------ results and summaries

/** Width of a result bar: the option's share of voters, as a whole percent, never outside 0 to 100. */
export function barPercent(votes: number, voters: number): number {
  if (!Number.isFinite(votes) || !Number.isFinite(voters) || voters <= 0 || votes <= 0) return 0;
  return Math.max(0, Math.min(100, Math.round((votes * 100) / voters)));
}

/** Winner of a poll by votes, or null for no votes. Ties list every leader. */
export function leaders(options: Array<{ label: string; votes: number }>): string[] {
  const top = Math.max(0, ...options.map(option => option.votes));
  return top === 0 ? [] : options.filter(option => option.votes === top).map(option => option.label);
}

export type Summary = {
  members: number; activeMembers: number; suspendedMembers: number; pendingInvitations: number; openPolls: number; ideasToReview: number;
  upcomingEvents: number; pendingFits: number; openReports: number; hiddenThreads: number; hiddenComments: number;
};
export type SummaryCard = { key: string; label: string; value: number; section: 'members' | 'polls' | 'ideas' | 'events' | 'moderation'; attention: boolean };
/** The numbers that need a person first: the queues. */
export function summaryCards(summary: Summary): SummaryCard[] {
  return [
    { key: 'pendingFits', label: 'Photos to review', value: summary.pendingFits, section: 'moderation', attention: summary.pendingFits > 0 },
    { key: 'openReports', label: 'Open reports', value: summary.openReports, section: 'moderation', attention: summary.openReports > 0 },
    { key: 'hidden', label: 'Hidden threads and comments', value: summary.hiddenThreads + summary.hiddenComments, section: 'moderation', attention: summary.hiddenThreads + summary.hiddenComments > 0 },
    { key: 'ideasToReview', label: 'Ideas to review', value: summary.ideasToReview, section: 'ideas', attention: summary.ideasToReview > 0 },
    { key: 'openPolls', label: 'Open polls', value: summary.openPolls, section: 'polls', attention: false },
    { key: 'upcomingEvents', label: 'Upcoming events', value: summary.upcomingEvents, section: 'events', attention: false },
    { key: 'activeMembers', label: 'Active members', value: summary.activeMembers, section: 'members', attention: false },
    { key: 'suspendedMembers', label: 'Suspended members', value: summary.suspendedMembers, section: 'members', attention: false },
    { key: 'pendingInvitations', label: 'Unclaimed invitations', value: summary.pendingInvitations, section: 'members', attention: false },
  ];
}

export function dateLabel(value: string | null | undefined): string {
  if (!value) return 'Not set';
  const date = new Date(value);
  if (Number.isNaN(date.valueOf())) return 'Unknown time';
  return new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' }).format(date);
}

/** A compact one-line description of a challenge result for the events table. */
export function challengeSummary(result: unknown): string | null {
  if (!result || typeof result !== 'object') return null;
  const { winner, angels, demons } = result as { winner?: string; angels?: { votes?: number }; demons?: { votes?: number } };
  if (!winner) return null;
  const votes = `${angels?.votes ?? 0} to ${demons?.votes ?? 0}`;
  return winner === 'tie' ? `Tie (${votes})` : `${statusLabel(winner)} won (${votes})`;
}
