# Backend design: checkout, payments, mail, newsletter, After Hours

Design for `apps/commerce` (Vendure 3.8.1) behind the revamp. Companion to `revamp-plan.md`.
`C\` = `apps/commerce/src/`, `S\` = `apps/storefront/src/`.

## 0. Verified facts that shape the design

- **sharp needs no new package.** `@vendure/asset-server-plugin` already requires `sharp ~0.35.3`; the lockfile resolves 0.35.5. Declare `"sharp": "0.35.5"` in `apps/commerce/package.json` (workspace-edge change in `package-lock.json`; `npm ci` fails without it).
- Vendure's default `orderByCode` strategy lets any anonymous caller read any order for 2 hours. The repo's strict strategy (`vendure-config.ts` `orderByCodeAccessStrategy`) is correct: keep it and add narrow Public queries.
- A route-scoped `express.raw()` in a `beforeListen` hook is safe for webhooks (Vendure only renames `jsonParser`/`urlencodedParser`).
- Webhook and REST routes sit outside `localApiRequestLimits`; they need their own limiters.
- `registerCustomerAccount` on a guest email reuses that Customer and patches names with `input.firstName || ''`, so a claim that omits names blanks them.
- **Pre-hijack risk:** `applyVerificationPassword` rejects a verify-time password if registration already stored one. Claim flow: register WITHOUT a password and WITH the order's names, set the password at verify; the verify page must fail closed on PasswordAlreadySet and route to reset. Record the API pre-registration risk as a launch gate.
- `localOperationsSummary.mode` must stay `LOCAL_SIMULATION` (commerce-api.spec asserts it). Add a separate `paymentMode` field.
- `messageUrl()` in e2e helpers runs `new URL(message.url)` on every message for a recipient: every mail needs an absolute `url`.
- `setup-local.mjs` preserves an existing `.env`: new keys need safe defaults in code and setup must *append* missing keys.
- `S\lib\commerce.ts` `request()` throws on any GraphQL error and the storefront then reports "offline". Expected conditions (validation, gating, limits, stock) must return typed payloads `{ ok, code, message, ... }`.
- `registerBlockingEventHandler` exists in 3.8 but is rejected for community work: a bug there would roll back payments.

## 1. Razorpay against a mock

**Env** (`C\environment.ts`; metadata-only returns `simulator`): `PAYMENT_MODE=simulator|razorpay-mock|razorpay-test` (code default `simulator`), `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, `RAZORPAY_WEBHOOK_SECRET`, `RAZORPAY_API_BASE`, `PAYMENT_HOLD_MINUTES=15`, `FORWARD_SECRET` (shared with the storefront).
- Mock mode: loopback http base (`http://127.0.0.1:3003/v1`) and a `rzp_test_` key. Test mode: base exactly `https://api.razorpay.com/v1`, a `rzp_test_` key, secrets of at least 16 characters. `rzp_live_` is always rejected.
- The simulator mutation stays available in every mode so existing specs are untouched. Mode only gates the Razorpay mutations and what the storefront shows.
- `setup:local` writes `PAYMENT_MODE=razorpay-mock` plus mock keys for new `.env` files and **appends missing keys to existing ones**.

