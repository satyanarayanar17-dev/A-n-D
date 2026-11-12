# A&D website revamp — implementation plan

**Status: DRAFT for your approval. No code has been changed.**

Sources (both read in full):

- *Angels and Demons — Company Profile V04*, November 2026 (5 pages)
- *A&D Website Master Change Specification* (40 numbered changes, the Final Website Flow and the Master Principle)

Spec item numbers are written as **#n** throughout.

---

## 1. What the documents ask for

The site stops being "an online T-shirt shop" and becomes **the digital home of A&D**: a world built around *two sides of one person* ("Both are you").

- Every T-shirt belongs to an **Angel + Demon pair** built on one human theme (Freedom, Identity, Desire, Control…).
- The brand is **not** religion, heaven/hell, good-vs-evil or horror. Angels = warmth, balance, purpose, calm strength. Demons = intensity, rebellion, freedom, release, power.
- The journey does not end at checkout: **Clothing → Identity → Community → Participation → Return.** After the first purchase customers are invited into the private **A&D After Hours** community, which votes on what is made next.
- Visual tone is dark, minimal, luxury-editorial; photography is real people; motion is subtle; quality is shown through construction detail, not discounts.

The profile adds two facts that constrain the website:

1. Fabric and construction are **still being validated** (220 vs 240 GSM, Giza/long-staple cotton under exploration, four-thread overlock, coverstitch hems, rib collar, ≤3 % shrinkage benchmark after five washes). The site must not state these as final.
2. Early shopping access for a launch, *if offered*, is communicated **separately** from the community invitation.

---

## 2. Where the site is today

Built from the code in `apps/storefront` and `apps/commerce`:

| Area | Today | Gap against the spec |
| --- | --- | --- |
| Home | AI-generated campaign photo of two models wearing the "Heaven looks good on you." tee, then the 3D Living Wardrobe rail | #1 requires removing characters, T-shirts and religious wording from the opening; no "Choose Your Side" screen exists |
| Sides | Binary `angels` / `demons` (cookie `ad-realm`); nav toggle is a gold **halo-and-leaf** sculpture; particle transitions | Needs a third neutral state ("both") and a plainer ANGELS \| DEMONS switch (#23); the halo reads religious |
| Catalogue | 13 pieces, **7 Angels / 6 Demons**, no pair, drop or theme data. Names include *Heaven Worn, Divine Origin, Halo Theory, Sweet Sin, Wicked Symmetry, Rapture* | Pairing (#7), drops (#9) and non-religious positioning (#4, #5) all need new data and likely new display names |
| Shop | `/collections?realm=` per side, filter by style, sort | #19 needs one **Shop All** with ALL \| ANGELS \| DEMONS and visible pairs |
| Product page | Gallery (3D/front/back/texture), buy box, "About this preview" note | No story, no counterpart, no size-guide link, no delivery info, no quality story (#8, #10, #29, #30, #37) |
| Bag | Slide-in drawer plus `/cart` page; bag survives switching sides (Vendure session) | Add collection name, side distinction, shipping estimate, mini-cart buttons (#24, #25) |
| Checkout | **Requires a verified account** (redirects to sign-in). Simulated payment. One fixture delivery method (INR 50), India only. Fixture price INR 1,999 | Guest checkout (#26); real payment and real delivery rules need decisions |
| Confirmation | Payment simulator then account order list | No confirmation page or community bridge (#27) |
| Footer / help | Shop, Account, Customer care; one help page that says the size chart and policies "are not supplied in this preview" | New footer, FAQs, size guide, shipping, returns, track order, privacy, terms, newsletter, social (#28–30) |
| Missing entirely | Lookbook, Our Story page, The A&D System, After Hours / community, newsletter | #13–18 |
| Keep | Vendure backend (cart, orders, returns, refunds, operations dashboard), 3D garment pipeline, account system, bundled fonts (Cormorant Garamond + DM Sans, which already match #33), security work | — |

Also relevant: `robots: noindex` is set site-wide, the catalogue package has a unit test that pins the approved 13 products, and `dist/` is hash-verified by `npm run build`. The revamp must not edit `dist/`.

---

## 3. Design decisions I propose (please confirm or change)

**D1 — Three-state "side" model.** `angels | demons | both`. The opening, Shop All, Lookbook, Our Story, The A&D System, After Hours, bag, checkout and confirmation are *both* (core palette: black, charcoal, ivory, gold, burgundy). Angels and Demons worlds tint everything inside them. A cookie remembers the last world but never forces a visitor to stay in it (#3, #6). Internally the code keeps the identifier `realm`; only the UI language changes.

**D2 — Drops are Vendure Collections; pairs are a product field.** A Drop (DROP 01 — FREEDOM) is a native Vendure collection with custom fields (drop number, Angel line, Demon line, idea copy, status `live | upcoming`). Each product gets a `counterpart` field pointing at its other half, validated both ways. Adding DROP 05 is then an admin task, not a code change (#9). The `upcoming` status drives the "NEXT DROP" step of the flow.

**D3 — Catalogue overlay, not catalogue edits.** New `packages/catalog/pairs.json` carries display names, drop, counterpart and story text per piece. Original IDs, artwork and `dist/` stay untouched, so source verification and the catalogue unit test keep working.

**D4 — Content pages live in the repo as reviewed content files** (Our Story, The A&D System, FAQs, Size Guide, Shipping, Returns, Privacy, Terms, Lookbook entries). No CMS in v1 unless you say you need non-developer editing.

**D5 — After Hours is a new Vendure plugin plus storefront routes.** Entities: member (level), poll and vote, idea submission, event and RSVP, fit post (moderated). A customer becomes MEMBER automatically when their first order is paid; staff promote to INSIDER, CREATOR, CITY HOST from the existing operations dashboard (#15–18).

**D6 — Guest checkout with "claim your place".** Checkout works with just an email. The confirmation page then offers to create an account from that email, which is also the door into After Hours.

**D7 — Opening and worlds are art-directed in code.** Abstract light against darkness (gradients, soft light, restrained particles); no photographs required to launch. Photography is built as **slots** with fixed aspect ratios that real images drop into.

**D8 — Copy guardrails as an automated test.** A lint test scans storefront strings for words the spec forbids us to lean on (heaven, holy, divine, halo, sin, hell, devil, evil, wicked, rapture, horror, sale, % off, flash…) and for "good people vs bad people" framing. The brand name itself is exempt. List is configurable.

**D9 — Route map.**

```
/                       Choose Your Side (opening)
/angels   /demons       the two worlds (atmosphere, statement, Living Wardrobe, drops)
/shop                   Shop All  (?side=all|angels|demons  &drop=)
/drops/[slug]           one human theme, both pieces
/products/[slug]        story + THE OTHER SIDE
/lookbook               editorial looks + SHOP THIS LOOK
/our-story  /the-system
/after-hours            public teaser;  members: /after-hours/{home,vote,ideas,events,fits}
/cart  /checkout  /order/[code]
/help/faqs  /help/size-guide  /help/shipping  /help/returns  /track
/privacy  /terms        /account (existing)
```
Old URLs (`/collections`, `/help#…`) redirect to the new ones.

---

## 4. Phases

Sizes are relative effort (S < M < L < XL), not calendar time. Each phase ends with a review gate where you see it running before the next phase starts.

### Phase 0 — Decisions and content inputs (you) — *gating*
Answer section 7. Start the long-lead items now: photography, policies, legal text, payment provider.

### Phase 1 — Foundation (M)
- Design tokens: three palettes (#34), serif + sans hierarchy, spacing, letter-spacing, line height (#33), graphic language rules (#35), motion rules (#32).
- Side model D1, cookie, ANGELS | DEMONS switch (#23).
- Data model D2/D3: custom fields, Drop collections, `pairs.json`, seed update, **pair-integrity test** (every piece has exactly one counterpart on the other side, both directions).
- Content guardrails D8; route skeleton and redirects D9.
- Shared components: PairCard, SideSurface, PhotoSlot, editorial section blocks.
- Test harness reset (see section 8).

### Phase 2 — Opening and the two worlds (L)
- `/` Choose Your Side: abstract light-vs-dark split, meeting point in the centre, headline CHOOSE YOUR SIDE, line LIGHT & SHADOW. CREATION & CHAOS., short A&D explainer, BOTH ARE YOU (#1–3, #6).
- `/angels` and `/demons`: headings, supporting lines, ENTER ANGELS ↗ / ENTER DEMONS ↗, atmospheres (#4, #5, #21, #22), Living Wardrobe kept and restyled as an editorial rail (#20).
- Side switching changes environment, selection and storytelling; bag untouched (#23).
- Motion pass: subtle fades, slow transitions, soft background movement; feather-like drift for Angels, restrained petals/embers/smoke for Demons; no flashing (#32). Existing particle transitions are toned down.
- Mobile-first layouts for all of the above (#31).

### Phase 3 — Shop, drops and product (L)
- `/shop` with ALL | ANGELS | DEMONS and drop filter; pair relationship visible on cards (#19).
- `/drops/[slug]` pages (#9).
- Product page rebuilt: THE IDEA → ANGEL interpretation → DEMON interpretation → THE OTHER SIDE with one-click swap that keeps the chosen size (#7, #8, #10).
- Gallery spec: front, back, close-up, fabric, construction, on-body, one image ratio system (#12); existing 3D/texture views stay.
- Quality module for construction details (#37), size-guide link and delivery/returns summary on every product (#29, #30). No sale or discount styling anywhere (#38).

### Phase 4 — Purchase flow (L)
- Mini-cart drawer after Add to Bag: product, quantity, total; Continue Shopping / View Bag / Checkout (#25).
- Bag: image, name, drop/collection, side badge, size, quantity, price; subtotal, shipping, total; adjust, remove (#24).
- Guest checkout, premium and low-noise, with customer, address, delivery and payment (#26).
- `/order/[code]`: order number, products, payment status, delivery address and information, then **WELCOME TO A&D AFTER HOURS** (#27, #39).
- `/track` for guests (order code + email).
- Transactional email for confirmation and community invitation.

### Phase 5 — Editorial and information pages (M–L)
- Our Story (#14), The A&D System, Lookbook with SHOP THIS LOOK (#13).
- FAQs, Size Guide, Shipping, Returns (#29, #30), Privacy, Terms.
- Footer with SHOP / A&D / HELP / LEGAL, social links, newsletter signup (#28).

### Phase 6 — After Hours (XL)
- Gated area, member levels, "WHAT SHOULD WE CREATE NEXT?" voting on themes and pairings, idea and creative submissions, events with RSVP, Angel-vs-Demon styling challenges, fit sharing with moderation (#15–18).
- Staff tools in the operations dashboard: promote levels, moderate, open/close polls, publish events.
- "NEXT DROP" teaser and notify-me, and return prompts (the flow's last two steps).

### Phase 7 — Hardening and launch readiness (M)
- Rewrite of UI end-to-end tests, accessibility pass (contrast on burgundy/black, keyboard, reduced motion), performance on mid-range phones, motion audit against #32.
- Brand identity pack for packaging (#36).
- Launch checklist: remove `noindex`, analytics, legal review, real payment, production gates already listed in `docs/development/security-baseline.md`.

---

## 5. Traceability — every spec item, where it lands

| # | Requirement | Phase | Delivered as | Needs from you |
| --- | --- | --- | --- | --- |
| 1 | Opening screen: dark, abstract, no characters/tees/religious imagery, gold vs burgundy, centre meeting point | 2 | `/` | Art-direction approval |
| 2 | CHOOSE YOUR SIDE + supporting line + short explainer, understood in seconds | 2 | `/` copy | Copy approval |
| 3 | BOTH ARE YOU as recurring line; never force an identity | 1–2 | Neutral state D1, shared component | — |
| 4 | Angels: warmth/balance/purpose; heading, supporting line, ENTER ANGELS ↗ | 2 | `/angels` | Product-name decision (Q2) |
| 5 | Demons: intensity/rebellion/freedom; heading, supporting line, ENTER DEMONS ↗ | 2 | `/demons` | Q2 |
| 6 | One person, two expressions; never good vs bad | 1 | Copy system + lint D8 | — |
| 7 | Every T-shirt in an Angel/Demon pair; core feature | 1, 3 | Data D2/D3, PairCard | **Pair mapping (Q1)** |
| 8 | THE OTHER SIDE on every product; one-click swap | 3 | Product page | — |
| 9 | Drops 01–04; future themes without architecture change | 1, 3 | Drop collections, `/drops` | Which pieces in which drop (Q1) |
| 10 | Product storytelling: Idea, Angel, Demon, Other Side | 3 | Product page | Story copy per pair (I draft) |
| 11 | Real-people website photography | 0, 2, 5 | PhotoSlots + brief | **Photography (Q14)** |
| 12 | Front/back/close-up/fabric/construction/on-body; consistent ratios | 3 | Gallery spec + shot list (appendix A) | **Photography (Q14)** |
| 13 | Lookbook as editorial; Angels/Demons split; SHOP THIS LOOK | 5 | `/lookbook` | **Photography**, look tagging |
| 14 | Our Story: why, Both are you, A & D, pairs, clothing as entry point | 5 | `/our-story` | Copy approval, founder details (Q15) |
| 15 | After Hours: private continuation, invite after first purchase, one shared community | 6 | After Hours plugin | Scope (Q6), email (Q7) |
| 16 | Levels: Member, Insider, Creator, City Host | 6 | Roles + dashboard | Promotion criteria (Q6) |
| 17 | WHAT SHOULD WE CREATE NEXT?: votes, suggestions, submissions | 6 | Polls and submissions | — |
| 18 | Experiences: photo walks, workshops, runs, listening sessions, music; styling challenges | 6 | Events + RSVP, challenges | City list (Q6) |
| 19 | Shop All, filters ALL/ANGELS/DEMONS, pairs visible | 3 | `/shop` | — |
| 20 | Keep Living Wardrobe, editorial feel, side-specific | 2 | Existing 3D rail restyled | — |
| 21 | Angels atmosphere: ivory, champagne, gold, soft shadow, no wings | 2 | `/angels` | — |
| 22 | Demons atmosphere: black, burgundy, wine; smoke; no horror | 2 | `/demons` | — |
| 23 | Persistent ANGELS \| DEMONS; switching changes environment, selection, story; bag persists | 1–2 | Switch + regression test | Switch style (Q4) |
| 24 | Bag: image, name, collection, size, qty, price; both sides; subtotal/shipping/total | 4 | `/cart` | Shipping rules (Q8) |
| 25 | Mini-cart with three buttons | 4 | Drawer | — |
| 26 | Simple premium guest checkout | 4 | `/checkout` | **Payment provider (Q9)** |
| 27 | Confirmation + WELCOME TO A&D AFTER HOURS | 4 | `/order/[code]` | — |
| 28 | Footer groups, social, newsletter | 5 | Footer | Links, provider (Q13) |
| 29 | Size guide, linked from every product | 5 (page), 3 (link) | `/help/size-guide` | **Measurements (Q11)** |
| 30 | Shipping/returns clear, on product pages | 5, 3 | Help pages + product summary | **Policies (Q10)** |
| 31 | Dedicated mobile experience | all, 7 | Mobile-first builds, test matrix 390/768/1440 | — |
| 32 | Subtle motion, no flashing/excess particles | 2, 7 | Motion rules, audit | — |
| 33 | Serif for brand moments, sans for UI | 1 | Tokens (fonts already bundled) | — |
| 34 | Colour system | 1 | Tokens | — |
| 35 | Graphic language: minimal symbols, pairs, negative space, thin lines | 1 | Component rules | Symbol approval |
| 36 | Packaging continuity | 7 | Brand identity pack | Scope (Q16) |
| 37 | Quality shown through construction, not "premium" | 3 | Quality module | **What may be claimed (Q11)** |
| 38 | No discount-led presentation | 1, 3 | No sale components, lint | — |
| 39 | Clothing → Identity → Community → Participation → Return | 4, 6 | Confirmation bridge, After Hours | — |
| 40 | Digital home of A&D, not a T-shirt shop | all | Acceptance test: "5-second test" with new viewers | — |

**Final website flow → routes**

| Flow step | Route / feature |
| --- | --- |
| OPEN → CHOOSE YOUR SIDE | `/` |
| ANGELS · BOTH ARE YOU · DEMONS | `/angels`, `/` centre, `/demons` |
| ANGEL WORLD / DEMON WORLD | `/angels`, `/demons` |
| SHOP / LIVING WARDROBE | `/shop`, wardrobe rail inside each world |
| DROP / HUMAN THEME | `/drops/[slug]` |
| ANGEL PIECE ⇄ DEMON COUNTERPART | `/products/[slug]` pair swap |
| PRODUCT STORY | product page sections |
| ADD TO BAG → CHECKOUT → ORDER CONFIRMATION | mini-cart, `/cart`, `/checkout`, `/order/[code]` |
| WELCOME TO A&D AFTER HOURS → COMMUNITY + EVENTS + VOTING | `/after-hours/*` |
| NEXT DROP → RETURN | `upcoming` drop teaser, notify-me, member notifications |

---

## 6. Things in the documents that conflict or are unclear

1. **Wings vs feathers.** #21 says avoid literal wings; #32 allows "feather-like atmosphere". *Interpretation:* soft drifting feather particles are fine; no wing shapes, no halos.
2. **Retain Living Wardrobe (#20) vs remove T-shirt imagery from the opening (#1).** *Interpretation:* the opening is abstract; garments appear only after entering a world.
3. **Publish construction detail (#37) vs materials still unvalidated (profile).** Needs your ruling (Q11).
4. **Guest checkout (#26) vs invite "after their first purchase" (#15).** Solved by D6.
5. **"The A&D System" appears in the footer (#28) but is never defined.** Assumed to be the explainer for sides, pairs, drops and After Hours (Q17).
6. **13 pieces (7 Angels, 6 Demons) vs 4 drops of pairs.** Cannot be reconciled without your decision (Q1).
7. **The existing hero and the nav halo-leaf icon** conflict with #1 / #4 (halo is religious-coded). Both go unless you say otherwise.
8. **Early access vs community.** The profile says these are communicated separately; the plan keeps them separate (no "early access" wording inside the After Hours invitation).

---

## 7. Questions for you

Answers to **Q1–Q5 and Q17** are needed before Phase 1 ends. The rest can follow, but Q8–Q13 are launch blockers.

**Product and pairing**
1. **Pair mapping and launch set.** The 13 existing designs do not form pairs and there are four drops. Which Angel pairs with which Demon, which drop does each pair belong to, and what happens to the unpaired Angel (hold for a later drop, or design a Demon counterpart)? Obvious candidates: *Fall & Bloom ↔ Night Bloom*. *My default:* I draft a mapping from the artwork for your approval, and launch only complete pairs.
2. **Product names and slogans.** *Heaven Worn, Divine Origin, Halo Theory, Sweet Sin, Wicked Symmetry, Rapture, Quiet Temptation* and the printed slogan "Heaven looks good on you." read as religious or horror-coded. Keep or rename? *My default:* rename through the display-name overlay; artwork and IDs stay. (Changing wording printed on a garment is your call.)

**Experience**
3. **Opening behaviour.** Always show Choose Your Side at `/`, or skip it for returning visitors? *Default:* always shown, with a "Continue as Angels/Demons" shortcut.
4. **Switch style.** Plain ANGELS | DEMONS text switch, or keep the sculptural icon (halo-and-leaf for Angels)? *Default:* text switch with a small neutral mark.
5. **Neutral pages.** Shop All, Lookbook, Story, bag and checkout use the neutral core palette instead of a side. OK?

**After Hours**
6. **v1 scope.** *Default:* gated hub with member levels, voting, idea submissions, events with RSVP and moderated fit sharing; open-ended discussion threads later. Who moderates? Which cities first? Any age limit or consent wording? Live at launch or shortly after?
7. **Email provider** for order confirmation, invitations and the newsletter (SMTP, Resend, SES, Klaviyo…). One provider for all?

**Business facts (launch blockers)**
8. **Market and delivery.** India-only in INR? Shipping regions, rates, delivery windows, cash on delivery?
9. **Payment provider** (for example Razorpay or Stripe), and does the revamp include the real integration? Today's checkout is a simulator.
10. **Policies.** Return window, exchange process, eligible products, refunds; who supplies Privacy and Terms text?
11. **Sizes and material claims.** Measurement chart per size? What may the site state about fabric and construction while samples are unvalidated? *Default:* publish "our specification" with a visible note that the final material is confirmed after sample testing.
12. **Pricing.** Current price is a INR 1,999 fixture. Real prices?
13. **Brand basics.** Social links, support email, domain, analytics, newsletter provider.

**Content and assets**
14. **Photography.** Is a shoot planned, and when? *Default:* launch with the abstract art direction and ready-made photo slots; I supply a shot list (appendix A). The current AI-generated hero photos are removed from the opening.
15. **Copy.** Shall I draft all copy (opening, worlds, Our Story, pair stories, FAQs) from the profile for you to edit? Do you want your name or photo on Our Story? Do you need a CMS or are reviewed content files enough?
16. **Packaging (#36).** A brand identity pack (tokens, pair marks, naming system, template specifications) is planned. Do you also want print-ready box, card, label and tag artwork, or is that separate?
17. **"The A&D System"** is assumed to be the explainer page for sides, pairs, drops and After Hours. Correct?
18. **Restyle scope.** The current "Instinct" look is replaced everywhere; only the 3D wardrobe technology is retained. OK?

---

## 8. Quality, testing and risks

**Testing.** *Correction (Phase 7):* an earlier draft of this plan said the repo had 36 browser end-to-end tests. The real figure before the revamp was **40**: 8 API/commerce tests and 32 UI tests. The 8 API ones stayed (the backend contract did not change); the 32 UI ones asserted the old hero and wardrobe wording and the suite was **rewritten** for the new routes, so none survive as they were. The current suite (228 tests in 19 files, including the responsive matrix at 390 / 768 / 1440, the axe accessibility pass, the keyboard and reduced-motion checks, and the page-weight assertions) is described in [docs/development/e2e.md](../development/e2e.md). New tests written for the revamp: pair integrity; bag survives side switching; guest checkout through confirmation; After Hours gating by paid order; copy lint; reduced-motion; widths 390 / 768 / 1440.

**Risks.**

| Risk | Mitigation |
| --- | --- |
| After Hours grows into a social network (moderation, privacy, safety) | Fixed v1 scope in Q6; discussions later |
| No real photography at launch makes the site feel unfinished | Abstract art direction; fixed-ratio slots; shot list; explicit holding states |
| Claims about fabric before sample validation | Q11 ruling; claims live in one content file |
| 3D scene and particles conflict with "restrained" and hurt mobile | Motion audit; cap particles; reduced-motion and no-WebGL paths already exist and are kept |
| Payment, legal and security gates already documented as production blockers | Tracked in launch checklist; not hidden by the visual work |
| Editing protected source | Overlay approach D3; `dist/` untouched; `verify:source` stays green |

**Implementation note.** `apps/storefront/AGENTS.md` warns that this project's Next.js version has breaking changes from what is commonly known; the relevant guides in `node_modules/next/dist/docs/` are read before storefront code is written.

---

## Appendix A — photography shot list (to brief a photographer)

**Website / lookbook (real people, natural, intimate, cinematic):**
- Opening and world mood: one portrait per side that is *not* a character costume — a person, light or shadow, no props with religious meaning.
- One *same person, both sides* sequence per drop: the same person in the Angel piece and the Demon piece (supports "Both are you").
- Styling looks for Angels and Demons separately, plus a handful of mixed looks.

**Per product (consistent ratio, e.g. 4:5):** front flat, back flat, collar/rib close-up, print close-up, fabric texture macro, seam/hem construction detail, on-body front, on-body back/side. With 13 pieces this is up to about 104 product images; with 8 launch pieces about 64.

## Appendix B — proposed copy-lint word list (editable)

heaven, heavenly, holy, divine, halo, sacred, saint, angelic wings, hell, devil, satan, evil, wicked, sin, sinful, rapture, damned, horror, monster, sale, flash sale, % off, discount. The brand name "Angels & Demons" and the literal side names ANGELS / DEMONS are exempt.
