# Angels & Demons — creative directions and complete customer journey

Prepared 1 November 2026. This is a visual exploration brief for generated website mockups. It does not change the running storefront or select a final design.

## What the redesign needs to solve

The current wardrobe demonstrates the reference interaction, but an entire brand experience needs more than one strong animation. The next version should connect an expressive arrival, clear product discovery, an intimate product view and calm purchasing/account screens. Keep the existing Angels & Demons identity and garment artwork. Give each page its own composition while preserving one coherent system.

The supplied clothing-rail video remains a useful motion reference. It need not dictate every page or prevent a stronger homepage. Keep dimensional garment inspection where it adds value; do not repeat the same rail as the main composition throughout the site.

## Three distinct directions

### 01 — The Gallery

An architectural fashion gallery. Warm ivory, pale stone and bronze for Angels; charcoal, wine and restrained crimson for Demons. Cormorant display typography, quiet DM Sans labels, large uninterrupted surfaces and precise alignment. The hero is a sculptural garment composition within an imagined light-filled gallery, with two clear realm entrances. Light and shadow make the garment feel like an exhibited object.

The collection becomes a curated wall of products with generous spacing. Product focus feels like stepping closer to one exhibit. Bag and checkout use the same fine rules and calm whitespace, with less staging. Account pages resemble a personal archive.

Best fit: a distinctive premium brand world built around the existing 3D assets. Main tradeoff: the architectural imagery must stay subordinate to garment readability and mobile loading.

### 02 — After Hours

A cinematic fashion campaign. Near-black and deep wine, with strong ivory typography and selective warm highlights. The homepage is driven by a striking adult fashion portrait or garment campaign composition, cropped with confidence. A contrasting sunlit Angels chapter reveals the second nature of the brand. Use expressive scale and asymmetry; avoid generic glowing cards, supernatural costume imagery or decorative flames.

Collection pages use a tight contact-sheet rhythm. Product pages pair a large garment with a narrow, highly legible purchase column. Bag, checkout and account retain the dark character through flat surfaces and strong contrast, while forms remain still and direct.

Best fit: a bolder cultural identity and campaign storytelling. Main tradeoff: ongoing photography becomes a major creative dependency; generated campaign imagery must be clearly treated as concept material until approved.

### 03 — The Edition

A warm fashion journal. Cream paper, dark brown ink, bronze details and a deep wine Demons chapter. Large editorial headlines, asymmetric image crops, fine horizontal rules and small numbered captions. The homepage combines a garment artwork close-up with an expressive headline, then unfolds into a concise visual story and shop edit. Typography and composition carry the identity instead of a large spatial hero.

The collection feels like a beautifully organized printed catalogue. Product pages use a tall image sequence and a purchase summary that remains easy to reach. Bag and checkout read like a clear order sheet. The account area becomes a personal wardrobe index.

Best fit: a refined store that can stay distinctive with the approved artwork already available. Main tradeoff: its character depends on disciplined typography and carefully varied page proportions; it should not become a generic beige shop.

## End-to-end page structure

These are page templates and states to design, not a proposal to duplicate every state as a new route. The current collection is a section of the homepage, and profile, addresses and order history are sections of `/account`.

| Screen / actual location | Required information and action | The Gallery | After Hours | The Edition |
| --- | --- | --- | --- | --- |
| Home `/` | Brand identity, Angels/Demons choice, featured garment, clear access to the collection | Architectural garment hero; quiet realm entrances | Campaign-led hero; bold realm transition | Artwork close-up; large editorial headline and concise shop edit |
| Collection `/?realm=…#collection` | Realm, all published products, authentic imagery, title and live price, product access | Spacious exhibition grid | Compact fashion contact sheet | Numbered catalogue with varied image proportions |
| Product focus `/?realm=…&piece=…` and `/products/[slug]` | Same garment, front/back/artwork, optional 3D rotation, sizes, availability, live price, Add to bag | Object on a quiet stage with a precise side label | Large dramatic garment with narrow controls | Tall visual sequence with a concise purchase column |
| Bag drawer and `/cart` | Authoritative items, chosen variant, quantities, removal, subtotal and checkout | Clean side panel; generous product rows | Sharp contrasting side panel; dense but readable rows | Receipt-like selection list with substantial product imagery |
| Checkout `/checkout` | Verified identity, address, delivery choice, review, server totals and local payment simulator | Neutral, structured steps with calm summary | High-contrast form surfaces, minimal campaign decoration | Order-sheet layout with clear section numbering |
| Sign in / register `/account` when signed out | Sign in, account creation, verification access, recovery, checkout continuation | Balanced form panel with one quiet artwork detail | Dark split composition with a restrained campaign crop | Editorial title beside compact, clearly separated forms |
| Recovery `/account/forgot` | Email field, request result, return to sign in | Small centered form | High-contrast single column | Short letter-like panel |
| Reset `/account/reset` and `/account/reset-password` | Token, password requirements, submit, invalid/expired result, sign-in access | Same restrained recovery frame | Same recovery frame, no extra visual distraction | Same recovery frame, direct labels |
| Verification `/account/verify` | Token entry, result, clear next action | Focused confirmation panel | Simple contrasting confirmation panel | Compact confirmation sheet |
| Profile `/account#profile` | Name, verified email, optional phone, save state and password-reset access | Personal archive sidebar and form | Compact account navigation and clear form | Personal index and tidy details form |
| Addresses `/account#addresses` | Saved addresses, default state, add/edit/delete and validation | Aligned address entries, inline editing | Clearly separated high-contrast entries | Address-book list with quiet dividers |
| Orders `/account#orders` | Order reference, placed date, status, total, pagination and detail access | Archive rows with small product cues | Clear status-first list | Chronological wardrobe ledger |
| Order detail `/account/orders/[code]` | Confirmation, items, totals, payment records, recorded delivery state and return-request state | Timeline with object imagery | Status-focused summary and strong readable sections | Detailed order sheet with a chronological record |
| Unavailable, empty, not found and error states | Explain what happened, preserve user data, offer a useful next step | Empty gallery space with direct copy | Calm dark surface with direct copy | Quiet editorial message with direct action |

