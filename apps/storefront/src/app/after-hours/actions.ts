'use server';
import { redirect } from 'next/navigation';
import { revalidatePath } from 'next/cache';
import { request } from '@/lib/commerce';
import { email as emailField, field, password as passwordField } from '@/lib/customer-validation';
import {
  documents, enforceGate, getInvitation, mutate,
  type AhCommunity, type AhFitResult, type AhIdeaResult, type AhPollResult, type AhRsvpResult, type AhThreadResult, type Payload,
} from '@/lib/after-hours';
import {
  LIMITS, friendlyMessage, idValue, isCategory, isReportReason, isReportTarget, isSide, lengthProblem, safeNext, slugValue, validMediaId,
  type ActionState, type MessageScope, type ReactState,
} from '@/lib/community';

/**
 * Server actions for After Hours. Every one returns an `ActionState` with wording written for members (never the API's own
 * text, except the "names the field" messages it documents), hands back what was typed when something is wrong, and
 * turns a gate code (signed out, not a member, paused) into a redirect with an explanation.
 */

const UNAVAILABLE = friendlyMessage('UNAVAILABLE');
const stamp = () => Date.now();

function text(form: FormData, name: string): string {
  const value = form.get(name);
  return typeof value === 'string' ? value.replace(/\r\n/g, '\n').trim() : '';
}
function typed(form: FormData, names: readonly string[]): Record<string, string> {
  const fields: Record<string, string> = {};
  for (const name of names) { const value = form.get(name); if (typeof value === 'string') fields[name] = value.slice(0, 4100); }
  return fields;
}
function refuse(message: string, fields?: Record<string, string>, code?: string): ActionState { return { ok: false, message, fields, code, stamp: stamp() }; }
function done(message: string): ActionState { return { ok: true, message, stamp: stamp() }; }
function refresh() { revalidatePath('/after-hours', 'layout'); }

/** Turns a refused or failed payload into the form's message. Gate codes redirect before this is reached. */
function refusal(result: Payload, scope: MessageScope, fields?: Record<string, string>, minLevel?: string | null): ActionState {
  return refuse(friendlyMessage(result.code, scope, { apiMessage: result.message, minLevel }), fields, result.code);
}

// ------------------------------------------------------------------ signing in and joining

/** Signs in from the join step and returns to an After Hours page (never to an address on another site). */
export async function signInAction(_previous: ActionState, form: FormData): Promise<ActionState> {
  const next = safeNext(form.get('next'), '/after-hours/home');
  let failure: ActionState | null = null;
  try {
    const username = emailField(form), password = passwordField(form, 'password', false);
    const data = await request<{ login: { __typename: string; errorCode?: string } }>(
      'mutation AhSignIn($username: String!, $password: String!) { login(username: $username, password: $password) { __typename ... on CurrentUser { id } ... on ErrorResult { errorCode message } } }',
      { username, password }, { session: true, writeSession: true });
    const code = data.login.errorCode;
    if (code === 'NOT_VERIFIED_ERROR') failure = refuse('Please verify your email address first: open the link we sent when your account was created.', { emailAddress: username });
    else if (code) failure = refuse('That email address and password do not match. Please try again.', { emailAddress: username });
  } catch (error) {
    failure = refuse(error instanceof Error && /email|password/i.test(error.message) && error.message.length < 120 ? error.message : 'We could not sign you in just now. Please wait a moment and try again.');
  }
  if (failure) return failure;
  revalidatePath('/after-hours', 'layout');
  redirect(next);
}

/** A guest's invitation: register the account with the order's own email and names (never from form fields); the password is set from the emailed link. */
export async function claimAction(_previous: ActionState, form: FormData): Promise<ActionState> {
  try {
    const token = field(form, 'token', 400);
    const found = await getInvitation(token);
    const invitation = found.ok && 'invitation' in found ? found.invitation : null;
    if (!invitation) return refuse(found.code === 'RATE_LIMITED' ? friendlyMessage('RATE_LIMITED') : friendlyMessage('INVALID_OR_EXPIRED', 'invite'));
    if (!invitation.accountRequired || !invitation.claim) return refuse('This place is already claimed. Sign in to step inside.');
    const data = await request<{ registerCustomerAccount: { __typename: string; errorCode?: string } }>(
      'mutation AhClaim($input: RegisterCustomerInput!) { registerCustomerAccount(input: $input) { __typename ... on Success { success } ... on ErrorResult { errorCode message } } }',
      { input: { emailAddress: invitation.claim.emailAddress, firstName: invitation.claim.firstName, lastName: invitation.claim.lastName } }, { session: true });
    if (data.registerCustomerAccount.errorCode) return refuse('We could not start your account just now. Please try again in a moment.');
    return done(`Check ${invitation.emailMasked}: we have sent a link to choose your password. Once it is set, come back and sign in to step inside.`);
  } catch { return refuse(UNAVAILABLE); }
}

