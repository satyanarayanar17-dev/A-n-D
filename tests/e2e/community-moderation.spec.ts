import { test, expect } from '@playwright/test';
import { access, readFile } from 'node:fs/promises';
import path from 'node:path';
import sharp from 'sharp';
import { ApiClient, adminClient, adminCredentials, customerPassword, uniqueEmail } from './helpers';
import { guestCheckout, simulatePayment, sql, waitForMessages } from './checkout-helpers';
import {
  ahMe, approveFit, cleanupCommunity, createThread, eventFields, fitFields, fixtureProduct, getMedia, imageFixture, Member, newMember, postComment, publishedEvent, report, rsvp, short, submitFit,
  upload, uploadImage, commentFields,
} from './community-helpers';

// Moderation, permissions, media safety, challenges, reports and the worker sweep
// (docs/development/after-hours-api.md sections 3, 4 and 5). API only; the worker must be running.

let admin: ApiClient;
let variantId: string;
let productSlug: string;
const productsToDelete: string[] = [];
let A: Member; let B: Member; let C: Member; let D: Member; let E: Member; let F: Member;
const extraMembers: Member[] = [];
const letters = (value: string) => value.replace(/[0-9]/g, digit => 'abcdefghij'[Number(digit)]);

const uploadsDirectory = path.resolve('apps/commerce/private/uploads');
const storedFile = (id: string, thumb = false) => path.join(uploadsDirectory, thumb ? `${id}-thumb` : id);
const exists = (file: string) => access(file).then(() => true, () => false);

test.beforeAll(async () => {
  admin = await adminClient();
  const product = await fixtureProduct(admin, 80);
  productsToDelete.push(product.productId);
  variantId = product.variant.id;
  productSlug = product.slug;
  [A, B, C, D, E, F] = await Promise.all(['modda', 'moddb', 'moddc', 'moddd', 'modde', 'moddf'].map(label => newMember(admin, variantId, label)));
});
test.afterAll(async () => {
  await cleanupCommunity([A, B, C, D, E, F, ...extraMembers].filter(Boolean).map(member => member.id));
  for (const id of productsToDelete) await admin.query('mutation($id:ID!){deleteProduct(id:$id){result}}', { id });
});

// ------------------------------------------------------------------ permissions

test('permission matrix: ReadCommunity, ModerateCommunity and ManageCommunity each allow exactly their own operations', async () => {
  const credentials = await adminCredentials();
  expect(credentials.username).toBeTruthy();
  const suffix = short();
  const roles: Record<string, string[]> = { reader: ['ReadCommunity'], moderator: ['ModerateCommunity'], manager: ['ManageCommunity'], nobody: ['ReadCatalog'] };
  const created: Array<{ roleId: string; adminId: string }> = [];
  const clients: Record<string, ApiClient> = {};
  try {
    for (const [name, permissions] of Object.entries(roles)) {
      const role = await admin.query('mutation($input:CreateRoleInput!){createRole(input:$input){id code permissions}}', { input: { code: `spec-${name}-${suffix}`, description: `Automated permission test: ${name}`, permissions } });
      expect(role.createRole.permissions).toEqual(expect.arrayContaining(permissions));
      const email = uniqueEmail(`staff-${name}`);
      const staff = await admin.query('mutation($input:CreateAdministratorInput!){createAdministrator(input:$input){id emailAddress}}', { input: { firstName: 'Spec', lastName: name, emailAddress: email, password: customerPassword, roleIds: [role.createRole.id] } });
      created.push({ roleId: role.createRole.id, adminId: staff.createAdministrator.id });
      const client = new ApiClient('admin');
      const login = await client.query('mutation($u:String!,$p:String!){login(username:$u,password:$p){__typename ... on CurrentUser{id}}}', { u: email, p: customerPassword });
      expect(login.login.__typename).toBe('CurrentUser');
      clients[name] = client;
    }
    // One representative of each tier. A permitted call answers with a typed result (here NOT_FOUND for a missing id);
    // a forbidden one is Vendure's FORBIDDEN error.
    const operations: Array<[string, 'read' | 'moderate' | 'manage', string]> = [
      ['summary', 'read', '{ahCommunitySummary{members openReports}}'],
      ['members', 'read', '{ahMembers(take:1){totalItems}}'],
      ['audit', 'read', '{ahAuditLog(take:1){totalItems}}'],
      ['resolve a report', 'moderate', 'mutation{ahResolveReport(id:"2147483000",resolution:"DISMISSED"){ok code}}'],
      ['moderate a fit', 'moderate', 'mutation{ahModerateFit(id:"2147483000",decision:"APPROVE"){ok code}}'],
      ['suspend a member', 'moderate', 'mutation{ahSuspendMember(memberId:"2147483000",reason:"Permission matrix test"){ok code}}'],
      ['view moderation media', 'moderate', '{ahModerationMedia(mediaId:"00000000-0000-4000-8000-000000000000"){mediaId}}'],
      ['set a level', 'manage', 'mutation{ahSetMemberLevel(memberId:"2147483000",level:"MEMBER",reason:"Permission matrix test"){ok code}}'],
      ['save a poll', 'manage', 'mutation{ahSetPollStatus(id:"2147483000",status:"OPEN"){ok code}}'],
      ['close a challenge', 'manage', 'mutation{ahCloseChallenge(eventId:"2147483000"){ok code}}'],
      ['notify a drop', 'manage', 'mutation{ahSendDropNotification(dropSlug:"spec-permission-drop"){ok code}}'],
    ];
    // Reads accept any of the three permissions; each write needs its own.
    const allowed: Record<string, Array<'read' | 'moderate' | 'manage'>> = {
      reader: ['read'], moderator: ['read', 'moderate'], manager: ['read', 'manage'], nobody: [],
    };
    for (const [role, client] of Object.entries(clients)) {
      for (const [label, tier, query] of operations) {
        const payload = await client.raw(query);
        const permitted = allowed[role].includes(tier);
        if (permitted) expect(payload.errors, `${role} must be allowed to ${label}: ${JSON.stringify(payload.errors)}`).toBeUndefined();
        else {
          expect(payload.errors?.[0]?.extensions?.code ?? payload.errors?.[0]?.message, `${role} must not be allowed to ${label}`).toMatch(/FORBIDDEN|permission|forbidden/i);
          expect(payload.data?.[Object.keys(payload.data ?? {})[0]] ?? null).toBeNull();
        }
      }
    }
    // A customer's token and an anonymous caller get nothing from the Admin API either.
    const member = new ApiClient('admin');
    member.token = A.client.token;
    for (const client of [member, new ApiClient('admin')]) {
      const payload = await client.raw('{ahCommunitySummary{members}}');
      expect(payload.errors?.length, 'a customer session or no session is forbidden').toBeGreaterThan(0);
    }
    // The audit log records who decided: a moderator's action names the staff user, not a member.
    const decided = await clients.moderator.query('mutation($id:ID!){ahSuspendMember(memberId:$id,reason:"Permission matrix test"){ok code}}', { id: F.id });
    expect(decided.ahSuspendMember.ok).toBe(true);
    expect((await clients.moderator.query('mutation($id:ID!){ahRestoreMember(memberId:$id,reason:"Permission matrix test done"){ok}}', { id: F.id })).ahRestoreMember.ok).toBe(true);
    const audit = await clients.reader.query('{ahAuditLog(action:"MEMBER_SUSPENDED",take:20){items{targetId actorUserId actorMemberId actorName}}}');
    const entry = audit.ahAuditLog.items.find((item: any) => String(item.targetId) === F.id);
    expect(entry.actorUserId).toBeTruthy();
    expect(entry.actorMemberId).toBeNull();
  } finally {
    for (const { adminId, roleId } of created) {
      await admin.raw('mutation($id:ID!){deleteAdministrator(id:$id){result}}', { id: adminId });
      await admin.raw('mutation($id:ID!){deleteRole(id:$id){result}}', { id: roleId });
    }
  }
});

