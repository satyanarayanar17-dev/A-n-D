# Logo cut-out pipeline

`extract-logo.py` cuts the A&D winged emblem out of the brand board
(`assets/brand/source/logo-board-2026-11-11.jpeg`: white puff print on the left,
silver embroidery on the right, each with captions and macro close-ups) and keeps
**only the mark**.

## Run

```sh
python -m venv tools/brand/.venv
tools/brand/.venv/Scripts/python -m pip install -r tools/brand/requirements.txt   # Windows
# tools/brand/.venv/bin/python -m pip install -r tools/brand/requirements.txt     # macOS / Linux
npm run assets:brand
```

`npm run assets:brand` uses the venv when present. Pass `-- --source other-board.png` to use a
different (for example higher-resolution) board; `-- --no-web` writes only the masters and QA files.

## What it writes

| Where | What |
| --- | --- |
| `assets/brand/logo/` | `logo-puff.png`, `logo-embroidery.png` (transparent cut-outs), `*-2x-upscaled.png` (Lanczos copies, **not** extra detail), `layers/` (angel wing, dagger, demon wing per version), `mark.svg`, `mark-split.svg` (full detail), `mark-lite*.svg` (simplified), `icon.svg`, icons, `og-image.png`, `brand.json` |
| `apps/storefront/public/brand/` | web copies of the above |
| `apps/storefront/src/app/` | `icon.svg`, `apple-icon.png` (Next.js file-convention icons) |
| `test-results/brand-qa/` | `contact-sheet.png` (cut-outs and vector on black, ivory, gold), `overlay-outline.png` (trace over the source) |

## How it works

1. Locate the two panels (thin bright divider) and the emblem zone above the captions.
2. Brightness threshold per version (puff 80, embroidery 60 with edge closing) and label the
   blobs. **Both versions split into exactly three pieces**: angel wing, dagger, demon wing. The
   script stops with an error if they do not, rather than writing a wrong logo.
3. Cut-out PNGs: anti-aliased alpha from the mask, edge colours taken from the solid interior so
   there is no dark fringe from the black fabric.
4. Vector: the closed outer shape minus the shading creases (difference of Gaussians) so feather
   lines and bat-wing ribs survive; traced to Béziers with `potracer`; `fill-rule: evenodd`.
   `mark-split.svg` has `<path id="angel-wing">`, `id="dagger"`, `id="demon-wing"` with no fill or
   class so the wings can be tinted per side from CSS.

The source mark is only about 590 px wide. The vector is the scalable version; fine feather detail
is limited by the source. If you obtain the original high-resolution or vector file, run the same
script with `--source`.

Tested with Python 3.12, Pillow 13.0.0, NumPy 2.5.4, SciPy 1.18.1, potracer 0.0.4.
