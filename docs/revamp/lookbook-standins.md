# Lookbook stand-in images, and how real photography replaces them

The Lookbook (`/lookbook`) is built to show real people. Until that photography exists, it uses the two
existing concept photographs (two models in **Cloud Nine** and in **Inner Fire**) cut into a run of
looks. This is a decision by the founder, and it is **temporary**:

- every stand-in is flagged `"standIn": true` and shows a **Temporary image** tag on the picture itself;
- the page shows a "Temporary imagery" notice, and `/credits` discloses that the people in the images
  are concept images, not real people;
- both the notice and the credit disappear on their own once no look uses a stand-in.

The printed slogans on the T-shirts in those images are the existing approved artwork. They appear only
here, only as part of a clearly tagged temporary image, and never in the page copy.

## What exists

`npm run assets:lookbook` (`tools/lookbook/make-standins.mjs`, Node and `sharp`) writes committed WebP
files to `apps/storefront/public/media/lookbook/standin/`:

| File | Size | Ratio | Used by look (`id`) |
| --- | --- | --- | --- |
| `both-diptych-3x2.webp` | 1500 x 1000 | 3:2 | `one-idea-two-lights` (Angels and Demons, `side: both`) |
| `angels-frame-3x2.webp` | 1536 x 1024 | 3:2 | `warm-stone-easy-light` |
| `demons-frame-3x2.webp` | 1536 x 1024 | 3:2 | `velvet-low-light` |
| `angels-pair-4x5.webp` | 800 x 1000 | 4:5 | `same-piece-two-ways` |
| `demons-pair-4x5.webp` | 800 x 1000 | 4:5 | `shared-stillness` |
| `angels-left-4x5.webp`, `angels-right-4x5.webp` | 800 x 1000 | 4:5 | `open-collar`, `light-on-the-shoulder` |
| `demons-left-4x5.webp`, `demons-right-4x5.webp` | 800 x 1000 | 4:5 | `held-in-let-out`, `quiet-intensity` |
| `angels-print-1x1.webp`, `demons-print-1x1.webp` | 800 x 800 | 1:1 | `the-print-cloud-nine`, `the-print-inner-fire` |

The script reads `eed/campaign/angels.png` and `demons.png` (the local, git-ignored archive) and falls
back to `apps/storefront/public/media/campaign/angels.webp` and `demons.webp` (both 1536 x 1024). The
crop rectangles are a table at the top of the script. `node tools/lookbook/make-standins.mjs --list`
prints it without writing anything; `--eed <dir>` and `--out <dir>` redirect the input and the output.
Crops are resampled to one consistent set of sizes, so a stand-in and a real photograph take the same
slot with no layout change.

Every hotspot on a stand-in points at Cloud Nine (`angels-heaven`) or Inner Fire (`demons-fire`),
because those are the only two pieces in the pictures. `tests/lookbook.test.ts` enforces that for any
look that is still a stand-in.

## The data: `apps/storefront/src/content/lookbook.json`

```json
{ "looks": [{
  "id": "open-collar",
  "side": "angels",
  "title": "Open collar",
  "caption": "How it is worn and styled, in a sentence or two.",
  "image": { "src": "/media/lookbook/standin/angels-left-4x5.webp", "alt": "A neutral description of the photograph.",
             "width": 800, "height": 1000, "focal": { "x": 55, "y": 25 }, "standIn": true },
  "hotspots": [{ "x": 65.2, "y": 78, "product": "angels-heaven", "label": "Optional note" }],
  "order": 60,
  "drop": "desire",
  "credit": "Photographer name"
}]}
```

| Field | Meaning |
| --- | --- |
| `id` | Lowercase words joined by hyphens, unique. Also the anchor of the look. |
| `side` | `angels`, `demons` or `both`. A `both` look needs a piece from each side and appears under every side filter. |
| `image.src` | A file under `public/media/lookbook/`. |
| `image.alt` | A neutral description of what the picture shows. Alt text follows the same copy rules as everything else. |
| `image.width`, `image.height` | The real pixel size. The ratio must be 4:5, 3:2, 1:1 or 16:9, so the hotspot percentages land exactly. |
| `image.focal` | Where the subject sits, in percent. Used as the image's object position if it is ever cropped. |
| `image.standIn` | `true` for a temporary image (shows the tag), `false` for real photography. |
| `hotspots[].x`, `.y` | Position over the picture in percent from the top-left, 0 to 100. |
| `hotspots[].product` | A catalogue slug. The name shown always comes from the overlay display name (never the legacy title). Each piece appears once in the SHOP THIS LOOK list, numbered in order of first appearance. |
| `hotspots[].label` | Optional short note shown with the piece ("Worn by both models"). |
| `order` | Editorial order in the ALL view. Unique. |
| `drop` | Optional drop slug, only to name a drop other than the one the pieces belong to. |
| `credit` | Optional photographer credit, shown under the look. |

## Replacing a stand-in with real photography

No code change is needed.

1. Put the photograph in `apps/storefront/public/media/lookbook/` (for example `unbound-01.webp`), cropped to
   **4:5**, **3:2**, **1:1** or **16:9**. Export two or more times the largest size it will be shown at
   (about 1200 px wide for a 4:5 look). Keep the stand-in files until nothing refers to them.
2. In `lookbook.json`, edit the look: set `image.src`, `width` and `height` to the new file, write a new neutral
   `alt`, set `"standIn": false`, and add `credit` if there is one. Keep `side`, `order` and `id`, or change
   them if the new picture tells a different story.
3. Move the hotspots. Open the photograph, find the piece, and measure its centre as a percentage of the
   picture's width (`x`) and height (`y`) from the top-left corner. Point each at the catalogue slug that is
   actually worn. Add a hotspot per piece worn, and rewrite `title` and `caption` to say how it is worn.
4. Run `npm run test --workspace @angels-demons/storefront`. `tests/lookbook.test.ts` checks that the file exists
   and matches the declared size, the ratio is supported, every hotspot is inside the picture and points at a
   real piece, the copy rules hold for the alt text and captions, and the flag matches the image: a file in
   `/standin/` must be flagged, and a real photograph must not be.
5. Check the page at 390, 768 and 1440 px. Hotspots, the SHOP THIS LOOK list and the side filter pick up the new
   data with no further edits.

When the last stand-in is gone, the "Temporary imagery" notice on `/lookbook` and the "Temporary Lookbook
images" credit on `/credits` stop appearing by themselves. Then delete
`apps/storefront/public/media/lookbook/standin/`, `tools/lookbook/make-standins.mjs` with its test
`tools/tests/lookbook-standins.test.mjs`, the `assets:lookbook` script in the root `package.json` and this note.

## The shot list for real photography

Per drop, the same person in the Angel piece and in the Demon piece, so the pair reads as one person with two
expressions. For each look: one full-length or three-quarter image (4:5), one close detail of the print (1:1),
and one wider frame (3:2) for the opening of a side.
