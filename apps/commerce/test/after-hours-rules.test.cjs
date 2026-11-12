const { test } = require('node:test');
const assert = require('node:assert/strict');
require('ts-node/register/transpile-only');
const rules = require('../src/plugins/after-hours/rules');

const at = (offsetMs, base = Date.UTC(2026, 10, 12, 12, 0, 0)) => new Date(base + offsetMs);
const NOW = at(0);

test('levels are ordered and higher levels include lower ones', () => {
  assert.deepEqual([...rules.LEVELS], ['MEMBER', 'INSIDER', 'CREATOR', 'CITY_HOST']);
  assert.equal(rules.meetsLevel('CREATOR', 'INSIDER'), true);
  assert.equal(rules.meetsLevel('MEMBER', 'INSIDER'), false);
  assert.equal(rules.meetsLevel('CITY_HOST', 'CITY_HOST'), true);
  assert.equal(rules.isLevel('KING'), false);
  assert.equal(rules.isLevel(undefined), false);
});

test('the capability matrix accumulates level by level and is the single place to edit', () => {
  const everyone = ['VOTE', 'RSVP', 'SUBMIT_IDEA', 'SUBMIT_FIT', 'REACT', 'CREATE_THREAD', 'COMMENT', 'REPORT'];
  assert.deepEqual(rules.capabilitiesFor('MEMBER'), everyone);
  assert.deepEqual(rules.capabilitiesFor('INSIDER'), everyone, 'INSIDER is early access, not extra powers');
  assert.deepEqual(rules.capabilitiesFor('CREATOR'), [...everyone.slice(0, 3), 'SUBMIT_CREATIVE', ...everyone.slice(3)].sort((a, b) => rules.CAPABILITY_NAMES.indexOf(a) - rules.CAPABILITY_NAMES.indexOf(b)));
  assert.equal(rules.can('MEMBER', 'SUBMIT_CREATIVE'), false);
  assert.equal(rules.can('CREATOR', 'SUBMIT_CREATIVE'), true);
  assert.equal(rules.can('CITY_HOST', 'SUBMIT_CREATIVE'), true, 'higher levels keep everything below');
  assert.equal(rules.can('CREATOR', 'HOST_EVENT'), false);
  assert.equal(rules.can('CITY_HOST', 'HOST_EVENT'), true);
  assert.equal(rules.levelNeededFor('SUBMIT_CREATIVE'), 'CREATOR');
  assert.equal(rules.levelNeededFor('VOTE'), 'MEMBER');
  assert.equal(rules.levelNeededFor('HOST_EVENT'), 'CITY_HOST');
  // Every capability is granted at exactly one lowest level, and the matrix names no unknown capability.
  for (const level of rules.LEVELS) for (const capability of rules.CAPABILITY_MATRIX[level]) assert.ok(rules.CAPABILITY_NAMES.includes(capability), capability);
  for (const capability of rules.CAPABILITY_NAMES) assert.notEqual(rules.levelNeededFor(capability), null, capability);
});

test('sides are lowercase angels or demons and parse case-insensitively', () => {
  assert.equal(rules.normalizeSide('Angels'), 'angels');
  assert.equal(rules.normalizeSide(' DEMONS '), 'demons');
  assert.equal(rules.normalizeSide('both'), null);
  assert.equal(rules.normalizeSide(null), null);
  assert.equal(rules.normalizeSide(7), null);
});

test('poll status moves forward only: draft, open, closed, published, archived', () => {
  const order = rules.POLL_STATUSES;
  for (const from of order) {
    for (const to of order) {
      const expected = order.indexOf(to) === order.indexOf(from) + 1;
      assert.equal(rules.canTransitionPoll(from, to), expected, `${from} -> ${to}`);
    }
  }
  assert.equal(rules.canTransitionPoll('ARCHIVED', 'DRAFT'), false);
  assert.equal(rules.canTransitionPoll('OPEN', 'OPEN'), false);
});

