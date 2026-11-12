# Angels & Demons: packaging identity pack

Version 1 · 12 November 2026 · Website spec item #36 (packaging continuity), planned for Phase 7 in `docs/revamp/revamp-plan.md`.

**What this is.** A brand identity pack for a designer and a printer: principles, rules for the mark, colour, type and naming, specifications for each piece of packaging, and four true-size vector templates.

**What this is not.** Print-ready artwork. There is no final garment artwork to show, no printer has been chosen, and stock, finishes and final sizes are not agreed. Plan question Q16 (do you also want print-ready box, card, label and tag artwork?) is still open; this pack treats print-ready artwork as a separate job.

**Status tags used throughout**

| Tag | Meaning |
| --- | --- |
| **Decided** | Already settled in the website's brand system (tokens, fonts, mark, copy rules, pair naming) and carried over unchanged. |
| **Proposal** | This pack's recommendation. A designer or printer may adjust it. Nothing here has been ordered. |
| **To confirm** | Open. Collected in section 10.3. |

---

## 1. What is in the pack

| File | What it is |
| --- | --- |
| `docs/brand/packaging-identity-pack.md` | This guide. |
| `assets/brand/packaging/hang-tag.svg` | Hang tag, front and back, Angels (light) palette. Sample piece: Cloud Nine. |
| `assets/brand/packaging/hang-tag-demons.svg` | The same hang tag in the Demons (dark) palette. Sample piece: Sweet Hunger. |
| `assets/brand/packaging/box-label.svg` | Box label, core palette. Sample piece: Cloud Nine. |
| `assets/brand/packaging/insert-card.svg` | Insert card (A6), front and back, core palette. Sample piece: Cloud Nine. |
| `assets/brand/packaging/README.md` | How to edit and export the templates (Inkscape, Illustrator, Figma). |
| `tools/tests/packaging-pack.test.mjs` | Keeps the pack consistent with the mark, tokens, catalogue overlay and copy rules. |

**Sources of truth.** This pack copies from these files and should be updated when they change.

| For | Source |
| --- | --- |
| The mark | `apps/storefront/public/brand/mark-split.svg`, `mark-lite-split.svg`, `brand.json` |
| Colour | `apps/storefront/src/styles/tokens.css` |
| Piece, pair and drop names | `packages/catalog/pairs.json` |
| Copy rules | `apps/storefront/src/content/copy-rules.ts` |
| Fonts | `apps/storefront/public/legacy/preview/fonts/` (files and licences) |

---

## 2. Principles

1. **One idea, two readings.** Every piece belongs to a pair. Packaging says so quietly, every time, using the same words as the website.
2. **Calm, warm, premium.** Space, hairlines and restrained type. Quality is shown through care and construction, never through volume: no bursts, banners, badges or stickers shouting.
3. **The piece wears its side; the order wears both.** Anything that names a piece and travels with the garment (the hang tag) uses that side's palette. Anything that belongs to the order (box label, insert card, sticker, outer packaging) uses the core palette, the same logic as the bag, checkout and confirmation pages on the site, which belong to neither side. *(Proposal that follows decision D1 of the plan.)*
4. **Both sides get equal care.** Same layout, same type, same mark, same quality of finish. Only palette and names change. Neither side is ranked above the other, and neither is presented as better or worse.
5. **Say it plainly.** Names come from `pairs.json`. Copy follows the copy rules (section 8). Nothing on packaging is price-led, offer-led or urgent.
6. **One mark, never altered.** The emblem is used as supplied (section 3).
7. **Print-honest.** Do not state a material, finish or environmental claim that has not been confirmed. The company profile says fabric and construction are still being validated; packaging must not run ahead of that.

---

## 3. The mark

### 3.1 Anatomy *(Decided)*

The emblem is an **angel wing | dagger | demon wing**, read left to right: the angel wing on the left, the dagger upright in the centre, the demon wing on the right. It was traced from the brand board (white puff print and silver embroidery versions) by `tools/brand/extract-logo.py`.

