import { test, expect, type BrowserContext, type Page } from '@playwright/test';
import { ApiClient, adminClient, customerPassword, messageUrl, uniqueEmail, verifiedCustomer } from './helpers';
import { guestCheckout, simulatePayment } from './checkout-helpers';
import { fixtureProduct, imageFixture, newMember, openPoll, publishedEvent, rsvp, setPollStatus, uniqueTitle, createThread, postComment, submitFit, approveFit, uploadImage, short, type Member } from './community-helpers';

// The After Hours storefront (docs/development/after-hours-api.md, Phase 6b): the public page, the join step, the members'
// gate, and a member's journey through voting, ideas, events, fits and discussions in a real browser. Staff actions (an
// approval, a suspension) go through the Admin API. One member (a guest who claims their account) is reused for the whole
// journey because sign-in shares the auth rate limit with every other spec.

let admin: ApiClient;
let author: Member; // writes the content the journey reacts to
let memberEmail = '';
let memberId = '';
let variantId = '';
const productsToDelete: string[] = [];

let context: BrowserContext;
let page: Page;
const problems: string[] = [];

const adminDo = async (query: string, variables: Record<string, unknown> = {}) => (await admin.query(query, variables)) as any;
/** Letters only, so the name passes the plain-text rule and is unique for every run. */
const letters = () => short().replace(/[0-9]/g, digit => 'ghijklmnop'[Number(digit)]);

async function fitIdByCaption(caption: string, status = 'PENDING_REVIEW') {
  let id = '';
  await expect.poll(async () => {
    const data = await adminDo('query($status:String){ahFitQueue(status:$status,take:100){items{id caption}}}', { status });
    id = data.ahFitQueue.items.find((item: { caption: string | null }) => item.caption === caption)?.id ?? '';
    return id;
  }, { message: `the fit "${caption}" is in the ${status} queue` }).not.toBe('');
  return id;
}

test.beforeAll(async ({ browser }) => {
  admin = await adminClient();
  const product = await fixtureProduct(admin, 80);
  productsToDelete.push(product.productId);
  variantId = product.variant.id;
  author = await newMember(admin, variantId, 'uiauthor');
  context = await browser.newContext({ baseURL: 'http://127.0.0.1:3000', reducedMotion: 'reduce', viewport: { width: 1440, height: 1000 } });
  page = await context.newPage();
  page.on('pageerror', error => problems.push(`pageerror: ${error.message}`));
  page.on('response', response => { if (response.status() >= 500 && response.url().startsWith('http://127.0.0.1:3000')) problems.push(`${response.status()} ${response.url()}`); });
});
test.afterAll(async () => {
  await context?.close();
  for (const id of productsToDelete) await admin.query('mutation($id:ID!){deleteProduct(id:$id){result}}', { id }).catch(() => undefined);
});

async function signInHere(email: string) {
  await page.getByLabel('Email address').fill(email);
  await page.getByLabel('Password').fill(customerPassword);
  await page.getByRole('button', { name: /^Sign in/ }).click();
}

test.describe.configure({ mode: 'serial' });

