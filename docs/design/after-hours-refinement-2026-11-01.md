# After Hours — refined Angels & Demons website direction

> **Implementation update — 1 November 2026:** this document is preserved as design history. The current storefront source now implements the After Hours direction; use the [implementation runbook](../development/interactive-wardrobe.md) for current behaviour, assets and validation commands. The user's later instructions supersede the old three-view/rotation controls and 4.2-second settling backgrounds below: products now offer exactly **3D, Front, Back and Texture**, with direct 360° dragging only inside 3D and no separate rotate control. Minimal flakes/sparks continue across the site and behind the 3D garment, with a persistent pause control and reduced-motion support. The shared animated realm switch includes collection and checkout, preserving commerce and form state. Final verification results belong in the runbook rather than this historical plan.

Prepared 1 November 2026. The selected direction is **After Hours**, concept 02. This document defines revised concepts and the implementation plan; it does not modify the live storefront or claim that the proposed features have been built.

## The decision

Build one cinematic fashion world with two complete states. **Only one realm is visible at a time.** Angels is luminous, warm and quietly dramatic; Demons is dark, intimate and charged. Both use adult male and female fashion imagery, authentic garment artwork, confident editorial typography and the same clear shopping controls.

The homepage is campaign-led rather than dominated by the clothing rail. Dimensional garment inspection belongs in the product experience. The existing rail can remain a focused browsing interaction within the collection, but it is no longer the entire visual identity.

Replace the paired Angels/Demons buttons with **one sculptural 3D icon** on the homepage, collection, product pages and checkout. The icon changes its form with the active realm. Never show an Angels panel and a Demons panel together, including split-screen portraits, dual product stages or two competing realm buttons.

The updated direction explicitly extends the same animated switch to collection browsing and checkout. Checkout now changes its theme with the icon while preserving the mounted form and order state. This replaces the earlier checkout restriction and remains planned behavior, not an implemented feature.

## Visual system

| Element | Angels | Demons |
| --- | --- | --- |
| Main surface | Warm ivory and soft stone | Near-black with deep wine shadows |
| Main text | Dark brown-black ink | Warm ivory |
| Accent | Restrained bronze | Muted crimson |
| Campaign lighting | Soft directional daylight; warm edges and gentle shadow | Low-key side light; warm highlights against a wine-black environment |
| Model treatment | Adult male and female fashion portraits; natural posture; clothing and print remain legible | The same cast and framing discipline with a more intense mood |
| Garment setting | Light-filled studio space with a motif drawn from the selected print | Dark studio space with a motif drawn from the selected print |

Use real fashion styling, not literal angel costumes, demon makeup, fantasy wings on people or flame effects. Avoid treating the male model as one realm and the female model as the other; both belong in both realms. The visual difference is mood, lighting and collection, not gender.

Campaign imagery is an art-direction concept until approved. The final site must place the correct production artwork and product imagery, rather than accepting regenerated lettering or altered print details from an AI mockup.

## Homepage composition

**Desktop:** compact header; a large campaign composition with one adult male and one adult female in the active collection; a strong two-line headline in clear negative space; one primary “Explore the collection” action. The 3D realm icon occupies one consistent header position near the shopping controls. It does not float across the portrait or cover a face. A small active-realm caption establishes context without becoming a second toggle.

Below the hero, show a concise current-realm product edit, a large artwork/detail composition, then the complete current-realm collection. Keep the same realm throughout the page. Product cards reveal authentic front/back imagery with direct title and live price. Newly published products enter the same system without requiring 3D media.

**Mobile:** use a purpose-composed portrait crop that still shows both adult models and the selected apparel clearly. Keep the headline and primary action outside faces and print areas. Follow the hero with a compact three-garment rail and a two-column product grid. The header remains simple: brand, the single realm icon, menu and bag; account access lives in the menu. At 320px, allow a compact second header row if needed to preserve 48px targets and a readable wordmark. No horizontal miniature of the desktop hero.

## One sculptural 3D realm control

### Appearance and placement

