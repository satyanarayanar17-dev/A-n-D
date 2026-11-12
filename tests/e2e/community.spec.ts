import { test, expect } from '@playwright/test';
import { randomBytes } from 'node:crypto';
import { ApiClient, adminClient, customerPassword, messageUrl, uniqueEmail, verifiedCustomer } from './helpers';
import { guestCheckout, messagesFor, simulatePayment, sql, waitForMessages } from './checkout-helpers';
import {
  ahMe, castVote, cleanupCommunity, createThread, DAY, eventFields, fixtureProduct, HOUR, iso, ideaFields, imageFixture, Member, newMember, openPoll, pollFields, postComment, publishedEvent,
  rsvp, saveEvent, savePoll, setEventStatus, setLevel, setPollStatus, short, upload, uploadImage, MINUTE, commentFields, getMedia,
} from './community-helpers';

// The After Hours community, Shop side (docs/development/after-hours-api.md). Everything here goes through the Shop and
// Admin APIs and the REST upload route on port 3001; no storefront is needed. The worker must run (mail, sweep).

let admin: ApiClient;
let variantId: string;
const productsToDelete: string[] = [];
let A: Member; let B: Member; let C: Member; let D: Member;
const extraMembers: Member[] = [];

test.beforeAll(async () => {
  admin = await adminClient();
  const product = await fixtureProduct(admin, 80);
  productsToDelete.push(product.productId);
  variantId = product.variant.id;
  [A, B, C, D] = await Promise.all(['comma', 'commb', 'commc', 'commd'].map(label => newMember(admin, variantId, label)));
});
test.afterAll(async () => {
  await cleanupCommunity([A, B, C, D, ...extraMembers].filter(Boolean).map(member => member.id));
  for (const id of productsToDelete) await admin.query('mutation($id:ID!){deleteProduct(id:$id){result}}', { id });
});

const typed = async (client: ApiClient, query: string, name: string) => {
  const payload = await client.raw(query);
  expect(payload.errors, `${name} must never be a GraphQL error: ${JSON.stringify(payload.errors)}`).toBeUndefined();
  return payload.data[name];
};

test('gating: a guest, a non-buyer and a stranger get typed answers, never GraphQL errors; the public teaser needs no sign-in', async () => {
  const guest = new ApiClient();
  const memberOperations: Array<[string, string]> = [
    ['ahMyCommunity', '{ahMyCommunity{ok code message eligible member{id}}}'],
    ['ahPolls', '{ahPolls{ok code message polls{id}}}'],
    ['ahPoll', '{ahPoll(slug:"anything"){ok code message poll{id}}}'],
    ['ahEvents', '{ahEvents{ok code message events{id}}}'],
    ['ahEvent', '{ahEvent(slug:"anything"){ok code message event{id}}}'],
    ['ahFits', '{ahFits{ok code message total fits{id}}}'],
    ['ahMyFits', '{ahMyFits{ok code message fits{id}}}'],
    ['ahThreads', '{ahThreads{ok code message total threads{id}}}'],
    ['ahThread', '{ahThread(id:"1"){ok code message thread{id}}}'],
    ['ahComments', '{ahComments(threadId:"1"){ok code message comments{id}}}'],
    ['ahMyIdeas', '{ahMyIdeas{ok code message ideas{id}}}'],
    ['ahLeaderboard', '{ahLeaderboard(eventId:"1"){ok code message leaderboard{eventId}}}'],
    ['ahCastVote', 'mutation{ahCastVote(pollId:"1",optionIds:["1"]){ok code message poll{id}}}'],
    ['ahSubmitIdea', 'mutation{ahSubmitIdea(input:{kind:"IDEA",title:"A fine idea",body:"A fine idea body text."}){ok code message idea{id}}}'],
    ['ahRsvp', 'mutation{ahRsvp(eventId:"1",status:"GOING"){ok code message rsvp{id}}}'],
    ['ahSubmitFit', 'mutation{ahSubmitFit(input:{mediaId:"x",consentToFeature:false}){ok code message fit{id}}}'],
    ['ahReactToFit', 'mutation{ahReactToFit(fitId:"1",on:true){ok code message fit{id}}}'],
    ['ahCreateThread', 'mutation{ahCreateThread(input:{category:"GENERAL",title:"A fine thread",body:"A fine thread body."}){ok code message thread{id}}}'],
    ['ahPostComment', 'mutation{ahPostComment(threadId:"1",body:"hello there"){ok code message comment{id}}}'],
    ['ahReport', 'mutation{ahReport(targetType:"THREAD",targetId:"1",reason:"SPAM"){ok code message}}'],
    ['ahUpdateProfile', 'mutation{ahUpdateProfile(input:{city:"Somewhere"}){ok code message member{id}}}'],
    ['ahAcceptConduct', 'mutation{ahAcceptConduct{ok code message member{id}}}'],
  ];
  for (const [name, query] of memberOperations) expect(await typed(guest, query, name), `guest: ${name}`).toMatchObject({ ok: false, code: 'SIGN_IN_REQUIRED' });

  // A verified account with no order yet: NOT_ELIGIBLE on the identity call, NOT_A_MEMBER on everything else.
  const nonBuyer = await verifiedCustomer(admin, 'nonbuyer');
  expect(await ahMe(nonBuyer.client)).toMatchObject({ ok: false, code: 'NOT_ELIGIBLE', eligible: false, member: null });
  for (const [name, query] of memberOperations.filter(([name]) => name !== 'ahMyCommunity')) {
    expect(await typed(nonBuyer.client, query, name), `non-buyer: ${name}`).toMatchObject({ ok: false, code: 'NOT_A_MEMBER' });
  }
  expect(await typed(nonBuyer.client, '{ahMyCommunity{ok code}}', 'ahMyCommunity')).toMatchObject({ ok: false, code: 'NOT_ELIGIBLE' });
  expect((await sql('SELECT count(*)::int AS count FROM ah_member m JOIN customer c ON c.id = m."customerId" WHERE c."emailAddress" = $1', [nonBuyer.email]))[0].count, 'asking never creates a member for a non-buyer').toBe(0);

  // Public: no sign-in, nothing private.
  const teaser = await typed(guest, '{ahPublicTeaser{ok code teaser{memberCount openPolls{title closesAt optionCount} upcomingEvents{slug title kind startsAt city isChallenge}}}}', 'ahPublicTeaser');
  expect(teaser.ok).toBe(true);
  expect(teaser.teaser.memberCount % 5, 'the member count is floored to a multiple of 5').toBe(0);
  expect(JSON.stringify(teaser)).not.toMatch(/venue|Meet at the blue door|email|@/i);
  // An unknown invitation is one uniform answer.
  for (const token of ['x', 'A'.repeat(43), '', 'not a token at all']) {
    expect(await typed(guest, `{ahInvitation(token:${JSON.stringify(token)}){ok code message invitation{status}}}`, 'ahInvitation')).toMatchObject({ ok: false, code: 'INVALID_OR_EXPIRED', invitation: null });
  }

  // REST: the Authenticated guard answers before any body is read.
  expect((await upload(undefined, { file: { bytes: await imageFixture(), filename: 'a.jpg', type: 'image/jpeg' } })).status).toBe(403);
  expect((await fetch('http://127.0.0.1:3001/community/media/00000000-0000-4000-8000-000000000000')).status).toBe(403);
  const nonBuyerUpload = await upload(nonBuyer.client.token, { file: { bytes: await imageFixture(), filename: 'a.jpg', type: 'image/jpeg' } });
  expect(nonBuyerUpload.status).toBe(403);
  expect(nonBuyerUpload.body).toMatchObject({ ok: false, code: 'NOT_A_MEMBER' });
});

