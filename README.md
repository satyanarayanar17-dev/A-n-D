# Angels & Demons platform

Clothing made in Angel and Demon pairs: two expressions of one person. A Next.js storefront (choose a side, the two worlds, a shop, drops, product stories, guest-first checkout, order tracking and the information pages) on a Vendure commerce backend, inside a live 3D building: an entrance hall and two boutiques that stay open behind every page. The original artwork and design studies remain preserved; application code lives in separate workspaces.

**This is a development build.** Payments go to a mock Razorpay gateway, email goes to a private local outbox, prices and stock are fixtures, and the site asks search engines to stay away. What must be true before a public launch is listed in [docs/revamp/release-gates.md](./docs/revamp/release-gates.md).

Start with the [revamp plan and spec traceability](./docs/revamp/revamp-plan.md), the [end-to-end tests and local environment](./docs/development/e2e.md), the [checkout and payments API](./docs/development/checkout-api.md) and [the design of the 3D house](./docs/house/design.md).

## Repository map

| Directory | Responsibility |
| --- | --- |
| [apps/storefront](./apps/storefront/) | Next.js 16 / React storefront and its server-side commerce client |
| [apps/commerce](./apps/commerce/) | Vendure API, worker, React Dashboard, Razorpay / mail / marketing plugins and the development catalogue seed |
| [packages/catalog](./packages/catalog/) | Shared approved artwork metadata and the pairs, drops and display-name overlay; not an authority for prices or stock |
| [tools](./tools/) | Development setup, the mock Razorpay gateway, source verification, brand and lookbook asset scripts, and tests |
| [tests/e2e](./tests/e2e/) | Playwright browser and API specs, including the responsive, accessibility and page-weight suites |
| [docs/house](./docs/house/) | The 3D house: the idea, how the rooms and shirts are made, where the code is |
| [docs/development](./docs/development/) | Local runbooks: end-to-end tests, checkout API, security baseline |
| [docs/revamp](./docs/revamp/) | The revamp plan, backend design, release gates, QA findings and lookbook stand-in notes |
| [assets/3d](./assets/3d/) | Editable Blender masters, textures and render QA: the rooms and the emblem (`house/`) and the earlier garment models |
| `eed/` | **Local-only archive, ignored by git.** Design reviews, concept images, reference videos, the architecture report and historical validation records, kept out of the codebase. See `eed/README.md` |
| [dist](./dist/) | Preserved original source and assets — **never clean this directory as build output** |

## The site

| Route | What it is |
| --- | --- |
| `/` | **Choose Your Side**: the entrance hall with its two doors, always shown; a remembered side is only a quiet "Continue as" shortcut |
| `/angels`, `/demons` | The two boutiques: statement, qualities, the wardrobe wall, the drops and a door to the other side |
| `/shop` | Shop All (13 pieces); `?side=angels` or `?side=demons`, `drop`, `q` and `sort` filter it. `/collections` redirects here |
| `/drops`, `/drops/[slug]` | The four drops and the pairs in each |
| `/products/[slug]` | The fitting alcove: the shirt in 3D with four views, its story, size and buy box, and THE OTHER SIDE of its pair |
| `/cart`, `/checkout`, `/order/[code]`, `/track` | The bag, guest-first checkout (no account needed), the order confirmation and order lookup |
| `/lookbook`, `/our-story`, `/the-system` | Editorial pages (the lookbook uses temporary stand-in images, clearly tagged) |
| `/help`, `/help/faqs`, `/help/size-guide`, `/help/shipping`, `/help/returns`, `/privacy`, `/terms`, `/credits` | Information and legal pages; every unconfirmed number or clause is a visible "to be confirmed" placeholder |
| `/account`, `/account/forgot`, `/account/reset-password`, `/account/verify`, `/account/orders/[code]` | Customer account, recovery, verification and order history |
| `/robots.txt`, `/sitemap.xml` | Discoverability: not indexable unless `SITE_INDEXING=on` (see [apps/storefront](./apps/storefront/README.md)) |

