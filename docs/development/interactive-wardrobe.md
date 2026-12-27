# Instinct storefront, interactive wardrobe and Blender assets

> **Historical.** The storefront described here was replaced on 27 December 2026 by the House of A&D, one 3D building behind every page. Read [the house design](../house/design.md) instead. The Blender masters and the models in `public/media/wardrobe` are kept, but the storefront no longer loads them.

Updated 1 November 2026 for the Instinct rebuild. The current validation record is Instinct storefront validation (`eed/docs/validation/instinct-validation-2026-11-01.md`, local-only archive). Earlier After Hours and Eclipse records describe historical releases.

The customer storefront now opens with the approved male-and-female campaign direction, one realm at a time. Angels uses warm ivory, stone and bronze; Demons uses near-black, wine and muted crimson. Cormorant Garamond 500 and a restrained italic accent form the display hierarchy; DM Sans carries controls, prices and forms. Vendure remains authoritative for published products, variants, prices, stock, accounts and orders. The staff dashboard is unchanged.

## Current customer experience

Home now has a deliberate sequence: active-realm campaign, a concise manifesto about the brand's duality, the physical wardrobe, one featured artwork chapter and an invitation to explore the collection. It contains no duplicate catalogue grid. The dedicated `/collections` page supports live catalogue search, dynamic style filtering and sorting. Existing `/?realm=...#collection` bookmarks lead there.

The rail retains continuous drag, touch swipe, horizontal trackpad, arrow-button and keyboard browsing. Up to seven garments appear on desktop and three on mobile. Selecting a garment moves the same model into focus while the canvas stays mounted; closing restores browsing position and focus.

Product focus and standalone `/products/[slug]` pages expose exactly four modes:

| Mode | Behaviour |
| --- | --- |
| **3D** | Default product view. Move the mouse horizontally over the canvas to turn the model without pressing; its angle stays when the pointer leaves. Touchscreens use horizontal swipes, and keyboard Left/Right still turns the focused model. Vertical touch movement remains native scrolling. |
| **Front** | Still front render, with original imagery as fallback. |
| **Back** | Still back render, disabled only when no back image exists. |
| **Texture** | Close-up fabric/print render with magnification, mouse-position exploration and horizontal touch panning; approved artwork detail is the fallback. Vertical scrolling remains native. |

There is no separate rotate slider or rotation option. The model canvas remains mounted and pauses while a still mode or the bag drawer is active. All modes keep the same product, price and selected size. If 3D cannot load, image browsing and purchasing remain usable. The fit and fabric remain design visualizations rather than manufactured measurements.

Home links such as `/?realm=demons&piece=demons-fire&view=3d&size=M` restore the product and selection. Standalone links such as `/products/angels-heaven?view=texture` remain supported. Legacy `view=artwork` links normalize to Texture. Invalid views default safely, and invalid products return to browsing. Browser Back/Forward restores product focus and selection.

A successful add retains the garment-to-bag confirmation and authoritative slide-out drawer. The full bag page remains available. Opening the drawer suspends product interaction; closing restores focus. The realm never filters items already in the bag.

## One animated realm switch

A single sculptural 3D control occupies an independent centre column in the shared header on home, collection, product, bag, checkout and account pages. Its centre matches the viewport centre at 320, 390, 768 and 1440px. Angels shows a bronze halo and folded feather; Demons shows tapered bronze horns. Mobile uses the AD mark at the left, the centred sculpture and bag/menu controls at the right, with touch targets of at least 44px.

The current transition blends the actual visible main section into the destination section along an uneven, spreading flow. Both the photograph and the typography change within the same layer. Small particles take their colours from those page images and travel along the moving boundary. There is no full-screen covering slide, concentric eclipse or black interval.

Three.js draws a pair of unlit section textures and an image-coloured point field. GSAP drives one continuous spread: 1.6 seconds entering Demons, 1.9 seconds returning to Angels, after preparing the destination. Demons uses a narrower, more disturbed boundary; Angels uses a broader, gentler blend. The centre sculpture and normal DOM navigation remain available.

`modern-screenshot` captures only the visible main-section area into temporary in-memory textures; it excludes offscreen catalogue sections and uses existing garment posters for canvas media. These captures are neither stored nor uploaded. The resolution is capped at 1200px width, textures are released at rest and after superseding requests, and the animation loop runs only during the event. Capture has a 1.4-second deadline. Unsupported WebGL, lost contexts or failed captures retain a short section fade and working controls. System reduced motion applies the finished state immediately. Scrolling, resizing, leaving the tab or changing to reduced motion settles the requested realm and restores the real section immediately.