test('membership follows the first paid order: member, invitation, one mail, audit; and the invitation link works for the owner', async () => {
  const me = await ahMe(A.client);
  expect(me).toMatchObject({ ok: true, code: 'OK', eligible: true });
  expect(me.member).toMatchObject({ level: 'MEMBER', status: 'ACTIVE', conductAccepted: false, notifyReplies: true });
  expect(me.member!.displayName).toMatch(/^(Local T\.( \d+)?|Member \d+)$/);
  expect(me.member!.capabilities).toEqual(['VOTE', 'RSVP', 'SUBMIT_IDEA', 'SUBMIT_FIT', 'REACT', 'CREATE_THREAD', 'COMMENT', 'REPORT']);

  const [mail] = await waitForMessages(admin, A.email, 'community-invitation');
  const link = new URL(mail.url);
  expect(link.origin + link.pathname).toBe('http://127.0.0.1:3000/after-hours/join');
  expect(mail.subject).toBe('Welcome to A&D After Hours');
  const invite = link.searchParams.get('invite')!;
  expect(invite).toMatch(/^[A-Za-z0-9_-]{43}$/);
  await new Promise(resolve => setTimeout(resolve, 1500));
  expect((await messagesFor(admin, A.email)).filter(message => message.kind === 'community-invitation'), 'one invitation mail per customer, however often membership is ensured').toHaveLength(1);
  await ahMe(A.client);
  await ahMe(A.client);

  const rows = await sql(`SELECT i.status, i."tokenHash", m.id AS "memberId", m.level, m.status AS "memberStatus", m."firstOrderId" IS NOT NULL AS "hasOrder"
    FROM ah_invitation i JOIN customer c ON c.id = i."customerId" JOIN ah_member m ON m."customerId" = c.id WHERE c."emailAddress" = $1`, [A.email]);
  expect(rows).toHaveLength(1);
  expect(rows[0]).toMatchObject({ status: 'ACCEPTED', level: 'MEMBER', memberStatus: 'ACTIVE', hasOrder: true });
  expect(rows[0].tokenHash, 'only a hash of the token is stored').toMatch(/^[0-9a-f]{64}$/);
  expect(JSON.stringify(rows[0])).not.toContain(invite);
  const outbox = await sql(`SELECT data FROM mail_outbox WHERE kind = 'community-invitation' AND recipient = $1`, [A.email]);
  expect(outbox[0].data, 'the token is scrubbed from the mail row once sent').toEqual({ scrubbed: true });

  const view = await new ApiClient().query(`query($t:String!){ahInvitation(token:$t){ok code invitation{status accountRequired emailMasked displayName claim{emailAddress}}}}`, { t: invite });
  expect(view.ahInvitation).toMatchObject({ ok: true, code: 'OK', invitation: { status: 'ACCEPTED', accountRequired: false, displayName: me.member!.displayName, claim: null } });
  expect(view.ahInvitation.invitation.emailMasked).toMatch(/^c\*\*\*@example\.invalid$/);

  const audit = await admin.query('{ahAuditLog(action:"MEMBER_CREATED",take:100){items{action targetType targetId actorName}}}');
  expect(audit.ahAuditLog.items.some((item: any) => item.targetType === 'MEMBER' && String(item.targetId) === A.id && item.actorName === 'system')).toBe(true);
});

test('a guest order creates a pending invitation; claiming the account (register without a password, verify with one) makes the member', async () => {
  const email = uniqueEmail('claim');
  const guest = new ApiClient();
  const order = await guestCheckout(guest, variantId, email, 1, { firstName: 'Maya', lastName: 'Claimer' });
  const paid = await simulatePayment(guest, order.id, 'success');
  expect(paid.success).toBe(true);
  const customerId = order.customer!.id;

  const [mail] = await waitForMessages(admin, email, 'community-invitation');
  expect(mail.subject).toBe('Your A&D After Hours invitation');
  expect(new URL(mail.url).pathname).toBe('/after-hours/join');
  const invite = new URL(mail.url).searchParams.get('invite')!;
  const anonymous = new ApiClient();
  const pending = await anonymous.query(`query($t:String!){ahInvitation(token:$t){ok code invitation{status accountRequired emailMasked displayName expiresAt claim{emailAddress firstName lastName}}}}`, { t: invite });
  expect(pending.ahInvitation).toMatchObject({ ok: true, invitation: { status: 'PENDING', accountRequired: true, displayName: null, claim: { emailAddress: email.toLowerCase(), firstName: 'Maya', lastName: 'Claimer' } } });
  expect(new Date(pending.ahInvitation.invitation.expiresAt).getTime()).toBeGreaterThan(Date.now() + 29 * DAY);
  expect((await sql('SELECT count(*)::int AS count FROM ah_member WHERE "customerId" = $1', [customerId]))[0].count, 'a guest order creates no member').toBe(0);
  // The guest's own session is not a member either.
  expect(await ahMe(guest)).toMatchObject({ ok: false, code: 'SIGN_IN_REQUIRED' });

  // The claim: register without a password and with the order's names, verify with a password.
  const claimant = new ApiClient();
  const claim = pending.ahInvitation.invitation.claim;
  const registered = await claimant.query('mutation($input:RegisterCustomerInput!){registerCustomerAccount(input:$input){__typename ... on Success{success}}}', { input: { emailAddress: claim.emailAddress, firstName: claim.firstName, lastName: claim.lastName } });
  expect(registered.registerCustomerAccount.__typename).toBe('Success');
  const verifyUrl = await messageUrl(admin, email, '/account/verify');
  const verified = await claimant.query('mutation($token:String!,$password:String!){verifyCustomerAccount(token:$token,password:$password){__typename ... on CurrentUser{id}}}', { token: new URL(verifyUrl).searchParams.get('token')!, password: customerPassword });
  expect(verified.verifyCustomerAccount.__typename).toBe('CurrentUser');
  // AccountVerifiedEvent completes the invitation without anyone opening After Hours.
  await expect.poll(async () => (await sql('SELECT i.status, (SELECT count(*)::int FROM ah_member m WHERE m."customerId" = i."customerId") AS members FROM ah_invitation i WHERE i."customerId" = $1', [customerId]))[0], { timeout: 15_000 })
    .toEqual({ status: 'ACCEPTED', members: 1 });
  const me = await ahMe(claimant);
  expect(me).toMatchObject({ ok: true, member: { level: 'MEMBER', status: 'ACTIVE' } });
  expect(me.member!.displayName).toMatch(/^(Maya C\.( \d+)?|Member \d+)$/);
  const after = await anonymous.query(`query($t:String!){ahInvitation(token:$t){ok invitation{status accountRequired claim{emailAddress}}}}`, { t: invite });
  expect(after.ahInvitation.invitation).toMatchObject({ status: 'ACCEPTED', accountRequired: false, claim: null });
  expect((await messagesFor(admin, email)).filter(message => message.kind === 'community-invitation')).toHaveLength(1);
});

