# Development security baseline

Checked 31 October 2026; dependency review updated 27 December 2026. This is a local development foundation, not a production security assessment.

## Implemented boundaries

- Commerce API/worker, schema initialization and seeding require local development configuration; production and metadata-only runtime startup are rejected.
- Database tools and commerce enforce `ad_dev@127.0.0.1:55432/angels_demons`. URL query/fragment overrides, alternate hosts/users/databases and malformed credential-bearing input are rejected with sanitized errors.
- Random local credentials are generated in ignored environment files. No default password is committed. PostgreSQL uses SCRAM authentication and an isolated ignored data directory.
- Storefront cart sessions use host-only, HttpOnly, SameSite cookies; private commerce requests are uncached. Fixed Server Actions validate inputs; Vendure authorizes order-line ownership and calculates totals.
- Only the local payment simulator and test shipping method are installed. Real gateways and carriers are absent. Order/stock locks, idempotency records and fresh refund-cap checks protect the simulated financial flow.
- Customer registration, mandatory verification, recovery and account management are implemented. Successful password recovery revokes prior sessions synchronously before issuing the new session. Workforce MFA remains a production release gate.
- Verification/reset messages are written after commit to an ignored private outbox, readable only through the SuperAdmin API. External email delivery still requires a provider.
- Local API limits bound request size, query complexity, authentication batching and per-process request/authentication rates. These are developer safeguards, not a distributed production rate-limiting service.
- After Hours community (development only): membership follows the first paid order; member text is plain text only (no links, emails or phone numbers); uploads are JPEG/PNG/WebP by their bytes, re-encoded to WebP so EXIF and GPS are dropped, held for staff approval and served only to active members with `nosniff` and a sandbox CSP; every staff action is authorised by a custom permission and written to an audit log. Per-member limits are in memory and per process. See [after-hours-api.md](./after-hours-api.md).

## Dependency review

The initial install reported high/critical findings. The audit of 27 December 2026 reports **zero high, zero critical and 8 moderate findings**, including parent-package rollups rather than 8 independently exploitable bugs. Registry results can change; rerun `npm audit` when changing dependencies.

Applied changes:

- Updated `concurrently` to 9.2.5 to remove the vulnerable `shell-quote` dependency.
- Removed unused Vendure CLI and email plugin dependencies. The email plugin is not required for this catalog/cart milestone and brought unused Nodemailer/template dependencies.
- Pinned `@graphql-tools/utils` 12.1.0 through an override, including the Nest dependency path. Scoped overrides select `graphql-scalars` 2.0.1 and `csv-parse` 7.0.3 for Vendure. Review these exceptions on Vendure upgrades and remove them when upstream dependency ranges include the fixes.
- Fixed the advisories published by 27 December 2026 (2 critical, 6 high). `vite` 7.3.8, `cross-spawn` 7.1.2 and `http-proxy-middleware` 3.0.11 are updates inside the existing ranges. The others need scoped overrides, because their parents ask for older versions:
  - `ws` 8.23.4 and `es-toolkit` 1.54.0 for `@nestjs/graphql` 14.0.3. Vendure 3.8.1 accepts only the 14.0 line; from 14.2.2 on, `@nestjs/graphql` brings fixed versions itself.
  - `node-gyp` 13.2.0 for `re2` 1.23.3. It replaces `tar` 7 with `tar` 8, the first line with the fixes. `node-gyp` runs only when the prebuilt `re2` file cannot be downloaded during installation, and then needs Node 24.15 or later.

  The overrides name the exact parent versions, so they stop applying when a parent is upgraded: run `npm audit` again then.

The selected patches preserve the APIs used by this application; types, schema generation, builds and connected catalog/cart tests were rerun after the changes. A dependency downgrade suggested by npm was not applied.

Remaining moderate findings involve upstream glob/minimatch build/migration tooling and optional `re2` support, with transitive parent rollups. This platform uses PostgreSQL, not the SQLite regex path. Do not expose development endpoints or accept untrusted filesystem glob inputs. These are unresolved upstream findings, not a security waiver: re-evaluate actual reachability, patched parents and native compatibility before deployment. Avoid blanket major overrides that change matching/compiler behavior without tests.

## Next security milestones

**Human moderation of After Hours is a launch gate** (every image is pre-moderated and threads are checked after posting, with no automated screening, virus scanning or retention policy yet; images live in a local folder). Production workforce MFA/recovery, external transactional email, shared rate limiting, production CSP/HTTPS/session configuration, signed gateway webhook inbox/outbox, external-payment stock holds/reconciliation, live carrier integration, protected audit retention, independent backups and restore exercises are still required. The local customer/return/refund permissions and simulator protections are implemented and tested; they do not substitute for validating real providers. See the architecture report (`eed/architecture-report/index.html`, local-only archive) and [current E2E runbook](./e2e.md). Production remains blocked until those controls and commercial policies are implemented and reviewed.

The revamp added further launch gates that belong beside these: closing the account pre-hijack hole on the server (not only in the storefront), moving the in-process rate limiters to a shared store, deliberately replacing the development-only startup block, staffed human moderation and an age rule before the community opens, an enforced Content Security Policy, analytics only with consent, and turning on `SITE_INDEXING` only at launch. [docs/revamp/release-gates.md](../revamp/release-gates.md) is the single checklist for all of them, cross-checked against this baseline and the launch gates in [checkout-api.md](./checkout-api.md).

Relevant advisories: [GraphQL Tools prototype pollution](https://github.com/advisories/GHSA-c4qx-w738-7hr3), [GraphQL scalar ReDoS](https://github.com/advisories/GHSA-x8rm-f576-gq67), [shell-quote parsing](https://github.com/advisories/GHSA-395f-4hp3-45gv), [Vite development server](https://github.com/advisories/GHSA-p4f5-76q4-ffq7), [cross-spawn on Windows](https://github.com/advisories/GHSA-ghv9-86vm-4v8m), [http-proxy-middleware crash](https://github.com/advisories/GHSA-hvp5-3mrg-q5hg), [ws memory use](https://github.com/advisories/GHSA-37g9-w4hg-h9qr), [es-toolkit template](https://github.com/advisories/GHSA-mc5p-3gj7-h877), [node-tar](https://github.com/advisories/GHSA-7c32-79xj-j3jp).