**Plugin** `C\plugins\razorpay\`: `signature.ts` (pure; HMAC-SHA256 hex over `order_id|payment_id`, and over the raw body for webhooks; length check then `timingSafeEqual`), `client.ts` (fetch, Basic auth, 8 s timeout; only GETs retry), `razorpay.service.ts`, `handler.ts`, `webhook.controller.ts`, plus `local-workflows/trusted-payment.ts` which generalises the queryRunner-keyed WeakMap flag in `simulator.ts` and replaces `hasLocalPayment`.

**Handler `razorpay-payment`:** `createPayment` requires the trusted flag (so native `addPaymentToOrder` bypass fails like the simulator); re-validates from the DB (the `razorpay_order` row is bound to this order, `amount === row.amountMinor === order.totalWithTax`, currency INR, payment id unused); returns Settled with `transactionId` = Razorpay payment id. `createRefund` locks the payment row and checks capacity like the simulator, then POSTs `/payments/:id/refund {amount, speed:'normal', receipt:'ad-rf-<uuid>'}`; processed → Settled, pending → Pending; `refund.processed` completes via `orders.settleRefund`, `refund.failed` via `transitionRefundToState(Failed)`. Known limit: the gateway call sits inside the admin transaction so an orphan refund is possible; the `receipt` plus `GET /payments/:id/refunds` is the reconciliation path.

**Shop API**
- `localPaymentConfig { mode, razorpayKeyId, simulatorEnabled }` (Public).
- `createRazorpayOrder(orderId): { ok, code, message, session { razorpayOrderId, amountMinor, currency, keyId, mode, prefill, expiresAt } }`: authorise the actor (section 2), check the mode is enabled and the order is AddingItems or ArrangingPayment; make the gateway call BEFORE taking locks, reusing the existing CREATED row if amount/currency are unchanged; then lock the order row and stock rows, re-check the total, check stock minus other orders' holds; transition AddingItems → ArrangingPayment, upsert holds, supersede old rows, audit.
- `confirmRazorpayPayment(orderCode, razorpayOrderId, razorpayPaymentId, razorpaySignature): { status PAID|PENDING|FAILED|REFUND_INITIATED, receipt, order }`: verify the signature, `GET /payments/:id`, capture if `authorized` (all network work before `withTransaction`), then `settle()`.

**`settle()`** is idempotent, keyed on `razorpay_payment.razorpayPaymentId` UNIQUE, and runs from three triggers: client confirm, webhook, and a worker reconcile task every 5 minutes (polls `GET /orders/:id/payments` for CREATED rows; makes `razorpay-test` usable without a tunnel). It locks the order and checks the binding, re-checks stock (excluding the order's own hold), sets the trusted flag, calls `orders.addPaymentToOrder`, asserts PaymentSettled. Any failure (stock gone, amount mismatch, stale order) triggers an automatic full refund; the row goes to REFUND_PENDING and a `payment-auto-refund` mail is queued.

**Webhook** `POST /payments/razorpay/webhook`: raw-body middleware (64 KB) with its own limiter (300/min/IP); verify `X-Razorpay-Signature`; insert `razorpay_webhook_event(eventId UNIQUE from X-Razorpay-Event-Id)` RECEIVED → PROCESSED|FAILED. Return 200 for handled, ignored, duplicate or permanently invalid events; 500 for transient errors so Razorpay retries. Events: `payment.authorized`, `payment.captured`, `order.paid`, `payment.failed`, `refund.processed`, `refund.failed`.

**Stock holds** `payment_stock_hold(orderId, productVariantId, quantity, expiresAt)` UNIQUE(order, variant): advisory, checked under `lockStockLevelsForVariants` at session creation and at settle; `simulatePayment` also subtracts other orders' holds; Vendure allocation untouched; expired holds ignored with a daily purge. Native `addItemToOrder` cannot see holds (documented limit).

**Order guards** (`order-guards.ts`): for to ∈ {ArrangingPayment, PaymentAuthorized, PaymentSettled} require `order.customer.emailAddress` and complete addresses. ArrangingPayment: a signed-in verified owner OR a guest whose customer has no User. Authorized/Settled: the trusted flag only (simulator or Razorpay), never a staff manual payment.

**Mock** `tools/mock-razorpay.mjs` on `127.0.0.1:3003`: exports `createMock()` for in-process tests, reads secrets from `apps/commerce/.env`. Implements `/v1/orders`, `/v1/payments/:id`, capture, refund, `/orders/:id/payments`, Basic auth. Control endpoints: `/__mock/pay?outcome=success|failed|authorized&deliver=client|webhook|both|duplicate|tamper|none` and `/__mock/health`. Add to the `dev` concurrently list, CI start steps and `wait-for-local.mjs`.

**Storefront contract:** branch on `localPaymentConfig.mode`. `razorpay-mock` renders a dev-only labelled component whose server action calls `/__mock/pay` then `confirmRazorpayPayment`; `razorpay-test` loads `checkout.js` and calls the same confirm action (a future CSP must allow `checkout.razorpay.com` and `api.razorpay.com`). `confirm` returns `receipt`; the storefront stores it in an HttpOnly cookie and redirects to `/order/[code]`.

**Tests:** unit (signature positive/negative incl. a re-serialised body failing; amount/currency/binding validator; env-mode matrix incl. `rzp_live_` rejected; `RazorpayClient` against the in-process mock). Playwright `razorpay-mock.spec.ts` (skips unless mode is razorpay-mock): happy path with duplicate confirm and webhook replay giving one Payment; webhook-only settle; forged confirm and forged webhook change nothing; cart changed after session leads to refund and no placed order; decline then retry; stock-zero between session and pay leads to auto-refund; two-buyers hold race; admin refund and concurrent refunds cannot exceed capture; native `addPaymentToOrder(method:"razorpay")` bypass rejected.

## 2. Guest checkout, confirmation, track, claim

- **Migration A** `C\migrations\1793460000000-checkout-payments-mail.ts` (raw SQL with `down`): `local_workflow_audit.actorUserId` DROP NOT NULL; ADD `actorKind varchar(12) NOT NULL DEFAULT 'USER'` (USER|GUEST|SYSTEM|WEBHOOK); ADD `actorCustomerId integer REFERENCES customer ON DELETE RESTRICT`; `CHECK (actorKind <> 'USER' OR actorUserId IS NOT NULL)`; index on `orderId`. `audit()` takes an actor and never does `Number(undefined)`.
- **`actorOrder(ctx, orderId)`** replaces `ownedOrder` on payment paths: signed in = the verified owner as today; anonymous = `ctx.session.activeOrderId == orderId` AND the customer has an email and no User. Do not clear `activeOrderId` in the plugin path so same-key retries still authorise (Vendure self-heals on the next `activeOrder` read). Returns stay account-only.
- Native `setCustomerForOrder` supplies guest contact (EmailAddressConflictError when the email belongs to a registered customer; AlreadyLoggedInError when signed in). Add the field to `authFields` in `request-limits.ts` (60 per 5 minutes on the shared socket bucket: a known limit).
- **`localOrderView(code, receipt, email): LocalOrderView`** (`@Allow(Public)` so no anonymous sessions are minted): authorised by the verified owner session OR a valid receipt OR code + email (normalised, `timingSafeEqual` on SHA-256). Placed orders only. Every failure returns the identical null. Limits: 10 per 15 min per forwarded-IP+code, plus 5 per code. The DTO carries lines, totals, address, payment, fulfillments, `canClaim`, community info, and no other PII.
- **`receipt.ts`** (pure): `b64url(JSON{c,e}).b64url(HMAC(HKDF(COOKIE_SECRET,'ad-receipt-v1')))`; TTL 48 h for the cookie, 30 d in email links; `/order/[code]?t=` is exchanged for the cookie and redirected.
- Call `createAddressesForNewCustomer` after settlement **only** for signed-in verified owners; never write address-book rows onto an unverified guest Customer.
- **Tests** (`guest-checkout.spec.ts`): guest pay by simulator; `orderByCode` stays denied; view by receipt and by email; wrong email equals unknown code; tampered/expired receipt null; foreign session cannot pay; EmailAddressConflict and AlreadyLoggedIn; claim (register without password, names resent, verify with password) and the guest order appears in history; audit row has `actorKind=GUEST` and a null user; the sixth wrong-email attempt is limited. Unit: receipt tamper/expiry/code-binding.

## 3. Email, newsletter, notify-me

- **`plugins/mail/`:** `MailTransport { name, send() }`, `LocalFileTransport` (same `private/dev-outbox/<uuid>.json` shape so `localDevelopmentMessages`, `messageUrl` and the dashboard inbox keep working), a null transport for tests. `MAIL_TRANSPORT` accepts only `local-file`; a real provider is a future transport plus a gate review. `templates.ts` is pure: `escapeHtml`, URLs built from `SHOP_ORIGIN` only, headers stripped of CR/LF.
- **`MailService.enqueue(ctx, { kind, to, data, dedupeKey })`:** insert `mail_outbox` ON CONFLICT dedupeKey DO NOTHING in the caller's transaction; publish `MailQueuedEvent` (delivered post-commit via `ofType`); then `queue.add({outboxId},{retries:5, backoff})` runs `send-mail` on the worker. A ScheduledTask re-adds rows stuck QUEUED for more than 2 minutes. Token-bearing kinds are scrubbed after send. The worker is required for mail, as it already is for search indexing.
- Account mail moves onto MailService: `LocalOutboxService` account events become kinds `verification|password-reset|email-change` with identical JSON.
- **Templates and triggers:** `order-confirmation` (`OrderPlacedEvent` subscriber, dedupe `order-confirmation:<code>`), `community-invitation` (member and guest variants), `newsletter-confirm`, `notify-confirm`, `notify-drop-live` (dedupe `drop-live:<slug>:<subId>`), `payment-auto-refund`, `thread-reply` (at most one per thread per member per hour, gated by `notifyReplies`).
- **Display names in mail:** the seed writes overlay display names into Vendure product and variant names, so order mail shows the non-legacy names.
- **`localAccountLink`** (`apps/commerce/src/plugins/operations-dashboard/operations-model.ts:26`) becomes an allowlist table keeping the origin check: `/account/verify`, `/account/reset-password`, `/account/verify-email` (currently missing) take `token`; `/order/*` takes `t`; `/newsletter/confirm|unsubscribe` and `/notify/confirm|unsubscribe` take `token`; `/after-hours/join` takes `invite`; `/after-hours/discuss/<id>` takes no parameter. Extend `operations-model.test.mjs`.
- **`marketing_subscription`:** `email`, `kind` NEWSLETTER|DROP_NOTIFY, `topic` (drop slug, regex-validated only), `status`, `confirmTokenHash` (7-day, single use), `consentVersion`, `consentAt`, `source`, `ipHash` (HMAC, never the raw IP). UNIQUE(email, kind, topic), capped at 25 per email. **Double opt-in.**
- **Mutations:** `subscribeNewsletter` and `subscribeDropNotify` take email, consent, source and a honeypot and return the same `{ ok: true }` in every case (no enumeration); `confirmMarketingSubscription(token)`; `unsubscribeMarketing(token)` is an idempotent stateless HMAC token (HKDF label `ad-unsub-v1`), and mails carry List-Unsubscribe with one-click POST. Limits: 5/hour per forwarded IP, 3/day per email, global ceiling.
- **Tests:** unit for templates, dedupe keys and allowlist. Playwright `mail-marketing.spec.ts`: confirmation mail; replayed payment sends no second mail; double opt-in; unsubscribe; uniform responses; rate limits.

## 4. After Hours plugin (`C\plugins\after-hours\`, tables prefixed `ah_`)

Custom permissions `ReadCommunity`, `ModerateCommunity`, `ManageCommunity` via `authOptions.customPermissions`. Services: Membership, Poll, Idea, Event, Fit, Media, Thread, Moderation, Limits, Audit. Pure modules: `rules.ts`, `text.ts`, `media-rules.ts`.

All tables have `id`, `createdAt`, `updatedAt`; FKs are named `<table>_<col>_fkey`; enums get SQL CHECKs.

| Table | Key columns and constraints |
| --- | --- |
| `ah_member` | `customerId` UQ, level MEMBER/INSIDER/CREATOR/CITY_HOST, status ACTIVE/SUSPENDED/LEFT, `displayName`, `displayKey` UQ (NFKC, lowercased), side, city, bio ≤280, `firstOrderId`, `notifyReplies`, suspension fields |
| `ah_invitation` | `customerId` UQ, `orderId`, email, `tokenHash` UQ, status PENDING/ACCEPTED/EXPIRED/REVOKED |
| `ah_poll` | slug UQ, status DRAFT/OPEN/CLOSED/PUBLISHED/ARCHIVED, opens/closes, `minLevel`, `maxChoices`, resultsVisibility AFTER_VOTE/AFTER_CLOSE |
| `ah_poll_option` | UQ(pollId, position), label, refType FREE/DROP/PAIR, `refSlug` |
| `ah_poll_vote` | UQ(pollId, memberId, optionId), index on `optionId`; serialised per member by a row lock on `ah_member` |
| `ah_idea` | kind IDEA/CREATIVE, title ≤120, body ≤2000, optional `mediaId`, status SUBMITTED/UNDER_REVIEW/SHORTLISTED/ACCEPTED/DECLINED/WITHDRAWN, `staffNote` |
| `ah_event` | slug UQ, kind (PHOTO_WALK/WORKSHOP/RUN/LISTENING/MUSIC/STYLING_CHALLENGE/OTHER), status DRAFT/PUBLISHED/CANCELLED/COMPLETED, starts/ends, city, venue details shown to GOING only, capacity, `minLevel`, `hostMemberId`, `isChallenge`, `challengeResult` jsonb |
| `ah_event_rsvp` | UQ(eventId, memberId), status GOING/WAITLIST/CANCELLED/ATTENDED/NO_SHOW, side, guests 0 or 1; capacity enforced under the event row lock, waitlist promoted by `createdAt` |
| `ah_media` | owner, purpose FIT/IDEA, status PENDING_REVIEW/APPROVED/REJECTED/REMOVED, random `storageKey` UQ, thumb, `sha256`, dimensions, bytes |
| `ah_fit_post` | `mediaId` UQ, caption ≤500, `productSlug`/`pairSlug`, side, `eventId`, `consentToFeature`, status PENDING_REVIEW/APPROVED/REJECTED/REMOVED/WITHDRAWN |
| `ah_fit_reaction` | UQ(fitId, memberId); on challenge entries it acts as a vote, at most 3 per member per challenge |
| `ah_thread` | category GENERAL/STYLING/DROPS/EVENTS/CITY, city, title ≤140, body ≤4000, status OPEN/LOCKED/HIDDEN/REMOVED, pinned, `lastPostAt`; index (status, `lastPostAt` DESC) |
| `ah_comment` | `threadId`, optional `parentId` (one level), body ≤2000, status VISIBLE/HIDDEN/REMOVED/DELETED |
| `ah_report` | UQ(reporter, targetType, targetId), targetType FIT/THREAD/COMMENT/MEMBER, reason enum, detail ≤500, status OPEN/ACTIONED/DISMISSED |
| `ah_audit` | `actorUserId` and `actorMemberId` nullable, action, target, detail jsonb |

**State machines** (pure, unit-tested): poll DRAFT → OPEN → CLOSED → PUBLISHED → ARCHIVED, forward only (opening needs at least 2 options and a future close time); fits pre-moderated (PENDING_REVIEW → APPROVED|REJECTED; APPROVED → REMOVED); threads and comments post-moderated: visible immediately, reportable, auto-hidden at 3 distinct open reporters (audit AUTO_HIDE); capabilities come from one editable matrix.

**Shop API** (`@Allow(Authenticated)` plus an ACTIVE member check; mutations return `{ ok, code, message, entity }`): queries `ahMyCommunity` (any authenticated user; lazily ensures eligibility), `ahPublicTeaser` (Public), `ahPolls`, `ahPoll(slug)`, `ahEvents`, `ahEvent(slug)`, `ahFits(side, eventId, take, skip)`, `ahMyFits`, `ahThreads`, `ahThread`, `ahComments`, `ahMyIdeas`, `ahLeaderboard(eventId)` (Angels vs Demons totals). Mutations `ahUpdateProfile`, `ahCastVote(pollId, optionIds)`, `ahSubmitIdea`, `ahWithdrawIdea`, `ahRsvp(eventId, status, side, guests)`, `ahSubmitFit(mediaId, caption, productSlug, pairSlug, side, eventId, consentToFeature)`, `ahWithdrawFit`, `ahReactToFit`, `ahCreateThread`, `ahPostComment`, `ahEditComment`, `ahDeleteComment`, `ahReport`.

**Admin API:** members `ahMembers`, `ahSetMemberLevel(reason)`, `ahSuspendMember`, `ahRestoreMember`; `ahSavePoll`, `ahSetPollStatus`, `ahPollResults`, `ahIdeas`, `ahReviewIdea`; `ahSaveEvent`, `ahSetEventStatus`, `ahEventRsvps`, `ahMarkAttendance`, `ahCloseChallenge`; moderation `ahFitQueue`, `ahModerateFit`, `ahModerateThread`, `ahModerateComment`, `ahReports`, `ahResolveReport`, `ahModerationMedia(id)` (data URL ≤800 px; no staff image route); `ahAuditLog`, `ahCommunitySummary`, `ahSendDropNotification(dropSlug)`, `marketingSummary`.

**Auto-membership:** post-commit `EventBus.ofType(OrderPlacedEvent)`, never a blocking handler. Eligibility = a customer with a settled, shipped or delivered order. Account holder: `INSERT ... ON CONFLICT (customerId) DO NOTHING` for the member, invitation ACCEPTED, invitation mail. Guest: invitation PENDING and a mail linking `/after-hours/join?invite=`; the confirmation page uses `canClaim`. `AccountVerifiedEvent` ensures the member and marks the invitation ACCEPTED. Backstops: lazy ensure in `ahMyCommunity` and an hourly sweep. Use `event.ctx` (Vendure copies it without the transaction manager post-commit).

**Images** (the Shop API has no upload path): `POST /community/uploads` is a Nest controller with `@Allow(Authenticated)` and `FileInterceptor` (5 MB, one file); guards run before multer so anonymous bodies are never read. sharp pipeline: jpeg/png/webp from decode only (no SVG/GIF/animated), `limitInputPixels` 25 MP, `rotate()`, resize inside 2048, re-encode to WebP (metadata dropped), plus a 480 px thumb. Store under `apps/commerce/private/uploads/<uuid>` with status PENDING_REVIEW. Quota: 20 pending per member, 2 concurrent processing jobs. `GET /community/media/:id?size=` serves bytes to active members only for APPROVED media (or to the owner), with `private`, `nosniff` and a sandbox CSP; unknown/forbidden returns 404. The storefront proxies both through Next route handlers using the member's bearer token. An orphan sweep deletes unattached media after 24 hours.

**Plain text only:** `cleanText` applies NFC, strips control, bidi and zero-width characters, collapses whitespace, bounds length, and rejects URLs, emails and phone numbers. Display names reserve staff words and check uniqueness on `displayKey`. Email HTML is escaped.

**Rate limits:** per member via `LocalRequestBudget` with an injectable clock: vote 30/min, comment 6/min and 60/day, thread 3/hour, fit 3/day, upload 5/hour, report 10/day, idea 5/week, RSVP 20/min. Anonymous endpoints: per forwarded IP, per email, per code, plus global ceilings. **Forwarded IP:** the storefront sends `X-AD-Client: <ip>`, `X-AD-Ts`, `X-AD-Sig` = HMAC(`FORWARD_SECRET`, `ip|ts`); commerce accepts it within 60 seconds and otherwise uses the socket address. The storefront derives the IP from `x-forwarded-for` only when `TRUSTED_PROXY_HOPS` ≥ 1 (Nth entry from the right; Next does `x-forwarded-for ??= socket`, so a client-supplied header wins). With hops of 0, forward nothing. In dev, anonymous limits therefore rest on the email/code keys and the global ceilings.

**Dashboard:** `AfterHoursPlugin.dashboard` is `'../operations-dashboard/community-index.tsx'`. Keep every file flat in `plugins/operations-dashboard/` because `check-types.mjs` includes only `./*.ts(x)`. Files: `community-model.ts` (unit-tested) and `community-*.tsx` pages for members and levels, polls and results, idea review, events and RSVPs, and the fit/thread/report queues. Nav `isVisible` is presentation-only, so authorise with `@Allow`.

**Tests:** unit (rules, text, media with a GPS-EXIF fixture stripped, limits, the forwarded-IP verifier, `community-model.test.mjs` added to the root `test` script). Playwright `community.spec.ts` and `community-moderation.spec.ts`: gating for guest, non-buyer and suspended members; membership after a paid order and after a guest claim; poll rules (window, `minLevel`, `maxChoices`, revote, parallel votes); RSVP capacity and waitlist promotion; upload rejections (SVG, oversize, non-image); fit hidden until approved; 3-reporter auto-hide; permission matrix; rate limits. Keep API calls batched: all tests share the 1500 per 5 minutes socket bucket and 60 per auth field.

## 5. Migrations, seed, CI, ordering

- **`applicationPlugins` array.** Export `[LocalWorkflowsPlugin, MailPlugin, RazorpayPlugin, AfterHoursPlugin]` from the config module and spread it into `plugins`. `init-dev-database.ts:24` excludes the whole array, which fixes the "already exists" trap.
- **Drift check.** Add `npm run db:check-drift`, which diffs `createSchemaBuilder().log()` and filters to our tables. Run it in CI after seed. Migration A is `1793460000000-checkout-payments-mail.ts` and B is `1793470000000-after-hours.ts`. Raw SQL with `down`.
- **Seed.** Create the `razorpay-payment` method with `enabled = (mode !== 'simulator')` so `eligiblePaymentMethods` stays simulator-only by default. Update the allowlist in `tools/test-commerce.mjs`. Read `packages/catalog/pairs.json` by fs and use display names for product and variant names. Keep the 13-item assertion. In Phase 6 add one open poll and one published event as idempotent upserts by slug.
- **CI.** `setup:local`, `schema:init` (core sync, then A, then B), `seed`, `build`, start api, worker, storefront and mock, wait, then `test:e2e`. Add `check-drift`.
- **Local upgrade.** `db:migrate`, then `seed`.
- **Unit test script.** Switch `apps/commerce/package.json` `test` to `test/*.test.cjs`.

**Phase 4 backend order (gate each step with typecheck, `npm test`, targeted Playwright):** 1) env and modes, `.env.example`, setup-local; 2) migration A, entities, the `applicationPlugins` refactor, the init-dev-database exclusion, drift script; 3) guest actor, guards, receipt, `localOrderView`, limits, guest spec; 4) mail plugin and templates, account-mail migration, allowlist; 5) Razorpay plugin, mock, wiring; 6) newsletter and notify-me; 7) seed method, docs, `test-commerce` allowlist.

**Phase 6 backend order:** 1) skeleton, permissions, limits, forwarded-IP helper, pure text and media rules; 2) migration B, entities, drift check; 3) membership, invitation, subscribers, `ahMyCommunity`, level admin; 4) polls and ideas; 5) events, RSVP, challenges; 6) media REST, fits, reactions; 7) threads, comments, reports, auto-hide, moderation, audit; 8) reply and drop-live mail; 9) dashboard pages; 10) seed demo, specs, docs.

## 6. Risks

- Razorpay test-mode webhooks to loopback need a public tunnel. Reconcile polling covers settlement without one, but the "browser closed" webhook path is only provable against the mock.
- No true reservation: advisory holds are only checked at payment start. Rate-limit `createRazorpayOrder` per session and IP.
- The gateway call inside the admin refund transaction can leave an orphan refund; reconcile via the `receipt` and the payment's refund list.
- In-memory limiters are single-process and reset on restart; per-IP limits cannot be trusted without a trusted proxy.
- No automated image or text screening: pre-moderating every image is the only safe default. Human moderation is a launch gate (add to `security-baseline.md`).
- "Public" fits are members-only; `consentToFeature` is stored for a future lookbook.
- `setCustomerForOrder` and the new community calls share the single socket bucket (registrations capped at 60 per 5 minutes), so batch API specs.
- The pre-hijack mitigation depends on the verify page requiring a password (a storefront change).
- Dev-only gates are preserved: `assertLocalDevelopment`, loopback-only hosts and the production block are untouched. `MAIL_TRANSPORT` is local-file only and `rzp_live_` is rejected.

## 7. Deviations from this design (Phase 4a implementation)

Where the built backend differs from the text above. The storefront contract is [checkout-api.md](../development/checkout-api.md).

- **`localOrderView` returns a payload, not a bare nullable DTO:** `LocalOrderViewResult { ok, code, message, order }`. Every failure (unknown code, unplaced order, wrong email, bad or expired receipt) is the identical `{ ok: false, code: "NOT_FOUND", order: null }`, and a throttled caller gets `RATE_LIMITED`, which leaks nothing because the limiter runs before any lookup. A throwing or silent limit would have made the storefront show "offline" or hide the lockout.
- **Order-lookup limits.** Per order code, only *failed* email lookups count: five lock the code for 15 minutes, even for the right email afterwards (so a correct lookup never uses up the guessing allowance, and polling by email is a mistake the storefront must avoid). Ten email lookups per forwarded client and code per 15 minutes, plus a global ceiling. Receipts and the verified owner's session are never throttled.
- **`LocalOrderView.claim`** (`emailAddress`, `firstName`, `lastName`) is present only while `canClaim`. The claim registration must resend the order's names (registering overwrites them) and the full email, which a receipt-only viewer would not otherwise have. It is the one deliberate exception to "no other PII", shown only to a viewer who already proved access, and never on an account holder's order.
- **Mail jobs are added inside the caller's transaction** (`queue.add(data, { ctx })` writes the job record with the outbox row), which gives the same guarantee as the planned post-commit `MailQueuedEvent` with one less moving part; the stuck-row sweep remains the backstop. Vendure 3.8.1 has no per-job backoff option, so retries use the queue's own 1 s backoff (five quick tries) and the two-minute sweep re-queues slower, up to eight attempts in all. The dev-outbox JSON keeps its shape and additionally carries `html` and `headers`; its file name is derived from the dedupe key, so a retried send is idempotent.
- **A refund the gateway leaves pending needs a custom refund process.** Vendure applies the handler's returned state to a refund that starts `Pending`, and the default process forbids `Pending → Pending`. `paymentOptions.refundProcess` is now `[defaultRefundProcess, keepRefundPendingProcess]`.
- **Unknown and foreign orders answer the same** in `createRazorpayOrder` and `confirmRazorpayPayment` (`NOT_AUTHORIZED`), so sequential order ids and codes cannot be probed.
- **The order-confirmation subscriber ignores orders that are not actually placed**: an event published inside a rolled-back settlement attempt would otherwise still be delivered after the outer commit.
- **`razorpay_payment`** gained `refundAttempts` and `lastError`, and its status set is `CAPTURED | SETTLED | FAILED | REFUND_PENDING | REFUNDED`. `razorpay_webhook_event` stores a body hash, never the payload. Automatic refunds are retried for about an hour (12 attempts) before they wait for a person. A bad webhook signature answers 400 (not 200); permanently invalid but correctly signed events answer 200.
- **`localPaymentConfig`** has an extra `mockOrigin`; `simulateLocalPayment` returns an extra nullable `receipt`.
- **`applicationPlugins`** is `[LocalWorkflowsPlugin, MailPlugin, RazorpayPlugin, AfterHoursPlugin]` (After Hours joined it in Phase 6a).
- **`FORWARD_SECRET`** is generated into `apps/commerce/.env` only. `setup:local` does not write to `apps/storefront/.env` (out of scope for this phase); copy the value there when the storefront starts signing forwarded headers.
- **Tests use a new helper file** `tests/e2e/checkout-helpers.ts` beside `helpers.ts` (which is untouched) and may read the dev database directly for facts no API exposes (audit rows, subscription state, outbox rows).
- **Thread link:** the thread-reply mail and the dashboard allowlist now use `/after-hours/discuss/<id>` (the Phase 6 storefront route); Phase 4 had `/after-hours/threads/<id>`.

## 8. Deviations from this design (Phase 6a implementation)

Where the built After Hours backend differs from section 4. The storefront contract is [after-hours-api.md](../development/after-hours-api.md); the canonical SDL is `plugins/after-hours/schema.ts`.

- **Shop operations are `Public` with a typed gate, not `@Allow(Authenticated)`.** A guest, a non-buyer and a suspended member get `{ ok: false, code: SIGN_IN_REQUIRED | NOT_A_MEMBER | SUSPENDED }` instead of a GraphQL FORBIDDEN error (which the storefront would read as "offline"). No anonymous session is minted. The REST routes do use `@Allow(Authenticated)` (a plain 403 for anonymous callers, before multer reads the body).
- **Every enum-like input and output is a String**, so a bad value is a typed `INVALID_INPUT`. `side` is lowercase `angels|demons` (the catalogue `Realm`), not upper case.
- **Extra columns and operations**: `ah_member.conductAcceptedAt` (+ `ahAcceptConduct`), `ah_invitation.expiresAt` (30 days), `ah_event_rsvp.queuedAt` (the waitlist order; reset when a cancelled member re-joins), `ah_media.attachedAt` (the orphan sweep), `ah_event.title/description`, `ah_audit` has no `actorKind` (both actors null means the system), and the Public `ahInvitation(token)` (claim details for the join page). Media is identified externally by its random storage UUID, never by row id.
- **Waitlist**: every RSVP enters the queue and promotion runs under the event row lock, so a new party can never jump ahead of an earlier one; a party that no longer fits is skipped (a smaller one behind it may take the place).
- **Reports**: a reporter can report an item once, ever. Fits are reportable but never auto-hidden (a pre-moderated fit has no hidden state); threads and comments auto-hide at three distinct open reporters (the target row is locked first, so simultaneous reports cannot all miss the threshold).
- **Rate limits** are counted after cheap, certain refusals (validation, unknown ids, wrong media, missing capability, a file that is not an image by its bytes) and before real work; refused attempts keep counting toward the longer windows.
- **The hourly sweep** (`ah-hourly-sweep`) repairs the 25 newest eligible customers of the last 48 hours per run (newest first), closes polls past their close time and deletes orphaned uploads; it never sends a second invitation mail (the dedupe key is the customer).
- **Moderation images** go through `ahModerationMedia` only (an 800 px WebP data URL); a staff session on `GET /community/media/:id` gets the same 404 as anyone who is not the owner or an active member.
- **Dashboard** pages use plain GraphQL strings with hand-written result types (independent of the regenerated `src/gql` introspection) and are flat files in `plugins/operations-dashboard/`; authorisation is `@Allow` on the server, the pages check the same permissions only to decide what to offer.
- **Thread link**: `/after-hours/discuss/<id>` (see section 7).

