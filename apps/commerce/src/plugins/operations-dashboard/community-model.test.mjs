import test from 'node:test';
import assert from 'node:assert/strict';
import {
  barPercent, challengeSummary, commentActions, eventFormToInput, eventNextActions, fitDecisions, ideaNextStatuses, isoToLocalInput, leaders, localInputToIso, memberActions,
  nextPollStatus, parsePollOptions, permissionFlags, pollFormToInput, reasonProblem, statusLabel, statusTone, summaryCards, threadActions,
} from './community-model.ts';

test('permissions: reads accept any community permission, writes need their own, SuperAdmin passes everything', () => {
  const holder = (...granted) => permissions => permissions.some(permission => granted.includes(permission));
  assert.deepEqual(permissionFlags(holder('ReadCommunity')), { read: true, moderate: false, manage: false });
  assert.deepEqual(permissionFlags(holder('ModerateCommunity')), { read: true, moderate: true, manage: false });
  assert.deepEqual(permissionFlags(holder('ManageCommunity')), { read: true, moderate: false, manage: true });
  assert.deepEqual(permissionFlags(holder('SuperAdmin')), { read: true, moderate: true, manage: true });
  assert.deepEqual(permissionFlags(holder('ReadOrder', 'UpdateCatalog')), { read: false, moderate: false, manage: false });
  assert.deepEqual(permissionFlags(holder()), { read: false, moderate: false, manage: false });
});

test('labels and tones read well and unknown values are neutral', () => {
  assert.equal(statusLabel('CITY_HOST'), 'City host');
  assert.equal(statusLabel('PENDING_REVIEW'), 'Pending review');
  assert.equal(statusLabel(null), 'None');
  assert.equal(statusTone('ACTIVE'), 'good');
  assert.equal(statusTone('PENDING_REVIEW'), 'warn');
  assert.equal(statusTone('SUSPENDED'), 'bad');
  assert.equal(statusTone('SOMETHING_ELSE'), 'neutral');
});

test('polls move forward one step at a time and the last step has no action', () => {
  assert.deepEqual(nextPollStatus('DRAFT'), { status: 'OPEN', label: 'Open voting' });
  assert.deepEqual(nextPollStatus('OPEN'), { status: 'CLOSED', label: 'Close voting' });
  assert.deepEqual(nextPollStatus('CLOSED'), { status: 'PUBLISHED', label: 'Publish results' });
  assert.deepEqual(nextPollStatus('PUBLISHED'), { status: 'ARCHIVED', label: 'Archive' });
  assert.equal(nextPollStatus('ARCHIVED'), null);
  assert.equal(nextPollStatus('NONSENSE'), null);
});

test('idea, event, photo, thread, comment and member actions offer only what the state machines allow', () => {
  assert.deepEqual(ideaNextStatuses('SUBMITTED'), ['UNDER_REVIEW', 'DECLINED']);
  assert.deepEqual(ideaNextStatuses('UNDER_REVIEW'), ['SHORTLISTED', 'ACCEPTED', 'DECLINED']);
  assert.deepEqual(ideaNextStatuses('ACCEPTED'), []);
  assert.deepEqual(ideaNextStatuses('WITHDRAWN'), []);
  assert.deepEqual(eventNextActions('DRAFT').map(action => action.status), ['PUBLISHED', 'CANCELLED']);
  assert.deepEqual(eventNextActions('PUBLISHED').map(action => action.label), ['Mark completed', 'Cancel event']);
  assert.deepEqual(eventNextActions('COMPLETED'), []);
  assert.deepEqual(fitDecisions('PENDING_REVIEW').map(decision => decision.action), ['APPROVE', 'REJECT']);
  assert.deepEqual(fitDecisions('APPROVED').map(decision => decision.action), ['REMOVE']);
  assert.deepEqual(fitDecisions('REJECTED'), []);
  assert.equal(fitDecisions('PENDING_REVIEW').find(decision => decision.action === 'APPROVE').needsReason, false);
  assert.equal(fitDecisions('PENDING_REVIEW').find(decision => decision.action === 'REJECT').needsReason, true);
  assert.deepEqual(threadActions('OPEN', false).map(action => action.action), ['PIN', 'LOCK', 'HIDE', 'REMOVE']);
  assert.deepEqual(threadActions('OPEN', true).map(action => action.action), ['UNPIN', 'LOCK', 'HIDE', 'REMOVE']);
  assert.deepEqual(threadActions('LOCKED', false).map(action => action.action), ['PIN', 'UNLOCK', 'HIDE', 'REMOVE']);
  assert.deepEqual(threadActions('HIDDEN', false).map(action => action.action), ['RESTORE', 'REMOVE']);
  assert.deepEqual(threadActions('REMOVED', false), [], 'removal is final');
  assert.deepEqual(commentActions('VISIBLE').map(action => action.action), ['HIDE', 'REMOVE']);
  assert.deepEqual(commentActions('HIDDEN').map(action => action.action), ['RESTORE', 'REMOVE']);
  assert.deepEqual(commentActions('DELETED'), []);
  assert.deepEqual(commentActions('REMOVED'), []);
  assert.deepEqual(memberActions('ACTIVE').map(action => action.action), ['SUSPEND']);
  assert.deepEqual(memberActions('SUSPENDED').map(action => action.action), ['RESTORE']);
  assert.deepEqual(memberActions('LEFT'), []);
  for (const action of [...threadActions('OPEN', false), ...commentActions('VISIBLE'), ...memberActions('ACTIVE')]) {
    assert.equal(action.needsReason, ['HIDE', 'REMOVE', 'SUSPEND'].includes(action.action), action.action);
  }
});

