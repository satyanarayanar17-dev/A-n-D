const { test } = require('node:test');
const assert = require('node:assert/strict');
require('ts-node/register/transpile-only');
const { MemberLimits, MEMBER_LIMITS, ANONYMOUS_LIMITS } = require('../src/plugins/after-hours/limits');
const { toId, pageSize, pageSkip, success, fail } = require('../src/plugins/after-hours/results');
const { renderMail } = require('../src/plugins/mail/templates');
const { dedupeKeys } = require('../src/plugins/mail/mail-keys');
const { localAccountLink } = require('../src/plugins/operations-dashboard/operations-model');

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;
const WEEK = 7 * DAY;

/** A limiter on a clock the test controls. */
function limiter(start = 1_000_000) {
  let now = start;
  return { limits: new MemberLimits(() => now), advance: ms => { now += ms; } };
}
const uses = (limits, member, action, times) => Array.from({ length: times }, () => limits.take(member, action));
const allowedCount = results => results.filter(Boolean).length;

test('the documented limits are in the table', () => {
  const rules = (action) => MEMBER_LIMITS[action].map(rule => [rule.limit, rule.windowMs]);
  assert.deepEqual(rules('vote'), [[30, MINUTE]]);
  assert.deepEqual(rules('comment'), [[6, MINUTE], [60, DAY]]);
  assert.deepEqual(rules('thread'), [[3, HOUR]]);
  assert.deepEqual(rules('fit'), [[3, DAY]]);
  assert.deepEqual(rules('upload'), [[5, HOUR]]);
  assert.deepEqual(rules('report'), [[10, DAY]]);
  assert.deepEqual(rules('idea'), [[5, WEEK]]);
  assert.deepEqual(rules('rsvp'), [[20, MINUTE]]);
  assert.deepEqual(ANONYMOUS_LIMITS.invitationPerToken, { limit: 20, windowMs: 15 * MINUTE });
});

test('every action allows exactly its limit inside the window and recovers when the window passes', () => {
  for (const [action, [rule]] of Object.entries(MEMBER_LIMITS).filter(([, rules]) => rules.length === 1)) {
    const { limits, advance } = limiter();
    assert.equal(allowedCount(uses(limits, 'm1', action, rule.limit + 5)), rule.limit, `${action} allows ${rule.limit}`);
    assert.equal(limits.take('m1', action), false, `${action} stays refused inside the window`);
    advance(rule.windowMs - 1);
    assert.equal(limits.take('m1', action), false, `${action} still refused one millisecond before the window ends`);
    advance(2);
    assert.equal(limits.take('m1', action), true, `${action} is allowed again once the window has passed`);
  }
});

test('limits are per member and per action', () => {
  const { limits } = limiter();
  assert.equal(allowedCount(uses(limits, 'a', 'thread', 5)), 3);
  assert.equal(limits.take('b', 'thread'), true, 'another member has their own allowance');
  assert.equal(limits.take('a', 'idea'), true, 'another action has its own allowance');
  // 7 and "7" are the same member.
  assert.deepEqual([limits.take(7, 'thread'), limits.take('7', 'thread'), limits.take(7, 'thread'), limits.take('7', 'thread')], [true, true, true, false]);
});

test('comments have two windows: six a minute and sixty a day', () => {
  const minute = limiter();
  assert.equal(allowedCount(uses(minute.limits, 'm', 'comment', 7)), 6, 'the minute window stops the seventh');
  minute.advance(MINUTE + 1);
  assert.equal(minute.limits.take('m', 'comment'), true, 'the minute window recovers');

  // Six a minute for fifteen minutes: the day window ends it at exactly sixty.
  const day = limiter();
  let allowed = 0;
  for (let step = 0; step < 15; step++) {
    allowed += allowedCount(uses(day.limits, 'm', 'comment', 6));
    day.advance(MINUTE + 1);
  }
  assert.equal(allowed, 60, 'sixty in the day, however it is spread');
  day.advance(DAY);
  assert.equal(day.limits.take('m', 'comment'), true, 'a new day starts fresh');
});

test('a refused request still counts against the longer window, which is the point of a limit', () => {
  const { limits, advance } = limiter();
  let allowed = 0;
  // Ten attempts a minute: six get through, four are refused, but all ten count toward the day, so the day runs out after six minutes.
  for (let step = 0; step < 8; step++) {
    allowed += allowedCount(uses(limits, 'm', 'comment', 10));
    advance(MINUTE + 1);
  }
  assert.equal(allowed, 36);
});