test('opening a poll needs two options and a close time in the future', () => {
  assert.equal(rules.pollOpenProblem({ optionCount: 1, closesAt: at(3600_000), now: NOW }), 'TOO_FEW_OPTIONS');
  assert.equal(rules.pollOpenProblem({ optionCount: 0, closesAt: at(3600_000), now: NOW }), 'TOO_FEW_OPTIONS');
  assert.equal(rules.pollOpenProblem({ optionCount: 2, closesAt: at(-1), now: NOW }), 'CLOSE_NOT_IN_FUTURE');
  assert.equal(rules.pollOpenProblem({ optionCount: 2, closesAt: NOW, now: NOW }), 'CLOSE_NOT_IN_FUTURE', 'closing exactly now is not the future');
  assert.equal(rules.pollOpenProblem({ optionCount: 2, closesAt: at(1), now: NOW }), null);
  assert.equal(rules.pollOpenProblem({ optionCount: 10, closesAt: at(86_400_000), now: NOW }), null);
});

test('the voting window decides, not just the status', () => {
  const poll = (status, opens, closes) => ({ status, opensAt: at(opens), closesAt: at(closes) });
  assert.equal(rules.voteWindow(poll('DRAFT', -1000, 1000), NOW), 'NOT_OPEN');
  assert.equal(rules.voteWindow(poll('ARCHIVED', -1000, 1000), NOW), 'NOT_OPEN');
  assert.equal(rules.voteWindow(poll('OPEN', 1000, 5000), NOW), 'NOT_YET_OPEN');
  assert.equal(rules.voteWindow(poll('OPEN', -1000, 5000), NOW), 'OPEN');
  assert.equal(rules.voteWindow(poll('OPEN', 0, 5000), NOW), 'OPEN', 'opens at the instant it starts');
  assert.equal(rules.voteWindow(poll('OPEN', -5000, 0), NOW), 'CLOSED', 'closes at the instant it ends');
  assert.equal(rules.voteWindow(poll('OPEN', -5000, -1), NOW), 'CLOSED');
  assert.equal(rules.voteWindow(poll('CLOSED', -1000, 5000), NOW), 'CLOSED');
  assert.equal(rules.voteWindow(poll('PUBLISHED', -1000, 5000), NOW), 'CLOSED');
  assert.equal(rules.effectivePollStatus({ status: 'OPEN', closesAt: at(-1) }, NOW), 'CLOSED', 'an open poll past its close time reads closed before the sweep records it');
  assert.equal(rules.effectivePollStatus({ status: 'OPEN', closesAt: at(1) }, NOW), 'OPEN');
  assert.equal(rules.effectivePollStatus({ status: 'PUBLISHED', closesAt: at(-1) }, NOW), 'PUBLISHED');
});

test('vote choices: at least one, distinct, belonging to the poll, at most maxChoices', () => {
  const valid = new Set(['1', '2', '3', '4']);
  const check = (optionIds, maxChoices) => rules.voteProblem({ optionIds, validOptionIds: valid, maxChoices });
  assert.equal(check([], 1), 'NO_CHOICE');
  assert.equal(check(['1', '1'], 2), 'DUPLICATE_OPTION');
  assert.equal(check(['9'], 1), 'INVALID_OPTION');
  assert.equal(check(['1', '9'], 2), 'INVALID_OPTION');
  assert.equal(check(['1', '2', '3'], 2), 'TOO_MANY_CHOICES');
  assert.equal(check(['1', '2'], 2), null);
  assert.equal(check(['4'], 1), null);
});

test('results appear after voting (AFTER_VOTE) or after the close, and AFTER_CLOSE waits for the close', () => {
  const open = (resultsVisibility) => ({ status: 'OPEN', closesAt: at(1000), resultsVisibility });
  assert.equal(rules.resultsVisible(open('AFTER_VOTE'), false, NOW), false);
  assert.equal(rules.resultsVisible(open('AFTER_VOTE'), true, NOW), true);
  assert.equal(rules.resultsVisible(open('AFTER_CLOSE'), true, NOW), false);
  assert.equal(rules.resultsVisible({ status: 'CLOSED', closesAt: at(-1), resultsVisibility: 'AFTER_CLOSE' }, false, NOW), true);
  assert.equal(rules.resultsVisible({ status: 'PUBLISHED', closesAt: at(-1), resultsVisibility: 'AFTER_CLOSE' }, false, NOW), true);
  assert.equal(rules.resultsVisible({ status: 'OPEN', closesAt: at(-1), resultsVisibility: 'AFTER_CLOSE' }, false, NOW), true, 'past its close time counts as closed');
});