Product navigation keeps the source section visible until the destination confirms its realm, with a bounded wait for a failed route. Rapid activation uses the latest requested realm. The real form DOM stays mounted underneath the short visual transition, preserving values, focus and pending commerce actions.

- **Home/collection:** update the current realm and its content. Collection query, filter and sort are retained; rail and inspected-product memories remain separate per realm.
- **Home product focus:** open the remembered published piece in the other realm while retaining the focused presentation.
- **Standalone product:** navigate to the remembered, still-published opposite-realm product, then the first available opposite product as fallback. An empty opposite collection leads to its collection state.
- **Checkout:** change the visual theme without navigating or remounting the form. Preserve draft fields, validation, step, delivery choice, order items, totals, secure session and pending requests. A theme switch never submits payment or invents a successful result.
- **Other customer pages:** inherit and update the same remembered appearance while retaining their existing actions and data.

The nonsecret `ad-realm` cookie stores visual preference. `ad-wardrobe-selection` local storage stores each realm's last inspected product; `ad-wardrobe-rail` separately remembers rail position so closing inspection does not move the rail. Storage failure does not block the store. Commerce authentication remains in the existing HttpOnly session cookie. The control uses native button/switch semantics, keyboard operation, focus indication and a concise live announcement. The global local-testing banner and footer pause button have been removed; actual payment-simulator disclosures remain at checkout.

## Live garment exchanges and background motion

When the wardrobe or a 3D product viewer is visible, realm switching uses the actual model scene instead of photographing the section. Garments turn and begin to travel over 320ms, then the outgoing meshes continue along the curved rail while the other realm's meshes enter from the opposite side. Incoming models settle over 800ms with a small centre-first stagger. The persistent wardrobe canvas stays mounted; its native hit areas wait until the handover settles. Posters receive a matching entrance if a model is unavailable.

The opposite realm's remembered active model is prepared after the current visible pieces. Departing models stay alive until their exit completes; the resting cache remains capped at nine, with temporary overlap during an exchange. Manual 360-degree rotation, four product views and the original focus choreography remain available.

Warm falling flakes accompany Angels; subdued rising sparks accompany Demons, with broad low-contrast lighting and fine grain. Quiet account and checkout surfaces keep particles near the margins. The garment's small background flecks use its existing render loop. The header sculpture renders on events; the global atmosphere uses CSS.

There is no pause button or saved pause preference in the current interface. Legacy `ad-ambient-motion` values are ignored, preventing an older paused setting from freezing an entrance halfway through. The device's reduced-motion preference still disables ambient animation and applies realm changes immediately. Offscreen/hidden model rendering pauses; unused GPU resources are released. Native vertical scrolling remains available.

## Customer layout and navigation

The mobile standalone viewer is approximately 420–490px high, with all four modes and the title appearing earlier. A separate fixed purchase dock provides the current server-supplied variant price and size action while the normal submit button is outside the viewport. It submits through the same guarded form and disappears when the normal action is visible. Its separate accessible label avoids confusing the two controls. Texture zoom stays within its existing mode.

Collection cards on `/collections` expose an unframed Front/Back text control on touch and desktop. Product view tabs, size choices, rail arrows and customer fields use flat controls and fine underlines instead of boxed borders. The home artwork chapter uses a published signature piece, with a live fallback; it does not define or limit the catalogue. More directional browser lighting reveals garment volume while existing approved artwork and Blender masters remain the source assets. The Texture views use new 1920px raking-light Blender studies, with editable studios and PNG sources in `assets/3d/texture-studies/` and separate WebP exports. Run `npm.cmd run assets:texture` to reproduce them; the complete `assets:3d` workflow includes this step.

Checkout has a compact, expandable mobile order summary; its authoritative contents stay mounted. Completed address forms remain editable disclosures. Account access now has a full-height campaign/form layout with separate Sign in and Create account tabs, keyboard navigation, native links, password visibility and clear recovery/verification paths. Both forms stay mounted while changing modes so drafts are retained. Signed-in profile, address and order actions still use the original secure server actions.