Use a single small, tactile emblem. In Angels, it reads as a folded feather and halo in pale bronze. In Demons, the same sculptural mass resolves into restrained horns in dark bronze with a crimson edge. It is an abstract brand object, not a miniature character or emoji. One icon occupies one button; it never expands into a two-icon selector.

Place it in the same header slot on home, collection, home product focus, standalone product pages and checkout. Keep this single header control visible while the collection is scrolled; do not duplicate it inside the grid. Use a 56px desktop target and at least a 48px mobile target. Its background stays quiet. Give it a clear focus ring and enough contrast to read against both surfaces. Checkout uses the same header control, with no extra switch beside its fields. Bag and account inherit the remembered realm.

Author both states in Blender. Keep editable sources and optimized web exports. The rest pose should work as a transparent rendered image immediately; a lightweight 3D rendition can enhance the turn once available. A failed model must leave the same usable button and correct state image. No separate continuously running animation is required for this small control.

### Meaning and navigation

- On home, activation changes the active realm, campaign, garment edit, collection and ambient motif together.
- In the collection, activation turns the icon and swaps the visible realm's products under a brief cover. Preserve current sort and filter choices wherever they remain valid; visibly clear only choices that the destination collection cannot support. Remember browsing position separately for each realm, restore the destination's remembered collection-relative position, and retain the current collection-relative offset on its first visit. Clamp to available content without jumping to the hero. Never show two realm grids together.
- In a home product focus, activation opens the most recently inspected, still-published product from the opposite realm while keeping the focus presentation.
- On `/products/[slug]`, activation navigates to the most recently inspected, still-published product in the opposite realm. If none is remembered, choose that realm's first published product. If the opposite collection is empty, navigate to its collection state and show the honest empty message.
- On `/checkout`, activation changes only the active visual realm and stored preference. Keep the route, mounted form and order summary in place. Preserve draft fields, validation messages, errors, current step and shipping choice. It does not submit, reset or redirect checkout. Mixed-realm order items, variants, quantities, totals, commerce session and payment requests remain untouched.
- A product's own realm remains authoritative. Do not recolour an Angels product as Demons while retaining the Angels name, print and URL.
- A realm switch does not submit the form, add to the bag, copy a size into another product, or alter items already in the bag. The new product starts without a size selected unless its own saved/query state explicitly selects an available size.

The intent tooltip is “Explore Demons” when Angels is active and “Explore Angels” when Demons is active on browsing and product pages. On checkout use “Switch to Demons theme” or “Switch to Angels theme”, making clear that the same control changes the page atmosphere without changing the order.

### Accessibility and state

Implement the control as a native button with `type="button"`, a binary switch role, a stable accessible label such as “Demons realm”, and `aria-checked` reflecting whether Demons is active. An associated description names the current realm. Enter, Space, pointer and touch all invoke the same action. Announce the final realm once in a polite status region, adding the product title only when a product changed. Checkout announces only the theme change; it must never announce payment or order success from this interaction.

Use the existing nonsecret `ad-realm` preference cookie and per-realm remembered garment and collection-browsing storage. URLs remain shareable: home query state identifies realm/piece/view; a product route identifies its product and therefore its realm. Direct links win over a stored preference. Validate stored IDs and filters against published products. Browser Back/Forward restores the prior realm and product without replaying an introductory sequence. Checkout updates its theme preference without navigation or changing commerce state. Storage failure must not prevent browsing or checkout.

The icon remains keyboard-focused when switching realms on the same page. On a standalone product route change, restore focus to the matching icon after navigation and announce the new product. No focus trap is created. A second activation during the transition targets the latest requested state; do not queue long animation chains.

## Motion storyboard

### Realm change: 520ms maximum

| Time | What happens |
| --- | --- |
| 0–140ms | The sculptural icon starts a small half-turn. Current campaign or garment-stage artwork softens toward the current solid surface. Navigation and controls remain stable. |
| 140–240ms | The old imagery is covered by a quiet light/dark surface. Swap realm data, scene motif and icon form. Do not show both realm portraits or collections at once. |
| 240–520ms | The new campaign or garment appears; the new text settles with a slight 8px rise. The icon completes its turn and returns to rest. |

