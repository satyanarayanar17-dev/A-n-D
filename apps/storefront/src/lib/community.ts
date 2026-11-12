/**
 * After Hours, the pure half: types for the community API, friendly wording for every result code, date and label
 * helpers, and the small rules the forms share with the server actions. No framework or server-only imports, and
 * relative imports only, so it runs under plain `node --experimental-strip-types` tests and inside client components.
 *
 * The contract is docs/development/after-hours-api.md. Members only ever see wording written here: the API's own
 * `message` is used only for the few codes it documents as "names the field" (see `safeApiMessage`).
 */

// ------------------------------------------------------------------ levels, capabilities, sides

export const LEVELS = ['MEMBER', 'INSIDER', 'CREATOR', 'CITY_HOST'] as const;
export type Level = (typeof LEVELS)[number];

export const LEVEL_NAMES: Record<Level, string> = { MEMBER: 'Member', INSIDER: 'Insider', CREATOR: 'Creator', CITY_HOST: 'City host' };

export function isLevel(value: unknown): value is Level { return typeof value === 'string' && (LEVELS as readonly string[]).includes(value); }
export function levelName(level: string | null | undefined): string { return isLevel(level) ? LEVEL_NAMES[level] : 'Member'; }
export function levelRank(level: string | null | undefined): number { return isLevel(level) ? LEVELS.indexOf(level) : 0; }
export function levelAtLeast(level: string | null | undefined, minimum: string | null | undefined): boolean { return levelRank(level) >= levelRank(minimum); }

export const CAPABILITY_LABELS: Record<string, string> = {
  VOTE: 'Vote in polls',
  RSVP: 'RSVP to events',
  SUBMIT_IDEA: 'Share ideas',
  SUBMIT_FIT: 'Share your fits',
  REACT: 'React to fits',
  CREATE_THREAD: 'Start discussions',
  COMMENT: 'Join the conversation',
  REPORT: 'Report anything that worries you',
  SUBMIT_CREATIVE: 'Submit creative work',
  HOST_EVENT: 'Host gatherings in your city',
};

/** The capabilities worth listing, in a calm order; unknown ones are ignored rather than shown raw. */
export function capabilityLabels(capabilities: readonly string[]): string[] {
  return Object.keys(CAPABILITY_LABELS).filter(key => capabilities.includes(key)).map(key => CAPABILITY_LABELS[key]);
}

export const SIDES = ['angels', 'demons'] as const;
export type CommunitySide = (typeof SIDES)[number];
export const isSide = (value: unknown): value is CommunitySide => value === 'angels' || value === 'demons';
export const sideName = (side: string | null | undefined): string => side === 'angels' ? 'Angels' : side === 'demons' ? 'Demons' : '';

// ------------------------------------------------------------------ API shapes (the contract, section 3)

export type Payload = { ok: boolean; code: string; message: string };
export type Unavailable = Payload & { ok: false; code: 'UNAVAILABLE' };

export type AhMember = {
  id: string; displayName: string; level: string; status: string; side: string | null; city: string | null; bio: string | null;
  notifyReplies: boolean; conductAccepted: boolean; joinedAt: string; capabilities: string[];
};
export type AhCommunity = Payload & { eligible: boolean; member: AhMember | null };

export type AhInvitation = { status: string; accountRequired: boolean; emailMasked: string; displayName: string | null; expiresAt: string | null; claim: { emailAddress: string; firstName: string; lastName: string } | null };
export type AhInvitationResult = Payload & { invitation: AhInvitation | null };

export type AhTeaser = { memberCount: number; openPolls: { title: string; closesAt: string; optionCount: number }[]; upcomingEvents: { slug: string; title: string; kind: string; startsAt: string; city: string | null; isChallenge: boolean }[] };
export type AhTeaserResult = Payload & { teaser: AhTeaser | null };

export type AhPollOption = { id: string; position: number; label: string; refType: string; refSlug: string | null; votes: number | null; sharePercent: number | null };
export type AhPoll = {
  id: string; slug: string; title: string; description: string | null; status: string; opensAt: string; closesAt: string; minLevel: string; maxChoices: number;
  resultsVisibility: string; resultsVisible: boolean; totalVoters: number | null; options: AhPollOption[]; myOptionIds: string[]; canVote: boolean; lockedReason: string | null;
};
export type AhPollResult = Payload & { poll: AhPoll | null };
export type AhPollsResult = Payload & { polls: AhPoll[] };

export type AhIdea = { id: string; kind: string; title: string; body: string; status: string; staffNote: string | null; mediaId: string | null; mediaUrl: string | null; createdAt: string; updatedAt: string };
export type AhIdeaResult = Payload & { idea: { id: string; status: string } | null };
export type AhIdeasResult = Payload & { ideas: AhIdea[] };

