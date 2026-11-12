import assert from 'node:assert/strict';
import test from 'node:test';
import { existsSync, readFileSync } from 'node:fs';
import {
  ACCEPTED_IMAGE_TYPES, CATEGORY_LABELS, GATE_COPY, LEVELS, MAX_UPLOAD_BYTES, THREAD_CATEGORIES, agoLabel, canEnterChallenge, canWithdrawFit, canWithdrawIdea, capabilityLabels,
  categoryParam, checkImageFile, closesLabel, commentPlaceholder, dayParts, eventLockMessage, fitAlt, fitStatus, formatClock, formatDay, formatMoment, formatRange,
  friendlyMessage, gateReasonFor, groupComments, idValue, ideaStatus, joinState, lengthProblem, levelAtLeast, levelInMessage, levelName, mediaSrc, optionHref, pageNumber,
  parseUploadResponse, pollLockMessage, pollPhase, pollResults, plainName, rsvpPhase, safeApiMessage, safeNext, seatsLabel, selectionProblem, slugValue, validMediaId,
  visitorCta, voteRule, winnerLabel, type AhComment, type AhEvent, type AhPoll, type GateReason, type MessageScope,
} from '../src/lib/community.ts';
import { AFTER_HOURS, CONDUCT_POINTS } from '../src/content/pages/after-hours.ts';
import { findViolations } from '../src/content/copy-rules.ts';
import { facts } from '../src/content/facts.ts';
import { BUILT_PHASE, readyLinks, primaryLinks } from '../src/lib/site-map.ts';

const read = (path: string) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');

const poll = (extra: Partial<AhPoll> = {}): AhPoll => ({
  id: '1', slug: 'demo', title: 'What next?', description: null, status: 'OPEN', opensAt: '2026-12-01T00:00:00Z', closesAt: '2026-12-20T00:00:00Z', minLevel: 'MEMBER', maxChoices: 1,
  resultsVisibility: 'AFTER_VOTE', resultsVisible: false, totalVoters: null, canVote: true, lockedReason: null, myOptionIds: [],
  options: [{ id: 'a', position: 1, label: 'A', refType: 'FREE', refSlug: null, votes: null, sharePercent: null }, { id: 'b', position: 0, label: 'B', refType: 'DROP', refSlug: 'identity', votes: null, sharePercent: null }],
  ...extra,
});
const event = (extra: Partial<AhEvent> = {}): AhEvent => ({
  id: '9', slug: 'meetup', title: 'Meetup', description: null, kind: 'PHOTO_WALK', status: 'PUBLISHED', startsAt: '2026-12-12T13:00:00Z', endsAt: '2026-12-12T15:30:00Z', city: 'Delhi', capacity: 12,
  minLevel: 'MEMBER', isChallenge: false, host: null, seatsTaken: 4, seatsLeft: 8, waitlistCount: 0, canRsvp: true, lockedReason: null, venueDetails: null, challengeClosed: false, myRsvp: null,
  ...extra,
});
const comment = (id: string, parentId: string | null = null, extra: Partial<AhComment> = {}): AhComment => ({
  id, threadId: 't', parentId, authorName: 'Maya L.', body: 'hello', status: 'VISIBLE', mine: false, canEdit: false, editedAt: null, createdAt: '2026-12-01T10:00:00Z', ...extra,
});

// ---------------------------------------------------------------- levels and gates

test('levels are ordered and higher levels include lower ones', () => {
  assert.deepEqual([...LEVELS], ['MEMBER', 'INSIDER', 'CREATOR', 'CITY_HOST']);
  assert.equal(levelName('CITY_HOST'), 'City host');
  assert.equal(levelName('nonsense'), 'Member');
  assert.ok(levelAtLeast('CREATOR', 'INSIDER') && levelAtLeast('CREATOR', 'CREATOR') && !levelAtLeast('MEMBER', 'INSIDER'));
  assert.deepEqual(capabilityLabels(['VOTE', 'SUBMIT_CREATIVE', 'SOMETHING_NEW']).length, 2, 'unknown capabilities are never shown raw');
});

