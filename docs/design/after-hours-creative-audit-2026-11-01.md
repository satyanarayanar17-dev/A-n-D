# Angels and Demons creative audit and enhancement plan

The current storefront has a coherent palette, strong campaign photography and usable garment assets. Its main creative weakness is the connection between those parts: changing realms looks like a short colour wash, the 3D presentation often rests in the same frontal composition as an image, and the customer pages repeat large headings and bordered panels. The next version should make light, shadow and the curved rail feel like one designed environment.

This is a planning deliverable requested on 1 November 2026. Application code, commerce records, Blender sources and published assets were not changed during this review.

The subsequent implementation request has been executed. Current behavior and verification are recorded in [Eclipse storefront validation](../development/eclipse-validation-2026-11-01.md); the observations below preserve the pre-implementation audit.

## What the live review established

The production preview at `http://127.0.0.1:3002` was reviewed with `prefers-reduced-motion: no-preference` and background motion enabled. The weak motion is visible in that state; it is not explained solely by an operating-system preference.

The realm change was captured as 72 browser screencast frames. In the [contact sheet](../../design-review/after-hours-creative-audit-2026-11-01/transition-contact-sheet.png), the hero fades toward a nearly empty ivory surface around the 200–265 ms samples, then the Demons photograph appears. The header takes longer to acquire its destination palette. The sequence changes content but gives little sense of entering another environment.

The source schedules the content commit at 220 ms and completion at 520 ms. The instrumented run first sampled the reveal at 262 ms and idle at 554 ms; screencast timings are review evidence, not a performance benchmark. See [runtime evidence](../../design-review/after-hours-creative-audit-2026-11-01/runtime-evidence.json), `components/realm-provider.tsx:40` and `app/realm-experience.css:53` beneath `apps/storefront/src/`.

The switch is part of the right navigation group, so it is not centred in the viewport:

| Viewport width | Current switch centre | Required centre | Offset to the right |
| --- | --- | --- | --- |
| 320 px | 200 px | 160 px | 40 px |
| 390 px | 262 px | 195 px | 67 px |
| 768 px | 571.7 px | 384 px | 187.7 px |
| 1440 px | 1195.3 px | 720 px | 475.3 px |

The global particles are running, but their centre mask retains only 20% opacity. With the atmosphere at 65% and an Angels flake peaking at 50%, the combined peak alpha at the centre is approximately 6.5%, before accounting for the image beneath it. Mobile reduces this to approximately 5%. Demons sparks are only 2 px wide. The 16–31 second travel times further weaken the impression of activity. Checkout and account pages deliberately mask almost all particles out of the central content area. See `app/realm-experience.css:38`, `:45`, `:48` and `:77`.

The footer's “Pause background motion” preference also bypasses the deliberate switch animation entirely (`components/realm-provider.tsx:45`). That combines two different intentions under one label. The replacement should pause ambient drift separately from feedback caused by pressing the switch, while respecting the system's reduced-motion preference.

The home hero, rail stage and collection grid have cover surfaces. Standalone products and account pages do not share that cover choreography. A shared provider currently gives them matching state, but not the same visual event.

## Recommended direction

Use one recognisable transition, called **Eclipse** for this plan. The centred bronze sculpture initiates a travelling boundary between light and shadow. The destination photograph, garment lighting and palette resolve along that boundary. Angels feels like warm light opening into the scene; Demons feels like a wine-black shadow passing through it.

Keep the existing ivory, stone, bronze, near-black, wine and muted crimson. Keep Cormorant Garamond for expressive titles and DM Sans for reading and controls. Build more identity through composition, selective italic words, lighting and motion rather than changing every font or colour.

Protect the strongest existing decisions: the adult male and female campaign pairing, approved print artwork, actual 3D garments, the curved rail, the four product views, direct manipulation in the 3D canvas and clear purchase information.

## The switch and transition

### A genuinely centred navbar

Use three independent header zones: brand at the leading edge, the realm sculpture at the exact horizontal centre, and shopping/navigation controls at the trailing edge. An equal-track grid such as `minmax(0, 1fr) auto minmax(0, 1fr)` provides that relationship; placing the switch among right-side links does not.

On desktop, keep the full wordmark. On narrow phones, use the existing AD mark as the home link, the single realm sculpture in the centre, and bag/menu controls on the right. The full brand name remains available in the menu and footer. Choose the collapse breakpoint from actual content fit. Do not squeeze the wordmark and shift the switch off-centre to fit it.

Keep one sculpture visible at a time. Improve its rim light and silhouette so Angels reads clearly on ivory. Use the current-realm caption and an explicit destination hint on hover/focus. Give the icon a stable position and at least a 48 px touch target on phones.

