# Commerce development foundation

Vendure 3.8.1 supplies the Shop API, Admin API, React Dashboard, verified customer accounts, products, variants, database-backed carts, orders, fulfillments and refunds. This package is **local development only**. The local workflow plugin adds an explicitly labelled payment simulator, manual test shipping, guest checkout, a private message outbox, return requests and operations metrics; the Razorpay plugin adds a Razorpay payment flow that runs against a local mock gateway (or Razorpay test mode); the mail plugin adds a durable mail queue and newsletter / drop-reminder consent. No real money is transferred, no email is sent and no carrier is booked. Production startup remains blocked. The storefront-facing contract for all of it is [docs/development/checkout-api.md](../../docs/development/checkout-api.md).

## Local services

| Service | URL / purpose |
| --- | --- |
| Shop API | `http://127.0.0.1:3001/shop-api` |
| Admin API | `http://127.0.0.1:3001/admin-api` |
| Dashboard during development | `http://127.0.0.1:3002/dashboard/` |
| Built dashboard | `http://127.0.0.1:3001/dashboard/` after dashboard build |
| Database | PostgreSQL on `127.0.0.1:55432`, database `angels_demons` |

API and dashboard bind only to `127.0.0.1`. Exact local origins are allowlisted for CORS. There is no outbound mail transport: every message (account, order confirmation, newsletter, refund notice) is queued in the `mail_outbox` table in the action's own transaction and the **worker** writes it to the ignored `private/dev-outbox` directory, where the authenticated SuperAdmin-only `localDevelopmentMessages` API reads it. There is no public token endpoint or static mailbox. A mock Razorpay gateway (`node tools/mock-razorpay.mjs`, `127.0.0.1:3003`) stands in for the payment provider when `PAYMENT_MODE=razorpay-mock`.

## Setup and commands

Install dependencies from the repository root using the root lockfile. Copy [the environment template](./.env.example) to `.env` and supply independently generated database, admin and cookie secrets. The root development setup can generate these. Runtime rejects example placeholders, missing/short secrets, non-loopback connections and non-development environments.

Run from this workspace, or use `npm run <script> --workspace @angels-demons/commerce` from the repository root:

```sh
npm run db:init:dev
npm run seed:dev
npm run dev
npm run dev:worker
npm run dev:dashboard
```

Run API, worker and dashboard in separate processes (and the mock gateway, `npm run dev:mock`, when `PAYMENT_MODE` is `razorpay-mock`; the root `npm run dev` starts all of them). `npm run db:check-drift` (run it after migrations and in CI) proves the entities and the migrations describe the same schema for this application's tables. The native superadmin credentials are stored only in the local ignored `.env`; no default password is committed. This is a local bootstrap administrator, not the production staff authentication design.

`db:init:dev` is an explicit one-time core-schema initializer and refuses any database that already contains tables. It then applies the reviewed application migrations, so new and upgraded installations receive the same workflow tables and foreign keys. Normal startup uses `synchronize: false` and never applies schema changes implicitly. Apply [versioned migrations](./src/migrations/) explicitly with `npm run db:migrate` before starting an existing database after an upgrade. Before production, generate and review a complete baseline migration against an empty isolated database. Do not run schema synchronization on production or an existing development database.

## Fixture catalog

[seed-dev.ts](./src/scripts/seed-dev.ts) reads the shared [catalog JSON](../../packages/catalog/catalog.json), validates the original 13 products, and seeds five sizes per garment (S, M, L, XL, XXL). It imports cutouts into Vendure Assets from the immutable original [assets](../../dist/assets/) for native dashboard thumbnails. Public custom fields also retain the original media URLs under `ORIGINAL_MEDIA_ORIGIN/legacy/assets/`.

All 65 variants are **local test fixtures**. Newly created variants receive a sample price of **INR 1,999.00**, test stock of **10 units**, and a visibly named zero-percent test-tax category. These are not approved prices, actual stock, GST configuration, or a quotation. `fixtureOnly` is exposed on each seeded product. The script configures the local payment simulator and **INR 50.00** manual test shipping for India addresses. Re-running it preserves existing SKU prices/stock while refreshing catalog metadata and adding missing records. It rejects production and metadata-only build mode.

The seeder writes through Vendure services. Its single direct database read retrieves the bootstrap administrator and roles to form a properly authorized internal request context. Run the seed once at a time. Its queued search rebuild is processed by the worker.

## Durable jobs and account flows

