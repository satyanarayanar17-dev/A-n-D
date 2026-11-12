// Pure module: no Vendure, no database, no clock except injected values. State machines, the capability matrix and
// the decision rules for polls, RSVPs, challenges and moderation live here so they are unit-testable and editable
// in one place. The services only call these and persist the answer.

// ------------------------------------------------------------------ levels and capabilities

export const LEVELS = ['MEMBER', 'INSIDER', 'CREATOR', 'CITY_HOST'] as const;
export type Level = typeof LEVELS[number];
export const MEMBER_STATUSES = ['ACTIVE', 'SUSPENDED', 'LEFT'] as const;
export type MemberStatus = typeof MEMBER_STATUSES[number];
export const SIDES = ['angels', 'demons'] as const;
export type Side = typeof SIDES[number];

export const isLevel = (value: unknown): value is Level => typeof value === 'string' && (LEVELS as readonly string[]).includes(value);
export function normalizeSide(value: unknown): Side | null {
  if (typeof value !== 'string') return null;
  const lower = value.trim().toLowerCase();
  return (SIDES as readonly string[]).includes(lower) ? lower as Side : null;
}
export const levelRank = (level: Level) => LEVELS.indexOf(level);
/** Higher levels include the lower ones. */
export const meetsLevel = (level: Level, minimum: Level) => levelRank(level) >= levelRank(minimum);

export const CAPABILITY_NAMES = [
  'VOTE', 'RSVP', 'SUBMIT_IDEA', 'SUBMIT_CREATIVE', 'SUBMIT_FIT', 'REACT', 'CREATE_THREAD', 'COMMENT', 'REPORT', 'HOST_EVENT',
] as const;
export type Capability = typeof CAPABILITY_NAMES[number];

const EVERYONE: Capability[] = ['VOTE', 'RSVP', 'SUBMIT_IDEA', 'SUBMIT_FIT', 'REACT', 'CREATE_THREAD', 'COMMENT', 'REPORT'];
/**
 * The one editable capability matrix. Each level lists only what it ADDS to the level below; `capabilitiesFor`
 * accumulates. Levels also gate content (`minLevel` on polls and events): INSIDER is early access, CREATOR may
 * submit creative work, CITY_HOST may be named as an event host.
 */
export const CAPABILITY_MATRIX: Record<Level, readonly Capability[]> = {
  MEMBER: EVERYONE,
  INSIDER: [],
  CREATOR: ['SUBMIT_CREATIVE'],
  CITY_HOST: ['HOST_EVENT'],
};
export function capabilitiesFor(level: Level): Capability[] {
  const granted = new Set<Capability>();
  for (const step of LEVELS) {
    for (const capability of CAPABILITY_MATRIX[step]) granted.add(capability);
    if (step === level) break;
  }
  return CAPABILITY_NAMES.filter(name => granted.has(name));
}
export const can = (level: Level, capability: Capability) => capabilitiesFor(level).includes(capability);
/** The lowest level that has a capability: used to say "this needs CREATOR". */
export function levelNeededFor(capability: Capability): Level | null {
  return LEVELS.find(level => can(level, capability)) ?? null;
}

// ------------------------------------------------------------------ polls

export const POLL_STATUSES = ['DRAFT', 'OPEN', 'CLOSED', 'PUBLISHED', 'ARCHIVED'] as const;
export type PollStatus = typeof POLL_STATUSES[number];
export const RESULTS_VISIBILITY = ['AFTER_VOTE', 'AFTER_CLOSE'] as const;
export type ResultsVisibility = typeof RESULTS_VISIBILITY[number];
export const POLL_OPTION_REF_TYPES = ['FREE', 'DROP', 'PAIR'] as const;
export type PollOptionRefType = typeof POLL_OPTION_REF_TYPES[number];

/** Forward only. */
export const pollTransitions: Record<PollStatus, readonly PollStatus[]> = {
  DRAFT: ['OPEN'], OPEN: ['CLOSED'], CLOSED: ['PUBLISHED'], PUBLISHED: ['ARCHIVED'], ARCHIVED: [],
};
export const canTransitionPoll = (from: PollStatus, to: PollStatus) => pollTransitions[from]?.includes(to) === true;

