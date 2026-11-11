# Eclipse storefront validation

Implemented on 1 November 2026 following the creative audit. The local optimized preview is available at <http://127.0.0.1:3002/>; development remains at port 3000. Commerce is running again after the controlled offline check. This is the existing local simulation store.

## Delivered interface

The single Blender realm sculpture occupies an independent centre column in the navbar. At viewport widths 320, 390, 768 and 1440px its measured horizontal centre is respectively 160, 195, 384 and 720px, in both realms. The narrow header uses the original AD mark, with bag and menu controls on the other side.

Eclipse uses a 280ms expanding light/shadow boundary and 440ms reveal. Its layer persists in the root layout while a destination product route loads. The next product confirms its realm before the reveal; the layer also has a bounded failure timeout. Rapid activation cancels obsolete transitions and preserves the latest requested realm. Checkout and account surfaces keep the effect in the margins and change readable foreground/background colours together.

The global atmosphere now has more legible flakes, sparks and moving light. The campaign has an opening headline reveal and a slow light pass. Pausing background motion pauses continuous effects while retaining feedback from a deliberate realm change. System reduced motion applies the final state directly.

The campaign, rail and selected-artwork story form one sequence before the complete collection. The rail is shorter, its height and garment hit areas share the same geometry, and garments clear their controls at every target width. Collection cards have an explicit Front/Back control on touch and desktop. The catalogue continues to come from commerce, including newly published products without 3D assets.

Product presentation retains exactly 3D, Front, Back and Texture. Browser lighting has a more directional key and rim. The mobile viewer is approximately 420–490px high. Its separate purchase dock uses the same guarded form and current variant price; it yields when the ordinary purchase button is visible. Texture supports magnification and horizontal exploration. Product view selection updates immediately, independently of the timing of Next's history subscription; URL changes and browser history restore the correct view.

Mobile checkout starts with a compact expandable order summary. Its authoritative contents remain mounted. Completed address entry becomes an editable disclosure. Account sign-in leads, registration opens in a disclosure, address summaries show recipient/street/city, and order/tracking records use a consistent visual hierarchy. The footer provides collection, account and bag links beside the signature and motion preference.

## Verification

| Check | Result |
| --- | --- |
| `npm.cmd test` | 75 passed: 4 tooling, 43 commerce, 26 storefront and 2 operations tests. |
| `npm.cmd run typecheck` | Passed across workspaces and E2E TypeScript. |
| `npm.cmd run build` | Commerce/dashboard and storefront production builds passed. The storefront was rebuilt after the final gallery-state fix. The existing dashboard chunk-size warning remains. |
| `npx.cmd playwright test` | 33 passed in one final run. |
| Final header/form-margin refinement | The 5 Eclipse and checkout browser checks passed again. Production smoke confirmed 44px mobile home-link targets, exact switch centring at all four widths, a settled Demons realm, a form-safe peripheral mask and commerce health 200. |
| Gallery early interaction regression | The legacy Texture-link → 3D → native touch-scroll check also passed three consecutive targeted runs after its state fix. |
| `npm.cmd run verify:source` | All 156 protected original source files verified unchanged. |
| `npm.cmd run verify:3d` | 13 animated GLBs, 65 views and no model above 30,000 triangles. |
| `node tools/blender/validate-renders.mjs` | 65 renders validated at their declared dimensions; 52 transparent garment views and 26 complete front/back frames passed. |
| `node tools/check-texture-studies.mjs` | All 13 updated 1920px Texture views loaded in the production browser, with editable source scenes present and no page errors. |
| `npm.cmd run test:wardrobe:offline` | Both realms, all 13 designs, rail navigation, all four modes, unavailable purchasing and no browser errors passed while the verified local API process was stopped. API health returned 200 after restart. |
| Production visual pass | Both realms at 320, 390, 768 and 1440px; exact header centring, no horizontal overflow and no uncaught page errors. Normal-motion transition recording and product/collection captures saved. |

The four added Eclipse browser checks cover true header centring and ambient pause, a delayed product route, compact mobile Texture/model/purchase behavior, and reversing a pending product navigation. Existing tests cover mounted checkout drafts, pending address submission, colour contrast during the switch, sorting/scroll position, keyboard focus, touch scrolling, model/media failure, context loss and browser history.

The full customer journey covers signup, verification, recovery, profile, saved addresses, checkout decline/retry, successful simulated payment, delivery, returns and refund records. It now creates and cleans up its own fixture product rather than consuming stock from the collection. Browsing tests select an available variant where the particular size is irrelevant; specific stock and final-unit race tests remain in place.

## Blender Texture delivery

Heaven Worn and Inner Fire were rendered and visually inspected first. The same close-up camera and raking-light workflow was then applied to the remaining eleven designs. All thirteen browser close-ups were inspected together in [the Texture contact sheet](../../assets/3d/review/texture-browser-contact.jpg). Lettering and artwork orientation remain consistent with the approved source.

Editable `.blend` studios and 1920px PNG sources are in [the Texture studies folder](../../assets/3d/texture-studies/README.md). Optimized `detail.webp` files are separate in the storefront media directory, with per-product resolution/source metadata in its manifest. The original garment masters, GLBs, source lettering and protected archive were not repainted or replaced. The raking-light studies remain illustrative fabric/fit visualizations.

`npm.cmd run assets:texture` reproduces these exports. The complete `assets:3d` command now includes the Texture-study step after standard garment exports. Tool syntax, rendered dimensions, alpha/full-garment framing and browser delivery were verified after rendering.

## Visual evidence

Current production evidence is prefixed `production-` in [the implementation capture folder](../../design-review/eclipse-implementation/). Other files there include development iterations and authenticated test-state captures.

- [Angels desktop](../../design-review/eclipse-implementation/production-home-angels-1440.png)
- [Demons mobile](../../design-review/eclipse-implementation/production-home-demons-390.png)
- [Mobile product and purchase dock](../../design-review/eclipse-implementation/production-product-demons-390.png)
- [Mobile product focus](../../design-review/eclipse-implementation/production-focus-angels-390.png)
- [Compact mobile checkout](../../design-review/eclipse-implementation/production-checkout-collapsed-390.png)
- [Normal-motion recording contact sheet](../../design-review/eclipse-implementation/eclipse-contact-sheet.png)
- [Production layout measurements and transition samples](../../design-review/eclipse-implementation/production-evidence.json)
- [Signed-in account](../../design-review/eclipse-implementation/signed-in-account-390.png)
- [Order records](../../design-review/eclipse-implementation/order-1440.png)

The contact sheet samples browser recording time; it is not a frame-rate benchmark. The populated checkout and order captures use explicit local fixture data, including long names and image fallbacks. They are not presented as real customer records or final catalogue photography.

The fresh production checkout capture uses the production `__Host-ad-cart` secure session scope. Its collapsed mobile summary measured 87px high and remained collapsed on the same checkout route after changing realms.

Testing used desktop Chrome and emulated touch viewports. Physical-phone performance, a complete screen-reader audit and full RTL/200% zoom coverage were not verified in this implementation pass. Garment fit and fabric remain illustrative; the existing payment, delivery and refund simulator disclosures remain visible.
