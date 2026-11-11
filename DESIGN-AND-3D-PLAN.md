# Angels & Demons website design and 3D plan

> **Implementation:** The Next.js customer storefront now implements the interactive rail, product focus, shared realm theme and commerce bag drawer. Editable Blender sources and browser assets live separately from the preserved original archive. See the [current interactive wardrobe runbook](./docs/development/interactive-wardrobe.md) for commands, asset locations, limitations and validation. The original planning text below is retained for design history; its earlier concept-bag and future-commerce boundaries are superseded by the current commerce implementation.

Updated: 31 October 2026

> **Commerce scope update:** The [Commerce Technology and Architecture Report](./architecture-report/index.html) proposes the complete e-commerce and operations platform requested after this design plan. Development of the owned stack was approved on 31 October 2026; the local commerce implementation is tracked in the [E2E runbook](./docs/development/e2e.md). Commercial inputs, hosting procurement and production release gates remain open. The visual direction and 3D decisions below remain the design foundation; the earlier phase boundaries below describe the visual/3D work, not the expanded commerce proposal.

Build the storefront around **The living wardrobe**: a collection visitors can move through, with one selected garment advancing into a clear product view. The story is **One wardrobe. Two natures.** Keep the established brand line **Two sides. One you.**

The design direction below was selected before the implementation. Its palette and Blender workflow now underpin the redesigned Next.js storefront and the thirteen garment visualizations. The historical phase boundaries below remain design context; use the current runbook for implementation status.

## Design decisions

| Area | Direction |
| --- | --- |
| Main concept | The living wardrobe, selected from the three visual studies. |
| Brand story | Softness and defiance can belong to the same person. Angels and Demons express two moods within one identity. |
| Angels atmosphere | An atelier in warm daylight: ivory, antique gold, soft shadows and falling feathers. |
| Demons atmosphere | The same space after dark: near-black, deep wine, controlled crimson light and falling petals. |
| Collection structure | Keep Angels and Demons separate in the rail and product grid. Restore the last selected garment within each realm. |
| Signature interaction | Move the selected garment continuously from the collection into product focus; return it to its original context on closing. |
| Product presentation | Large, readable artwork; front, back and artwork views; clear size selection and concept bag action. |
| Alternative concepts | The threshold and The artwork archive remain references. The living wardrobe governs the full redesign. |

Use depth, lighting, composition and deliberate motion to create the premium character. Keep the same typography, proportions and controls across both worlds. Preserve all approved garment graphics, slogans and identity assets.

## Page story and navigation

1. **Arrive — One wardrobe. Two natures.** Show the active collection immediately, with visible realm controls, garment navigation and collection access. Restore remembered choices for returning visitors.
2. **Browse — Follow your instinct.** Support dragging, swiping, arrow buttons, keyboard navigation and horizontal trackpad input. Keep the active garment facing forward, with restrained perspective on adjacent pieces.
3. **Focus — The art comes first.** Bring that same garment forward. Neighbours recede while product views, size choices and the concept bag become the main controls. Closing restores the browsing position.
4. **Discover — Softness has an edge.** Present the active realm's Bloom chapter and authentic artwork close-ups. Angels contains Dawn Bloom and Fall & Bloom; Demons contains Night Bloom.
5. **Choose — The collection, clearly.** Provide a familiar grid of all seven Angels or all six Demons as an alternative to spatial browsing. Keep it reachable from the opening navigation.
6. **Cross over — There is more to you.** Invite the visitor into the other realm. Change the atmosphere and collection while preserving the familiar interface and the other realm's remembered garment.

The realm switch changes collection and atmosphere. It does not assign the visitor a permanent identity. Feathers and petals fall; rising embers are outside the established direction.

## Colour and typography targets

These are the proposed palette refinements for the next implementation. The existing review board and older project notes still contain earlier colour values.

| Role | Angels | Demons |
| --- | --- | --- |
| Main background | Warm ivory `#F3EEE4` | Near-black `#130E11` |
| Garment stage | Warm stone `#E9E1D3` | Dark wine `#24161D` |
| Main text | Deep ink `#302B23` | Warm ivory `#EFE6D9` |
| Readable highlight | Antique bronze `#7A5C3C` | Muted crimson `#C66A72` |
| Atmospheric accent | Soft gold light | Oxblood `#7E1722` |
| Primary button | Ink background, ivory text | Ivory background, dark text |

Keep gold and red to roughly 5–10% of the interface, mainly in selected states, fine rules and lighting. The stone stage helps ivory garments remain visible; the wine stage separates black garments from the background. Apply the theme to the interface and lighting without repainting the approved artwork textures.

Retain the supplied **Cormorant Garamond** display font and **DM Sans** interface font, available in [fonts/](./dist/preview/fonts/). Use an 8px spacing base, mostly square edges, visible keyboard focus and primary touch targets of at least 44px. Check text contrast against the surface on which it actually appears.