The initial queue uses Vendure's SQL-backed `DefaultJobQueuePlugin` with a database buffer. Pending jobs survive API/worker restarts; it is not an in-memory queue. This is a deliberate local baseline because Redis/Docker is unavailable on this machine. Before production, size/test a queue strategy and worker recovery. Redis/BullMQ remains an infrastructure choice, not an installed service here.

Customer verification remains required. Native registration, verification, login, reset, profile, address and order-history APIs are available. Local verification/reset links are queued with the triggering transaction and delivered by the worker into the private outbox; the administrator can reveal them in the Operations development inbox. Passwords require at least 12 Unicode characters and at most 72 UTF-8 bytes. Password reset revokes previous sessions inside the reset transaction before the native resolver creates a fresh session. Verified email changes and signed-in customer password changes revoke existing sessions and require signing in again. Native `orderByCode` access is restricted to the verified customer who owns the order; guests view a placed order through the Public `localOrderView` query with a signed receipt or order code plus email. Production email delivery, staff SSO/MFA and operational abuse controls remain future integrations.

The `simulateLocalPayment` mutation requires the verified owner (or a guest whose session owns the cart and who gave a contact email), complete India shipping/billing addresses and a selected shipping method. It locks the order and tracked stock rows, rechecks availability, and performs native payment settlement/allocation within one database transaction. Attempt keys prevent duplicate payment processing on retries. Native direct simulator calls are rejected. This is immediate local settlement, not a timed cart reservation or an external payment webhook implementation. Native simulated refunds lock the payment and recheck remaining refundable capacity before inserting a refund.

Customers can request one whole-order return for an owned paid order. Staff process `REQUESTED → APPROVED/REJECTED → RECEIVED → COMPLETED` through permission-protected operations; approval/completion does not automatically refund or restock. Customer-visible staff notes must not contain internal information. Native fulfillment, tracking, cancellation and refund controls remain in the Dashboard. Workflow audit records capture payment and return decisions without authentication tokens.

The outbox is a durable table plus atomic local file writes by the worker, not a production email delivery service; a two-minute sweep re-queues rows whose job was lost and a UNIQUE dedupe key makes every trigger idempotent. Keep the private directory out of public assets, repository history and shared reports; Windows file permissions follow the local user's account permissions.

GraphQL CSRF prevention is enabled. Send JSON with `Content-Type: application/json`; uploads and GET queries must additionally send `Apollo-Require-Preflight: true`. Browser CORS is not authorization: Vendure's server-side permission checks remain in effect. Only the native local bootstrap admin is provisioned; custom staff roles, audit extensions and production gateway controls remain work to do.

Local API safeguards cap JSON bodies at 64 KiB, query text at 32,000 characters, parser tokens at 5,000, selected fields at 750 and aliases at 50. Authentication mutations must be sent separately. Per-IP limits allow 1,500 API requests per five minutes and 60 requests per authentication field per five minutes; forwarded IP headers are not trusted. These generous single-process counters support local testing and reset on restart. Production still needs shared account/IP throttles, query-cost policies, edge protection and monitoring. Native authenticated asset uploads have a separate 10 MB file limit.

## Build and validation

```sh
npm run typecheck
npm test
npm run build
```

Typechecking and server compilation need no database or `.env`. Both the dashboard build and development server use an explicit metadata-only configuration, which contains deliberately unusable placeholders and does not load local secrets. This also keeps Vite's temporary config compilation independent of the local environment file location. Every commerce API/worker/schema/seed entry point rejects that mode before bootstrapping, so it cannot be used to start the API with fallback credentials. The dashboard still connects to the separately running API on port 3001. The Vite dashboard output is [build/dashboard](./build/dashboard/); it is separate from the repository's original storefront source.

[Environment guard tests](./test/environment.test.cjs) use Node's built-in runner and deterministic non-secret fixtures. They need no database or external service and cover production/build-mode startup rejection, connection-string overrides, loopback/database/user/port isolation, HTTP origin boundaries and missing/example credentials.

Build success is not production approval. Live checkout, taxes, fulfillment tracking, payment/webhook idempotency, stock reservation policy, staff MFA, rate limiting, abuse controls, comprehensive audit logging, private production networking, backup/restore drills, monitoring and authorization/security tests still need implementation and verification. Vendure licensing must be resolved for delivery/hosting before release.

## References

- [Vendure architecture](https://docs.vendure.io/current/framework/developer-guide/overview)
- [Native Dashboard setup](https://docs.vendure.io/current/framework/extending-the-dashboard/getting-started)
- [Inventory allocation semantics](https://docs.vendure.io/current/core/core-concepts/stock-control)
- [Production configuration](https://docs.vendure.io/current/framework/deployment/production-configuration)
- [Vendure licensing](https://vendure.io/licensing)