test.describe('a visitor', () => {
  test('sees what After Hours is, honest placeholders, live details and the right next step', async ({ page: visitor }) => {
    const response = await visitor.goto('/after-hours');
    expect(response?.status()).toBe(200);
    await expect(visitor.getByRole('heading', { level: 1 })).toHaveText(/After Hours\./);
    await expect(visitor).toHaveTitle(/After Hours · Angels & Demons/);
    await expect(visitor.locator('.ad-surface')).toHaveAttribute('data-side', 'both');
    await expect(visitor.getByRole('navigation', { name: 'Primary' }).getByRole('link', { name: 'After Hours' })).toBeVisible();
    for (const word of ['Votes', 'Ideas', 'Events', 'Fits', 'Discussions', 'Levels']) await expect(visitor.getByRole('heading', { name: word, level: 3, exact: true })).toBeVisible();
    await expect(visitor.getByRole('heading', { name: 'Four levels.' })).toBeVisible();
    // the age rule, the code version and early access are visible "to be confirmed" placeholders, never invented
    for (const fact of ['community.minAge', 'community.conductVersion', 'launch.earlyAccess']) await expect(visitor.locator(`[data-fact="${fact}"]`).first()).toContainText(/to be confirmed/i);
    await expect(visitor.locator('#how-you-get-in')).toContainText(/separate/i);
    // the public teaser: a rounded member count and open polls and events, with nothing private in it
    const teaser = visitor.getByTestId('teaser');
    await expect(teaser).toBeVisible();
    await expect(teaser).not.toContainText(/@|venue|blue door/i);
    // a visitor is asked to sign in, or to shop
    await expect(visitor.getByRole('link', { name: /Sign in to enter/ })).toHaveAttribute('href', '/after-hours/join');
    await expect(visitor.getByRole('link', { name: 'Shop the pairs' }).first()).toHaveAttribute('href', '/shop');
    await expect(visitor.locator('main')).not.toContainText(/\b(heaven|holy|divine|devil|evil|hell|sin|horror|discount|sale)\b/i);
  });

  test('is sent to the sign-in step with an explanation, from every members page', async ({ page: visitor }) => {
    for (const path of ['/after-hours/home', '/after-hours/vote', '/after-hours/ideas', '/after-hours/events', '/after-hours/fits', '/after-hours/discuss', '/after-hours/discuss/1', '/after-hours/profile']) {
      await visitor.goto(path);
      await expect(visitor, path).toHaveURL(/\/after-hours\/join$/);
      await expect(visitor.getByRole('heading', { level: 1 })).toHaveText(/Sign in to step inside\./);
    }
    await expect(visitor.getByTestId('join')).toHaveAttribute('data-state', 'sign-in');
    await expect(visitor.getByTestId('conduct')).toContainText('Plain words only.');
    await expect(visitor.getByTestId('conduct').locator('[data-fact="community.minAge"]')).toContainText(/to be confirmed/i);
    // the media and upload routes answer a signed-out caller with nothing useful, and never a stack trace
    const media = await visitor.request.get('/api/community/media/abcDEF123456');
    expect(media.status()).toBe(404);
    expect(await media.text()).toBe('');
    const upload = await visitor.request.post('/api/community/uploads', { multipart: { purpose: 'FIT', file: { name: 'x.png', mimeType: 'image/png', buffer: Buffer.from('x') } } });
    expect(upload.status()).toBe(401);
    expect(await upload.json()).toMatchObject({ ok: false, code: 'SIGN_IN_REQUIRED' });
  });

  test('is told, calmly, when an invitation link cannot be used', async ({ page: visitor }) => {
    for (const invite of ['not-a-real-token-123456', 'x', '../../etc/passwd']) {
      await visitor.goto(`/after-hours/join?invite=${encodeURIComponent(invite)}`);
      await expect(visitor.getByTestId('join')).toHaveAttribute('data-state', 'invalid');
      await expect(visitor.getByRole('heading', { level: 1 })).toHaveText(/We could not open this invitation\./);
      await expect(visitor.locator('main')).not.toContainText(/INVALID_OR_EXPIRED|undefined|error/i);
    }
  });

  test('without a first order is told that it opens the door', async ({ browser }) => {
    const buyerless = await verifiedCustomer(admin, 'uinoorder');
    const alone = await browser.newContext({ baseURL: 'http://127.0.0.1:3000', reducedMotion: 'reduce' });
    const solo = await alone.newPage();
    await solo.goto('/after-hours/join');
    await solo.getByLabel('Email address').fill(buyerless.email);
    await solo.getByLabel('Password').fill(customerPassword);
    await solo.getByRole('button', { name: /^Sign in/ }).click();
    await expect(solo).toHaveURL(/\/after-hours\?gate=order$/);
    const notice = solo.getByTestId('gate-notice');
    await expect(notice).toContainText(/first order/i);
    await expect(solo.getByRole('link', { name: 'Shop the pairs' }).first()).toHaveAttribute('href', '/shop');
    await solo.goto('/after-hours/vote');
    await expect(solo).toHaveURL(/gate=order/);
    await alone.close();
  });
});