The header has Shop and Our story links, Account/Bag utilities, one independently centred sculpture and a mobile menu. Search is absent from home; collection and product pages open a borderless search panel directly below the navigation, with focus restoration and Escape dismissal. The former inline collection search field has been removed. The footer has Shop, Your account and Customer care groups, real help destinations and icon attribution. `/help` describes the actual preview's sizing, delivery, returns, payment simulator and local email behaviour; it does not invent production policies. Solar interface icons by 480 Design are used under CC BY 4.0, with attribution at `/help#credits` and `/media/icons/ATTRIBUTION.txt`.

The final creative direction is Instinct (`eed/docs/design/instinct-direction-2026-11-01.md`, local-only archive). Rendered evidence and the page matrix are under `eed/design-review/instinct-rebuild/final/`. The older design boards remain archival and link to the live preview.

## Run the local preview

From the repository root in PowerShell:

```powershell
npm.cmd run db:start
npm.cmd run dev
```

Open <http://127.0.0.1:3000/>. The API, worker and storefront can also be started independently with `dev:api`, `dev:worker` and `dev:storefront`. The existing local checkout, delivery and refund simulators remain clearly disclosed. This work does not add a live payment provider or deploy publicly.

The delivered optimized preview is also running at <http://127.0.0.1:3002/>. To start that preview again after a build, run from the repository root:

```powershell
Push-Location apps/storefront
node ../../node_modules/next/dist/bin/next start --hostname 127.0.0.1 --port 3002
Pop-Location
```

See the current validation record (`eed/docs/validation/instinct-validation-2026-11-01.md`, local-only archive) for checks performed on this implementation. Run `node tools/check-instinct-preview.mjs` for the normal-motion production visual pass.

## Campaign imagery and provenance

The campaign photographs were generated with the built-in image-generation tool from the approved After Hours boards and existing garment renders. They show illustrative adult models; product facts and purchase imagery remain separate authoritative catalogue assets.

| Asset | Location |
| --- | --- |
| Generated PNG masters | `eed/campaign/angels.png`, `eed/campaign/demons.png` |
| Exact prompts and reference paths | `eed/campaign/prompts.json` |
| Optimized web photographs | `apps/storefront/public/media/campaign/angels.webp`, `demons.webp` |
| Earlier concept boards and prompts | `eed/design-review/creative-directions-2026-11-01/` |

The campaign component and account layouts display only the active realm's photograph. Generated campaign prints and people are not replacements for the original garment artwork, specifications or customer endorsements.

## Editable garments and production

- `assets/3d/masters/`: editable Blender garments with geometry, materials, studio lights and camera.
- `assets/3d/textures/`: derived textures and original-image provenance.
- `tools/blender/`: repeatable texture, modelling, rendering and export pipeline.
- `apps/storefront/public/media/wardrobe/`: self-contained animated GLBs, five WebP views per garment and the export manifest.

The 13 original designs are garment visualizations based on supplied images, not sewing patterns or verified textile specifications. Texture preparation preserves the supplied artwork and fills transparent pixels with sampled fabric. Source images already contain lighting and folds; larger files cannot restore missing print detail. Source-limited textures are retained without artificial upscaling.

```powershell
# Rebuild every original garment.
npm.cmd run assets:3d
# Rebuild only the two pilots.
npm.cmd run assets:3d -- --ids angels-heaven demons-fire
```

The wrapper uses the installed Blender 5.2 executable on Windows; `BLENDER_BIN` can override its location. Defaults are 32 Cycles samples and 960 × 960 renders, with `--samples` and `--resolution` overrides. The protected archive under root `dist/` is read-only input and must never become generated build output.

Optional presentation metadata resolves through the original design ID or matching commerce slug. Newly published products do not need a 3D asset and are not constrained to the original 13 designs.

## Editable realm sculptures

The halo/feather and horn control uses real new Blender geometry, not the concept-board pixels.

- Editable sources: `assets/3d/realm-icons/angels.blend` and `demons.blend`.
- Self-contained browser models: `apps/storefront/public/media/realm/angels.glb` and `demons.glb`.
- Immediate transparent posters: `apps/storefront/public/media/realm/angels.png` and `demons.png`.
- Generator: `tools/blender/build-realm-icons.py`.
- Asset notes: [realm sculpture README](../../assets/3d/realm-icons/README.md).