Text must remain readable throughout. This is a change of atmosphere, not a flashing white/black strobe, spinning page or long cinematic intermission. Loading uses the new realm's still poster. A slow asset must not leave the entire page blank.

### Collection and checkout switching

**Collection:** use the same 520ms sequence for the icon and covered product-grid swap. Keep the collection shell, sort/filter controls and scroll anchor stable. Replace the cards while covered, then reveal only the destination realm. The cover affects the product stage rather than moving the whole page. Preserve valid selections and remembered browsing position as defined above; changing the theme must not send a scrolled customer back to the homepage hero.

**Checkout:** use the same approximately 520ms duration and icon turn, with an elegant transition of page surfaces, borders and accents into the destination realm. Maintain readable foreground/background contrast throughout; text, inputs, errors and the order summary stay mounted and in the same positions. Only one active realm mood is presented. Do not apply the collection's imagery cover, text rise or product swap to the checkout form, and do not introduce campaign portraits, particles or garment motifs there.

Theme animation is independent of commerce requests. The customer may switch while an address, shipping or payment request is pending. Do not remount a form, duplicate or cancel a request, change a pending indicator, clear an error, or fabricate success. A genuine server response still updates the existing checkout normally. Rapid activation settles on the latest requested theme without queuing transitions or touching checkout data.

### Garment-specific background motion

The garment and its approved print remain the sharp focal point. The background motif sits behind it, outside the text column. Use one broad movement plus one subtle secondary detail. A background sequence runs for approximately **4.2 seconds after a garment becomes active, then settles**. It does not loop endlessly while the customer reads or chooses a size. Switching front/back keeps the same background; the artwork-detail view uses a still, neutral surface for inspection.

| Existing design | Background motif and motion |
| --- | --- |
| The Awakening | Diffuse lotus-shaped shadow opens gently across warm stone, then holds. |
| Halo Theory | A thin, soft bronze ring moves into alignment behind the shoulder area; no ring crosses the text or garment lettering. |
| Inner Radiance | A broad warm light ray sweeps once across the background and fades to a stable side light. |
| Heaven Worn | A soft cloud bank drifts behind the garment; the last frame holds an open, luminous center. |
| Divine Origin | A shell-inspired arc of light resolves around a quiet pearl-like highlight, with no literal floating jewellery over the tee. |
| Fall & Bloom | An enlarged floral shadow travels a short distance down the backdrop and settles. |
| Dawn Bloom | Fine pale botanical shadows unfold at the edge of the frame; the center remains empty and readable. |
| Inner Fire | A restrained crimson rim-light pulse traces a broad horn-like silhouette in the background, then becomes steady. No fire particles. |
| Wicked Symmetry | A soft wing-shaped shadow opens symmetrically once, remaining low contrast. |
| Sweet Sin | A rounded dark shadow and a small warm highlight shift slowly across wine-black space, echoing the apple print without duplicating it. |
| Quiet Temptation | One large rose-petal shadow turns slowly near the edge of the scene; no petal shower. |
| Rapture | A low-contrast fractured orb catches a brief blue-ivory edge light, then settles. The blue belongs only to this artwork-derived motif. |
| Night Bloom | A sculptural orchid shadow rotates a few degrees and fades into the surrounding darkness. |

For a new product without bespoke motion, use the realm's neutral studio light movement. A missing background asset never prevents product inspection or purchase. Background metadata resolves through the existing legacy ID or commerce slug; it does not constrain the catalog to these 13 designs.

### Product, bag and reduced motion

Keep product focus continuous: the selected garment moves into a clear inspection position, background context recedes and buying controls arrive after the movement has begun. Manual rotation is driven by the user's input. On successful add, use a brief garment-to-bag confirmation and open the authoritative drawer; failure keeps the product and error visible.