test('a suspended member is shut out of everything (reads, writes, uploads, images) until restored; every decision is audited', async () => {
  const media = await uploadImage(B);
  expect((await ahMe(B.client)).ok).toBe(true);
  const tooShort = await admin.query('mutation($id:ID!){ahSuspendMember(memberId:$id,reason:"no"){ok code message}}', { id: B.id });
  expect(tooShort.ahSuspendMember).toMatchObject({ ok: false, code: 'INVALID_INPUT' });
  const suspended = await admin.query('mutation($id:ID!){ahSuspendMember(memberId:$id,reason:"Automated test suspension"){ok code message}}', { id: B.id });
  expect(suspended.ahSuspendMember).toMatchObject({ ok: true, code: 'OK' });
  expect(await ahMe(B.client)).toMatchObject({ ok: false, code: 'SUSPENDED', member: null });
  for (const query of ['{ahPolls{ok code}}', '{ahEvents{ok code}}', '{ahFits{ok code}}', '{ahThreads{ok code}}', '{ahMyIdeas{ok code}}', 'mutation{ahCastVote(pollId:"1",optionIds:["1"]){ok code}}', 'mutation{ahReport(targetType:"THREAD",targetId:"1",reason:"SPAM"){ok code}}']) {
    const name = /ah\w+/.exec(query)![0];
    expect(await typed(B.client, query, name), name).toMatchObject({ ok: false, code: 'SUSPENDED' });
  }
  expect((await upload(B.client.token, { file: { bytes: await imageFixture(), filename: 'a.jpg', type: 'image/jpeg' } }))).toMatchObject({ status: 403, body: { code: 'SUSPENDED' } });
  expect((await getMedia(B.client.token, media)).status, 'even the owner cannot fetch their image while suspended').toBe(404);
  const again = await admin.query('mutation($id:ID!){ahSuspendMember(memberId:$id,reason:"Automated test suspension"){ok code}}', { id: B.id });
  expect(again.ahSuspendMember.ok, 'suspending twice is harmless').toBe(true);

  const restored = await admin.query('mutation($id:ID!){ahRestoreMember(memberId:$id,reason:"Automated test restore"){ok code message}}', { id: B.id });
  expect(restored.ahRestoreMember.ok).toBe(true);
  expect((await ahMe(B.client)).ok).toBe(true);
  const list = await admin.query(`{ahMembers(search:${JSON.stringify(B.email)},take:5){totalItems items{id email level status displayName suspendedAt suspendedReason}}}`);
  expect(list.ahMembers.items[0]).toMatchObject({ id: B.id, email: B.email, status: 'ACTIVE', suspendedAt: null, suspendedReason: null });
  const audit = await admin.query('{ahAuditLog(targetType:"MEMBER",take:100){items{action targetId detail}}}');
  const mine = audit.ahAuditLog.items.filter((item: any) => String(item.targetId) === B.id).map((item: any) => item.action);
  expect(mine).toEqual(expect.arrayContaining(['MEMBER_SUSPENDED', 'MEMBER_RESTORED']));
  expect(JSON.stringify(audit.ahAuditLog.items.find((item: any) => item.action === 'MEMBER_SUSPENDED' && String(item.targetId) === B.id).detail)).toContain('Automated test suspension');
});

test('profile: display name rules (unique, reserved, plain text), side, clearing fields, and the conduct acceptance', async () => {
  const name = `Skye ${short().replace(/[0-9]/g, 'k')}`;
  const update = (client: ApiClient, input: Record<string, unknown>) => client.query('mutation($input:AhProfileInput!){ahUpdateProfile(input:$input){ok code message member{displayName side city bio notifyReplies}}}', { input }).then(data => data.ahUpdateProfile);
  expect(await update(C.client, { displayName: name, side: 'Angels', city: 'Testville', bio: 'Collects quiet layers.' })).toMatchObject({ ok: true, member: { displayName: name, side: 'angels', city: 'Testville', bio: 'Collects quiet layers.' } });
  expect(await update(D.client, { displayName: name.toUpperCase() }), 'names are compared without case').toMatchObject({ ok: false, code: 'DISPLAY_NAME_TAKEN' });
  expect(await update(D.client, { displayName: ` ${name}.  ` })).toMatchObject({ ok: false, code: 'DISPLAY_NAME_TAKEN' });
  for (const reserved of ['Moderator', 'admin', 'Official A&D', 'Staff 7']) expect(await update(D.client, { displayName: reserved }), reserved).toMatchObject({ ok: false, code: 'DISPLAY_NAME_RESERVED' });
  expect(await update(D.client, { displayName: 'visit shop.example.com' })).toMatchObject({ ok: false, code: 'TEXT_REJECTED' });
  expect(await update(D.client, { displayName: 'x' })).toMatchObject({ ok: false, code: 'INVALID_INPUT' });
  expect(await update(D.client, { bio: 'write me at someone@example.com' })).toMatchObject({ ok: false, code: 'TEXT_REJECTED' });
  expect(await update(D.client, { bio: 'x'.repeat(281) })).toMatchObject({ ok: false, code: 'INVALID_INPUT' });
  expect(await update(D.client, { side: 'neither' })).toMatchObject({ ok: false, code: 'INVALID_INPUT' });
  expect(await update(C.client, { city: '', bio: '', side: '', notifyReplies: true })).toMatchObject({ ok: true, member: { city: null, bio: null, side: null } });
  expect(await update(C.client, {}), 'an empty update changes nothing').toMatchObject({ ok: true });
  const conduct = await C.client.query('mutation{ahAcceptConduct{ok code member{conductAccepted}}}');
  expect(conduct.ahAcceptConduct).toMatchObject({ ok: true, member: { conductAccepted: true } });
  // The member's own record and the staff list agree.
  const list = await admin.query(`{ahMembers(search:${JSON.stringify(name)}){items{displayName conductAccepted level}}}`);
  expect(list.ahMembers.items[0]).toMatchObject({ displayName: name, conductAccepted: true, level: 'MEMBER' });
});

