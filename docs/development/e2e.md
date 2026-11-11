# End-to-end commerce: local test environment

The customer UI and Blender workflow are documented in the [interactive wardrobe runbook](./interactive-wardrobe.md). Its drawer and product-focus controls use the same commerce sessions and order actions described here.

This is the current implementation status, superseding the [first milestone](./phase-one.md). The complete local customer-to-operations journey is implemented. Payments, email delivery, shipping and refunds are explicitly simulated; no external provider or real money is involved. Production startup is still blocked.

## What works

| Area | Implemented behavior |
| --- | --- |
| Catalog | Vendure controls publication, names, descriptions, prices, stock and new products. Published products need an Angels/Demons realm. Original garments retain their approved artwork; new products use native assets or approved local media paths. |
| Customer accounts | Registration, mandatory verification, login/logout, password reset, profile changes, address create/update/delete and paginated order history. |
| Checkout | Verified account, shipping/billing address, eligible shipping selection, server totals, local success/decline simulation and safe retries. Billing currently uses the shipping address. |
| Payment correctness | Order and stock rows stay locked through the transaction. Idempotency records prevent duplicate settlement; direct native simulator bypass is denied. A paid order cannot be charged again with a new key. |
| Orders | Owned order detail, separate order/payment/refund states, native fulfillment/tracking, administrator cancellation, refund handling and customer-visible refund totals. |
| Returns | One whole-order request per paid order; staff review, customer-visible notes and controlled Requested → Approved → Received → Completed / Rejected states. A return status change does not automatically refund or restock. |
| Operations | Current customer/verified-account counts, paid orders, captured/refunded/net amounts, stock alerts, job counts, recent orders and return review, backed by the database. |
| Local messages | Private post-commit verification/reset files; explicit SuperAdmin-only inbox. No external email is sent, and tokens are never returned by public Shop API helpers. |
| Access controls | Customer ownership enforced in backend and storefront, native staff permissions, protected inbox, HttpOnly session cookies, no-store responses and local request/body/query limits. |

## Open the applications

- Storefront: <http://127.0.0.1:3000/>
- Customer account: <http://127.0.0.1:3000/account>
- Operations during development: <http://127.0.0.1:3002/dashboard/operations>
- Built operations dashboard, served by the API after a build: <http://127.0.0.1:3001/dashboard/operations>

The generated local administrator identifier/password are in [apps/commerce/.env](../../apps/commerce/.env). Keep that file private. Existing original design references remain at design-review (`eed/design-review/index.html`, local-only archive).

## Start or upgrade locally

Use Node 24, npm 11 and PostgreSQL 17 command-line tools on PATH. Windows users can use `npm.cmd` if PowerShell blocks `npm.ps1`.

For an existing initialized workspace:

```sh
npm ci
npm run setup:local
npm run db:start
npm run db:migrate
npm run seed
npm run build
npm run dev
```

For a completely fresh database, replace `npm run db:migrate` with `npm run schema:init`. Initialization refuses a non-empty database, briefly creates the core baseline on an OS-assigned loopback port, then applies versioned application migrations. Normal API/worker startup always uses `synchronize:false`.

Setup preserves existing environment files. The isolated development database uses port 55432 and its own ignored data directory. Stop application processes with Ctrl+C and stop only this database with `npm run db:stop`. Do not point these tools at a personal or production database.

## Walk through a complete test order

1. Create a test customer on the Account page with a password of at least 12 characters (maximum 72 UTF-8 bytes for the current password hasher).
2. Sign in to the local admin, open Operations → Store overview, select **Show test messages**, filter for that test email and open its verification link. Customer verification is explicit; registering does not silently verify an account.
3. Select a garment/size, add it to the bag and continue to local checkout.
4. Enter an India test address or use a saved address. Select the **local test shipping** method. Its ₹50 charge, the ₹1,999 seeded product prices, zero test tax and fixture inventory are not approved commercial settings.
5. Try **Simulate decline**. The order is not paid. Start a new simulation attempt and choose success; a network retry must keep the same attempt key. No card information is requested.
6. Open the order from account history. In native admin Orders, create a manual fulfillment with a clearly local tracking reference and move it to Shipped and Delivered. Reload the customer order to see the recorded timeline. This does not book a carrier shipment.
7. Request a return from the customer order. Review it in Operations, add a customer-visible note and move through the approved statuses.
8. Issue a local refund from the native order screen. Customer payment/refund totals update independently of return status. Inspect goods before using native inventory adjustments to restock; record a reason and avoid duplicate adjustments.
9. Sign out, request a password reset and retrieve the separate private reset message. Links are one-time/expiry-bound and account pages remain private.

## Manage a new product

Create the product and its variants in native Catalog, assign a realm (`angels` or `demons`), set its enabled state, price/stock and featured artwork. It appears without editing source code. Use actual variant size options where relevant. Unpublishing removes it from the shop. Products without a realm remain unpublished to this storefront; missing media shows an honest placeholder. The initial catalog loader is bounded at 1,000 published API records with a visible cap notice; larger catalogs require indexed filtering/pagination work.

## Validation and CI

```sh
npm run verify:source
npm run typecheck
npm test
npm run build
npm run typecheck:dashboard
# With the local API, worker and storefront running:
npm run test:commerce
npm run test:e2e
```

Playwright uses installed Chrome on Windows and Chromium on Linux. A Linux workstation needs `npx playwright install --with-deps chromium`. Browser/API tests create clearly named test customers/orders. Temporary QA products and staff roles are removed through supported APIs; test order/audit history remains. Browser tests purchase original fixture stock, so inspect/replenish test inventory deliberately if running the suite repeatedly.

The automated suite covers account verification/recovery, address ownership, customer isolation, checkout/decline/retry, duplicate submissions, the final-unit stock race, concurrent refund limits, manual delivery, returns, staff permissions/private inbox, request limits and admin publication changes reaching the shop. Browser traces/video are disabled because authentication flows carry secrets and one-time tokens. Screenshots/reports and local message files are ignored by Git.

The configured GitHub workflow has a build/type/unit job and a PostgreSQL-backed browser/API job. It has not run remotely until the repository is connected/pushed. The operations extension is checked against actual generated schema/types; four known diagnostics in upstream Vendure TSX are explicitly reported separately, not presented as a clean upstream typecheck.

Verified on 31 October 2026: 61 unit/guard/model tests passed; all 9 Playwright API/browser scenarios passed, including revocation of pre-reset sessions. Storefront, commerce server and native dashboard builds passed. A genuinely empty isolated PostgreSQL cluster initialized and seeded successfully with 13 products, 65 variants and all 7 application foreign keys, after which the original database was restored. All 156 original source hashes still match. Dependency audit: zero high/critical and 14 moderate upstream findings; details are in the security baseline.

## Production release gates

To accept real orders, still confirm the merchant entity/country, live gateway and credentials, prices/stock/tax, shipping/returns policy, transactional email provider, hosting region and budget. Replace simulator-only payments with the approved gateway adapter plus signed durable webhook ingestion/reconciliation and the corresponding stock-hold policy. Add workforce MFA, shared rate limits, production HTTPS/CSP/session policy, backups/restore exercises, monitoring/on-call and independent security review. Media storage/CDN procurement and approval of the garment visualizations against physical samples remain separate from this local commerce implementation.

See the [security baseline](./security-baseline.md) for remaining dependency findings and the architecture report (`eed/architecture-report/index.html`, local-only archive) for deployment and recovery targets. Local completion is not a production launch or a claim that external integrations have been exercised.