After Hours (`/after-hours`, the members' community) arrives in its own phase and is not linked until it exists.

## Local development

Use Node.js 24, npm 11 and PostgreSQL 17 command-line tools (`initdb`, `pg_ctl`, `psql`, `createdb`) on PATH. On Windows use `npm.cmd` when PowerShell blocks `npm.ps1`; changing system execution policy is unnecessary. Alternatively set `PG_BIN` to your PostgreSQL binary directory.

```sh
npm ci
npm run setup:local
npm run db:start
npm run schema:init      # an empty database; use npm run db:migrate for an existing one
npm run seed
npm run build
npm run dev
```

`npm run dev` starts five processes together: the **storefront**, the commerce **api**, the **worker**, the staff **admin** dashboard and the **mock** Razorpay gateway. Each also runs alone: `npm run dev:storefront`, `dev:api`, `dev:worker`, `dev:admin` and `dev:mock`. The worker must run for email, payment reconciliation and search indexing.

The setup preserves existing environment files, appends any new keys and creates random local secrets only when missing. PostgreSQL uses an isolated ignored data directory on port 55432; the helper does not modify other databases. Local credentials are in [apps/commerce/.env](./apps/commerce/.env) after setup and must never be committed or shared.

| Service | Address |
| --- | --- |
| Storefront | http://127.0.0.1:3000 |
| Shop API | http://127.0.0.1:3001/shop-api |
| Admin API | http://127.0.0.1:3001/admin-api |
| Staff Dashboard | http://127.0.0.1:3002/dashboard |
| Operations overview | http://127.0.0.1:3002/dashboard/operations |
| Mock Razorpay gateway | http://127.0.0.1:3003 |

**Payments (`PAYMENT_MODE`).** Set in `apps/commerce/.env`; `setup:local` writes `razorpay-mock`. `razorpay-mock` uses the local mock gateway, `razorpay-test` uses Razorpay's test mode with your own `rzp_test_` keys (webhooks then need a public tunnel), and `simulator` uses the local simulator only. `rzp_live_` keys are refused in every mode. After changing the mode run `npm run seed`. See the [checkout API contract](./docs/development/checkout-api.md#2-modes-and-environment).

**Email** goes to a private outbox readable only by the SuperAdmin (Operations, then "Show test messages"); no external mail is sent. **Search engines:** the site is `noindex` and `robots.txt` disallows everything unless `SITE_INDEXING=on` is set for the storefront.

Stop the application terminal with Ctrl+C; stop its isolated PostgreSQL with `npm run db:stop`. An idle or stopped service will not respond to its browser URL. Restart using the commands above; no cloud deployment has been made.

## Validation

```sh
npm run verify:source
npm run typecheck
npm test
npm run build
npm run content:tbc      # every fact the pages still show as "to be confirmed"
```

With the local services running, use `npm run test:commerce` for catalogue and cart checks and `npm run test:e2e` for the full browser and API suite (`npm run test:e2e:api` for the API-only specs). The suite, its projects (desktop plus a 390 / 768 / 1440 responsive matrix), the accessibility and page-weight checks and the shared-stack rules are in [docs/development/e2e.md](./docs/development/e2e.md). Run `npm run typecheck:dashboard` after a build to check the operations extension against its generated schema. See the [security baseline](./docs/development/security-baseline.md) for dependency review and production blockers.

## Development status

The revamp is built phase by phase on top of the local commerce platform: the brand mark, Choose Your Side and the two worlds, Shop All, drops and product stories, guest checkout with a Razorpay mock gateway, confirmation mail and tracking, newsletter and drop-notification signup, and the information pages. Customer accounts (verification, login, recovery, profiles, addresses and owned order history), manual delivery tracking, return review, refunds and operations reporting remain as before. **Prices, inventory, shipping and transactions are development fixtures; no real funds, emails or carrier bookings occur.** Hardening (accessibility, responsive and page-weight checks, the discoverability switch) is described in the revamp docs; **production stays blocked by design** until every gate in [docs/revamp/release-gates.md](./docs/revamp/release-gates.md) is closed.

The durable PostgreSQL-backed job queue is used for the local slice; Redis/BullMQ deployment remains an infrastructure milestone. The native admin login is local bootstrap access, not the production MFA integration.

For existing databases run `npm run db:migrate` before starting the updated app; do not rerun empty-database initialization. See the [E2E runbook](./docs/development/e2e.md), the architecture report (`eed/architecture-report/index.html`, local-only archive) and the [interactive wardrobe runbook](./docs/development/interactive-wardrobe.md). Live payment and email providers, workforce MFA, production hosting, backup and security controls, legal text, real photography and approval against physical garment samples are release gates. Vendure licensing and distribution terms also need resolution before production handoff.
