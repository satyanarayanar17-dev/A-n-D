// Helpers for the After Hours API specs (docs/development/after-hours-api.md). They sit beside helpers.ts and
// checkout-helpers.ts, which they use; nothing here prints a secret.
import { randomUUID } from 'node:crypto';
import { expect } from '@playwright/test';
import sharp from 'sharp';
import { ApiClient, createTestProduct, pay, prepareOrder, verifiedCustomer } from './helpers';
import { sql } from './checkout-helpers';

export const API = 'http://127.0.0.1:3001';
export const short = () => Math.random().toString(36).slice(2, 8);
export const iso = (offsetMs: number) => new Date(Date.now() + offsetMs).toISOString();
export const MINUTE = 60_000;
export const HOUR = 3_600_000;
export const DAY = 86_400_000;

// ------------------------------------------------------------------ documents

export const memberFields = 'id displayName level status side city bio notifyReplies conductAccepted joinedAt capabilities';
export const pollFields = 'id slug title description status opensAt closesAt minLevel maxChoices resultsVisibility resultsVisible totalVoters canVote lockedReason myOptionIds options { id position label refType refSlug votes sharePercent }';
export const eventFields = 'id slug title description kind status startsAt endsAt city capacity minLevel isChallenge host { memberId displayName } seatsTaken seatsLeft waitlistCount canRsvp lockedReason venueDetails challengeClosed challengeResult myRsvp { id status side guests queuedAt waitlistPosition }';
export const fitFields = 'id caption productSlug pairSlug side eventId status consentToFeature imageUrl thumbUrl memberName reactionCount reactedByMe mine moderationNote createdAt';
export const threadFields = 'id category city title body status pinned authorName mine commentCount lastPostAt createdAt';
export const commentFields = 'id threadId parentId authorName body status mine canEdit editedAt createdAt';
export const ideaFields = 'id kind title body status staffNote mediaId mediaUrl createdAt updatedAt';

// ------------------------------------------------------------------ members

export type Member = { client: ApiClient; email: string; id: string; displayName: string; label: string };

export async function ahMe(client: ApiClient) {
  return (await client.query(`{ahMyCommunity{ok code message eligible member{${memberFields}}}}`)).ahMyCommunity as {
    ok: boolean; code: string; message: string; eligible: boolean; member: null | { id: string; displayName: string; level: string; status: string; side: string | null; city: string | null; bio: string | null; notifyReplies: boolean; conductAccepted: boolean; capabilities: string[] };
  };
}

/** A verified account with a paid order, so a member (membership follows the first paid order). */
export async function newMember(admin: ApiClient, variantId: string, label: string): Promise<Member> {
  const customer = await verifiedCustomer(admin, label);
  const order = await prepareOrder(customer.client, variantId);
  const result = await pay(customer.client, order.id, 'success');
  expect(result.success, result.message).toBe(true);
  const me = await ahMe(customer.client);
  expect(me.ok, JSON.stringify(me)).toBe(true);
  return { client: customer.client, email: customer.email, id: me.member!.id, displayName: me.member!.displayName, label };
}

export async function fixtureProduct(admin: ApiClient, stock = 60) {
  const product = await createTestProduct(admin, stock);
  return product;
}

// ------------------------------------------------------------------ staff operations

export type Result = { ok: boolean; code: string; message: string };
export async function adminDo<T = any>(admin: ApiClient, query: string, variables: Record<string, unknown> = {}): Promise<T> {
  return admin.query(query, variables) as Promise<T>;
}