test('why a member cannot vote now: not open yet, closed, or level too low', () => {
  const poll = { status: 'OPEN', opensAt: at(-1000), closesAt: at(1000), minLevel: 'INSIDER' };
  assert.equal(rules.pollLockedReason(poll, 'MEMBER', NOW), 'LEVEL_TOO_LOW');
  assert.equal(rules.pollLockedReason(poll, 'INSIDER', NOW), null);
  assert.equal(rules.pollLockedReason(poll, 'CITY_HOST', NOW), null);
  assert.equal(rules.pollLockedReason({ ...poll, opensAt: at(500) }, 'CITY_HOST', NOW), 'NOT_YET_OPEN');
  assert.equal(rules.pollLockedReason({ ...poll, closesAt: at(-5) }, 'CITY_HOST', NOW), 'CLOSED');
  assert.equal(rules.pollLockedReason({ ...poll, status: 'CLOSED' }, 'CITY_HOST', NOW), 'CLOSED');
  assert.equal(rules.sharePercent(1, 3), 33);
  assert.equal(rules.sharePercent(2, 3), 67);
  assert.equal(rules.sharePercent(0, 0), 0);
});

test('idea review is forward only and a member can withdraw only before a decision', () => {
  assert.equal(rules.canReviewIdea('SUBMITTED', 'UNDER_REVIEW'), true);
  assert.equal(rules.canReviewIdea('SUBMITTED', 'DECLINED'), true);
  assert.equal(rules.canReviewIdea('SUBMITTED', 'ACCEPTED'), false, 'accepting needs a review first');
  assert.equal(rules.canReviewIdea('UNDER_REVIEW', 'SHORTLISTED'), true);
  assert.equal(rules.canReviewIdea('SHORTLISTED', 'ACCEPTED'), true);
  assert.equal(rules.canReviewIdea('ACCEPTED', 'DECLINED'), false);
  assert.equal(rules.canReviewIdea('DECLINED', 'UNDER_REVIEW'), false);
  assert.equal(rules.canReviewIdea('WITHDRAWN', 'UNDER_REVIEW'), false);
  for (const status of ['SUBMITTED', 'UNDER_REVIEW', 'SHORTLISTED']) assert.equal(rules.canWithdrawIdea(status), true, status);
  for (const status of ['ACCEPTED', 'DECLINED', 'WITHDRAWN']) assert.equal(rules.canWithdrawIdea(status), false, status);
});

test('event status: draft publishes or cancels, published completes or cancels, the rest are final', () => {
  assert.equal(rules.canTransitionEvent('DRAFT', 'PUBLISHED'), true);
  assert.equal(rules.canTransitionEvent('DRAFT', 'COMPLETED'), false);
  assert.equal(rules.canTransitionEvent('PUBLISHED', 'COMPLETED'), true);
  assert.equal(rules.canTransitionEvent('PUBLISHED', 'CANCELLED'), true);
  assert.equal(rules.canTransitionEvent('PUBLISHED', 'DRAFT'), false);
  assert.equal(rules.canTransitionEvent('CANCELLED', 'PUBLISHED'), false);
  assert.equal(rules.canTransitionEvent('COMPLETED', 'CANCELLED'), false);
});

