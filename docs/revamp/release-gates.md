# Release gates: everything that blocks a public launch

Written at the end of the revamp hardening phase (Phase 7). **Production stays blocked by design.** The commerce app refuses to start outside `APP_ENV=development`, on a non-loopback host, with an `rzp_live_` key, or with a mail transport other than `local-file`; the storefront asks search engines to stay away. None of that is a bug. This page lists what must be true, and who has to supply it, before any of those protections is removed.

Tick a box only when the evidence on the right exists. A gate is open until then, even if the code is ready.

How to read the tables: **Today** is the state of the repository at the end of the revamp. **Done when** is the evidence that closes the gate.

Contents: [1 Payments](#1-payments) · [2 Email](#2-email) · [3 Legal text and business facts](#3-legal-text-and-business-facts) · [4 Photography and approval of garments](#4-photography-and-approval-of-garments) · [5 After Hours (community)](#5-after-hours-community) · [6 Platform and security](#6-platform-and-security) · [7 Discoverability and analytics](#7-discoverability-and-analytics) · [8 Final verification](#8-final-verification) · [Cross-check with the security baseline](#cross-check-with-the-security-baseline)

## 1. Payments

| | Gate | Today | Done when |
| --- | --- | --- | --- |
| [ ] | **Live Razorpay account and keys** | Only `rzp_test_` keys are accepted; `rzp_live_` is rejected in every mode, even unused. Local development runs against the mock gateway (`PAYMENT_MODE=razorpay-mock`). | The merchant entity is verified with Razorpay, live keys are in the production secret store (never in the repository or chat), and the live-key guard has been relaxed deliberately, in a reviewed change, together with the startup block (section 6). |
| [ ] | **Test-mode run against real Razorpay** | Never exercised: needs the founder's `rzp_test_` keys. | `PAYMENT_MODE=razorpay-test`: a paid, a declined and a refunded order complete end to end, the order shows `PaymentSettled`, and the refund shows in the Razorpay dashboard. |
| [ ] | **Webhook endpoint reachable and verified** | `POST /payments/razorpay/webhook` exists with signature verification, a durable inbox and a five-minute reconcile. Razorpay cannot reach `127.0.0.1`. | A public URL (tunnel for test mode, the real host for launch) is registered for `payment.authorized`, `payment.captured`, `order.paid`, `payment.failed`, `refund.processed`, `refund.failed`; a "browser closed after paying" order settles from the webhook alone, a forged call changes nothing, and a replayed event creates no second payment. |
| [ ] | **The simulator is unreachable in production** | `simulateLocalPayment` stays callable in every payment mode (existing specs rely on it). | The simulator mutation and the local payment handler (`LOCAL TEST ONLY`, `apps/commerce/src/plugins/local-workflows/simulator.ts`) are removed or refused when not in development; a test proves a production-mode API rejects them. |
| [ ] | **Real prices, tax and shipping charges** | Prices are the INR 1,999 fixture, shipping is a local test method (INR 50), tax is zero. These are fixtures, not commercial settings. | Final prices, tax treatment and shipping rates are in the catalogue and match the Shipping and Pricing facts (section 3). |
| [ ] | **Stock holds and refund reconciliation reviewed** | Holds are advisory (native `addItemToOrder` cannot see them); a refund issued from the Dashboard calls the gateway inside the admin transaction, so a crash can leave an orphan refund; automatic refunds retry for about an hour and then wait for a person. | The founder accepts the advisory-hold policy in writing, a runbook says who reconciles refunds (receipt plus the payment's refund list) and how often, and the final-unit race spec stays green. |
| [ ] | **Payment methods fact** | `payments.methods` is to be confirmed. | The accepted methods are confirmed and shown in the Help pages. |

## 2. Email

| | Gate | Today | Done when |
| --- | --- | --- | --- |
| [ ] | **A real transactional email provider** | `MAIL_TRANSPORT` accepts only `local-file`; messages go to an ignored private outbox, readable only by the SuperAdmin. No external mail is sent. | A provider is chosen, its transport is implemented behind `MailTransport`, the key lives in the secret store, and order confirmation, verification, password reset, newsletter confirmation and drop notifications arrive in a real inbox. |
| [ ] | **Sending domain authenticated** | No domain yet. | SPF, DKIM and DMARC pass for the sending domain; the sender name and reply-to are real; a test message is not marked as spam by the major providers. |
| [ ] | **Bounce, complaint and unsubscribe handling** | Newsletter has double opt-in and an unsubscribe link; there is no bounce or complaint intake. | Bounces and complaints suppress the address; unsubscribing works from every marketing message; consent wording and its version (`2026-11-draft` is a placeholder) are replaced by reviewed text. |
| [ ] | **Mail outbox and webhook inbox retention** | Both grow without bound in development; nothing purges them. | A retention job or policy exists and matches the privacy text. |
| [ ] | **The worker runs in production** | Mail, reconciliation and search indexing all depend on the worker process. | The worker is deployed, monitored and restarted automatically; an alert fires when jobs stop. |

## 3. Legal text and business facts

Every number, date, fee and legal clause on the site is a visible "to be confirmed" chip until its fact is flipped to `confirmed` with a `source` in `apps/storefront/src/content/facts.ts`. List what is outstanding with:

```sh
npm run content:tbc            # readable list, grouped
npm run content:tbc -- --check # exits 1 while anything is outstanding or confirmed without a source
```

| | Gate | Today | Done when |
| --- | --- | --- | --- |
| [ ] | **Privacy Policy and Terms reviewed by a lawyer** | Marked drafts: full structure, every clause a placeholder. | Reviewed text replaces the drafts; the "last updated" facts carry real dates; the policy names the real processors (payments, delivery, email, analytics) and retention periods. |
| [ ] | **Shipping and Returns pages** | Drafts with placeholders for regions, dispatch, delivery windows, charges, return window, eligibility, condition, exchange, refund timing, return cost and faulty items. | Every `delivery.*` and `returns.*` fact is confirmed and matches how the business will actually operate; the returns flow in the account area matches the stated policy. |
| [ ] | **Size chart, fit and care** | `size.chart`, `size.fit` and `care.instructions` are to be confirmed. | Measurements come from validated physical samples; care guidance follows wash testing; fabric claims appear only after sample validation. |
| [ ] | **Company, support and social facts** | `company.legalName`, `company.address`, `support.email`, `support.hours`, `social.instagram`, `social.other`, `founder.name`, `founder.portrait` are to be confirmed. | All confirmed; the contact address receives and answers mail. |
| [ ] | **Zero outstanding facts** | `npm run content:tbc` reports **42 of 42** outstanding at the end of the revamp (the full list is below). | `npm run content:tbc -- --check` exits 0. Pages that deliberately stay "coming soon" are the only exception, agreed in writing. |

Outstanding at the end of the revamp, by group (run the command for the current list and hints):

| Group | Facts |
| --- | --- |
| Delivery (6) | `delivery.regions`, `delivery.dispatch`, `delivery.window`, `delivery.rate`, `delivery.freeAbove`, `delivery.tracking` |
| Returns (7) | `returns.window`, `returns.eligibility`, `returns.condition`, `returns.exchange`, `returns.refund`, `returns.cost`, `returns.faulty` |
| Size, fit, care (3) | `size.chart`, `size.fit`, `care.instructions` |
| Pricing and payment (2) | `pricing.final`, `payments.methods` |
| Business (8) | `founder.name`, `founder.portrait`, `company.legalName`, `company.address`, `support.email`, `support.hours`, `social.instagram`, `social.other` |
| Legal (12) | `legal.privacy.controller`, `legal.privacy.retention`, `legal.privacy.rights`, `legal.privacy.processors`, `legal.privacy.updated`, `legal.terms.accounts`, `legal.terms.orders`, `legal.terms.content`, `legal.terms.liability`, `legal.terms.governingLaw`, `legal.terms.disputes`, `legal.terms.updated` |
| Community and launch (4) | `community.minAge`, `community.conductVersion`, `nextDrop.announcement`, `launch.earlyAccess` |

## 4. Photography and approval of garments

| | Gate | Today | Done when |
| --- | --- | --- | --- |
| [ ] | **Real-people photography replaces the stand-in Lookbook images** | The Lookbook uses two existing concept photographs cut into a run of looks. Each is flagged `standIn: true`, wears a **Temporary image** tag, and `/credits` discloses it. The T-shirts in those pictures carry printed slogans that the site's own copy rules would not allow in page copy; they appear only inside the tagged temporary images. | A shoot has happened (shot list in `docs/revamp/revamp-plan.md`, Appendix A), the images are swapped in at the same ratios (`docs/revamp/lookbook-standins.md` explains the slots), every look has `standIn: false`, the temporary notice and the credit disappear on their own, hotspots point at the right pieces, and people in the pictures have signed releases. |
| [ ] | **Product photography** | The shop uses the approved garment artwork and the 3D models; no on-body or detail photography exists. | The per-product set is shot (front, back, collar and print close-ups, fabric, construction, on-body) or the founder confirms the artwork-and-3D presentation is final. |
| [ ] | **Garment visualisations approved against physical samples** | The 3D garments and texture studies are renderings. | The founder approves colour, print placement and proportions against samples; fabric claims follow. |
| [ ] | **Founder portrait** | `founder.portrait` is to be confirmed; Our Story carries a visible "still to be added" banner. | Portrait supplied, or the founder note is published without one by decision. |

## 5. After Hours (community)

After Hours (`/after-hours`, with the members' pages below it) is built and gated: it opens only after a first paid order, and its member pages are kept out of `robots.txt` and the sitemap. These gates must be closed before it opens to real people. A launch without the community would first have to remove its link and its invitations, which is a decision for the founder. The contract is in [after-hours-api.md](../development/after-hours-api.md).

| | Gate | Today | Done when |
| --- | --- | --- | --- |
| [ ] | **Human moderation is staffed** | There is no automated text or image screening. Safety rests on pre-moderation of every image, plain text only, reports with a staff queue (three distinct reporters hide a thread until staff review it), per-member rate limits and EXIF- and GPS-stripped, re-encoded uploads served only to their owner until approved. | Named people moderate on a schedule, with a response target for reports and a removal procedure; the Dashboard queue is part of their routine; a deputy exists. |
| [ ] | **Age and eligibility rule** | `community.minAge` is to be confirmed. The community opens only after a first paid order. | A minimum age or other rule is decided with legal advice, enforced where members join, and stated in the code of conduct and Terms. |
| [ ] | **Code of conduct and member-content terms** | `community.conductVersion` and `legal.terms.content` are to be confirmed. | Reviewed text with a version number members accept; the licence for what members post is stated; takedown and appeal routes exist. |
| [ ] | **Member data and privacy** | Member content and RSVPs are personal data. | The privacy text covers them, deletion and export routes work, and retention is defined. |

## 6. Platform and security

| | Gate | Today | Done when |
| --- | --- | --- | --- |
| [ ] | **Close the account pre-hijack hole server-side** | The API accepts a registration with a password for a guest's email, so a first registrant can pre-set the password on that customer. The storefront mitigates it (the verify page requires a password and fails closed on `PasswordAlreadySetError`); that is not a fix. | The API refuses to store a password at registration for an email that already has a guest customer, or requires verification first; a spec proves a pre-registered password cannot take over a guest's order history. |
| [ ] | **Rate limiters move out of process memory** | Limits are per API process, reset on restart, and in development all requests share one socket bucket (1,500 per five minutes; 60 per five minutes per authentication field). Per-IP limits only mean something with the signed forwarded headers. | A shared store (for example Redis) holds the limits; the storefront sets `FORWARD_SECRET` and `TRUSTED_PROXY_HOPS` so the real client address reaches the API; limits survive a restart and hold across instances. |
| [ ] | **Remove the development-only startup block, deliberately** | `assertLocalDevelopment`, the loopback-only hosts, the `rzp_live_` rejection and the `local-file`-only mail transport block production in `apps/commerce/src/environment.ts`, the API and worker entry points and the payment and mail plugins. | A reviewed change replaces them with production configuration checks (required secrets present, HTTPS origins, non-default admin credentials, `APP_ENV=production`); development protections remain for development. |
| [ ] | **Content Security Policy** | Basic headers are set (`X-Content-Type-Options`, `Referrer-Policy`, `X-Frame-Options`, `Permissions-Policy`). There is no CSP. | A CSP is enforced (start in Report-Only), allowing the site, `checkout.razorpay.com` and `api.razorpay.com`, with no violations on the pages in section 8. |
| [ ] | **HTTPS, secure cookies and session policy** | Local development uses an ordinary HttpOnly cookie on the loopback host; production code uses a Secure `__Host-` cookie. | HTTPS everywhere with HSTS; the `__Host-` cookie works behind the real proxy; the Server Actions origin check holds (no wildcard origins); session lifetime and revocation are reviewed. |
| [ ] | **Workforce MFA and recovery** | The native admin login is local bootstrap access. | Staff sign in with MFA; recovery and role review are documented; the generated local administrator credential is gone. |
| [ ] | **Backups and a restore exercise** | None. | Automated database and media backups exist, a restore has been performed and timed, and the recovery targets in the architecture report are met. |
| [ ] | **Monitoring, alerting and on-call** | None is wired in. | Error tracking, uptime checks, payment-failure and job-queue alerts, and a named on-call exist. |
| [ ] | **Hosting, region and budget; media storage and CDN** | Local only; media comes from local paths and an allowlist that accepts loopback commerce URLs. | Hosting region and budget are decided; a CDN origin is added deliberately to the allowlist in `apps/storefront/src/lib/media.ts`; cache rules keep customer responses uncached. |
| [ ] | **Dependency audit and independent review** | `npm audit`: zero high and zero critical, 14 moderate upstream findings (see the security baseline). | The audit is rerun at launch, remaining findings are reviewed for reachability, and an independent security review has been done. |
| [ ] | **Live carrier and fulfilment** | Delivery tracking is manual; no carrier is booked. | The carrier integration (or a documented manual process) is chosen and tested; `delivery.tracking` is confirmed. |
| [ ] | **Protected audit retention** | Audit rows live in the same development database. | Audit and payment records are retained and protected per the privacy text and accounting rules. |
| [ ] | **Vendure licensing and distribution terms** | Open. | Resolved before production handoff. |

## 7. Discoverability and analytics

| | Gate | Today | Done when |
| --- | --- | --- | --- |
| [ ] | **Turn indexing on, once, at launch** | Every page carries `noindex, nofollow` and `robots.txt` says `Disallow: /`. One switch controls both: `SITE_INDEXING`. | `SITE_INDEXING=on` is set for both `next build` and `next start` (exactly `on`; any other value stays off; a page prerendered at build time keeps the value it was built with); `/robots.txt` allows the public pages, disallows account, bag, checkout, order and tracking, and announces `/sitemap.xml`; the page source no longer contains `noindex`; `NEXT_PUBLIC_SITE_URL` is the real origin so sitemap URLs are absolute and correct. |
| [ ] | **Analytics, with consent** | No analytics are installed. | The tool is chosen and named in the privacy text, a consent control appears before any non-essential cookie or script (and is honoured), and nothing loads before consent. |
| [ ] | **Social and sharing** | `social.*` facts are to be confirmed; the Open Graph image is the emblem. | Real profiles linked; link previews checked on the main platforms. |
| [ ] | **Domain and DNS** | No domain. | Domain registered, DNS and certificates in place, `www` and apex redirect agreed. |

## 8. Final verification

| | Gate | Evidence |
| --- | --- | --- |
| [ ] | Full suite green against a clean stack | `npm run verify:source`, `npm run typecheck`, `npm test`, `npm run build`, `npm run db:check-drift`, and `npm run test:e2e` (see [e2e.md](../development/e2e.md)); `docs/revamp/qa-findings.md` has no open item. |
| [ ] | Responsive matrix and accessibility | `tests/e2e/site.responsive.spec.ts` at 390, 768 and 1440, `tests/e2e/a11y.spec.ts` with zero serious or critical findings; the moderate list in `qa-findings.md` is cleared or accepted. |
| [ ] | Real devices | At least one recent iPhone (Safari) and one mid-range Android phone (Chrome): the entrance hall, both boutiques and the walk between them, a shirt in the fitting alcove, the bag and a test checkout. The automated suite runs Chrome only. |
| [ ] | Weight | `tests/e2e/weight.spec.ts` green: a browser without WebGL, or with Save-Data, gets pictures and downloads no models, light maps or renderer. Measure the live house on a real mid-range phone and a slow connection before launch, and give `/media/house/` a long cache time at the CDN: a first visit fetches about 28 MB. |
| [ ] | The copy rules hold | `npm run test --workspace @angels-demons/storefront` (copy lint) and the rendered-page checks in `content-pages.spec.ts` pass. |
| [ ] | Rollback | A previous build and database snapshot can be restored in minutes; the plan is written. |

## Cross-check with the security baseline

Every "next security milestone" in [security-baseline.md](../development/security-baseline.md) and every launch gate in [checkout-api.md](../development/checkout-api.md) section 15 has a home above.

| Baseline or checkout-api item | Gate |
| --- | --- |
| Workforce MFA and recovery | 6, Workforce MFA and recovery |
| External transactional email | 2, A real transactional email provider |
| Shared rate limiting | 6, Rate limiters move out of process memory |
| Production CSP, HTTPS and session configuration | 6, Content Security Policy; HTTPS, secure cookies and session policy |
| Signed gateway webhook inbox and outbox | 1, Webhook endpoint reachable and verified; 2, retention |
| External-payment stock holds and reconciliation | 1, Stock holds and refund reconciliation reviewed |
| Live carrier integration | 6, Live carrier and fulfilment |
| Protected audit retention | 6, Protected audit retention |
| Independent backups and restore exercises | 6, Backups and a restore exercise |
| Dependency findings (14 moderate, upstream) | 6, Dependency audit and independent review |
| Development-only startup, `rzp_live_` and mail-transport blocks | 6, Remove the development-only startup block; 1, Live Razorpay account |
| Pre-hijack launch gate (checkout-api section 15) | 6, Close the account pre-hijack hole server-side |
| In-memory limits (checkout-api section 15) | 6, Rate limiters move out of process memory |
| Worker must run; outbox and inbox grow (checkout-api section 15) | 2, The worker runs in production; retention |
| Refund-in-transaction orphan risk; refunds pending after an hour (checkout-api section 15) | 1, Stock holds and refund reconciliation reviewed |
| Webhook-first guest without session authority (checkout-api section 15) | Accepted behaviour: the confirmation email's link and the lookup form cover it; recheck during the webhook run in 1 |
| Consent wording `2026-11-draft` (checkout-api section 15) | 2, Bounce, complaint and unsubscribe handling |
| Human moderation (backend design) | 5, Human moderation is staffed |
| Remove `noindex`, analytics, legal review, real payment (revamp plan launch checklist) | 7, 3, 1 |
