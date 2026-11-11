# Instinct storefront — implementation and validation

Final customer direction, 1 November 2026. Local preview: <http://127.0.0.1:3002/>. Development preview: <http://127.0.0.1:3000/>.

## Delivered behaviour

| Requirement | Implemented result and evidence |
| --- | --- |
| Clearer brand journey | Home now has campaign → manifesto → living wardrobe → one artwork chapter → collection invitation. The complete catalogue lives at `/collections`; no duplicated product grid appears on home. |
| Flowing realm change | The real main-section views blend along an irregular spreading boundary with image-coloured particles. Angels returns more gently. Both directions were inspected in normal-motion production captures. |
| Live wardrobe exchange | Visible 3D viewers bypass section capture. The departing and arriving meshes move on the persistent rail; the opposite active garment is prepared in advance. Browser tests retain the same canvas and verify that the real main section stays visible. |
| Clean controls | Boxed card controls, product tabs, size controls and rail arrows were flattened. Customer fields use underlines with readable theme surfaces and keyboard focus treatment. |
| Search placement | Search is absent from home. Product and collection navigation open a top search panel with focus, Escape dismissal and a native GET submission. The inline collection search field is removed. |
| Remove visual testing clutter | The global testing banner, shopping-path test notes and pause button are removed. Legacy saved pause values cannot freeze model entrances. Actual checkout payment simulation remains clearly disclosed. |
| Account experience | Separate Sign in/Create account views, draft retention, password visibility, keyboard tabs, recovery and verification links; native mode links also work without JavaScript. |
| Useful navigation/footer | Centred sculptural switch, Shop/Our story, Account/Bag, mobile menu, real catalogue/category/account/help links and icon attribution. |
| Commerce compatibility | Existing secure server actions and Vendure data remain authoritative. Stock, variants, prices, bag, checkout, accounts, addresses and orders remain functional. Products without models remain supported. |

## Completed checks

- **39 browser/API E2E scenarios passed** in the final full run, including registration, recovery, profile/address changes, purchase decline/retry, fulfillment, returns, refunds, stock concurrency, staff permissions, catalogue publication, keyboard/touch, history and the revised theme flows.
- **75 unit tests passed:** 4 tooling, 43 commerce, 26 storefront and 2 operations-model tests. Final log: `.local/instinct-unit-results.log`.
- **Workspace and E2E type checking passed.** Final log: `.local/instinct-typecheck.log`.
- **Full workspace production build passed**, followed by a final successful optimized storefront build after the interface refinements.
- **64 normal-motion production page checks passed:** both realms at 320, 390, 768 and 1440px. The matrix includes home, collection, both account modes, product, bag, the anonymous checkout entry and help. All had zero horizontal overflow, centred realm controls and no broken images or uncaught browser errors.
- **21 internal navigation destinations returned successfully.** Product/collection top search was checked at every width. Home contained no Search control, test banner or pause button.
- Both directions of the section blend and the live garment exchange were captured at 390 and 1440px and inspected. Four-mode product interaction, magnification, native vertical scrolling and persistent canvas state remained intact.
- Normal-motion WebGL failure, context loss, scrolling/resize interruptions, reduced motion, delayed routes and rapid reversal retained usable controls and form drafts. A legacy saved pause preference was included in the garment handover coverage.
- **Controlled commerce-offline browsing passed** for all 13 original designs, rail navigation, all four product modes, unavailable purchasing and the separate collection. The local API was restored afterward.
- **156 protected original source files verified unchanged.** All 13 animated self-contained GLBs and 65 rendered views passed asset verification. Triangle counts remain 20,604–22,796; none exceeds 30,000.
- Additional optimized-preview UI sign-in, secure HttpOnly cart persistence and checkout draft/theme checks passed. The isolated test bag was emptied afterward.

## Evidence and reproduction

`design-review/instinct-rebuild/final/review.json` records the page matrix, destinations and screenshots. `mobile-contact.jpg` and `desktop-contact.jpg` show representative compositions. `flow-to-*.png`, `garment-exchange-to-*.png` and `search-*.png` record the specific interactions. Intermediate exchange images deliberately show departing and arriving meshes in motion.

```powershell
npm.cmd run typecheck
npm.cmd test
npm.cmd run verify:source
npm.cmd run verify:3d
npx.cmd playwright test
node tools/check-instinct-preview.mjs
```

For the offline check, stop only the identified local API, run `npm.cmd run test:wardrobe:offline`, then restore the API. The helper refuses to run while commerce responds.

Editable garment masters remain in `assets/3d/masters/`; Texture studios in `assets/3d/texture-studies/`; sculptures in `assets/3d/realm-icons/`; browser exports in `apps/storefront/public/media/`. See [the runbook](interactive-wardrobe.md) for asset generation and service startup.

The implementation uses the design-craft cinematic site-building and web-design-engineer workflows, the existing approved campaign/artwork, GSAP, Three.js and temporary browser-local section captures. Solar icons by 480 Design are attributed under CC BY 4.0. Native scrolling is retained. No public deployment, paid assets, commerce schema migration or new payment integration was performed.


## Mouse-follow rotation update

Desktop mouse movement now rotates both the standalone 3D product and the expanded home garment without holding a button. Leaving/re-entering preserves the current angle, and hovering never takes keyboard focus. The desktop home viewer accounts for the adjacent purchase controls when calculating turn sensitivity. Touch dragging, native vertical scrolling, keyboard turns, the four view modes and model fallback remain available. The visible hint and cursor match the input method.

The four product-view E2E scenarios, including the new no-press/re-entry scenario, passed after this change. The related home and responsive wardrobe checks also passed, and the optimized storefront build/type checks passed.