export function pollInput(over: Record<string, unknown> = {}) {
  return {
    title: `Spec poll ${short()}`, description: 'Automated test poll.', opensAt: iso(-MINUTE), closesAt: iso(HOUR), minLevel: 'MEMBER', maxChoices: 1,
    resultsVisibility: 'AFTER_VOTE', options: [{ label: 'Alpha' }, { label: 'Beta' }, { label: 'Gamma' }], ...over,
  };
}
const adminPollFields = 'id slug title status opensAt closesAt minLevel maxChoices resultsVisibility totalVoters options { id position label votes }';
export async function savePoll(admin: ApiClient, over: Record<string, unknown> = {}) {
  const data = await admin.query(`mutation($input:AhPollInput!){ahSavePoll(input:$input){ok code message poll{${adminPollFields}}}}`, { input: pollInput(over) });
  return data.ahSavePoll as Result & { poll: null | { id: string; slug: string; status: string; options: Array<{ id: string; label: string; votes: number }>; totalVoters: number } };
}
export async function setPollStatus(admin: ApiClient, id: string, status: string) {
  const data = await admin.query(`mutation($id:ID!,$status:String!){ahSetPollStatus(id:$id,status:$status){ok code message poll{${adminPollFields}}}}`, { id, status });
  return data.ahSetPollStatus as Result & { poll: null | { id: string; slug: string; status: string; options: Array<{ id: string; label: string; votes: number }>; totalVoters: number } };
}
export async function openPoll(admin: ApiClient, over: Record<string, unknown> = {}) {
  const saved = await savePoll(admin, over);
  expect(saved.ok, JSON.stringify(saved)).toBe(true);
  const opened = await setPollStatus(admin, saved.poll!.id, 'OPEN');
  expect(opened.ok, JSON.stringify(opened)).toBe(true);
  return opened.poll!;
}
export async function castVote(client: ApiClient, pollId: string, optionIds: string[]) {
  const data = await client.query(`mutation($pollId:ID!,$optionIds:[ID!]!){ahCastVote(pollId:$pollId,optionIds:$optionIds){ok code message poll{${pollFields}}}}`, { pollId, optionIds });
  return data.ahCastVote as Result & { poll: null | { id: string; status: string; resultsVisible: boolean; totalVoters: number | null; canVote: boolean; lockedReason: string | null; myOptionIds: string[]; options: Array<{ id: string; votes: number | null; sharePercent: number | null }> } };
}

export function eventInput(over: Record<string, unknown> = {}) {
  return {
    title: `Spec event ${short()}`, description: 'Automated test event.', kind: 'OTHER', startsAt: iso(2 * DAY), endsAt: iso(2 * DAY + 3 * HOUR), city: 'Testville',
    venueDetails: 'Meet at the blue door on Test Street.', capacity: 2, minLevel: 'MEMBER', isChallenge: false, ...over,
  };
}
const adminEventFields = 'id slug title status startsAt endsAt capacity minLevel isChallenge hostMemberId challengeResult seatsTaken going waitlist';
export async function saveEvent(admin: ApiClient, over: Record<string, unknown> = {}) {
  const data = await admin.query(`mutation($input:AhEventInput!){ahSaveEvent(input:$input){ok code message event{${adminEventFields}}}}`, { input: eventInput(over) });
  return data.ahSaveEvent as Result & { event: null | { id: string; slug: string; status: string; capacity: number | null; seatsTaken: number; going: number; waitlist: number; isChallenge: boolean; challengeResult: any } };
}
export async function setEventStatus(admin: ApiClient, id: string, status: string) {
  const data = await admin.query(`mutation($id:ID!,$status:String!){ahSetEventStatus(id:$id,status:$status){ok code message event{${adminEventFields}}}}`, { id, status });
  return data.ahSetEventStatus as Result & { event: null | { id: string; slug: string; status: string } };
}
export async function publishedEvent(admin: ApiClient, over: Record<string, unknown> = {}) {
  const saved = await saveEvent(admin, over);
  expect(saved.ok, JSON.stringify(saved)).toBe(true);
  const published = await setEventStatus(admin, saved.event!.id, 'PUBLISHED');
  expect(published.ok, JSON.stringify(published)).toBe(true);
  return saved.event!;
}
export async function rsvp(client: ApiClient, eventId: string, status: string, extra: { side?: string; guests?: number } = {}) {
  const data = await client.query(`mutation($eventId:ID!,$status:String!,$side:String,$guests:Int){ahRsvp(eventId:$eventId,status:$status,side:$side,guests:$guests){ok code message rsvp{id status side guests waitlistPosition} event{${eventFields}}}}`, { eventId, status, side: extra.side ?? null, guests: extra.guests ?? null });
  return data.ahRsvp as Result & { rsvp: null | { id: string; status: string; side: string | null; guests: number; waitlistPosition: number | null }; event: null | { seatsTaken: number; seatsLeft: number | null; waitlistCount: number; venueDetails: string | null; myRsvp: any } };
}
export async function setLevel(admin: ApiClient, memberId: string, level: string, reason = 'Automated test promotion') {
  const data = await admin.query('mutation($memberId:ID!,$level:String!,$reason:String!){ahSetMemberLevel(memberId:$memberId,level:$level,reason:$reason){ok code message}}', { memberId, level, reason });
  return data.ahSetMemberLevel as Result;
}