test('every gate code maps to one reason with its own explanation', () => {
  assert.equal(gateReasonFor('SIGN_IN_REQUIRED'), 'signin');
  assert.equal(gateReasonFor('NOT_A_MEMBER'), 'order');
  assert.equal(gateReasonFor('NOT_ELIGIBLE'), 'order');
  assert.equal(gateReasonFor('SUSPENDED'), 'paused');
  assert.equal(gateReasonFor('UNAVAILABLE'), 'offline');
  for (const code of ['OK', 'RATE_LIMITED', 'INVALID_INPUT', 'NOT_FOUND', 'LEVEL_TOO_LOW', 'TEXT_REJECTED']) assert.equal(gateReasonFor(code), null, code);
  for (const reason of ['signin', 'order', 'paused', 'offline'] as GateReason[]) assert.ok(GATE_COPY[reason].title && GATE_COPY[reason].text && GATE_COPY[reason].eyebrow, reason);
});

// ---------------------------------------------------------------- friendly wording for every contract code

const CONTRACT_CODES: Record<MessageScope, string[]> = {
  general: ['SIGN_IN_REQUIRED', 'NOT_A_MEMBER', 'SUSPENDED', 'LEVEL_TOO_LOW', 'RATE_LIMITED', 'INVALID_INPUT', 'TEXT_REJECTED', 'NOT_FOUND', 'UNAVAILABLE'],
  vote: ['POLL_NOT_YET_OPEN', 'POLL_CLOSED', 'LEVEL_TOO_LOW', 'NO_CHOICE', 'TOO_MANY_CHOICES', 'INVALID_OPTION', 'DUPLICATE_OPTION', 'RATE_LIMITED'],
  idea: ['INVALID_INPUT', 'TEXT_REJECTED', 'LEVEL_TOO_LOW', 'MEDIA_NOT_FOUND', 'RATE_LIMITED', 'INVALID_STATE', 'NOT_FOUND'],
  rsvp: ['WAITLISTED', 'EVENT_NOT_OPEN', 'EVENT_STARTED', 'LEVEL_TOO_LOW', 'SIDE_REQUIRED', 'GUESTS_UNAVAILABLE', 'INVALID_INPUT', 'RATE_LIMITED', 'NOT_FOUND'],
  fit: ['INVALID_INPUT', 'TEXT_REJECTED', 'MEDIA_NOT_FOUND', 'UNKNOWN_PRODUCT', 'EVENT_NOT_OPEN', 'NOT_ENTRANT', 'TOO_MANY_ENTRIES', 'RATE_LIMITED', 'INVALID_STATE'],
  react: ['NOT_FOUND', 'OWN_ENTRY', 'NO_VOTES_LEFT', 'CHALLENGE_CLOSED', 'RATE_LIMITED'],
  thread: ['INVALID_INPUT', 'TEXT_REJECTED', 'RATE_LIMITED'],
  comment: ['NOT_FOUND', 'THREAD_LOCKED', 'REPLY_DEPTH', 'INVALID_INPUT', 'TEXT_REJECTED', 'RATE_LIMITED', 'INVALID_STATE', 'EDIT_WINDOW_CLOSED'],
  report: ['INVALID_INPUT', 'NOT_FOUND', 'OWN_CONTENT', 'ALREADY_REPORTED', 'RATE_LIMITED'],
  profile: ['INVALID_INPUT', 'TEXT_REJECTED', 'DISPLAY_NAME_TAKEN', 'DISPLAY_NAME_RESERVED', 'RATE_LIMITED'],
  conduct: ['SIGN_IN_REQUIRED', 'NOT_A_MEMBER', 'SUSPENDED'],
  upload: ['NO_FILE', 'TOO_MANY_FILES', 'INVALID_INPUT', 'UNSUPPORTED_TYPE', 'INVALID_IMAGE', 'NOT_A_MEMBER', 'SUSPENDED', 'LEVEL_TOO_LOW', 'FILE_TOO_LARGE', 'RATE_LIMITED', 'BUSY'],
  invite: ['INVALID_OR_EXPIRED', 'RATE_LIMITED'],
};

test('every code in the contract has friendly wording, and the API text never leaks through', () => {
  const raw = 'RAW_API_TEXT_MUST_NOT_APPEAR';
  for (const [scope, codes] of Object.entries(CONTRACT_CODES) as [MessageScope, string[]][]) {
    for (const code of codes) {
      const fieldCode = ['INVALID_INPUT', 'TEXT_REJECTED'].includes(code); // the two codes whose API message names the field (checked below)
      const message = friendlyMessage(code, scope, fieldCode ? {} : { apiMessage: raw });
      assert.ok(message.length > 8 && message.length < 200, `${scope}/${code}: ${message}`);
      assert.ok(!message.includes(raw), `${scope}/${code} does not echo the API message`);
      assert.ok(!/[A-Z]{3,}_[A-Z_]+/.test(message), `${scope}/${code} shows no code name: ${message}`);
      assert.deepEqual(findViolations(message), [], `${scope}/${code} follows the copy rules`);
    }
  }
});

