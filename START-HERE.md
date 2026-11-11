# Angels & Demons — complete website source

Latest published luxury refinement, exported 29 October 2026.
Source commit: `9dec454e28b172791bbfa52c4ff6101abf729019`.

## Run locally

Install Python 3 if needed. Extract this ZIP, open a terminal in this folder and run:

```sh
python3 -m http.server 8000 --bind 127.0.0.1 --directory dist
```

On Windows, use `py -m http.server 8000 --bind 127.0.0.1 --directory dist`.

Open **http://localhost:8000/preview/** for the latest luxury design.
Open **http://localhost:8000/** for the original design.
Stop with Ctrl+C. Serve over HTTP; opening index.html directly can prevent the viewer from fetching geometry.

No npm installation, build step, API keys or backend is required to run the static website. All runtime artwork, fonts, icons and motion libraries are included.

## Files

- `dist/preview/index.html`: latest luxury page structure and dialogs.
- `dist/preview/preview.css`: luxury styling and mobile layouts.
- `dist/preview/preview.js`: realm switching, garment rail, product views, magnifier, navigation and concept bag.
- `dist/preview/state.js`: product links and remembered choices.
- `dist/preview/brand/`, `fonts/`, `icons/`, `vendor/`: vector identity and bundled dependencies, with included licensing notices.
- `dist/catalog.js`: authoritative runtime product catalog; 7 Angels and 6 Demons.
- `dist/assets/`: artwork, original reference images, 26 front/back garment cutouts, feathers, petals and garment geometry/masks.
- `dist/garment-viewer.js`, `dist/garment-edges.css`: shared concept rotation and silhouette rendering.
- Other files directly under `dist/`: original website and its interactions.
- `brand-spec.md`, `catalog-data.json`: supporting project references. Edit `dist/catalog.js` for runtime catalog changes.
- `tools/build-garment-outlines.py`: optional regeneration of silhouettes and meshes.
- `tools/test-design-state.cjs`: product routing/preferences checks.
- `.openai/hosting.json`: current Sites identity and static directory configuration.
- `SOURCE-MANIFEST.json`: file hashes and export provenance.

## Edit and deploy

The latest page is deliberately at `/preview/`. Keep the complete `dist` folder together: that page references shared assets one directory above it. To host elsewhere, upload the contents of `dist` as the web root. Keep the `/preview/` path when using the current structure. No server rewrite or compilation is needed.

The current host's private access/sign-in is provided by its hosting platform; a standalone host must configure its own access policy if privacy is wanted. The archive contains no Git history, credentials or authentication tokens.

## Optional developer tools

Node.js is required only for these checks:

```sh
node --check dist/preview/preview.js
node tools/test-design-state.cjs
```

To regenerate garment silhouettes/geometry, install Python packages from `requirements-dev.txt`, then run:

```sh
python3 -m pip install -r requirements-dev.txt
python3 tools/build-garment-outlines.py
```

Generated geometry is already included; this is unnecessary for normal viewing or styling edits.

## Current scope

The wardrobe is a browser-local concept bag, not a checkout. Pricing, fabric specifications and final sample measurements remain unconfirmed. The 360-degree viewer models an approximate shape from flat artwork; it is not a production CAD model or photographed turntable. Product artwork is unchanged from the approved designs.

More implementation and asset/license details are in `dist/preview/README.md`.
