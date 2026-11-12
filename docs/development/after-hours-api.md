# After Hours community: the API contract

For the storefront (Phase 6b) and the Dashboard. Everything here is the **Shop API** at `http://127.0.0.1:3001/shop-api` unless it says Admin or REST. The commerce app is development-only. Design background: [backend-design.md](../revamp/backend-design.md) section 4; code: `apps/commerce/src/plugins/after-hours/`. The canonical SDL is `apps/commerce/src/plugins/after-hours/schema.ts` (`shopSchema`, `adminSchema`); this document explains how to use it and lists every `code`.

Contents: [1 Conventions](#1-conventions) · [2 Membership and invitations](#2-membership-and-invitations) · [3 Shop API](#3-shop-api) · [4 REST: uploads and media](#4-rest-uploads-and-media) · [5 Admin API](#5-admin-api) · [6 Mail](#6-mail) · [7 Limits](#7-limits-and-text-rules) · [8 Storefront notes](#8-storefront-notes) · [9 Demo data](#9-demo-data) · [10 Launch gates](#10-known-limits-and-launch-gates)

## 1. Conventions

**Typed payloads, never GraphQL errors.** Every Shop operation is `Public` at the GraphQL layer and decides membership itself, so none of them throws for anything a visitor can cause (not signed in, not a member, suspended, wrong level, limits, bad input, unknown id). Each returns `{ ok, code, message, <entity> }` with HTTP 200. The storefront's `request()` treats any GraphQL error as "the shop is offline", so a GraphQL error here means a genuine bug. `message` is safe to show to the member; branch on `code`. No Shop operation mints an anonymous session.

**Enum-like values are plain strings** (inputs and outputs). An unexpected value in an input is `INVALID_INPUT`, never a GraphQL validation error. `side` is always lowercase `angels` | `demons` (the catalogue `Realm`); input is case-insensitive.

| Field | Values |
| --- | --- |
| member `level` | `MEMBER` < `INSIDER` < `CREATOR` < `CITY_HOST` (higher includes lower) |
| member `status` | `ACTIVE`, `SUSPENDED`, `LEFT` (only `ACTIVE` members can use the community) |
| poll `status` (Shop shows) | `OPEN`, `CLOSED`, `PUBLISHED` (a poll past its close time shows `CLOSED`) |
| poll `resultsVisibility` | `AFTER_VOTE` (a member sees results once they voted, everyone once closed), `AFTER_CLOSE` |
| poll option `refType` | `FREE`, `DROP`, `PAIR` (`refSlug` is the drop or pair slug) |
| idea `kind` / `status` | `IDEA`, `CREATIVE` / `SUBMITTED`, `UNDER_REVIEW`, `SHORTLISTED`, `ACCEPTED`, `DECLINED`, `WITHDRAWN` |
| event `kind` | `PHOTO_WALK`, `WORKSHOP`, `RUN`, `LISTENING`, `MUSIC`, `STYLING_CHALLENGE`, `OTHER` |
| event `status` | `PUBLISHED`, `COMPLETED` (Shop never lists `DRAFT` or `CANCELLED`) |
| RSVP `status` | `GOING`, `WAITLIST`, `CANCELLED`, `ATTENDED`, `NO_SHOW` |
| fit `status` | `PENDING_REVIEW`, `APPROVED`, `REJECTED`, `REMOVED`, `WITHDRAWN` (members see only `APPROVED` fits of others, all of their own) |
| thread `category` | `GENERAL`, `STYLING`, `DROPS`, `EVENTS`, `CITY` (`CITY` needs a `city`) |
| thread `status` | `OPEN`, `LOCKED` (listed); `HIDDEN`, `REMOVED` are never returned |
| comment `status` | `VISIBLE` (has `body`), `HIDDEN`, `REMOVED`, `DELETED` (kept so replies stay attached; `body` is null) |
| report `targetType` | `FIT`, `THREAD`, `COMMENT`, `MEMBER` |
| report `reason` | `SPAM`, `HARASSMENT`, `HATE`, `SEXUAL`, `VIOLENCE`, `PRIVACY`, `IMPERSONATION`, `OTHER` |

**Common gate codes**, returned by every member operation, checked in this order:

| `code` | Meaning | What to show |
| --- | --- | --- |
| `SIGN_IN_REQUIRED` | No signed-in session (send the account's bearer token) | Send to sign-in |
| `NOT_A_MEMBER` | Signed in, but no first paid order yet (`ahMyCommunity` says `NOT_ELIGIBLE` for the same case) | "After Hours opens with your first order" |
| `SUSPENDED` | A moderator suspended the member | Generic "your access is paused"; the reason is staff-only |
| `LEVEL_TOO_LOW` | The member's level lacks the capability or the poll/event `minLevel` | Name the needed level (it is in `message`) |
| `RATE_LIMITED` | Per-member budget exceeded (section 7) | "Slow down, try again shortly" |
| `INVALID_INPUT` | Missing, malformed or out-of-range input | Show `message` (it names the field) |
| `TEXT_REJECTED` | Free text contained a URL, email address or phone number | Show `message` |
| `NOT_FOUND` | Unknown id, or not visible to this member | 404 |

**Sessions.** The member's identity is the signed-in account session: send `Authorization: Bearer <token>` as for any account call. Membership is by **customer** (an account with a first paid order), never by guest session.

**Forwarded client IP.** Only the two anonymous operations (`ahInvitation`, `ahPublicTeaser`) use a per-client limit; forward the signed `X-AD-Client`/`X-AD-Ts`/`X-AD-Sig` headers exactly as in [checkout-api.md section 1](./checkout-api.md#1-conventions) when `TRUSTED_PROXY_HOPS >= 1`. Without them only the per-token and global ceilings apply.

## 2. Membership and invitations

Membership is **automatic and tied to the first paid order**. Nobody applies and staff only promote.

1. **Eligibility** = the customer has an order in `PaymentSettled`, `PartiallyShipped`, `Shipped`, `PartiallyDelivered` or `Delivered`. A signed-in verified account with such an order is a member.
2. **When an order is placed** (Vendure's post-commit `OrderPlacedEvent`; never a handler that could roll back a payment):
   * **Account holder** (the order's customer has a verified user): the member row is created at once and an `ACCEPTED` invitation plus a `community-invitation` mail (variant `member`, link `/after-hours/join?invite=<token>`) is queued.
   * **Guest** (no account, or an unverified registration): a `PENDING` invitation (valid 30 days) and a `community-invitation` mail (variant `guest`, same link shape) is queued. No member exists yet. The order confirmation's `localOrderView.community` says `{ eligible: true, accountRequired: true }`.
3. **Claim.** The guest claims by registering with the **same email** (the claim flow in [checkout-api.md section 8](./checkout-api.md#8-claiming-an-account): register without a password, resend the order's names, set the password at verification). `AccountVerifiedEvent` then creates the member (same Customer, so the order counts) and marks the invitation `ACCEPTED`. The guest's browser session never becomes a member; only the verified account does.
4. **Backstops.** Opening the community while signed in is also a lazy ensure (`ahMyCommunity`, and every other member operation, create the missing member row for an eligible customer), and an hourly worker sweep (scheduled task `ah-hourly-sweep`; `runScheduledTask(id: "ah-hourly-sweep")` runs it now) repairs the 25 newest eligible customers whose order was placed in the last 48 hours and whose event was missed, closes open polls past their close time and deletes orphaned uploads. All of them are idempotent (unique customer, deduplicated mail `community-invitation:<customer id>`).
5. **Display name.** Generated from the account's names, e.g. `Maya L.`, made unique with a number if needed. Members change it with `ahUpdateProfile`.

**The join link** `/after-hours/join?invite=<token>` is in the invitation mail (it is on the dashboard's link allowlist). The storefront page should call `ahInvitation(token)` (Public):

```graphql
query Invite($token: String!) {
  ahInvitation(token: $token) { ok code message invitation { status accountRequired emailMasked displayName expiresAt claim { emailAddress firstName lastName } } }
}
```

* `ok: false`, `code: INVALID_OR_EXPIRED`: unknown, malformed, revoked or expired token (identical answer for every case). `RATE_LIMITED`: slow down. `OK`:
* `status: PENDING`, `accountRequired: true`: show "Create your account with this email to claim your place" and run the claim flow with `claim` (the full email and names the order was placed with; present only while pending, never for an account holder). After verification and sign-in the member exists.
* `status: ACCEPTED`, `accountRequired: false`: the person is already a member. If signed in, continue to `ahMyCommunity`; otherwise send to sign-in.
* The join step also shows the **Code of Conduct** and the TBC age/eligibility fact, then calls `ahAcceptConduct` (records `conductAccepted`; it is recorded, not a gate).

Staff-only promotion: `ahSetMemberLevel` (Admin). There is no self-service level up.

## 3. Shop API

All results are `{ ok code message ... }`. `ID`s are strings. Dates are ISO strings. List queries answer `INVALID_INPUT` with an empty list for an unknown `scope`, `side` or `category`, and `NOT_FOUND` for an unknown or not-visible slug or id.

### Identity

```graphql
query { ahMyCommunity { ok code message eligible member { id displayName level status side city bio notifyReplies conductAccepted joinedAt capabilities } } }
```
`code`: `OK` · `SIGN_IN_REQUIRED` · `NOT_ELIGIBLE` (signed in, no paid order: `eligible: false`) · `SUSPENDED` (`member: null`). This is the server gate for the members area; it lazily creates the member row. `capabilities` lists what the member's level may do: `VOTE, RSVP, SUBMIT_IDEA, SUBMIT_FIT, REACT, CREATE_THREAD, COMMENT, REPORT` for everyone, plus `SUBMIT_CREATIVE` (CREATOR and CITY_HOST), `HOST_EVENT` (CITY_HOST).

```graphql
mutation Profile($input: AhProfileInput!) { ahUpdateProfile(input: $input) { ok code message member { id displayName side city bio notifyReplies } eligible } }
# input: { displayName?, side?, city?, bio?, notifyReplies? }   "" clears side, city or bio; omitted/null = unchanged
mutation { ahAcceptConduct { ok code message member { conductAccepted } eligible } }
```
`ahUpdateProfile` `code`: `OK` · gate · `INVALID_INPUT` (name 2 to 30 characters, bio at most 280, city at most 60, side `angels|demons`) · `TEXT_REJECTED` · `DISPLAY_NAME_TAKEN` · `DISPLAY_NAME_RESERVED` (staff words such as admin, moderator, official) · `RATE_LIMITED`.

### Public

```graphql
query { ahPublicTeaser { ok code message teaser { memberCount openPolls { title closesAt optionCount } upcomingEvents { slug title kind startsAt city isChallenge } } } }
```
No sign-in. `memberCount` is the number of active members, floored to a multiple of 5 for display. Never returns venue details, option labels, names or text. `code`: `OK` · `RATE_LIMITED`. For the public `/after-hours` page (early-access wording is the storefront's).

### Polls

```graphql
query { ahPolls { ok code message polls { id slug title description status opensAt closesAt minLevel maxChoices resultsVisibility resultsVisible totalVoters canVote lockedReason myOptionIds options { id position label refType refSlug votes sharePercent } } } }
query($slug: String!) { ahPoll(slug: $slug) { ok code message poll { ...same } } }
mutation($pollId: ID!, $optionIds: [ID!]!) { ahCastVote(pollId: $pollId, optionIds: $optionIds) { ok code message poll { ...same } } }
```
* Lists `OPEN`, `CLOSED` and `PUBLISHED` polls, open first. `canVote` is true only while the poll is open, inside its window and at the member's level; otherwise `lockedReason` is `NOT_YET_OPEN`, `CLOSED` or `LEVEL_TOO_LOW`. `votes`, `sharePercent` and `totalVoters` are `null` while `resultsVisible` is false (before the member voted under `AFTER_VOTE`, or before close under `AFTER_CLOSE`).
* **Voting**: send 1 to `maxChoices` distinct option ids of that poll. **Revoting** while the poll is open replaces the member's previous choice entirely (the response shows the new `myOptionIds`). Parallel votes by one member are serialised and can never exceed `maxChoices`.
* `ahCastVote` `code`: `OK` · gate · `NOT_FOUND` · `POLL_NOT_YET_OPEN` · `POLL_CLOSED` · `LEVEL_TOO_LOW` (poll `minLevel`) · `NO_CHOICE` · `TOO_MANY_CHOICES` · `INVALID_OPTION` (not an option of this poll) · `DUPLICATE_OPTION` · `RATE_LIMITED` (30 votes a minute).

### Ideas

```graphql
query { ahMyIdeas { ok code message ideas { id kind title body status staffNote mediaId mediaUrl createdAt updatedAt } } }
mutation($input: AhIdeaInput!) { ahSubmitIdea(input: $input) { ok code message idea { id status } } }   # { kind: "IDEA"|"CREATIVE", title, body, mediaId? }
mutation($id: ID!) { ahWithdrawIdea(id: $id) { ok code message idea { id status } } }
```
Title 3 to 120, body 10 to 2000 characters, plain text. `CREATIVE` needs the `SUBMIT_CREATIVE` capability (CREATOR level or higher). `mediaId` is the id returned by an upload with `purpose=IDEA` (section 4). `staffNote` is the reviewer's note and is visible to the author. `code`: `OK` · gate · `INVALID_INPUT` · `TEXT_REJECTED` · `LEVEL_TOO_LOW` · `MEDIA_NOT_FOUND` (not yours, wrong purpose or already used) · `RATE_LIMITED` (5 a week). Withdraw: `OK` · `NOT_FOUND` · `INVALID_STATE` (only submitted, under review or shortlisted ideas can be withdrawn).

### Events and RSVP

```graphql
query($scope: String) { ahEvents(scope: $scope) { ok code message events { id slug title description kind status startsAt endsAt city capacity minLevel isChallenge host { memberId displayName } seatsTaken seatsLeft waitlistCount canRsvp lockedReason venueDetails challengeClosed challengeResult myRsvp { id status side guests queuedAt waitlistPosition } } } }
# scope: "UPCOMING" (default: not yet ended), "PAST" or "ALL"
query($slug: String!) { ahEvent(slug: $slug) { ok code message event { ...same } } }
mutation($eventId: ID!, $status: String!, $side: String, $guests: Int) { ahRsvp(eventId: $eventId, status: $status, side: $side, guests: $guests) { ok code message rsvp { id status side guests waitlistPosition } event { ...same } } }
```
* `venueDetails` is returned **only** to members whose RSVP is `GOING` or `ATTENDED`; it is `null` for everyone else. `seatsTaken` counts each going member plus their guest; `seatsLeft` is `null` for unlimited capacity.
* `ahRsvp` `status` input: `GOING` or `CANCELLED`. Capacity is enforced under a row lock: when full a `GOING` request becomes `WAITLIST` (ordered by when the member queued). Cancelling a going RSVP promotes the earliest waitlisted party that fits. `guests` is 0 or 1 (default 0). A challenge event needs `side` (`angels` or `demons`, defaulting to the member's profile side). Asking `GOING` while already `GOING` or `WAITLIST` updates side and guests.
* `code`: `OK` (going or cancelled) · `WAITLISTED` (`ok: true`, `rsvp.status = WAITLIST`) · gate · `NOT_FOUND` · `EVENT_NOT_OPEN` (not published or cancelled) · `EVENT_STARTED` · `LEVEL_TOO_LOW` · `SIDE_REQUIRED` · `GUESTS_UNAVAILABLE` (no room for the extra guest; the previous RSVP stands) · `INVALID_INPUT` · `RATE_LIMITED` (20 a minute).

### Fits (photos)

Upload first (section 4), then attach. Fits are **pre-moderated**: a new fit is invisible to everyone but its author until staff approve it.

```graphql
query($side: String, $eventId: ID, $take: Int, $skip: Int) { ahFits(side: $side, eventId: $eventId, take: $take, skip: $skip) { ok code message total fits { id caption productSlug pairSlug side eventId consentToFeature imageUrl thumbUrl memberName reactionCount reactedByMe mine createdAt } } }
query { ahMyFits { ok code message total fits { id status moderationNote ...same } } }
mutation($input: AhFitInput!) { ahSubmitFit(input: $input) { ok code message fit { id status } } }
# { mediaId, caption?, productSlug?, pairSlug?, side?, eventId?, consentToFeature }
mutation($id: ID!) { ahWithdrawFit(id: $id) { ok code message fit { id status } } }
mutation($fitId: ID!, $on: Boolean!) { ahReactToFit(fitId: $fitId, on: $on) { ok code message votesRemaining fit { id reactionCount reactedByMe } } }
```
* `ahFits` returns approved fits only, newest first (`take` default 24, max 60). `imageUrl` and `thumbUrl` are paths on the **API origin** (`/community/media/<id>` and `...?size=thumb`); the browser cannot send the bearer token, so proxy them (section 8).
* `ahSubmitFit`: caption at most 500 characters (optional); `productSlug`, if set, must be an existing product (`UNKNOWN_PRODUCT`); `pairSlug` is a slug shape only. With `eventId` the event must be an open **challenge** the member is `GOING` or `ATTENDED` for; the entry's side is then the RSVP's side. `code`: `OK` · gate · `INVALID_INPUT` · `TEXT_REJECTED` · `MEDIA_NOT_FOUND` · `UNKNOWN_PRODUCT` · `EVENT_NOT_OPEN` (not a challenge, not published, or already closed) · `NOT_ENTRANT` · `TOO_MANY_ENTRIES` (3 per challenge) · `RATE_LIMITED` (3 a day).
* `ahReactToFit` toggles a reaction on an **approved** fit. On a challenge entry a reaction is a **vote**: at most 3 per member per challenge, not on your own entry, not after the challenge closes; `votesRemaining` is then set. `code`: `OK` · gate · `NOT_FOUND` · `OWN_ENTRY` · `NO_VOTES_LEFT` · `CHALLENGE_CLOSED` · `RATE_LIMITED`.
* `ahWithdrawFit`: pending or approved fits only (`INVALID_STATE` otherwise).

```graphql
query($eventId: ID!) { ahLeaderboard(eventId: $eventId) { ok code message leaderboard { eventId eventTitle closed winner closedAt angels { entries votes rsvps attendees } demons { entries votes rsvps attendees } } } }
```
Angels versus Demons totals for a challenge event: live until staff close it, then the stored result. `winner` is `angels`, `demons`, `tie` or `null` (not closed). `code`: `OK` · gate · `NOT_FOUND` (unknown or not a challenge).

### Discussions

Threads and comments are **post-moderated**: visible at once, reportable, auto-hidden when 3 distinct members have an open report on them.

```graphql
query($category: String, $city: String, $take: Int, $skip: Int) { ahThreads(category: $category, city: $city, take: $take, skip: $skip) { ok code message total threads { id category city title body status pinned authorName mine commentCount lastPostAt createdAt } } }
query($id: ID!) { ahThread(id: $id) { ok code message thread { ...same } } }
query($threadId: ID!, $take: Int, $skip: Int) { ahComments(threadId: $threadId, take: $take, skip: $skip) { ok code message total comments { id threadId parentId authorName body status mine canEdit editedAt createdAt } } }
mutation($input: AhThreadInput!) { ahCreateThread(input: $input) { ok code message thread { id } } }     # { category, city?, title, body }
mutation($threadId: ID!, $parentId: ID, $body: String!) { ahPostComment(threadId: $threadId, parentId: $parentId, body: $body) { ok code message comment { id } } }
mutation($id: ID!, $body: String!) { ahEditComment(id: $id, body: $body) { ok code message comment { id body editedAt } } }
mutation($id: ID!) { ahDeleteComment(id: $id) { ok code message comment { id status } } }
mutation($targetType: String!, $targetId: ID!, $reason: String!, $detail: String) { ahReport(targetType: $targetType, targetId: $targetId, reason: $reason, detail: $detail) { ok code message } }
```
* Threads: pinned first, then newest activity (`take` default 20, max 50). Title 3 to 140, body 5 to 4000. `CITY` needs `city`. Comments are oldest first (`take` default 50, max 200) and **flat**: a reply has `parentId` pointing at a top-level comment (one reply level only). A non-`VISIBLE` comment has `body: null`; render a placeholder.
* A comment is 1 to 2000 characters; the author may edit within 15 minutes (`canEdit`) and delete at any time (soft delete).
* `ahCreateThread` `code`: `OK` · gate · `INVALID_INPUT` · `TEXT_REJECTED` · `RATE_LIMITED` (3 an hour). `ahPostComment`: `OK` · gate · `NOT_FOUND` · `THREAD_LOCKED` · `REPLY_DEPTH` (cannot reply to a reply) · `INVALID_INPUT` · `TEXT_REJECTED` · `RATE_LIMITED` (6 a minute, 60 a day). `ahEditComment`: `OK` · `NOT_FOUND` · `INVALID_STATE` · `EDIT_WINDOW_CLOSED` · text codes · `RATE_LIMITED`. `ahDeleteComment`: `OK` · `NOT_FOUND` · `INVALID_STATE`.
* `ahReport` (`targetId` is the fit, thread, comment or member id): `OK` · gate · `INVALID_INPUT` · `NOT_FOUND` (not visible to the reporter) · `OWN_CONTENT` · `ALREADY_REPORTED` · `RATE_LIMITED` (10 a day). The reporter is never told whether the item was auto-hidden. A reply to your thread or comment sends a `thread-reply` mail when your profile has `notifyReplies` on (at most one per thread per hour).

## 4. REST: uploads and media

Both routes are on the **API origin** (`http://127.0.0.1:3001`), authenticate with the member's `Authorization: Bearer <token>` (the Authenticated guard runs **before** the multipart body is read, so an anonymous caller's body is never parsed), and are rate-limited.

### `POST /community/uploads`

`multipart/form-data` with exactly one `file` part and a text field `purpose` = `FIT` or `IDEA`. Maximum 5 MB.

* Accepts **JPEG, PNG and WebP only**, detected from the file's bytes (the declared type and extension are ignored): SVG, GIF, animated images, HEIC, PDF and anything else are refused. At most 25 megapixels. The image is auto-rotated, shrunk to fit 2048 px, **re-encoded as WebP so all metadata (EXIF, GPS, ICC, comments) is dropped**, and a 480 px thumbnail is made. Bytes are stored under the git-ignored `apps/commerce/private/uploads/` with a random id.
* Success, `201`: `{ ok: true, code: "OK", media: { id, purpose, status: "PENDING_REVIEW", width, height, bytes } }`. **Use `media.id` as `mediaId`** in `ahSubmitFit` or `ahSubmitIdea`. A new image waits for staff approval; unattached uploads are deleted after 24 hours.
* Errors are `{ ok: false, code, message }` with an HTTP status: `400 NO_FILE` (also an empty file), `400 TOO_MANY_FILES`, `400 INVALID_UPLOAD` (malformed multipart), `400 INVALID_INPUT` (purpose), `415 UNSUPPORTED_TYPE` (judged by the bytes before it costs an upload from the allowance), `400 INVALID_IMAGE` (corrupt, truncated, animated or over 25 megapixels; counts as an upload), `403` (not signed in: Vendure's own `{ statusCode, message }` body), `403 NOT_A_MEMBER` / `SUSPENDED` / `LEVEL_TOO_LOW` (typed body), `413 FILE_TOO_LARGE`, `429 RATE_LIMITED` (5 uploads an hour, 20 images awaiting review; `Retry-After` set), `503 BUSY` (2 images already being processed), `500 STORAGE_FAILED`.

### `GET /community/media/:id`

Serves the processed WebP (`?size=thumb` for the 480 px thumbnail) to **active members** for **approved** media, and to the **owner** for their own media while it is pending or approved (so authors see their pending fit). Everyone else (including staff, another member, an unknown id, and any rejected, removed or withdrawn image, whose bytes are deleted) gets the same `404`; a suspended owner gets it too. Headers: `Cache-Control: private, max-age=60`, `X-Content-Type-Options: nosniff`, `Content-Security-Policy: sandbox; default-src 'none'`, `Content-Type: image/webp`. Staff review images through the Admin query `ahModerationMedia`, not this route.

## 5. Admin API

`http://127.0.0.1:3001/admin-api`, Dashboard-facing. Authorised with `@Allow` custom permissions (a navigation `isVisible` is presentation only): **`ReadCommunity`**, **`ModerateCommunity`**, **`ManageCommunity`** (assignable to a role like any permission; SuperAdmin has all). Reads accept any of the three; the writes below need exactly the permission named. Mutations answer with a typed `{ ok, code, message }` (`NOT_FOUND`, `INVALID_INPUT`, `INVALID_STATE` for a forbidden transition, `OK`); a missing permission is Vendure's normal `FORBIDDEN` GraphQL error.

| Permission | Operations |
| --- | --- |
| `ReadCommunity` (or Moderate/Manage) | `ahMembers`, `ahPollResults`, `ahIdeas`, `ahAdminEvents`, `ahEventRsvps`, `ahFitQueue`, `ahThreadQueue`, `ahCommentQueue`, `ahReports`, `ahAuditLog`, `ahCommunitySummary`, `marketingSummary` |
| `ModerateCommunity` | `ahSuspendMember`, `ahRestoreMember`, `ahReviewIdea`, `ahMarkAttendance`, `ahModerateFit`, `ahModerateThread`, `ahModerateComment`, `ahResolveReport`, `ahModerationMedia` |
| `ManageCommunity` | `ahSetMemberLevel`, `ahSavePoll`, `ahSetPollStatus`, `ahSaveEvent`, `ahSetEventStatus`, `ahCloseChallenge`, `ahSendDropNotification` |

* **Members**: `ahMembers(search, level, status, take, skip)`; `ahSetMemberLevel(memberId, level, reason)`, `ahSuspendMember(memberId, reason)`, `ahRestoreMember(memberId, reason)` (reason 5 to 300 characters, written to the audit log).
* **Polls**: `ahSavePoll(input)` creates or edits a **draft** (1 to 10 options, `maxChoices` 1 to the option count, `closesAt` after `opensAt`; a non-draft poll answers `INVALID_STATE`; the slug comes from the title unless given and cannot change later; `SLUG_TAKEN` for a clash). `ahSetPollStatus(id, status)` moves forward only: `DRAFT → OPEN` (needs at least 2 options, else `TOO_FEW_OPTIONS`, and a future close time, else `CLOSE_NOT_IN_FUTURE`), `OPEN → CLOSED`, `CLOSED → PUBLISHED`, `PUBLISHED → ARCHIVED`. `ahPollResults(status, take)` returns polls with live vote counts.
* **Ideas**: `ahIdeas(status, ...)`, `ahReviewIdea(id, status, staffNote)`: `SUBMITTED → UNDER_REVIEW | DECLINED`, `UNDER_REVIEW → SHORTLISTED | ACCEPTED | DECLINED`, `SHORTLISTED → ACCEPTED | DECLINED`. The note (at most 500 characters) is visible to the author.
* **Events**: `ahSaveEvent(input)` (a new event is a `DRAFT`; a draft or published event can be edited, a cancelled or completed one answers `INVALID_STATE`; `HOST_NOT_ELIGIBLE` unless the host is an active City host; `SLUG_TAKEN`; raising `capacity` promotes waitlisted parties; a published event cannot start or stop being a challenge), `ahSetEventStatus(id, status)`: `DRAFT → PUBLISHED | CANCELLED`, `PUBLISHED → COMPLETED | CANCELLED`. `ahAdminEvents`, `ahEventRsvps(eventId)`, `ahMarkAttendance(rsvpId, status: ATTENDED | NO_SHOW)` (the event must have started, else `EVENT_NOT_STARTED`), `ahCloseChallenge(eventId)` (stores the Angels-versus-Demons result and completes the event; `ALREADY_CLOSED` the second time, `INVALID_STATE` for an event that is not a published challenge).
* **Moderation**: `ahFitQueue(status, ...)` (default `PENDING_REVIEW`; `REJECT`, `REMOVE`, `HIDE` and member suspension need a reason of 5 to 300 characters, `APPROVE` does not), `ahModerateFit(id, decision: APPROVE | REJECT | REMOVE, reason)` (`REJECT` and `REMOVE` also delete the stored image bytes), `ahThreadQueue` / `ahCommentQueue` (filter by `status`, default `HIDDEN`), `ahModerateThread(id, action: HIDE | RESTORE | LOCK | UNLOCK | PIN | UNPIN | REMOVE, reason)`, `ahModerateComment(id, action: HIDE | RESTORE | REMOVE, reason)` (these also resolve the item's open reports), `ahReports(status, ...)` (default `OPEN`, oldest first, each with a short preview of the reported item) and `ahResolveReport(id, resolution: ACTIONED | DISMISSED, note)`. `ahModerationMedia(mediaId)` returns the image as a data URL of at most 800 px (`null` when the bytes are gone). Every view and decision is written to the audit log.
* **Audit**: `ahAuditLog(action, targetType, take, skip)`. Actions: `MEMBER_CREATED`, `MEMBER_LEVEL`, `MEMBER_SUSPENDED`, `MEMBER_RESTORED`, `POLL_SAVED`, `POLL_STATUS`, `IDEA_REVIEWED`, `EVENT_SAVED`, `EVENT_STATUS`, `RSVP_ATTENDANCE`, `CHALLENGE_CLOSED`, `FIT_MODERATED`, `THREAD_MODERATED`, `COMMENT_MODERATED`, `REPORT_RESOLVED`, `AUTO_HIDE`, `MEDIA_VIEWED`, `MEDIA_SWEEP`, `DROP_NOTIFICATION`. Actions by the system (automatic membership, auto-hide, sweeps) have `actorName: "system"`; staff actions name the staff user and never a member.
* **Summaries**: `ahCommunitySummary` (counts for the dashboard) and `marketingSummary` (newsletter and drop-notify subscription counts by status).
* **`ahSendDropNotification(dropSlug, dropName)`** (`ManageCommunity`): queues the `notify-drop-live` mail to every **confirmed** `DROP_NOTIFY` subscriber of that drop slug through the existing mail outbox. Idempotent: the dedupe key `drop-live:<slug>:<subscription id>` means running it twice sends nothing new (`alreadyQueued`). `code`: `OK` · `INVALID_INPUT` (slug shape).

## 6. Mail

Rendered by `plugins/mail/templates.ts` and delivered through the outbox (see [checkout-api.md section 9](./checkout-api.md#9-mail)); every message has an absolute `url` on `SHOP_ORIGIN`.

| `kind` | Trigger | Link | Dedupe key |
| --- | --- | --- | --- |
| `community-invitation` (`variant: member`) | first paid order of an account holder, or a lazy/sweep ensure | `/after-hours/join?invite=<token>` | `community-invitation:<customer id>` |
| `community-invitation` (`variant: guest`) | first paid order of a guest or unverified registration | same | same (one invitation per customer, ever) |
| `thread-reply` | a reply to a thread or comment, recipient has `notifyReplies` | `/after-hours/discuss/<thread id>` | `thread-reply:<thread>:<member>:<clock hour>` |
| `notify-drop-live` | `ahSendDropNotification` | `/drops/<slug>` | `drop-live:<slug>:<subscription id>` |

The invitation token is stored only as a hash and the mail row is scrubbed after sending. The thread link is **`/after-hours/discuss/<id>`**: the storefront route is `discuss/[id]` (the Phase 4 template said `threads/<id>`; the template and the dashboard allowlist were changed together).

## 7. Limits and text rules

Per member, in memory (single process, reset on restart), via the same `LocalRequestBudget` as the rest of the app:

| Action | Limit | Action | Limit |
| --- | --- | --- | --- |
| Vote or reaction | 30 a minute | Comment (or edit) | 6 a minute and 60 a day |
| Thread | 3 an hour | Fit | 3 a day |
| Upload | 5 an hour | Report | 10 a day |
| Idea | 5 a week | RSVP | 20 a minute |
| Profile change | 10 an hour | | |

Anonymous: `ahInvitation` 20 per token and 15 minutes, 30 per forwarded client and 15 minutes, 600 global; `ahPublicTeaser` 60 per forwarded client and minute, 600 global. Upload quotas: 20 images awaiting review per member, 2 concurrent processing jobs.

A refused request does not use up an allowance when the refusal is cheap and certain: bad input, unknown ids, wrong media, a missing capability and (for uploads) a file that is not a JPEG, PNG or WebP are all answered before the budget is touched. Once the work starts (a stored comment, a decoded image, a report, a vote), it counts. Refused attempts keep counting toward the longer windows they already exceeded.

**Plain text only.** Every free-text field (display name, bio, city, titles, bodies, comments, captions, details, reasons) goes through `cleanText`: Unicode NFC; control, bidirectional-override, zero-width and other invisible formatting characters stripped; whitespace collapsed (single-line fields lose line breaks); length bounded in code points; and it is **rejected** (`TEXT_REJECTED`) when it contains a URL or domain, an email address or a phone-number-like digit sequence (including simple obfuscations such as `name [at] mail [dot] com`). Escape on output; nothing is ever HTML.

## 8. Storefront notes

* **Gate**: the `(members)` layout calls `ahMyCommunity` with the member's token. `SIGN_IN_REQUIRED` → sign-in; `NOT_ELIGIBLE` → explain that After Hours opens with the first order; `SUSPENDED` → pause notice; `OK` → render.
* **Proxy uploads and images** through Next route handlers that attach the member's bearer token: `POST /api/after-hours/uploads` → `POST {API}/community/uploads` (stream the multipart body, keep the 5 MB cap, map the JSON error codes) and `GET /api/after-hours/media/[id]` → `GET {API}/community/media/<id>` (copy `Content-Type` and the security headers; keep `Cache-Control: private`). The `imageUrl` and `thumbUrl` fields hold the API path; rewrite the prefix to your proxy route.
* **Never call these operations from the browser with the token**; do it from server components, actions or route handlers (the token lives in an HttpOnly cookie, as for the account area).
* **Typed codes**: switch on `code`, never on `message`. A GraphQL error from any `ah*` operation means a bug or an outage, so the existing "offline" treatment is right.
* **Side switch / theme**: community pages are neutral (`PageShell side="both"`); `angels`/`demons` appear only as a member's chosen side and challenge sides.
* **NEXT DROP notify-me** uses the existing `subscribeDropNotify`; staff trigger the "live" mail from the Dashboard or `ahSendDropNotification`.

## 9. Demo data

`npm run seed` adds, idempotently by slug, clearly labelled **DEMO** records (never real community content): the open poll `demo-next-drop` (3 options, open for 30 days), the published event `demo-after-hours-meetup` (about two weeks ahead, capacity 12) and one demo idea (`DEMO: A quiet-luxury capsule`) authored by the member `DEMO Member`. That member is backed by a guest customer (`demo-community@example.invalid`) that nobody can sign in as. Re-running the seed changes nothing, except that an open demo poll about to lapse is extended and a finished demo event moves forward. Remove them from the Dashboard (archive the poll, cancel the event) before any real use.

## 10. Known limits and launch gates

* **Human moderation is a launch gate.** There is no automated image or text screening: every image is held for staff approval, text is moderated after the fact. Do not open the community without people on the moderation queue.
* **In-memory limits** are per process and reset on restart; per-client limits mean something only with signed forwarded headers behind a trusted proxy.
* **Image storage** is the local `apps/commerce/private/uploads` folder: no virus scanning, no backups, no CDN. Production needs object storage, retention and a deletion/DSAR process.
* **Fits are members-only**; `consentToFeature` is stored for a future lookbook and nothing uses it yet.
* **Reports on fits** reach the queue but do not auto-hide (a pre-moderated fit has no hidden state); threads and comments auto-hide at three distinct open reporters.
* **Age/eligibility and the Code of Conduct text** are placeholders until the founders supply them.
* **Running the API specs** (`tests/e2e/community.spec.ts`, `community-moderation.spec.ts`; both are in `npm run test:e2e:api`): together they make about 520 Shop API requests, 270 Admin API requests and 14 account registrations. The dev API allows 1,500 requests and 60 registrations (and 60 verifications) per five minutes per process, so run them in a fresh window, not straight after other API specs or twice in a row. They tidy up after themselves as far as the API allows (test polls archived, test events cancelled, test threads and photos removed, ideas withdrawn, reports dismissed); the test accounts and members remain.
* Development only: the commerce app still refuses to start outside `APP_ENV=development`; nothing here relaxes a release gate in [security-baseline.md](./security-baseline.md).
