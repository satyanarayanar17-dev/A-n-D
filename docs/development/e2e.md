# End-to-end tests and the local test environment

This is the runbook for the browser and API test suite of the revamped site, and for the local stack it runs against. It supersedes the first milestone ([phase-one.md](./phase-one.md)). Everything here is local: payments go to a **mock Razorpay gateway**, email goes to a private outbox, and no carrier, real card or real address is ever involved. Production startup is still blocked by design; what stands in the way is listed in [release-gates.md](../revamp/release-gates.md).

Related: [checkout-api.md](./checkout-api.md) (the API the checkout specs exercise), [security-baseline.md](./security-baseline.md), the [design of the 3D house](../house/design.md) and [qa-findings.md](../revamp/qa-findings.md) (open defects the suite found).

Contents: [1 The local stack](#1-the-local-stack) · [2 Running the tests](#2-running-the-tests) · [3 The suite](#3-the-suite) · [4 Shared-stack rules](#4-shared-stack-rules) · [5 Other checks](#5-other-checks) · [6 Walk through a test order by hand](#6-walk-through-a-test-order-by-hand) · [7 Manage a new product](#7-manage-a-new-product) · [8 Known gaps](#8-known-gaps)

## 1. The local stack

| Process | Address | Started by | Needed by |
| --- | --- | --- | --- |
| PostgreSQL 17 (isolated cluster) | `127.0.0.1:55432` | `npm run db:start` | everything that touches commerce; `checkout-helpers.ts` also reads it directly (`sql()`) |
| Commerce API (Vendure) | `127.0.0.1:3001` (`/shop-api`, `/admin-api`, `/payments/razorpay/webhook`, built dashboard at `/dashboard`) | `npm run dev:api` | all specs except the pure UI ones that never reach commerce |
| Worker | none (job queue in PostgreSQL) | `npm run dev:worker` | mail, reconcile and search indexing: `mail-marketing`, the claim/verification flows, confirmation mail |
| Staff dashboard (Vite) | `127.0.0.1:3002` | `npm run dev:admin` | manual use; `customer-journey` uses the dashboard built into the API at `:3001/dashboard` (needs `npm run build --workspace @angels-demons/commerce` once) |
| Mock Razorpay gateway | `127.0.0.1:3003` | `npm run dev:mock` (`node tools/mock-razorpay.mjs`) | `razorpay-mock`, `guest-checkout` (Razorpay cases) and the browser checkout in `purchase-flow` |
| Storefront (Next.js 16 dev) | `127.0.0.1:3000` | `npm run dev:storefront` | every browser spec |

`npm run dev` starts all five application processes together (storefront, api, worker, admin, mock) after syncing assets. Setup is `npm ci`, `npm run setup:local` (appends any missing keys to the ignored env files, never overwrites, never prints), `npm run db:start`, then `npm run db:migrate` for an existing database or `npm run schema:init` for an empty one, then `npm run seed`. Windows users can use `npm.cmd` when PowerShell blocks `npm.ps1`.

**Payment mode.** `setup:local` writes `PAYMENT_MODE=razorpay-mock` into `apps/commerce/.env`. In that mode the checkout shows the clearly labelled "Mock gateway" panel, the Razorpay mutations answer, and `razorpay-mock.spec.ts` runs. In any other mode (`simulator`, `razorpay-test`) that spec **skips itself** and the browser checkout specs no longer match, so keep the mode at `razorpay-mock` for the suite. After changing the mode run `npm run seed` (idempotent) so the payment method is enabled. Details: [checkout-api.md §2](./checkout-api.md#2-modes-and-environment).

**Credentials.** The generated administrator identifier and password are in `apps/commerce/.env` (keep that file private). Specs read it themselves; `SUPERADMIN_USERNAME` / `SUPERADMIN_PASSWORD` in the environment override it. Specs never print a secret and never record traces (`trace: 'off'`) because authentication flows carry one-time tokens.

## 2. Running the tests

Playwright uses installed Chrome on Windows (`channel: 'chrome'`) and Chromium elsewhere; a fresh Linux machine needs `npx playwright install --with-deps chromium`. The suite is **serial** (`workers: 1`, `retries: 0`), has a 90 s test timeout, and runs with `reducedMotion: 'reduce'` unless a test opts out. Start the stack first; the suite does not start or stop it.

```sh
npm run test:e2e                      # everything: 218 desktop tests, 6 in the live 3D rooms, 28 responsive runs
npm run test:e2e:api                  # API-only specs (no storefront needed): commerce-api, guest-checkout, razorpay-mock, mail-marketing

npx playwright test tests/e2e/shop.spec.ts                      # one file
npx playwright test tests/e2e/shop.spec.ts -g "13, 7 and 6"     # one test by title
npx playwright test --project=desktop                           # everything except the responsive matrix
npx playwright test tests/e2e/site.responsive.spec.ts           # the matrix at 390, 768 and 1440 (all three responsive projects)
npx playwright test tests/e2e/site.responsive.spec.ts --project=mobile-390
npx playwright test tests/e2e/a11y.spec.ts tests/e2e/weight.spec.ts --project=desktop
npx playwright test --ui              # watch and debug (local only)
npx playwright show-report            # last HTML report (playwright-report/, ignored by git)
```

**Projects.** `desktop` runs every spec at 1440 x 1000 except `*.responsive.spec.ts` and `*.live.spec.ts`. The three responsive projects (`mobile-390`, `tablet-768`, `wide-1440`) run **only** `*.responsive.spec.ts`, once each, at 390 x 844 (touch), 768 x 1024 (touch) and 1440 x 900. A responsive spec must therefore not depend on the width; branch on `page.viewportSize()` if a rule really differs. All four start Chrome with `--disable-3d-apis`: they see the site as a machine without WebGL sees it, with photographs in place of the 3D house, because every page and every purchase must work there. `live` runs `house.live.spec.ts` with the graphics processor on; without one those tests skip themselves.

Running `npx playwright test tests/e2e/site.responsive.spec.ts` therefore means 28 runs: 9 route groups at each of 3 widths, plus a 320 px overflow pass that runs once (in `mobile-390`) and is skipped in the other two (listed 30 times, 2 skipped). Passing `--project=desktop` alongside it simply selects nothing for that file.

**A failure is not a bug until it fails twice.** The stack is shared and long-running: a dev-server recompile, an HMR reconnect or another run's fixture can fail one attempt. Re-run the single test once; only a repeat is a defect.

## 3. The suite

254 tests in 21 files (218 on desktop, 6 in the live 3D rooms, 30 responsive entries of which 2 are skipped by design). The suite was rewritten for the revamp: the repository had 40 end-to-end tests before it (the early planning notes said 36). The 8 API-only ones stayed (the backend contract did not change) and the other 32 asserted the old hero and wardrobe wording and were replaced one by one, so none of the old UI tests survive as they were.

### Browser specs (need the storefront; most also need the API)

| Spec | Tests | Needs | What it proves |
| --- | --- | --- | --- |
| `opening.spec.ts` | 6 | storefront | Choose Your Side is the entrance hall: the headline, both doors, the idea and the long rail with every piece. It is always shown (a remembered side is only a quiet "Continue as" shortcut), both doors enter their world and set the `ad-realm` cookie, old `/?realm=` and `/?piece=` links redirect, entrances finish and never leave content invisible. |
| `worlds.spec.ts` | 8 | storefront, API | `/angels` and `/demons`: statement, six qualities, the wardrobe wall (7 bays; Demons has 6 pieces and one waiting hanger) with arrows, slider and keyboard, a shirt taken off the rail, turned and put back, the four drops, the pair link and the header switch between worlds, no religious or horror wording. |
| `shop.spec.ts` | 6 | storefront, API | Shop All with ALL / ANGELS / DEMONS = 13 / 7 / 6, grouped by drop and pair, piece cards with their door to the other side, drop filter, search and empty state, `/collections` redirect. Counts assume **no leftover test products**, see [section 4](#4-shared-stack-rules). |
| `product-pair.spec.ts` | 17 | storefront, API | Every one of the 13 pieces tells its story and offers THE OTHER SIDE (Fall & Bloom says it is coming); size and view carry across a swap; legacy titles never shown; delivery, returns and size summarised with visible "to be confirmed" facts. |
| `product-fitting.spec.ts` | 4 | storefront, API | The fitting alcove without WebGL: four views as four pictures, kept in the address, never touching the chosen size; links from before the house still open the right view; a piece can be bought; touch scrolling over the garment stays native. |
| `house.live.spec.ts` | 6 | storefront, API, a graphics processor | The live rooms: both doors stand under their own links and a click walks through; one canvas stays open from page to page; a shirt comes off the rail and goes back; a garment is turned by hand and from the keyboard; a lost graphics processor falls back to pictures; `?house=still` never downloads the renderer. |
| `purchase-flow.spec.ts` | 5 | storefront, API, mock gateway, worker | Bag drawer, bag page and quantity stepper; guest checkout through the mock Razorpay gateway to the confirmation page and tracking from a second browser; claiming an account from the confirmation; a declined payment keeps the bag and can be retried; empty-bag checkout and tracking validation. |
| `customer-journey.spec.ts` | 3 | storefront, API, worker, built dashboard | A customer registers, verifies, recovers a password, buys, receives delivery and requests a return in the browser; an administrator uses live Operations, the private inbox and return review; admin publication, price and artwork changes reach the shop. Registers accounts: mind the rate limit. |
| `content-pages.spec.ts` | 33 | storefront, API (link crawl) | Our Story, The A&D System, Lookbook, Help hub, FAQs, size guide, shipping, returns, privacy, terms and credits: one h1, ordered headings, a `main` landmark, `data-side="both"`, clean copy and alt text, no invented numbers (facts show as visible "to be confirmed" placeholders), 390 px fit, old `/help` anchors forwarded, FAQ keyboard use, credits and licence notices, and a crawl proving every internal link resolves. |
| `lookbook.spec.ts` | 9 | storefront | Every look is a spread with image, caption, numbered hotspots and an always-visible SHOP THIS LOOK list (display names, side, drop, a link to each piece); stand-in images are flagged "Temporary image"; the side filter; hotspots open one at a time, close with Escape or an outside tap, work from the keyboard and respect reduced motion; on a phone the looks stack image first and a hotspot opens a bottom sheet. |
| `site.responsive.spec.ts` | 9 x 3 + 1 | storefront, API | **Responsive matrix** over every public route (see below). |
| `a11y.spec.ts` | 27 | storefront, API | **Accessibility**: axe (WCAG 2.0 / 2.1 A and AA) over the key pages of all three sides, a keyboard-only pass, and reduced motion (see below). |
| `weight.spec.ts` | 11 | storefront | **Page weight**: a browser without WebGL downloads no model, no light map and no renderer code on any page; the opening loads only pictures of the house and no unknown fonts. |
| `discoverability.spec.ts` | 3 | storefront | **The `SITE_INDEXING` switch** with the default (off): `robots.txt` disallows everything, every kind of page says `noindex, nofollow`, and `sitemap.xml` lists the ready public pages, the four live drops and all 13 pieces as absolute URLs, without any private or member page, each answering 200. Assumes the storefront under test runs with `SITE_INDEXING` unset. |

**`site.responsive.spec.ts`.** Nine groups, one page and a loop per group, run at 390, 768 and 1440: opening and the two worlds; shop and drops (`/shop`, `/shop?side=angels`, `/drops`, `/drops/freedom`); product pages; bag, checkout, `/track` and an unknown `/order/` code; account (`/account`, `/account/forgot`); help (five pages); story and legal (privacy, terms, credits, lookbook, our story, the system); the public After Hours landing; not found (an unknown path and an unknown product). A final test sets the viewport to 320 px and checks every route for sideways scrolling only (it runs once, in `mobile-390`). Each route must answer with its expected status, carry one visible h1 and the banner, main and contentinfo landmarks, have a skip link that is the first real Tab stop and lands inside `main`, have no broken image after the page has been scrolled so lazy images load, never scroll sideways (`scrollWidth <= innerWidth + 1`), and log no console error or uncaught page error. Allowed console noise is a short, justified list at the top of the file.

**`a11y.spec.ts`.** *axe*: 16 pages (opening, both worlds, Shop All and both side filters, an Angels and a Demons product page, `/track`, `/lookbook`, `/our-story`, `/help/faqs`, the public After Hours landing, the bag page and the open bag drawer with a piece in the bag, checkout step 1). Serious or critical violations fail the test; moderate and minor ones are printed and attached as `axe-nonblocking` and recorded in [qa-findings.md](../revamp/qa-findings.md). *Keyboard only*: the header, side switch and the opening's two doors are reached in order with a visible focus indicator; Enter on a door walks into that world; the side switch works from the keyboard; the bag drawer opens from the keyboard, keeps focus off the page behind, closes with Escape and returns focus to the bag button; on a 390 px viewport the menu does the same. *Reduced motion*: with `reducedMotion: 'reduce'` nothing inside `.ad-surface` runs a CSS animation on `/`, `/angels`, `/demons` and `/shop`, a shirt taken off the rail shows its card at once, and a control test proves the check sees motion when it is allowed. Needs the `@axe-core/playwright` dev dependency (installed with `npm ci`).

**`weight.spec.ts`.** On `/`, both worlds, a product page, `/shop`, `/drops`, `/lookbook`, `/our-story`, `/the-system` and `/help/faqs`, seen without WebGL: the canvas stays hidden, there is no request for a model, a light map or cloth data, and no JavaScript chunk whose body contains `WebGLRenderer` (every loaded script is fetched and searched, so a bundler moving three.js into a shared chunk is caught). `house.live.spec.ts` covers the opposite case. The opening may request only the header's SVG icons and pictures from `/media/house/first`, `still` and `pieces`, and only same-origin font files of the declared families (`Cormorant`, `DM`; the list is a constant at the top of the file, update it with any deliberate font change).

### API specs (need the API and PostgreSQL; no storefront)

| Spec | Tests | Also needs | What it proves |
| --- | --- | --- | --- |
| `commerce-api.spec.ts` | 6 | | Verified accounts, password recovery, profile and address ownership, logout; purchase decline and retry, fulfilment, delivery, returns and bounded refunds; duplicate payment submissions settle once; two customers racing for the final unit produce one paid order; read-only staff cannot read tokens or change returns; oversized requests and authentication batching are rejected. |
| `guest-checkout.spec.ts` | 12 | mock gateway for the Razorpay cases | Guest checkout, order confirmation, order lookup (`localOrderView`) and account claim: simulator payments retry safely; receipts and email lookups return a purpose-built DTO; a wrong email, unknown code or bad receipt all look identical and lookups are throttled per code; guest payments are attributed to the guest, a foreign session cannot pay for another cart; the claim flow and why it registers without a password (pre-hijack mitigation); confirmation mail is queued once. |
| `razorpay-mock.spec.ts` | 19 | worker, mock gateway, `PAYMENT_MODE=razorpay-mock` (skips itself otherwise) | Razorpay against the mock: signed browser callbacks, webhooks (valid, forged, replayed, duplicated), authorise-then-capture, "browser closed" settlement, refunds (processed, pending, failed) and the reconcile task. |
| `community.spec.ts` | 16 | worker | The After Hours community (Shop and Admin APIs and the upload route): gating, membership after the first paid order and the invitation, suspension, profiles, polls and voting, ideas, events with RSVP and capacity, discussions, and per-member rate limits. Contract in the After Hours API notes under `docs/development/`. |
| `community-moderation.spec.ts` | 8 | worker | After Hours moderation and media safety: the permission matrix (`ReadCommunity`, `ModerateCommunity`, `ManageCommunity`), upload type checks, EXIF and GPS stripping with owner-only serving until approved, fit approval, Angels versus Demons challenges, automatic hiding after three distinct reports, drop-live mail, and the hourly worker sweep. |
| `mail-marketing.spec.ts` | 9 | worker | The newsletter is double opt-in (consent only when the link is used) with expiring links and one-click, idempotent unsubscribe; responses never reveal whether an address is known; per-drop notify-me; signup rate limits per address and per client; order confirmation mail is sent once however often the payment is replayed; account mail rides the same durable outbox and a sweep re-queues lost jobs. |

Shared helpers: `helpers.ts` (API client, admin login, unique emails, verified customers, fixture products, `prepareOrder`, `pay`) and `checkout-helpers.ts` (direct SQL, the mock's "customer", webhook signing, guest checkout). Neither is a spec.

## 4. Shared-stack rules

The stack, the database and the rate limiters are shared by every agent and person using the machine, and Playwright runs serially.

- **Do not stop, restart or replace the stack while a run is in progress**, and never run `npm run dev` a second time. A restart resets the in-memory rate limiters and kills other people's in-flight tests.
- **Fixture products.** Specs that need stock create an enabled product named `E2E fixture <uuid>` (slug `e2e-<uuid>`, realm `angels`) and delete it in `afterAll`. While a run is in progress those products are **published**: they appear in `/angels`, Shop All and the counts. A spec that asserts counts (13 / 7 / 6, the rail's `01 / 07`) can fail if another run is in the middle of its work, and a crashed run leaves its fixture behind. If counts are off, look for leftovers and delete them through the Admin API (`deleteProduct`); never edit the database by hand.
- **Unique data.** Use `uniqueEmail()` (`e2e-<uuid>@example.invalid`) or a time-based suffix for every address, never a fixed one. Test orders, audit rows and outbox files remain after a run; that is expected. Browser tests buy original fixture stock: inspect and replenish it deliberately if you run the suite repeatedly.
- **Rate limits are in memory and shared.** In development all requests share one socket bucket (1,500 per five minutes) and there are **60 requests per five minutes for each authentication field** (`login`, `registerCustomerAccount`, `verifyCustomerAccount`, `requestPasswordReset`, `setCustomerForOrder` and the rest). Specs that register or verify accounts (`commerce-api`, `customer-journey`, the claim flow in `purchase-flow`, parts of `guest-checkout`) spend that budget. Keep new tests that register accounts to a minimum, prefer the API helper `verifiedCustomer()` once per file over once per test, and if you hit `RATE_LIMITED` wait five minutes rather than restarting the API. Batch API tests accordingly.
- **Dev-server noise.** `next dev` injects a tool button (`<nextjs-portal>`) and the Next dev overlay fonts (`__nextjs-Geist*`); the specs step over both because they do not exist in a production build. A first request to a route compiles it, so the first visit can be slow (the 90 s test timeout covers it).
- **Re-run before you report.** A test that fails once and passes on the second run is flaky infrastructure, not a defect; one that fails twice is a bug. If it is outside your area, record it in [qa-findings.md](../revamp/qa-findings.md) with the route, the width, the evidence and a suggested fix.
- **Reports.** `playwright-report/` and `test-results/` are ignored by git and overwritten by every run. Failure screenshots are kept; traces and video are off.

## 5. Other checks

```sh
npm run verify:source        # every original source hash still matches
npm run typecheck            # all workspaces, plus tsc -p tsconfig.e2e.json for these specs
npm test                     # tools/tests/*.test.mjs, every workspace's unit tests, the operations model tests
npm run build                # verifies source, syncs assets, builds storefront, commerce and the dashboard
npm run db:check-drift       # migrations and entities agree
npm run typecheck:dashboard  # operations extension against the generated schema (after a build)
npm run test:commerce        # catalogue and cart checks against the running API
npm run content:tbc          # every fact still "to be confirmed" (add -- --check to fail while any remain)
npm run test --workspace @angels-demons/storefront   # copy lint, design tokens and contrast, pair integrity, shop, lookbook, indexing switch
```

The storefront unit tests include the **copy-lint** (no religious, devil-coded or horror wording, no discount language; invented numbers and legal clauses must go through `<Fact>`), the design checks (token contrast, no hand-written `-webkit-backdrop-filter`, no `data-side` on small elements) and `indexing.test.ts` (the `SITE_INDEXING` switch, `robots.txt` and the sitemap list).

The GitHub workflow has a build/type/unit job and a PostgreSQL-backed browser/API job that starts the API, worker, storefront and mock and runs `npm run test:e2e`. It has not run remotely until the repository is connected and pushed. Browser traces are never uploaded.

## 6. Walk through a test order by hand

1. Open <http://127.0.0.1:3000/>, choose a side, open a piece, select a size and add it to the bag. The bag drawer opens; `Checkout` and `View bag` are in it.
2. In checkout, step 1 asks only for first name, last name and email: **no account is needed**. Continue to the address (an India test address), then delivery (the local test method; its INR 50 charge, the INR 1,999 seeded prices and zero test tax are fixtures, not commercial settings), then payment.
3. Payment shows the clearly labelled **Mock gateway** panel. Pay to confirm; open **Developer: test a failed payment** and choose a declined payment to see the bag kept and the retry offered. No card information is ever requested.
4. The confirmation page shows the order status and offers to create an account from the order; the confirmation message is in the private outbox. Open `/track` in another browser and find the order with the order number and email (a wrong email returns the same generic answer).
5. To use an account instead, create one on `/account` with a password of at least 12 characters (maximum 72 UTF-8 bytes). In the local admin (`:3001/dashboard`, or `:3002/dashboard/operations` while `npm run dev:admin` runs) open Operations, **Show test messages**, filter for the email and open its verification link: verification is explicit and registering does not silently verify an account.
6. In native admin Orders, create a manual fulfilment with a clearly local tracking reference and move it to Shipped and Delivered. The customer's order page shows the recorded timeline. This does not book a carrier.
7. Request a return from the order page (one whole-order request per paid order), review it in Operations, add a customer-visible note and move it through Requested, Approved, Received and Completed or Rejected. A return status change does not refund or restock by itself.
8. Issue a local refund from the native order screen; payment and refund totals update independently of the return. Inspect goods before using native inventory adjustments to restock, record a reason and avoid duplicate adjustments.
9. Sign out, request a password reset and retrieve the separate private reset message; links are one-time and expiry-bound, and account pages stay private.

## 7. Manage a new product

Create the product and its variants in native Catalog, assign a realm (`angels` or `demons`), set its enabled state, price, stock and featured artwork. It appears without a source edit. Use real size options for variants. Unpublishing removes it from the shop. A product without a realm stays unpublished to this storefront; missing media shows an honest "Image pending" placeholder (and the rail's button says so in its accessible name). The catalogue loader reads up to 1,000 published records with a visible cap notice; larger catalogues need indexed filtering and pagination first. The 13 original pieces keep their approved artwork through their original id; their display names, pairs and stories live in the overlay (`packages/catalog/pairs.json`), not in the commerce data.

## 8. Known gaps

- `npm run test:wardrobe` runs the worlds, fitting and live-room specs, and `npm run test:wardrobe:offline` (`tools/check-offline-wardrobe.mjs`) drives the `/angels` and `/demons` wardrobes (7 and 6 pieces), a product page and `/shop` (13 pieces) without the commerce API. It refuses to run while the API answers; set `STOREFRONT_URL` and `COMMERCE_HEALTH_URL` to point it at a second storefront whose API address leads nowhere. It is not part of the routine suite.
- The suite runs in Chrome only. Real iOS Safari and Android devices are a release gate ([release-gates.md](../revamp/release-gates.md), section 8).
- Real Razorpay test mode, a public webhook URL and a real email provider have never been exercised; the mock gateway and the local outbox stand in for them.
- The responsive matrix checks 390, 768 and 1440 px. The plan also asks for 320 px, for horizontal overflow only; add it as a fourth project if that matters.