/** Records that the member read the Code of Conduct, then opens the community. */
export async function acceptConductAction(_previous: ActionState, form: FormData): Promise<ActionState> {
  if (form.get('agree') !== 'on') return refuse('Please confirm that you have read the Code of Conduct to continue.');
  const result = await mutate<AhCommunity>('ahAcceptConduct', documents.acceptConduct);
  enforceGate(result);
  if (!result.ok) return refusal(result, 'conduct');
  refresh();
  redirect('/after-hours/home');
}

// ------------------------------------------------------------------ polls

export async function castVoteAction(_previous: ActionState, form: FormData): Promise<ActionState> {
  const pollId = idValue(form.get('pollId'));
  const optionIds = form.getAll('optionId').map(idValue).filter((id): id is string => !!id);
  if (!pollId) return refuse(friendlyMessage('NOT_FOUND'));
  if (optionIds.length === 0) return refuse(friendlyMessage('NO_CHOICE', 'vote'));
  const result = await mutate<AhPollResult>('ahCastVote', documents.castVote, { pollId, optionIds });
  enforceGate(result);
  if (!result.ok) return refusal(result, 'vote', undefined, 'poll' in result ? result.poll?.minLevel : null);
  refresh();
  return done('Your vote is in. You can change it for as long as the poll is open.');
}

// ------------------------------------------------------------------ ideas

const IDEA_FIELDS = ['kind', 'title', 'body'] as const;

export async function submitIdeaAction(_previous: ActionState, form: FormData): Promise<ActionState> {
  const fields = typed(form, IDEA_FIELDS);
  const kind = text(form, 'kind') === 'CREATIVE' ? 'CREATIVE' : 'IDEA';
  const title = text(form, 'title'), body = text(form, 'body');
  const mediaRaw = text(form, 'mediaId');
  const problem = lengthProblem(title, LIMITS.ideaTitle.min, LIMITS.ideaTitle.max, 'the title') ?? lengthProblem(body, LIMITS.ideaBody.min, LIMITS.ideaBody.max, 'the description');
  if (problem) return refuse(problem, fields);
  if (mediaRaw && !validMediaId(mediaRaw)) return refuse(friendlyMessage('MEDIA_NOT_FOUND', 'idea'), fields);
  const result = await mutate<AhIdeaResult>('ahSubmitIdea', documents.submitIdea, { input: { kind, title, body, mediaId: mediaRaw || null } });
  enforceGate(result);
  if (!result.ok) return refusal(result, 'idea', fields);
  refresh();
  return done('Thank you. Your idea has reached the team. You can follow what happens to it below.');
}

export async function withdrawIdeaAction(_previous: ActionState, form: FormData): Promise<ActionState> {
  const id = idValue(form.get('id'));
  if (!id) return refuse(friendlyMessage('NOT_FOUND'));
  const result = await mutate<AhIdeaResult>('ahWithdrawIdea', documents.withdrawIdea, { id });
  enforceGate(result);
  if (!result.ok) return refusal(result, 'idea');
  refresh();
  return done('Your idea has been withdrawn.');
}

// ------------------------------------------------------------------ events

export async function rsvpAction(_previous: ActionState, form: FormData): Promise<ActionState> {
  const eventId = idValue(form.get('eventId'));
  const status = text(form, 'status') === 'CANCELLED' ? 'CANCELLED' : 'GOING';
  const sideRaw = text(form, 'side');
  const guests = text(form, 'guests') === '1' ? 1 : 0;
  if (!eventId) return refuse(friendlyMessage('NOT_FOUND'));
  if (sideRaw && !isSide(sideRaw)) return refuse(friendlyMessage('INVALID_INPUT', 'rsvp'));
  const result = await mutate<AhRsvpResult>('ahRsvp', documents.rsvp, { eventId, status, side: status === 'GOING' && sideRaw ? sideRaw : null, guests: status === 'GOING' ? guests : 0 });
  enforceGate(result);
  if (!result.ok) return refusal(result, 'rsvp', undefined, 'event' in result ? result.event?.minLevel : null);
  refresh();
  if (status === 'CANCELLED') return done('Your RSVP is cancelled. You can change your mind any time before it starts.');
  if (result.code === 'WAITLISTED' || ('rsvp' in result && result.rsvp?.status === 'WAITLIST')) return done('This event is full, so you are on the waitlist. If a place opens up you will be moved into it automatically: check back here.');
  return done('You are going. See you there.');
}