test('a staff reason is required where a member will feel the decision, within 5 to 300 characters', () => {
  assert.equal(reasonProblem('', false), null);
  assert.equal(reasonProblem('   ', false), null);
  assert.match(reasonProblem('', true), /at least 5/);
  assert.match(reasonProblem('no', true), /at least 5/);
  assert.match(reasonProblem('no', false), /at least 5/, 'a short reason is refused even when optional');
  assert.equal(reasonProblem('Checked by a person.', true), null);
  assert.equal(reasonProblem('x'.repeat(300), true), null);
  assert.match(reasonProblem('x'.repeat(301), true), /at most 300/);
  assert.equal(reasonProblem(String.fromCodePoint(0x1f600).repeat(300), true), null, 'length counts characters, not UTF-16 units');
});

test('poll options are one per line, optionally pointing at a drop or a pair', () => {
  assert.deepEqual(parsePollOptions('Alpha\n Beta \r\n\nGamma'), { ok: true, options: [{ label: 'Alpha', refType: 'FREE', refSlug: null }, { label: 'Beta', refType: 'FREE', refSlug: null }, { label: 'Gamma', refType: 'FREE', refSlug: null }] });
  assert.deepEqual(parsePollOptions('Identity | DROP:identity\nBloom | pair:bloom'), { ok: true, options: [{ label: 'Identity', refType: 'DROP', refSlug: 'identity' }, { label: 'Bloom', refType: 'PAIR', refSlug: 'bloom' }] });
  assert.equal(parsePollOptions('').ok, false);
  assert.equal(parsePollOptions('   \n  ').ok, false);
  assert.equal(parsePollOptions(Array.from({ length: 11 }, (_, index) => `Option ${index}`).join('\n')).ok, false);
  assert.equal(parsePollOptions(Array.from({ length: 10 }, (_, index) => `Option ${index}`).join('\n')).ok, true);
  assert.match(parsePollOptions('Alpha | WHATEVER').message, /DROP:slug or PAIR:slug/);
  assert.match(parsePollOptions('Alpha | DROP:Not A Slug').message, /DROP:slug or PAIR:slug/);
  assert.match(parsePollOptions('| DROP:identity').message, /no label/);
});

test('datetime-local values round trip through an ISO instant and bad input is refused', () => {
  const local = '2026-11-12T18:30';
  const iso = localInputToIso(local);
  assert.match(iso, /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:00\.000Z$/);
  assert.equal(new Date(iso).getHours(), 18, 'the instant is the local wall-clock time that was typed');
  assert.equal(isoToLocalInput(iso), local);
  for (const bad of ['', '2026-11-12', '2026-11-12 18:30', 'tomorrow', '2026-13-45T25:61']) assert.equal(localInputToIso(bad), null, bad);
  assert.equal(isoToLocalInput(null), '');
  assert.equal(isoToLocalInput('not a date'), '');
});

const pollForm = over => ({ title: 'Which drop next', description: '', opensAt: '2026-11-12T10:00', closesAt: '2026-11-19T10:00', minLevel: 'MEMBER', maxChoices: '1', resultsVisibility: 'AFTER_VOTE', options: 'One\nTwo', ...over });

test('the poll form becomes an API input, with every mistake explained before anything is sent', () => {
  const ok = pollFormToInput(pollForm({ description: '  A note  ', maxChoices: '2' }));
  assert.equal(ok.ok, true);
  assert.deepEqual({ ...ok.input, opensAt: undefined, closesAt: undefined }, {
    title: 'Which drop next', description: 'A note', opensAt: undefined, closesAt: undefined, minLevel: 'MEMBER', maxChoices: 2, resultsVisibility: 'AFTER_VOTE',
    options: [{ label: 'One', refType: 'FREE', refSlug: null }, { label: 'Two', refType: 'FREE', refSlug: null }],
  });
  assert.equal(pollFormToInput(pollForm({ description: '' })).input.description, null);
  assert.match(pollFormToInput(pollForm({ title: 'ab' })).message, /title/);
  assert.match(pollFormToInput(pollForm({ opensAt: '' })).message, /opens and closes/);
  assert.match(pollFormToInput(pollForm({ closesAt: '2026-11-12T09:00' })).message, /close after it opens/);
  assert.match(pollFormToInput(pollForm({ maxChoices: '3' })).message, /between 1 and the number of options/);
  assert.match(pollFormToInput(pollForm({ maxChoices: '0' })).message, /between 1/);
  assert.match(pollFormToInput(pollForm({ maxChoices: 'x' })).message, /between 1/);
  assert.match(pollFormToInput(pollForm({ options: '' })).message, /at least one option/);
  assert.match(pollFormToInput(pollForm({ minLevel: 'KING' })).message, /minimum level/);
});

