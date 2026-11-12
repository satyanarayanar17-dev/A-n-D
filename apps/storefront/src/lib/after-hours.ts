import 'server-only';
import { cache } from 'react';
import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { request } from './commerce';
import {
  gateReasonFor, type AhCommentsResult, type AhCommunity, type AhEventsResult, type AhFitResult, type AhFitsResult, type AhIdeaResult, type AhIdeasResult,
  type AhInvitationResult, type AhLeaderboardResult, type AhMember, type AhPollResult, type AhPollsResult, type AhRsvpResult, type AhTeaserResult,
  type AhThreadResult, type AhThreadsResult, type GateReason, type Payload, type Unavailable,
} from './community';

export * from './community';

/**
 * After Hours, server side: the typed GraphQL documents for every operation the storefront uses (contract:
 * docs/development/after-hours-api.md) and the loaders the pages call. Every operation answers `{ ok, code, message, … }`
 * with HTTP 200, so a thrown error here means the service is down, never "the visitor did something wrong".
 * The member's identity is the signed-in account session that `request()` forwards from the HttpOnly cookie.
 */

const UNAVAILABLE: Unavailable = { ok: false, code: 'UNAVAILABLE', message: 'After Hours is unavailable right now.' };

// ------------------------------------------------------------------ the API origin and the member's token (route handlers)

const secure = process.env.NODE_ENV === 'production';

/** The commerce API origin (no path): where the REST media routes live. */
export function apiOrigin(): string {
  const endpoint = process.env.COMMERCE_API_URL || 'http://127.0.0.1:3001/shop-api';
  return new URL(endpoint).origin;
}

/** The signed-in account's bearer token, from the same HttpOnly cookie `request()` reads. Never sent to the browser. */
export async function sessionToken(): Promise<string | null> {
  const value = (await cookies()).get(secure ? '__Host-ad-cart' : 'ad-cart')?.value;
  return value && value.length < 2000 ? value : null;
}

// ------------------------------------------------------------------ field lists

const memberFields = 'id displayName level status side city bio notifyReplies conductAccepted joinedAt capabilities';
const pollFields = 'id slug title description status opensAt closesAt minLevel maxChoices resultsVisibility resultsVisible totalVoters canVote lockedReason myOptionIds options { id position label refType refSlug votes sharePercent }';
const eventFields = 'id slug title description kind status startsAt endsAt city capacity minLevel isChallenge host { memberId displayName } seatsTaken seatsLeft waitlistCount canRsvp lockedReason venueDetails challengeClosed myRsvp { id status side guests queuedAt waitlistPosition }';
const fitFields = 'id caption productSlug pairSlug side eventId consentToFeature imageUrl thumbUrl memberName reactionCount reactedByMe mine createdAt';
const ideaFields = 'id kind title body status staffNote mediaId mediaUrl createdAt updatedAt';
const threadFields = 'id category city title body status pinned authorName mine commentCount lastPostAt createdAt';
const commentFields = 'id threadId parentId authorName body status mine canEdit editedAt createdAt';
const head = 'ok code message';

// ------------------------------------------------------------------ the documents

