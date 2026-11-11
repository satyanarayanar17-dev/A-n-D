# Storefront

Next.js App Router storefront for the approved **living wardrobe** direction. The connected local platform includes both realms, all 13 original designs, product details, a persistent bag, verified customer accounts, profile/address management, checkout, owned order history, fulfillment tracking and return requests.

Payments, delivery and refunds are explicitly **local simulations**. No real payment gateway, carrier or external email service is contacted.

## Run locally

From the repository root, follow the root setup instructions to prepare PostgreSQL, initialize commerce and seed the sample catalog. Then:

```sh
npm run dev:storefront
```

The storefront listens on `http://127.0.0.1:3000`. Its server calls `COMMERCE_API_URL`, defaulting to `http://127.0.0.1:3001/shop-api`. This variable is private server configuration, never a `NEXT_PUBLIC_` variable. The original artwork and local font licenses are copied into `public/legacy` by the root asset synchronization script.

## Boundaries

- Published product records, names, descriptions, prices, sizes, stock and cart totals come from Vendure. A product must be enabled, exposed through the Shop API and assigned the `angels` or `demons` realm to appear in the wardrobe. Newly created product slugs work without a source-code edit.
- The original 13 designs retain their approved front/back artwork through the original ID or `legacyId`; that mapping does not override current admin copy or availability. New designs use validated custom image fields or native featured/uploaded asset previews. Missing media is labelled honestly. The shared static catalog is used as a read-only browsing fallback only when commerce cannot be reached.
- The local wardrobe requests pages of 100 products up to a bounded 1,000-record preview limit, with a visible notice if the store has more records. Larger catalogs should use customer-facing collection pagination/search before production.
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
- The local checkout saves shipping and billing addresses, chooses a server-quoted delivery method, and invokes the transaction-protected local payment workflow. The server owns prices and totals; no card fields are collected.
- A nonsecret UUID retry key, chosen outcome and declined result are saved per order in browser sessionStorage. Network retries reuse the attempt; an explicit action after a confirmed decline starts a new key. Authentication tokens are never placed in browser storage.
- The order page separates fulfillment state, simulated payment/refund totals and return-request status. Requesting a return does not create a refund. Only safe payment fields are queried; processor metadata is excluded.
- The preview is marked `noindex`; sample prices and stock are disclosed. Production identity/MFA, real gateways/carriers/mail, approved tax/returns policies and operational hardening still require production setup and acceptance.

## Verify

```sh
npm run typecheck --workspace @angels-demons/storefront
npm run test --workspace @angels-demons/storefront
npm run build --workspace @angels-demons/storefront
```

Tests exercise quantity/identifier validation, currency minor units, password byte limits and address/email input. Root browser acceptance covers the connected customer and administrator journeys. Review both realms, account forms, checkout and order pages at desktop, tablet and 320–390px mobile widths.

The production build does not require a running commerce service. The local design contract is recorded in [brand-spec.md](./brand-spec.md).
