# Angels & Demons — Design study 02

A standalone editorial alternative at `/preview/`. The established homepage and its artwork stay unchanged.

Art direction: a large isolated approved tee, quiet display typography, warm directional light for Angels, crimson sidelight for Demons, sparse falling feathers or petals at the image edges, and a realm-specific product rail. All thirteen garments and all original slogans are included. Product selection and the browser-local concept bag work; there is no checkout or invented price.

The product panel opens on the original front view. Back and artwork views remain directly available. The existing modeled rotation is secondary and explicitly approximate. Authentic garment-model replacement requires a production model or captured turntable source, neither of which is available in this preview.

Responsive design uses a full-screen mobile product panel with a fixed size selector and bag action. The Bloom section pairs each isolated garment with its existing artwork close-up.

Motion purposes: spatial consistency in the lateral garment rail; state indication between worlds; feedback when adding to the concept bag. GSAP 3.15.0 handles editorial entrances and state transitions. The rail uses the existing spring specification (mass 1, stiffness 100, damping 10). Lenis 1.3.27 is the only smooth-scroll engine, driven by GSAP's ticker with ScrollTrigger updates; modal scrolling remains native. Reduced motion skips spatial transforms and smoothing. Animation frames, observers, and scrolling are paused or cleaned up when hidden or unloaded. No new Three.js or decorative WebGL scene is introduced.

Assets are self-hosted: original user-approved garment cutouts, original artwork concepts, and existing feather/petal assets from the parent project. Interface icons: Solar by 480 Design, distributed through Iconify, CC BY 4.0. Fonts: Cormorant Garamond and DM Sans from their Fontsource packages, SIL Open Font License (licenses included). GSAP's copyright/license header is preserved; standard license at https://gsap.com/standard-license. Lenis MIT license is included. Vendor files and fonts were downloaded from their official npm packages; this preview makes no runtime CDN requests.

Buildless static HTML/CSS/JavaScript. Serve the parent `dist` directory over HTTP. The 3D concept viewer fetches existing geometry under `assets/garment-shapes`.

Validation: JavaScript syntax and all local HTML/CSS/asset references passed. Desktop browser checks covered all 13 rail positions and realm-only collection counts (7 Angels, 6 Demons), long-slogan fit, keyboard product opening with visible focus, Escape closing, artwork inspection and optional rotation. Browser checks at 390px and 320px covered the hero and full-screen product panel; the mobile size-to-bag-to-drawer flow was completed and its test item removed. A script-disabled iframe showed the static hero and all seven default collection cards. Reduced-motion branches were checked in source; the browser's operating-system motion preference was not changed. No site runtime errors were observed. No production model or manufacturing specifications were supplied.

## Identity and return visits

The header/footer use a new, authored interlocking A/D vector mark. Its halo and horn accents and the matching SVG favicon follow the current collection. Garment and artwork files are unchanged.

The browser remembers the selected world and last garment in each collection. `state.js` validates these preferences and initializes the palette before the main application loads. Missing, corrupt or blocked storage falls back to the default Angels collection.

Every product popup has a canonical link, for example `?piece=inner-fire&view=back&size=M`. View and size updates replace the product entry; browser Back closes a popup and Forward restores it. Direct-link loads open the corresponding realm and product; closing a directly loaded popup keeps the visitor on the collection. `Copy link` uses the clipboard where available and otherwise exposes a selected, read-only URL. Existing Site access settings are preserved; a link does not grant additional access.

A short, non-blocking world change crossfades one falling feather through a darkened feather into a crimson petal (reversed when returning to Angels). Fast toggles cancel the previous effect; keyboard switches and reduced motion skip it. No rising embers are introduced.

The new closing section shows a close crop of the selected tee's existing artwork and an `Explore your other side` action. It switches the collection and returns to the hero. Pending sample measurements and production information remain explicitly unconfirmed.

Additional validation: `node tools/test-design-state.cjs` passed for all 13 canonical links, ID aliases, invalid view/size values, unknown products, collection URLs and unavailable storage. Browser checks covered view/size links, reload, browser Back/Forward, directly opened popups, manual copy fallback, saved collection/garment restoration, interrupted world transitions, transition cleanup, keyboard switching, and the closing section at 320px. There were no observed Site runtime errors. The HTTP QA surface exercised the manual copy fallback; clipboard permissions remain browser-controlled.

### Atelier refinement
The preview now uses finer metallic rules, directional card lighting, more generous editorial spacing, and a consistent 44px primary touch target. Front/back controls on the hero retain their view while sliding and open the corresponding popup view. Popup previous/next controls wrap within the current realm, retain a back view, reset size for the new garment, and replace the product URL without adding browsing-history entries.

Validated desktop and 390px/320px mobile layouts, selected-view URL continuity, full six-piece Demons navigation wrap, size reset and existing 13-product routing checks. No original artwork or garment geometry changed in this pass.