export const documents = {
  myCommunity: `query AhMyCommunity { ahMyCommunity { ${head} eligible member { ${memberFields} } } }`,
  teaser: `query AhPublicTeaser { ahPublicTeaser { ${head} teaser { memberCount openPolls { title closesAt optionCount } upcomingEvents { slug title kind startsAt city isChallenge } } } }`,
  invitation: `query AhInvitation($token: String!) { ahInvitation(token: $token) { ${head} invitation { status accountRequired emailMasked displayName expiresAt claim { emailAddress firstName lastName } } } }`,
  polls: `query AhPolls { ahPolls { ${head} polls { ${pollFields} } } }`,
  events: `query AhEvents($scope: String) { ahEvents(scope: $scope) { ${head} events { ${eventFields} } } }`,
  leaderboard: `query AhLeaderboard($eventId: ID!) { ahLeaderboard(eventId: $eventId) { ${head} leaderboard { eventId eventTitle closed winner closedAt angels { entries votes rsvps attendees } demons { entries votes rsvps attendees } } } }`,
  fits: `query AhFits($side: String, $eventId: ID, $take: Int, $skip: Int) { ahFits(side: $side, eventId: $eventId, take: $take, skip: $skip) { ${head} total fits { ${fitFields} } } }`,
  myFits: `query AhMyFits { ahMyFits { ${head} total fits { ${fitFields} status moderationNote } } }`,
  myIdeas: `query AhMyIdeas { ahMyIdeas { ${head} ideas { ${ideaFields} } } }`,
  threads: `query AhThreads($category: String, $city: String, $take: Int, $skip: Int) { ahThreads(category: $category, city: $city, take: $take, skip: $skip) { ${head} total threads { ${threadFields} } } }`,
  thread: `query AhThread($id: ID!) { ahThread(id: $id) { ${head} thread { ${threadFields} } } }`,
  comments: `query AhComments($threadId: ID!, $take: Int, $skip: Int) { ahComments(threadId: $threadId, take: $take, skip: $skip) { ${head} total comments { ${commentFields} } } }`,

  updateProfile: `mutation AhProfile($input: AhProfileInput!) { ahUpdateProfile(input: $input) { ${head} eligible member { ${memberFields} } } }`,
  acceptConduct: `mutation AhConduct { ahAcceptConduct { ${head} eligible member { ${memberFields} } } }`,
  castVote: `mutation AhVote($pollId: ID!, $optionIds: [ID!]!) { ahCastVote(pollId: $pollId, optionIds: $optionIds) { ${head} poll { ${pollFields} } } }`,
  submitIdea: `mutation AhIdea($input: AhIdeaInput!) { ahSubmitIdea(input: $input) { ${head} idea { id status } } }`,
  withdrawIdea: `mutation AhWithdrawIdea($id: ID!) { ahWithdrawIdea(id: $id) { ${head} idea { id status } } }`,
  rsvp: `mutation AhRsvp($eventId: ID!, $status: String!, $side: String, $guests: Int) { ahRsvp(eventId: $eventId, status: $status, side: $side, guests: $guests) { ${head} rsvp { id status side guests waitlistPosition } event { ${eventFields} } } }`,
  submitFit: `mutation AhFit($input: AhFitInput!) { ahSubmitFit(input: $input) { ${head} fit { id status } } }`,
  withdrawFit: `mutation AhWithdrawFit($id: ID!) { ahWithdrawFit(id: $id) { ${head} fit { id status } } }`,
  reactToFit: `mutation AhReact($fitId: ID!, $on: Boolean!) { ahReactToFit(fitId: $fitId, on: $on) { ${head} votesRemaining fit { id reactionCount reactedByMe } } }`,
  createThread: `mutation AhThreadNew($input: AhThreadInput!) { ahCreateThread(input: $input) { ${head} thread { id } } }`,
  postComment: `mutation AhComment($threadId: ID!, $parentId: ID, $body: String!) { ahPostComment(threadId: $threadId, parentId: $parentId, body: $body) { ${head} comment { id } } }`,
  editComment: `mutation AhEditComment($id: ID!, $body: String!) { ahEditComment(id: $id, body: $body) { ${head} comment { id body editedAt } } }`,
  deleteComment: `mutation AhDeleteComment($id: ID!) { ahDeleteComment(id: $id) { ${head} comment { id status } } }`,
  report: `mutation AhReport($targetType: String!, $targetId: ID!, $reason: String!, $detail: String) { ahReport(targetType: $targetType, targetId: $targetId, reason: $reason, detail: $detail) { ${head} } }`,
} as const;

// ------------------------------------------------------------------ calling the API

/** One query. Anything that goes wrong in transit is "unavailable"; typed payloads (including refusals) come back as they are. */
async function query<T extends Payload>(field: string, document: string, variables: Record<string, unknown> = {}, session = true): Promise<T | Unavailable> {
  try {
    const data = await request<Record<string, T>>(document, variables, { session });
    return data[field] ?? UNAVAILABLE;
  } catch { return UNAVAILABLE; }
}