test('the API message is shown only where the contract says it names the field, and only when it is plain', () => {
  assert.equal(friendlyMessage('INVALID_INPUT', 'idea', { apiMessage: 'The title needs at least 3 characters.' }), 'The title needs at least 3 characters.');
  assert.equal(friendlyMessage('TEXT_REJECTED', 'fit', { apiMessage: 'Remove the link from your caption.' }), 'Remove the link from your caption.');
  assert.equal(friendlyMessage('RATE_LIMITED', 'vote', { apiMessage: 'Custom' }), friendlyMessage('RATE_LIMITED', 'vote'));
  for (const unsafe of ['<script>alert(1)</script>', 'TypeError: x is undefined', 'at Object.run (file.js:12:3)', '{"error":true}', 'x'.repeat(400), 'null', '']) {
    assert.equal(safeApiMessage(unsafe, 'fallback'), 'fallback', unsafe.slice(0, 30));
  }
  assert.equal(friendlyMessage('SOMETHING_NEW', 'general'), 'That could not be done just now. Please try again.');
  assert.equal(friendlyMessage('SOMETHING_NEW', 'general', { fallback: 'Custom fallback.' }), 'Custom fallback.');
});

test('a level problem names the level it needs', () => {
  assert.equal(friendlyMessage('LEVEL_TOO_LOW', 'vote', { minLevel: 'INSIDER' }), 'This is open to Insider level and above.');
  assert.equal(friendlyMessage('LEVEL_TOO_LOW', 'rsvp', { apiMessage: 'This needs CITY_HOST level.' }), 'This is open to City host level and above.');
  assert.equal(friendlyMessage('LEVEL_TOO_LOW', 'general'), 'Your level does not unlock this yet.');
  assert.equal(levelInMessage('Needs Creator level'), 'CREATOR');
  assert.equal(levelInMessage('nothing here'), null);
});

// ---------------------------------------------------------------- dates (India time, deterministic)

test('dates are shown in India time with a fixed format, so the server and the browser always agree', () => {
  assert.equal(formatDay('2026-12-12T13:00:00Z'), 'Sat 12 Dec 2026');
  assert.equal(formatDay('2026-12-12T13:00:00Z', false), 'Sat 12 Dec');
  assert.equal(formatClock('2026-12-12T13:00:00Z'), '18:30');
  assert.equal(formatClock('2026-12-12T18:29:00Z'), '23:59');
  assert.equal(formatClock('2026-12-12T18:30:00Z'), '00:00', 'midnight is 00:00, never 24:00');
  assert.equal(formatMoment('2026-12-12T13:00:00Z'), 'Sat 12 Dec 2026, 18:30');
  assert.deepEqual(dayParts('2026-12-12T13:00:00Z'), { day: '12', month: 'Dec', weekday: 'Sat' });
  assert.equal(formatDay('not a date'), '');
  assert.equal(formatRange('2026-12-12T13:00:00Z', '2026-12-12T15:30:00Z'), 'Sat 12 Dec 2026 · 18:30 to 21:00 IST');
  assert.equal(formatRange('2026-12-12T13:00:00Z', '2026-12-12T20:00:00Z'), 'Sat 12 Dec 18:30 to Sun 13 Dec 01:30 IST');
  assert.equal(formatRange('2026-12-12T13:00:00Z', null), 'Sat 12 Dec 2026 · 18:30 IST');
});

test('relative labels count down and up from a given moment', () => {
  const now = Date.parse('2026-12-10T12:00:00Z');
  assert.equal(closesLabel('2026-12-10T12:20:00Z', now), 'Closes in 20 minutes');
  assert.equal(closesLabel('2026-12-10T12:00:30Z', now), 'Closes in 1 minute');
  assert.equal(closesLabel('2026-12-10T17:30:00Z', now), 'Closes in 5 hours');
  assert.equal(closesLabel('2026-12-13T12:00:00Z', now), 'Closes in 3 days');
  assert.equal(closesLabel('2026-12-10T11:59:59Z', now), 'Closed');
  assert.equal(agoLabel('2026-12-10T11:59:40Z', now), 'just now');
  assert.equal(agoLabel('2026-12-10T11:55:00Z', now), '5 minutes ago');
  assert.equal(agoLabel('2026-12-10T11:00:00Z', now), '1 hour ago');
  assert.equal(agoLabel('2026-12-08T12:00:00Z', now), '2 days ago');
  assert.equal(agoLabel('2026-11-01T12:00:00Z', now), 'Sun 1 Nov 2026');
});