## 3D asset strategy

Use **Blender as the master production workflow**. Blender 5.2.3 LTS was verified on this computer. Use scripting for repeatable scene setup, variations and exports, then inspect renders and refine the garment shape.

The current review board uses 2.5D cutouts. The existing viewer also has approximate geometry in [garment-shapes/](./dist/assets/garment-shapes/). The next phase should create proper garment models for the new experience rather than treat those approximations as finished production assets.

| Asset | Production approach |
| --- | --- |
| T-shirt master | Build a custom Blender garment or refine a suitable licensed base. Match the approved boxy silhouette, collar, sleeves, hem and folds. |
| Garment variations | Reuse geometry where the cut is the same. Create additional geometry only for genuinely different silhouettes. |
| Thirteen artwork treatments | Prepare each design's approved front and back artwork and base colour. Check wording, orientation, scale and placement. |
| Rail and optional hangers | Use simple custom geometry if the pilot composition needs it. Hangers are an optional staging choice, not an approved requirement. |
| Feathers and petals | Reuse existing imagery on lightweight planes for ambient motion. |
| Lighting | Build two coherent presets around the same asset system: warm daylight and controlled wine/crimson light. |

### Sketchfab sourcing

Sketchfab is an optional source for a starting mesh. Assess the silhouette, topology, UV layout, download availability and licence before using a candidate. Check permission for the intended commercial use and modification, and retain required attribution.

Acquire any chosen model during asset production, customize it in Blender and host the permitted final exports with the website. A live Sketchfab embed is not the planned wardrobe renderer. No specific external model has been selected, downloaded or purchased.

### Artwork and fit inputs

Use clean, high-resolution front and back print artwork where available. UV mapping places those flat graphics onto the garment surface. The current cutouts provide approved visual references, but their existing folds and lighting limit their usefulness as close-up 3D textures.

Accurate production fit requires measurements, patterns or sample references. Until those are supplied, treat the new meshes as garment design visualizations. Material appearance must remain a visualization while fabric specifications are unconfirmed.

## First 3D milestone

Finish two examples before producing the complete collection:

- **Heaven Worn** for Angels.
- **Inner Fire** for Demons.

For each example, inspect the front, back, side profile, three-quarter view and artwork close-up. Check both the static render and the actual browser presentation. The review should establish the silhouette, print quality, folds, lighting and motion that the remaining pieces will follow.

The pilot deliverables are an editable Blender source, optimized GLB assets, their textures, suitable animation clips, and fallback images. The model should look convincing at normal browsing distance and remain readable when selected.

## Animation and browser implementation

- Form the garment drape in Blender. Use a small rig or a limited set of prepared shape changes for gentle garment movement.
- Use browser transforms for collection movement, selection, camera framing and the transition into product focus. Continuous live cloth simulation is not the default approach.
- Export the web assets as **GLB**. Load genuine 3D garments through **Three.js** and use **GSAP** for the main choreography.
- Retain **Lenis** as the single smooth-scroll engine for the surrounding page. Keep scrolling inside product dialogs native.
- Load the active garment first, then neighbouring pieces. Reuse geometry and shared resources where appropriate.
- Choose texture resolution and compression after measuring the pilot. Exact polygon counts, download budgets and compression settings are not fixed yet.
- Pause unnecessary rendering when offscreen or hidden, cap rendering resolution, and dispose unused resources.
- Under reduced motion, remove unnecessary movement and provide complete, immediately usable states. If 3D fails or is unavailable, retain approved garment images and functional product controls.

The proposed motion ranges are 350–550ms into product focus, 600–850ms to change worlds, and 160–220ms for small feedback. These are starting design targets, not measured easing or timing specifications extracted from the reference videos.

Test GLB loading through an HTTP preview and the final hosting environment. The saved concept board can be opened directly from disk; that does not establish that future model fetching will work from a file URL.

## Implementation order

1. **Produce the two 3D examples.** Establish the garment master, artwork preparation, materials, lighting and export pipeline.
2. **Prove the wardrobe interaction.** Integrate the pilot into a browser scene with continuous selection and return, both realms, keyboard controls and mobile input.
3. **Expand the asset collection.** Apply the validated workflow to all 13 designs and review any silhouette differences separately.
4. **Build the complete page.** Carry the chosen direction through artwork stories, Bloom, the active realm's grid and the invitation to cross over.
5. **Preserve the working product flows.** Retain product links, browser history, remembered choices, image views, sizes and the local concept bag.
6. **Validate and refine.** Check visual quality, accessibility, responsive layouts, loading behaviour, rendering cost, error states and fallbacks before replacing the current entry page.

Resolve the existing viewer loading race during integration: an older asynchronous model request can pause a newly selected garment while its Auto rotate control still appears enabled. The current logic is in [preview.js](./dist/preview/preview.js).

## Existing contracts and scope