test.describe('polls', () => {
  test('staff rules: forward-only status, opening needs two options and a future close, drafts only are editable', async () => {
    const lonely = await savePoll(admin, { options: [{ label: 'Only one' }] });
    expect(lonely.ok, JSON.stringify(lonely)).toBe(true);
    expect(await setPollStatus(admin, lonely.poll!.id, 'OPEN')).toMatchObject({ ok: false, code: 'TOO_FEW_OPTIONS', poll: null });
    const lapsed = await savePoll(admin, { opensAt: iso(-2 * HOUR), closesAt: iso(-HOUR) });
    expect(lapsed.ok).toBe(true);
    expect(await setPollStatus(admin, lapsed.poll!.id, 'OPEN')).toMatchObject({ ok: false, code: 'CLOSE_NOT_IN_FUTURE' });
    expect(await savePoll(admin, { opensAt: iso(HOUR), closesAt: iso(MINUTE) })).toMatchObject({ ok: false, code: 'INVALID_INPUT' });
    expect(await savePoll(admin, { maxChoices: 4 })).toMatchObject({ ok: false, code: 'INVALID_INPUT' });
    expect(await savePoll(admin, { options: [{ label: 'See https://example.com' }, { label: 'Two' }] })).toMatchObject({ ok: false, code: 'TEXT_REJECTED' });
    expect(await savePoll(admin, { minLevel: 'KING' })).toMatchObject({ ok: false, code: 'INVALID_INPUT' });

    const draft = await savePoll(admin);
    expect(await setPollStatus(admin, draft.poll!.id, 'CLOSED')).toMatchObject({ ok: false, code: 'INVALID_STATE' });
    const edited = await admin.query('mutation($input:AhPollInput!){ahSavePoll(input:$input){ok code poll{title options{label}}}}', { input: { id: draft.poll!.id, title: 'Edited while still a draft', opensAt: iso(-MINUTE), closesAt: iso(HOUR), options: [{ label: 'One' }, { label: 'Two' }] } });
    expect(edited.ahSavePoll).toMatchObject({ ok: true, poll: { title: 'Edited while still a draft', options: [{ label: 'One' }, { label: 'Two' }] } });
    expect((await setPollStatus(admin, draft.poll!.id, 'OPEN')).ok).toBe(true);
    expect(await setPollStatus(admin, draft.poll!.id, 'DRAFT')).toMatchObject({ ok: false, code: 'INVALID_STATE' });
    const locked = await admin.query('mutation($input:AhPollInput!){ahSavePoll(input:$input){ok code}}', { input: { id: draft.poll!.id, title: 'Too late to edit', opensAt: iso(-MINUTE), closesAt: iso(HOUR), options: [{ label: 'One' }] } });
    expect(locked.ahSavePoll).toMatchObject({ ok: false, code: 'INVALID_STATE' });
    for (const next of ['CLOSED', 'PUBLISHED', 'ARCHIVED']) expect((await setPollStatus(admin, draft.poll!.id, next)).ok, next).toBe(true);
    expect(await setPollStatus(admin, draft.poll!.id, 'OPEN')).toMatchObject({ ok: false, code: 'INVALID_STATE' });
    const drafts = await A.client.query('{ahPolls{ok polls{slug status}}}');
    expect(drafts.ahPolls.polls.map((poll: any) => poll.slug)).not.toContain(lonely.poll!.slug);
    expect((await A.client.query(`{ahPoll(slug:${JSON.stringify(lonely.poll!.slug)}){ok code}}`)).ahPoll, 'a draft is invisible to members').toMatchObject({ ok: false, code: 'NOT_FOUND' });
  });

  test('voting: maxChoices, duplicates, foreign options, revote replaces, results appear after voting, and parallel votes never exceed the limit', async () => {
    const poll = await openPoll(admin, { maxChoices: 2 });
    const [o1, o2, o3] = poll.options.map(option => option.id);
    const other = await openPoll(admin, { options: [{ label: 'Elsewhere' }, { label: 'Else' }] });

    // Before voting (AFTER_VOTE) the results are hidden.
    const before = (await C.client.query(`query($slug:String!){ahPoll(slug:$slug){ok poll{${pollFields}}}}`, { slug: poll.slug })).ahPoll.poll;
    expect(before).toMatchObject({ resultsVisible: false, totalVoters: null, myOptionIds: [], canVote: true, lockedReason: null, maxChoices: 2 });
    for (const option of before.options) expect(option).toMatchObject({ votes: null, sharePercent: null });

    expect(await castVote(A.client, poll.id, [])).toMatchObject({ ok: false, code: 'NO_CHOICE' });
    expect(await castVote(A.client, poll.id, [o1, o2, o3])).toMatchObject({ ok: false, code: 'TOO_MANY_CHOICES' });
    expect(await castVote(A.client, poll.id, [o1, o1])).toMatchObject({ ok: false, code: 'DUPLICATE_OPTION' });
    expect(await castVote(A.client, poll.id, [other.options[0].id])).toMatchObject({ ok: false, code: 'INVALID_OPTION' });
    expect(await castVote(A.client, poll.id, ['not-an-id'])).toMatchObject({ ok: false, code: 'INVALID_OPTION' });
    expect(await castVote(A.client, '987654321', [o1])).toMatchObject({ ok: false, code: 'NOT_FOUND' });
    expect(await castVote(new ApiClient(), poll.id, [o1])).toMatchObject({ ok: false, code: 'SIGN_IN_REQUIRED' });

    const first = await castVote(A.client, poll.id, [o1, o3]);
    expect(first).toMatchObject({ ok: true, poll: { resultsVisible: true, totalVoters: 1 } });
    expect([...first.poll!.myOptionIds].sort()).toEqual([o1, o3].sort());
    expect(first.poll!.options.map(option => option.votes)).toEqual([1, 0, 1]);
    // Revoting replaces the choice entirely.
    const revote = await castVote(A.client, poll.id, [o2]);
    expect(revote.poll!.myOptionIds).toEqual([o2]);
    expect(revote.poll!.options.map(option => option.votes)).toEqual([0, 1, 0]);
    expect(revote.poll!.totalVoters).toBe(1);
    expect((await castVote(B.client, poll.id, [o2])).poll!.options.map(option => option.sharePercent)).toEqual([0, 100, 0]);
    // C has not voted: still hidden for C, visible for the staff totals.
    expect((await C.client.query(`query($slug:String!){ahPoll(slug:$slug){poll{resultsVisible totalVoters}}}`, { slug: poll.slug })).ahPoll.poll).toMatchObject({ resultsVisible: false, totalVoters: null });
    const results = await admin.query('query($status:String){ahPollResults(status:$status,take:200){id totalVoters options{label votes}}}', { status: 'OPEN' });
    expect(results.ahPollResults.find((entry: any) => entry.id === poll.id)).toMatchObject({ totalVoters: 2 });

    // Parallel votes by one member: serialised, so the outcome is always one of the requests and never more than maxChoices.
    const requests = [[o1], [o2], [o3], [o1, o2], [o2, o3], [o1, o3], [o3, o1], [o2]];
    const outcomes = await Promise.all(requests.map(options => castVote(D.client, poll.id, options)));
    for (const outcome of outcomes) expect(outcome, JSON.stringify(outcome)).toMatchObject({ ok: true });
    const stored = (await sql('SELECT "optionId" FROM ah_poll_vote WHERE "pollId" = $1 AND "memberId" = $2 ORDER BY "optionId"', [poll.id, D.id])).map(row => String(row.optionId));
    expect(stored.length).toBeGreaterThanOrEqual(1);
    expect(stored.length).toBeLessThanOrEqual(2);
    expect(requests.some(options => [...options].sort().join() === [...stored].sort().join()), `stored ${stored} must equal one whole request`).toBe(true);
    const final = (await D.client.query(`query($slug:String!){ahPoll(slug:$slug){poll{myOptionIds}}}`, { slug: poll.slug })).ahPoll.poll;
    expect([...final.myOptionIds].sort()).toEqual([...stored].sort());
  });

  test('the voting window: not yet open, closed by time (even before the sweep), and results appear when it closes', async () => {
    const future = await openPoll(admin, { opensAt: iso(HOUR), closesAt: iso(2 * HOUR) });
    const refused = await castVote(A.client, future.id, [future.options[0].id]);
    expect(refused).toMatchObject({ ok: false, code: 'POLL_NOT_YET_OPEN' });
    const view = (await A.client.query(`query($slug:String!){ahPoll(slug:$slug){ok poll{status canVote lockedReason}}}`, { slug: future.slug })).ahPoll.poll;
    expect(view).toMatchObject({ status: 'OPEN', canVote: false, lockedReason: 'NOT_YET_OPEN' });

    const brief = await openPoll(admin, { opensAt: iso(-MINUTE), closesAt: iso(4_000), resultsVisibility: 'AFTER_CLOSE' });
    const voted = await castVote(A.client, brief.id, [brief.options[0].id]);
    expect(voted).toMatchObject({ ok: true, poll: { resultsVisible: false, totalVoters: null } });
    expect(voted.poll!.options.every(option => option.votes === null), 'AFTER_CLOSE hides the counts even from voters').toBe(true);
    await new Promise(resolve => setTimeout(resolve, 4_600));
    expect(await castVote(B.client, brief.id, [brief.options[1].id])).toMatchObject({ ok: false, code: 'POLL_CLOSED' });
    const closed = (await A.client.query(`query($slug:String!){ahPoll(slug:$slug){poll{${pollFields}}}}`, { slug: brief.slug })).ahPoll.poll;
    expect(closed).toMatchObject({ status: 'CLOSED', canVote: false, lockedReason: 'CLOSED', resultsVisible: true, totalVoters: 1 });
    expect(closed.options.map((option: any) => option.votes)).toEqual([1, 0, 0]);
    // The worker sweep records the close (the database still said OPEN until now).
    await admin.query('mutation{runScheduledTask(id:"ah-hourly-sweep"){success}}');
    await expect.poll(async () => (await sql('SELECT status FROM ah_poll WHERE id = $1', [brief.id]))[0].status, { timeout: 30_000 }).toBe('CLOSED');
  });

  test('minLevel gates voting until staff promote the member', async () => {
    const poll = await openPoll(admin, { minLevel: 'INSIDER' });
    expect(await castVote(A.client, poll.id, [poll.options[0].id])).toMatchObject({ ok: false, code: 'LEVEL_TOO_LOW' });
    expect((await A.client.query(`query($slug:String!){ahPoll(slug:$slug){poll{canVote lockedReason minLevel}}}`, { slug: poll.slug })).ahPoll.poll).toMatchObject({ canVote: false, lockedReason: 'LEVEL_TOO_LOW', minLevel: 'INSIDER' });
    expect(await setLevel(admin, A.id, 'KING')).toMatchObject({ ok: false, code: 'INVALID_INPUT' });
    expect(await setLevel(admin, A.id, 'INSIDER', 'no')).toMatchObject({ ok: false, code: 'INVALID_INPUT' });
    expect(await setLevel(admin, A.id, 'INSIDER')).toMatchObject({ ok: true });
    expect((await ahMe(A.client)).member!.level).toBe('INSIDER');
    expect(await castVote(A.client, poll.id, [poll.options[0].id])).toMatchObject({ ok: true });
    const audit = await admin.query('{ahAuditLog(action:"MEMBER_LEVEL",take:50){items{targetId detail}}}');
    expect(audit.ahAuditLog.items.some((item: any) => String(item.targetId) === A.id && item.detail.to === 'INSIDER' && item.detail.reason)).toBe(true);
  });
});