/** One mutation, as the signed-in member. Server actions only (it may refresh the session cookie). */
export async function mutate<T extends Payload>(field: string, document: string, variables: Record<string, unknown> = {}): Promise<T | Unavailable> {
  try {
    const data = await request<Record<string, T>>(document, variables, { session: true, writeSession: true });
    return data[field] ?? UNAVAILABLE;
  } catch { return UNAVAILABLE; }
}

// ------------------------------------------------------------------ who is asking

export type Community =
  | { kind: 'member'; member: AhMember }
  | { kind: 'gate'; reason: GateReason };

/** Cheap check for "is there a session at all", so a first-time visitor never costs an API call. */
async function hasSession(): Promise<boolean> {
  return (await sessionToken()) !== null;
}

/** The server gate: one `ahMyCommunity` call per request, shared by the layout and the page. */
export const getCommunity = cache(async (): Promise<Community> => {
  if (!(await hasSession())) return { kind: 'gate', reason: 'signin' };
  const result = await query<AhCommunity>('ahMyCommunity', documents.myCommunity);
  if (result.ok && result.code === 'OK' && 'member' in result && result.member && result.member.status === 'ACTIVE') return { kind: 'member', member: result.member };
  return { kind: 'gate', reason: gateReasonFor(result.code) ?? (result.code === 'OK' ? 'order' : 'offline') };
});

/** Where a gated visitor is sent, with the reason in the address so the page can explain it. */
export function gateHref(reason: GateReason): string {
  return reason === 'signin' ? '/after-hours/join' : `/after-hours?gate=${reason}`;
}

/** For members-only pages: returns the member, or redirects with an explanation. */
export async function requireMember(): Promise<AhMember> {
  const community = await getCommunity();
  if (community.kind === 'member') return community.member;
  redirect(gateHref(community.reason));
}

/** A data call came back with a gate code (the session changed since the gate ran): send the visitor the same way. */
export function enforceGate(result: Payload): void {
  const reason = gateReasonFor(result.code);
  if (reason && reason !== 'offline') redirect(gateHref(reason));
}

// ------------------------------------------------------------------ loaders

export const getTeaser = cache(async (): Promise<AhTeaserResult | Unavailable> => query<AhTeaserResult>('ahPublicTeaser', documents.teaser, {}, false));
export const getInvitation = cache(async (token: string): Promise<AhInvitationResult | Unavailable> => query<AhInvitationResult>('ahInvitation', documents.invitation, { token }, false));
export const getPolls = cache(async (): Promise<AhPollsResult | Unavailable> => query<AhPollsResult>('ahPolls', documents.polls));
export const getEvents = cache(async (scope: 'UPCOMING' | 'PAST' | 'ALL' = 'UPCOMING'): Promise<AhEventsResult | Unavailable> => query<AhEventsResult>('ahEvents', documents.events, { scope }));
export const getLeaderboard = cache(async (eventId: string): Promise<AhLeaderboardResult | Unavailable> => query<AhLeaderboardResult>('ahLeaderboard', documents.leaderboard, { eventId }));
export const getFits = cache(async (side: string | undefined, eventId: string | undefined, take: number, skip: number): Promise<AhFitsResult | Unavailable> =>
  query<AhFitsResult>('ahFits', documents.fits, { side: side ?? null, eventId: eventId ?? null, take, skip }));
export const getMyFits = cache(async (): Promise<AhFitsResult | Unavailable> => query<AhFitsResult>('ahMyFits', documents.myFits));
export const getMyIdeas = cache(async (): Promise<AhIdeasResult | Unavailable> => query<AhIdeasResult>('ahMyIdeas', documents.myIdeas));
export const getThreads = cache(async (category: string | undefined, city: string | undefined, take: number, skip: number): Promise<AhThreadsResult | Unavailable> =>
  query<AhThreadsResult>('ahThreads', documents.threads, { category: category ?? null, city: city ?? null, take, skip }));
export const getThread = cache(async (id: string): Promise<AhThreadResult | Unavailable> => query<AhThreadResult>('ahThread', documents.thread, { id }));
export const getComments = cache(async (threadId: string, take: number, skip: number): Promise<AhCommentsResult | Unavailable> =>
  query<AhCommentsResult>('ahComments', documents.comments, { threadId, take, skip }));

export type { AhFitResult, AhIdeaResult, AhPollResult, AhRsvpResult };