// ------------------------------------------------------------------ uploads

test('uploads: only real JPEG, PNG and WebP images; everything else is refused with a typed error before it is stored', async () => {
  const token = D.client.token;
  const send = (file: { bytes: Buffer; filename?: string; type?: string } | undefined, extra: Record<string, unknown> = {}) => upload(token, { file, ...extra });
  const svg = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10"><script>alert(1)</script><rect width="10" height="10"/></svg>');
  expect(await send({ bytes: svg, filename: 'x.svg', type: 'image/svg+xml' })).toMatchObject({ status: 415, body: { ok: false, code: 'UNSUPPORTED_TYPE' } });
  expect(await send({ bytes: svg, filename: 'looks-like.jpg', type: 'image/jpeg' }), 'the declared type and file name are ignored').toMatchObject({ status: 415, body: { code: 'UNSUPPORTED_TYPE' } });
  expect(await send({ bytes: Buffer.from('<!doctype html><script>alert(1)</script>'), filename: 'page.png', type: 'image/png' })).toMatchObject({ status: 415, body: { code: 'UNSUPPORTED_TYPE' } });
  expect(await send({ bytes: Buffer.from([0x47, 0x49, 0x46, 0x38, 0x39, 0x61, 1, 0, 1, 0, 0, 0, 0, 0x3b]), filename: 'a.gif', type: 'image/gif' })).toMatchObject({ status: 415, body: { code: 'UNSUPPORTED_TYPE' } });
  expect(await send({ bytes: Buffer.from('just some text'), filename: 'a.txt', type: 'text/plain' })).toMatchObject({ status: 415, body: { code: 'UNSUPPORTED_TYPE' } });
  expect(await send({ bytes: Buffer.from('%PDF-1.7 fake'), filename: 'a.pdf', type: 'application/pdf' })).toMatchObject({ status: 415, body: { code: 'UNSUPPORTED_TYPE' } });
  expect(await send(undefined)).toMatchObject({ status: 400, body: { ok: false, code: 'NO_FILE' } });
  expect(await send({ bytes: Buffer.alloc(0), filename: 'empty.jpg', type: 'image/jpeg' })).toMatchObject({ status: 400, body: { code: 'NO_FILE' } });
  expect(await send({ bytes: await imageFixture(), filename: 'a.jpg', type: 'image/jpeg' }, { purpose: 'AVATAR' })).toMatchObject({ status: 400, body: { code: 'INVALID_INPUT' } });
  expect(await upload(token, { file: { bytes: await imageFixture(), filename: 'a.jpg', type: 'image/jpeg' }, purpose: null })).toMatchObject({ status: 400, body: { code: 'INVALID_INPUT' } });
  expect(await upload(token, { file: { bytes: await imageFixture(), filename: 'a.jpg', type: 'image/jpeg' }, extraFile: { bytes: await imageFixture() } })).toMatchObject({ status: 400, body: { ok: false, code: 'TOO_MANY_FILES' } });
  // Over 5 MB: refused while reading, whatever it contains.
  const big = Buffer.concat([await imageFixture(), Buffer.alloc(5 * 1024 * 1024 + 1024, 7)]);
  expect(await send({ bytes: big, filename: 'big.jpg', type: 'image/jpeg' })).toMatchObject({ status: 413, body: { ok: false, code: 'FILE_TOO_LARGE' } });
  // A JPEG header followed by garbage decodes to nothing; so does an image over 25 megapixels.
  const corrupt = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.from('this is not really a jpeg at all'.repeat(20))]);
  expect(await send({ bytes: corrupt, filename: 'bad.jpg', type: 'image/jpeg' })).toMatchObject({ status: 400, body: { ok: false, code: 'INVALID_IMAGE' } });
  const huge = await sharp({ create: { width: 6000, height: 4500, channels: 3, background: '#223344' } }).png({ compressionLevel: 9 }).toBuffer();
  expect(huge.length, 'the decompression bomb is small on the wire').toBeLessThan(5 * 1024 * 1024);
  expect(await send({ bytes: huge, filename: 'huge.png', type: 'image/png' })).toMatchObject({ status: 400, body: { ok: false, code: 'INVALID_IMAGE' } });
  // None of that stored anything for D.
  expect((await sql('SELECT count(*)::int AS count FROM ah_media WHERE "ownerMemberId" = $1', [D.id]))[0].count).toBe(0);
  // PNG and WebP are accepted, and become WebP.
  for (const format of ['png', 'webp'] as const) {
    const ok = await send({ bytes: await imageFixture({ format, width: 300, height: 200 }), filename: `a.${format}`, type: `image/${format}` });
    expect(ok, format).toMatchObject({ status: 201, body: { ok: true, media: { purpose: 'FIT', status: 'PENDING_REVIEW', width: 300, height: 200 } } });
    const response = await getMedia(token, ok.body.media.id);
    expect(response.headers.get('content-type')).toBe('image/webp');
  }
});