// ---------------------------------------------------------------- polls

test('a poll shows the right phase, rule and lock message', () => {
  assert.equal(pollPhase(poll()), 'open');
  assert.equal(pollPhase(poll({ status: 'CLOSED', canVote: false, lockedReason: 'CLOSED' })), 'closed');
  assert.equal(pollPhase(poll({ status: 'PUBLISHED' })), 'closed');
  assert.equal(pollPhase(poll({ canVote: false, lockedReason: 'NOT_YET_OPEN' })), 'soon');
  assert.equal(voteRule(1), 'Choose one');
  assert.equal(voteRule(3), 'Choose up to 3');
  assert.equal(pollLockMessage(poll()), null);
  assert.equal(pollLockMessage(poll({ canVote: false, lockedReason: 'LEVEL_TOO_LOW', minLevel: 'CREATOR' })), 'This is open to Creator level and above.');
  assert.equal(pollLockMessage(poll({ canVote: false, lockedReason: 'NOT_YET_OPEN' })), 'Voting has not opened yet.');
  assert.equal(pollLockMessage(poll({ canVote: false, lockedReason: 'CLOSED', status: 'CLOSED' })), 'Voting has closed.');
});

test('the one-vote rules are checked before anything is sent', () => {
  const p = poll({ maxChoices: 2 });
  assert.equal(selectionProblem(p, ['a']), null);
  assert.equal(selectionProblem(p, ['a', 'b']), null);
  assert.match(selectionProblem(p, []) ?? '', /Choose an option/);
  assert.match(selectionProblem(p, ['a', 'a']) ?? '', /only be chosen once/);
  assert.match(selectionProblem(poll(), ['a', 'b']) ?? '', /more options/);
  assert.match(selectionProblem(p, ['zzz']) ?? '', /no longer part/);
});

test('results stay hidden until the API reveals them, then show shares in order with your vote and the leader marked', () => {
  assert.equal(pollResults(poll()), null);
  const rows = pollResults(poll({ resultsVisible: true, myOptionIds: ['a'], options: [
    { id: 'a', position: 1, label: 'A', refType: 'FREE', refSlug: null, votes: 7, sharePercent: 70 },
    { id: 'b', position: 0, label: 'B', refType: 'FREE', refSlug: null, votes: 3, sharePercent: 30 },
  ] }));
  assert.deepEqual(rows?.map(row => row.label), ['B', 'A'], 'ordered by position');
  assert.deepEqual(rows?.map(row => row.leading), [false, true]);
  assert.deepEqual(rows?.map(row => row.mine), [false, true]);
  const none = pollResults(poll({ resultsVisible: true, options: [{ id: 'a', position: 0, label: 'A', refType: 'FREE', refSlug: null, votes: null, sharePercent: 400 }] }));
  assert.equal(none?.[0].share, 100, 'a share is clamped');
  assert.equal(none?.[0].leading, false, 'nobody leads with no votes');
  assert.equal(optionHref({ refType: 'DROP', refSlug: 'identity' }), '/drops/identity');
  assert.equal(optionHref({ refType: 'DROP', refSlug: '../x' }), null);
  assert.equal(optionHref({ refType: 'PAIR', refSlug: 'symmetry' }), null);
});

// ---------------------------------------------------------------- ideas, events, challenges

test('idea and fit statuses speak plainly and only the right ones can be withdrawn', () => {
  for (const status of ['SUBMITTED', 'UNDER_REVIEW', 'SHORTLISTED', 'ACCEPTED', 'DECLINED', 'WITHDRAWN']) assert.ok(ideaStatus(status).label.length > 3, status);
  assert.deepEqual(['SUBMITTED', 'UNDER_REVIEW', 'SHORTLISTED', 'ACCEPTED', 'DECLINED', 'WITHDRAWN'].filter(canWithdrawIdea), ['SUBMITTED', 'UNDER_REVIEW', 'SHORTLISTED']);
  assert.equal(fitStatus('PENDING_REVIEW').label, 'Waiting for review');
  assert.match(fitStatus('PENDING_REVIEW').hint, /Only you/);
  assert.equal(fitStatus('REJECTED').tone, 'bad');
  assert.equal(fitStatus(undefined).label, 'Waiting for review', 'an unknown status is treated as pending, never as live');
  assert.deepEqual(['PENDING_REVIEW', 'APPROVED', 'REJECTED', 'REMOVED', 'WITHDRAWN'].filter(canWithdrawFit), ['PENDING_REVIEW', 'APPROVED']);
});