export type AhRsvp = { id: string; status: string; side: string | null; guests: number; queuedAt: string; waitlistPosition: number | null };
export type AhEvent = {
  id: string; slug: string; title: string; description: string | null; kind: string; status: string; startsAt: string; endsAt: string; city: string | null; capacity: number | null;
  minLevel: string; isChallenge: boolean; host: { memberId: string; displayName: string } | null; seatsTaken: number; seatsLeft: number | null; waitlistCount: number;
  canRsvp: boolean; lockedReason: string | null; venueDetails: string | null; challengeClosed: boolean; myRsvp: AhRsvp | null;
};
export type AhEventsResult = Payload & { events: AhEvent[] };
export type AhRsvpResult = Payload & { rsvp: { id: string; status: string; side: string | null; guests: number; waitlistPosition: number | null } | null; event: AhEvent | null };

export type AhSideTotals = { entries: number; votes: number; rsvps: number; attendees: number };
export type AhLeaderboard = { eventId: string; eventTitle: string; closed: boolean; winner: string | null; closedAt: string | null; angels: AhSideTotals; demons: AhSideTotals };
export type AhLeaderboardResult = Payload & { leaderboard: AhLeaderboard | null };

export type AhFit = {
  id: string; caption: string | null; productSlug: string | null; pairSlug: string | null; side: string | null; eventId: string | null; consentToFeature: boolean;
  imageUrl: string; thumbUrl: string; memberName: string; reactionCount: number; reactedByMe: boolean; mine: boolean; createdAt: string;
  status?: string; moderationNote?: string | null;
};
export type AhFitsResult = Payload & { fits: AhFit[]; total: number };
export type AhFitResult = Payload & { fit: { id: string; status?: string; reactionCount?: number; reactedByMe?: boolean } | null; votesRemaining: number | null };

export type AhThread = { id: string; category: string; city: string | null; title: string; body: string; status: string; pinned: boolean; authorName: string; mine: boolean; commentCount: number; lastPostAt: string; createdAt: string };
export type AhThreadResult = Payload & { thread: AhThread | null };
export type AhThreadsResult = Payload & { threads: AhThread[]; total: number };
export type AhComment = { id: string; threadId: string; parentId: string | null; authorName: string; body: string | null; status: string; mine: boolean; canEdit: boolean; editedAt: string | null; createdAt: string };
export type AhCommentsResult = Payload & { comments: AhComment[]; total: number };

/** What a server action tells the form that called it. `fields` hands back what was typed so a failed submit never empties the form. */
export type ActionState = { ok: boolean; message: string; fields?: Record<string, string>; code?: string; stamp?: number };
export const idleState: ActionState = { ok: false, message: '' };
/** A reaction's answer carries the new count so the button can settle without waiting for a page refresh. */
export type ReactState = ActionState & { count?: number; reacted?: boolean; votesRemaining?: number | null };

// ------------------------------------------------------------------ limits the forms and actions share

export const LIMITS = {
  displayName: { min: 2, max: 30 },
  bio: { max: 280 },
  city: { max: 60 },
  ideaTitle: { min: 3, max: 120 },
  ideaBody: { min: 10, max: 2000 },
  threadTitle: { min: 3, max: 140 },
  threadBody: { min: 5, max: 4000 },
  comment: { min: 1, max: 2000 },
  caption: { max: 500 },
  reportDetail: { max: 500 },
} as const;

export const MAX_UPLOAD_BYTES = 5 * 1024 * 1024;
export const ACCEPTED_IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp'] as const;

// ------------------------------------------------------------------ gates

export type GateReason = 'signin' | 'order' | 'paused' | 'offline';

/** The codes every member operation can answer with before it does anything else (contract, section 1). */
export function gateReasonFor(code: string): GateReason | null {
  switch (code) {
    case 'SIGN_IN_REQUIRED': return 'signin';
    case 'NOT_A_MEMBER': case 'NOT_ELIGIBLE': return 'order';
    case 'SUSPENDED': return 'paused';
    case 'UNAVAILABLE': return 'offline';
    default: return null;
  }
}

export const isGateReason = (value: unknown): value is GateReason => value === 'signin' || value === 'order' || value === 'paused' || value === 'offline';

export const GATE_COPY: Record<GateReason, { eyebrow: string; title: string; text: string }> = {
  signin: { eyebrow: 'Members only', title: 'Sign in to step *inside.*', text: 'After Hours is for A&D customers. Sign in with the account you ordered with.' },
  order: { eyebrow: 'Not open to you yet', title: 'Your first order *opens the door.*', text: 'After Hours is the members’ side of A&D. It opens with your first order, and an invitation then arrives at your email address.' },
  paused: { eyebrow: 'Access paused', title: 'Your access is *paused for now.*', text: 'If you think this is a mistake, please get in touch through the Help pages and we will take a look.' },
  offline: { eyebrow: 'Taking a moment', title: 'After Hours is *catching its breath.*', text: 'We could not reach the community just now. Nothing has been lost. Please try again in a moment.' },
};

// ------------------------------------------------------------------ the public page's call to action

export type Cta = { primary: { label: string; href: string } | null; secondary: { label: string; href: string } | null };

