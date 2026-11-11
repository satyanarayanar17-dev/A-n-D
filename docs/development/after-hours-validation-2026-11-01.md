# After Hours implementation — validation record

Completed 1 November 2026. Local optimized preview: <http://127.0.0.1:3002/>. Development preview: <http://127.0.0.1:3000/>. Commerce was restored after the controlled offline test; both previews and the API health endpoint returned HTTP 200.

## Implemented scope

- Campaign-led Angels and Demons homepages using two generated photographic assets and the approved garment artwork as references.
- Refined typography, current-realm collection filtering/sorting, continuous curved rail, product focus and standalone product pages.
- Exactly **3D / Front / Back / Texture**. Direct unbounded drag and keyboard turns in 3D; no rotation slider. Still modes retain the mounted, paused canvas.
- One genuine Blender realm sculpture in the shared header, animated switching, remembered per-realm inspection/rail state and Back/Forward support.
- Restrained ongoing flakes/sparks, distant 3D flecks and ambient light, with reduced-motion support and a persistent pause control.
- Bag, checkout, account, recovery, profile, addresses and orders styled consistently. Checkout theme changes preserve drafts, DOM identity, validation, order totals and in-flight requests.
- Staff functionality, commerce schema and payment integration unchanged. All transactions remain local simulations.

## Automated checks

| Check | Result |
| --- | --- |
| `npm.cmd run verify:source` | Passed: all 156 protected original files unchanged. |
| `npm.cmd run verify:3d` | Passed: 13 self-contained animated garments and 65 rendered views; all under 30,000 triangles. |
| `npm.cmd run typecheck` | Passed: commerce, storefront and E2E TypeScript. |
| `npm.cmd test` | Passed: 75 unit tests across tooling, commerce, storefront and operations models. |
| `npm.cmd run build` | Passed: commerce/dashboard and optimized Next.js storefront. Existing dashboard bundle-size advisory remains non-blocking. |
| `npm.cmd run test:e2e` | Passed: all 29 tests in one run. |
| `node tools/review-garments-browser.mjs` | Passed: all 13 GLBs loaded; all 26 explicit Front/Back views captured; no browser errors. |
| `npm.cmd run test:wardrobe:offline` | Passed with verified local API stopped: both realms, all 13 originals, rail navigation, four viewing modes and honest unavailable purchasing. API restarted afterward. |

Browser coverage includes 320, 390, 768 and 1440px widths; keyboard and touch; native vertical scrolling; repeated full model turns; static views; WebGL/model failures; context loss and recovery; rapid realm changes; focus restoration; URL history; collection sort/scroll retention; mixed commerce fixtures; publication updates; signup/recovery/profile/address journeys; payment decline/retry and idempotency; stock races; delivery, returns and bounded refunds.

The checkout test also samples input/summary text contrast during normal-motion theme changes, requiring at least 4.5:1, and switches the theme while an address request is held pending to verify that no duplicate submission or draft reset occurs.

## Visual review and production smoke

- Separate normal-motion captures cover both campaign homepages, desktop collections, product focus and Texture. No uncaught browser errors were observed.
- Customer-page review checked 40 combinations of account/recovery/reset/verification/cart, both realms and four viewport widths, without horizontal overflow or broken images.
- Both 13-garment Front/Back contact sheets were inspected. Silhouettes, sleeves and hems are framed; front prints are oriented correctly and back imagery matches the designs. Fine back branding is small at contact-sheet scale.
- The optimized production server at port 3002 was checked for theme switching, 3D focus, size selection, add/remove bag, draft preservation and all four viewport widths. These checks passed with no browser errors; production screenshots were inspected for CSS ordering differences.

Evidence:

- `design-review/after-hours-implementation/`: home, collection, product and production captures.
- `design-review/after-hours-account-*.png` and `after-hours-checkout-*.png`: customer-page captures.
- `.local/garment-browser-review/angels-browser.jpg` and `demons-browser.jpg`: 26-view contact sheets.
- `.local/offline-wardrobe.png`: controlled offline capture.

## Assets and practical limits

Editable garment sources remain in `assets/3d/masters/`. New editable realm icons are in `assets/3d/realm-icons/`; web models/posters are in `apps/storefront/public/media/realm/`. Campaign masters and exact built-in image-generation prompts are in `assets/campaign/`; the two WebP exports are approximately 203KB and 178KB.

Generated campaign photography is illustrative. Garment fit and fabric are design visualizations, not verified manufactured specifications. The original print assets remain untouched. No public deployment, paid assets or live payment integration was performed.