const eventForm = over => ({ title: 'Evening walk', description: '', kind: 'PHOTO_WALK', startsAt: '2026-12-01T18:00', endsAt: '2026-12-01T21:00', city: '', venueDetails: '', capacity: '', minLevel: 'MEMBER', isChallenge: false, hostMemberId: '', ...over });

test('the event form becomes an API input: capacity empty means unlimited, host is optional', () => {
  const open = eventFormToInput(eventForm());
  assert.equal(open.ok, true);
  assert.equal(open.input.capacity, null);
  assert.equal(open.input.hostMemberId, null);
  assert.equal(open.input.city, null);
  const full = eventFormToInput(eventForm({ capacity: '12', hostMemberId: '34', city: ' Delhi ', isChallenge: true, venueDetails: 'Blue door' }));
  assert.equal(full.input.capacity, 12);
  assert.equal(full.input.hostMemberId, '34');
  assert.equal(full.input.city, 'Delhi');
  assert.equal(full.input.isChallenge, true);
  assert.match(eventFormToInput(eventForm({ title: '' })).message, /title/);
  assert.match(eventFormToInput(eventForm({ endsAt: '2026-12-01T17:00' })).message, /end after it starts/);
  assert.match(eventFormToInput(eventForm({ startsAt: '' })).message, /starts and ends/);
  for (const capacity of ['0', '-1', '1.5', 'many', '10001']) assert.match(eventFormToInput(eventForm({ capacity })).message, /Capacity/, capacity);
  assert.match(eventFormToInput(eventForm({ hostMemberId: 'abc' })).message, /host/);
});

test('result bars are whole percents of voters and winners are the leaders by votes', () => {
  assert.equal(barPercent(1, 3), 33);
  assert.equal(barPercent(2, 3), 67);
  assert.equal(barPercent(3, 3), 100);
  assert.equal(barPercent(0, 5), 0);
  assert.equal(barPercent(5, 0), 0);
  assert.equal(barPercent(9, 3), 100, 'never wider than the bar');
  assert.equal(barPercent(Number.NaN, 3), 0);
  assert.deepEqual(leaders([{ label: 'A', votes: 1 }, { label: 'B', votes: 4 }, { label: 'C', votes: 2 }]), ['B']);
  assert.deepEqual(leaders([{ label: 'A', votes: 3 }, { label: 'B', votes: 3 }]), ['A', 'B']);
  assert.deepEqual(leaders([{ label: 'A', votes: 0 }]), []);
  assert.deepEqual(leaders([]), []);
});

test('summary cards put the queues that need a person first and flag them', () => {
  const summary = { members: 9, activeMembers: 8, suspendedMembers: 1, pendingInvitations: 2, openPolls: 3, ideasToReview: 4, upcomingEvents: 5, pendingFits: 6, openReports: 7, hiddenThreads: 1, hiddenComments: 2 };
  const cards = summaryCards(summary);
  assert.deepEqual(cards.slice(0, 4).map(card => card.key), ['pendingFits', 'openReports', 'hidden', 'ideasToReview']);
  assert.equal(cards.find(card => card.key === 'hidden').value, 3);
  assert.equal(cards.every(card => ['members', 'polls', 'ideas', 'events', 'moderation'].includes(card.section)), true);
  assert.equal(cards.filter(card => card.attention).length, 4);
  const quiet = summaryCards({ ...summary, pendingFits: 0, openReports: 0, hiddenThreads: 0, hiddenComments: 0, ideasToReview: 0 });
  assert.equal(quiet.filter(card => card.attention).length, 0);
});

test('a challenge result reads as one line', () => {
  assert.equal(challengeSummary({ winner: 'angels', angels: { votes: 5 }, demons: { votes: 3 } }), 'Angels won (5 to 3)');
  assert.equal(challengeSummary({ winner: 'demons', angels: { votes: 1 }, demons: { votes: 2 } }), 'Demons won (1 to 2)');
  assert.equal(challengeSummary({ winner: 'tie', angels: { votes: 2 }, demons: { votes: 2 } }), 'Tie (2 to 2)');
  assert.equal(challengeSummary(null), null);
  assert.equal(challengeSummary({}), null);
  assert.equal(challengeSummary('nope'), null);
});
