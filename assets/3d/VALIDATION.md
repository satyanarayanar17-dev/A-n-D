# Wardrobe asset validation

Validated on 31 October 2026 using Blender 5.2.3 LTS and the repository's local Node environment.

## Delivered

- 13 editable `.blend` masters, each with packed front/back artwork textures, framed studio camera, lights and an eight-second hanging sway action.
- 13 self-contained animated GLBs, +Y up/front +Z, with opaque printed cloth materials and no external texture or geometry requests.
- 65 rendered views at 960×960: front, back, side, three-quarter and artwork detail for every design. PNG masters and optimized WebPs are retained.
- Repeatable source preparation, Blender generation/export, rendering, WebP encoding, contact-sheet and image validation scripts under `tools/blender/`.

## Measured results

| Check | Result |
| --- | --- |
| Geometry | 20,604–22,796 triangles per garment; all below the 30,000 target |
| All GLB downloads combined | 8,252,644 bytes |
| All 65 WebPs combined | 5,221,206 bytes |
| Largest individual WebP | 174,090 bytes |
| Source texture resolution | 768×896; preserved at native resolution, below the 2K ceiling |
| Whole-garment transparency | All 52 front/back/side/three-quarter views retain alpha |
| Complete front/back framing | All 26 retain at least an 8px clear frame around sleeves and hems |
| Source portability | All 13 masters contain packed textures and an animation action |
| Printed panel orientation | All 13 masters have outward front and back normals |

Artwork detail crops intentionally fill their frame; WebP may remove an entirely opaque alpha channel from these close-ups.

## Checks performed

`node tools/verify-garments.mjs` passed for all 13 GLBs and 65 WebP views, including embedded images, embedded geometry, animation, nonflat bounds and editable sources.

`node tools/blender/validate-renders.mjs` passed resolution, transparency and unclipped garment framing checks. Results are in `review/render-qa.json`. Each saved Blender master was reopened and inspected for packed images, animation and the exterior orientation of its printed panels; results are in `review/master-qa.json`. The generator now asserts outward front orientation before solidifying fabric, preventing an interior material from obscuring artwork.

Both realm contact sheets were visually inspected across all five angles. Approved text, motifs and back graphics remain present, sleeves are fully framed, shoulder seams are continuous and each sleeve has one visible cuff opening. The final Quiet Temptation source, GLB and all five renders were checked after correcting its panel orientation.

## Limits

These are authored garment design visualizations based on approved cutouts and silhouette references. Source cutouts include existing lighting and folds. Fit, fabric properties, dimensions and drape are not measured from manufactured garments. The source assets and original artwork remain unchanged; no downloaded third-party model or paid asset was used.