/** The right next step for whoever is looking at the public page. */
export function visitorCta(viewer: 'member' | GateReason): Cta {
  switch (viewer) {
    case 'member': return { primary: { label: 'Enter After Hours', href: '/after-hours/home' }, secondary: null };
    case 'signin': return { primary: { label: 'Sign in to enter', href: '/after-hours/join' }, secondary: { label: 'Shop the pairs', href: '/shop' } };
    case 'order': return { primary: { label: 'Shop the pairs', href: '/shop' }, secondary: { label: 'How you get in', href: '#how-you-get-in' } };
    case 'paused': return { primary: null, secondary: { label: 'Visit the Help pages', href: '/help' } };
    default: return { primary: { label: 'Try again', href: '/after-hours' }, secondary: { label: 'Shop the pairs', href: '/shop' } };
  }
}

// ------------------------------------------------------------------ the join step

export type JoinState = 'offline' | 'rate-limited' | 'invalid' | 'claim' | 'sign-in' | 'wrong-account' | 'order' | 'paused' | 'conduct' | 'member';

/**
 * Which screen the join step shows. `viewer` is who is looking (the server gate), `invite` is what `ahInvitation` answered
 * for the link's token (null when the page was opened without one). Every code in the contract lands somewhere sensible.
 */
export function joinState(input: { viewer: 'member' | GateReason; conductAccepted?: boolean; invite: { code: string; ok: boolean; invitation: Pick<AhInvitation, 'status' | 'accountRequired'> | null } | null }): JoinState {
  const { viewer, invite } = input;
  const inside: JoinState = input.conductAccepted ? 'member' : 'conduct';
  if (invite) {
    if (invite.code === 'RATE_LIMITED') return 'rate-limited';
    if (invite.code === 'UNAVAILABLE') return 'offline';
    if (!invite.ok || !invite.invitation) return 'invalid';
    if (viewer === 'member') return inside;
    if (invite.invitation.accountRequired && invite.invitation.status === 'PENDING') return 'claim';
    if (viewer === 'signin') return 'sign-in';
    if (viewer === 'paused') return 'paused';
    if (viewer === 'offline') return 'offline';
    return 'wrong-account';
  }
  switch (viewer) {
    case 'member': return inside;
    case 'signin': return 'sign-in';
    case 'order': return 'order';
    case 'paused': return 'paused';
    default: return 'offline';
  }
}

// ------------------------------------------------------------------ friendly wording for result codes

export type MessageScope = 'general' | 'vote' | 'idea' | 'rsvp' | 'fit' | 'react' | 'thread' | 'comment' | 'report' | 'profile' | 'conduct' | 'upload' | 'invite';

const COMMON: Record<string, string> = {
  SIGN_IN_REQUIRED: 'Please sign in again to continue.',
  NOT_A_MEMBER: 'After Hours opens with your first order.',
  NOT_ELIGIBLE: 'After Hours opens with your first order.',
  SUSPENDED: 'Your access to After Hours is paused for now.',
  RATE_LIMITED: 'You are going a little fast. Please wait a moment and try again.',
  NOT_FOUND: 'We could not find that. It may have been removed.',
  UNAVAILABLE: 'After Hours is unavailable right now. Nothing was saved. Please try again in a moment.',
  INVALID_INPUT: 'Please check what you entered and try again.',
  TEXT_REJECTED: 'Please keep it to plain words: no links, email addresses or phone numbers.',
  LEVEL_TOO_LOW: 'Your level does not unlock this yet.',
};