The customer has 13 modeled original designs today. The design must continue to support new published products without 3D models. Commerce remains authoritative; no product count should become a permanent visual limit.

## Two complete journeys

### Browse to ownership

Home → choose a realm → collection or featured garment → inspect product → choose an available size → add to bag → review/edit bag → sign in or create and verify an account if needed → address → delivery → review and payment simulation → order confirmation → order detail.

The visual progression should become calmer as the customer moves toward checkout. Preserve size and bag state through sign-in. A decline or unavailable service should keep the customer oriented and offer the existing retry path; decorative motion must never conceal the actual result.

### Return to the wardrobe

Account → sign in, or request recovery and set a new password → account overview → orders → order detail → recorded delivery progress or return request. Profile and address editing remain directly reachable from the same account navigation.

Empty order history points back to the collection. A saved address needs a clear default label. A return request is shown as a request until the recorded state changes; it must not imply a refund or collection has already happened.

## Shared design rules

- Generate concept imagery for the visual direction, then use the real approved logo and garment art in implementation. Generated lettering and details are not replacements for production assets.
- Keep Angels and Demons recognizable through palette, lighting and artwork while using the same navigation, control shapes and spacing rules.
- On phones, adapt the composition: one principal visual, readable text, full-width primary actions, product controls below the image, and a compact order summary. Do not shrink a desktop screenshot into a phone frame.
- Use motion for arrival, garment inspection and state continuity. Stop decorative motion around forms and respect reduced-motion preferences.
- Keep every input and action accessible with touch and keyboard. Preserve visible error, stock, offline and simulator disclosures.
- Current prices and stock are local fixtures. Do not invent shipping promises, manufacturing specifications, endorsements, sustainability claims, payment methods or loyalty features for the mockups.
- Staff administration is outside this customer-facing visual exploration.

## Visual exploration sequence

Create one clear homepage image for each direction, then an end-to-end screen board for the direction that best connects the whole journey. The board should include home, collection, product, bag, checkout, account and order detail plus a mobile example. Recovery, verification and address editing share the chosen form system and must be represented in the page map even if they are not all shown at thumbnail size.

Evaluate the images on brand character, product legibility, continuity across pages and feasibility on mobile. A compelling homepage alone is insufficient. After choosing a direction, turn the chosen images into editable layouts and real components, preserving the working commerce flows.

## Generated concept boards

The visual deliverables use these project paths:

- [01 — The Gallery](../../design-review/creative-directions-2026-11-01/01-the-gallery.png)
- [02 — After Hours](../../design-review/creative-directions-2026-11-01/02-after-hours.png)
- [03 — The Edition](../../design-review/creative-directions-2026-11-01/03-the-edition.png)
- [04 — The Gallery: complete journey](../../design-review/creative-directions-2026-11-01/04-gallery-complete-journey.png)

These generated images are visual proposals, not screenshots of newly implemented pages or evidence of new live features. Small text, product categories, garment lettering, prices and other generated screen details may be illustrative or inaccurate. They must not be copied into the running store without checking against the approved artwork and actual application data.

The commerce server remains authoritative for published products, variants, stock, prices and totals. Existing payments, delivery and refunds remain local simulations. The route and state map above describes the real customer functionality to preserve; an extra control or claim appearing in a generated image does not add that functionality or authorize a change to it.