test('ideas: plain text only, creative needs a higher level, staff review with a visible note, withdrawal rules, images attach once', async () => {
  const submit = (client: ApiClient, input: Record<string, unknown>) => client.query(`mutation($input:AhIdeaInput!){ahSubmitIdea(input:$input){ok code message idea{${ideaFields}}}}`, { input }).then(data => data.ahSubmitIdea);
  const title = `Capsule ${short().replace(/[0-9]/g, 'p')}`;
  const ok = await submit(C.client, { kind: 'IDEA', title, body: 'A soft neutral capsule with one piece for each side.' });
  expect(ok).toMatchObject({ ok: true, idea: { status: 'SUBMITTED', title, staffNote: null, mediaId: null } });
  for (const body of ['See https://example.com/page for details', 'visit www.example.org now please', 'mail me at maker@example.com please', 'call me on 98765 43210 anytime', 'my address is maker [at] example [dot] com ok', 'check example.com/shop for it']) {
    expect(await submit(C.client, { kind: 'IDEA', title: 'A plain title', body }), body).toMatchObject({ ok: false, code: 'TEXT_REJECTED', idea: null });
  }
  expect(await submit(C.client, { kind: 'IDEA', title: 'ab', body: 'A long enough idea body.' })).toMatchObject({ ok: false, code: 'INVALID_INPUT' });
  expect(await submit(C.client, { kind: 'IDEA', title: 'A plain title', body: 'short' })).toMatchObject({ ok: false, code: 'INVALID_INPUT' });
  expect(await submit(C.client, { kind: 'POEM', title: 'A plain title', body: 'A long enough idea body.' })).toMatchObject({ ok: false, code: 'INVALID_INPUT' });
  expect(await submit(C.client, { kind: 'CREATIVE', title: 'A creative piece', body: 'A creative piece description here.' })).toMatchObject({ ok: false, code: 'LEVEL_TOO_LOW' });
  expect(await setLevel(admin, C.id, 'CREATOR')).toMatchObject({ ok: true });
  const creative = await submit(C.client, { kind: 'CREATIVE', title: 'A creative piece', body: 'A creative piece description here.' });
  expect(creative).toMatchObject({ ok: true, idea: { kind: 'CREATIVE' } });

  // Staff review: forward-only, the note is for the author.
  const review = (id: string, status: string, staffNote: string | null = null) => admin.query('mutation($id:ID!,$status:String!,$note:String){ahReviewIdea(id:$id,status:$status,staffNote:$note){ok code message}}', { id, status, note: staffNote }).then(data => data.ahReviewIdea);
  expect(await review(ok.idea.id, 'ACCEPTED')).toMatchObject({ ok: false, code: 'INVALID_STATE' });
  expect(await review(ok.idea.id, 'UNDER_REVIEW')).toMatchObject({ ok: true });
  expect(await review(ok.idea.id, 'ACCEPTED', 'We love this and will sketch it.')).toMatchObject({ ok: true });
  const mine = (await C.client.query(`{ahMyIdeas{ok ideas{${ideaFields}}}}`)).ahMyIdeas.ideas;
  expect(mine.find((idea: any) => idea.id === ok.idea.id)).toMatchObject({ status: 'ACCEPTED', staffNote: 'We love this and will sketch it.' });
  expect(mine.map((idea: any) => idea.id)).toEqual(expect.arrayContaining([ok.idea.id, creative.idea.id]));
  expect((await C.client.query('mutation($id:ID!){ahWithdrawIdea(id:$id){ok code}}', { id: ok.idea.id })).ahWithdrawIdea).toMatchObject({ ok: false, code: 'INVALID_STATE' });
  expect((await A.client.query('mutation($id:ID!){ahWithdrawIdea(id:$id){ok code}}', { id: creative.idea.id })).ahWithdrawIdea, 'another member cannot see or withdraw it').toMatchObject({ ok: false, code: 'NOT_FOUND' });
  expect((await C.client.query('mutation($id:ID!){ahWithdrawIdea(id:$id){ok code idea{status}}}', { id: creative.idea.id })).ahWithdrawIdea).toMatchObject({ ok: true, idea: { status: 'WITHDRAWN' } });
  const queue = await admin.query('{ahIdeas(status:"ACCEPTED",take:100){totalItems items{id title status staffNote memberName}}}');
  expect(queue.ahIdeas.items.find((idea: any) => idea.id === ok.idea.id)).toMatchObject({ title, status: 'ACCEPTED', staffNote: 'We love this and will sketch it.' });

  // An image: purpose IDEA, one idea only.
  const mediaId = await uploadImage(C, 'IDEA');
  const withImage = await submit(C.client, { kind: 'IDEA', title: 'An idea with a picture', body: 'This idea comes with one reference picture.', mediaId });
  expect(withImage).toMatchObject({ ok: true, idea: { mediaId, mediaUrl: `/community/media/${mediaId}` } });
  expect(await submit(C.client, { kind: 'IDEA', title: 'Reusing the picture', body: 'Trying to attach the same picture twice.', mediaId })).toMatchObject({ ok: false, code: 'MEDIA_NOT_FOUND' });
  const fitImage = await uploadImage(C, 'FIT');
  expect(await submit(C.client, { kind: 'IDEA', title: 'Wrong purpose picture', body: 'A fit photo cannot back an idea.', mediaId: fitImage })).toMatchObject({ ok: false, code: 'MEDIA_NOT_FOUND' });
  const foreign = await uploadImage(A, 'IDEA');
  expect(await submit(C.client, { kind: 'IDEA', title: 'Somebody else picture', body: 'Another member uploaded this picture.', mediaId: foreign })).toMatchObject({ ok: false, code: 'MEDIA_NOT_FOUND' });
  const ownImage = await getMedia(C.client.token, mediaId);
  expect(ownImage.status, 'the owner sees their own pending image').toBe(200);
});