test('the upload pipeline strips EXIF and GPS, re-encodes to WebP within 2048 px, and serves it with locked-down headers to its owner only until approved', async () => {
  const media = await upload(A.client.token, { file: { bytes: await imageFixture({ width: 2600, height: 1950, gps: true }), filename: 'holiday.jpg', type: 'image/jpeg' }, purpose: 'FIT' });
  expect(media.status).toBe(201);
  expect(media.body.media).toMatchObject({ purpose: 'FIT', status: 'PENDING_REVIEW', width: 2048, height: 1536 });
  const id = media.body.media.id as string;
  expect(id).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
  // On disk: WebP, no metadata of any kind, and nothing of the camera or the coordinates survives in the bytes.
  const stored = await readFile(storedFile(id));
  const meta = await sharp(stored).metadata();
  expect(meta).toMatchObject({ format: 'webp', width: 2048, height: 1536 });
  expect(meta.exif, 'no EXIF block').toBeUndefined();
  expect(meta.icc, 'no ICC profile').toBeUndefined();
  expect(stored.includes(Buffer.from('SecretCamera')) || stored.includes(Buffer.from('GeoTagger')) || stored.includes(Buffer.from('Exif')), 'no camera or GPS strings in the stored bytes').toBe(false);
  expect((await sharp(await readFile(storedFile(id, true))).metadata()).width, 'a 480 px thumbnail').toBe(480);
  expect(stored.length).toBeLessThan(5 * 1024 * 1024);

  // The owner can see it while it is pending; nobody else can (including another active member and anonymous callers).
  const own = await getMedia(A.client.token, id);
  expect(own.status).toBe(200);
  expect(own.headers.get('content-type')).toBe('image/webp');
  expect(own.headers.get('cache-control')).toMatch(/private/);
  expect(own.headers.get('x-content-type-options')).toBe('nosniff');
  expect(own.headers.get('content-security-policy')).toMatch(/sandbox/);
  expect(own.headers.get('content-security-policy')).toMatch(/default-src 'none'/);
  const bytes = Buffer.from(await own.arrayBuffer());
  expect(bytes.subarray(0, 4).toString()).toBe('RIFF');
  expect(bytes.subarray(8, 12).toString()).toBe('WEBP');
  expect((await sharp(Buffer.from(await (await getMedia(A.client.token, id, 'thumb')).arrayBuffer())).metadata()).width).toBe(480);
  expect((await getMedia(B.client.token, id)).status, 'another member gets a plain 404').toBe(404);
  expect((await getMedia(undefined, id)).status).toBe(403);
  expect((await getMedia(A.client.token, '../../etc/passwd')).status).toBe(404);
  expect((await getMedia(A.client.token, '00000000-0000-4000-8000-000000000000')).status, 'unknown looks the same as forbidden').toBe(404);
  // Staff review through a data URL of at most 800 px, never through this route.
  const preview = await admin.query('query($id:String!){ahModerationMedia(mediaId:$id){mediaId status width height bytes dataUrl}}', { id });
  expect(preview.ahModerationMedia).toMatchObject({ mediaId: id, status: 'PENDING_REVIEW' });
  expect(preview.ahModerationMedia.width).toBeLessThanOrEqual(800);
  expect(preview.ahModerationMedia.dataUrl).toMatch(/^data:image\/webp;base64,/);
  const decoded = Buffer.from(preview.ahModerationMedia.dataUrl.split(',')[1], 'base64');
  expect((await sharp(decoded).metadata()).width).toBeLessThanOrEqual(800);
  expect((await admin.query('query($id:String!){ahModerationMedia(mediaId:$id){mediaId}}', { id: 'not-a-media-id' })).ahModerationMedia).toBeNull();
  expect((await getMedia(admin.token, id)).status, 'staff have no image route').toBe(404);
});

// ------------------------------------------------------------------ fits