### Proposed normal-motion storyboard

Start with a 720 ms sequence, then tune against recorded desktop and phone playback:

| Time | Visible event | Purpose |
| --- | --- | --- |
| 0–90 ms | The sculpture responds to the press and starts turning. A narrow light edge appears below it. | Immediate acknowledgement. |
| 90–280 ms | The light/shadow boundary travels from the centred control into the visible page. The outgoing photograph or garment stage moves only slightly. | Make the change feel connected to the control. |
| Around 280 ms | Replace realm content beneath the travelling boundary. Turn the old sculpture edge-on and reveal the destination sculpture from that edge. | Conceal the content swap without an empty flat frame. |
| 280–560 ms | The new photograph or garment stage resolves; its key/rim lighting reaches the destination state. The headline settles by about 8–12 px with restrained line staggering. | Reveal the new realm as one composition. |
| 560–720 ms | Light and sculpture settle. A small, short-lived group of flakes or sparks disperses near the transition edge. | Finish with a visible but restrained signature. |

The two current sculptures are separate meshes. A coordinated edge-on replacement is feasible with them; a continuous mesh morph would require additional Blender work and is not assumed by this plan.

On collection pages, the same boundary reveals the destination collection at the current browsing context. In product focus, it coordinates the garment replacement and light change while retaining the stage. Standalone product navigation needs a persistent transition layer so route loading cannot terminate the reveal halfway through.

On checkout, bag and account pages, show the same icon response and a clear light/shadow movement around the page margins. Change the text-bearing palette together at the midpoint. Keep the form surface, input positions, errors, draft values and order summary stable throughout. The switch must not resemble a payment, save or order-success animation.

Preload the opposite campaign poster and sculpture. The latest requested realm wins during rapid switching; cancel obsolete effects instead of queuing repeated full sequences. Keep the control focused, retain browser history behavior and recover cleanly if destination media fails.

For reduced motion, apply the destination state directly with no spatial sweep, sculpture rotation or particle burst. “Pause background motion” stops continuous ambience; its wording should match its behavior.

## Page by page opportunities

These priorities describe the order of creative work. P0 addresses the user's central request; P1 improves the main browsing and purchase experience; P2 finishes the surrounding pages.