test.describe('events and RSVP', () => {
  const venue = 'Meet at the blue door on Test Street.';
  const view = (client: ApiClient, slug: string) => client.query(`query($slug:String!){ahEvent(slug:$slug){ok code event{${eventFields}}}}`, { slug }).then(data => data.ahEvent);

  test('capacity, waitlist order, promotion on cancel, venue details for going members only, guests', async () => {
    const event = await publishedEvent(admin, { capacity: 2, venueDetails: venue });
    expect(await rsvp(A.client, event.id, 'GOING')).toMatchObject({ ok: true, code: 'OK', rsvp: { status: 'GOING', guests: 0 }, event: { seatsTaken: 1, seatsLeft: 1, venueDetails: venue } });
    expect(await rsvp(B.client, event.id, 'GOING')).toMatchObject({ ok: true, rsvp: { status: 'GOING' }, event: { seatsTaken: 2, seatsLeft: 0 } });
    const waitC = await rsvp(C.client, event.id, 'GOING');
    expect(waitC).toMatchObject({ ok: true, code: 'WAITLISTED', rsvp: { status: 'WAITLIST', waitlistPosition: 1 }, event: { venueDetails: null, waitlistCount: 1 } });
    expect(await rsvp(D.client, event.id, 'GOING')).toMatchObject({ code: 'WAITLISTED', rsvp: { waitlistPosition: 2 } });
    expect(await rsvp(B.client, event.id, 'GOING', { guests: 1 }), 'no room for an extra guest').toMatchObject({ ok: false, code: 'GUESTS_UNAVAILABLE' });
    expect((await view(B.client, event.slug)).event.myRsvp, 'the refused change leaves the RSVP as it was').toMatchObject({ status: 'GOING', guests: 0 });
    expect(await rsvp(A.client, event.id, 'GOING', { guests: 2 })).toMatchObject({ ok: false, code: 'INVALID_INPUT' });
    expect(await rsvp(A.client, event.id, 'MAYBE')).toMatchObject({ ok: false, code: 'INVALID_INPUT' });

    // A cancels: the first in the queue (C) gets the place, D moves up.
    expect(await rsvp(A.client, event.id, 'CANCELLED')).toMatchObject({ ok: true, rsvp: { status: 'CANCELLED' }, event: { venueDetails: null } });
    const promoted = (await view(C.client, event.slug)).event;
    expect(promoted).toMatchObject({ seatsTaken: 2, seatsLeft: 0, venueDetails: venue, myRsvp: { status: 'GOING', waitlistPosition: null } });
    expect((await view(D.client, event.slug)).event.myRsvp).toMatchObject({ status: 'WAITLIST', waitlistPosition: 1 });
    // Cancelling twice is harmless; re-joining goes to the back of the queue.
    expect(await rsvp(A.client, event.id, 'CANCELLED')).toMatchObject({ ok: true });
    expect(await rsvp(A.client, event.id, 'GOING')).toMatchObject({ code: 'WAITLISTED', rsvp: { waitlistPosition: 2 } });
    const staff = await admin.query('query($id:ID!){ahEventRsvps(eventId:$id){memberName email status guests}}', { id: event.id });
    expect(staff.ahEventRsvps.map((row: any) => row.status).sort()).toEqual(['GOING', 'GOING', 'WAITLIST', 'WAITLIST']);
    expect(staff.ahEventRsvps.every((row: any) => row.email.includes('@'))).toBe(true);
    // Staff raising the capacity promotes the waitlist in order, with no member action.
    const raised = await saveEvent(admin, { id: event.id, title: 'Spec event raised', startsAt: iso(2 * DAY), endsAt: iso(2 * DAY + 3 * HOUR), capacity: 3 });
    expect(raised).toMatchObject({ ok: true, event: { capacity: 3, going: 3, waitlist: 1 } });
    expect((await view(D.client, event.slug)).event.myRsvp).toMatchObject({ status: 'GOING' });
    expect((await view(A.client, event.slug)).event.myRsvp).toMatchObject({ status: 'WAITLIST', waitlistPosition: 1 });
  });

  test('capacity is enforced under the event lock: four members racing for two places', async () => {
    const event = await publishedEvent(admin, { capacity: 2 });
    const outcomes = await Promise.all([A, B, C, D].map(member => rsvp(member.client, event.id, 'GOING')));
    for (const outcome of outcomes) expect(outcome.ok, JSON.stringify(outcome)).toBe(true);
    const counts = await sql(`SELECT status, count(*)::int AS count, sum(1 + guests)::int AS seats FROM ah_event_rsvp WHERE "eventId" = $1 GROUP BY status ORDER BY status`, [event.id]);
    expect(counts).toEqual([{ status: 'GOING', count: 2, seats: 2 }, { status: 'WAITLIST', count: 2, seats: 2 }]);
    const positions = outcomes.filter(outcome => outcome.rsvp!.status === 'WAITLIST').map(outcome => outcome.rsvp!.waitlistPosition).sort();
    expect(positions).toEqual([1, 2]);
    // Guests count as seats: a member with a guest takes two.
    const roomy = await publishedEvent(admin, { capacity: 3 });
    expect(await rsvp(A.client, roomy.id, 'GOING', { guests: 1 })).toMatchObject({ rsvp: { status: 'GOING', guests: 1 }, event: { seatsTaken: 2, seatsLeft: 1 } });
    expect(await rsvp(B.client, roomy.id, 'GOING', { guests: 1 }), 'two more seats do not fit').toMatchObject({ code: 'WAITLISTED' });
    expect(await rsvp(C.client, roomy.id, 'GOING')).toMatchObject({ code: 'OK', rsvp: { status: 'GOING' } });
  });

  test('levels, drafts, started events and challenge sides', async () => {
    expect((await setLevel(admin, C.id, 'CREATOR')).ok).toBe(true);
    const insiders = await publishedEvent(admin, { minLevel: 'CREATOR', capacity: 5 });
    expect(await rsvp(D.client, insiders.id, 'GOING')).toMatchObject({ ok: false, code: 'LEVEL_TOO_LOW' });
    const joined = await rsvp(C.client, insiders.id, 'GOING');
    expect(joined, `C is a CREATOR: ${JSON.stringify(joined)}`).toMatchObject({ ok: true, rsvp: { status: 'GOING' } });
    const draft = await saveEvent(admin, {});
    expect(draft.event!.status).toBe('DRAFT');
    expect(await rsvp(A.client, draft.event!.id, 'GOING')).toMatchObject({ ok: false, code: 'NOT_FOUND' });
    expect((await view(A.client, draft.event!.slug))).toMatchObject({ ok: false, code: 'NOT_FOUND' });
    expect(await setEventStatus(admin, draft.event!.id, 'COMPLETED')).toMatchObject({ ok: false, code: 'INVALID_STATE' });

    const started = await publishedEvent(admin, { capacity: 5 });
    await sql(`UPDATE ah_event SET "startsAt" = now() - interval '1 hour', "endsAt" = now() + interval '1 hour' WHERE id = $1`, [started.id]);
    expect(await rsvp(A.client, started.id, 'GOING')).toMatchObject({ ok: false, code: 'EVENT_STARTED' });
    expect((await view(A.client, started.slug)).event).toMatchObject({ canRsvp: false, lockedReason: 'STARTED' });

    const challenge = await publishedEvent(admin, { kind: 'STYLING_CHALLENGE', isChallenge: true, capacity: null, title: `Spec challenge ${short()}` });
    expect((await ahMe(D.client)).member!.side, 'D has no side yet').toBeNull();
    expect(await rsvp(D.client, challenge.id, 'GOING')).toMatchObject({ ok: false, code: 'SIDE_REQUIRED' });
    expect(await rsvp(D.client, challenge.id, 'GOING', { side: 'Demons' })).toMatchObject({ ok: true, rsvp: { status: 'GOING', side: 'demons' } });
    expect(await rsvp(D.client, challenge.id, 'GOING', { side: 'neither' })).toMatchObject({ ok: false, code: 'INVALID_INPUT' });
    expect((await view(D.client, challenge.slug)).event).toMatchObject({ isChallenge: true, seatsLeft: null, challengeClosed: false });
    const upcoming = await A.client.query('{ahEvents{ok events{slug status}}}');
    expect(upcoming.ahEvents.events.map((event: any) => event.slug)).toEqual(expect.arrayContaining([challenge.slug, insiders.slug]));
    expect(upcoming.ahEvents.events.map((event: any) => event.slug)).not.toContain(draft.event!.slug);
    expect((await A.client.query('{ahEvents(scope:"SOMEDAY"){ok code events{slug}}}')).ahEvents).toMatchObject({ ok: false, code: 'INVALID_INPUT', events: [] });
  });

  test('staff: attendance needs a started event, and only a published event can be saved or edited', async () => {
    const event = await publishedEvent(admin, { capacity: 4 });
    const going = await rsvp(A.client, event.id, 'GOING');
    expect(going.ok).toBe(true);
    const rsvpId = going.rsvp!.id;
    const mark = (status: string) => admin.query('mutation($id:ID!,$status:String!){ahMarkAttendance(rsvpId:$id,status:$status){ok code message}}', { id: rsvpId, status }).then(data => data.ahMarkAttendance);
    expect(await mark('ATTENDED')).toMatchObject({ ok: false, code: 'EVENT_NOT_STARTED' });
    expect(await mark('MAYBE')).toMatchObject({ ok: false, code: 'INVALID_INPUT' });
    await sql(`UPDATE ah_event SET "startsAt" = now() - interval '1 hour', "endsAt" = now() + interval '1 hour' WHERE id = $1`, [event.id]);
    expect(await mark('ATTENDED')).toMatchObject({ ok: true });
    expect((await sql('SELECT status FROM ah_event_rsvp WHERE id = $1', [rsvpId]))[0].status).toBe('ATTENDED');
    expect(await mark('NO_SHOW')).toMatchObject({ ok: true });
    expect(await setEventStatus(admin, event.id, 'CANCELLED')).toMatchObject({ ok: true });
    expect(await rsvp(B.client, event.id, 'GOING')).toMatchObject({ ok: false, code: 'EVENT_NOT_OPEN' });
    const edited = await saveEvent(admin, { id: event.id, title: 'Edit a cancelled event' });
    expect(edited).toMatchObject({ ok: false, code: 'INVALID_STATE' });
  });
});

