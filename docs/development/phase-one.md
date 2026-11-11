# Phase 1: local commerce foundation

> Historical first-milestone record. The [current end-to-end implementation and runbook](./e2e.md) supersedes the scope and remaining-work statements below.

Development has been approved. This milestone establishes the local application structure and a repeatable development workflow for the owned commerce route. It does not complete the production gates in the architecture report (`eed/architecture-report/index.html`, local-only archive).

## Scope and boundaries

| Component | Location | Foundation scope |
| --- | --- | --- |
| Storefront | [apps/storefront](../../apps/storefront/) | Next.js 16.4.3, React 19.3.1 and TypeScript; responsive product browsing backed by the commerce API. |
| Commerce | [apps/commerce](../../apps/commerce/) | Vendure 3.8.1 API, separate worker, native React Dashboard and a local PostgreSQL 17 database. |
| Shared catalog | [packages/catalog](../../packages/catalog/) | Metadata for the 13 approved garment concepts; shared identifiers and source artwork references. |
| Original source | [dist](../../dist/) | Preserved prototype and approved assets, not a disposable build directory. |

The original 156 recorded file hashes in [SOURCE-MANIFEST.json](../../SOURCE-MANIFEST.json) remain the source-preservation baseline. New builds must use their own output directories. Run `npm run verify:source` after changes; do not rewrite the manifest to hide a changed original asset.

### Development data only

The initial seed uses **INR 199900 minor units (₹1,999)** and **10 test units per size** for S, M, L, XL and XXL. These values exercise variant pricing and stock; they are not approved retail prices, stock counts, a merchant-currency decision or a tax determination.

Local administrator access uses generated random credentials. Native administrator login is a development convenience, not the planned production staff identity flow. The application configuration must refuse production startup while the required controls remain unfinished.

This milestone does **not** provide a live payment gateway, production customer-account flows, staff MFA/SSO, timed stock holds, durable payment webhook processing, shipping/carrier integration, returns or production deployment. The architecture report describes these future work items; it is not evidence that they have been implemented.

## Run locally

Use Node.js 24 with npm and PostgreSQL 17. Run the following commands from the project root. PostgreSQL must be installed locally; the database helper uses an isolated development cluster rather than an existing database service.

```sh
npm ci
npm run setup:local
npm run db:start
npm run schema:init
npm run seed
npm run dev
```

`setup:local` generates local secrets and ignored environment files for the two applications. Treat these files as credentials: keep them out of version control, screenshots, shared logs and issue reports. Read the generated local administrator credentials privately when signing in to the Dashboard.

The development orchestrator starts the storefront, commerce API, worker and Dashboard together. Use these local addresses:

| Service | Address |
| --- | --- |
| Storefront | <http://127.0.0.1:3000> |
| Shop API | <http://127.0.0.1:3001/shop-api> |
| Admin API | <http://127.0.0.1:3001/admin-api> |
| Dashboard | <http://127.0.0.1:3002/dashboard> |
| PostgreSQL | `127.0.0.1:55432` |

The isolated PostgreSQL data is held beneath the root `.local/postgres` directory. Keep application and database listeners on loopback for this milestone. Do not expose the local administrator or development database to the internet.

On subsequent runs, keep the existing generated environment files and database. Start the database and development processes; initialization and seeding are setup operations, not steps to repeat on every restart. Stop the development command with Ctrl+C, then run:

```sh
npm run db:stop
```

Stopping the database should preserve its data. Do not delete the data directory as a routine troubleshooting step.

## Check a change

```sh
npm run verify:source
npm run typecheck
npm test
npm run build
```

The foundation test command is database-independent. Builds must also work without a running database: product rendering that depends on commerce data occurs at request time rather than querying a live database during compilation. A successful build is not a successful checkout or database integration test.

The [CI workflow](../../.github/workflows/ci.yml) runs the same source-preservation, type, test and build checks after a clean dependency install on Node.js 24. It does not provision cloud services, use production secrets, deploy the site or perform payments. Database integration and browser purchase tests will be added with the workflows they validate.

For local inspection, verify the API starts, seeded garments and size variants are visible, and the Dashboard can read the local catalog. Do not interpret sample stock or prices as business data. Record any validation not run rather than marking a milestone complete from scaffolding alone.

## Troubleshooting

- **API cannot connect to the database:** run `npm run db:start`, check that PostgreSQL 17 is available and confirm the local environment uses port 55432. Do not point the app at a personal or production database to bypass setup.
- **Port already in use:** stop this project's prior development process or identify the process occupying the documented port. Do not terminate unrelated services blindly.
- **Generated environment is missing:** run `npm run setup:local` and inspect its result. Do not paste example passwords into a production environment.
- **Source verification fails:** inspect the reported original file and restore the intended bytes. The baseline is independent of the new application build.
- **Production startup is refused:** this is the intended boundary while payment, staff identity and operational controls remain incomplete. Do not remove the guard to make a preview deployment appear production-ready.

## Decisions and inputs still needed

Starting development is approved; these commercial and launch decisions are still required:

- Merchant entity/country, selling regions, currencies, payment methods and gateway activation.
- Approved prices, SKU/size quantities, tax/invoice rules and garment specifications.
- Stock-hold duration, oversell/backorder policy, cancellation/refund rules and return inspection policy.
- Shipping partner, service zones, delivery expectations and tracking integration.
- Staff invitations/roles, sensitive-action limits, verified MFA integration and recovery ownership.
- Platform licensing review, hosting region, full operating budget, incident owner and tested recovery targets.
- Clean artwork, model rights and acceptance of the two 3D garment pilots.

Next, prove the one-product commerce slice in a test environment: server-priced cart, stock policy, sandbox payment, authenticated raw-body webhook ingestion, replay-safe order transition, customer history and refund. Production payment or deployment work remains a later release decision supported by that evidence.

## Verified milestone evidence ? 31 October 2026

- Both workspaces pass TypeScript checks and optimized builds. The native admin bundle emits an upstream size warning; it is separate from the customer storefront.
- 42 tests pass across repository safety (4), commerce environment isolation (35) and storefront input/money handling (3).
- The connected API test verifies 13 products, 65 variants, server-calculated sample totals, distinct customer carts, rejection of another customer's order-line mutation and absence of payment methods. Run it with `npm run test:commerce` while the local API is running.
- Repeated seeding creates zero additional products/variants and preserves existing SKU prices/stock. Authenticated admin checks confirm 26 unique artwork assets with no duplicates.
- A fresh native Dashboard login succeeds; both catalog pages show all 13 original product names and their thumbnails, with no detected runtime exceptions, failed requests or broken images.
- Real-browser checks cover both realm presentations, product/front-back controls and bag add/update/remove. Twelve responsive cases at desktop/tablet/mobile widths have no detected horizontal overflow or broken images. The customer session cookie is HttpOnly and unavailable to page JavaScript.
- All 156 original source hashes still match. Git ignores generated media copies, local credentials, database state and application build output.
- Locked installation consistency was checked with `npm ci --dry-run --ignore-scripts`; the GitHub workflow is configured but has not run remotely.
- The current dependency audit has no high/critical findings; 14 moderate upstream findings remain. See the [security baseline](./security-baseline.md).

These checks validate the implemented local slice. They do not claim live checkout, finished 3D assets, production authentication, complete operational analytics or disaster recovery.