With `prefers-reduced-motion`, display the final still backgrounds and icon pose immediately. Collection content and checkout theme change instantly. Remove the icon turn, text rise, parallax, garment flight and automatic movement. Keep normal state changes, focus restoration and status announcements. Pause rendering when hidden or offscreen. Decorative background movement stays away from forms, order data and validation messages; checkout permits only the intentional realm-theme transition specified above, keeping all information readable.

## Typography: distinctive and readable

Use the existing local font files. The hierarchy is **Cormorant Garamond 500 for display**, **Cormorant Garamond 400 italic for one short expressive phrase**, and **DM Sans 400/500 for everything functional**. Do not synthesize a 500 italic file that is not present. The current local assets already include 500 normal and 400 italic.

| Use | Desktop | Mobile | Decision |
| --- | --- | --- | --- |
| Campaign headline | 80–112px, line-height 0.98–1.05 | 42–58px, line-height 1.02–1.08 | Cormorant 500; at most one short phrase italic; max 2–3 lines |
| Page title | 48–64px | 34–44px | Cormorant 500; preserve clear letter shapes |
| Product title | 40–52px | 30–38px | Cormorant 500; allow wrapping rather than clipping |
| Body and form text | 16px, line-height 1.5–1.65 | 16px, line-height 1.5–1.65 | DM Sans 400; comfortable paragraph width |
| Navigation and controls | 14px | 14px | DM Sans 500; minimum 44px action target |
| Price and total | 20–24px | 20–24px | DM Sans 500; stable numbers and clear currency |
| Secondary labels and notes | 12–13px | 12–13px | DM Sans; never use tiny decorative labels for required information |

Keep display tracking between normal and approximately −0.025em. Do not recreate the very tight lettering that made the earlier heading feel compressed. Use a quiet uppercase eyebrow only where it gives useful context, with about 0.08em tracking. Put text on a clean surface or controlled image scrim; never rely on thin ivory letters directly over a busy shirt print. Check contrast in both realms and on actual mobile crops.

## Every customer page

| Current route or state | Refined layout and essential behavior |
| --- | --- |
| `/` | Current-realm campaign hero, one 3D realm icon, concise product edit, artwork detail and complete collection. Adult male/female imagery remains within the one active realm. |
| `/?realm=…#collection` | Current-realm product grid with the same single 3D switch visible in the header while scrolled. Animate a covered grid swap, preserving valid sort/filter choices and browsing position per realm. Keep authentic images, product titles, server prices and access to every published design. A clean 2-column mobile grid replaces a shrunken desktop contact sheet. |
| `/?realm=…&piece=…` | Continuous product focus with the single icon available in its consistent header position. Actual product, view and size query state remains shareable. |
| `/products/[slug]` | Approximately 60/40 visual/purchase split on desktop; image, views, title, price, size and Add to bag in a clear vertical flow on mobile. Garment-specific background stays behind the visual only. |
| Bag drawer and `/cart` | Product thumbnails, variant, quantity, removal and totals remain authoritative. Drawer uses the remembered realm without animated background. Full bag has generous rows and a stable summary. Mixed-realm items remain correctly identified; they are never filtered by the current theme. |
| `/checkout` | The same single header 3D switch animates the active realm's surfaces, borders and accents in about 520ms. Clear address → delivery → review/simulation sequence; desktop summary beside the form, compact summary above the mobile steps. Keep the form and summary mounted, all draft fields, step, shipping choice, validation/errors and pending requests intact. Preserve every order item and authoritative total regardless of realm. No redirect, reset, submission, portraits or particles; simulator, stock, offline and validation messages stay visible. |
| `/account` signed out | One restrained active-realm portrait crop beside clear sign-in/create-account forms on desktop. On mobile, forms come first and the crop becomes a small header detail. Preserve verification and recovery access and continuation to checkout. |
| `/account/forgot` | Focused single-column recovery form, clear request result and return to sign-in. No background motion. |
| `/account/reset` and `/account/reset-password` | Shared reset layout with token, password requirements, errors and success state. Retain the existing alias. |
| `/account/verify` | Calm verification form with a clear result and next action. Generated success imagery must not imply verification before the server confirms it. |
| `/account#profile` | Compact account navigation, readable personal details form, save result and password-reset link. The account theme inherits the remembered realm. |
| `/account#addresses` | Address entries with visible default status, straightforward add/edit/delete states and inline validation. Mobile editing stays in normal page flow. |
| `/account#orders` | Chronological order list with reference, date, recorded status, total and pagination. Avoid decorative status chips that obscure the wording. |
| `/account/orders/[code]` | Confirmation/status first, then item imagery, payment records, delivery state, return requests and summary. A simple chronological layout uses only recorded commerce events. |
| Empty, offline, not found and error states | Preserve the current realm, explain the actual state and offer one useful recovery action. Do not replace an error with atmospheric artwork or a false success screen. |