export const POLL_MIN_OPTIONS = 2;
export const POLL_MAX_OPTIONS = 10;

/** Opening needs at least two options and a close time still in the future. */
export function pollOpenProblem(input: { optionCount: number; closesAt: Date; now: Date }): 'TOO_FEW_OPTIONS' | 'CLOSE_NOT_IN_FUTURE' | null {
  if (input.optionCount < POLL_MIN_OPTIONS) return 'TOO_FEW_OPTIONS';
  if (!(input.closesAt.getTime() > input.now.getTime())) return 'CLOSE_NOT_IN_FUTURE';
  return null;
}

export type VoteWindow = 'NOT_OPEN' | 'NOT_YET_OPEN' | 'OPEN' | 'CLOSED';
/** Where a poll is right now. Status OPEN is necessary but not sufficient: the window decides. */
export function voteWindow(poll: { status: PollStatus; opensAt: Date; closesAt: Date }, now: Date): VoteWindow {
  if (poll.status === 'DRAFT' || poll.status === 'ARCHIVED') return 'NOT_OPEN';
  if (poll.status !== 'OPEN') return 'CLOSED';
  if (now.getTime() < poll.opensAt.getTime()) return 'NOT_YET_OPEN';
  if (now.getTime() >= poll.closesAt.getTime()) return 'CLOSED';
  return 'OPEN';
}
/** What members see: an OPEN poll past its close time reads CLOSED even before the sweep records it. */
export function effectivePollStatus(poll: { status: PollStatus; closesAt: Date }, now: Date): PollStatus {
  return poll.status === 'OPEN' && now.getTime() >= poll.closesAt.getTime() ? 'CLOSED' : poll.status;
}

export type VoteProblem = 'NO_CHOICE' | 'TOO_MANY_CHOICES' | 'DUPLICATE_OPTION' | 'INVALID_OPTION';
export function voteProblem(input: { optionIds: string[]; validOptionIds: ReadonlySet<string>; maxChoices: number }): VoteProblem | null {
  if (input.optionIds.length === 0) return 'NO_CHOICE';
  if (new Set(input.optionIds).size !== input.optionIds.length) return 'DUPLICATE_OPTION';
  if (input.optionIds.some(id => !input.validOptionIds.has(id))) return 'INVALID_OPTION';
  if (input.optionIds.length > input.maxChoices) return 'TOO_MANY_CHOICES';
  return null;
}

/** Members see results after they voted (AFTER_VOTE) or once the poll is closed; AFTER_CLOSE waits for the close. */
export function resultsVisible(poll: { status: PollStatus; closesAt: Date; resultsVisibility: ResultsVisibility }, hasVoted: boolean, now: Date): boolean {
  const status = effectivePollStatus(poll, now);
  if (status === 'CLOSED' || status === 'PUBLISHED' || status === 'ARCHIVED') return true;
  return poll.resultsVisibility === 'AFTER_VOTE' && hasVoted;
}

/** Why a member cannot vote right now, or null when they can. */
export function pollLockedReason(poll: { status: PollStatus; opensAt: Date; closesAt: Date; minLevel: Level }, level: Level, now: Date): 'NOT_YET_OPEN' | 'CLOSED' | 'LEVEL_TOO_LOW' | null {
  const window = voteWindow(poll, now);
  if (window === 'NOT_YET_OPEN') return 'NOT_YET_OPEN';
  if (window !== 'OPEN') return 'CLOSED';
  return meetsLevel(level, poll.minLevel) ? null : 'LEVEL_TOO_LOW';
}

export const sharePercent = (votes: number, voters: number) => (voters > 0 ? Math.round((votes * 100) / voters) : 0);

// ------------------------------------------------------------------ ideas

