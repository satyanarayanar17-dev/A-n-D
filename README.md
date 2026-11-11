# Angels & Demons platform

The living wardrobe with a working local end-to-end commerce platform. The original artwork and design studies remain preserved; new application code lives in separate workspaces. See the [interactive wardrobe and Blender runbook](./docs/development/interactive-wardrobe.md) and the [commerce implementation and test walkthrough](./docs/development/e2e.md).

## Repository map

| Directory | Responsibility |
| --- | --- |
| [apps/storefront](./apps/storefront/) | Next.js / React storefront and server-side commerce client |
| [apps/commerce](./apps/commerce/) | Vendure API, worker, React Dashboard and development catalog seed |
| [packages/catalog](./packages/catalog/) | Shared approved artwork metadata; not an authority for prices or stock |
| [tools](./tools/) | Development setup, source verification and tests |
| [docs/development](./docs/development/) | Implementation status, local runbook and remaining release gates |
| [assets/3d](./assets/3d/) | Editable Blender masters, textures and render QA for the garment models |
| `eed/` | **Local-only archive, ignored by git.** Design reviews, concept images, reference videos, the architecture report and historical validation records, kept out of the codebase. See `eed/README.md` |
| [dist](./dist/) | Preserved original source and assets — **never clean this directory as build output** |

## Local development

Use Node.js 24, npm 11 and PostgreSQL 17 command-line tools (`initdb`, `pg_ctl`, `psql`, `createdb`) on PATH. On Windows use `npm.cmd` when PowerShell blocks `npm.ps1`; changing system execution policy is unnecessary. Alternatively set `PG_BIN` to your PostgreSQL binary directory.

```sh
npm ci
npm run setup:local
npm run db:start
npm run schema:init
npm run seed
npm run build
npm run dev
```

The setup preserves existing environment files and creates random local secrets only when missing. PostgreSQL uses an isolated ignored data directory on port 55432; the helper does not modify other databases. Local credentials are in [apps/commerce/.env](./apps/commerce/.env) after setup and must never be committed or shared.

| Service | Address |
| --- | --- |
| Storefront | http://127.0.0.1:3000 |
| Shop API | http://127.0.0.1:3001/shop-api |
| Admin API | http://127.0.0.1:3001/admin-api |
| Staff Dashboard | http://127.0.0.1:3002/dashboard |
| Operations overview | http://127.0.0.1:3002/dashboard/operations |

Stop the application terminal with Ctrl+C; stop its isolated PostgreSQL with `npm run db:stop`. An idle/stopped service will not respond to its browser URL. Restart using the commands above; no cloud deployment has been made.

## Validation

```sh
npm run verify:source
npm run typecheck
npm test
npm run build
```

With local services running, use `npm run test:commerce` for catalog/cart checks and `npm run test:e2e` for the full browser/API journey. Run `npm run typecheck:dashboard` after a build to check the operations extension against its generated schema. See the [security baseline](./docs/development/security-baseline.md) for dependency review and production blockers.

## Development status

Development was approved on 31 October 2026. The local journey now includes customer verification/login/recovery, profiles/addresses, catalog and cart, checkout, local payment simulation, owned order history, manual delivery tracking, return review, refunds and operations reporting. **Prices, inventory, shipping and transactions are development fixtures; no real funds, emails or carrier bookings occur.**

The durable PostgreSQL-backed job queue is used for the initial local slice; Redis/BullMQ deployment remains an infrastructure milestone. The current native admin login is local bootstrap access, not the proposed production MFA integration. Production startup must remain blocked until those release gates are implemented.

For existing databases run `npm run db:migrate` before starting the updated app; do not rerun empty-database initialization. See the [current E2E runbook](./docs/development/e2e.md), architecture report (`eed/architecture-report/index.html`, local-only archive) and [interactive wardrobe runbook](./docs/development/interactive-wardrobe.md). Live provider integration, workforce MFA, production hosting/backup/security controls and approval against physical garment samples remain release gates. Vendure licensing and distribution/commercial terms also need resolution before production handoff.