test('RSVP states, seats and who may enter a challenge', () => {
  assert.equal(rsvpPhase(event()), 'none');
  for (const [status, phase] of [['GOING', 'going'], ['WAITLIST', 'waitlist'], ['ATTENDED', 'attended'], ['NO_SHOW', 'missed'], ['CANCELLED', 'cancelled']] as const) {
    assert.equal(rsvpPhase(event({ myRsvp: { id: '1', status, side: null, guests: 0, queuedAt: '2026-12-01T00:00:00Z', waitlistPosition: null } })), phase, status);
  }
  assert.equal(seatsLabel(event({ capacity: null, seatsLeft: null })), 'Open to everyone who is eligible');
  assert.equal(seatsLabel(event({ seatsLeft: 1 })), '1 place left');
  assert.equal(seatsLabel(event({ seatsLeft: 8 })), '8 places left');
  assert.match(seatsLabel(event({ seatsLeft: 0 })), /waitlist/);
  assert.match(seatsLabel(event({ seatsLeft: 0, waitlistCount: 3 })), /3 people waiting/);
  assert.equal(eventLockMessage(event()), null);
  assert.equal(eventLockMessage(event({ canRsvp: false, lockedReason: 'LEVEL_TOO_LOW', minLevel: 'INSIDER' })), 'This is open to Insider level and above.');
  assert.match(eventLockMessage(event({ canRsvp: false, lockedReason: 'EVENT_STARTED' })) ?? '', /already started/);
  assert.match(eventLockMessage(event({ canRsvp: false, lockedReason: null, status: 'COMPLETED' })) ?? '', /taken place/);

  const going = { id: '1', status: 'GOING', side: 'angels', guests: 0, queuedAt: '2026-12-01T00:00:00Z', waitlistPosition: null };
  assert.equal(canEnterChallenge(event({ isChallenge: true, myRsvp: going })), true);
  assert.equal(canEnterChallenge(event({ isChallenge: true, myRsvp: { ...going, status: 'WAITLIST' } })), false, 'a waitlisted member cannot enter');
  assert.equal(canEnterChallenge(event({ isChallenge: true, challengeClosed: true, myRsvp: going })), false);
  assert.equal(canEnterChallenge(event({ isChallenge: false, myRsvp: going })), false);
  assert.equal(winnerLabel('angels'), 'Angels took this one');
  assert.equal(winnerLabel('demons'), 'Demons took this one');
  assert.match(winnerLabel('tie') ?? '', /tie/);
  assert.equal(winnerLabel(null), null);
});

// ---------------------------------------------------------------- photos and uploads

test('media paths are rewritten onto the storefront proxy and nothing else is accepted', () => {
  assert.equal(mediaSrc('/community/media/abcDEF123456'), '/api/community/media/abcDEF123456');
  assert.equal(mediaSrc('/community/media/abcDEF123456?size=thumb'), '/api/community/media/abcDEF123456?size=thumb');
  assert.equal(mediaSrc('/community/media/abcDEF123456', 'thumb'), '/api/community/media/abcDEF123456?size=thumb');
  assert.equal(mediaSrc('http://127.0.0.1:3001/community/media/abcDEF123456?size=thumb'), '/api/community/media/abcDEF123456?size=thumb', 'an absolute API URL becomes the proxy path');
  for (const bad of ['', null, undefined, '/community/media/../../etc/passwd', '/community/media/short', '/other/abcDEF123456', '/community/media/abcDEF123456?size=huge', 'https://evil.example/community/media/abcDEF123456/x', '/community/media/abc DEF123456']) {
    assert.equal(mediaSrc(bad as string | null | undefined), null, String(bad));
  }
  assert.ok(validMediaId('0b9f3a52-1c8e-4a7d-9f60-123456789abc') && !validMediaId('../x') && !validMediaId('a'));
});