- Three separate shapes with the ids `angel-wing`, `dagger` and `demon-wing`. The templates keep these ids.
- Proportion: viewBox 594 × 430, so height is 0.724 × width.
- Files: `mark-split.svg` (full detail), `mark-lite-split.svg` (simplified, for small sizes), `mark.svg` and `mark-lite.svg` (single path, one colour only).
- The trace comes from a source about 590 px wide. Fine feather detail is limited by that source. A vector master or a higher-resolution source is needed before foil or emboss tooling is made (section 10.3).

### 3.2 Which version to use *(Proposal)*

| Mark width | Use |
| --- | --- |
| 20 mm and above | Full mark (`mark-split.svg`) |
| 10 mm to under 20 mm | Lite mark (`mark-lite-split.svg`) |
| Under 10 mm | No mark. Set the wordmark text ANGELS & DEMONS instead. |

### 3.3 Clear space *(Proposal)*

Let **X** be the width of the dagger at its widest, which is about 11.6% of the mark's width (69 of 594 units). Keep **2X** clear on every side: no text, edges, folds, holes or other graphics inside it. The 4 mm safe zone of the templates applies as well; use whichever is larger.

| Mark width | X | Clear space (2X) |
| --- | --- | --- |
| 10 mm | 1.2 mm | 2.3 mm |
| 20 mm | 2.3 mm | 4.6 mm |
| 26 mm (box label) | 3.0 mm | 6.0 mm |
| 30 mm (hang tag) | 3.5 mm | 7.0 mm |
| 44 mm (insert card) | 5.1 mm | 10.2 mm |

### 3.4 Minimum sizes *(Proposal; to be checked on the real stock with the printer)*

| Treatment | Full mark | Lite mark |
| --- | --- | --- |
| Printed ink on paper or board | 20 mm wide | 10 mm wide |
| Foil, blind emboss or deboss | 25 mm wide | 14 mm wide |

Garment treatments (puff print, embroidery) are set by the garment specification and are outside this pack.

### 3.5 Colour use of the mark

Each mark shape takes a colour. The side palettes copy the tokens `--ad-mark-angel`, `--ad-mark-dagger` and `--ad-mark-demon` from `tokens.css` *(Decided)*. The templates carry these as explicit colours, because a standalone SVG cannot read the site's CSS variables.

**Side-tinted mark (hang tag).** *(Decided)* In print terms this is a two-colour mark: the dagger and the quiet wing share one ink, the side's own wing takes the accent.

| Side and stock | Angel wing | Dagger | Demon wing |
| --- | --- | --- | --- |
| Angels, on Warm Ivory `#f1ebdf` | Wing Gold `#a67c2e` | Umber `#2a241d` | Faded Umber `#b9b3a9` |
| Demons, on Night `#0f0a0c` | Faded Bone `#4e4746` | Bone `#efe3dc` | Crimson `#c43d52` |

The faded wing is the ink at 28% over the stock colour (that is how the site draws it). The hex values above are the flattened result, computed from the tokens, so a template can use one solid colour. On a two-ink job the faded wing can instead be a 28% tint of the dagger's ink; the printer should advise which looks better on the stock.

**Core mark (box label, insert card, sticker).**

| Stock | One-colour | Two-colour *(Proposal)* |
| --- | --- | --- |
| Dark: Black Ink `#0c0a0a` | All three shapes Ivory `#efe7d6` (the core token values) | Wings Ivory `#efe7d6`, dagger Gold `#d8b46a` |
| Light: Ivory `#efe7d6` | All three shapes Black Ink `#0c0a0a` | Wings Black Ink `#0c0a0a`, dagger Antique Gold `#b88a44` |

"One-colour" means one ink or one foil. "Two-colour" means two inks or an ink plus a foil.

### 3.6 Treatments on packaging *(Proposal)*

The garment mark is shown as white puff print and silver embroidery on the brand board. On packaging, echo that without imitating it:

- Raised puff print: blind emboss, or a soft-touch spot gloss.
- Embroidery: metallic foil (silver or gold) or a woven patch.
- Everyday use: flat ink.

Do not fake puff or stitching with drop shadows, bevels or gradients.

### 3.7 What not to do

- Do not separate, re-space, mirror or swap the three shapes. The angel wing is always on the left.
- Do not stretch, skew, rotate, outline or add a stroke.
- Do not add shadows, glows, gradients or textures.
- Do not use colours outside the palettes in section 4, or colour the dagger gold in the side-tinted version.
- Do not redraw, "clean up" or re-trace the mark. Use the supplied files.
- Do not go below the minimum size or inside the clear space.
- Do not place the mark on a photograph or busy pattern unless contrast is clear.
- Do not add extra wings, rings, glows or flames around it, and do not use it as a bullet or pattern.
- Do not use the mark twice on one face.

---

## 4. Colour

### 4.1 Swatches *(Decided; names are working names for this pack)*

Every HEX below comes from `tokens.css`. The side palettes are the same ones the website uses for the Angels and Demons worlds; the core palette is the site's neutral palette.

**Core ("both"): box label, insert card, sticker, outer packaging**

| Name | HEX | Token | Role on packaging |
| --- | --- | --- | --- |
| Black Ink | `#0c0a0a` | `--ad-bg` | Stock and background |
| Charcoal | `#151111` | `--ad-surface` | Panels on black |
| Deep Charcoal | `#1e1818` | `--ad-surface-2` | Second panel tone |
| Ivory | `#efe7d6` | `--ad-ink` | Text and mark |
| Stone | `#b3a79a` | `--ad-muted` | Secondary text |
| Gold | `#d8b46a` | `--ad-accent` | Accent text, foil |
| Antique Gold | `#b88a44` | `--ad-deco` | Hairlines and frames |
| Burgundy | `#6b1424` | `--ad-burgundy` | Optional inside-of-box or tissue colour *(Proposal)* |
| Crimson | `#b4384a` | `--ad-crimson` | Rare accent |

**Angels: hang tag (light stock)**

| Name | HEX | Token | Role on packaging |
| --- | --- | --- | --- |
| Warm Ivory | `#f1ebdf` | `--ad-bg` | Stock |
| Parchment | `#e6dece` | `--ad-surface` | Panels |
| Linen | `#dcd2bf` | `--ad-surface-2` | Second panel tone |
| Umber | `#2a241d` | `--ad-ink` | Text, dagger |
| Taupe | `#6a5e4f` | `--ad-muted` | Secondary text |
| Bronze | `#745530` | `--ad-accent` | Side label (text-safe gold) |
| Champagne | `#c9a15a` | `--ad-deco` | Hairlines, foil |
| Wing Gold | `#a67c2e` | `--ad-mark-angel` | Angel wing |
| Faded Umber | `#b9b3a9` | flattened `--ad-mark-demon` | Quiet demon wing |

**Demons: hang tag (dark stock)**

| Name | HEX | Token | Role on packaging |
| --- | --- | --- | --- |
| Night | `#0f0a0c` | `--ad-bg` | Stock |
| Wine | `#1d0f15` | `--ad-surface` | Panels |
| Deep Wine | `#2a121b` | `--ad-surface-2` | Second panel tone |
| Bone | `#efe3dc` | `--ad-ink` | Text, dagger |
| Dusk | `#c2adaa` | `--ad-muted` | Secondary text |
| Rose | `#d9707c` | `--ad-accent` | Side label (text-safe red) |
| Oxblood | `#8e1b2c` | `--ad-deco` | Hairlines |
| Crimson | `#c43d52` | `--ad-mark-demon` | Demon wing |
| Faded Bone | `#4e4746` | flattened `--ad-mark-angel` | Quiet angel wing |

### 4.2 Pantone and CMYK *(To confirm)*