export const IDEA_KINDS = ['IDEA', 'CREATIVE'] as const;
export type IdeaKind = typeof IDEA_KINDS[number];
export const IDEA_STATUSES = ['SUBMITTED', 'UNDER_REVIEW', 'SHORTLISTED', 'ACCEPTED', 'DECLINED', 'WITHDRAWN'] as const;
export type IdeaStatus = typeof IDEA_STATUSES[number];
export const ideaReviewTransitions: Record<IdeaStatus, readonly IdeaStatus[]> = {
  SUBMITTED: ['UNDER_REVIEW', 'DECLINED'],
  UNDER_REVIEW: ['SHORTLISTED', 'ACCEPTED', 'DECLINED'],
  SHORTLISTED: ['ACCEPTED', 'DECLINED'],
  ACCEPTED: [], DECLINED: [], WITHDRAWN: [],
};
export const canReviewIdea = (from: IdeaStatus, to: IdeaStatus) => ideaReviewTransitions[from]?.includes(to) === true;
export const canWithdrawIdea = (from: IdeaStatus) => from === 'SUBMITTED' || from === 'UNDER_REVIEW' || from === 'SHORTLISTED';

// ------------------------------------------------------------------ events and RSVP

export const EVENT_KINDS = ['PHOTO_WALK', 'WORKSHOP', 'RUN', 'LISTENING', 'MUSIC', 'STYLING_CHALLENGE', 'OTHER'] as const;
export type EventKind = typeof EVENT_KINDS[number];
export const EVENT_STATUSES = ['DRAFT', 'PUBLISHED', 'CANCELLED', 'COMPLETED'] as const;
export type EventStatus = typeof EVENT_STATUSES[number];
export const eventTransitions: Record<EventStatus, readonly EventStatus[]> = {
  DRAFT: ['PUBLISHED', 'CANCELLED'], PUBLISHED: ['COMPLETED', 'CANCELLED'], CANCELLED: [], COMPLETED: [],
};
export const canTransitionEvent = (from: EventStatus, to: EventStatus) => eventTransitions[from]?.includes(to) === true;

export const RSVP_STATUSES = ['GOING', 'WAITLIST', 'CANCELLED', 'ATTENDED', 'NO_SHOW'] as const;
export type RsvpStatus = typeof RSVP_STATUSES[number];
export const MAX_GUESTS = 1;

/** A going party takes one seat for the member plus one per guest. Waitlisted and cancelled parties take none. */
export const seatsFor = (rsvp: { status: RsvpStatus; guests: number }) => (rsvp.status === 'GOING' || rsvp.status === 'ATTENDED' ? 1 + rsvp.guests : 0);

/** A new request for `seats` seats: GOING when it fits (or capacity is unlimited), else WAITLIST. */
export function rsvpDecision(input: { capacity: number | null; seatsTaken: number; seats: number }): 'GOING' | 'WAITLIST' {
  return input.capacity === null || input.seatsTaken + input.seats <= input.capacity ? 'GOING' : 'WAITLIST';
}

/**
 * Which waitlisted parties to promote, in queue order. A party that no longer fits is skipped (a smaller party behind
 * it may take the seat), but the queue order among those that fit is never changed.
 */
export function promotableWaitlist<T extends { id: number | string; seats: number; queuedAt: Date }>(capacity: number | null, seatsTaken: number, waitlist: readonly T[]): T[] {
  const promoted: T[] = [];
  let taken = seatsTaken;
  for (const party of [...waitlist].sort((a, b) => a.queuedAt.getTime() - b.queuedAt.getTime() || Number(a.id) - Number(b.id))) {
    if (capacity === null || taken + party.seats <= capacity) { promoted.push(party); taken += party.seats; }
  }
  return promoted;
}

/** 1-based place in the queue for a waitlisted party. */
export function waitlistPosition(waitlist: readonly { id: number | string; queuedAt: Date }[], id: number | string): number | null {
  const ordered = [...waitlist].sort((a, b) => a.queuedAt.getTime() - b.queuedAt.getTime() || Number(a.id) - Number(b.id));
  const index = ordered.findIndex(entry => String(entry.id) === String(id));
  return index < 0 ? null : index + 1;
}