## Implementation sequence and acceptance

1. Review separate Angels and Demons home/product concepts. Each image must show only its own realm and only one realm icon. Choose crops and typography based on readable full-size and phone views.
2. Convert the chosen direction into reusable header, icon, typography, surface and form rules. Use the real logo and approved garment files rather than generated text or prints.
3. Build the home, collection and product experience, including state persistence and background metadata, then extend the same icon and theme transition to checkout independently of its commerce state. Apply the visual system to bag and account templates.
4. Preserve existing commerce server actions, secure sessions, catalog authority and stock checks. No schema migration or new payment provider is required by this visual plan.
5. Test 320, 390, 768 and 1440px widths, keyboard/touch input, direct links, Back/Forward, rapid realm changes, missing media, no WebGL, reduced motion, offline commerce, mixed-realm bags, checkout and account/order journeys. Verify the scrolled collection control remains reachable, one grid is visible, valid filters/sort remain selected and each realm's browsing position restores without jumping to the hero.
6. Exercise checkout switching with filled drafts, visible validation errors, each checkout step, selected shipping and mixed-realm orders, including during pending address/shipping/payment requests. Verify keyboard focus, mobile targets and readable contrast; no field reset, remount, navigation, duplicate request or false success is allowed. Rapid toggles must end in the latest requested theme with the same order/session/totals; reduced motion must switch instantly.
7. Perform a separate normal-motion review of the icon turn on home, collection, product and checkout, the covered collection swap, checkout surface transition, each garment background, product focus and bag confirmation. Confirm that no print, input, summary or error is obscured and that each garment background settles after its introductory movement.

Generated concept screens are proposals, not implemented features. Their small text, prices, categories or garment details may be inaccurate and must not be promoted to live content. Published product data, stock, prices, totals, account results and order states remain server-authoritative. The existing local payment/delivery/refund simulation disclosures remain intact. Staff administration is outside this redesign.

## Refined concept deliverables

- [Open the realm-by-realm review](../../design-review/creative-directions-2026-11-01/after-hours-refined.html). It displays only one realm's home and product boards at a time and includes a specimen using the actual local fonts.
- [Demons home — desktop and mobile](../../design-review/creative-directions-2026-11-01/05-after-hours-demons-refined.png).
- [Angels home — desktop and mobile](../../design-review/creative-directions-2026-11-01/06-after-hours-angels-refined.png).
- [Demons product focus and motion keyframes](../../design-review/creative-directions-2026-11-01/07-after-hours-product-refined.png).
- [Angels product focus and motion keyframes](../../design-review/creative-directions-2026-11-01/08-after-hours-product-angels.png).
- [Exact generation prompts and reference paths](../../design-review/creative-directions-2026-11-01/after-hours-refinement-prompts.json).

These four boards were generated with the built-in image-generation tool. The principal tees reference the approved Heaven Worn and Inner Fire renders. Secondary rail garments and small control details are illustrative; production must use the real catalogue assets and DM Sans functional type. The boards deliberately omit prices rather than inventing them; live prices remain required in implementation. Their visible size choices do not define stock. The metal icons are visual concepts, not newly authored Blender files, and the storyboard shows intended movement rather than a tested animation.