This pack gives screen HEX values only. **Pantone and CMYK matches are to be confirmed by the printer**: ask for the closest spot or process match to each HEX, and approve them from a physical drawdown or printed swatch on the actual stock. Automatic RGB-to-CMYK conversion can shift dark burgundies and golds noticeably, so do not convert in the design software and treat the HEX as the reference.

### 4.3 Which palette where *(Proposal)*

| Item | Palette |
| --- | --- |
| Hang tag | The piece's side: Angels or Demons |
| Box label | Core |
| Insert card | Core |
| Sticker (tissue seal or mailer) | Core |
| Outer box, mailer, tissue | Core |

### 4.4 Using colour well

- Gold is mostly decorative. For **words**, use the text-safe accents (Gold on core, Bronze on Angels, Rose on Demons). Use the decorative tones (Antique Gold, Champagne, Oxblood) for hairlines, frames, foil and the mark.
- Keep strong contrast between text and stock. Light text on dark stock fills in on press: use weight 500 and the larger minimum sizes in section 5.
- One accent per face. Do not mix Gold and Crimson text on the same face.

---

## 5. Type

**Display and names: Cormorant Garamond. Labels and text: DM Sans.** *(Decided)* These are the families the site uses (the site's CSS calls them `Cormorant` and `DM`).

- Weights in use: Cormorant Garamond 400, 500 and 400 italic; DM Sans 400 and 500. These are the weights the site bundles. Do not use others and do not fake bold or italic.
- Both families are free under the SIL Open Font License 1.1, which allows use in print. The licence texts are in `apps/storefront/public/legacy/preview/fonts/`. The `.woff2` files there are for the web and cannot be installed on a desktop; download the families from Google Fonts or the project pages listed on the site's credits page.
- In design software choose **Cormorant Garamond** and **DM Sans**.

**Fallbacks** (from the site's `--ad-font-serif` and `--ad-font-sans`; the SVG templates use the same lists, with the installable family names first).

| Role | Stack |
| --- | --- |
| Serif | Cormorant Garamond, Cormorant, Georgia, Times New Roman, serif |
| Sans | DM Sans, DM, system-ui, Segoe UI, Arial, sans-serif |

Fallbacks exist only so a template opens legibly on a machine without the fonts. They are wider than Cormorant, so a preview with fallbacks looks tighter than the real thing. **A file sent to print never relies on a fallback**: convert text to outlines or embed the fonts.

### 5.1 Type scale per item *(Proposal)*

1 pt = 0.3528 mm. Sizes are as drawn in the templates.

| Role | Family and weight | Size (pt / mm) | Case and tracking | Used on |
| --- | --- | --- | --- | --- |
| Brand line, ANGELS & DEMONS | DM Sans 500 | 6.5 / 2.3 | Capitals, +0.14em | Tag front, box label, card front |
| Side label (ANGELS, DEMONS) and small labels (YOUR PIECE, SIZE, CARE AND RETURNS) | DM Sans 500 | 6.5 / 2.3 | Capitals, +0.18em | All |
| Display name | Cormorant Garamond 400 | 16 / 5.6 on tag and label; 24 / 8.5 on card | As in `pairs.json`; no tracking | All |
| Drop line and pair line | DM Sans 400 | 6.5 / 2.3 | As written, +0.06em | All |
| Counterpart, "Its other side: …" | Cormorant Garamond 400 italic | 8.5 / 3.0 on tag and label; 14 / 4.9 on card | As written | All |
| Recurring line, "Both are you." | Cormorant Garamond 400 italic on tag and label (9 / 3.2); regular on the card front (25 / 8.8) | See left | As written | Tag front, label, card front |
| Pair idea | Cormorant Garamond 400 | 12 / 4.2 | As written | Card back |
| Body | DM Sans 400 | 8.5 / 3.0, leading 1.7 | Sentence case | Card |
| Fine print and legal | DM Sans 400 | 6 / 2.1 minimum, leading 1.4 | As supplied | Tag back, label, card back |

**Rules**

- Capitals only for the small labels and the brand line. Display names are never set in capitals and never tracked.
- Minimum sizes on stock: DM Sans 5.5 pt, Cormorant Garamond 7 pt. For light text on dark stock: DM Sans 6.5 pt at weight 500, Cormorant Garamond 8 pt.
- Left-aligned or centred; never justified. Do not stretch or condense type.
- Breaking a long counterpart line: if "Its other side: <name>" is wider than the safe zone, break after the colon and keep the same size.

---

## 6. Pair and drop naming on packaging

### 6.1 The five fields *(Decided)*

A piece is named the same way on every item, in this order.

```
ANGELS                          side           small label, accent colour
Cloud Nine                      display name   the largest text
Drop 03 · Desire                drop           "Drop", two-digit number, middle dot, drop name
Pair: Appetite                  pair           the pair's name
Its other side: Sweet Hunger    counterpart    Cormorant italic
```

### 6.2 Rules *(Decided)*

1. **Source.** Take every word from `packages/catalog/pairs.json`: the piece's `displayName`, the drop's `number` and `name`, the pair's `name`, and the counterpart's `displayName`. Never retype from memory.
2. **Never print internal identifiers or the `legacyTitle` field.** Catalogue ids and legacy titles are internal and can contain wording the copy rules forbid.
3. **Side** is written ANGELS or DEMONS, the same words as the site's switch.
4. **Display name** exactly as written, including an ampersand (Fall & Bloom).
5. **Drop** reads `Drop 03 · Desire`, the same format as the site.
6. **Pair** reads `Pair: Appetite`.
7. **Counterpart** always reads `Its other side: <display name>`, the packaging version of the product page's THE OTHER SIDE. Never use "opposite", "twin" or "versus". Name only the piece, not a description of it.
8. **No available counterpart, no line.** If the other half of the pair cannot be bought, leave out the whole line. Never print "coming soon". Today Fall & Bloom has no counterpart, so its tag carries no counterpart line.
9. **Two halves, one layout.** A pair's two tags differ only in side, display name, counterpart, and (on the hang tag) palette. Drop and pair lines are identical.

### 6.3 Current pieces *(from `pairs.json`)*

| Drop | Pair | Angels piece | Demons piece |
| --- | --- | --- | --- |
| Drop 01 · Freedom | Unbound | The Awakening | Fracture |
| Drop 01 · Freedom | Bloom | Dawn Bloom | Night Bloom |
| Drop 01 · Freedom | Fall & Bloom | Fall & Bloom | none yet |
| Drop 02 · Identity | Symmetry | Gilded Symmetry | Dark Symmetry |
| Drop 02 · Identity | Origin | Pearl Origin | Quiet Allure |
| Drop 03 · Desire | Appetite | Cloud Nine | Sweet Hunger |
| Drop 04 · Control | Inner | Inner Radiance | Inner Fire |

### 6.4 Worked example: the two halves of Appetite

```
ANGELS                          DEMONS
Cloud Nine                      Sweet Hunger
Drop 03 · Desire                Drop 03 · Desire
Pair: Appetite                  Pair: Appetite
Its other side: Sweet Hunger    Its other side: Cloud Nine
```

---

## 7. The packaging set

### 7.1 Overview *(sizes, stock and finishes are Proposals)*

| Item | Finished size | Faces | Palette | Mark | Stock *(Proposal)* | Finish *(Proposal)* |
| --- | --- | --- | --- | --- | --- | --- |
| Hang tag | 50 × 90 mm | 2 | Side (Angels light, Demons dark) | Full, side-tinted, 30 mm | 400 gsm uncoated board; ivory for Angels, black through-colour for Demons | Gold foil or blind emboss on the mark; 4.5 mm punched hole |
| Box label | 100 × 70 mm | 1 | Core | Full, one-colour Ivory, 26 mm | Matte uncoated label paper, permanent adhesive | Gold hairline frame, optionally foil |
| Insert card | 105 × 148 mm (A6) | 2 | Core | Full, two-colour Ivory and Gold, 44 mm | 350 gsm black uncoated board | Gold foil on the dagger and brand line; Ivory by foil or opaque screen ink |
| Sticker, optional (tissue seal or mailer) | 40 mm round | 1 | Core | Full, one-colour Ivory, 24 mm, mark only | Matte paper, permanent adhesive | None |

All items: **3 mm bleed** and a **4 mm safe zone** inside the trim line *(Proposal; the printer's own specification wins)*. Only the first three have templates. The sticker is specified here and can get a template once its use is confirmed. The outer box, mailer and tissue are not specified in this pack; their sizes depend on how the garment is folded (section 10.3).

### 7.2 Guides in the templates

Each SVG carries a **Guides** group, hidden before export, with sub-groups that can be toggled one at a time.

| Group id | Shows | Colour |
| --- | --- | --- |
| `guide-bleed` | Bleed edge, 3 mm outside trim | Pink, dashed |
| `guide-trim` | Trim line, the final cut size | Yellow |
| `guide-safe` | Safe zone, 4 mm inside trim | Cyan, dashed |
| `guide-die` | Hole (4.5 mm) and keep-out ring (11 mm), hang tag only | Orange |
| `guide-zones` | Placeholder zones for barcode, size, legal text, QR | Green, dashed |
| `guide-notes` | Face captions and size note | Grey |

Guide colours are for the screen only and are not brand colours. Text inside the zone rectangles is a label, not content.

### 7.3 Layout notes

**Hang tag** *(50 × 90 mm, two faces)*
- Front: the mark, the brand line, a hairline and "Both are you." No piece name on the front, so the front is identical for every piece of a side.
- Back: the five naming fields (6.1), then a barcode zone, a size zone and a legal and care text zone along the bottom.
- The hole is 4.5 mm across, centred, 8 mm from the top edge. Keep text and the mark out of the 11 mm ring around it. Cord or loop attachment is to be confirmed.
- Angels uses light stock and Umber ink. Demons uses dark stock and Bone ink. The layout is identical.

**Box label** *(100 × 70 mm, one face)*
- Left: the mark, brand line and "Both are you." Right: the five naming fields, with the barcode and size zones along the bottom. A hairline frame sits 5 mm inside trim; a vertical hairline divides the two halves.
- One label per box. The outer shipping carton or mailer carries no piece names.

**Insert card** *(105 × 148 mm, two faces)*
- Front: the mark at 44 mm, a hairline, "Both are you.", two short lines of thanks and the brand line.
- Back: YOUR PIECE, the display name, side, drop and pair, the pair's one-line idea, the counterpart with its one-line description, a QR zone with care and support text, and a legal text zone.
- Bracketed text such as `[Care text: to be confirmed]` is a deliberate placeholder. It must be replaced, or the line removed, before anything is printed.

**Sticker** *(40 mm round, optional)*
- The mark alone, centred, 24 mm wide. Clear space 2X is 5.6 mm, which fits inside the circle. No text.

---

## 8. Copy

### 8.1 Rules

- **Follow the copy rules.** The website enforces them in `apps/storefront/src/content/copy-rules.ts`. They rule out religious framing, treating Demons as villains, frightening styling, any moral ranking of the sides, and price-led or offer-led presentation. The test for this pack runs the same rules over this document and the SVG text. The word lists live in that file and are not repeated here.
- **No offer language.** No percentages, no price-led lines, no urgency or scarcity lines ("last chance", "hurry"). If a price is legally required on the tag, print it as plain information (section 10.3).
- **No ranking of the sides.** Angels are not presented as better, and Demons are not presented as worse. Describe each side by what it is about: Angels as warmth, balance and calm; Demons as intensity, release and rebellion.
- **Describe the artwork plainly,** the way the `shortLine` entries in `pairs.json` do ("A wide sky of cream clouds on washed navy. What I want.").
- **Short, concrete, warm.** Second person, no exclamation marks.

### 8.2 Hang tag

Angels, back:

```
ANGELS
Cloud Nine
Drop 03 · Desire
Pair: Appetite
Its other side: Sweet Hunger
```

Demons, back:

```
DEMONS
Sweet Hunger
Drop 03 · Desire
Pair: Appetite
Its other side: Cloud Nine
```

Front, both sides: `ANGELS & DEMONS` and `Both are you.`

### 8.3 Box label

```
ANGELS & DEMONS
Both are you.
ANGELS
Cloud Nine
Drop 03 · Desire
Pair: Appetite
Its other side: Sweet Hunger
```

For the Demons half, swap the side, display name and counterpart as in 6.4.

### 8.4 Insert card

Front (same for both sides):

```
Both are you.
Thank you for choosing a side today.
The other one is still yours.
ANGELS & DEMONS
```

Back, Angels half:

```
YOUR PIECE
Cloud Nine
ANGELS
Drop 03 · Desire
Pair: Appetite
What you want, and what you are told not to.
Its other side: Sweet Hunger
An engraved apple on bone. What I should not want.
```

Back, Demons half:

```
YOUR PIECE
Sweet Hunger
DEMONS
Drop 03 · Desire
Pair: Appetite
What you want, and what you are told not to.
Its other side: Cloud Nine
A wide sky of cream clouds on washed navy. What I want.
```

The pair idea comes from the pair's `idea` field and the counterpart description from the counterpart's `shortLine`.

### 8.5 Other short lines that fit the voice

- `Both are you.`
- `Light & Shadow. Creation & Chaos.`
- `One idea. Two sides.`
- `Open with care.`

---

## 9. Checklist for approving a printer proof

Tick every line before signing off. Record the date and who approved.

**Format**
- [ ] Trim size matches the approved size (section 7.1) and the die-line is the printer's own, not the template guides.
- [ ] Bleed is 3 mm (or the printer's confirmed figure) and artwork reaches the bleed edge on every dark or coloured face.
- [ ] Nothing important sits outside the safe zone or inside the hole's keep-out ring.
- [ ] All guide layers and placeholder zones are removed from the print file.
- [ ] Text is outlined or fonts are embedded; no fallback fonts appear.

**Mark**
- [ ] The mark has all three shapes, the angel wing on the left, undistorted.
- [ ] The mark is at or above the minimum size and has its clear space.
- [ ] Mark colours match section 3.5 for this item.

**Colour and finish**
- [ ] Colours match the approved swatches, checked against a physical drawdown on the real stock, not only on screen.
- [ ] Light text on dark stock is clean and not filled in; small text is legible.
- [ ] Foil, emboss or varnish sits in register and in the right place.
- [ ] Stock weight, feel and colour match the approved sample.

**Words**
- [ ] Every name, drop number, pair name and counterpart matches `pairs.json` for that exact piece.
- [ ] Pair swap check: the Angels and Demons items of one pair differ only in side, display name, counterpart and palette.
- [ ] A piece whose counterpart is not available has no "Its other side" line.
- [ ] No placeholder text in brackets remains.
- [ ] Copy passes the copy rules and contains no offer language.

**Codes and legal**
- [ ] Barcode scans, and the number matches the right piece and size.
- [ ] QR code scans and leads to the confirmed page.
- [ ] Legal and care text is complete and was approved by whoever owns it.

**Production**
- [ ] Quantity per piece and per side is correct, so tags cannot be mixed between Angels and Demons pieces.

---

## 10. Decisions, proposals and open items

### 10.1 Decided

| Topic | Decision | Where it comes from |
| --- | --- | --- |
| The mark | Angel wing, dagger, demon wing; three shapes with fixed ids; files as supplied | `apps/storefront/public/brand/` |
| Palettes | Core, Angels and Demons colours and their HEX values | `tokens.css` |
| Fonts | Cormorant Garamond for display, DM Sans for text; weights 400, 500, 400 italic | `tokens.css`, bundled fonts |
| Label tracking | +0.18em for labels, +0.14em for the brand line | `--ad-track-label`, `--ad-track-brand` |
| Naming | Side, display name, drop, pair, counterpart; wording of each | `pairs.json`, product page |
| Copy rules | The storefront's word and framing rules, enforced by a unit test (religious framing, villain framing, frightening styling, moral ranking, price-led wording) | `copy-rules.ts` |
| Recurring line | "Both are you." | Site copy |

### 10.2 Proposals (this pack)

- Item set: hang tag, box label, insert card, optional sticker.
- Sizes: 50 × 90 mm, 100 × 70 mm, 105 × 148 mm, 40 mm round; hole 4.5 mm at 8 mm.
- 3 mm bleed, 4 mm safe zone, clear space 2X, minimum mark sizes.
- Palette per item (side for the hang tag, core for the rest).
- Core two-colour mark (Ivory with a Gold dagger).
- Stock and finish suggestions in 7.1 and mark treatments in 3.6.
- The type scale in 5.1.

### 10.3 To confirm

| # | Open item | Why it matters |
| --- | --- | --- |
| 1 | **Printer** and proof method (digital proof, wet proof, press check) | Every size, stock and finish below depends on their equipment. |
| 2 | **Stock**: type, weight, black through-colour board, adhesive | Light-on-dark and uncoated finishes behave differently per stock. |
| 3 | **Finishes**: foil colours, emboss or deboss, spot gloss; how light ink is printed on black (foil, opaque screen ink or white underprint) | Standard digital and offset inks cannot print light on a dark stock without one of these. |
| 4 | **Final sizes**: hang tag, box label, insert card, sticker; outer box and mailer dimensions; hole size and attachment (cord or loop) | The proposals are starting points. The box depends on how the garment is folded. |
| 5 | **Pantone and CMYK matches** for every swatch | HEX values are screen references only. |
| 6 | **Vector master** of the emblem, or a higher-resolution source | The current mark is a trace from a source about 590 px wide; foil and emboss tools need clean vector art. |
| 7 | **Barcodes**: the standard and number source, one per piece or per size, and position | Needed for stock control and retail. The templates only reserve a zone. |
| 8 | **Legal text**: price (MRP), net quantity, maker or packer name and address, country of origin, fibre content, care symbols, customer-care contact; which items carry which, and which belong on a sewn label | May be required for goods sold in India. Confirm with a legal or compliance adviser. |
| 9 | **Care text, support contact, QR destination**: the same facts the website is waiting on (`care.instructions`, `support.email`, `size.chart`, `pricing.final` in `apps/storefront/src/content/facts.ts`) | The insert card and tag back cannot be finalised without them. |
| 10 | Does the insert card carry an invitation to **A&D After Hours**, and in what words? | After Hours scope is open (plan Q6). The plan keeps any early-access message separate from the community invitation. |
| 11 | **One insert card per piece or per order**; quantities and minimum order | Affects cost and the pair-swap check. |
| 12 | **Environmental or material claims** on packaging | None should be printed until they can be evidenced. |
| 13 | **Print-ready artwork**: in scope or separate? (plan Q16) | This pack stops at identity and templates. |
| 14 | **Sticker template**: wanted, and for what use? | Specified in 7.1, no SVG yet. |
| 15 | **Sewn garment labels** | Separate from the tag and not covered here. |

---

## 11. Keeping the pack current

- If `pairs.json` changes a name, drop or counterpart, update the tables in section 6 and the sample text in the templates.
- If `tokens.css` changes a colour, update section 4 and the template fills.
- The test `tools/tests/packaging-pack.test.mjs` checks that the SVGs are well formed, true-size in millimetres, use the traced mark paths with their three ids, carry bleed and safe-zone guides, use documented colours and real piece names, that this document mentions every file, and that the copy rules pass. Run it with `node --test tools/tests/packaging-pack.test.mjs`. It also runs as part of `npm test`.