export type RsvpRequest = 'GOING' | 'CANCELLED';
export function rsvpRequestProblem(input: { status: unknown; guests: unknown }): 'INVALID_INPUT' | null {
  if (input.status !== 'GOING' && input.status !== 'CANCELLED') return 'INVALID_INPUT';
  if (input.guests !== undefined && input.guests !== null && (!Number.isInteger(input.guests) || (input.guests as number) < 0 || (input.guests as number) > MAX_GUESTS)) return 'INVALID_INPUT';
  return null;
}
export const canMarkAttendance = (status: RsvpStatus) => status === 'GOING' || status === 'ATTENDED' || status === 'NO_SHOW';

// ------------------------------------------------------------------ challenges

export const CHALLENGE_VOTES_PER_MEMBER = 3;
export const CHALLENGE_ENTRIES_PER_MEMBER = 3;
export type ChallengeWinner = 'angels' | 'demons' | 'tie';
export function challengeWinner(votes: { angels: number; demons: number }): ChallengeWinner {
  return votes.angels === votes.demons ? 'tie' : votes.angels > votes.demons ? 'angels' : 'demons';
}
export const votesRemaining = (used: number) => Math.max(0, CHALLENGE_VOTES_PER_MEMBER - used);

// ------------------------------------------------------------------ fits, threads and comments

export const FIT_STATUSES = ['PENDING_REVIEW', 'APPROVED', 'REJECTED', 'REMOVED', 'WITHDRAWN'] as const;
export type FitStatus = typeof FIT_STATUSES[number];
export const FIT_DECISIONS = ['APPROVE', 'REJECT', 'REMOVE'] as const;
export type FitDecision = typeof FIT_DECISIONS[number];
/** Pre-moderation: nothing is visible to others until approved. */
export const fitModerationTransitions: Record<FitStatus, readonly FitStatus[]> = {
  PENDING_REVIEW: ['APPROVED', 'REJECTED'], APPROVED: ['REMOVED'], REJECTED: [], REMOVED: [], WITHDRAWN: [],
};
export function fitDecisionTarget(decision: FitDecision): FitStatus {
  return decision === 'APPROVE' ? 'APPROVED' : decision === 'REJECT' ? 'REJECTED' : 'REMOVED';
}
export const canModerateFit = (from: FitStatus, to: FitStatus) => fitModerationTransitions[from]?.includes(to) === true;
export const canWithdrawFit = (from: FitStatus) => from === 'PENDING_REVIEW' || from === 'APPROVED';
/** Only approved fits are shown to other members. */
export const fitVisibleToOthers = (status: FitStatus) => status === 'APPROVED';

export const THREAD_CATEGORIES = ['GENERAL', 'STYLING', 'DROPS', 'EVENTS', 'CITY'] as const;
export type ThreadCategory = typeof THREAD_CATEGORIES[number];
export const THREAD_STATUSES = ['OPEN', 'LOCKED', 'HIDDEN', 'REMOVED'] as const;
export type ThreadStatus = typeof THREAD_STATUSES[number];
export const THREAD_ACTIONS = ['HIDE', 'RESTORE', 'LOCK', 'UNLOCK', 'PIN', 'UNPIN', 'REMOVE'] as const;
export type ThreadAction = typeof THREAD_ACTIONS[number];
/** The status a thread action leads to, or null when the action does not apply (pin/unpin never change status). */
export function threadActionTarget(from: ThreadStatus, action: ThreadAction): ThreadStatus | 'SAME' | null {
  if (from === 'REMOVED') return null;
  switch (action) {
    case 'HIDE': return from === 'HIDDEN' ? null : 'HIDDEN';
    case 'RESTORE': return from === 'HIDDEN' ? 'OPEN' : null;
    case 'LOCK': return from === 'OPEN' ? 'LOCKED' : null;
    case 'UNLOCK': return from === 'LOCKED' ? 'OPEN' : null;
    case 'REMOVE': return 'REMOVED';
    case 'PIN': case 'UNPIN': return 'SAME';
    default: return null;
  }
}
export const threadAcceptsComments = (status: ThreadStatus) => status === 'OPEN';
export const threadVisibleToMembers = (status: ThreadStatus) => status === 'OPEN' || status === 'LOCKED';