test('typed payload helpers and id parsing', () => {
  assert.deepEqual(success({ poll: null }), { ok: true, code: 'OK', message: 'OK', poll: null });
  assert.deepEqual(fail('NOT_FOUND', 'Missing.'), { ok: false, code: 'NOT_FOUND', message: 'Missing.' });
  assert.equal(toId('12'), 12);
  assert.equal(toId(12), 12);
  for (const bad of ['0', '-1', '1.5', '01', 'abc', '', '12 ', ' 12', '2147483648', '99999999999', null, undefined, {}, [], '1e3', '0x10']) assert.equal(toId(bad), null, String(bad));
  assert.equal(pageSize(undefined, 20, 50), 20);
  assert.equal(pageSize(500, 20, 50), 50);
  assert.equal(pageSize(-3, 20, 50), 20);
  assert.equal(pageSize(0, 20, 50), 20);
  assert.equal(pageSize(7, 20, 50), 7);
  assert.equal(pageSkip(undefined), 0);
  assert.equal(pageSkip(-5), 0);
  assert.equal(pageSkip(30), 30);
});

const env = { shopOrigin: 'http://127.0.0.1:3000', cookieSecret: 'TEST_ONLY_COOKIE_SECRET_NEVER_USED_BY_A_SERVER', nowMs: Date.UTC(2026, 10, 12, 10, 0, 0) };

test('the After Hours mail: invitation (member and guest), thread reply and drop-live, all with links on the shop origin', () => {
  const member = renderMail('community-invitation', 'a@example.invalid', { variant: 'member', inviteToken: 'tok-1', displayName: 'Maya L.' }, env);
  assert.equal(member.subject, 'Welcome to A&D After Hours');
  assert.equal(member.url, 'http://127.0.0.1:3000/after-hours/join?invite=tok-1');
  assert.match(member.text, /Maya L\./);
  const guest = renderMail('community-invitation', 'a@example.invalid', { variant: 'guest', inviteToken: 'tok-2' }, env);
  assert.equal(guest.subject, 'Your A&D After Hours invitation');
  assert.match(guest.text, /Create your account with this email address/);
  assert.throws(() => renderMail('community-invitation', 'a@example.invalid', { variant: 'other', inviteToken: 'tok' }, env));
  assert.throws(() => renderMail('community-invitation', 'a@example.invalid', { variant: 'guest' }, env), /inviteToken/);

  const reply = renderMail('thread-reply', 'a@example.invalid', { threadId: 42, threadTitle: 'Styling "Cloud Nine"', replierName: 'Sky <b>' }, env);
  assert.equal(reply.url, 'http://127.0.0.1:3000/after-hours/discuss/42', 'the storefront route is discuss/[id]');
  assert.ok(!reply.html.includes('<b>'), 'member-written names are escaped');
  const live = renderMail('notify-drop-live', 'a@example.invalid', { dropSlug: 'identity', dropName: 'Identity' }, env);
  assert.equal(live.url, 'http://127.0.0.1:3000/drops/identity');
  assert.match(live.headers['List-Unsubscribe'], /\/notify\/unsubscribe\?token=/);

  // Every link the Dashboard may open is on its allowlist (and the thread link is exactly what the template builds).
  for (const mail of [member, guest, reply]) {
    const allowed = localAccountLink(mail.url);
    assert.equal(allowed, mail.url, mail.url);
  }
});

test('mail dedupe keys make the invitation once-per-customer and replies once-per-hour', () => {
  assert.equal(dedupeKeys.communityInvitation(42), 'community-invitation:42');
  const noon = Date.UTC(2026, 10, 12, 12, 0, 0);
  assert.equal(dedupeKeys.threadReply(9, 3, noon), dedupeKeys.threadReply(9, 3, noon + 59 * MINUTE));
  assert.notEqual(dedupeKeys.threadReply(9, 3, noon), dedupeKeys.threadReply(9, 3, noon + HOUR));
  assert.notEqual(dedupeKeys.threadReply(9, 3, noon), dedupeKeys.threadReply(9, 4, noon), 'per recipient');
  assert.notEqual(dedupeKeys.threadReply(9, 3, noon), dedupeKeys.threadReply(10, 3, noon), 'per thread');
  assert.equal(dedupeKeys.dropLive('identity', 5), 'drop-live:identity:5');
});
