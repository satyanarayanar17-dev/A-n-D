# The House of A&D: design of the immersive storefront

Date: 27 December 2026. Branch: `revamp/immersive-3d`. Everything runs locally.

## The idea

The website stops being pages about T-shirts and becomes one building you walk through.

**One house, two rooms, one person.** You arrive in a dark hall split down the middle: pale limestone on the left, black basalt on the right. The A&D emblem hangs in the centre as a real sculpture. A doorway on each side leads to a boutique. The two boutiques share exactly the same floor plan, proportions and furniture, because they are two expressions of one person. Everything you can touch, see and feel is opposite: morning against night, limestone against basalt, linen against velvet, brass against blackened steel.

The world never unmounts. Moving between pages moves the camera through the same building.

| Route | Where you stand |
| --- | --- |
| `/` | The hall, in front of the emblem, between the two doorways |
| `/angels`, `/demons` | Walk in past the sculpture to the wardrobe wall, through the drops, to the doorway to the other room |
| `/products/[slug]` | The fitting alcove: one garment, life-size, on an invisible body |
| `/shop`, `/drops` | The hall with the long rail: every pair hanging together |
| Everything else | A quiet corner of the hall, dimmed so the words come first |

## What must not change

The Angels and Demons concept, the emblem (its exact front silhouette), the artwork on every garment, the names, the copy, the palette, the typefaces and the copy rules. Never religious, never horror: no crosses, altars, halos, pentagrams, skulls, blood, flames as hellfire or gothic church windows. Angels is warmth, balance and calm. Demons is intensity, rebellion and release: a night club for grown-ups, not a haunted house.

## The emblem in the rooms

The full emblem always stands on the plinth, because both sides are always you. In Angels the feathered wing is gilded and the other wing is clear glass. In Demons the membrane wing is crimson lacquer and the feathered wing is smoked glass.

## The seventh bay

Both wardrobes have seven bays. Demons has six pieces, because Fall & Bloom's counterpart has not been made yet. Its bay stays lit with an empty hanger.

## Realism rules

- Real scale, in metres. A tee is about 0.72 m long. Eye height is 1.5 m.
- Light is baked with a path tracer (Cycles) into lightmaps, so bounce light and soft shadows are real; the browser adds reflections, the live key light on the garments and the moving things.
- Every edge has a small bevel. Nothing is perfectly clean, straight or uniform.
- Materials come from CC0 scans (Poly Haven, ambientCG) or are made here. Sources are recorded.
- Garments are simulated cloth cut from a flat pattern, never an inflated silhouette.