// ------------------------------------------------------------------ fits

const FIT_FIELDS = ['caption', 'productSlug', 'side', 'eventId'] as const;

export async function submitFitAction(_previous: ActionState, form: FormData): Promise<ActionState> {
  const fields = typed(form, FIT_FIELDS);
  const mediaId = text(form, 'mediaId');
  const caption = text(form, 'caption');
  const productRaw = text(form, 'productSlug'), sideRaw = text(form, 'side'), eventRaw = text(form, 'eventId');
  if (!validMediaId(mediaId)) return refuse(friendlyMessage('MEDIA_NOT_FOUND', 'fit'), fields);
  const problem = lengthProblem(caption, 0, LIMITS.caption.max, 'the caption');
  if (problem) return refuse(problem, fields);
  if (productRaw && !slugValue(productRaw)) return refuse(friendlyMessage('UNKNOWN_PRODUCT', 'fit'), fields);
  if (sideRaw && !isSide(sideRaw)) return refuse(friendlyMessage('INVALID_INPUT', 'fit'), fields);
  if (eventRaw && !idValue(eventRaw)) return refuse(friendlyMessage('EVENT_NOT_OPEN', 'fit'), fields);
  const input = { mediaId, caption: caption || null, productSlug: productRaw || null, side: sideRaw || null, eventId: eventRaw || null, consentToFeature: form.get('consentToFeature') === 'on' };
  const result = await mutate<AhFitResult>('ahSubmitFit', documents.submitFit, { input });
  enforceGate(result);
  if (!result.ok) return { ...refusal(result, 'fit', fields), code: result.code };
  refresh();
  return done('Thank you. Your photo is waiting for review: only you can see it until our team has approved it.');
}

export async function withdrawFitAction(_previous: ActionState, form: FormData): Promise<ActionState> {
  const id = idValue(form.get('id'));
  if (!id) return refuse(friendlyMessage('NOT_FOUND'));
  const result = await mutate<AhFitResult>('ahWithdrawFit', documents.withdrawFit, { id });
  enforceGate(result);
  if (!result.ok) return refusal(result, 'fit');
  refresh();
  return done('Your fit has been taken down.');
}

/** Toggles a reaction (a vote on a challenge entry). Returns the new count so the button settles at once. */
export async function reactToFitAction(_previous: ReactState, form: FormData): Promise<ReactState> {
  const fitId = idValue(form.get('fitId'));
  const on = form.get('on') === 'true';
  if (!fitId) return { ...refuse(friendlyMessage('NOT_FOUND')) };
  const result = await mutate<AhFitResult>('ahReactToFit', documents.reactToFit, { fitId, on });
  enforceGate(result);
  if (!result.ok) return { ...refusal(result, 'react') };
  const fit = 'fit' in result ? result.fit : null;
  return { ok: true, message: '', count: fit?.reactionCount, reacted: fit?.reactedByMe, votesRemaining: 'votesRemaining' in result ? result.votesRemaining : null, stamp: stamp() };
}

// ------------------------------------------------------------------ discussions

const THREAD_FIELDS = ['category', 'city', 'title', 'body'] as const;

export async function createThreadAction(_previous: ActionState, form: FormData): Promise<ActionState> {
  const fields = typed(form, THREAD_FIELDS);
  const category = text(form, 'category'), city = text(form, 'city'), title = text(form, 'title'), body = text(form, 'body');
  if (!isCategory(category)) return refuse('Choose a category for your thread.', fields);
  if (category === 'CITY' && !city) return refuse('Name the city for a city thread.', fields);
  const problem = lengthProblem(title, LIMITS.threadTitle.min, LIMITS.threadTitle.max, 'the title') ?? lengthProblem(body, LIMITS.threadBody.min, LIMITS.threadBody.max, 'your message') ?? lengthProblem(city, 0, LIMITS.city.max, 'the city');
  if (problem) return refuse(problem, fields);
  const result = await mutate<AhThreadResult>('ahCreateThread', documents.createThread, { input: { category, city: category === 'CITY' ? city : null, title, body } });
  enforceGate(result);
  if (!result.ok) return refusal(result, 'thread', fields);
  const id = 'thread' in result ? idValue(result.thread?.id) : null;
  refresh();
  if (id) redirect(`/after-hours/discuss/${id}`);
  return done('Your thread is live.');
}