export const COMMENT_STATUSES = ['VISIBLE', 'HIDDEN', 'REMOVED', 'DELETED'] as const;
export type CommentStatus = typeof COMMENT_STATUSES[number];
export const COMMENT_ACTIONS = ['HIDE', 'RESTORE', 'REMOVE'] as const;
export type CommentAction = typeof COMMENT_ACTIONS[number];
export function commentActionTarget(from: CommentStatus, action: CommentAction): CommentStatus | null {
  if (from === 'REMOVED' || from === 'DELETED') return null;
  switch (action) {
    case 'HIDE': return from === 'VISIBLE' ? 'HIDDEN' : null;
    case 'RESTORE': return from === 'HIDDEN' ? 'VISIBLE' : null;
    case 'REMOVE': return 'REMOVED';
    default: return null;
  }
}
export const COMMENT_EDIT_WINDOW_MS = 15 * 60_000;
export const commentEditable = (createdAt: Date, now: Date) => now.getTime() - createdAt.getTime() <= COMMENT_EDIT_WINDOW_MS;
/** A reply may only attach to a top-level comment: one reply level. */
export const replyDepthAllowed = (parent: { parentId: number | string | null }) => parent.parentId === null || parent.parentId === undefined;

export const REPORT_TARGETS = ['FIT', 'THREAD', 'COMMENT', 'MEMBER'] as const;
export type ReportTarget = typeof REPORT_TARGETS[number];
export const REPORT_REASONS = ['SPAM', 'HARASSMENT', 'HATE', 'SEXUAL', 'VIOLENCE', 'PRIVACY', 'IMPERSONATION', 'OTHER'] as const;
export type ReportReason = typeof REPORT_REASONS[number];
export const REPORT_STATUSES = ['OPEN', 'ACTIONED', 'DISMISSED'] as const;
export type ReportStatus = typeof REPORT_STATUSES[number];

/** Threads and comments are hidden automatically once this many DISTINCT members have an open report on them. */
export const AUTO_HIDE_THRESHOLD = 3;
export const shouldAutoHide = (distinctOpenReporters: number) => distinctOpenReporters >= AUTO_HIDE_THRESHOLD;
export const autoHidable = (target: ReportTarget) => target === 'THREAD' || target === 'COMMENT';

// ------------------------------------------------------------------ text limits (code points)

export const LIMITS = {
  displayName: { min: 2, max: 30 }, bio: { max: 280 }, city: { max: 60 },
  ideaTitle: { min: 3, max: 120 }, ideaBody: { min: 10, max: 2000 },
  caption: { max: 500 }, productSlug: { max: 120 }, pairSlug: { max: 64 },
  threadTitle: { min: 3, max: 140 }, threadBody: { min: 5, max: 4000 },
  comment: { min: 1, max: 2000 }, reportDetail: { max: 500 },
  pollTitle: { min: 3, max: 120 }, pollDescription: { max: 1000 }, pollOption: { min: 1, max: 80 },
  eventTitle: { min: 3, max: 120 }, eventDescription: { max: 4000 }, venueDetails: { max: 500 },
  staffNote: { max: 500 }, reason: { min: 5, max: 300 },
} as const;

/** A slug shape used for opaque references: lowercase words joined by single hyphens. */
export const isSlug = (value: unknown, max = 64): value is string => typeof value === 'string' && value.length >= 1 && value.length <= max && /^[a-z0-9]+(-[a-z0-9]+)*$/.test(value);

/** "Next Drop: Identity!" becomes "next-drop-identity". Empty when nothing usable is left. */
export function slugify(value: string, max = 48): string {
  return value.normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, max).replace(/-+$/g, '');
}