test('discussions: threads, one reply level, locked threads, editing, deleting, reply mail and the notify switch', async () => {
  const created = await createThread(A.client, { category: 'STYLING', title: `Styling Cloud Nine ${short().replace(/[0-9]/g, 'q')}`, body: 'How do you layer this piece for a cool evening?' });
  expect(created).toMatchObject({ ok: true, thread: { status: 'OPEN', commentCount: 0 } });
  const threadId = created.thread!.id;
  expect(await createThread(A.client, { title: 'Look at https://example.com now' })).toMatchObject({ ok: false, code: 'TEXT_REJECTED' });
  expect(await createThread(A.client, { category: 'CITY', title: 'City thread needs a city', body: 'A city thread without a city.' })).toMatchObject({ ok: false, code: 'INVALID_INPUT' });
  expect(await createThread(A.client, { category: 'NOPE' })).toMatchObject({ ok: false, code: 'INVALID_INPUT' });

  const first = await postComment(B.client, threadId, 'I tuck it in and add a long coat.');
  expect(first).toMatchObject({ ok: true, comment: { parentId: null, status: 'VISIBLE', mine: true, canEdit: true } });
  const reply = await postComment(C.client, threadId, 'Same here, with boots.', first.comment!.id);
  expect(reply).toMatchObject({ ok: true, comment: { parentId: first.comment!.id } });
  expect(await postComment(D.client, threadId, 'Replying to a reply.', reply.comment!.id)).toMatchObject({ ok: false, code: 'REPLY_DEPTH' });
  expect(await postComment(D.client, threadId, 'Mail me at me@example.com')).toMatchObject({ ok: false, code: 'TEXT_REJECTED' });
  expect(await postComment(D.client, threadId, '   ')).toMatchObject({ ok: false, code: 'INVALID_INPUT' });
  expect(await postComment(D.client, '987654321', 'Nowhere to post.')).toMatchObject({ ok: false, code: 'NOT_FOUND' });

  // The thread author hears about the first comment, once; the commenter hears about the reply.
  const [toAuthor] = await waitForMessages(admin, A.email, 'thread-reply');
  expect(new URL(toAuthor.url).pathname).toBe(`/after-hours/discuss/${threadId}`);
  expect(toAuthor.subject).toContain('New reply');
  const [toCommenter] = await waitForMessages(admin, B.email, 'thread-reply');
  expect(new URL(toCommenter.url).pathname).toBe(`/after-hours/discuss/${threadId}`);
  expect(await postComment(B.client, threadId, 'Posting in my own thread of replies is quiet.', first.comment!.id), 'replying to yourself sends no mail').toMatchObject({ ok: true });

  const listed = await A.client.query(`query($id:ID!){ahComments(threadId:$id){ok total comments{${commentFields}}} ahThread(id:$id){ok thread{commentCount lastPostAt}}}`, { id: threadId });
  expect(listed.ahComments.total).toBe(3);
  expect(listed.ahComments.comments.map((comment: any) => comment.parentId)).toEqual([null, first.comment!.id, first.comment!.id]);
  expect(listed.ahThread.thread.commentCount).toBe(3);
  const byCategory = await C.client.query('{ahThreads(category:"STYLING"){ok total threads{id mine authorName}}}');
  expect(byCategory.ahThreads.threads.find((thread: any) => thread.id === threadId)).toMatchObject({ mine: false });
  expect((await C.client.query('{ahThreads(category:"NOPE"){ok code threads{id}}}')).ahThreads).toMatchObject({ ok: false, code: 'INVALID_INPUT', threads: [] });

  // Editing: own comment only, inside the window; deleting leaves a tombstone.
  const edit = (client: ApiClient, id: string, body: string) => client.query(`mutation($id:ID!,$body:String!){ahEditComment(id:$id,body:$body){ok code message comment{${commentFields}}}}`, { id, body }).then(data => data.ahEditComment);
  expect(await edit(B.client, first.comment!.id, 'I tuck it in and add a long wool coat.')).toMatchObject({ ok: true, comment: { body: 'I tuck it in and add a long wool coat.' } });
  expect((await edit(B.client, first.comment!.id, 'x')).comment.editedAt).not.toBeNull();
  expect(await edit(A.client, first.comment!.id, 'Taking over your comment.')).toMatchObject({ ok: false, code: 'NOT_FOUND' });
  expect(await edit(B.client, first.comment!.id, 'mail me@example.com')).toMatchObject({ ok: false, code: 'TEXT_REJECTED' });
  await sql(`UPDATE ah_comment SET "createdAt" = now() - interval '20 minutes' WHERE id = $1`, [first.comment!.id]);
  expect(await edit(B.client, first.comment!.id, 'Too late to edit this one.')).toMatchObject({ ok: false, code: 'EDIT_WINDOW_CLOSED' });
  const deleted = await B.client.query(`mutation($id:ID!){ahDeleteComment(id:$id){ok code comment{id status body}}}`, { id: first.comment!.id });
  expect(deleted.ahDeleteComment).toMatchObject({ ok: true, comment: { status: 'DELETED', body: null } });
  expect((await B.client.query('mutation($id:ID!){ahDeleteComment(id:$id){ok code}}', { id: first.comment!.id })).ahDeleteComment).toMatchObject({ ok: false, code: 'INVALID_STATE' });
  const afterDelete = (await A.client.query('query($id:ID!){ahComments(threadId:$id){comments{id status body}}}', { id: threadId })).ahComments.comments;
  expect(afterDelete.find((comment: any) => comment.id === first.comment!.id)).toMatchObject({ status: 'DELETED', body: null });
  expect(afterDelete.find((comment: any) => comment.id === reply.comment!.id), 'the reply stays attached').toMatchObject({ status: 'VISIBLE' });

  // A locked thread takes no more comments; unlocking reopens it.
  expect((await admin.query('mutation($id:ID!){ahModerateThread(id:$id,action:"LOCK"){ok code}}', { id: threadId })).ahModerateThread.ok).toBe(true);
  expect(await postComment(D.client, threadId, 'Is anyone still here?')).toMatchObject({ ok: false, code: 'THREAD_LOCKED' });
  expect((await D.client.query('query($id:ID!){ahThread(id:$id){ok thread{status}}}', { id: threadId })).ahThread).toMatchObject({ ok: true, thread: { status: 'LOCKED' } });
  expect((await admin.query('mutation($id:ID!){ahModerateThread(id:$id,action:"UNLOCK"){ok}}', { id: threadId })).ahModerateThread.ok).toBe(true);
  expect(await postComment(D.client, threadId, 'Now that it is open again, hello.')).toMatchObject({ ok: true });

  // notifyReplies off: no mail for D, ever.
  expect((await D.client.query('mutation{ahUpdateProfile(input:{notifyReplies:false}){ok member{notifyReplies}}}')).ahUpdateProfile).toMatchObject({ ok: true, member: { notifyReplies: false } });
  const quiet = await createThread(D.client, { title: `A quiet thread ${short().replace(/[0-9]/g, 'z')}`, body: 'This author asked not to be emailed.' });
  expect(quiet.ok).toBe(true);
  expect(await postComment(A.client, quiet.thread!.id, 'A reply nobody will be emailed about.')).toMatchObject({ ok: true });
  await new Promise(resolve => setTimeout(resolve, 3_000));
  expect((await messagesFor(admin, D.email)).filter(message => message.kind === 'thread-reply')).toHaveLength(0);
});

