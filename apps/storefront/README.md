# Storefront

Next.js 16 App Router storefront for Angels & Demons: clothing made in Angel and Demon pairs. It is one live 3D building, designed in [docs/house/design.md](../../docs/house/design.md): the entrance hall where you **Choose Your Side**, the two boutiques with their wardrobe walls, and a fitting alcove for every piece. It also carries Shop All, drops, product stories and THE OTHER SIDE of each pair, a persistent bag, guest-first checkout, order confirmation and tracking, the editorial and information pages, and verified customer accounts with profile/address management, owned order history, fulfillment tracking and return requests.

Payments go to a **mock Razorpay gateway** (or Razorpay test mode, or the local simulator, per the commerce `PAYMENT_MODE`), email goes to a private local outbox, and delivery and refunds are manual local workflows. No real payment gateway, carrier or external email service is contacted.

## Run locally

From the repository root, follow the root setup instructions to prepare PostgreSQL, initialize commerce and seed the sample catalog. Then, with the API, worker and mock gateway running (`npm run dev` starts them all), the storefront alone is:

```sh
npm run dev:storefront
```

The storefront listens on `http://127.0.0.1:3000`. Its server calls `COMMERCE_API_URL`, defaulting to `http://127.0.0.1:3001/shop-api`. This variable is private server configuration, never a `NEXT_PUBLIC_` variable. The original artwork and local font licenses are copied into `public/legacy` by the root asset synchronization script.

Routes: `/` (Choose Your Side), `/angels`, `/demons`, `/shop`, `/drops`, `/drops/[slug]`, `/products/[slug]`, `/cart`, `/checkout`, `/order/[code]`, `/track`, `/lookbook`, `/our-story`, `/the-system`, `/help` with `/help/faqs`, `/help/size-guide`, `/help/shipping` and `/help/returns`, `/privacy`, `/terms`, `/credits`, `/account` with its `forgot`, `reset-password`, `verify` and `orders/[code]` pages, plus `/robots.txt` and `/sitemap.xml`. The old `/collections` URL redirects to `/shop`.

Environment (`apps/storefront/.env.example`):