test('a fit is invisible to everyone but its author until approved; approval, removal, rejection and withdrawal all behave', async () => {
  const mediaId = await uploadImage(A, 'FIT', { width: 800, height: 600 });
  const caption = 'Cloud Nine with a long coat';
  expect(await submitFit(A.client, { mediaId, caption: 'see https://example.com/me' })).toMatchObject({ ok: false, code: 'TEXT_REJECTED' });
  expect(await submitFit(A.client, { mediaId, caption, productSlug: 'no-such-product' })).toMatchObject({ ok: false, code: 'UNKNOWN_PRODUCT' });
  expect(await submitFit(A.client, { mediaId, caption, side: 'neither' })).toMatchObject({ ok: false, code: 'INVALID_INPUT' });
  expect(await submitFit(A.client, { mediaId, caption, pairSlug: 'Not A Slug' })).toMatchObject({ ok: false, code: 'INVALID_INPUT' });
  expect(await submitFit(A.client, { mediaId: 'not-a-media-id', caption })).toMatchObject({ ok: false, code: 'MEDIA_NOT_FOUND' });
  const foreign = await uploadImage(B, 'FIT');
  expect(await submitFit(A.client, { mediaId: foreign, caption }), "someone else's upload").toMatchObject({ ok: false, code: 'MEDIA_NOT_FOUND' });
  const submitted = await submitFit(A.client, { mediaId, caption, productSlug, pairSlug: 'bloom', side: 'angels', consentToFeature: true });
  expect(submitted).toMatchObject({ ok: true, fit: { status: 'PENDING_REVIEW', mine: true, side: 'angels', reactionCount: 0 } });
  const fitId = submitted.fit!.id;
  expect(await submitFit(A.client, { mediaId, caption }), 'one image, one fit').toMatchObject({ ok: false, code: 'MEDIA_NOT_FOUND' });

  // Hidden: B cannot list it, react to it, or fetch its image; A sees it as pending.
  const fits = (client: ApiClient) => client.query(`{ahFits(take:60){ok total fits{${fitFields}}}}`).then(data => data.ahFits);
  expect((await fits(B.client)).fits.map((fit: any) => fit.id)).not.toContain(fitId);
  expect((await B.client.query('mutation($id:ID!){ahReactToFit(fitId:$id,on:true){ok code}}', { id: fitId })).ahReactToFit).toMatchObject({ ok: false, code: 'NOT_FOUND' });
  expect((await getMedia(B.client.token, mediaId)).status).toBe(404);
  expect((await report(B.client, 'FIT', fitId)), 'a pending fit cannot be reported (nobody can see it)').toMatchObject({ ok: false, code: 'NOT_FOUND' });
  const mine = (await A.client.query(`{ahMyFits{ok total fits{${fitFields}}}}`)).ahMyFits;
  expect(mine.fits.find((fit: any) => fit.id === fitId)).toMatchObject({ status: 'PENDING_REVIEW', imageUrl: `/community/media/${mediaId}`, thumbUrl: `/community/media/${mediaId}?size=thumb`, consentToFeature: true, productSlug, pairSlug: 'bloom' });

  // The staff queue shows it, oldest first, with the image id for the preview.
  const queue = await admin.query('{ahFitQueue(take:100){totalItems items{id memberName status mediaId productSlug openReports reactionCount}}}');
  expect(queue.ahFitQueue.items.find((item: any) => item.id === fitId)).toMatchObject({ memberName: A.displayName, status: 'PENDING_REVIEW', mediaId, productSlug });
  const decide = (id: string, decision: string, reason?: string) => admin.query('mutation($id:ID!,$decision:String!,$reason:String){ahModerateFit(id:$id,decision:$decision,reason:$reason){ok code message}}', { id, decision, reason: reason ?? null }).then(data => data.ahModerateFit);
  expect(await decide(fitId, 'REMOVE', 'Removing a fit that was never approved.'), 'a pending fit is approved or rejected, not removed').toMatchObject({ ok: false, code: 'INVALID_STATE' });
  expect(await decide(fitId, 'EXPLODE')).toMatchObject({ ok: false, code: 'INVALID_INPUT' });

  // Approve: now visible to members, with a working image.
  expect(await decide(fitId, 'APPROVE')).toMatchObject({ ok: true });
  expect(await decide(fitId, 'APPROVE')).toMatchObject({ ok: false, code: 'INVALID_STATE' });
  const visible = (await fits(B.client)).fits.find((fit: any) => fit.id === fitId);
  expect(visible).toMatchObject({ status: 'APPROVED', memberName: A.displayName, mine: false, reactionCount: 0, reactedByMe: false, caption, imageUrl: `/community/media/${mediaId}` });
  const shown = await getMedia(B.client.token, mediaId);
  expect(shown.status).toBe(200);
  expect(shown.headers.get('x-content-type-options')).toBe('nosniff');
  expect((await getMedia(B.client.token, mediaId, 'thumb')).status).toBe(200);
  expect((await getMedia(undefined, mediaId)).status, 'still members only').toBe(403);
  expect((await fits(C.client)).total).toBeGreaterThanOrEqual(1);
  expect((await B.client.query('mutation($id:ID!){ahReactToFit(fitId:$id,on:true){ok code votesRemaining fit{reactionCount reactedByMe}}}', { id: fitId })).ahReactToFit).toMatchObject({ ok: true, votesRemaining: null, fit: { reactionCount: 1, reactedByMe: true } });
  expect((await B.client.query('mutation($id:ID!){ahReactToFit(fitId:$id,on:true){ok fit{reactionCount}}}', { id: fitId })).ahReactToFit.fit.reactionCount, 'reacting twice is one reaction').toBe(1);
  expect((await B.client.query('mutation($id:ID!){ahReactToFit(fitId:$id,on:false){ok fit{reactionCount reactedByMe}}}', { id: fitId })).ahReactToFit).toMatchObject({ ok: true, fit: { reactionCount: 0, reactedByMe: false } });
  expect((await fits(B.client)).fits.find((fit: any) => fit.id === fitId)).toBeDefined();
  expect((await A.client.query('query($side:String){ahFits(side:$side){fits{id side}}}', { side: 'angels' })).ahFits.fits.map((fit: any) => fit.id)).toContain(fitId);
  expect((await A.client.query('query($side:String){ahFits(side:$side){fits{id}}}', { side: 'demons' })).ahFits.fits.map((fit: any) => fit.id)).not.toContain(fitId);

  // Reports on a fit reach the queue but a pre-moderated fit has no hidden state: three reports do not hide it.
  for (const reporter of [B, C, D]) expect(await report(reporter.client, 'FIT', fitId, 'SPAM')).toMatchObject({ ok: true });
  expect((await fits(B.client)).fits.map((fit: any) => fit.id)).toContain(fitId);
  const reported = await admin.query('{ahReports(status:"OPEN",take:100){items{targetType targetId reason preview status}}}');
  expect(reported.ahReports.items.filter((item: any) => item.targetType === 'FIT' && item.targetId === fitId)).toHaveLength(3);
  expect(reported.ahReports.items.find((item: any) => item.targetType === 'FIT' && item.targetId === fitId).preview).toBe(caption);
  expect((await admin.query('{ahFitQueue(status:"APPROVED",take:100){items{id openReports}}}')).ahFitQueue.items.find((item: any) => item.id === fitId).openReports).toBe(3);

  // Removing it deletes the bytes, closes the reports as actioned, and the image is gone for everyone including the owner.
  expect(await decide(fitId, 'REMOVE')).toMatchObject({ ok: false, code: 'INVALID_INPUT' });
  expect(await decide(fitId, 'REMOVE', 'Removed after three reports in the spec.')).toMatchObject({ ok: true });
  expect((await fits(B.client)).fits.map((fit: any) => fit.id)).not.toContain(fitId);
  expect((await getMedia(B.client.token, mediaId)).status).toBe(404);
  expect((await getMedia(A.client.token, mediaId)).status).toBe(404);
  expect(await exists(storedFile(mediaId)), 'the stored bytes are deleted').toBe(false);
  expect(await exists(storedFile(mediaId, true))).toBe(false);
  expect((await admin.query('query($id:String!){ahModerationMedia(mediaId:$id){mediaId}}', { id: mediaId })).ahModerationMedia).toBeNull();
  expect((await sql(`SELECT status FROM ah_report WHERE "targetType" = 'FIT' AND "targetId" = $1`, [fitId])).map(row => row.status)).toEqual(['ACTIONED', 'ACTIONED', 'ACTIONED']);

  // Rejection: the author sees the reason, nothing else does, and the bytes go.
  const rejectedMedia = await uploadImage(A, 'FIT', { width: 500, height: 400 });
  const second = await submitFit(A.client, { mediaId: rejectedMedia, caption: 'Second try' });
  expect(await decide(second.fit!.id, 'REJECT')).toMatchObject({ ok: false, code: 'INVALID_INPUT' });
  expect(await decide(second.fit!.id, 'REJECT', 'This is not a clothing photo.')).toMatchObject({ ok: true });
  const rejected = (await A.client.query(`{ahMyFits{fits{${fitFields}}}}`)).ahMyFits.fits.find((fit: any) => fit.id === second.fit!.id);
  expect(rejected).toMatchObject({ status: 'REJECTED', moderationNote: 'This is not a clothing photo.' });
  expect(await exists(storedFile(rejectedMedia))).toBe(false);
  expect((await A.client.query('mutation($id:ID!){ahWithdrawFit(id:$id){ok code}}', { id: second.fit!.id })).ahWithdrawFit).toMatchObject({ ok: false, code: 'INVALID_STATE' });
  expect((await fits(B.client)).fits.map((fit: any) => fit.id)).not.toContain(second.fit!.id);

  // Withdrawal: the author's own pending photo, and nobody else's.
  const withdrawnMedia = await uploadImage(A, 'FIT', { width: 400, height: 300 });
  const third = await submitFit(A.client, { mediaId: withdrawnMedia });
  expect((await B.client.query('mutation($id:ID!){ahWithdrawFit(id:$id){ok code}}', { id: third.fit!.id })).ahWithdrawFit).toMatchObject({ ok: false, code: 'NOT_FOUND' });
  expect((await A.client.query('mutation($id:ID!){ahWithdrawFit(id:$id){ok code fit{status}}}', { id: third.fit!.id })).ahWithdrawFit).toMatchObject({ ok: true, fit: { status: 'WITHDRAWN' } });
  expect(await exists(storedFile(withdrawnMedia))).toBe(false);
  const pendingQueue = await admin.query('{ahFitQueue(take:100){items{id}}}');
  expect(pendingQueue.ahFitQueue.items.map((item: any) => item.id)).not.toContain(third.fit!.id);
});