test('a going party takes a seat for the member and one for a guest; only going or attended parties hold seats', () => {
  assert.equal(rules.seatsFor({ status: 'GOING', guests: 0 }), 1);
  assert.equal(rules.seatsFor({ status: 'GOING', guests: 1 }), 2);
  assert.equal(rules.seatsFor({ status: 'ATTENDED', guests: 1 }), 2);
  for (const status of ['WAITLIST', 'CANCELLED', 'NO_SHOW']) assert.equal(rules.seatsFor({ status, guests: 1 }), 0, status);
  assert.equal(rules.rsvpDecision({ capacity: null, seatsTaken: 5000, seats: 2 }), 'GOING');
  assert.equal(rules.rsvpDecision({ capacity: 4, seatsTaken: 2, seats: 2 }), 'GOING');
  assert.equal(rules.rsvpDecision({ capacity: 4, seatsTaken: 3, seats: 2 }), 'WAITLIST');
  assert.equal(rules.rsvpDecision({ capacity: 1, seatsTaken: 1, seats: 1 }), 'WAITLIST');
});

test('waitlist promotion follows queue order and skips only a party that does not fit', () => {
  const party = (id, seats, minute) => ({ id, seats, queuedAt: at(minute * 60_000) });
  const ids = parties => parties.map(entry => entry.id);
  assert.deepEqual(ids(rules.promotableWaitlist(3, 1, [party(1, 1, 0), party(2, 1, 1), party(3, 1, 2)])), [1, 2], 'two places, first two in line');
  assert.deepEqual(ids(rules.promotableWaitlist(3, 1, [party(2, 1, 1), party(1, 1, 0)])), [1, 2], 'the queue is ordered by when they joined, not by input order');
  assert.deepEqual(ids(rules.promotableWaitlist(3, 2, [party(1, 2, 0), party(2, 1, 1)])), [2], 'a pair that no longer fits is skipped, a single behind it takes the place');
  assert.deepEqual(ids(rules.promotableWaitlist(3, 3, [party(1, 1, 0)])), []);
  assert.deepEqual(ids(rules.promotableWaitlist(null, 99, [party(1, 2, 0), party(2, 2, 1)])), [1, 2], 'unlimited capacity promotes everyone');
  assert.deepEqual(ids(rules.promotableWaitlist(2, 0, [party(5, 1, 3), party(4, 1, 3)])), [4, 5], 'a tie in time falls back to the id');
  assert.deepEqual(rules.promotableWaitlist(2, 0, []), []);
  const queue = [party(10, 1, 5), party(11, 1, 1), party(12, 1, 3)];
  assert.equal(rules.waitlistPosition(queue, 11), 1);
  assert.equal(rules.waitlistPosition(queue, 12), 2);
  assert.equal(rules.waitlistPosition(queue, 10), 3);
  assert.equal(rules.waitlistPosition(queue, 99), null);
});

test('RSVP requests are GOING or CANCELLED with zero or one guest', () => {
  assert.equal(rules.rsvpRequestProblem({ status: 'GOING', guests: 0 }), null);
  assert.equal(rules.rsvpRequestProblem({ status: 'GOING', guests: 1 }), null);
  assert.equal(rules.rsvpRequestProblem({ status: 'CANCELLED', guests: undefined }), null);
  assert.equal(rules.rsvpRequestProblem({ status: 'GOING', guests: null }), null);
  assert.equal(rules.rsvpRequestProblem({ status: 'GOING', guests: 2 }), 'INVALID_INPUT');
  assert.equal(rules.rsvpRequestProblem({ status: 'GOING', guests: -1 }), 'INVALID_INPUT');
  assert.equal(rules.rsvpRequestProblem({ status: 'GOING', guests: 0.5 }), 'INVALID_INPUT');
  assert.equal(rules.rsvpRequestProblem({ status: 'WAITLIST', guests: 0 }), 'INVALID_INPUT', 'members cannot ask for the waitlist directly');
  assert.equal(rules.rsvpRequestProblem({ status: 'ATTENDED', guests: 0 }), 'INVALID_INPUT');
  assert.equal(rules.canMarkAttendance('GOING'), true);
  assert.equal(rules.canMarkAttendance('WAITLIST'), false);
  assert.equal(rules.canMarkAttendance('CANCELLED'), false);
});