const SCOPED: Record<MessageScope, Record<string, string>> = {
  general: {},
  vote: {
    POLL_NOT_YET_OPEN: 'This poll has not opened yet.',
    POLL_CLOSED: 'This poll has closed, so votes can no longer be changed.',
    NO_CHOICE: 'Choose an option before you vote.',
    TOO_MANY_CHOICES: 'You chose more options than this poll allows.',
    INVALID_OPTION: 'One of those options is no longer part of this poll. Reload and try again.',
    DUPLICATE_OPTION: 'Each option can only be chosen once.',
  },
  idea: {
    MEDIA_NOT_FOUND: 'That image could not be attached. Choose it again.',
    INVALID_STATE: 'This idea has already moved on and can no longer be withdrawn.',
    RATE_LIMITED: 'You have shared a lot of ideas this week. Please try again in a few days.',
  },
  rsvp: {
    EVENT_NOT_OPEN: 'This event is not open for RSVPs.',
    EVENT_STARTED: 'This event has already started.',
    SIDE_REQUIRED: 'Choose a side for this challenge.',
    GUESTS_UNAVAILABLE: 'There is no room for a guest. Your previous RSVP still stands.',
    INVALID_INPUT: 'Please check your RSVP and try again.',
  },
  fit: {
    MEDIA_NOT_FOUND: 'Your photo needs to be uploaded again before it can be shared.',
    UNKNOWN_PRODUCT: 'We do not recognise that piece. Choose one from the list.',
    EVENT_NOT_OPEN: 'That challenge is not accepting entries.',
    NOT_ENTRANT: 'Only members who are going to a challenge can enter it.',
    TOO_MANY_ENTRIES: 'You have reached the entry limit for this challenge.',
    INVALID_STATE: 'This fit can no longer be withdrawn.',
    RATE_LIMITED: 'You have shared a few fits today. Please try again tomorrow.',
  },
  react: {
    OWN_ENTRY: 'You cannot vote for your own entry.',
    NO_VOTES_LEFT: 'You have used all your votes for this challenge. Take one back to vote again.',
    CHALLENGE_CLOSED: 'This challenge has closed, so votes are final.',
  },
  thread: { RATE_LIMITED: 'You have started a few threads in a short time. Please try again a little later.' },
  comment: {
    THREAD_LOCKED: 'This thread is locked, so new replies are not possible.',
    REPLY_DEPTH: 'Replies go to the original comment, not to another reply.',
    EDIT_WINDOW_CLOSED: 'Comments can only be edited for a short time after they are posted.',
    INVALID_STATE: 'That comment can no longer be changed.',
  },
  report: {
    OWN_CONTENT: 'You cannot report your own post.',
    ALREADY_REPORTED: 'You have already reported this. Our team will look at it.',
    RATE_LIMITED: 'You have sent a lot of reports today. Our team is looking at them.',
  },
  profile: {
    DISPLAY_NAME_TAKEN: 'Another member already uses that display name. Try a small change.',
    DISPLAY_NAME_RESERVED: 'That name is kept for the A&D team. Please choose another.',
  },
  conduct: {},
  upload: {
    NO_FILE: 'Choose a photo first.',
    TOO_MANY_FILES: 'Please upload one photo at a time.',
    UNSUPPORTED_TYPE: 'Please use a JPEG, PNG or WebP photo.',
    INVALID_IMAGE: 'That image could not be read. Try a different photo.',
    FILE_TOO_LARGE: 'That photo is too large. Please use one under 5 MB.',
    BUSY: 'Uploads are busy right now. Please try again in a moment.',
    RATE_LIMITED: 'You have uploaded several photos recently. Please try again a little later.',
    INVALID_INPUT: 'That upload could not be processed.',
  },
  invite: { INVALID_OR_EXPIRED: 'This invitation link is no longer valid.' },
};

/** Codes whose API message is documented to name the field that is wrong, so it is safe and useful to show. */
const SHOW_API_MESSAGE = new Set(['INVALID_INPUT', 'TEXT_REJECTED']);