// ------------------------------------------------------------------ challenge

test('an Angels versus Demons challenge: entries compete for the side joined, three votes each, no self-votes, a frozen result when staff close it', async () => {
  const challenge = await publishedEvent(admin, { title: `Spec challenge ${short().replace(/[0-9]/g, 'x')}`, kind: 'STYLING_CHALLENGE', isChallenge: true, capacity: null });
  const eventId = challenge.id;
  const entry = async (member: Member, extra: Record<string, unknown> = {}) => {
    const mediaId = await uploadImage(member, 'FIT', { width: 400, height: 300 });
    return submitFit(member.client, { mediaId, eventId, ...extra });
  };
  // Entering needs a going RSVP for the challenge.
  expect(await entry(C)).toMatchObject({ ok: false, code: 'NOT_ENTRANT' });
  expect(await rsvp(E.client, eventId, 'GOING', { side: 'angels' })).toMatchObject({ ok: true });
  expect(await rsvp(F.client, eventId, 'GOING', { side: 'demons' })).toMatchObject({ ok: true });
  const e1 = await entry(E, { side: 'demons' });
  expect(e1, 'the entry competes for the side E joined, whatever it claims').toMatchObject({ ok: true, fit: { side: 'angels' } });
  const e2 = await entry(E); const e3 = await entry(E);
  expect(e2.ok && e3.ok).toBe(true);
  expect(await entry(E), 'three entries per member').toMatchObject({ ok: false, code: 'TOO_MANY_ENTRIES' });
  const f1 = await entry(F);
  expect(f1).toMatchObject({ ok: true, fit: { side: 'demons' } });
  for (const fit of [e1, e2, e3, f1]) await approveFit(admin, fit.fit!.id);
  const challengeFits = await C.client.query('query($id:ID!){ahFits(eventId:$id){total fits{id side}}}', { id: eventId });
  expect(challengeFits.ahFits.total).toBe(4);

  const vote = (member: Member, fitId: string, on = true) => member.client.query('mutation($id:ID!,$on:Boolean!){ahReactToFit(fitId:$id,on:$on){ok code message votesRemaining fit{reactionCount reactedByMe}}}', { id: fitId, on }).then(data => data.ahReactToFit);
  expect(await vote(E, e2.fit!.id), 'no self-votes').toMatchObject({ ok: false, code: 'OWN_ENTRY' });
  expect(await vote(C, e1.fit!.id)).toMatchObject({ ok: true, votesRemaining: 2 });
  expect(await vote(C, e1.fit!.id), 'voting twice for one entry is one vote').toMatchObject({ ok: true, votesRemaining: 2 });
  expect(await vote(C, e2.fit!.id)).toMatchObject({ votesRemaining: 1 });
  expect(await vote(C, e3.fit!.id)).toMatchObject({ votesRemaining: 0 });
  expect(await vote(C, f1.fit!.id)).toMatchObject({ ok: false, code: 'NO_VOTES_LEFT' });
  expect(await vote(C, e3.fit!.id, false)).toMatchObject({ ok: true, votesRemaining: 1 });
  expect(await vote(C, f1.fit!.id)).toMatchObject({ ok: true, votesRemaining: 0, fit: { reactionCount: 1 } });
  expect(await vote(D, f1.fit!.id)).toMatchObject({ ok: true, votesRemaining: 2 });
  expect(await vote(D, e1.fit!.id)).toMatchObject({ ok: true, votesRemaining: 1 });
  // Votes of one member are serialised: racing five votes never gets past three.
  const racers = await Promise.all([e1, e2, e3, f1].map(fit => vote(B, fit.fit!.id)));
  expect(racers.filter(result => result.ok), JSON.stringify(racers)).toHaveLength(3);
  expect(racers.filter(result => !result.ok).map(result => result.code)).toEqual(['NO_VOTES_LEFT']);

  const board = (client: ApiClient) => client.query('query($id:ID!){ahLeaderboard(eventId:$id){ok code leaderboard{eventId eventTitle closed winner closedAt angels{entries votes rsvps attendees} demons{entries votes rsvps attendees}}}}', { id: eventId }).then(data => data.ahLeaderboard);
  const live = await board(C.client);
  expect(live).toMatchObject({ ok: true, leaderboard: { closed: false, winner: null, angels: { entries: 3, rsvps: 1, attendees: 0 }, demons: { entries: 1, rsvps: 1, attendees: 0 } } });
  expect(live.leaderboard.angels.votes).toBeGreaterThan(live.leaderboard.demons.votes - 1);
  const angels = live.leaderboard.angels.votes; const demons = live.leaderboard.demons.votes;
  expect(angels + demons, 'every vote is counted once: C three, D two, B three').toBe(8);

  expect((await admin.query('mutation($id:ID!){ahCloseChallenge(eventId:$id){ok code message}}', { id: eventId })).ahCloseChallenge).toMatchObject({ ok: true });
  expect((await admin.query('mutation($id:ID!){ahCloseChallenge(eventId:$id){ok code}}', { id: eventId })).ahCloseChallenge).toMatchObject({ ok: false, code: 'ALREADY_CLOSED' });
  const closed = await board(D.client);
  expect(closed.leaderboard).toMatchObject({ closed: true, winner: angels > demons ? 'angels' : demons > angels ? 'demons' : 'tie', angels: { votes: angels }, demons: { votes: demons } });
  expect(closed.leaderboard.closedAt).toBeTruthy();
  expect(await vote(D, e2.fit!.id)).toMatchObject({ ok: false, code: 'CHALLENGE_CLOSED' });
  expect(await entry(F), 'no entries after the close').toMatchObject({ ok: false, code: 'EVENT_NOT_OPEN' });
  const event = (await A.client.query(`query($slug:String!){ahEvent(slug:$slug){event{${eventFields}}}}`, { slug: challenge.slug })).ahEvent.event;
  expect(event).toMatchObject({ status: 'COMPLETED', challengeClosed: true, canRsvp: false });
  expect(event.challengeResult).toMatchObject({ winner: closed.leaderboard.winner });
  expect((await admin.query('mutation($id:ID!){ahSetEventStatus(id:$id,status:"CANCELLED"){ok code}}', { id: eventId })).ahSetEventStatus).toMatchObject({ ok: false, code: 'INVALID_STATE' });
  // A plain event is not a challenge.
  const plain = await publishedEvent(admin, {});
  expect((await admin.query('mutation($id:ID!){ahCloseChallenge(eventId:$id){ok code}}', { id: plain.id })).ahCloseChallenge).toMatchObject({ ok: false, code: 'INVALID_STATE' });
  expect(await board(C.client).then(() => (C.client.query('query($id:ID!){ahLeaderboard(eventId:$id){ok code}}', { id: plain.id })).then(data => data.ahLeaderboard))).toMatchObject({ ok: false, code: 'NOT_FOUND' });
});