// ------------------------------------------------------------------ images and REST

/** A real image. `gps` embeds EXIF with a camera make and GPS coordinates, to prove the pipeline drops them. */
export async function imageFixture(options: { width?: number; height?: number; format?: 'jpeg' | 'png' | 'webp'; gps?: boolean; colour?: string } = {}): Promise<Buffer> {
  let pipeline = sharp({ create: { width: options.width ?? 640, height: options.height ?? 480, channels: 3, background: options.colour ?? '#a83240' } });
  if (options.gps) pipeline = pipeline.withExif({ IFD0: { Make: 'SecretCamera', Software: 'GeoTagger' }, IFD3: { GPSLatitudeRef: 'N', GPSLatitude: '51/1 30/1 0/1', GPSLongitudeRef: 'W', GPSLongitude: '0/1 7/1 30/1' } });
  const format = options.format ?? 'jpeg';
  return (format === 'jpeg' ? pipeline.jpeg() : format === 'png' ? pipeline.png() : pipeline.webp()).toBuffer();
}

export type UploadResult = { status: number; body: any };
export async function upload(token: string | undefined, parts: { file?: { bytes: Buffer; filename?: string; type?: string }; extraFile?: { bytes: Buffer }; purpose?: string | null }): Promise<UploadResult> {
  const form = new FormData();
  if (parts.purpose !== null) form.append('purpose', parts.purpose ?? 'FIT');
  if (parts.file) form.append('file', new Blob([new Uint8Array(parts.file.bytes)], { type: parts.file.type ?? 'application/octet-stream' }), parts.file.filename ?? 'upload.bin');
  if (parts.extraFile) form.append('file', new Blob([new Uint8Array(parts.extraFile.bytes)], { type: 'image/jpeg' }), 'second.jpg');
  const response = await fetch(`${API}/community/uploads`, { method: 'POST', headers: token ? { Authorization: `Bearer ${token}` } : {}, body: form, signal: AbortSignal.timeout(60_000) });
  const text = await response.text();
  let body: any;
  try { body = JSON.parse(text); } catch { body = { raw: text }; }
  return { status: response.status, body };
}
export async function uploadImage(member: { client: ApiClient }, purpose = 'FIT', over: Parameters<typeof imageFixture>[0] = {}) {
  const result = await upload(member.client.token, { file: { bytes: await imageFixture(over), filename: 'fit.jpg', type: 'image/jpeg' }, purpose });
  expect(result.status, JSON.stringify(result.body)).toBe(201);
  return result.body.media.id as string;
}
export async function getMedia(token: string | undefined, id: string, size?: 'thumb') {
  return fetch(`${API}/community/media/${id}${size ? '?size=thumb' : ''}`, { headers: token ? { Authorization: `Bearer ${token}` } : {}, signal: AbortSignal.timeout(30_000) });
}

