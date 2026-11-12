# Packaging templates

True-size vector templates for the A&D packaging identity pack (website spec item #36). The full guide is `docs/brand/packaging-identity-pack.md`; read it first. These are **templates, not print-ready artwork**: sizes, stock and finishes are proposals until a printer confirms them, and the sample text is placeholder copy.

| File | What it is | Faces | Trim size | Palette |
| --- | --- | --- | --- | --- |
| `hang-tag.svg` | Hang tag, Angels. Sample piece: Cloud Nine | front and back | 50 × 90 mm | Angels (light) |
| `hang-tag-demons.svg` | Hang tag, Demons. Sample piece: Sweet Hunger | front and back | 50 × 90 mm | Demons (dark) |
| `box-label.svg` | Box label. Sample piece: Cloud Nine | one | 100 × 70 mm | Core |
| `insert-card.svg` | Insert card (A6). Sample piece: Cloud Nine | front and back | 105 × 148 mm | Core |

## How the files are built

- **Units are millimetres.** The `viewBox` is in mm (1 user unit = 1 mm) and `width` / `height` carry the same numbers with an `mm` unit. Open the file at 100% and it is true size.
- **Faces sit side by side** on one canvas with a 10 mm margin and a 14 mm gap. Each face is its own bleed box:

| File | Face | Bleed box on the canvas (x, y, width, height, in mm) | Trim box |
| --- | --- | --- | --- |
| `hang-tag.svg`, `hang-tag-demons.svg` | Front | 10, 10, 56 × 96 | 13, 13, 50 × 90 |
| `hang-tag.svg`, `hang-tag-demons.svg` | Back | 80, 10, 56 × 96 | 83, 13, 50 × 90 |
| `box-label.svg` | Label | 10, 10, 106 × 76 | 13, 13, 100 × 70 |
| `insert-card.svg` | Front | 10, 10, 111 × 154 | 13, 13, 105 × 148 |
| `insert-card.svg` | Back | 135, 10, 111 × 154 | 138, 13, 105 × 148 |

- **Layers.** Top-level groups are marked as Inkscape layers: `front` and `back` (or `label`) for the artwork, and `guides` on top. Other tools show them as groups.
- **Guides** live in the `guides` group, which must be hidden before export. Inside it, each can be toggled alone: `guide-bleed` (pink, 3 mm outside trim), `guide-trim` (yellow, final cut), `guide-safe` (cyan, 4 mm inside trim), `guide-die` (orange, hang tag hole and its 11 mm keep-out ring), `guide-zones` (green, barcode, size, legal text and QR placeholders) and `guide-notes` (captions). Guide colours are screen-only.
- **The mark** is the traced vector from `apps/storefront/public/brand/mark-split.svg`, with the same path data and the same three ids: `angel-wing`, `dagger`, `demon-wing`. It sits in a group with id `mark` that scales and positions it. Each path carries an explicit `fill` (the site's CSS variables are not available in a standalone file) and a `data-token` attribute naming the site token it copies. One mark per file, so the ids stay unique. Keep the ids if you edit.
- **Colours** are the HEX values in section 4 of the guide, copied from `tokens.css`. The faded wing is a flattened tint (see section 3.5 of the guide).
- **Text** is live text with explicit `font-family`, `font-size` (in mm), `font-weight` and `letter-spacing`. The font lists are `'Cormorant Garamond', Cormorant, Georgia, 'Times New Roman', serif` and `'DM Sans', DM, system-ui, 'Segoe UI', Arial, sans-serif`. The fallbacks are wider than the real fonts, so a preview without the fonts looks tighter than the final.

## Before you edit

Install the fonts **Cormorant Garamond** (Regular, Medium, Italic) and **DM Sans** (Regular, Medium). Both are free under the SIL Open Font License and are available from Google Fonts. The `.woff2` files in the website cannot be installed on a desktop.

## Editing the text

All piece text comes from `packages/catalog/pairs.json`. The text elements have ids so you can find them (Edit > Find in Inkscape, the Layers panel in Illustrator, the layer list in Figma).

| Element id | Content | Source in `pairs.json` |
| --- | --- | --- |
| `piece-side` | ANGELS or DEMONS | The piece's side |
| `piece-name` | Display name | `pieces.<id>.displayName` |
| `piece-drop` | `Drop 03 · Desire` | The drop's `number` (two digits) and `name` |
| `piece-pair` | `Pair: Appetite` | The pair's `name` |
| `piece-counterpart` | `Its other side: <display name>` | The counterpart's `displayName` |
| `size-value` | Size, for example `M` | Set per item (stamp or sticker later) |
| `counterpart-line`, `pair-idea` (insert card) | Counterpart description, pair idea | The counterpart's `shortLine`, the pair's `idea` |

If a piece's counterpart is not available, delete the `piece-counterpart` element. Do not print "coming soon". To make the Demons version of the box label or insert card, change the side, name and counterpart text; the core palette stays the same. For a Demons hang tag, start from `hang-tag-demons.svg`.

Text in square brackets (for example `[Care text: to be confirmed]`) is a deliberate placeholder: replace it or delete the line before printing. Never print internal catalogue ids or legacy titles.

## Exporting for a printer

Do these steps in any tool: hide the `guides` layer, convert all text to outlines (or embed the fonts), and export **one page per face** at the **bleed box** size listed above, not the whole canvas. Colour: the files are RGB. Ask the printer for their CMYK or spot-colour matches before converting (section 4.2 of the guide). Use the printer's own PDF preset and die-line.

### Inkscape (1.2 or later)

1. Open the file. In the Layers and Objects dialog hide `guides`.
2. Select everything with Edit > Select All in All Layers, then Path > Object to Path (Shift+Ctrl+C) to outline text.
3. Add one page per face with the Pages tool, typing the x, y, width and height from the table (units mm).
4. File > Save a Copy, choose PDF, and export all pages (or the current page for each face). Menu names vary between versions.
5. For a quick preview, use Export with a custom area in mm.

### Adobe Illustrator

1. File > Open the SVG. If asked about missing fonts, install them first.
2. The groups import as layers named by id. Hide or delete the `guides` layer.
3. Create one artboard per face with the Artboard tool, typing the X, Y, width and height from the table. Check the imported size: the whole canvas should read 146 × 116 mm for a hang tag (Illustrator may express this in points).
4. Select all, Type > Create Outlines.
5. File > Save a Copy as PDF using the printer's preset. Tick "Use document bleed settings" and set bleed to 3 mm if you work from the trim size instead.
6. Do not convert to CMYK until the printer has supplied their matches.

### Figma

Figma has no millimetre unit, so use it for review and layout, not for the final print file.

1. Drag the SVG onto the canvas. Check the frame size after import: at 96 dpi, 1 mm is 3.7795 px, so the 56 × 96 mm hang tag bleed box should be about 211.7 × 362.8 px. Rescale if it is not.
2. Layers keep their ids as names. Hide `guides`.
3. Install the two fonts locally first, or Figma will substitute them.
4. Send the printer a PDF from Inkscape or Illustrator, not a Figma export.

## Checks

`node --test tools/tests/packaging-pack.test.mjs` verifies that each SVG is well-formed, is true-size in mm, uses the traced mark paths with the three ids, has bleed and safe-zone guides, uses documented colours and real piece names, and that the copy rules pass. It also runs inside `npm test`.