// ------------------------------------------------------------------ reports

test('three distinct reporters hide a thread automatically; staff restore it; the queues and the audit log tell the story', async () => {
  const thread = await createThread(A.client, { title: `Reported thread ${short().replace(/[0-9]/g, 'y')}`, body: 'A post that will be reported by three members.' });
  const id = thread.thread!.id;
  const visible = async (client: ApiClient) => (await client.query('query($id:ID!){ahThread(id:$id){ok code}}', { id })).ahThread;
  expect(await report(A.client, 'THREAD', id)).toMatchObject({ ok: false, code: 'OWN_CONTENT' });
  expect(await report(B.client, 'THREAD', id, 'NOT_A_REASON')).toMatchObject({ ok: false, code: 'INVALID_INPUT' });
  expect(await report(B.client, 'THREAD', id, 'SPAM', 'see https://example.com/spam')).toMatchObject({ ok: false, code: 'TEXT_REJECTED' });
  expect(await report(B.client, 'NOPE', id)).toMatchObject({ ok: false, code: 'INVALID_INPUT' });
  expect(await report(B.client, 'THREAD', '2147483000')).toMatchObject({ ok: false, code: 'NOT_FOUND' });
  expect(await report(B.client, 'THREAD', id, 'HARASSMENT', 'Targeting another member.')).toMatchObject({ ok: true, code: 'OK' });
  expect(await report(B.client, 'THREAD', id, 'SPAM'), 'the same member cannot count twice').toMatchObject({ ok: false, code: 'ALREADY_REPORTED' });
  expect((await visible(C.client)).ok, 'one reporter does not hide it').toBe(true);
  expect(await report(C.client, 'THREAD', id, 'SPAM')).toMatchObject({ ok: true });
  expect(await report(B.client, 'THREAD', id, 'SPAM'), 'two distinct reporters and a repeat: still visible').toMatchObject({ ok: false, code: 'ALREADY_REPORTED' });
  expect((await visible(D.client)).ok, 'two reporters do not hide it').toBe(true);
  expect(await report(D.client, 'THREAD', id, 'HATE')).toMatchObject({ ok: true });
  // Three distinct reporters: hidden for members, at once.
  expect(await visible(D.client)).toMatchObject({ ok: false, code: 'NOT_FOUND' });
  expect(await visible(A.client), 'even for its author').toMatchObject({ ok: false, code: 'NOT_FOUND' });
  expect((await C.client.query('{ahThreads(take:50){threads{id}}}')).ahThreads.threads.map((entry: any) => entry.id)).not.toContain(id);
  expect((await C.client.query('query($id:ID!){ahComments(threadId:$id){ok code}}', { id })).ahComments).toMatchObject({ ok: false, code: 'NOT_FOUND' });
  expect(await postComment(C.client, id, 'Posting into a hidden thread.')).toMatchObject({ ok: false, code: 'NOT_FOUND' });

  const hidden = await admin.query('{ahThreadQueue(status:"HIDDEN",take:50){totalItems items{id authorName title body status openReports category}}}');
  expect(hidden.ahThreadQueue.items.find((item: any) => item.id === id)).toMatchObject({ status: 'HIDDEN', openReports: 3, authorName: A.displayName, body: 'A post that will be reported by three members.' });
  const reports = await admin.query('{ahReports(status:"OPEN",take:100){totalItems items{id reporterName targetType targetId reason detail preview}}}');
  const forThread = reports.ahReports.items.filter((item: any) => item.targetType === 'THREAD' && item.targetId === id);
  expect(forThread).toHaveLength(3);
  expect(forThread.map((item: any) => item.reporterName).sort()).toEqual([B.displayName, C.displayName, D.displayName].sort());
  expect(forThread[0].preview).toContain('Reported thread');
  const audit = await admin.query('{ahAuditLog(action:"AUTO_HIDE",take:50){items{targetType targetId actorName detail}}}');
  expect(audit.ahAuditLog.items.find((item: any) => item.targetType === 'THREAD' && String(item.targetId) === id)).toMatchObject({ actorName: 'system', detail: { distinctOpenReporters: 3, threshold: 3 } });

  // Staff restore: the thread is back, the reports are dismissed, and the same three cannot report it again.
  const moderate = (action: string, reason?: string) => admin.query('mutation($id:ID!,$action:String!,$reason:String){ahModerateThread(id:$id,action:$action,reason:$reason){ok code message}}', { id, action, reason: reason ?? null }).then(data => data.ahModerateThread);
  expect(await moderate('HIDE'), 'hiding needs a reason').toMatchObject({ ok: false, code: 'INVALID_INPUT' });
  expect(await moderate('HIDE', 'Already hidden by the reports.')).toMatchObject({ ok: false, code: 'INVALID_STATE' });
  expect(await moderate('RESTORE', 'Checked: this post is fine.')).toMatchObject({ ok: true });
  expect((await visible(D.client)).ok).toBe(true);
  expect((await sql(`SELECT status FROM ah_report WHERE "targetType" = 'THREAD' AND "targetId" = $1`, [id])).map(row => row.status)).toEqual(['DISMISSED', 'DISMISSED', 'DISMISSED']);
  expect(await report(B.client, 'THREAD', id, 'SPAM')).toMatchObject({ ok: false, code: 'ALREADY_REPORTED' });
  // Pin, lock, and remove.
  expect(await moderate('PIN')).toMatchObject({ ok: true });
  const listed = (await C.client.query('{ahThreads(take:50){threads{id pinned}}}')).ahThreads.threads;
  const position = listed.findIndex((entry: any) => entry.id === id);
  expect(position).toBeGreaterThanOrEqual(0);
  expect(listed.slice(0, position + 1).every((entry: any) => entry.pinned), 'pinned threads come first').toBe(true);
  expect(await moderate('UNPIN')).toMatchObject({ ok: true });
  expect(await moderate('REMOVE', 'Removing this thread for the spec.')).toMatchObject({ ok: true });
  expect(await moderate('RESTORE', 'Trying to bring it back.')).toMatchObject({ ok: false, code: 'INVALID_STATE' });
  expect((await visible(A.client)).ok).toBe(false);

  // The same three reports hide a comment, which stays as a tombstone so replies keep their place.
  const host = await createThread(B.client, { title: `Comment host ${short().replace(/[0-9]/g, 'w')}`, body: 'A thread whose comments will be reported.' });
  const hostId = host.thread!.id;
  const target = await postComment(A.client, hostId, 'A comment that three members will report.');
  const reply = await postComment(C.client, hostId, 'A reply under the reported comment.', target.comment!.id);
  const commentId = target.comment!.id;
  expect(await report(A.client, 'COMMENT', commentId)).toMatchObject({ ok: false, code: 'OWN_CONTENT' });
  for (const reporter of [B, C, D]) expect(await report(reporter.client, 'COMMENT', commentId, 'SPAM')).toMatchObject({ ok: true });
  const after = (await D.client.query(`query($id:ID!){ahComments(threadId:$id){comments{${commentFields}}}}`, { id: hostId })).ahComments.comments;
  expect(after.find((comment: any) => comment.id === commentId)).toMatchObject({ status: 'HIDDEN', body: null, authorName: 'A member' });
  expect(after.find((comment: any) => comment.id === reply.comment!.id)).toMatchObject({ status: 'VISIBLE', parentId: commentId });
  expect(await report(D.client, 'COMMENT', commentId, 'SPAM'), 'a hidden comment cannot be reported again').toMatchObject({ ok: false, code: 'NOT_FOUND' });
  const queued = await admin.query('{ahCommentQueue(status:"HIDDEN",take:50){items{id threadTitle authorName body status openReports}}}');
  expect(queued.ahCommentQueue.items.find((item: any) => item.id === commentId)).toMatchObject({ body: 'A comment that three members will report.', status: 'HIDDEN', openReports: 3, authorName: A.displayName });
  const restoreComment = (action: string, reason?: string) => admin.query('mutation($id:ID!,$action:String!,$reason:String){ahModerateComment(id:$id,action:$action,reason:$reason){ok code}}', { id: commentId, action, reason: reason ?? null }).then(data => data.ahModerateComment);
  expect(await restoreComment('REMOVE')).toMatchObject({ ok: false, code: 'INVALID_INPUT' });
  expect(await restoreComment('RESTORE', 'Looks fine to a person.')).toMatchObject({ ok: true });
  expect((await D.client.query(`query($id:ID!){ahComments(threadId:$id){comments{${commentFields}}}}`, { id: hostId })).ahComments.comments.find((comment: any) => comment.id === commentId)).toMatchObject({ status: 'VISIBLE', body: 'A comment that three members will report.' });
  expect(await restoreComment('REMOVE', 'Removing it after all, for the spec.')).toMatchObject({ ok: true });
  expect(await restoreComment('RESTORE', 'Trying to bring it back.')).toMatchObject({ ok: false, code: 'INVALID_STATE' });

  // Member reports reach the queue (no automatic action) and are resolved one by one.
  expect(await report(B.client, 'MEMBER', B.id)).toMatchObject({ ok: false, code: 'OWN_CONTENT' });
  expect(await report(B.client, 'MEMBER', A.id, 'IMPERSONATION', 'Pretends to be staff.')).toMatchObject({ ok: true });
  const memberReport = (await admin.query('{ahReports(status:"OPEN",take:100){items{id targetType targetId detail preview}}}')).ahReports.items.find((item: any) => item.targetType === 'MEMBER' && item.targetId === A.id);
  expect(memberReport).toMatchObject({ detail: 'Pretends to be staff.', preview: A.displayName });
  const resolve = (reportId: string, resolution: string) => admin.query('mutation($id:ID!,$resolution:String!){ahResolveReport(id:$id,resolution:$resolution,note:"Checked in the spec."){ok code}}', { id: reportId, resolution }).then(data => data.ahResolveReport);
  expect(await resolve(memberReport.id, 'MAYBE')).toMatchObject({ ok: false, code: 'INVALID_INPUT' });
  expect(await resolve(memberReport.id, 'DISMISSED')).toMatchObject({ ok: true });
  expect(await resolve(memberReport.id, 'DISMISSED')).toMatchObject({ ok: false, code: 'INVALID_STATE' });
  expect((await ahMe(A.client)).ok, 'a report alone never restricts anyone').toBe(true);
  const trail = await admin.query('{ahAuditLog(take:200){items{action}}}');
  expect(trail.ahAuditLog.items.map((item: any) => item.action)).toEqual(expect.arrayContaining(['AUTO_HIDE', 'THREAD_MODERATED', 'COMMENT_MODERATED', 'REPORT_RESOLVED', 'FIT_MODERATED', 'MEDIA_VIEWED']));
});