```powershell
& 'C:/Program Files/Blender Foundation/Blender 5.2/blender.exe' --background --factory-startup --python 'tools/blender/build-realm-icons.py'
```

The GLBs contain portable metallic/roughness materials without external texture dependencies. The icon renderer uses a small studio reflection environment, a 72px render target capped at 1.5 pixel density, and event-driven turns. Poster fallback preserves a usable switch when WebGL or a model fails.

## Validation commands

Run the applicable checks after the local API, worker and storefront are available:

```powershell
npm.cmd run verify:source
npm.cmd run verify:3d
npm.cmd run typecheck
npm.cmd test
npm.cmd run build
npm.cmd run test:e2e
```

Focused new coverage can be run with:

```powershell
npx.cmd playwright test tests/e2e/product-four-views.spec.ts tests/e2e/realm-experience.spec.ts tests/e2e/after-hours-checkout.spec.ts --reporter=list
```

The four-view tests cover persistent canvas state, repeated full turns, all static modes, retained size selection, WebGL failure, legacy artwork links, native vertical touch scrolling and 320/390/768/1440px layouts. Realm tests cover keyboard input, remembered preference, rapid changes, preserved draft DOM/value, model fallback, mobile menu and background pause. Checkout coverage explicitly holds an address request while switching theme and checks the same draft, order, totals and pending submission.

The Playwright default is reduced motion. Normal-motion cases explicitly opt in; also perform a separate visual pass of campaign switching, collection coverage, icon depth/turn, background restraint, product focus and bag motion. Test commands describe required coverage; they are not a claim that the final revision has passed every check.

`verify:3d` parses all garment GLBs, embedded geometry/textures and animation, checks dimensional geometry and five WebP views, and reports triangle counts and sizes. Source integrity verification checks the protected originals independently.

For controlled offline verification, stop only the local API, leave the storefront running and use `npm.cmd run test:wardrobe:offline`. The helper refuses to run while the API responds. Restart the API with `npm.cmd run dev:api` afterward. Do not interrupt unrelated services.

Run `node tools/review-garments-browser.mjs` against the preview to assert that every original GLB loads, then capture the explicit Front and Back image modes. It writes 26 image-view tiles and realm contact sheets to `.local/garment-browser-review/` for visual inspection. These static-view screenshots are not live 3D rotation evidence; direct 3D interaction is covered separately. Blender contact sheets and geometry/framing reports remain in `assets/3d/review/`.

## Reference provenance and earlier revision

The exact `eed/reference-videos/WhatsApp Video 2026-10-31 at 11.40.50 AM (1).mp4` was reviewed across all 690 frames: 23 seconds at 30fps. Frame evidence and observed timing remain in the reference audit (`eed/design-review/reference-motion-audit.md`, local-only archive). Its outer social-video captions are not website content.

The earlier reference-led revision used a compact centred headline and removed home decoration. The user subsequently chose the After Hours campaign and requested ongoing minimal theme-specific graphics, the single sculptural switch and four product modes. Those latest choices supersede the earlier quiet-home and three-view restrictions; the curved rail and continuity remain the motion foundation.

Garments rest about 70° side-on; hover turns one forward in place. Drag moves the rack continuously. Product focus uses a roughly 500ms advance with controls arriving after 180ms; closing returns to the browsing slot over about 450ms. The successful-add visual uses a garment copy, while the drawer begins after about 220ms and enters over 350ms. Reduced motion removes this choreography. The current header stays interactive during focus, unlike the earlier header fade.

### Historical completed checks — 31 October 2026

These results belong to the previous wardrobe implementation and are retained as provenance, not the final validation result for After Hours:

- All 156 protected source files were unchanged.
- All 13 packed Blender masters, 13 animated GLBs and 65 rendered views passed asset validation. Garments contained 20,604–22,796 triangles each; combined GLBs were 8.25 MB and WebPs 5.22 MB.
- Blender contact sheets and 26 browser front/back views were inspected for orientation, framing and packed textures.
- 74 unit tests and 20 browser/API E2E scenarios passed, including responsive geometry, touch, history, model/WebGL failures, commerce and account journeys.
- Controlled API-offline browsing passed for all 13 designs; the API was restored.
- Workspace type checking, production build and the separate dashboard check passed, with the four documented upstream Vendure diagnostics unchanged.

Production hosting and live payment, tax, shipping and email integrations remain the release gates documented in the commerce runbook.