| Variable | Meaning |
| --- | --- |
| `COMMERCE_API_URL` | Shop API endpoint (server only). Default `http://127.0.0.1:3001/shop-api` |
| `NEXT_PUBLIC_SITE_URL` | Public origin used for metadata and absolute sitemap URLs. Default `http://127.0.0.1:3000` |
| `SITE_INDEXING` | Discoverability switch. Unset (the default) or anything but `on`: every page is `noindex, nofollow` and `robots.txt` disallows everything. `on`: pages are indexable, `robots.txt` allows public pages, hides account, bag, checkout, order and tracking pages and announces `/sitemap.xml`. One helper (`src/lib/indexing.ts`) drives both, so they cannot disagree. Leave it off until launch ([release gates](../../docs/revamp/release-gates.md)) |
| `FORWARD_SECRET`, `TRUSTED_PROXY_HOPS` | Optional. Behind a trusted proxy, the signed real client address is forwarded to commerce so per-client limits work. Nothing is forwarded without both ([checkout API](../../docs/development/checkout-api.md#1-conventions)) |

## Boundaries

- Published product records, names, descriptions, prices, sizes, stock and cart totals come from Vendure. A product must be enabled, exposed through the Shop API and assigned the `angels` or `demons` realm to appear on its side's world and in Shop All. Newly created product slugs work without a source-code edit; their pair, drop and display name come from the overlay in `packages/catalog/pairs.json` when they have one.
- The original 13 designs retain their approved front/back artwork through the original ID or `legacyId`; that mapping does not override current admin copy or availability. New designs use validated custom image fields or native featured/uploaded asset previews. Missing media is labelled honestly. The shared static catalog is used as a read-only browsing fallback only when commerce cannot be reached.
- The shop and the worlds request pages of 100 products up to a bounded 1,000-record preview limit, with a visible notice if the store has more records. Larger catalogs should use customer-facing collection pagination/search before production.
- Dynamic media goes through one allowlist: original local asset paths, local storefront media, and loopback commerce asset URLs. Arbitrary remote, data, credential-bearing, traversal and private API URLs are rejected. A production CDN origin must be deliberately configured when production hosting is introduced.
- Server-rendered product pages and the bag are dynamic. All commerce fetches use `cache: 'no-store'`; customer responses must not be cached by a deployment proxy.
- Fixed Server Actions validate quantity and ID inputs and call only add, adjust or remove operations. There is no browser-controlled GraphQL proxy.
- Vendure authorizes ownership of the active order and its lines. A bearer session token is stored in a host-only, HttpOnly, SameSite=Lax cookie. It is never returned in component props, HTML, browser storage or client JavaScript.
- Production uses a Secure `__Host-` cookie and requires HTTPS. Local development uses an ordinary HttpOnly cookie on the loopback host. Use `next dev` for the HTTP local preview.
- Next.js validates Server Action origins. A future reverse proxy must retain the correct host/origin boundary; do not add a wildcard allowed-origin rule.
- A failed commerce connection leaves artwork readable and disables purchases. Existing bags display an unavailable state rather than a misleading empty bag.
- Registration and password reset messages go to the private administrator-only local outbox. Public responses never include verification/reset tokens. The one-time links use `/account/verify?token=…` and `/account/reset-password?token=…`.
- Password input is bounded by the backend policy: at least 12 characters and at most 72 UTF-8 bytes. Tests cover accented and emoji boundary cases rather than allowing silent bcrypt truncation.
- Customer account, checkout, order and return actions enforce an authenticated owner boundary. The storefront checks order ownership even though the backend independently enforces it. Profile/address mutations expose only fixed input fields.
- Checkout is guest-first: it asks for contact details, saves shipping and billing addresses, chooses a server-quoted delivery method and pays through the mode the commerce API reports (the labelled mock gateway panel, Razorpay test mode or the local simulator). The server owns prices and totals; no card fields are collected, and checkout and the confirmation use a minimal header and footer.
- A nonsecret UUID retry key, chosen outcome and declined result are saved per order in browser sessionStorage. Network retries reuse the attempt; an explicit action after a confirmed decline starts a new key. Authentication tokens are never placed in browser storage.
- The order confirmation and the account's order page separate fulfillment state, payment/refund totals (simulated or mock) and return-request status. Requesting a return does not create a refund. Only safe payment fields are queried; processor metadata is excluded.
- The site is `noindex` and `robots.txt` disallows everything unless `SITE_INDEXING=on` (see the environment table above); sample prices and stock are disclosed. Production identity/MFA, real gateways/carriers/mail, approved tax/returns policies and operational hardening still require production setup and acceptance.

## Verify

```sh
npm run typecheck --workspace @angels-demons/storefront
npm run test --workspace @angels-demons/storefront
npm run build --workspace @angels-demons/storefront
```

Unit tests (`tests/*.test.ts`) exercise quantity/identifier validation, currency minor units, password byte limits and address/email input, pair integrity and display names, shop filtering, the editorial and lookbook content, the copy-lint rules (no religious, devil-coded or horror wording and no discount language; invented numbers and legal clauses must go through `<Fact>`), design-token contrast, and the `SITE_INDEXING` switch with the sitemap list. Root browser acceptance (`npm run test:e2e`, see [docs/development/e2e.md](../../docs/development/e2e.md)) covers the connected journeys, the responsive matrix at 390, 768 and 1440 px, an axe accessibility pass, keyboard and reduced-motion checks and page-weight assertions. `npm run content:tbc` at the repository root lists every business fact the pages still show as "to be confirmed".

The production build does not require a running commerce service. The local design contract is recorded in [brand-spec.md](./brand-spec.md).