export async function postCommentAction(_previous: ActionState, form: FormData): Promise<ActionState> {
  const fields = typed(form, ['body']);
  const threadId = idValue(form.get('threadId'));
  const parentRaw = text(form, 'parentId');
  const body = text(form, 'body');
  if (!threadId) return refuse(friendlyMessage('NOT_FOUND'), fields);
  if (parentRaw && !idValue(parentRaw)) return refuse(friendlyMessage('NOT_FOUND'), fields);
  const problem = lengthProblem(body, LIMITS.comment.min, LIMITS.comment.max, 'your reply');
  if (problem) return refuse(problem, fields);
  const result = await mutate<Payload & { comment: { id: string } | null }>('ahPostComment', documents.postComment, { threadId, parentId: parentRaw || null, body });
  enforceGate(result);
  if (!result.ok) return refusal(result, 'comment', fields);
  refresh();
  return done('Posted.');
}

export async function editCommentAction(_previous: ActionState, form: FormData): Promise<ActionState> {
  const fields = typed(form, ['body']);
  const id = idValue(form.get('id'));
  const body = text(form, 'body');
  if (!id) return refuse(friendlyMessage('NOT_FOUND'), fields);
  const problem = lengthProblem(body, LIMITS.comment.min, LIMITS.comment.max, 'your comment');
  if (problem) return refuse(problem, fields);
  const result = await mutate<Payload>('ahEditComment', documents.editComment, { id, body });
  enforceGate(result);
  if (!result.ok) return refusal(result, 'comment', fields);
  refresh();
  return done('Saved.');
}

export async function deleteCommentAction(_previous: ActionState, form: FormData): Promise<ActionState> {
  const id = idValue(form.get('id'));
  if (!id) return refuse(friendlyMessage('NOT_FOUND'));
  const result = await mutate<Payload>('ahDeleteComment', documents.deleteComment, { id });
  enforceGate(result);
  if (!result.ok) return refusal(result, 'comment');
  refresh();
  return done('Deleted.');
}

// ------------------------------------------------------------------ reports

export async function reportAction(_previous: ActionState, form: FormData): Promise<ActionState> {
  const targetType = text(form, 'targetType'), reason = text(form, 'reason'), detail = text(form, 'detail');
  const targetId = idValue(form.get('targetId'));
  if (!isReportTarget(targetType) || !targetId) return refuse(friendlyMessage('NOT_FOUND'));
  if (!isReportReason(reason)) return refuse('Choose what is wrong so we know where to look.', { reason, detail });
  const problem = lengthProblem(detail, 0, LIMITS.reportDetail.max, 'the note');
  if (problem) return refuse(problem, { reason, detail });
  const result = await mutate<Payload>('ahReport', documents.report, { targetType, targetId, reason, detail: detail || null });
  enforceGate(result);
  if (!result.ok) return refusal(result, 'report', { reason, detail });
  return done('Thank you for telling us. Our team will take a look.');
}

// ------------------------------------------------------------------ profile

const PROFILE_FIELDS = ['displayName', 'side', 'city', 'bio'] as const;

export async function updateProfileAction(_previous: ActionState, form: FormData): Promise<ActionState> {
  const fields = typed(form, PROFILE_FIELDS);
  const displayName = text(form, 'displayName'), side = text(form, 'side'), city = text(form, 'city'), bio = text(form, 'bio');
  const problem = lengthProblem(displayName, LIMITS.displayName.min, LIMITS.displayName.max, 'your display name') ?? lengthProblem(city, 0, LIMITS.city.max, 'the city') ?? lengthProblem(bio, 0, LIMITS.bio.max, 'your bio');
  if (problem) return refuse(problem, { ...fields, notifyReplies: form.get('notifyReplies') === 'on' ? 'on' : '' });
  if (side && !isSide(side)) return refuse(friendlyMessage('INVALID_INPUT', 'profile'), fields);
  const input = { displayName, side, city, bio, notifyReplies: form.get('notifyReplies') === 'on' };
  const result = await mutate<AhCommunity>('ahUpdateProfile', documents.updateProfile, { input });
  enforceGate(result);
  if (!result.ok) return refusal(result, 'profile', { ...fields, notifyReplies: input.notifyReplies ? 'on' : '' });
  refresh();
  return done('Your profile is saved.');
}
