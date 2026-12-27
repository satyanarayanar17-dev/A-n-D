# Blender wardrobe sources

> The rooms, the emblem sculpture and the material sources of the 3D house are in [house](./house/); see [the house design](../../docs/house/design.md). The garments described below were made for the storefront before it. They are kept, but the storefront no longer shows them.

These are original Angels & Demons garment visualizations. Each garment is an editable Blender source with packed artwork textures, studio lights, a framed camera, true front/back cloth surfaces, open neck/sleeves/hem, fabric thickness, sewn shoulder/side boundaries, and a subtle hanging animation. GLB exports contain the garment only; the storefront supplies its rail and hangers separately.

The source images contain existing folds and lighting. Their artwork is preserved, but the resulting fit, fabric appearance, folds and modeled sides are design visualizations, not measurements or scans of manufactured garments. No external models, purchased assets or third-party artwork were used.

## Rebuild

From the repository root:

```powershell
node tools/blender/prepare-textures.mjs
& 'C:/Program Files/Blender Foundation/Blender 5.2/blender.exe' --background --factory-startup --python tools/blender/build-wardrobe.py -- --samples 32 --resolution 960
node tools/blender/finish-renders.mjs
node tools/blender/contact-sheets.mjs
```

Use `--ids angels-heaven demons-fire` after the Blender script separator to rebuild only the pilots. Omit `--ids` for all thirteen designs. `--no-renders` exports the GLB and editable master without rendering stills; `--render-only` reopens the packed masters and rerenders without changing GLBs. The scripts never edit the preserved `dist` source assets.

## Output contract

- Editable packed sources: `assets/3d/masters/{legacyId}.blend`.
- Prepared textures: `assets/3d/textures/{legacyId}-{front|back}.png`, with original opaque artwork unchanged and transparent pixels filled using sampled fabric color.
- Runtime model: `/media/wardrobe/{legacyId}/garment.glb`; glTF coordinates are +Y up, front +Z, origin near the garment center, approximately two units tall.
- Transparent 960×960 stills: `front.webp`, `back.webp`, `side.webp`, `three-quarter.webp`, `detail.webp` under the same model directory. Full PNG render masters are retained alongside these web copies. The square frame retains the complete sleeve span on every design.
- `manifest.json` records model URLs, render URLs, geometry counts, file sizes, animation name, source master and artwork provenance.
- Contact sheets: `assets/3d/review/angels-all-angles.jpg` and `demons-all-angles.jpg`.

The render rig uses Cycles OptiX on the local RTX 3060, 32 samples and denoising, with broad key/fill lights and a warm or restrained crimson rim. Front/back views retain the approved graphics. Motion is a small eight-second hanging sway; it is not continuous cloth simulation.

Texture size is source-limited to 768×896 pixels. The 2K target is treated as a ceiling; upscaling would add bytes without restoring print detail. The packed GLBs embed JPEG artwork at quality 93, while the editable sources retain PNG textures. Fine procedural weave appears in Blender stills; browser materials use portable glTF PBR maps. All assets are original visualizations and remain subject to review against real garment samples when available.