/** A short, plain-sentence API message, or `fallback`. Anything that looks like a stack, a type name or markup is dropped. */
export function safeApiMessage(message: unknown, fallback: string): string {
  if (typeof message !== 'string') return fallback;
  const text = message.replace(/\s+/g, ' ').trim();
  if (text.length < 4 || text.length > 160 || /[<>{}[\]\\]|\bat\s+[\w$.<>]+\s*\(|:\d+:\d+|Error\b|Exception\b|undefined|null\b/.test(text)) return fallback;
  return text;
}

/**
 * The wording for a result code. `detail` names what a level or poll needs ("Insider") for LEVEL_TOO_LOW.
 * The API message is shown only for the codes it documents as field messages, and only when it is plain.
 */
export function friendlyMessage(code: string, scope: MessageScope = 'general', options: { apiMessage?: string; minLevel?: string | null; fallback?: string } = {}): string {
  const scoped = SCOPED[scope][code];
  if (code === 'LEVEL_TOO_LOW') {
    const needed = isLevel(options.minLevel) ? options.minLevel : levelInMessage(options.apiMessage);
    if (needed) return `This is open to ${LEVEL_NAMES[needed]} level and above.`;
  }
  if (SHOW_API_MESSAGE.has(code) && options.apiMessage) return safeApiMessage(options.apiMessage, scoped ?? COMMON[code]);
  return scoped ?? COMMON[code] ?? options.fallback ?? 'That could not be done just now. Please try again.';
}

/** The level a LEVEL_TOO_LOW message names ("Needs INSIDER level"), if it names one. */
export function levelInMessage(message: unknown): Level | null {
  if (typeof message !== 'string') return null;
  const match = /\b(city[ _]host|creator|insider)\b/i.exec(message);
  if (!match) return null;
  const key = match[1].toUpperCase().replace(' ', '_');
  return isLevel(key) ? key : null;
}

// ------------------------------------------------------------------ dates and times (fixed zone and locale: server and browser agree)

const ZONE = 'Asia/Kolkata';
const dayFormat = new Intl.DateTimeFormat('en-GB', { timeZone: ZONE, weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' });
const dayShortFormat = new Intl.DateTimeFormat('en-GB', { timeZone: ZONE, weekday: 'short', day: 'numeric', month: 'short' });
const timeFormat = new Intl.DateTimeFormat('en-GB', { timeZone: ZONE, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
const keyFormat = new Intl.DateTimeFormat('en-CA', { timeZone: ZONE, year: 'numeric', month: '2-digit', day: '2-digit' });

function parts(format: Intl.DateTimeFormat, date: Date): Record<string, string> {
  return Object.fromEntries(format.formatToParts(date).filter(part => part.type !== 'literal').map(part => [part.type, part.value]));
}
function valid(iso: string | null | undefined): Date | null {
  if (!iso) return null;
  const date = new Date(iso);
  return Number.isNaN(date.getTime()) ? null : date;
}

/** "Sat 12 Dec 2026" in India time. */
export function formatDay(iso: string | null | undefined, withYear = true): string {
  const date = valid(iso);
  if (!date) return '';
  const p = parts(withYear ? dayFormat : dayShortFormat, date);
  return `${p.weekday} ${p.day} ${p.month}${withYear ? ` ${p.year}` : ''}`;
}
/** The pieces of a date for a calendar block: "12", "Dec", "Sat". */
export function dayParts(iso: string | null | undefined): { day: string; month: string; weekday: string } {
  const date = valid(iso);
  if (!date) return { day: '', month: '', weekday: '' };
  const p = parts(dayFormat, date);
  return { day: p.day, month: p.month, weekday: p.weekday };
}
/** "18:30" in India time. */
export function formatClock(iso: string | null | undefined): string {
  const date = valid(iso);
  if (!date) return '';
  const p = parts(timeFormat, date);
  return `${p.hour}:${p.minute}`;
}
/** "Sat 12 Dec 2026, 18:30" */
export function formatMoment(iso: string | null | undefined): string {
  const day = formatDay(iso), clock = formatClock(iso);
  return day && clock ? `${day}, ${clock}` : day;
}
/** "Sat 12 Dec 2026 · 18:30 to 21:00 IST", or both days when it runs past midnight. */
export function formatRange(startIso: string, endIso: string | null | undefined): string {
  const start = valid(startIso);
  if (!start) return '';
  const end = valid(endIso);
  if (!end || end <= start) return `${formatDay(startIso)} · ${formatClock(startIso)} IST`;
  const sameDay = keyFormat.format(start) === keyFormat.format(end);
  return sameDay
    ? `${formatDay(startIso)} · ${formatClock(startIso)} to ${formatClock(endIso)} IST`
    : `${formatDay(startIso, false)} ${formatClock(startIso)} to ${formatDay(endIso!, false)} ${formatClock(endIso)} IST`;
}

const MINUTE = 60_000, HOUR = 3_600_000, DAY = 86_400_000;
const plural = (count: number, one: string, many = `${one}s`) => `${count} ${count === 1 ? one : many}`;

/** "Closes in 3 days", "Closes in 5 hours", "Closes in 20 minutes", or "Closed". `now` is a parameter so tests and hydration are deterministic. */
export function closesLabel(closesAtIso: string, now: number = Date.now()): string {
  const closes = valid(closesAtIso);
  if (!closes) return '';
  const left = closes.getTime() - now;
  if (left <= 0) return 'Closed';
  if (left < HOUR) return `Closes in ${plural(Math.max(1, Math.ceil(left / MINUTE)), 'minute')}`;
  if (left < DAY) return `Closes in ${plural(Math.floor(left / HOUR), 'hour')}`;
  return `Closes in ${plural(Math.floor(left / DAY), 'day')}`;
}

/** "just now", "5 minutes ago", "3 hours ago", "2 days ago", then a plain date. */
export function agoLabel(iso: string, now: number = Date.now()): string {
  const date = valid(iso);
  if (!date) return '';
  const passed = now - date.getTime();
  if (passed < MINUTE) return 'just now';
  if (passed < HOUR) return `${plural(Math.floor(passed / MINUTE), 'minute')} ago`;
  if (passed < DAY) return `${plural(Math.floor(passed / HOUR), 'hour')} ago`;
  if (passed < 14 * DAY) return `${plural(Math.floor(passed / DAY), 'day')} ago`;
  return formatDay(iso);
}

// ------------------------------------------------------------------ polls

export type PollPhase = 'open' | 'soon' | 'closed';

export function pollPhase(poll: Pick<AhPoll, 'status' | 'lockedReason' | 'canVote'>): PollPhase {
  if (poll.status !== 'OPEN') return 'closed';
  if (poll.lockedReason === 'NOT_YET_OPEN') return 'soon';
  if (poll.lockedReason === 'CLOSED') return 'closed';
  return 'open';
}

export function voteRule(maxChoices: number): string {
  return maxChoices <= 1 ? 'Choose one' : `Choose up to ${maxChoices}`;
}

/** Why a poll cannot be voted on right now, in plain words, or null when it can. */
export function pollLockMessage(poll: Pick<AhPoll, 'canVote' | 'lockedReason' | 'minLevel' | 'status'>): string | null {
  if (poll.canVote) return null;
  switch (poll.lockedReason) {
    case 'LEVEL_TOO_LOW': return friendlyMessage('LEVEL_TOO_LOW', 'vote', { minLevel: poll.minLevel });
    case 'NOT_YET_OPEN': return 'Voting has not opened yet.';
    case 'CLOSED': return 'Voting has closed.';
    default: return poll.status === 'OPEN' ? 'Voting is not available to you right now.' : 'Voting has closed.';
  }
}

/** A problem with a chosen set of options before it is sent, or null when it is fine. */
export function selectionProblem(poll: Pick<AhPoll, 'maxChoices' | 'options'>, chosen: readonly string[]): string | null {
  if (chosen.length === 0) return friendlyMessage('NO_CHOICE', 'vote');
  if (new Set(chosen).size !== chosen.length) return friendlyMessage('DUPLICATE_OPTION', 'vote');
  if (chosen.length > Math.max(1, poll.maxChoices)) return friendlyMessage('TOO_MANY_CHOICES', 'vote');
  const known = new Set(poll.options.map(option => option.id));
  if (chosen.some(id => !known.has(id))) return friendlyMessage('INVALID_OPTION', 'vote');
  return null;
}

export type ResultRow = { id: string; label: string; votes: number; share: number; mine: boolean; leading: boolean };

/** Rows for the results bars, or null while results are still hidden from this member. */
export function pollResults(poll: Pick<AhPoll, 'resultsVisible' | 'options' | 'myOptionIds'>): ResultRow[] | null {
  if (!poll.resultsVisible) return null;
  const rows = [...poll.options].sort((a, b) => a.position - b.position).map(option => ({
    id: option.id, label: option.label, votes: Math.max(0, option.votes ?? 0), share: Math.min(100, Math.max(0, Math.round(option.sharePercent ?? 0))),
    mine: poll.myOptionIds.includes(option.id), leading: false,
  }));
  const top = Math.max(0, ...rows.map(row => row.votes));
  return rows.map(row => ({ ...row, leading: top > 0 && row.votes === top }));
}

/** Where a poll option points, when it is a drop. Pairs and free text have no page of their own. */
export function optionHref(option: Pick<AhPollOption, 'refType' | 'refSlug'>): string | null {
  return option.refType === 'DROP' && option.refSlug && /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(option.refSlug) ? `/drops/${option.refSlug}` : null;
}
export const optionKindLabel = (refType: string): string | null => refType === 'DROP' ? 'Drop' : refType === 'PAIR' ? 'Pair' : null;

// ------------------------------------------------------------------ ideas

export const IDEA_STATUS: Record<string, { label: string; tone: 'wait' | 'ok' | 'bad' | 'quiet' }> = {
  SUBMITTED: { label: 'Received', tone: 'wait' },
  UNDER_REVIEW: { label: 'Being reviewed', tone: 'wait' },
  SHORTLISTED: { label: 'Shortlisted', tone: 'ok' },
  ACCEPTED: { label: 'Accepted', tone: 'ok' },
  DECLINED: { label: 'Not this time', tone: 'quiet' },
  WITHDRAWN: { label: 'Withdrawn', tone: 'quiet' },
};
export const ideaStatus = (status: string) => IDEA_STATUS[status] ?? { label: 'Received', tone: 'wait' as const };
export const canWithdrawIdea = (status: string): boolean => status === 'SUBMITTED' || status === 'UNDER_REVIEW' || status === 'SHORTLISTED';
export const ideaKindLabel = (kind: string): string => kind === 'CREATIVE' ? 'Creative work' : 'Idea';

// ------------------------------------------------------------------ events

export const EVENT_KIND_LABELS: Record<string, string> = {
  PHOTO_WALK: 'Photo walk', WORKSHOP: 'Workshop', RUN: 'Morning run', LISTENING: 'Listening session', MUSIC: 'Live music', STYLING_CHALLENGE: 'Styling challenge', OTHER: 'Gathering',
};
export const eventKindLabel = (kind: string): string => EVENT_KIND_LABELS[kind] ?? 'Gathering';

export type RsvpPhase = 'none' | 'going' | 'waitlist' | 'attended' | 'missed' | 'cancelled';

export function rsvpPhase(event: Pick<AhEvent, 'myRsvp'>): RsvpPhase {
  switch (event.myRsvp?.status) {
    case 'GOING': return 'going';
    case 'WAITLIST': return 'waitlist';
    case 'ATTENDED': return 'attended';
    case 'NO_SHOW': return 'missed';
    case 'CANCELLED': return 'cancelled';
    default: return 'none';
  }
}

export function seatsLabel(event: Pick<AhEvent, 'capacity' | 'seatsLeft' | 'waitlistCount'>): string {
  if (event.capacity == null || event.seatsLeft == null) return 'Open to everyone who is eligible';
  if (event.seatsLeft <= 0) return event.waitlistCount > 0 ? `Full, ${plural(event.waitlistCount, 'person', 'people')} waiting` : 'Full: you can join the waitlist';
  return `${plural(event.seatsLeft, 'place')} left`;
}

export function eventLockMessage(event: Pick<AhEvent, 'canRsvp' | 'lockedReason' | 'minLevel' | 'status'>): string | null {
  if (event.canRsvp) return null;
  switch (event.lockedReason) {
    case 'LEVEL_TOO_LOW': return friendlyMessage('LEVEL_TOO_LOW', 'rsvp', { minLevel: event.minLevel });
    case 'EVENT_STARTED': case 'STARTED': case 'ENDED': case 'PAST': return 'This event has already started.';
    default: return event.status === 'COMPLETED' ? 'This event has taken place.' : 'RSVPs are not open for this event.';
  }
}

export const isActiveRsvp = (status: string | null | undefined): boolean => status === 'GOING' || status === 'WAITLIST';

/** A challenge entry needs the member to be going (or to have attended). */
export const canEnterChallenge = (event: Pick<AhEvent, 'isChallenge' | 'challengeClosed' | 'status' | 'myRsvp'>): boolean =>
  event.isChallenge && !event.challengeClosed && event.status === 'PUBLISHED' && (event.myRsvp?.status === 'GOING' || event.myRsvp?.status === 'ATTENDED');

export function winnerLabel(winner: string | null): string | null {
  if (winner === 'angels') return 'Angels took this one';
  if (winner === 'demons') return 'Demons took this one';
  if (winner === 'tie') return 'A tie: both sides, one result';
  return null;
}

// ------------------------------------------------------------------ fits

export type Tone = 'wait' | 'ok' | 'bad' | 'quiet';
export const FIT_STATUS: Record<string, { label: string; tone: Tone; hint: string }> = {
  PENDING_REVIEW: { label: 'Waiting for review', tone: 'wait', hint: 'Only you can see this until our team has looked at it.' },
  APPROVED: { label: 'Live', tone: 'ok', hint: 'Other members can see this.' },
  REJECTED: { label: 'Not approved', tone: 'bad', hint: 'It did not fit the community guidelines, so it is not shown to others.' },
  REMOVED: { label: 'Removed', tone: 'bad', hint: 'Our team took this down.' },
  WITHDRAWN: { label: 'Withdrawn', tone: 'quiet', hint: 'You took this down.' },
};
export const fitStatus = (status: string | undefined) => FIT_STATUS[status ?? ''] ?? FIT_STATUS.PENDING_REVIEW;
export const canWithdrawFit = (status: string | undefined): boolean => status === 'PENDING_REVIEW' || status === 'APPROVED';

/** Accessible text for a member photo that has no description of its own. Names only the display name already shown to members. */
export function fitAlt(fit: Pick<AhFit, 'memberName' | 'caption' | 'mine'>): string {
  const who = fit.mine ? 'you' : fit.memberName;
  return fit.caption ? `A fit shared by ${who} in After Hours: ${fit.caption.slice(0, 90)}` : `A fit shared by ${who} in After Hours`;
}

const MEDIA_PATH = /^\/community\/media\/([A-Za-z0-9_-]{8,64})(\?size=(thumb))?$/;
export const validMediaId = (id: unknown): id is string => typeof id === 'string' && /^[A-Za-z0-9_-]{8,64}$/.test(id);

/** The storefront proxy path for an API media path (`/community/media/<id>`, optionally `?size=thumb`), or null if it is anything else. */
export function mediaSrc(apiPath: string | null | undefined, size?: 'thumb'): string | null {
  if (!apiPath) return null;
  const clean = apiPath.startsWith('http') ? (() => { try { const url = new URL(apiPath); return `${url.pathname}${url.search}`; } catch { return ''; } })() : apiPath;
  const match = MEDIA_PATH.exec(clean);
  if (!match) return null;
  const thumb = size === 'thumb' || match[3] === 'thumb';
  return `/api/community/media/${match[1]}${thumb ? '?size=thumb' : ''}`;
}

/** Checks a chosen file before any upload (the server checks again, from the bytes). */
export function checkImageFile(file: { type: string; size: number }): string | null {
  if (!file || file.size <= 0) return friendlyMessage('NO_FILE', 'upload');
  if (!(ACCEPTED_IMAGE_TYPES as readonly string[]).includes(file.type)) return friendlyMessage('UNSUPPORTED_TYPE', 'upload');
  if (file.size > MAX_UPLOAD_BYTES) return friendlyMessage('FILE_TOO_LARGE', 'upload');
  return null;
}

export type UploadOutcome = { ok: true; mediaId: string } | { ok: false; message: string; code: string };

/** Reads the storefront upload proxy's answer. Anything unexpected becomes a calm failure. */
export function parseUploadResponse(status: number, body: unknown): UploadOutcome {
  const data = (body && typeof body === 'object' ? body : {}) as { ok?: unknown; code?: unknown; media?: { id?: unknown } };
  if (status === 201 && data.ok === true && validMediaId(data.media?.id)) return { ok: true, mediaId: data.media.id };
  const code = typeof data.code === 'string' ? data.code : status === 413 ? 'FILE_TOO_LARGE' : status === 429 ? 'RATE_LIMITED' : 'UNAVAILABLE';
  return { ok: false, code, message: friendlyMessage(code, 'upload') };
}

// ------------------------------------------------------------------ discussions

export const THREAD_CATEGORIES = ['GENERAL', 'STYLING', 'DROPS', 'EVENTS', 'CITY'] as const;
export type ThreadCategory = (typeof THREAD_CATEGORIES)[number];
export const CATEGORY_LABELS: Record<ThreadCategory, string> = { GENERAL: 'General', STYLING: 'Styling', DROPS: 'Drops', EVENTS: 'Events', CITY: 'Your city' };
export const isCategory = (value: unknown): value is ThreadCategory => typeof value === 'string' && (THREAD_CATEGORIES as readonly string[]).includes(value);
export const categoryLabel = (value: string): string => isCategory(value) ? CATEGORY_LABELS[value] : 'General';
/** `?category=` as the API wants it, or undefined for "all". */
export const categoryParam = (value: unknown): ThreadCategory | undefined => {
  const text = typeof value === 'string' ? value.toUpperCase() : '';
  return isCategory(text) ? text : undefined;
};

export type CommentNode = { comment: AhComment; replies: AhComment[] };

/**
 * Comments arrive flat, oldest first. Replies hang under their top-level comment (one level only). A reply whose parent is
 * gone stands on its own, and a reply to a reply (which the API does not allow) is shown under the top-level comment it
 * belongs to rather than being lost.
 */
export function groupComments(comments: readonly AhComment[]): CommentNode[] {
  const byId = new Map(comments.map(comment => [comment.id, comment]));
  const rootOf = (comment: AhComment): AhComment => {
    let current = comment;
    for (let step = 0; step < 8 && current.parentId; step += 1) {
      const parent = byId.get(current.parentId);
      if (!parent) break;
      current = parent;
    }
    return current;
  };
  const nodes = new Map<string, CommentNode>();
  for (const comment of comments) {
    const root = rootOf(comment);
    if (!nodes.has(root.id)) nodes.set(root.id, { comment: root, replies: [] });
    if (root.id !== comment.id) nodes.get(root.id)!.replies.push(comment);
  }
  return comments.filter(comment => nodes.has(comment.id) && rootOf(comment).id === comment.id).map(comment => nodes.get(comment.id)!);
}

export function commentPlaceholder(status: string): string {
  switch (status) {
    case 'DELETED': return 'This comment was deleted.';
    case 'HIDDEN': return 'This comment is hidden while our team takes a look.';
    case 'REMOVED': return 'This comment was removed by the team.';
    default: return 'This comment is not available.';
  }
}

export const REPORT_REASONS: { value: string; label: string }[] = [
  { value: 'SPAM', label: 'Spam or advertising' },
  { value: 'HARASSMENT', label: 'Harassment or bullying' },
  { value: 'HATE', label: 'Hateful content' },
  { value: 'SEXUAL', label: 'Sexual content' },
  { value: 'VIOLENCE', label: 'Violence or threats' },
  { value: 'PRIVACY', label: 'Shares private information' },
  { value: 'IMPERSONATION', label: 'Pretends to be someone else' },
  { value: 'OTHER', label: 'Something else' },
];
export const REPORT_TARGETS = ['FIT', 'THREAD', 'COMMENT', 'MEMBER'] as const;
export type ReportTarget = (typeof REPORT_TARGETS)[number];
export const isReportTarget = (value: unknown): value is ReportTarget => typeof value === 'string' && (REPORT_TARGETS as readonly string[]).includes(value);
export const isReportReason = (value: unknown): boolean => typeof value === 'string' && REPORT_REASONS.some(reason => reason.value === value);

// ------------------------------------------------------------------ input helpers shared by the forms and the actions

/** An API identifier (ids and slugs), or null. */
export const idValue = (value: unknown): string | null => typeof value === 'string' && /^[A-Za-z0-9_-]{1,80}$/.test(value) ? value : null;
export const slugValue = (value: unknown): string | null => typeof value === 'string' && /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(value) && value.length <= 120 ? value : null;

/** A page number from `?page=`, at least 1. */
export function pageNumber(value: unknown, max = 500): number {
  const text = Array.isArray(value) ? value[0] : value;
  const number = typeof text === 'string' && /^\d{1,4}$/.test(text) ? Number.parseInt(text, 10) : 1;
  return Math.min(max, Math.max(1, number));
}

/** Only After Hours paths may be a sign-in destination: never an address on another site. */
export function safeNext(value: unknown, fallback = '/after-hours/home'): string {
  if (typeof value !== 'string' || value.length > 200) return fallback;
  if (!/^\/after-hours(?:\/[a-z0-9-]*)*(?:\?[A-Za-z0-9=&_%.-]*)?$/.test(value) || value.includes('//')) return fallback;
  return value;
}

/** Lines of text: trimmed, with the length measured in characters the way people count them. */
export function lengthProblem(value: string, min: number, max: number, label: string): string | null {
  const length = [...value].length;
  if (length < min) return min <= 1 ? `Please add ${label}.` : `${label[0].toUpperCase()}${label.slice(1)} needs at least ${min} characters.`;
  if (length > max) return `${label[0].toUpperCase()}${label.slice(1)} can be at most ${max} characters.`;
  return null;
}

/** A display name safe to put inside page copy that treats asterisks as emphasis. */
export function plainName(name: string | null | undefined): string { return memberLabel(name).replaceAll('*', ''); }

/** Initials-free, name-only label for a member: never anything beyond the display name. */
export function memberLabel(name: string | null | undefined): string { return (name ?? '').trim() || 'A member'; }

export function pluralize(count: number, one: string, many?: string): string { return plural(count, one, many); }