// ------------------------------------------------------------------ drop notification

test('the drop-live mail goes once to each confirmed subscriber of that drop and to nobody else', async () => {
  const slug = `spec-${letters(short())}-drop`;
  const subscribe = async (email: string, confirmIt: boolean) => {
    const client = new ApiClient();
    const result = await client.query('mutation($input:SubscribeDropNotifyInput!){subscribeDropNotify(input:$input){ok code}}', { input: { email, dropSlug: slug, consent: true, source: 'spec' } });
    expect(result.subscribeDropNotify.ok).toBe(true);
    const [mail] = await waitForMessages(admin, email, 'notify-confirm');
    if (confirmIt) {
      const confirmed = await client.query('mutation($token:String!){confirmMarketingSubscription(token:$token){ok code}}', { token: new URL(mail.url).searchParams.get('token')! });
      expect(confirmed.confirmMarketingSubscription).toMatchObject({ ok: true, code: 'CONFIRMED' });
    }
  };
  const one = uniqueEmail('dropone'); const two = uniqueEmail('droptwo'); const pending = uniqueEmail('droppending');
  await subscribe(one, true); await subscribe(two, true); await subscribe(pending, false);
  const send = (dropSlug: string, dropName?: string) => admin.query('mutation($slug:String!,$name:String){ahSendDropNotification(dropSlug:$slug,dropName:$name){ok code message total queued alreadyQueued}}', { slug: dropSlug, name: dropName ?? null }).then(data => data.ahSendDropNotification);
  expect(await send('Not A Slug')).toMatchObject({ ok: false, code: 'INVALID_INPUT', total: 0 });
  expect(await send(`${slug}-other`)).toMatchObject({ ok: true, total: 0, queued: 0 });
  const first = await send(slug, 'Spec Drop');
  expect(first).toMatchObject({ ok: true, code: 'OK', total: 2, queued: 2, alreadyQueued: 0 });
  for (const email of [one, two]) {
    const [mail] = await waitForMessages(admin, email, 'notify-drop-live');
    expect(new URL(mail.url).pathname).toBe(`/drops/${slug}`);
    expect(mail.subject).toBe('Spec Drop is live');
  }
  expect(await send(slug, 'Spec Drop'), 'running it again sends nothing new').toMatchObject({ ok: true, total: 2, queued: 0, alreadyQueued: 2 });
  await new Promise(resolve => setTimeout(resolve, 2_000));
  expect((await sql(`SELECT count(*)::int AS count FROM mail_outbox WHERE kind = 'notify-drop-live' AND "dedupeKey" LIKE $1`, [`drop-live:${slug}:%`]))[0].count).toBe(2);
  const pendingMail = await sql(`SELECT count(*)::int AS count FROM mail_outbox WHERE kind = 'notify-drop-live' AND recipient = $1`, [pending]);
  expect(pendingMail[0].count, 'an unconfirmed address is not a subscriber').toBe(0);
  const summary = await admin.query('{marketingSummary{newsletterConfirmed newsletterPending newsletterUnsubscribed dropNotify{topic confirmed pending unsubscribed}}}');
  expect(summary.marketingSummary.dropNotify.find((entry: any) => entry.topic === slug)).toMatchObject({ confirmed: 2, pending: 1, unsubscribed: 0 });
});