- [catalog.js](./dist/catalog.js) is the authoritative runtime catalog: **13 garments, seven Angels and six Demons**.
- Keep realm separation in both the rail and product grid, including Bloom groupings.
- Preserve all original artwork, slogans, identity assets and front/back views.
- Preserve direct product links, including view and size, such as `?piece=inner-fire&view=back&size=M`, and browser Back/Forward behaviour.
- Preserve remembered world and garment choices, sizes S through XXL, and the browser-local concept bag with its existing 30-entry limit.
- Keep price wording conditional, such as **Pricing to be confirmed**. Prices, final measurements, fabric specifications and availability remain unconfirmed.
- Checkout, payments, inventory, orders and shipping are future commerce work outside this design and 3D phase.
- No frontend framework migration has been chosen. Preserve the existing working behaviour when introducing the 3D renderer.
- Keep the current storefront available during the pilot. The final public entry route still needs to be chosen during implementation.

[catalog-data.json](./catalog-data.json) is an older reference containing ten products. It must not replace the runtime catalog. Reconcile documentation and duplicated data when implementing the redesign.

## Optional brand film

A short film was proposed as an optional use of the same Blender assets:

**Soft light → cloud artwork close-up → complete Angels tee → crimson light change → heart artwork close-up → complete Demons tee → Two sides. One you.**

The main wardrobe remains an interactive website experience. No new brand film has been produced or selected for the hero.

## Review criteria

- [ ] The two pilot garments look convincing from the required views, with readable artwork and correct placement.
- [ ] The selected garment moves into focus and returns to the same collection context.
- [ ] Angels and Demons remain separate and their remembered positions restore correctly.
- [ ] Front, back, artwork, size selection, bag actions and browser history work.
- [ ] Keyboard, touch and pointer controls remain usable, with visible focus.
- [ ] Layouts work at 320, 390, 768 and 1440px widths without clipping important content or controls.
- [ ] Reduced-motion, loading, failed-model and image fallback states are complete.
- [ ] Rendering and memory use are measured on representative devices, with no unnecessary offscreen work or stale loading callbacks.
- [ ] Model sources and applicable licences are documented.

The existing design board passed 24 responsive layout cases across three concepts, two realms and four widths, plus product-view, size, temporary-bag, keyboard and transition-cleanup checks. The future 3D implementation needs its own validation against the criteria above.

## Inputs and decisions still needed

- Clean print artwork and placement references for the 3D texture work.
- Measurements, patterns or physical sample references for production-accurate fit.
- Final visual review of the target palettes and first two 3D garments.
- Whether the rail composition needs visible hangers.
- A specific licensed external model, only if sourcing one is useful.
- Final material appearance, asset budgets and compression settings after the pilot.
- Final production entry route, and whether to commission the optional brand film.
- Any paid asset budget and implementation schedule after the pilot scope is established.

## Local references

- [Design comparison board](./design-review/index.html): three visual studies, recommended story, motion demo, asset needs and research links. Open this saved file directly; the earlier localhost address depended on a temporary server.
- [Video evidence](./design-review/video-evidence.json): 1,589 decoded frames at 30fps, represented in 17 chronological sheets, with selected transition frames enlarged.
- [Mobile reference video](<./WhatsApp Video 2026-10-31 at 11.40.50 AM.mp4>): 531 frames; swipeable clothes rail, product focus and bag feedback.
- [Desktop reference video](<./WhatsApp Video 2026-10-31 at 11.40.50 AM (1).mp4>): 690 frames; garment expansion from the rail and contextual return.
- [Product focus reference video](<./WhatsApp Video 2026-10-31 at 11.40.51 AM.mp4>): 368 frames; neighbour blur, product controls and colour selection. Its later camera movement is separate from website animation.
- [Current luxury preview](./dist/preview/index.html), [original storefront](./dist/index.html), [project notes](./brand-spec.md) and [startup instructions](./START-HERE.md).

## External references

- [Entire Studios](https://www.entirestudios.com/): focused campaign entry with immediate collection access.
- [Gentle Monster and Maison Margiela](https://www.gentlemonster.com/int/en/stories/maison-margiela-2026): a creative premise expressed through products and campaign storytelling.
- [A-COLD-WALL AW26](https://www.a-cold-wall.com/pages/autumn-winter-2026): editorial content connected to specific garments.
- [Cartier Watches and Wonders by Immersive Garden](https://immersive-g.com/projects/cartier-watches-and-wonders-24): distinct product atmospheres and detail exploration documented in the studio case study.
- [Three.js GLTFLoader](https://threejs.org/docs/pages/GLTFLoader): browser loading of glTF and GLB assets.
- [Sketchfab download guidance](https://sketchfab.com/developers/download-api/guidelines): acquisition, licensing and attribution considerations for sourced models.

Use reference principles to guide an original Angels & Demons experience. The approved brand assets remain the visual authority.