test.describe('a guest who becomes a member', () => {
  test('claims their place from the invitation, sets a password, reads the Code of Conduct and steps inside', async () => {
    memberEmail = uniqueEmail('uiguest');
    const buyer = new ApiClient();
    const firstName = `Nova${letters()}`;
    const order = await guestCheckout(buyer, variantId, memberEmail, 1, { firstName, lastName: 'Reyes' });
    const paid = await simulatePayment(buyer, order.id, 'success');
    expect(paid.success, paid.message).toBe(true);
    const invitation = new URL(await messageUrl(admin, memberEmail, '/after-hours/join'));
    const link = `${invitation.pathname}${invitation.search}`;

    // the claim: the account is created from the order's own details, the password is chosen from the emailed link
    await page.goto(link);
    await expect(page.getByTestId('join')).toHaveAttribute('data-state', 'claim');
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(/Claim your place\./);
    await expect(page.getByTestId('join')).toContainText('***@example.invalid');
    await expect(page.getByTestId('join')).not.toContainText(memberEmail);
    await page.getByRole('button', { name: /Create my account/ }).click();
    await expect(page.getByTestId('claim-sent')).toContainText(/we have sent a link to choose your password/i);
    const verify = new URL(await messageUrl(admin, memberEmail, '/account/verify'));
    const client = new ApiClient();
    const verified = await client.query('mutation($token:String!,$password:String!){verifyCustomerAccount(token:$token,password:$password){__typename ... on CurrentUser{id} ... on ErrorResult{errorCode}}}', { token: verify.searchParams.get('token'), password: customerPassword });
    expect(verified.verifyCustomerAccount.__typename).toBe('CurrentUser');

    // the same link now means "your place is waiting": sign in, read the code, confirm
    await page.goto(link);
    await expect(page.getByTestId('join')).toHaveAttribute('data-state', 'sign-in');
    await signInHere(memberEmail);
    await expect(page.getByTestId('join')).toHaveAttribute('data-state', 'conduct');
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(new RegExp(`Welcome, ${firstName} R\\.`));
    await expect(page.getByTestId('conduct-form').getByRole('button', { name: /Enter After Hours/ })).toBeVisible();
    await page.getByLabel(/I have read the Code of Conduct/).check();
    await page.getByRole('button', { name: /Enter After Hours/ }).click();
    await expect(page).toHaveURL(/\/after-hours\/home$/);
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(new RegExp(`Welcome back, ${firstName} R\\.`));
    await expect(page.getByTestId('conduct-banner')).toHaveCount(0);

    const found = await adminDo('query($s:String){ahMembers(search:$s){items{id email conductAccepted level}}}', { s: memberEmail });
    expect(found.ahMembers.items[0]).toMatchObject({ email: memberEmail, conductAccepted: true, level: 'MEMBER' });
    memberId = found.ahMembers.items[0].id;
    // the invitation link of an existing member is just a way in
    await page.goto(link);
    await expect(page.getByTestId('join')).toHaveAttribute('data-state', 'member');
    await expect(page.getByTestId('enter-after-hours')).toHaveAttribute('href', '/after-hours/home');
  });
});

