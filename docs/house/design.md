# The House of A&D: design of the immersive storefront

Date: 27 December 2026. Branch: `revamp/immersive-3d`. Everything runs locally.

This is the design and the map of the code behind it. The older [interactive wardrobe runbook](../development/interactive-wardrobe.md) describes the storefront before the house was built.

## The idea

The website stops being pages about T-shirts and becomes one building you walk through.

**One house, two rooms, one person.** You arrive in a dark hall split down the middle: pale limestone on the left, black basalt on the right. The A&D emblem hangs in the centre as a real sculpture. A doorway on each side leads to a boutique. The two boutiques share exactly the same floor plan, proportions and furniture, because they are two expressions of one person. Everything you can touch, see and feel is opposite: morning against night, limestone against basalt, linen against velvet, brass against blackened steel.

The world never unmounts. Moving between pages moves the camera through the same building: from the hall you walk through a doorway, between the boutiques the light changes from one to the other, and a piece and its other side hang in the same bay of both wardrobes.

| Route | Where you stand |
| --- | --- |
| `/` | The hall, in front of the emblem, between the two doorways |
| `/angels`, `/demons` | Walk in past the sculpture to the wardrobe wall, through the drops, to the doorway to the other room |
| `/products/[slug]` | The fitting alcove: one garment, life-size, on an invisible body |
| `/shop`, `/drops` | The hall with the long rail: every pair hanging together |
| Pages that are read (`/our-story`, `/lookbook`, `/help`, the bag, the account and the rest) | A corner of the hall of their own, with the words on a sheet beside it (`READING` in `house/plan.ts`) |

## What must not change

The Angels and Demons concept, the emblem (its exact front silhouette), the artwork on every garment, the names, the copy, the palette, the typefaces and the copy rules. Never religious, never horror: no crosses, altars, halos, pentagrams, skulls, blood, flames as hellfire or gothic church windows. Angels is warmth, balance and calm. Demons is intensity, rebellion and release: a night club for grown-ups, not a haunted house.

## The emblem in the rooms

The whole emblem hangs in the hall, because both sides are always you. Each boutique has its own half of it on the plinth, made into a pair: feathered wings in gilded metal in Angels, membrane wings in oxblood lacquer and crimson skin in Demons. They open as the visitor walks in, and feathers and membranes stir when the pointer passes through them.

The sculptures are an interpretation of the logo in depth. The flat logo in the header and everywhere else is untouched. Seen from the front, the sculpture covers the traced logo with an overlap of .919 for the dagger, .895 for the outline of the feathered wing and .891 for the outline of the membrane wing (`tools/blender/house/check-emblem-silhouette.py`).

## The seventh bay

Both wardrobes have seven bays. Demons has six pieces, because Fall & Bloom's counterpart has not been made yet. Its bay stays lit with an empty hanger.

## Realism rules

- Real scale, in metres. A tee is about 0.72 m long. Eye height is 1.5 m.
- Light is baked with a path tracer (Cycles) into lightmaps, so bounce light and soft shadows are real; the browser adds reflections, the live key light on the garments and the moving things.
- Every edge has a small bevel. Nothing is perfectly clean, straight or uniform.
- Materials come from CC0 scans (Poly Haven, ambientCG) or are made here. Sources are recorded in `assets/3d/house/*/sources.json` and credited on `/credits`.
- Garments are simulated cloth cut from a flat pattern, never an inflated silhouette.

## How a shirt is made

One sewing pattern serves all thirteen pieces, because they are the same oversized tee. The scripts are in `tools/house/garment/`.

1. `pattern.py` draws the flat pattern in metres: front, back, sleeves and collar rib.
2. `drape.py` sews it and lets it fall (small-step XPBD cloth, 240 g/m² jersey) once on a body and three times on a hanger, so no two shirts on a rail hang alike.
3. `ao.py` and `export.py` add the turned hems, twin-needle stitching and neck label, and pack two levels of detail.
4. `upscale.py` enlarges the approved pictures four times with Real-ESRGAN, then corrects the result until shrinking it gives the approved picture back. `prints.py` and `regions.py` separate the ink from the dye, the folds and the studio light, and `decals.py` lays the ink on the pattern.
5. `construct.py` draws the knit, the seams and the washed edges. `wash.py` takes the mottled grain of enzyme-washed cotton from a plain stretch of an approved back picture.

In the browser, `house/tee.ts` builds the garment, `house/fabric.ts` shades it and `house/cloth.ts` moves it. A coarse cage of the shirt is simulated live: touching it, pulling it or turning it bends the cage, and where the cage is squeezed the shader draws creases.

### Where the approved picture hides the print

An approved picture shows a worn shirt, so some of its print lies under a sleeve or behind a fold, and some folds and stitches look like print. These parts were completed or cleaned by hand and should be checked against the original artwork files before production:

| Piece | What was completed or cleaned |
| --- | --- |
| `demons-wicked`, `demons-bloom`, `angels-light` | The tips of the artwork that run under the sleeves |
| `angels-dawn-bloom` | The left petal on the front and the leaf on the back, closed with an outline where a sleeve covers their edge |
| `angels-heaven` | The clouds, carried round the sides and faded out over the last 1.7 cm before the hem |
| Front of `angels-light` | The foot of the star, drawn on where the hem stitches cross it |
| Back of `angels-bloom` | Set 5% smaller, so that the fold at the sleeve does not hide the last letter |
| `angels-halo` | The rays, without the dark rims that sharpening left in the picture |
| All backs except `angels-dawn-bloom`, and the small word on the front of `demons-bloom` | The lettering, cleaned to one colour |
| All pieces | Marks of folds, hem stitches and sleeve shadows beside the artwork, removed |
| All pieces | A woven neck label with the brand mark, which is new |

The tables in `regions.py` (from `STRAY` down) list each correction by piece. Those for tips and lettering are in `decals.py`.

The approved pictures themselves are unchanged. The bag, the orders and the emails still use them. The shop, the rails and the picture mode use photographs of the 3D shirts.

## The rooms

`assets/3d/house/plan.json` is the floor plan shared by Blender and the browser. `tools/blender/house/build-hall.py` and `build-boutiques.py` model the rooms and bake the light, and `encode-lightmaps.py` and `hall_lightmap_post.py` encode it. `house/room.ts` puts the room together again, `house/floor.ts` furnishes it, `house/emblem.ts` moves the sculpture and `house/post.ts` finishes the picture (bloom, grade, sharpness, grain).

## Where the visitor stands

`house/plan.ts` lists every view. A section of a page names its view with `data-view`, and the scroll position moves the visitor from one to the next. A link that belongs to something in the room carries `data-anchor` (`door:angels`, `bay:3`, `rail:0`, `portal`) and is laid over it, so everything in the room can be reached with a keyboard and a screen reader. On upright screens a view can ask for its own framing (`narrow`), and `data-pin`, `data-over` and `data-under` mark the gap the words leave.

## Opening, picture mode and quality

`<html data-house>` says how the house is shown:

| Value | Meaning |
| --- | --- |
| `waiting` | The rooms are loading. The page already shows a photograph of its first view (`public/media/house/first/`), taken from the same spot, so nothing jumps when the live room takes over |
| `live` | The rooms are drawn live |
| `still` | No WebGL, Save-Data, a lost graphics processor or `?house=still`: photographs of the rooms (`still/`) and shirts (`pieces/`). Every page and every purchase works this way |

The house watches how long its pictures take and lowers the resolution first, then the floor's reflection. `?tier=high`, `?tier=middle` and `?tier=low` fix the starting point. With reduced motion a change of room is a short fade, and the camera follows the scroll directly, without steps, sway or breath.

Measured on 27 December 2026 with the production build on the development laptop (AMD Radeon integrated graphics, Chrome, 1440 × 900): the first picture is there in under a second, the live room after about 2.5 seconds, and a frame takes 14 to 21 ms. A first visit fetches 14 to 17 MB before the room is live and about 28 MB in all, because the other rooms are fetched ahead. Phones were only emulated, and slow connections were not measured.

## Rebuilding

Everything the site needs is already in `public/media/house`. The scripts are only for changing it. They need Blender 5.2, and a Python with numpy, scipy, numba, opencv, pillow, scikit-image and onnxruntime. Raw work goes to the ignored `.local/house` folder. Run them from the repository root.

```sh
B="blender -b --factory-startup -P tools/blender/house"

# the emblem and the hall (EMBLEM_PYTHON names the Python above if it is not the one on the PATH)
$B/build-emblem.py -- --export
$B/build-hall.py -- --export --bake 4096 --samples 512 && python tools/blender/house/hall_lightmap_post.py

# one boutique: angels or demons
$B/build-boutiques.py -- angels bake,export,save final && python tools/blender/house/encode-lightmaps.py angels

# the shape of the shirts, from the finished drapes (drape.py and ao.py make new ones)
python tools/house/garment/export.py assets/3d/house/garment apps/storefront/public/media/house/garment

# the seams and the knit, then the artwork and the washed grain
python tools/house/garment/construct.py apps/storefront/public/media/house/garment
python tools/house/garment/upscale.py <Real-ESRGAN x4 model.onnx> .local/house/big
python tools/house/garment/decals.py .local/house/big apps/storefront/public/media/house/garment/prints
python tools/house/garment/wash.py .local/house/big apps/storefront/public/media/house/garment/wash.webp demons-rapture
```

The header of each script lists its other options. The enlargement model is not in the repository; it is published by the Real-ESRGAN project.

After any change to a room, a garment, a lamp or a view, take the photographs again while `npm run dev` runs, and do not edit the storefront meanwhile:

```sh
node tools/house/pictures.mjs garments [id …]   # front, back, print and cloth of every garment
node tools/house/pictures.mjs rooms [name …]    # picture mode, wide and upright
node tools/house/pictures.mjs first [name …]    # the first moment of every view
```

`/house-lab` is a studio page for looking at one shirt under a neutral light. It exists only in development.