| Priority | Area and evidence | Current gap | Planned enhancement |
| --- | --- | --- | --- |
| P0 | Navbar — `components/shell.tsx:55`, `app/realm-experience.css:12`; header captures | The signature object sits among utilities on the right. Its light Angels silhouette has limited presence. | Centre it independently, strengthen its sculptural lighting, and rebalance desktop/mobile navigation around it. |
| P0 | Realm transition — `components/realm-provider.tsx:40`, `app/realm-experience.css:53`; 72-frame capture | A flat cover temporarily removes the strongest content. Header, photographs and model lighting resolve on different schedules. | Implement the single Eclipse timeline above, with shared timing and route-specific treatment of readable content. |
| P1 | Global atmosphere — `app/realm-experience.css:38`, `components/realm-atmosphere.tsx`; normal-motion runtime | The movement exists but is hard to notice, particularly over the photographs and in the centre. | Establish two depths: broad, slow moving light plus a small number of readable flakes or embers. Add a few larger edge elements, improve contrast and trajectory, and connect the short switch burst to the same system. Keep text and forms protected. |
| P1 | Campaign hero — `components/campaign-hero.tsx:7`, `components/wardrobe.css:4`; home captures | Strong photography behaves as a static rectangle. The mobile photograph and text block feel like separate sections. At tablet width the headline competes with the shirt and portrait crop. | Add one restrained opening light pass and a short headline reveal. Recompose the tablet crop/copy zone. On mobile, connect the image and copy with a continuous lighting treatment and bring the primary action earlier without covering faces or prints. |
| P1 | Curved wardrobe — `components/wardrobe.css:17`, `components/wardrobe-scene.tsx:245`; rail capture and existing reference audit | The reference's physical interaction is present, but the stage reads as a separate pale band after the campaign. The empty upper band weakens the garment emphasis. | Carry the hero's lighting into the rail; tighten the introduction-to-rail distance; emphasise the selected hanger pivot, neighbour depth and a brief inertial settle. Preserve the shallow arc, side-on neighbours and seven/three garment limits. Tune movements together rather than increasing constant sway. |
| P1 | Focus and standalone 3D — `components/product-gallery.tsx:89`, `components/wardrobe-scene.tsx:216`, `lib/wardrobe-presentation.ts:34`; ready-state and three-quarter captures | A straight-on resting view resembles the poster. Broad fill lighting flattens the dimensional cues, while sparse dots do little to define the space. | Use more directional key/rim light, a soft grounding shadow and a restrained backdrop derived from the selected print. A small arrival angle can settle to the front and yield immediately to manual dragging. Reuse the garments first; judge any mesh changes from close-up inspection. |
| P1 | Four views and mobile product layout — `components/product-gallery.css:34`, `components/wardrobe.css:165`; 390 px product capture | The 650 px standalone gallery places title and price after almost the whole first screen. Texture is a broad print crop with little exploration. | Tune a roughly 440–500 px mobile gallery, including the four view controls, to the actual viewport. Bring title and live price close together; provide a compact purchase bar on short screens. Retain exactly 3D / Front / Back / Texture. Add useful zoom/pan within Texture and better raking-light macro renders, while keeping fabric claims illustrative. |
| P1 | Collection — `components/wardrobe.tsx:296`, `components/wardrobe.css:104`; collection capture | Repeated equal poster rectangles produce an orderly but monotonous stretch. Hover reveals are less discoverable on touch. | Give the collection a stronger introduction and one intentional campaign/detail interlude, then keep a clear, complete product grid. Use short, visible card feedback and an explicit touch affordance for available back imagery. Keep names, authoritative prices, filtering and newly published products easy to browse. |
| P2 | Artwork story, typography and footer — `components/wardrobe.tsx:297`, `components/wardrobe.css:124`, `components/shell.tsx:77`; story/footer captures | The same “Two sides. One you.” message and large serif treatment recur across several surfaces. Generic light/shadow copy adds little meaning to the selected artwork. | Make the detail section about the actual selected artwork using approved facts. Use a more deliberate contrast between expressive titles and compact functional headings. Finish with a distinctive brand composition and useful collection/account/bag links, keeping motion control easy to find. |
| P2 | Bag and drawer — `app/cart/page.tsx:16`, `components/bag-drawer.tsx:85`; fresh empty-state captures, populated-state source | The drawer's compact structure is useful; the empty page repeats a very large title and another large headline with little visual connection to the wardrobe. | Add a small branded hanger/sculpture composition to the empty state and tighten duplicated heading space. Coordinate successful add-to-bag feedback, garment return and drawer arrival as one sequence. Keep populated rows, totals and quantity controls calm and readable. |
| P1 | Checkout — `app/checkout/page.tsx:36`, `app/customer-pages.css:238`; saved 390/1440 px checkout captures | Mobile places a large full summary ahead of the address form. All sections, large headings and repeated rules make the journey feel long. | Start mobile with a compact expandable summary showing quantity and total. Emphasise the active step; collapse completed sections to editable summaries while retaining draft state. Keep the step sequence clear, preserve payment-simulator disclosures and use the shared peripheral transition. |
| P2 | Account, recovery, addresses and orders — `app/account/page.tsx:19`, `app/customer-pages.css:28`, `app/account/orders/[code]/page.tsx:28`; fresh public captures and authenticated-state source | Sign-in and registration carry equal visual weight. The mobile campaign disappears, leaving mostly bordered forms. Signed-in sections inherit the same broad panel vocabulary. | Prioritise sign-in when arriving from checkout and make account creation an obvious adjacent choice. Use a compact brand motif on mobile. Refine profile/address summaries and order rows into a consistent ownership view; give recorded order status and its next action clear hierarchy. Recovery stays focused, with concise success/error feedback. |

## Composition and layout assessment

| Dimension | Assessment | Observation and implication | Specific correction |
| --- | --- | --- | --- |
| Balance | Minor issue | Desktop campaign copy and portraits have an intentional asymmetrical balance. The navbar centre is empty while the signature control sits with the utilities. Tablet copy competes more closely with the models. | Centre the sculpture and define a separate tablet crop/copy composition. |
| Whitespace | Major issue | Spaciousness supports the fashion direction, but the mobile product stage and checkout summary consume too much space before the task information. Empty bag headings repeat the same emphasis. | Reallocate space toward title, price and active form step; tighten repeated introductions rather than compressing individual controls. |
| Rhythm | Major issue | Campaign, rail, uniform grid, detail block and repeated form panels feel like successive independent rectangles. | Connect the light across sections, vary the editorial beat once, and use a clearer heading hierarchy on functional pages. |
| Gestalt grouping | Minor issue | Colours and type group the brand, but motion does not connect the switch to the changed environment. | Make the centred control the origin of a shared, visible change in lighting and content. |

Actionable responsive-layout findings, grouped by their governing principle:

| Principle | Severity | Location | Before | After | User impact |
| --- | --- | --- | --- | --- | --- |
| Align to shared edges | MEDIUM | `components/shell.tsx:60`, `app/realm-experience.css:12` | Switch centre depends on the width of right-side navigation. | Independent centre column at every supported width. | The main brand interaction gains a stable, predictable location. |
| Order by importance | MEDIUM | `components/product-gallery.css:34`, `app/customer-pages.css:238` | Large gallery and full checkout summary precede essential purchase/form information on phones. | Responsive gallery height; title/price grouped early; compact expandable checkout summary. | Users reach the next meaningful action with less scrolling. |
| Group with space | MEDIUM | `app/customer-pages.css:28`, `components/wardrobe.css:17`, `app/cart/page.tsx:16` | Equal-weight auth panels, a loose rail introduction and repeated empty-state headings fragment hierarchy. | Primary auth task, tighter rail introduction and one dominant empty-state message. | The next action and its related context are easier to identify. |

Layout verdict: **Approve for the inspected public-page layout scope**, with the medium findings above recorded for improvement; no action-blocking horizontal overflow was observed at 320, 390, 768 or 1440 px. This is not creative sign-off or a full accessibility assessment. Authenticated layouts were assessed from the saved checkout captures and current source, not a newly completed signed-in journey. Full RTL, 200% browser zoom, screen-reader and physical-device checks remain part of implementation validation.

## Implementation sequence

1. **Shared header and transition.** Centre the single control, preload both sculpture states and campaign posters, and implement the shared timeline. Review normal-motion recordings of Angels → Demons → Angels on home, collection, focused product, standalone product and checkout before expanding the decorative work.
2. **Campaign, rail and garment stage.** Connect the lighting, make ambient motion legible, tighten the rail composition, improve dimensional cues and correct mobile product hierarchy. Keep the four views and native vertical scrolling.
3. **Collection and customer pages.** Refine collection rhythm, artwork story, bag states, mobile checkout summary, authentication hierarchy, recovery, addresses, orders and footer. Carry the same small set of visual motifs through them.
4. **Visual and commerce regression pass.** Check the complete journey in both realms, including errors and fallbacks, then record a separate normal-motion review. Update the design/runbook with final timings and media requirements.

## Acceptance criteria

- The sculpture centre is within 1 CSS pixel of the viewport centre at 320, 390, 768 and 1440 px, with no control overlap or horizontal overflow.
- A normal-motion recording clearly shows acknowledgement, a travelling reveal and a settled destination. The sequence has no nearly empty flat flash, mixed-realm leftover layer or unexpected scroll jump.
- Photographs, sculpture, model lighting and palette share the same transition phase. Rapid repeated activation ends in the latest requested realm without a queue or stuck overlay.
- On checkout and account forms, switching retains the same mounted fields, typed values, validation, pending request state and keyboard focus. Text remains readable during the entire transition.
- Background motion is perceptible during a short normal-motion observation in both realms, while garment graphics and form text remain clear. Pausing ambience and system reduced motion behave according to their labels and intent.
- Mobile product title and price appear substantially earlier; short screens retain a clear route to size selection and Add to bag. The 3D stage supports full manual rotation and vertical page scrolling.
- Exactly four product modes remain available. Missing models, failed WebGL and products without 3D assets retain image browsing and purchasing.
- Review silhouettes, collar/sleeve interiors, seams, print orientation and macro readability where new lights or renders change their appearance.
- Recheck keyboard operation, focus restoration, touch gestures, Back/Forward, offline commerce, stock/size errors, cart updates, checkout simulation, recovery, addresses and recorded order states.
- Run the relevant source-integrity check, type checks, unit tests, production build and browser E2Es after implementation. Functional tests are supplemented by normal-motion visual recordings and a physical phone pass; their success alone does not establish creative quality.

## Review evidence and coverage

Fresh evidence is in [the creative audit capture folder](../../design-review/after-hours-creative-audit-2026-11-01/). It includes the realm transition frames and trace, header measurements at all four widths, both homepage realms, rail, collection, all four views of an Angels product, a ready WebGL state and a manually rotated three-quarter view, empty bag/drawer, sign-in/registration, recovery, story and footer.

The populated checkout assessment uses [the existing mobile capture](../../design-review/after-hours-checkout-390.png) and [desktop capture](../../design-review/after-hours-checkout-1440.png), together with current source. Their long fixture title and missing-image placeholder are deliberate test data, not defects attributed to the real catalogue. Fresh unauthenticated checkout correctly redirected to sign-in; no accounts, orders or cart contents were created for this audit. Profile, saved-address and order-detail proposals are source-backed and require rendered signed-in review during implementation.

The original video analysis remains in [the reference motion audit](../../design-review/reference-motion-audit.md). Its physical rail, hanger pivots and linked product expansion/return remain the interaction reference. This review does not treat the desktop recording inside that portrait video as evidence of a finished mobile layout.