test('a photo is checked before upload, and the upload proxy answer is read calmly', () => {
  assert.deepEqual([...ACCEPTED_IMAGE_TYPES], ['image/jpeg', 'image/png', 'image/webp']);
  assert.equal(MAX_UPLOAD_BYTES, 5 * 1024 * 1024);
  assert.equal(checkImageFile({ type: 'image/png', size: 1000 }), null);
  assert.match(checkImageFile({ type: 'image/svg+xml', size: 1000 }) ?? '', /JPEG, PNG or WebP/);
  assert.match(checkImageFile({ type: 'image/gif', size: 1000 }) ?? '', /JPEG, PNG or WebP/);
  assert.match(checkImageFile({ type: 'image/png', size: MAX_UPLOAD_BYTES + 1 }) ?? '', /too large/);
  assert.match(checkImageFile({ type: 'image/png', size: 0 }) ?? '', /Choose a photo/);

  assert.deepEqual(parseUploadResponse(201, { ok: true, code: 'OK', media: { id: 'abcDEF123456', status: 'PENDING_REVIEW' } }), { ok: true, mediaId: 'abcDEF123456' });
  const expectFail = (status: number, body: unknown, code: string) => {
    const outcome = parseUploadResponse(status, body);
    assert.equal(outcome.ok, false);
    if (!outcome.ok) { assert.equal(outcome.code, code); assert.ok(outcome.message.length > 8); assert.ok(!outcome.message.includes(code)); }
  };
  expectFail(201, { ok: true, media: { id: '../x' } }, 'UNAVAILABLE');
  expectFail(413, null, 'FILE_TOO_LARGE');
  expectFail(429, {}, 'RATE_LIMITED');
  expectFail(400, { ok: false, code: 'UNSUPPORTED_TYPE' }, 'UNSUPPORTED_TYPE');
  expectFail(400, { ok: false, code: 'INVALID_IMAGE' }, 'INVALID_IMAGE');
  expectFail(503, 'garbage', 'UNAVAILABLE');
  assert.match(fitAlt({ memberName: 'Maya L.', caption: 'Dawn Bloom at the market', mine: false }), /^A fit shared by Maya L\. in After Hours: Dawn Bloom/);
  assert.ok(fitAlt({ memberName: 'Maya L.', caption: null, mine: true }).length > 10, 'alt text is never empty');
});

// ---------------------------------------------------------------- discussions

test('comments group under their top-level comment, one level only, and an orphan reply stands alone', () => {
  const all = [comment('1'), comment('2'), comment('3', '1'), comment('4', '1'), comment('5', '999'), comment('6', '3')];
  const nodes = groupComments(all);
  assert.deepEqual(nodes.map(node => node.comment.id), ['1', '2', '5'], 'top level: no parent, or a parent that is gone');
  assert.deepEqual(nodes[0].replies.map(reply => reply.id), ['3', '4', '6'], 'a reply to a reply (the API does not allow one) stays under its top-level comment instead of vanishing');
  assert.equal(nodes.reduce((total, node) => total + 1 + node.replies.length, 0), all.length, 'no comment is lost');
  assert.equal(commentPlaceholder('DELETED'), 'This comment was deleted.');
  assert.match(commentPlaceholder('HIDDEN'), /hidden/);
  assert.match(commentPlaceholder('REMOVED'), /removed/);
  assert.deepEqual(THREAD_CATEGORIES.map(item => CATEGORY_LABELS[item]), ['General', 'Styling', 'Drops', 'Events', 'Your city']);
  assert.equal(categoryParam('city'), 'CITY');
  assert.equal(categoryParam('CITY'), 'CITY');
  assert.equal(categoryParam('nonsense'), undefined);
  assert.equal(categoryParam(undefined), undefined);
});

// ---------------------------------------------------------------- input helpers