test('challenge: three votes and three entries per member, the winner is by votes, ties are ties', () => {
  assert.equal(rules.CHALLENGE_VOTES_PER_MEMBER, 3);
  assert.equal(rules.CHALLENGE_ENTRIES_PER_MEMBER, 3);
  assert.equal(rules.challengeWinner({ angels: 5, demons: 3 }), 'angels');
  assert.equal(rules.challengeWinner({ angels: 2, demons: 3 }), 'demons');
  assert.equal(rules.challengeWinner({ angels: 0, demons: 0 }), 'tie');
  assert.equal(rules.challengeWinner({ angels: 4, demons: 4 }), 'tie');
  assert.equal(rules.votesRemaining(0), 3);
  assert.equal(rules.votesRemaining(2), 1);
  assert.equal(rules.votesRemaining(3), 0);
  assert.equal(rules.votesRemaining(7), 0);
});

test('fits are pre-moderated: pending is approved or rejected, approved can only be removed', () => {
  assert.equal(rules.canModerateFit('PENDING_REVIEW', 'APPROVED'), true);
  assert.equal(rules.canModerateFit('PENDING_REVIEW', 'REJECTED'), true);
  assert.equal(rules.canModerateFit('PENDING_REVIEW', 'REMOVED'), false);
  assert.equal(rules.canModerateFit('APPROVED', 'REMOVED'), true);
  assert.equal(rules.canModerateFit('APPROVED', 'REJECTED'), false);
  assert.equal(rules.canModerateFit('APPROVED', 'APPROVED'), false);
  for (const final of ['REJECTED', 'REMOVED', 'WITHDRAWN']) for (const to of rules.FIT_STATUSES) assert.equal(rules.canModerateFit(final, to), false, `${final} -> ${to}`);
  assert.equal(rules.fitDecisionTarget('APPROVE'), 'APPROVED');
  assert.equal(rules.fitDecisionTarget('REJECT'), 'REJECTED');
  assert.equal(rules.fitDecisionTarget('REMOVE'), 'REMOVED');
  assert.equal(rules.fitVisibleToOthers('APPROVED'), true);
  for (const status of ['PENDING_REVIEW', 'REJECTED', 'REMOVED', 'WITHDRAWN']) assert.equal(rules.fitVisibleToOthers(status), false, status);
  assert.equal(rules.canWithdrawFit('PENDING_REVIEW'), true);
  assert.equal(rules.canWithdrawFit('APPROVED'), true);
  assert.equal(rules.canWithdrawFit('REJECTED'), false);
});

test('thread actions: hide, restore, lock, unlock, pin and remove, with removal final', () => {
  assert.equal(rules.threadActionTarget('OPEN', 'HIDE'), 'HIDDEN');
  assert.equal(rules.threadActionTarget('LOCKED', 'HIDE'), 'HIDDEN');
  assert.equal(rules.threadActionTarget('HIDDEN', 'HIDE'), null);
  assert.equal(rules.threadActionTarget('HIDDEN', 'RESTORE'), 'OPEN');
  assert.equal(rules.threadActionTarget('OPEN', 'RESTORE'), null);
  assert.equal(rules.threadActionTarget('OPEN', 'LOCK'), 'LOCKED');
  assert.equal(rules.threadActionTarget('LOCKED', 'LOCK'), null);
  assert.equal(rules.threadActionTarget('LOCKED', 'UNLOCK'), 'OPEN');
  assert.equal(rules.threadActionTarget('OPEN', 'UNLOCK'), null);
  assert.equal(rules.threadActionTarget('OPEN', 'PIN'), 'SAME');
  assert.equal(rules.threadActionTarget('OPEN', 'UNPIN'), 'SAME');
  assert.equal(rules.threadActionTarget('HIDDEN', 'REMOVE'), 'REMOVED');
  for (const action of rules.THREAD_ACTIONS) assert.equal(rules.threadActionTarget('REMOVED', action), null, `REMOVED ${action}`);
  assert.equal(rules.threadActionTarget('OPEN', 'EXPLODE'), null);
  assert.equal(rules.threadAcceptsComments('OPEN'), true);
  for (const status of ['LOCKED', 'HIDDEN', 'REMOVED']) assert.equal(rules.threadAcceptsComments(status), false, status);
  assert.equal(rules.threadVisibleToMembers('OPEN'), true);
  assert.equal(rules.threadVisibleToMembers('LOCKED'), true);
  assert.equal(rules.threadVisibleToMembers('HIDDEN'), false);
  assert.equal(rules.threadVisibleToMembers('REMOVED'), false);
});

