# Checkout, payments, mail and marketing: the API contract

For the storefront (Phase 4b onward). Everything here is the **Shop API** at `http://127.0.0.1:3001/shop-api` unless it says Admin. The commerce app is development-only: nothing here moves money, sends email or contacts a carrier. Design background is in [backend-design.md](../revamp/backend-design.md); the code lives in `apps/commerce/src/plugins/{local-workflows,mail,razorpay}`.

Contents: [1 Conventions](#1-conventions) · [2 Modes and environment](#2-modes-and-environment) · [3 Running the stack](#3-running-the-stack-with-payment_moderazorpay-mock) · [4 Guest checkout, step by step](#4-guest-checkout-step-by-step) · [5 Paying](#5-paying) · [6 Receipts](#6-receipts-and-the-cookie) · [7 Order lookup](#7-order-lookup-localorderview) · [8 Claiming an account](#8-claiming-an-account) · [9 Mail](#9-mail) · [10 Newsletter and notify-me](#10-newsletter-and-notify-me) · [11 Admin additions](#11-admin-api-additions) · [12 The mock gateway](#12-the-mock-gateway) · [13 Razorpay test mode](#13-razorpay-test-mode) · [14 Code reference](#14-code-reference) · [15 Limits and launch gates](#15-known-limits-and-launch-gates)

## 1. Conventions

**Typed payloads, not GraphQL errors.** Every expected condition (validation, gating, stock, limits, bad signature, wrong email, rate limit, mode off) comes back as `{ ok, code, message, ... }` with HTTP 200. The storefront's `request()` treats any GraphQL error as "the shop is offline", so none of the new operations throws for a condition a shopper can cause. The exceptions are old and unchanged: `simulateLocalPayment` still throws for authorisation and malformed input (it always did), and native Vendure operations still return Vendure's own result unions (`__typename` plus `errorCode`).

**Sessions.** A cart belongs to an anonymous session identified by the bearer token the API returns in the `vendure-auth-token` response header (the storefront keeps it in its HttpOnly `ad-cart` cookie). Send it as `Authorization: Bearer <token>` on every call that concerns that cart. `localPaymentConfig`, `localOrderView` and the marketing mutations are `Public`: they never create a session and ignore the token unless a proof needs it.

**Forwarded client IP (optional, recommended).** Commerce sees every request from `127.0.0.1`, so per-client limits need the real address. The storefront server may add three headers; without a valid set commerce uses the socket address and applies only the per-email, per-code and global limits.

```js
// X-AD-Client: the client IP the storefront observed (IPv4 or IPv6 literal; derive it only from a trusted proxy chain)
// X-AD-Ts:     unix seconds
// X-AD-Sig:    hex HMAC-SHA256 over "<ip>|<ts>" keyed with FORWARD_SECRET
import { createHmac } from 'node:crypto';
const ts = Math.floor(Date.now() / 1000);
const headers = { 'X-AD-Client': ip, 'X-AD-Ts': String(ts), 'X-AD-Sig': createHmac('sha256', process.env.FORWARD_SECRET).update(`${ip}|${ts}`).digest('hex') };
```

A header set is accepted for 60 seconds either side. A stale, forged or malformed set is ignored, never an error. `FORWARD_SECRET` (32+ characters) lives in `apps/commerce/.env`; `setup:local` generated it, but it did **not** copy it into `apps/storefront/.env` (that folder was out of scope): add the same value there when you implement this. Never forward a client-supplied `x-forwarded-for` unless `TRUSTED_PROXY_HOPS` says a proxy you control wrote it.

**Rate limits are in memory**, per API process, and reset on restart. In development all requests share one socket bucket (1,500 per five minutes) and 60 requests per five minutes for each of `login`, `registerCustomerAccount`, `verifyCustomerAccount`, `requestPasswordReset`, `setCustomerForOrder` and the other authentication fields. Batch API tests accordingly.

## 2. Modes and environment

All variables live in `apps/commerce/.env`; code defaults are safe, so a missing key never enables a gateway.

| Variable | Default in code | Meaning |
| --- | --- | --- |
| `PAYMENT_MODE` | `simulator` | `simulator`: local simulator only. `razorpay-mock`: the local mock gateway. `razorpay-test`: Razorpay test mode. Anything else is refused at startup. `setup:local` writes `razorpay-mock`. |
| `RAZORPAY_KEY_ID` | derived (mock only) | Must be `rzp_test_…`. **`rzp_live_` is rejected in every mode**, even when unused. |
| `RAZORPAY_KEY_SECRET`, `RAZORPAY_WEBHOOK_SECRET` | derived (mock only) | At least 16 characters. In `razorpay-test` they are required and never derived. |
| `RAZORPAY_API_BASE` | `http://127.0.0.1:3003/v1` (mock), `https://api.razorpay.com/v1` (test) | Mock mode accepts only a loopback `http` URL ending `/v1`; test mode accepts exactly Razorpay's URL. |
| `PAYMENT_HOLD_MINUTES` | `15` | Advisory stock hold taken when a payment session starts (1 to 120). |
| `FORWARD_SECRET` | none (never trust forwarded IPs) | Shared with the storefront, see section 1. |
| `MAIL_TRANSPORT` | `local-file` | The only accepted value. A real provider needs a gate review first. |

Mock credentials are derived from `COOKIE_SECRET` when the `RAZORPAY_*` keys are absent, and `tools/mock-razorpay.mjs` derives the same values, so setting only `PAYMENT_MODE=razorpay-mock` works.

**`PAYMENT_MODE` only decides what the storefront shows and whether the two Razorpay mutations answer.** The simulator mutation stays callable in every mode. The `razorpay-payment` payment method exists in the database in every mode but is enabled only outside simulator mode: after changing `PAYMENT_MODE` run `npm run seed` (it is idempotent) or `createRazorpayOrder` answers `PAYMENT_METHOD_UNAVAILABLE`.

```graphql
query { localPaymentConfig { mode razorpayKeyId simulatorEnabled mockOrigin } }
# simulator:     { mode: "simulator", razorpayKeyId: null, simulatorEnabled: true, mockOrigin: null }
# razorpay-mock: { mode: "razorpay-mock", razorpayKeyId: "rzp_test_…", simulatorEnabled: true, mockOrigin: "http://127.0.0.1:3003" }
# razorpay-test: { mode: "razorpay-test", razorpayKeyId: "rzp_test_…", simulatorEnabled: true, mockOrigin: null }
```

Branch the payment panel on `mode`: `simulator` renders the existing simulator panel; `razorpay-mock` renders a clearly labelled dev-only component (section 12); `razorpay-test` loads Razorpay's `checkout.js` (section 13). `mockOrigin` is only a convenience so the dev component need not hard-code the port.

## 3. Running the stack with `PAYMENT_MODE=razorpay-mock`

```sh
npm run setup:local        # appends PAYMENT_MODE=razorpay-mock, mock keys, FORWARD_SECRET, ... to an existing .env (never overwrites, never prints)
npm run db:start           # isolated PostgreSQL on 127.0.0.1:55432 (set PG_BIN if it is not on PATH)
npm run db:migrate         # existing database; use npm run schema:init for an empty one
npm run seed               # products with display names, the razorpay-payment method (enabled outside simulator mode)
npm run dev                # storefront, API, worker, dashboard and the mock gateway (3000, 3001, -, 3002, 3003)
```

The **worker is required**: it delivers all mail, runs the 5-minute Razorpay reconcile task and indexes search. Without it no verification, password-reset or order-confirmation mail appears in the dev inbox. Without the mock process `createRazorpayOrder` answers `GATEWAY_UNAVAILABLE`. API only (no storefront): `npm run dev:api`, `npm run dev:worker`, `node tools/mock-razorpay.mjs`. The API-level specs (`npm run test:e2e:api`) need only those three.

## 4. Guest checkout, step by step

A guest needs no account. The order stays attached to their anonymous session; authority to pay is "this session's active order, with a contact email, and that contact is not a registered account".

```graphql
mutation AddItem($variantId: ID!, $quantity: Int!) {
  addItemToOrder(productVariantId: $variantId, quantity: $quantity) {
    __typename
    ... on Order { id code state totalWithTax }
    ... on ErrorResult { errorCode message }
  }
}

mutation SetContact($input: CreateCustomerInput!) {            # { "input": { "emailAddress": "maya@example.com", "firstName": "Maya", "lastName": "Local" } }
  setCustomerForOrder(input: $input) {
    __typename
    ... on Order { id code customer { id emailAddress firstName lastName } }
    ... on EmailAddressConflictError { errorCode message }      # the email belongs to a registered customer: "sign in instead"
    ... on AlreadyLoggedInError { errorCode message }           # a signed-in shopper uses their account, not guest contact
    ... on ErrorResult { errorCode message }
  }
}

mutation SetAddress($input: CreateAddressInput!) {              # run for setOrderShippingAddress and setOrderBillingAddress
  setOrderShippingAddress(input: $input) { __typename ... on Order { id } ... on ErrorResult { errorCode message } }
}                                                                # { fullName, streetLine1, city, province, postalCode, countryCode: "IN", phoneNumber }

query { eligibleShippingMethods { id code priceWithTax } }
mutation SetShipping($id: [ID!]!) {
  setOrderShippingMethod(shippingMethodId: $id) { __typename ... on Order { id code totalWithTax } ... on ErrorResult { errorCode message } }
}
```

* Only India (`countryCode: "IN"`) and INR are accepted. Complete shipping and billing addresses, a shipping method and a contact email are all required before payment; `createRazorpayOrder` tells you which is missing (`CONTACT_MISSING`, `ADDRESS_INCOMPLETE`, `SHIPPING_MISSING`).
* Entering payment moves the order to `ArrangingPayment`. To change the cart afterwards call native `transitionOrderToState(state: "AddingItems")` first, then adjust, then create a fresh payment session (the old one is superseded).
* A signed-in verified owner follows the same steps without `setCustomerForOrder`.
* **Do not read `activeOrder` once the order is placed** if you still need to call `confirmRazorpayPayment` or `simulateLocalPayment` for it: Vendure clears the session's active order on that read, and the guest then loses the right to act on it (they can still look the order up, section 7). Same-key simulator retries and duplicate confirms work as long as nothing cleared it.

## 5. Paying

### Simulator (every mode)

```graphql
mutation Simulate($orderId: ID!, $outcome: String!, $key: String!) {
  simulateLocalPayment(orderId: $orderId, outcome: $outcome, idempotencyKey: $key) {   # outcome: "success" | "decline"; key: 12-100 of [A-Za-z0-9_-], reused on retry
    success errorCode message receipt
    order { id code state totalWithTax payments { id state amount transactionId } }
  }
}
```

Unchanged except: it now works for guests, and `receipt` (new, nullable) is set on success (including idempotent replays and "already paid"). `errorCode` is `INSUFFICIENT_STOCK` (the stock check now also counts other shoppers' open Razorpay holds), a Vendure payment error code for a decline, or a transition error code. Authorisation failures and malformed input still throw as before.

### Razorpay: `createRazorpayOrder`

```graphql
mutation StartPayment($orderId: ID!) {
  createRazorpayOrder(orderId: $orderId) {
    ok code message
    session { razorpayOrderId amountMinor currency keyId mode expiresAt prefill { name email contact } }
  }
}
```

Authorises the caller (verified owner, or the guest whose session owns the order), checks the mode, the order state (`AddingItems` or `ArrangingPayment`) and completeness, calls the gateway **before** taking any lock, then locks the order and stock rows, re-checks the total, checks stock minus other shoppers' holds, moves the order to `ArrangingPayment`, writes advisory holds and audits. Calling it again with an unchanged cart returns the same `razorpayOrderId` (and extends the hold); a changed cart supersedes the old session with a new gateway order. `amountMinor` is paise and is always the order total. `expiresAt` is when the stock hold lapses; a payment arriving later is still settled if stock allows. Limits: 12 sessions per order and 30 per client per five minutes. `ok: false` codes are in section 14.

### Razorpay: `confirmRazorpayPayment`

```graphql
mutation ConfirmPayment($orderCode: String!, $razorpayOrderId: String!, $razorpayPaymentId: String!, $razorpaySignature: String!) {
  confirmRazorpayPayment(orderCode: $orderCode, razorpayOrderId: $razorpayOrderId, razorpayPaymentId: $razorpayPaymentId, razorpaySignature: $razorpaySignature) {
    ok code message status receipt
    order { id code state active totalWithTax currencyCode payments { id state amount transactionId method } }
  }
}
```

Call it with exactly what Razorpay Checkout's success handler returns (or what the mock returns). The server verifies the signature (HMAC-SHA256 of `order_id|payment_id` with the key secret), reads the payment from the gateway, captures it if it is only authorised, then settles. `status` is the flow decision:

| `status` | `ok` | Meaning | What to do |
| --- | --- | --- | --- |
| `PAID` | true | Settled; the order is placed. `receipt` is set. | Store the receipt (section 6), redirect to `/order/[code]`. Safe to call again: the same single payment is returned. |
| `PENDING` | true | The gateway could not be read yet (`code: GATEWAY_UNAVAILABLE`) or the payment is not completed (`PAYMENT_NOT_COMPLETED`). Nothing is lost. | Show "confirming your payment", retry the call after a few seconds. The reconcile task settles it within five minutes regardless. |
| `FAILED` | false | The gateway says the payment failed or does not exist (`PAYMENT_DECLINED`, `PAYMENT_FAILED`, `PAYMENT_NOT_FOUND`, `GATEWAY_REJECTED`, `PAYMENT_NOT_CAPTURED`). No money moved. | Offer to try again (same session). |
| `REFUND_INITIATED` | false | Money was captured but the order could not take it, so the **whole amount is being refunded automatically** and a `payment-auto-refund` mail is queued. `code` says why: `AMOUNT_MISMATCH` (cart changed), `INSUFFICIENT_STOCK`, `ORDER_ALREADY_PAID`, `ORDER_NOT_PAYABLE`, `SESSION_SUPERSEDED`, `CURRENCY_MISMATCH`, … | Explain it plainly, send the shopper back to the bag. The order is not placed. |

Refusals before any gateway work return `status: null`: `MODE_DISABLED`, `INVALID_REQUEST`, `RATE_LIMITED`, `NOT_AUTHORIZED` (not your order, or no such order; the two are deliberately identical), `INVALID_SIGNATURE`, `ORDER_MISMATCH` (the payment's session belongs to another order). A bad signature changes nothing and records nothing.

Settlement is **idempotent and has three triggers**: this call, the gateway's webhook, and a worker task every five minutes that polls open sessions. Whichever arrives first wins; the others find the payment already settled. The browser may be closed and the order still gets placed.

## 6. Receipts and the cookie

A **receipt** proves "this browser completed (or was mailed the link for) order `<code>`". It is an opaque string `payload.mac` with no personal data, HMAC-signed with a key derived from `COOKIE_SECRET`, bound to **one order code**, and not renewable by the storefront.

* Returned by `confirmRazorpayPayment` (when `PAID`) and `simulateLocalPayment` (on success): **valid 48 hours**. Store it in an HttpOnly, SameSite=Lax cookie (scoped per order or as the latest receipt) and pass it as the `receipt` argument of `localOrderView`. Never put it in a URL you log, in `localStorage`, or in client-side JavaScript.
* The order-confirmation email carries a receipt valid **30 days** at `/order/<code>?t=<receipt>`. The storefront route should read `t`, set the cookie, and redirect to `/order/<code>` without it. The backend does not care how it arrived; it only verifies signature, expiry and the code.
* An expired, tampered or wrong-order receipt simply fails as `NOT_FOUND` (section 7). There is no refresh: the shopper falls back to the email link, the lookup form, or signing in.

## 7. Order lookup: `localOrderView`

Public; returns placed orders only; never creates a session.

```graphql
query View($code: String!, $receipt: String, $email: String) {
  localOrderView(code: $code, receipt: $receipt, email: $email) {
    ok code message
    order {
      code state placedAt currencyCode totalQuantity subTotalWithTax shippingWithTax totalWithTax refundedTotal emailMasked
      shippingAddress { fullName streetLine1 streetLine2 city province postalCode countryCode phoneNumber }
      lines { id productVariantId productId productSlug productName variantName sku quantity unitPriceWithTax linePriceWithTax imageUrl }
      payments { method state amount simulation }
      fulfillments { state method trackingCode }
      canClaim claim { emailAddress firstName lastName }
      community { eligible accountRequired }
    }
  }
}
```

Access is granted by **one** of: the verified owner's session (send the bearer token), a valid `receipt` for this `code`, or `code` + `email` (compared normalised and in constant time). Every other case returns the identical `{ ok: false, code: "NOT_FOUND", order: null }`: unknown code, unplaced order, wrong email, bad or expired receipt, malformed input. A `RATE_LIMITED` answer is separate and carries no information about the order.

* **Limits:** five failed email attempts per order code per 15 minutes lock that code for the window (even for the right email afterwards; receipts and the owner's session are never throttled); ten email lookups per forwarded client and code per 15 minutes; a global ceiling. Do not poll this query by email. Poll with the receipt, or with the session.
* `canClaim` is true for an order whose contact is not an account and whose viewer is not signed in. `claim` (same condition) carries exactly what the claim needs: the full contact email and the names the order was placed with. `emailMasked` (`m***@example.com`) is for display. `community.eligible` is true once the order is paid; `accountRequired` mirrors `canClaim` (After Hours needs an account).
* `payments[].simulation` is true for the local simulator. `lines[].productSlug` and `imageUrl` let the storefront join its catalogue overlay; names are the display names the seed wrote into Vendure.
* `orderByCode` stays strict (owner only). Do not use it for guests.

## 8. Claiming an account

A guest's order becomes an account order by registering with the **same email**; Vendure reuses the guest Customer, so the order appears in their history. Registration reuses the Customer **and overwrites its names with whatever you send** (an omitted name becomes empty), so resend the order's names. Register **without a password** and set it at verification:

```graphql
mutation Claim($input: RegisterCustomerInput!) {   # { "emailAddress": claim.emailAddress, "firstName": claim.firstName, "lastName": claim.lastName }  (no "password")
  registerCustomerAccount(input: $input) { __typename ... on Success { success } ... on ErrorResult { errorCode message } }
}
mutation Verify($token: String!, $password: String!) {
  verifyCustomerAccount(token: $token, password: $password) { __typename ... on CurrentUser { id } ... on ErrorResult { errorCode message } }
}
```

The verification mail (`/account/verify?token=`) is the same as any registration. **Why no password at registration:** a password stored at registration cannot be replaced at verification (`PasswordAlreadySetError`), which would let whoever registered first, not necessarily the mailbox owner, keep it (a pre-hijack). The verify page must therefore **require a password** and, on `PasswordAlreadySetError`, fail closed and send the shopper to the password-reset flow. The API itself still accepts a registration with a password, so this is a recorded launch gate (section 15). After verification the owner's session sees the order through `activeCustomer.orders`, `orderByCode` and `localOrderView`, and `canClaim` is false.

## 9. Mail

Every message is an outbox row written in the same transaction as the action that caused it (a rolled-back action sends nothing), delivered by the worker, deduplicated by key, and re-queued by a two-minute sweep if its job was lost. Delivery here means a JSON file in `apps/commerce/private/dev-outbox/` plus the SuperAdmin-only Admin query `localDevelopmentMessages` and the Dashboard's Local email inbox. **Every message has an absolute `url`** (the e2e helper parses it). The shape is unchanged: `{ id, createdAt, kind, recipient, subject, body, url }`; the file also carries `html` and `headers`.

| `kind` | Trigger | Link (always on `SHOP_ORIGIN`) | Dedupe key |
| --- | --- | --- | --- |
| `verification` | `registerCustomerAccount` | `/account/verify?token=` | per issued token |
| `password-reset` | `requestPasswordReset` | `/account/reset-password?token=` | per issued token |
| `email-change` | `requestUpdateCustomerEmailAddress` | `/account/verify-email?token=` | per issued token |
| `order-confirmation` | the order is placed (any payment path) | `/order/<code>?t=<30-day receipt>` | `order-confirmation:<code>` (one per order, however often payment is replayed) |
| `payment-auto-refund` | settlement refused, money returned | `/cart` | `payment-auto-refund:<payment id>` |
| `newsletter-confirm` | `subscribeNewsletter` | `/newsletter/confirm?token=` | per issued token |
| `notify-confirm` | `subscribeDropNotify` | `/notify/confirm?token=` | per issued token |
| `notify-drop-live` | template ready; trigger is Phase 6 | `/drops/<slug>` | `drop-live:<slug>:<subscription id>` |
| `community-invitation` | template ready; trigger is Phase 6 (member and guest variants) | `/after-hours/join?invite=` | `community-invitation:<customer id>` |
| `thread-reply` | template ready; trigger is Phase 6 | `/after-hours/threads/<id>` | `thread-reply:<thread>:<member>:<clock hour>` |

Storefront routes the mail links to: `/account/verify`, `/account/reset-password`, `/account/verify-email`, `/order/[code]` (handles `t`), `/newsletter/confirm`, `/newsletter/unsubscribe`, `/notify/confirm`, `/notify/unsubscribe`, `/after-hours/join`. The Phase 6 thread link is `/after-hours/threads/<id>` as designed; if the storefront names that route `discuss/[id]`, change the template path (`mail/templates.ts`) and the dashboard allowlist (`operations-model.ts`) together.

Token-bearing rows (`verification`, `password-reset`, `email-change`, `newsletter-confirm`, `notify-confirm`, `community-invitation`) are scrubbed to `{ "scrubbed": true }` once sent. The order-confirmation receipt is minted when the message is sent, so no row ever stores a usable credential. The Dashboard shows an "Open local account link" button only for links on the allowlist (the routes above except the drop and cart links), and only for the exact parameter each route takes.

## 10. Newsletter and notify-me

Double opt-in: a signup only creates a `PENDING` row and sends a confirmation link; consent is recorded when the link is used. Responses never reveal whether an address is already known.

```graphql
mutation Subscribe($input: SubscribeNewsletterInput!) {     # { email, consent: true, source: "footer", website: "" }
  subscribeNewsletter(input: $input) { ok code message kind topic }
}
mutation Notify($input: SubscribeDropNotifyInput!) {        # { email, dropSlug: "identity", consent: true, source: "drop-teaser", website: "" }
  subscribeDropNotify(input: $input) { ok code message kind topic }
}
mutation Confirm($token: String!)    { confirmMarketingSubscription(token: $token) { ok code message kind topic } }   # token from /newsletter|notify/confirm?token=
mutation Unsubscribe($token: String!) { unsubscribeMarketing(token: $token) { ok code message kind topic } }          # token from /newsletter|notify/unsubscribe?token=
```

* **Uniform answer.** For a new, pending, confirmed or unsubscribed address the response is identical: `{ ok: true, code: "CHECK_EMAIL", message: "If this address can receive email, a confirmation link is on its way.", kind: null, topic: null }`. A confirmed address gets no new mail. Show that message and nothing more.
* **Honeypot.** Render an `input name="website"` hidden from people (CSS, `tabindex=-1`, `autocomplete=off`). A non-empty value gets the normal answer and nothing happens.
* **Explicit, safe failures** (`ok: false`): `CONSENT_REQUIRED` (`consent` must be exactly `true`; send the consent text version you showed: backend records its own `consentVersion`), `INVALID_EMAIL`, `INVALID_SOURCE` (lowercase words joined by `-`, at most 40 characters), `INVALID_TOPIC` (a drop slug, same shape, at most 64; it is only an opaque label, never checked against the catalogue), `RATE_LIMITED`.
* **Limits:** three requests per address per day (any list), five per forwarded client address per hour, a global ceiling; at most 25 subscriptions per address.
* **Confirm:** valid for seven days and single use (`CONFIRMED`; a replay, an unknown or an expired token is `INVALID_OR_EXPIRED`). The result names the `kind` and `topic` so the page can say what was confirmed.
* **Unsubscribe:** the token is a stateless HMAC, scoped to one address, kind and topic, so an old mail keeps working and a second click is harmless (`UNSUBSCRIBED`; a forged token is `INVALID_TOKEN`). Marketing mail carries `List-Unsubscribe: <…/newsletter|notify/unsubscribe?token=…>` and `List-Unsubscribe-Post: List-Unsubscribe=One-Click`: those routes must also accept an HTTP **POST** (no body needed) and answer 200 after calling `unsubscribeMarketing`. Subscribing again after unsubscribing starts a fresh double opt-in.
* The client IP is stored only as an HMAC (`ipHash`), and only when a valid forwarded address was sent.

## 11. Admin API additions

* `localOperationsSummary { mode paymentMode … }`: `mode` stays `LOCAL_SIMULATION` (the whole app is a local test store); `paymentMode` is `simulator`, `razorpay-mock` or `razorpay-test`.
* `localDevelopmentMessages(take)` is unchanged (SuperAdmin only) and now lists every mail kind.
* Vendure's own `scheduledTasks` and `runScheduledTask(id: "razorpay-reconcile" | "mail-outbox-sweep" | "payment-hold-purge")` work for the three new tasks (the worker checks for manual triggers every ten seconds). Tests use them to avoid waiting five minutes.
* `refundOrder` on a Razorpay payment calls the gateway (`POST /payments/:id/refund`) with a receipt `ad-rf-<uuid>`: `processed` settles the refund, a refund the gateway leaves `pending` stays `Pending` until its `refund.processed` / `refund.failed` webhook (or the reconcile task) completes or fails it. Concurrent refunds cannot exceed the capture (the payment row is locked and capacity re-checked).
* Audit: `local_workflow_audit` now records who acted: `actorKind` is `USER`, `GUEST` (a Customer without a User), `SYSTEM` (scheduled work) or `WEBHOOK`; a database CHECK keeps `USER` rows attributable to a user.

## 12. The mock gateway

`node tools/mock-razorpay.mjs` listens on `127.0.0.1:3003` only (loopback peers only; `MOCK_RAZORPAY_PORT` overrides the port), reads its credentials from `apps/commerce/.env` (or derives them from `COOKIE_SECRET`) and delivers signed webhooks to `http://127.0.0.1:3001/payments/razorpay/webhook`. It implements Razorpay's v1 `orders`, `payments` (fetch, capture, refund, refunds) and `refunds` with Basic auth. The `createMock()` export starts it in-process for tests.

**The "customer paying in Checkout":** `GET|POST /__mock/pay` with `orderId` (the `razorpayOrderId` from the session), `outcome` and `deliver`:

| `outcome` | Gateway state of the payment | Webhooks it can send |
| --- | --- | --- |
| `success` (default) | `captured` | `payment.captured`, `order.paid` |
| `authorized` | `authorized`: the server must capture it | `payment.authorized` |
| `failed` | `failed` | `payment.failed` |

| `deliver` | Browser callback (the signed triple in the response) | Webhook |
| --- | --- | --- |
| `client` | yes | no |
| `webhook` | **no** (`razorpay_signature: null`: the browser "closed") | yes |
| `both` (default) | yes | yes |
| `duplicate` | yes | yes, each event delivered twice with the same event id |
| `tamper` | yes, **signature corrupted** | yes, **signed with the wrong secret** (commerce answers 400) |
| `none` | no | no (only the reconcile task will find it) |

Response: `{ ok, outcome, deliver, razorpay_order_id, razorpay_payment_id, razorpay_signature, webhooks: [{ event, eventId, delivered: [{ status }] }] }`. `razorpay_signature` is what Checkout's `handler` receives: pass the three `razorpay_*` values straight to `confirmRazorpayPayment`. A failed payment never has a signature (Razorpay never signs one). A repeat call with the same `orderId` makes another payment on the same gateway order, like a shopper retrying.

Other control endpoints (all `GET` or `POST`, JSON body or query string):

* `/__mock/health`: `{ ok, orders, payments, refunds, config, deliveries }` (also the readiness probe used by `tools/wait-for-local.mjs`).
* `/__mock/replay?eventId=evt_…`: re-delivers a stored webhook with the same event id and a valid signature.
* `/__mock/config?refundMode=processed|pending`: new refunds are `processed` immediately (default) or `pending`.
* `/__mock/refunds/<rfnd_…>/process` and `/fail`: finish a pending refund and deliver `refund.processed` or `refund.failed`.

**The dev-only storefront component** (`razorpay-mock`): a server action calls `GET {mockOrigin}/__mock/pay?orderId={session.razorpayOrderId}&outcome=…&deliver=client|both`, then `confirmRazorpayPayment` with the returned `razorpay_*` values. Label it "LOCAL MOCK: no real payment" and offer success, decline and authorized buttons. Never ship it enabled outside `razorpay-mock`.

## 13. Razorpay test mode

Set `PAYMENT_MODE=razorpay-test` and your own `rzp_test_` key id, key secret and webhook secret in `apps/commerce/.env` (never paste them in chat or commit them), then re-run `npm run seed`. The storefront loads `https://checkout.razorpay.com/v1/checkout.js` and opens it with the session:

```js
new Razorpay({
  key: session.keyId, amount: session.amountMinor, currency: session.currency, order_id: session.razorpayOrderId,
  name: 'Angels & Demons', prefill: session.prefill,
  handler: r => confirmAction({ orderCode, razorpayOrderId: r.razorpay_order_id, razorpayPaymentId: r.razorpay_payment_id, razorpaySignature: r.razorpay_signature }),
}).open();
```

A future CSP must allow `checkout.razorpay.com` and `api.razorpay.com`. Razorpay cannot reach `127.0.0.1`, so in test mode webhooks arrive only through a public tunnel you configure yourself (`POST /payments/razorpay/webhook`, subscribe to `payment.authorized`, `payment.captured`, `order.paid`, `payment.failed`, `refund.processed`, `refund.failed`). Without one the 5-minute reconcile task still settles payments from the gateway. The "browser closed" path is only provable against the mock.

## 14. Code reference

**`createRazorpayOrder.code`:** `OK`; `MODE_DISABLED`; `RATE_LIMITED`; `NOT_AUTHORIZED` (not your order, or none); `ALREADY_PAID`; `ORDER_STATE` (not `AddingItems` or `ArrangingPayment`); `EMPTY_ORDER`; `UNSUPPORTED_CURRENCY`; `CONTACT_MISSING`; `ADDRESS_INCOMPLETE`; `SHIPPING_MISSING`; `PAYMENT_METHOD_UNAVAILABLE` (run `npm run seed`); `GATEWAY_UNAVAILABLE` (start the mock / retry); `TOTAL_CHANGED` (the total moved while preparing; re-read the bag and retry); `INSUFFICIENT_STOCK` (message names the variants); `CHECKOUT_REFUSED` (the order process refused `ArrangingPayment`: contact, addresses or delivery changed).

**`confirmRazorpayPayment.code`:** before gateway work (`status: null`): `MODE_DISABLED`, `INVALID_REQUEST`, `RATE_LIMITED`, `NOT_AUTHORIZED`, `INVALID_SIGNATURE`, `ORDER_MISMATCH`. After: `PAID` · `GATEWAY_UNAVAILABLE`, `PAYMENT_NOT_COMPLETED` (`PENDING`) · `PAYMENT_DECLINED`, `PAYMENT_FAILED`, `PAYMENT_NOT_FOUND`, `GATEWAY_REJECTED`, `PAYMENT_NOT_CAPTURED`, `INVALID_PAYMENT_ID`, `UNKNOWN_SESSION` (`FAILED`) · `AMOUNT_MISMATCH`, `CURRENCY_MISMATCH`, `ORDER_ALREADY_PAID`, `ORDER_NOT_PAYABLE`, `SESSION_SUPERSEDED`, `GATEWAY_ORDER_MISMATCH`, `PAYMENT_ID_REUSED`, `INSUFFICIENT_STOCK`, `PAYMENT_REJECTED`, `SETTLEMENT_INCOMPLETE`, `ORDER_NOT_FOUND` (`REFUND_INITIATED`).

**`localOrderView.code`:** `OK`, `NOT_FOUND`, `RATE_LIMITED`.

**Marketing `code`:** subscribe: `CHECK_EMAIL`, `CONSENT_REQUIRED`, `INVALID_EMAIL`, `INVALID_SOURCE`, `INVALID_TOPIC`, `RATE_LIMITED`. confirm: `CONFIRMED`, `INVALID_OR_EXPIRED`, `RATE_LIMITED`. unsubscribe: `UNSUBSCRIBED`, `INVALID_TOKEN`, `RATE_LIMITED`.

**Webhook route** `POST /payments/razorpay/webhook` (Razorpay calls it, never the storefront): 200 for handled, ignored, duplicate or permanently invalid events; 400 for a missing or wrong `X-Razorpay-Signature` (computed over the raw body; nothing is changed); 413 above 64 KB; 429 above 300 per minute per address; 500 only for a transient failure so Razorpay retries; 404 when `PAYMENT_MODE=simulator`. Events are deduplicated by `X-Razorpay-Event-Id` in `razorpay_webhook_event` (ids and a body hash only, no payer details).

## 15. Known limits and launch gates

* **Development only.** The commerce app refuses to start outside `APP_ENV=development`, on any non-loopback host, with `rzp_live_` keys, or with any `MAIL_TRANSPORT` other than `local-file`. None of that is relaxed here.
* **Pre-hijack launch gate.** The API accepts a registration with a password for a guest's email, so a first registrant can pre-set the password on that Customer. The storefront's verify page must require a password and fail closed on `PasswordAlreadySetError`; closing it for good needs server-side work before launch.
* **Holds are advisory.** They are checked under the stock row locks when a session starts, at settlement and in the simulator; native `addItemToOrder` cannot see them, and Vendure's allocation is untouched. Rate-limit session creation (done) and treat a refund as the safety net.
* **A refund issued from the Dashboard calls the gateway inside the admin transaction**, so a crash right after the call can leave a refund the database does not know about. The refund `receipt` plus `GET /payments/:id/refunds` reconciles it.
* **In-memory limits** are single-process, reset on restart, and per-IP limits only mean something with signed forwarded headers.
* **The worker must run** (mail, reconcile, search). The mail outbox and webhook inbox grow without bound in development; nothing purges them.
* **Webhook-first plus an `activeOrder` read** (section 4) leaves a guest without session authority; `confirmRazorpayPayment` then answers `NOT_AUTHORIZED` even though the order is placed. Send them to the lookup form or the confirmation email's link.
* **Automatic refunds** are retried every five minutes for about an hour; after that the row stays `REFUND_PENDING` with its last error and needs a person.
* **Refund history** shows a `Pending → Pending` entry for refunds the gateway has not paid out yet (Vendure applies the handler's state to a refund that starts Pending; the refund process allows it).
* **The consent wording** and its version (`2026-11-draft`) are placeholders until the legal text exists.