test('ids, slugs, pages and sign-in destinations are validated', () => {
  assert.equal(idValue('42'), '42');
  assert.equal(idValue('abc-DEF_1'), 'abc-DEF_1');
  assert.equal(idValue('../x'), null);
  assert.equal(idValue(42), null);
  assert.equal(idValue('a'.repeat(81)), null);
  assert.equal(slugValue('angels-heaven'), 'angels-heaven');
  assert.equal(slugValue('Angels Heaven'), null);
  assert.equal(pageNumber('3'), 3);
  assert.equal(pageNumber('0'), 1);
  assert.equal(pageNumber('-4'), 1);
  assert.equal(pageNumber('abc'), 1);
  assert.equal(pageNumber(['2', '5']), 2);
  assert.equal(pageNumber('99999'), 1, 'five digits is not a page');
  assert.equal(safeNext('/after-hours/vote'), '/after-hours/vote');
  assert.equal(safeNext('/after-hours/join?invite=abc_DEF-123'), '/after-hours/join?invite=abc_DEF-123');
  for (const bad of ['https://evil.example/after-hours', '//evil.example', '/account', '/after-hours//evil.example', '/after-hours/../account', '/afterhours', 'javascript:alert(1)', undefined, null, 5, '/after-hours/x'.padEnd(300, 'x')]) {
    assert.equal(safeNext(bad), '/after-hours/home', String(bad));
  }
  assert.equal(safeNext('//x', '/after-hours/join'), '/after-hours/join', 'the fallback is honoured');
  assert.equal(lengthProblem('hello', 3, 10, 'the title'), null);
  assert.equal(lengthProblem('hi', 3, 10, 'the title'), 'The title needs at least 3 characters.');
  assert.equal(lengthProblem('x'.repeat(11), 3, 10, 'the title'), 'The title can be at most 10 characters.');
  assert.equal(lengthProblem('', 1, 10, 'your reply'), 'Please add your reply.');
  assert.equal(lengthProblem('', 0, 10, 'the caption'), null, 'optional text may be empty');
  assert.equal(lengthProblem('\u{1F600}'.repeat(10), 1, 10, 'x'), null, 'length counts characters people see, not code units');
  assert.equal(plainName('*Maya* L.'), 'Maya L.', 'a name cannot add emphasis to page copy');
});

// ---------------------------------------------------------------- the join step and the public call to action

test('the join step lands every combination of viewer and invitation on a sensible screen', () => {
  const ok = (extra: object = {}) => ({ ok: true, code: 'OK', invitation: { status: 'PENDING', accountRequired: true, ...extra } });
  const accepted = ok({ status: 'ACCEPTED', accountRequired: false });
  const bad = { ok: false, code: 'INVALID_OR_EXPIRED', invitation: null };
  // a guest's pending invitation
  assert.equal(joinState({ viewer: 'signin', invite: ok() }), 'claim');
  assert.equal(joinState({ viewer: 'order', invite: ok() }), 'claim');
  assert.equal(joinState({ viewer: 'member', conductAccepted: false, invite: ok() }), 'conduct', 'a member who follows an old pending link is simply a member');
  // an account holder's accepted invitation
  assert.equal(joinState({ viewer: 'signin', invite: accepted }), 'sign-in');
  assert.equal(joinState({ viewer: 'order', invite: accepted }), 'wrong-account');
  assert.equal(joinState({ viewer: 'member', conductAccepted: false, invite: accepted }), 'conduct');
  assert.equal(joinState({ viewer: 'member', conductAccepted: true, invite: accepted }), 'member');
  assert.equal(joinState({ viewer: 'paused', invite: accepted }), 'paused');
  // bad links and limits
  assert.equal(joinState({ viewer: 'signin', invite: bad }), 'invalid');
  assert.equal(joinState({ viewer: 'member', conductAccepted: true, invite: bad }), 'invalid');
  assert.equal(joinState({ viewer: 'signin', invite: { ok: false, code: 'RATE_LIMITED', invitation: null } }), 'rate-limited');
  assert.equal(joinState({ viewer: 'signin', invite: { ok: false, code: 'UNAVAILABLE', invitation: null } }), 'offline');
  // no link at all
  assert.equal(joinState({ viewer: 'signin', invite: null }), 'sign-in');
  assert.equal(joinState({ viewer: 'order', invite: null }), 'order');
  assert.equal(joinState({ viewer: 'paused', invite: null }), 'paused');
  assert.equal(joinState({ viewer: 'offline', invite: null }), 'offline');
  assert.equal(joinState({ viewer: 'member', conductAccepted: false, invite: null }), 'conduct');
  assert.equal(joinState({ viewer: 'member', conductAccepted: true, invite: null }), 'member');
});

test('the public page offers each kind of visitor the right next step', () => {
  assert.equal(visitorCta('member').primary?.href, '/after-hours/home');
  assert.equal(visitorCta('signin').primary?.href, '/after-hours/join');
  assert.equal(visitorCta('signin').secondary?.href, '/shop');
  assert.equal(visitorCta('order').primary?.href, '/shop');
  assert.equal(visitorCta('paused').primary, null, 'a paused member is not sent anywhere new');
  assert.equal(visitorCta('offline').primary?.href, '/after-hours');
});

