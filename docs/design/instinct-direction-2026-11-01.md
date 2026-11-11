# Angels and Demons instinct direction

The new brief calls for a complete brand journey, a materially different organic realm change, substantially redesigned authentication, and useful ecommerce navigation/footer. The previous Eclipse treatment is being replaced. Success requires rendered evidence, not only passing functional tests.

## Direction

The visual thesis is **two instincts, one wardrobe**. Warm, open Angels and tense, glossy Demons belong to the same person. Photography, original print artwork and genuine garment geometry carry that idea. Cormorant Garamond remains the expressive voice; DM Sans provides a compact, readable shopping interface. Existing ivory/stone/bronze and black/wine/crimson remain the palette. Use 8px-based spacing, restrained 4px form corners, fine rules and no ornamental card grid.

Design read: fashion ecommerce; substantial overhaul; visual variance 8/10, motion intensity 9/10 for the deliberate realm event and 3/10 during shopping, density 5/10, asset dependence 9/10, brand fidelity 9/10. The hero establishes emotion; the manifesto explains the duality; the rail turns it into a physical choice; one artwork chapter gives the choice meaning; a dedicated collection page handles complete catalogue browsing.

## Page sequence and commerce structure

- Home: active-realm campaign → concise brand manifesto → interactive wardrobe → featured artwork chapter → clear collection invitation. Remove the repeated full product grid from home.
- Collections: dedicated `/collections` with current-realm products, search, style filters, sort and live prices; newly published products remain supported.
- Navigation: original wordmark, one centred sculpture, clear Shop/Our story paths, Account/Bag utilities and a top search panel only on collection/product pages and a useful mobile menu.
- Authentication: full-height campaign/form composition with distinct Sign in/Create account views, preserved drafts, password visibility, clear recovery/verification paths and existing local-preview disclosures.
- Footer: Shop, Your account and Customer care groups, functioning collection/category/help links, brand signature, honest store information. No fabricated policies, social accounts, testimonials or newsletter signup.

## Motion and assets

The user's final motion direction is a continuous blend: the main section itself changes as an uneven layer spreads, with small image-coloured particles along its boundary. Three.js therefore renders two temporary snapshots of the actual visible section through a shared flow field. Demons has a tighter, more disturbed edge; Angels is broader and slower. Both page images remain present during the blend. The navigation stays available and the real form DOM retains its drafts. The earlier opaque organic veil and full-section particle breakup were superseded during review.

GSAP is the primary timeline system for the section flow and hero/editorial entrances. Native scrolling is retained because it is an explicit existing user requirement; neither Lenis nor Locomotive is added. Use no scroll hijacking or pinned purchase forms. Cap shader resolution, stop its ticker at rest/hidden, release GPU resources and provide a short section-fade fallback. System reduced motion uses the finished state immediately.

Use the existing approved campaign images, marks, original print artwork and editable Blender garments/Texture studies. The new transition uses an authored procedural flow field and the store?s own rendered content. Interface icons use locally stored Solar assets under CC BY 4.0 with attribution. No paid assets or public deployment are required.

## Completion evidence

1. Capture normal-motion frames of both directions at 390 and 1440px. Verify that both real page views blend along a spreading, particle-traced boundary, without a blank interval, and that the Angels return is distinctly gentler; inspect the frames directly.
2. Review the entire home sequence and dedicated collection at 320, 390, 768 and 1440px. Verify that the homepage no longer repeats its complete catalogue.
3. Review both authentication modes on desktop/mobile, mode changes, password visibility, errors, recovery, verification, keyboard use and retained drafts after a realm change.
4. Check every nav/footer destination and the new help content, search, category filters, stock/prices, bag and checkout.
5. Cover rapid reversal, delayed product navigation, WebGL/context failure, reduced motion and offscreen resource cleanup.
6. Run protected-source verification, type checks, relevant unit tests, production build and browser E2Es. Green tests do not substitute for the creative/visual checks above.


## Final interface refinements

The approved main-section flow remains. A visible wardrobe now delegates the switch to its actual Three.js garments: outgoing and incoming models move along the same persistent rail, with the other realm's active model prepared in advance. No section snapshot covers that scene. Flat text controls and underlined fields replace boxed borders. Search opens beneath the product/collection navigation and is absent from home. The global test banner, shopping-path testing notes and pause button have been removed; checkout retains its truthful payment-simulator disclosure. System reduced motion remains supported.