export async function submitFit(client: ApiClient, input: Record<string, unknown>) {
  const data = await client.query(`mutation($input:AhFitInput!){ahSubmitFit(input:$input){ok code message votesRemaining fit{${fitFields}}}}`, { input: { consentToFeature: false, ...input } });
  return data.ahSubmitFit as Result & { votesRemaining: number | null; fit: null | { id: string; status: string; side: string | null; reactionCount: number; imageUrl: string; thumbUrl: string; memberName: string; mine: boolean; moderationNote: string | null } };
}
export async function approveFit(admin: ApiClient, id: string) {
  const data = await admin.query('mutation($id:ID!){ahModerateFit(id:$id,decision:"APPROVE"){ok code message}}', { id });
  expect(data.ahModerateFit.ok, JSON.stringify(data)).toBe(true);
}

// ------------------------------------------------------------------ discussions

export async function createThread(client: ApiClient, input: Record<string, unknown> = {}) {
  const data = await client.query(`mutation($input:AhThreadInput!){ahCreateThread(input:$input){ok code message thread{${threadFields}}}}`, { input: { category: 'GENERAL', title: `Thread ${short()}`, body: 'A plain test post about styling.', ...input } });
  return data.ahCreateThread as Result & { thread: null | { id: string; status: string; title: string; commentCount: number; authorName: string } };
}
export async function postComment(client: ApiClient, threadId: string, body: string, parentId: string | null = null) {
  const data = await client.query(`mutation($threadId:ID!,$parentId:ID,$body:String!){ahPostComment(threadId:$threadId,parentId:$parentId,body:$body){ok code message comment{${commentFields}}}}`, { threadId, parentId, body });
  return data.ahPostComment as Result & { comment: null | { id: string; parentId: string | null; body: string | null; status: string; canEdit: boolean; mine: boolean } };
}
export async function report(client: ApiClient, targetType: string, targetId: string, reason = 'SPAM', detail: string | null = null) {
  const data = await client.query('mutation($targetType:String!,$targetId:ID!,$reason:String!,$detail:String){ahReport(targetType:$targetType,targetId:$targetId,reason:$reason,detail:$detail){ok code message}}', { targetType, targetId, reason, detail });
  return data.ahReport as Result;
}

export const uniqueTitle = (prefix: string) => `${prefix} ${randomUUID().slice(0, 6).replace(/[0-9]/g, c => 'abcdefghij'[Number(c)])}`;

/**
 * Leaves the shared development community the way the specs found it, as far as the API allows: nothing here can be
 * deleted, so test content is archived, cancelled, removed or withdrawn directly. Members stay (they are real accounts).
 */
export async function cleanupCommunity(memberIds: string[]) {
  const ids = memberIds.map(Number).filter(Number.isInteger);
  await sql(`UPDATE ah_poll SET status = 'ARCHIVED', "updatedAt" = now() WHERE (title LIKE 'Spec poll %' OR title = 'Edited while still a draft') AND status <> 'ARCHIVED'`);
  await sql(`UPDATE ah_event SET status = 'CANCELLED', "updatedAt" = now() WHERE title LIKE 'Spec %' AND status IN ('DRAFT', 'PUBLISHED')`);
  if (!ids.length) return;
  await sql(`UPDATE ah_thread SET status = 'REMOVED', "updatedAt" = now() WHERE "authorId" = ANY($1) AND status <> 'REMOVED'`, [ids]);
  await sql(`UPDATE ah_fit_post SET status = CASE WHEN status = 'APPROVED' THEN 'REMOVED' ELSE 'WITHDRAWN' END, "updatedAt" = now() WHERE "memberId" = ANY($1) AND status IN ('PENDING_REVIEW', 'APPROVED')`, [ids]);
  await sql(`UPDATE ah_idea SET status = 'WITHDRAWN', "updatedAt" = now() WHERE "memberId" = ANY($1) AND status IN ('SUBMITTED', 'UNDER_REVIEW', 'SHORTLISTED')`, [ids]);
  await sql(`UPDATE ah_report SET status = 'DISMISSED', "resolvedAt" = now(), "updatedAt" = now() WHERE "reporterId" = ANY($1) AND status = 'OPEN'`, [ids]);
}