test('limits: comments, threads, ideas, votes, RSVPs, uploads and invitation lookups are rate limited, per member', async () => {
  const E = await newMember(admin, variantId, 'commlimits');
  extraMembers.push(E);
  const thread = await createThread(E.client, { title: `Limits thread ${short().replace(/[0-9]/g, 'm')}`, body: 'A thread to comment on repeatedly.' });
  expect(thread.ok).toBe(true);
  // Comments: 6 a minute.
  const comments = [];
  for (let index = 0; index < 7; index++) comments.push(await postComment(E.client, thread.thread!.id, `Comment number ${'abcdefg'[index]} in the limits test.`));
  expect(comments.slice(0, 6).every(comment => comment.ok)).toBe(true);
  expect(comments[6]).toMatchObject({ ok: false, code: 'RATE_LIMITED' });
  // Threads: 3 an hour (one already made).
  expect((await createThread(E.client, { title: `Second limits thread ${short().replace(/[0-9]/g, 'n')}`, body: 'Second thread of the hour.' })).ok).toBe(true);
  expect((await createThread(E.client, { title: `Third limits thread ${short().replace(/[0-9]/g, 'o')}`, body: 'Third thread of the hour.' })).ok).toBe(true);
  expect(await createThread(E.client, { title: 'Fourth limits thread', body: 'Fourth thread of the hour.' })).toMatchObject({ ok: false, code: 'RATE_LIMITED' });
  // A rejected post does not use up the allowance, and one member's limit is not another's.
  expect((await createThread(D.client, { title: `Another member thread ${short().replace(/[0-9]/g, 'r')}`, body: 'A different member is unaffected.' })).ok).toBe(true);
  // Ideas: 5 a week.
  const idea = (index: number) => E.client.query('mutation($input:AhIdeaInput!){ahSubmitIdea(input:$input){ok code}}', { input: { kind: 'IDEA', title: `Limit idea ${'abcdefg'[index]}`, body: 'An idea submitted only to test the weekly limit.' } }).then(data => data.ahSubmitIdea);
  for (let index = 0; index < 5; index++) expect((await idea(index)).ok, `idea ${index}`).toBe(true);
  expect(await idea(5)).toMatchObject({ ok: false, code: 'RATE_LIMITED' });
  // Votes: 30 a minute.
  const poll = await openPoll(admin);
  let refused = 0;
  for (let index = 0; index < 32; index++) { const result = await castVote(E.client, poll.id, [poll.options[index % 3].id]); if (!result.ok) { expect(result.code).toBe('RATE_LIMITED'); refused++; } }
  expect(refused).toBe(2);
  // RSVPs: 20 a minute (cancellations count too).
  const event = await publishedEvent(admin, { capacity: 5 });
  const codes: string[] = [];
  for (let index = 0; index < 22; index++) codes.push((await rsvp(E.client, event.id, 'CANCELLED')).code);
  expect(codes.filter(code => code === 'RATE_LIMITED')).toHaveLength(2);
  // Uploads: 5 an hour.
  const tiny = await imageFixture({ width: 32, height: 32 });
  const outcomes = [];
  for (let index = 0; index < 6; index++) outcomes.push(await upload(E.client.token, { file: { bytes: tiny, filename: 'tiny.jpg', type: 'image/jpeg' }, purpose: 'FIT' }));
  expect(outcomes.slice(0, 5).map(outcome => outcome.status)).toEqual([201, 201, 201, 201, 201]);
  expect(outcomes[5]).toMatchObject({ status: 429, body: { ok: false, code: 'RATE_LIMITED' } });
  // The anonymous invitation lookup: 20 per token.
  const guest = new ApiClient();
  // A fresh token every run: the allowance is per token and lasts 15 minutes inside the API process.
  const token = randomBytes(32).toString('base64url');
  const answers = [];
  for (let index = 0; index < 22; index++) answers.push((await guest.query(`{ahInvitation(token:"${token}"){ok code}}`)).ahInvitation.code);
  expect(answers.slice(0, 20).every(code => code === 'INVALID_OR_EXPIRED')).toBe(true);
  expect(answers.slice(20)).toEqual(['RATE_LIMITED', 'RATE_LIMITED']);
});