test('comment actions: hide and restore toggle, removal is final, a deleted comment stays deleted', () => {
  assert.equal(rules.commentActionTarget('VISIBLE', 'HIDE'), 'HIDDEN');
  assert.equal(rules.commentActionTarget('HIDDEN', 'HIDE'), null);
  assert.equal(rules.commentActionTarget('HIDDEN', 'RESTORE'), 'VISIBLE');
  assert.equal(rules.commentActionTarget('VISIBLE', 'RESTORE'), null);
  assert.equal(rules.commentActionTarget('VISIBLE', 'REMOVE'), 'REMOVED');
  assert.equal(rules.commentActionTarget('HIDDEN', 'REMOVE'), 'REMOVED');
  for (const action of rules.COMMENT_ACTIONS) {
    assert.equal(rules.commentActionTarget('REMOVED', action), null);
    assert.equal(rules.commentActionTarget('DELETED', action), null);
  }
});

test('comments are editable for fifteen minutes and replies go one level deep only', () => {
  const created = at(0);
  assert.equal(rules.commentEditable(created, at(14 * 60_000)), true);
  assert.equal(rules.commentEditable(created, at(15 * 60_000)), true, 'the window includes its last instant');
  assert.equal(rules.commentEditable(created, at(15 * 60_000 + 1)), false);
  assert.equal(rules.replyDepthAllowed({ parentId: null }), true);
  assert.equal(rules.replyDepthAllowed({ parentId: undefined }), true);
  assert.equal(rules.replyDepthAllowed({ parentId: 7 }), false);
});

test('three distinct open reporters hide a thread or comment; fits and members are not auto-hidden', () => {
  assert.equal(rules.AUTO_HIDE_THRESHOLD, 3);
  assert.equal(rules.shouldAutoHide(0), false);
  assert.equal(rules.shouldAutoHide(2), false);
  assert.equal(rules.shouldAutoHide(3), true);
  assert.equal(rules.shouldAutoHide(10), true);
  assert.equal(rules.autoHidable('THREAD'), true);
  assert.equal(rules.autoHidable('COMMENT'), true);
  assert.equal(rules.autoHidable('FIT'), false);
  assert.equal(rules.autoHidable('MEMBER'), false);
});

test('slugs are lowercase words joined by hyphens and titles slugify safely', () => {
  assert.equal(rules.isSlug('next-drop'), true);
  assert.equal(rules.isSlug('drop2'), true);
  for (const bad of ['', 'Next-Drop', 'next_drop', '-next', 'next-', 'next--drop', 'next drop', 'a'.repeat(65), '../etc', 'drop;', null, 5]) assert.equal(rules.isSlug(bad), false, String(bad));
  assert.equal(rules.slugify('Next Drop: Identity!'), 'next-drop-identity');
  assert.equal(rules.slugify('  Caf' + String.fromCodePoint(0xe9) + ' & Demons  '), 'cafe-demons');
  assert.equal(rules.slugify('!!!'), '');
  assert.equal(rules.slugify('a'.repeat(100)).length, 48);
  assert.ok(rules.isSlug(rules.slugify('Spec poll 1a2b3c')));
});

test('text limits match the documented contract', () => {
  assert.deepEqual(rules.LIMITS.displayName, { min: 2, max: 30 });
  assert.equal(rules.LIMITS.bio.max, 280);
  assert.deepEqual(rules.LIMITS.ideaTitle, { min: 3, max: 120 });
  assert.equal(rules.LIMITS.ideaBody.max, 2000);
  assert.equal(rules.LIMITS.caption.max, 500);
  assert.equal(rules.LIMITS.threadTitle.max, 140);
  assert.equal(rules.LIMITS.threadBody.max, 4000);
  assert.equal(rules.LIMITS.comment.max, 2000);
  assert.equal(rules.LIMITS.reportDetail.max, 500);
});