// ------------------------------------------------------------------ sweep

test('the hourly worker sweep deletes orphaned uploads, keeps attached ones, and repairs a missed membership or invitation', async () => {
  // Orphans: a 25-hour-old unattached upload goes; an old upload that a fit uses stays.
  const orphan = await uploadImage(F, 'FIT', { width: 200, height: 200 });
  const attached = await uploadImage(F, 'FIT', { width: 200, height: 200 });
  const fit = await submitFit(F.client, { mediaId: attached });
  expect(fit.ok).toBe(true);
  await sql(`UPDATE ah_media SET "createdAt" = now() - interval '25 hours' WHERE "storageKey" = ANY($1)`, [[orphan, attached]]);
  expect(await exists(storedFile(orphan))).toBe(true);

  // A member whose membership and invitation rows were lost (the events were missed), and a guest whose invitation was lost.
  const lost = await newMember(admin, variantId, 'modsweep');
  extraMembers.push(lost);
  const lostCustomer = (await sql('SELECT c.id FROM customer c WHERE c."emailAddress" = $1', [lost.email]))[0].id;
  await sql('DELETE FROM ah_invitation WHERE "customerId" = $1', [lostCustomer]);
  await sql('DELETE FROM ah_member WHERE "customerId" = $1', [lostCustomer]);
  const guestEmail = uniqueEmail('sweepguest');
  const guest = new ApiClient();
  const order = await guestCheckout(guest, variantId, guestEmail, 1, { firstName: 'Sweep', lastName: 'Guest' });
  expect((await simulatePayment(guest, order.id, 'success')).success).toBe(true);
  await waitForMessages(admin, guestEmail, 'community-invitation');
  await sql('DELETE FROM ah_invitation WHERE "customerId" = $1', [order.customer!.id]);

  expect((await admin.query('mutation{runScheduledTask(id:"ah-hourly-sweep"){success}}')).runScheduledTask.success).toBe(true);
  await expect.poll(async () => (await sql('SELECT count(*)::int AS count FROM ah_media WHERE "storageKey" = $1', [orphan]))[0].count, { timeout: 30_000, message: 'the orphan row is deleted' }).toBe(0);
  expect(await exists(storedFile(orphan)), 'and its bytes').toBe(false);
  expect(await exists(storedFile(attached)), 'an attached upload is never swept').toBe(true);
  expect((await sql('SELECT count(*)::int AS count FROM ah_media WHERE "storageKey" = $1', [attached]))[0].count).toBe(1);
  await expect.poll(async () => (await sql('SELECT count(*)::int AS count FROM ah_member WHERE "customerId" = $1', [lostCustomer]))[0].count, { timeout: 30_000, message: 'the member is recreated' }).toBe(1);
  expect((await sql('SELECT status FROM ah_invitation WHERE "customerId" = $1', [lostCustomer]))[0].status).toBe('ACCEPTED');
  await expect.poll(async () => (await sql('SELECT status FROM ah_invitation WHERE "customerId" = $1', [order.customer!.id]))[0]?.status, { timeout: 30_000, message: 'the guest invitation is recreated' }).toBe('PENDING');
  expect((await ahMe(lost.client)).ok).toBe(true);
  expect((await sql(`SELECT count(*)::int AS count FROM mail_outbox WHERE kind = 'community-invitation' AND recipient = $1`, [lost.email]))[0].count, 'the repair never sends a second mail').toBe(1);

  const summary = await admin.query('{ahCommunitySummary{asOf members activeMembers suspendedMembers pendingInvitations openPolls ideasToReview upcomingEvents pendingFits openReports hiddenThreads hiddenComments membersByLevel{key count}}}');
  const counts = summary.ahCommunitySummary;
  expect(counts.members).toBeGreaterThanOrEqual(7);
  expect(counts.activeMembers + counts.suspendedMembers).toBeLessThanOrEqual(counts.members);
  expect(counts.membersByLevel.map((entry: any) => entry.key)).toEqual(['MEMBER', 'INSIDER', 'CREATOR', 'CITY_HOST']);
  expect(counts.membersByLevel.reduce((total: number, entry: any) => total + entry.count, 0)).toBe(counts.members);
  expect((await admin.query(`{ahMembers(search:${JSON.stringify(F.email)},take:5){items{email status}}}`)).ahMembers.items[0]).toMatchObject({ email: F.email, status: 'ACTIVE' });
});