// ---------------------------------------------------------------- content, facts, site map, stylesheet

test('the After Hours copy follows the copy rules, carries no figures and names only facts that exist', () => {
  const strings = (value: unknown): string[] => typeof value === 'string' ? [value] : Array.isArray(value) ? value.flatMap(strings) : value && typeof value === 'object' ? Object.values(value).flatMap(strings) : [];
  const copy = [...strings(AFTER_HOURS), ...strings(CONDUCT_POINTS), ...strings(GATE_COPY)];
  assert.ok(copy.length > 40);
  assert.deepEqual(copy.filter(text => findViolations(text).length), []);
  assert.deepEqual(copy.filter(text => /\d/.test(text)), [], 'a number is a fact: it belongs behind a visible placeholder');
  for (const id of ['community.minAge', 'community.conductVersion', 'launch.earlyAccess'] as const) {
    assert.ok(id in facts && facts[id].status === 'tbc' && facts[id].value === null, `${id} stays a visible to-be-confirmed placeholder until the founders supply it`);
  }
  assert.equal(CONDUCT_POINTS.length, 6);
});

test('After Hours appears in the site map once built, and every route of the community exists', () => {
  assert.ok(BUILT_PHASE >= 6);
  assert.ok(readyLinks().some(link => link.id === 'after-hours' && link.href === '/after-hours'));
  assert.ok(primaryLinks().some(link => link.id === 'after-hours'));
  const routes = ['page.tsx', 'join/page.tsx', '(members)/layout.tsx', '(members)/home/page.tsx', '(members)/vote/page.tsx', '(members)/ideas/page.tsx', '(members)/events/page.tsx', '(members)/fits/page.tsx', '(members)/discuss/page.tsx', '(members)/discuss/[id]/page.tsx', '(members)/profile/page.tsx', 'actions.ts'];
  for (const route of routes) assert.ok(existsSync(new URL(`../src/app/after-hours/${route}`, import.meta.url)), `after-hours/${route}`);
  assert.ok(existsSync(new URL('../src/app/api/community/uploads/route.ts', import.meta.url)));
  assert.ok(existsSync(new URL('../src/app/api/community/media/[id]/route.ts', import.meta.url)));
});

test('members pages are never indexable, and the gate runs on the server', () => {
  const layout = read('src/app/after-hours/(members)/layout.tsx');
  assert.match(layout, /requireMember\(\)/);
  assert.match(layout, /index: false/);
  assert.doesNotMatch(layout, /'use client'/);
  for (const page of ['home', 'vote', 'ideas', 'events', 'fits', 'discuss', 'profile', 'discuss/[id]']) {
    assert.match(read(`src/app/after-hours/(members)/${page}/page.tsx`), /await requireMember\(\)/, `${page} checks membership itself, because layouts do not re-run between sections`);
  }
  assert.match(read('src/app/after-hours/join/page.tsx'), /index: false/);
});

test('the media proxy and the upload proxy never forward credentials or raw errors', () => {
  const media = read('src/app/api/community/media/[id]/route.ts');
  const upload = read('src/app/api/community/uploads/route.ts');
  for (const source of [media, upload]) {
    assert.match(source, /sessionToken\(\)/, 'the token comes from the HttpOnly cookie on the server');
    assert.doesNotMatch(source, /set-cookie/i, 'no cookie is passed on');
    assert.doesNotMatch(source, /console\./, 'nothing is logged');
  }
  assert.match(media, /nosniff/);
  assert.match(media, /sandbox; default-src/);
  assert.match(media, /private, max-age=60/);
  assert.match(upload, /MAX_UPLOAD_BYTES/);
  assert.match(upload, /sec-fetch-site/);
  assert.match(upload, /friendlyMessage/, 'errors are re-worded, never passed through');
});

test('the community stylesheet takes every colour from the side tokens and never re-scopes them', () => {
  const css = read('src/styles/pages/community.css').replace(/\/\*[\s\S]*?\*\//g, '');
  assert.doesNotMatch(css, /#[0-9a-f]{3,8}\b/i, 'no hard-coded hex colours');
  assert.doesNotMatch(css, /\brgba?\(/i, 'no hard-coded rgb colours');
  assert.doesNotMatch(css, /data-side/, 'data-side re-scopes the colour tokens: use data-line-side hooks');
  assert.doesNotMatch(css, /-webkit-backdrop-filter/);
  assert.match(css, /prefers-reduced-motion: reduce/);
});