test.describe('a member', () => {
  test('sees the dashboard, moves between sections, and the public page now says "enter"', async () => {
    await page.goto('/after-hours/home');
    const nav = page.getByRole('navigation', { name: 'After Hours sections' });
    await expect(nav.getByRole('link')).toHaveText(['Home', 'Vote', 'Ideas', 'Events', 'Fits', 'Discuss', 'Profile']);
    await expect(nav.getByRole('link', { name: 'Home' })).toHaveAttribute('aria-current', 'page');
    await expect(page.getByRole('heading', { name: /Open votes/ })).toBeVisible();
    await expect(page.getByRole('heading', { name: /Coming up/ })).toBeVisible();
    await expect(page.getByRole('heading', { name: /Your level/ })).toBeVisible();
    await expect(page.locator('.co-level').first()).toHaveText('Member');
    await page.goto('/after-hours');
    await expect(page.getByRole('link', { name: /Enter After Hours/ }).first()).toHaveAttribute('href', '/after-hours/home');
    await expect(page.getByTestId('teaser')).toBeVisible();
    // no members page is indexable
    await page.goto('/after-hours/vote');
    await expect(page.locator('meta[name="robots"]')).toHaveAttribute('content', /noindex/);
  });

  test('votes once per poll, sees the results afterwards, can change the vote, and the rules are explained', async () => {
    const title = uniqueTitle('Next theme');
    const single = await openPoll(admin, { title, description: 'Pick one theme.', options: [{ label: 'Rest' }, { label: 'Ritual' }, { label: 'Return' }] });
    const multi = await openPoll(admin, { title: `${title} two`, maxChoices: 2, options: [{ label: 'North' }, { label: 'South' }, { label: 'East' }] });
    const locked = await openPoll(admin, { title: `${title} insiders`, minLevel: 'INSIDER', options: [{ label: 'Gold' }, { label: 'Wine' }] });
    const closing = await openPoll(admin, { title: `${title} closing`, options: [{ label: 'Bone' }, { label: 'Ink' }] });
    await author.client.query('mutation($p:ID!,$o:[ID!]!){ahCastVote(pollId:$p,optionIds:$o){ok}}', { p: closing.id, o: [closing.options[1].id] });
    expect((await setPollStatus(admin, closing.id, 'CLOSED')).ok).toBe(true);

    await page.goto('/after-hours/vote');
    const card = (name: string) => page.getByTestId('poll-card').filter({ hasText: name });

    // one choice: results stay hidden until you vote, then they appear with your vote marked
    const one = card(title).filter({ hasNotText: 'two' }).filter({ hasNotText: 'insiders' }).filter({ hasNotText: 'closing' });
    await expect(one).toContainText('Choose one');
    await expect(one.getByRole('button', { name: /Cast my vote/ })).toBeDisabled();
    await one.getByLabel('Ritual').check();
    await one.getByRole('button', { name: /Cast my vote/ }).click();
    await expect(one.getByRole('list', { name: 'Results' })).toBeVisible();
    await expect(one).toContainText('You voted');
    await expect(one.getByRole('listitem').filter({ hasText: 'Ritual' })).toContainText('Your vote');
    await expect(one.getByRole('listitem').filter({ hasText: 'Ritual' })).toContainText('100%');
    // change it while the poll is open: the new choice replaces the old one
    await one.getByRole('button', { name: 'Change my vote' }).click();
    await one.getByLabel('Return').check();
    await one.getByRole('button', { name: /Update my vote/ }).click();
    await expect(one.getByRole('listitem').filter({ hasText: 'Return' })).toContainText('Your vote');
    await expect(one.getByRole('listitem').filter({ hasText: 'Ritual' })).not.toContainText('Your vote');
    const mine = await adminDo('query($t:Int){ahPollResults(take:$t){id totalVoters options{label votes}}}', { t: 100 });
    expect(mine.ahPollResults.find((item: { id: string }) => item.id === single.id).totalVoters, 'one member, one vote, however often it was changed').toBe(1);

    // up to two choices: a third cannot be ticked
    const two = card(`${title} two`);
    await expect(two).toContainText('Choose up to 2');
    await two.getByLabel('North').check();
    await two.getByLabel('East').check();
    await expect(two.getByLabel('South')).toBeDisabled();
    await two.getByRole('button', { name: /Cast my vote/ }).click();
    await expect(two.getByRole('list', { name: 'Results' })).toBeVisible();
    expect(multi.id).toBeTruthy();

    // a level the member has not reached: said plainly, no form
    const gated = card(`${title} insiders`);
    await expect(gated).toContainText('Insider and above');
    await expect(gated).toContainText('This is open to Insider level and above.');
    await expect(gated.getByRole('button', { name: /Cast my vote/ })).toHaveCount(0);
    expect(locked.id).toBeTruthy();

    // a closed poll shows how everyone chose, without needing a vote
    const done = card(`${title} closing`);
    await expect(done).toContainText('Closed');
    await expect(done.getByRole('list', { name: 'Results' })).toBeVisible();
    await expect(done.getByRole('button', { name: /vote/i })).toHaveCount(0);
  });

  test('shares an idea, follows it, and can withdraw it', async () => {
    await page.goto('/after-hours/ideas');
    await expect(page.getByTestId('empty-state')).toContainText('Nothing here yet.');
    const title = uniqueTitle('A pair about morning');
    // plain text only: a link is refused with a clear message and what was typed is kept
    await page.getByLabel('Title', { exact: true }).fill(title);
    await page.getByLabel('Tell us more').fill('One piece for the first hour of the day, see https://example.com for the mood.');
    await page.getByRole('button', { name: /Share with the team/ }).click();
    await expect(page.getByTestId('idea-form')).toContainText(/plain words|link/i);
    await expect(page.getByLabel('Title', { exact: true })).toHaveValue(title);
    await expect(page.getByLabel('Tell us more')).toHaveValue(/example\.com/);
    // creative work waits for the Creator level
    await expect(page.getByLabel('Creative work')).toBeDisabled();
    await expect(page.getByTestId('idea-form')).toContainText('unlocks at Creator level');

    await page.getByLabel('Tell us more').fill('One piece for the first hour of the day and one for the last, soft light on one side.');
    await page.getByRole('button', { name: /Share with the team/ }).click();
    await expect(page.getByTestId('idea-form')).toContainText('has reached the team');
    const row = page.getByTestId('idea-row').filter({ hasText: title });
    await expect(row).toContainText('Received');
    await expect(page.getByLabel('Title', { exact: true })).toHaveValue('');

    await row.getByRole('button', { name: 'Withdraw' }).click();
    await expect(row).toContainText('Sure?');
    await row.getByRole('button', { name: /Yes, withdraw/i }).click();
    await expect(row).toContainText('Withdrawn');
    await expect(row.getByRole('button', { name: 'Withdraw' })).toHaveCount(0);
  });

  test('RSVPs, joins a waitlist when an event is full, sees the venue only when going, and picks a side for a challenge', async () => {
    const open = await publishedEvent(admin, { title: uniqueTitle('Photo walk'), kind: 'PHOTO_WALK', capacity: 5, venueDetails: 'Meet at the clock tower gate.' });
    const small = await publishedEvent(admin, { title: uniqueTitle('Tiny workshop'), kind: 'WORKSHOP', capacity: 1, venueDetails: 'Second floor, red door.' });
    const challenge = await publishedEvent(admin, { title: uniqueTitle('Styling challenge'), kind: 'STYLING_CHALLENGE', isChallenge: true, capacity: 10, venueDetails: 'The old market square.' });
    const insiders = await publishedEvent(admin, { title: uniqueTitle('Listening room'), kind: 'LISTENING', minLevel: 'INSIDER', capacity: 10 });
    expect((await rsvp(author.client, small.id, 'GOING')).ok).toBe(true); // takes the only place
    expect(open.id && insiders.id).toBeTruthy();

    await page.goto('/after-hours/events');
    const card = (event: { slug: string }) => page.locator(`#${event.slug}`);

    const walk = card(open);
    await expect(walk).toContainText('Photo walk');
    await expect(walk.getByTestId('venue-details')).toHaveCount(0);
    await walk.getByLabel('Bring one guest').check();
    await walk.getByRole('button', { name: /I am going/ }).click();
    await expect(walk.getByTestId('rsvp-panel')).toHaveAttribute('data-phase', 'going');
    await expect(walk).toContainText('You are going with a guest');
    await expect(walk.getByTestId('venue-details')).toContainText('Meet at the clock tower gate.');
    await walk.getByRole('button', { name: 'Cancel my RSVP' }).click();
    await expect(walk.getByTestId('rsvp-panel')).toHaveAttribute('data-phase', 'none');
    await expect(walk.getByTestId('venue-details')).toHaveCount(0);

    // full: the waitlist, then leaving it
    const tiny = card(small);
    await expect(tiny).toContainText(/Full/);
    await tiny.getByRole('button', { name: /Join the waitlist/ }).click();
    await expect(tiny.getByTestId('rsvp-panel')).toHaveAttribute('data-phase', 'waitlist');
    await expect(tiny).toContainText('On the waitlist');
    await expect(tiny.getByTestId('venue-details'), 'the venue is for people who are going').toHaveCount(0);
    await tiny.getByRole('button', { name: 'Leave the waitlist' }).click();
    await expect(tiny.getByTestId('rsvp-panel')).toHaveAttribute('data-phase', 'none');

    // a challenge asks for a side and shows the standings
    const styling = card(challenge);
    await expect(styling).toContainText('Angels against Demons');
    await styling.getByLabel('Demons', { exact: true }).check();
    await styling.getByRole('button', { name: /I am going/ }).click();
    await expect(styling).toContainText('You are going · Demons');
    await expect(styling.getByTestId('challenge-board')).toContainText('Live standings');

    // a level the member has not reached
    await expect(card(insiders)).toContainText('This is open to Insider level and above.');
    await expect(card(insiders).getByRole('button', { name: /I am going|waitlist/ })).toHaveCount(0);
  });

  test('uploads a photo that waits for review, sees it only as its owner, and then sees it live after approval', async () => {
    await page.goto('/after-hours/fits');
    await expect(page.getByTestId('fit-form')).toBeVisible();
    // a file that is not a photo is refused before anything is sent
    await page.locator('input[type=file]').setInputFiles({ name: 'notes.txt', mimeType: 'text/plain', buffer: Buffer.from('hello') });
    await expect(page.getByTestId('fit-form').getByRole('alert')).toContainText(/JPEG, PNG or WebP/);
    await page.locator('input[type=file]').setInputFiles({ name: 'big.png', mimeType: 'image/png', buffer: Buffer.alloc(5 * 1024 * 1024 + 10) });
    await expect(page.getByTestId('fit-form').getByRole('alert')).toContainText(/too large/i);
    // sending without a photo is explained
    await page.getByRole('button', { name: /Share my fit/ }).click();
    await expect(page.getByTestId('fit-form').getByRole('alert')).toContainText(/Choose a photo/);

    const caption = uniqueTitle('Market morning');
    await page.locator('input[type=file]').setInputFiles({ name: 'fit.png', mimeType: 'image/png', buffer: await imageFixture({ format: 'png', width: 320, height: 400 }) });
    await expect(page.getByAltText('The photo you chose')).toBeVisible();
    await page.getByLabel('Caption').fill(caption);
    await page.getByLabel('Your side').selectOption('angels');
    await page.getByRole('button', { name: /Share my fit/ }).click();
    await expect(page.getByTestId('fit-form')).toContainText(/waiting for review/i);

    const mine = page.getByTestId('my-fit').filter({ hasText: caption });
    await expect(mine).toHaveAttribute('data-status', 'PENDING_REVIEW');
    await expect(mine).toContainText('Waiting for review');
    await expect(mine).toContainText('Only you can see');
    // the owner's photo is served through the storefront's own route, with the API's safety headers
    const thumb = mine.locator('img');
    await expect.poll(() => thumb.evaluate(element => (element as HTMLImageElement).naturalWidth)).toBeGreaterThan(0);
    const src = await thumb.getAttribute('src');
    expect(src).toMatch(/^\/api\/community\/media\/[A-Za-z0-9_-]+\?size=thumb$/);
    const served = await context.request.get(src!);
    expect(served.status()).toBe(200);
    expect(served.headers()['content-type']).toBe('image/webp');
    expect(served.headers()['x-content-type-options']).toBe('nosniff');
    expect(served.headers()['cache-control']).toMatch(/private/);
    expect(served.headers()['content-security-policy']).toMatch(/sandbox/);
    expect(JSON.stringify(served.headers())).not.toMatch(/set-cookie|authorization/i);
    // not on the wall for anyone else yet
    const wall = page.locator('#wall');
    await expect(wall.getByTestId('fit-card').filter({ hasText: caption })).toHaveCount(0);
    // another member's browser (the author, over the API) cannot see it either
    const hidden = await author.client.query('{ahFits{ok total fits{id caption}}}');
    expect(hidden.ahFits.fits.map((fit: { caption: string }) => fit.caption)).not.toContain(caption);

    // staff approve; the next visit shows it live, on the wall, with no like button of its own
    await approveFit(admin, await fitIdByCaption(caption));
    await page.reload();
    await expect(page.getByTestId('my-fit').filter({ hasText: caption })).toContainText('Live');
    const onWall = page.locator('#wall').getByTestId('fit-card').filter({ hasText: caption });
    await expect(onWall).toBeVisible();
    await expect(onWall).toContainText('You');
    await expect(onWall.getByTestId('react-button')).toHaveCount(0);
    await expect(onWall.getByRole('button', { name: /Report/ })).toHaveCount(0);

    // taking it down needs a second tap
    const own = page.getByTestId('my-fit').filter({ hasText: caption });
    await own.getByRole('button', { name: 'Take it down' }).click();
    await own.getByRole('button', { name: /Yes, take it down/ }).click();
    await expect(own).toContainText('Withdrawn');
  });

  test("likes another member's fit and reports it", async () => {
    const caption = uniqueTitle('Dawn Bloom');
    const media = await uploadImage(author, 'FIT');
    const shared = await submitFit(author.client, { mediaId: media, caption, side: 'demons' });
    expect(shared.ok, JSON.stringify(shared)).toBe(true);
    await approveFit(admin, shared.fit!.id);

    await page.goto('/after-hours/fits');
    const card = page.locator('#wall').getByTestId('fit-card').filter({ hasText: caption });
    await expect(card).toContainText(author.displayName);
    await expect(card).toContainText('Demons');
    await expect(card.locator('img')).toHaveAttribute('src', /^\/api\/community\/media\/.+size=thumb$/);
    // filters keep what was asked for
    await page.getByRole('navigation', { name: 'Filter fits' }).getByRole('link', { name: 'Angels' }).click();
    await expect(page).toHaveURL(/side=angels/);
    await expect(page.locator('#wall').getByTestId('fit-card').filter({ hasText: caption })).toHaveCount(0);
    await page.getByRole('navigation', { name: 'Filter fits' }).getByRole('link', { name: 'Demons' }).click();
    await expect(card).toBeVisible();

    const like = card.getByTestId('react-button');
    await expect(like).toHaveAttribute('aria-pressed', 'false');
    await like.click();
    await expect(like).toHaveAttribute('aria-pressed', 'true');
    await expect(like).toContainText('1');
    await page.reload();
    await expect(card.getByTestId('react-button')).toHaveAttribute('aria-pressed', 'true');
    await card.getByTestId('react-button').click();
    await expect(card.getByTestId('react-button')).toHaveAttribute('aria-pressed', 'false');

    // report: pick a reason, send, and the thanks does not say what happens next
    await card.getByText('Report', { exact: true }).click();
    await card.getByLabel('Reason').selectOption('SPAM');
    await card.getByLabel(/Anything we should know/).fill('Looks like an advert.');
    await card.getByRole('button', { name: 'Send report' }).click();
    await expect(card).toContainText('Thank you for telling us');
    const queue = await adminDo('{ahReports(status:"OPEN",take:200){items{targetType targetId reason reporterName}}}');
    expect(queue.ahReports.items.some((report: { targetType: string; targetId: string; reason: string }) => report.targetType === 'FIT' && report.targetId === shared.fit!.id && report.reason === 'SPAM')).toBe(true);
  });

  test('joins a discussion: replies, replies to a reply, edits, deletes, reports, and starts a thread of their own', async () => {
    const title = uniqueTitle('Wearing a pair across a week');
    const thread = await createThread(author.client, { category: 'STYLING', title, body: 'Does anyone mix the two sides in one outfit?' });
    expect(thread.ok, JSON.stringify(thread)).toBe(true);
    const first = await postComment(author.client, thread.thread!.id, 'I keep one quiet layer so the other side can speak.');
    expect(first.ok).toBe(true);

    await page.goto('/after-hours/discuss');
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(/Talk it through\./);
    await page.getByRole('navigation', { name: 'Filter discussions' }).getByRole('link', { name: 'Styling' }).click();
    await expect(page).toHaveURL(/category=styling/);
    const row = page.getByTestId('thread-row').filter({ hasText: title });
    await expect(row).toContainText('Styling');
    await expect(row).toContainText(/1s*reply/);
    await row.click();
    await expect(page).toHaveURL(/\/after-hours\/discuss\/\d+$/);
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(title);
    await expect(page.getByTestId('thread')).toContainText('Does anyone mix the two sides');

    // a reply to the thread
    const own = uniqueTitle('I wear it under dark');
    await page.getByLabel('Join the conversation').fill(own);
    await page.getByRole('button', { name: /Post reply/ }).click();
    const mine = page.getByTestId('comment').filter({ hasText: own });
    await expect(mine).toBeVisible();
    await expect(mine).toContainText('You');

    // a reply to another member's comment sits one level below it, and replies cannot be replied to
    const theirs = page.getByTestId('comment').filter({ hasText: 'one quiet layer' });
    await theirs.getByRole('button', { name: 'Reply' }).click();
    await page.getByLabel(new RegExp(`Reply to ${author.displayName.replace('.', '\\.')}`)).fill('That is the hint I needed.');
    await theirs.getByRole('button', { name: 'Post reply' }).click();
    const nested = page.locator('.co-replies').getByTestId('comment').filter({ hasText: 'That is the hint I needed.' });
    await expect(nested).toBeVisible();
    await expect(nested.getByRole('button', { name: 'Reply' })).toHaveCount(0);

    // edit your own comment while the window is open, then delete it
    await mine.getByRole('button', { name: 'Edit' }).click();
    await page.getByLabel('Edit your comment').fill(`${own} (edited)`);
    await page.getByRole('button', { name: 'Save' }).click();
    await expect(page.getByTestId('comment').filter({ hasText: `${own} (edited)` })).toContainText('edited');
    await page.getByTestId('comment').filter({ hasText: `${own} (edited)` }).getByRole('button', { name: 'Delete' }).click();
    await page.getByRole('button', { name: /Yes, delete/ }).click();
    await expect(page.getByText('This comment was deleted.')).toBeVisible();

    // report another member's comment
    await theirs.getByText('Report', { exact: true }).click();
    await theirs.getByLabel('Reason').selectOption('HARASSMENT');
    await theirs.getByRole('button', { name: 'Send report' }).click();
    await expect(theirs).toContainText('Thank you for telling us');
    // and one's own content has no report button
    await expect(page.getByTestId('comment').filter({ hasText: 'This comment was deleted.' }).getByText('Report', { exact: true })).toHaveCount(0);

    // a plain-text rule applies to replies too
    await page.getByLabel('Join the conversation').fill('write to me at someone@example.com');
    await page.getByRole('button', { name: /Post reply/ }).click();
    await expect(page.getByTestId('comment-form').first()).toContainText(/plain|email/i);

    // start a thread of one's own: the new thread opens
    await page.goto('/after-hours/discuss');
    await page.locator('#start summary').click();
    const mineTitle = uniqueTitle('What should the next drop ask');
    const form = page.getByTestId('thread-form');
    await form.getByLabel('Topic').selectOption('CITY');
    await form.getByLabel('Your city').fill('Mumbai');
    await form.getByLabel('Title', { exact: true }).fill(mineTitle);
    await form.getByLabel('Your message').fill('The last one asked who we are. What do you want a drop to answer?');
    await page.getByRole('button', { name: /Start the thread/ }).click();
    await expect(page).toHaveURL(/\/after-hours\/discuss\/\d+$/);
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(mineTitle);
    await expect(page.getByTestId('thread')).toContainText('You');
    await expect(page.getByTestId('no-replies')).toBeVisible();
  });

  test('keeps a display name, side, city and bio, and keeps what was typed when something is refused', async () => {
    await page.goto('/after-hours/profile');
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(/How you appear\./);
    const name = uniqueTitle('Nova');
    await page.getByLabel('Display name').fill(name);
    await page.getByLabel('Your side').selectOption('demons');
    await page.getByLabel('Your city').fill('Pune');
    await page.getByLabel('A line about you').fill('Night walks and loud records.');
    await page.getByRole('button', { name: /Save profile/ }).click();
    await expect(page.getByTestId('profile-form')).toContainText('Your profile is saved.');
    await page.reload();
    await expect(page.getByLabel('Display name')).toHaveValue(name);
    await expect(page.getByLabel('Your side')).toHaveValue('demons');
    await expect(page.getByLabel('Your city')).toHaveValue('Pune');
    await expect(page.locator('.co-who').first()).toContainText(name);

    // refused: a link in the bio; the form keeps what was typed
    await page.getByLabel('A line about you').fill('Find me at https://example.com');
    await page.getByRole('button', { name: /Save profile/ }).click();
    await expect(page.getByTestId('profile-form')).toContainText(/plain words|link/i);
    await expect(page.getByLabel('A line about you')).toHaveValue('Find me at https://example.com');
    await expect(page.getByLabel('Display name')).toHaveValue(name);
    // refused: a name that belongs to the team
    await page.getByLabel('A line about you').fill('Night walks.');
    await page.getByLabel('Display name').fill('Moderator');
    await page.getByRole('button', { name: /Save profile/ }).click();
    await expect(page.getByTestId('profile-form')).toContainText(/kept for the A&D team/i);
    // refused: too short, explained before it is sent
    await page.getByLabel('Display name').fill('N');
    await page.getByRole('button', { name: /Save profile/ }).click();
    expect(await page.getByLabel('Display name').evaluate(element => (element as HTMLInputElement).validity.valid)).toBe(false);
    // other members see only the display name: nothing else about the member is on any members page
    await page.goto('/after-hours/home');
    await expect(page.locator('main')).not.toContainText(memberEmail);
    await expect(page.locator('main')).not.toContainText(/Reyes/);
  });

  test('is paused with an explanation when a moderator suspends them, and comes back when restored', async () => {
    const reason = 'Automated test of the pause notice.';
    const paused = await adminDo('mutation($id:ID!,$reason:String!){ahSuspendMember(memberId:$id,reason:$reason){ok code}}', { id: memberId, reason });
    expect(paused.ahSuspendMember.ok).toBe(true);
    try {
      await page.goto('/after-hours/vote');
      await expect(page).toHaveURL(/\/after-hours\?gate=paused$/);
      await expect(page.getByTestId('gate-notice')).toContainText(/paused/i);
      await expect(page.getByTestId('gate-notice')).not.toContainText(reason);
      await expect(page.getByRole('link', { name: /Enter After Hours/ })).toHaveCount(0);
      // an upload from a paused member is refused and re-worded
      const upload = await context.request.post('/api/community/uploads', { multipart: { purpose: 'FIT', file: { name: 'x.png', mimeType: 'image/png', buffer: await imageFixture({ format: 'png', width: 40, height: 40 }) } } });
      expect([401, 403]).toContain(upload.status());
      expect(JSON.stringify(await upload.json())).not.toMatch(/Automated|reason/);
    } finally {
      const restored = await adminDo('mutation($id:ID!,$reason:String!){ahRestoreMember(memberId:$id,reason:$reason){ok code}}', { id: memberId, reason: 'Automated test finished.' });
      expect(restored.ahRestoreMember.ok).toBe(true);
    }
    await page.goto('/after-hours/vote');
    await expect(page).toHaveURL(/\/after-hours\/vote$/);
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(/What should we create next\?/);
  });

  test('the upload and media routes refuse what they should', async () => {
    const png = await imageFixture({ format: 'png', width: 40, height: 40 });
    // not this site's own page
    const foreign = await context.request.post('/api/community/uploads', { headers: { 'sec-fetch-site': 'cross-site' }, multipart: { purpose: 'FIT', file: { name: 'x.png', mimeType: 'image/png', buffer: png } } });
    expect(foreign.status()).toBe(403);
    const foreignOrigin = await context.request.post('/api/community/uploads', { headers: { origin: 'https://evil.example' }, multipart: { purpose: 'FIT', file: { name: 'x.png', mimeType: 'image/png', buffer: png } } });
    expect(foreignOrigin.status()).toBe(403);
    // not a multipart body at all
    const wrong = await context.request.post('/api/community/uploads', { data: { purpose: 'FIT' } });
    expect(wrong.status()).toBe(400);
    expect(await wrong.json()).toMatchObject({ ok: false, code: 'NO_FILE' });
    // too big: stopped here, before the API sees it
    const big = await context.request.post('/api/community/uploads', { multipart: { purpose: 'FIT', file: { name: 'big.png', mimeType: 'image/png', buffer: Buffer.alloc(6 * 1024 * 1024) } } });
    expect(big.status()).toBe(413);
    expect(await big.json()).toMatchObject({ ok: false, code: 'FILE_TOO_LARGE' });
    // not an image: the API checks the bytes and the answer is re-worded
    const fake = await context.request.post('/api/community/uploads', { multipart: { purpose: 'FIT', file: { name: 'x.png', mimeType: 'image/png', buffer: Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"></svg>') } } });
    expect([400, 415], 'the contract says 400; the API answers 415 for a wrong type').toContain(fake.status());
    const body = await fake.json();
    expect(body.ok).toBe(false);
    expect(['UNSUPPORTED_TYPE', 'INVALID_IMAGE']).toContain(body.code);
    expect(body.message).toMatch(/JPEG|image/i);
    // media: a made-up id and a path trick are the same bare 404
    for (const id of ['abcDEF123456', '0b9f3a52-1c8e-4a7d-9f60-123456789abc', '..%2F..%2Fetc', 'x']) {
      const missing = await context.request.get(`/api/community/media/${id}`);
      expect(missing.status(), id).toBe(404);
      expect(await missing.text()).toBe('');
    }
  });

  test('had no script errors or server errors anywhere on the way', async () => {
    expect(problems).toEqual([]);
  });
});
