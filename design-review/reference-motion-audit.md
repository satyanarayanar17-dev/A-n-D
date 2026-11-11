# Reference motion audit — 31 October 2026

Reviewed the exact requested file, `WhatsApp Video 2026-10-31 at 11.40.50 AM (1).mp4`, using all 690 decoded frames represented in `references/clip-02-all-frames-01.jpg` through `07.jpg`, plus the enlarged key frames. The clip is 23 seconds at 30 fps. Timing below is observed; input triggers and interpolation curves are inferred from the recording.

## What makes the reference different

The main interaction is a physical clothing rack. Most garments hang close together and nearly side-on. A garment turns to face the viewer when inspected; the other garments retain their narrow silhouettes. Browsing shifts the clothes horizontally with a little inertial settling. The curved rail stays in place.

The previous implementation showed broad, front-facing garments spaced like a carousel. Its constant gentle sway was not a substitute for the reference's individual hanger pivots, horizontal rack movement and linked expand/return motion.

The composition is restrained: compact navigation, one centered heading, the full-width shallow arc, product name/price at bottom-left, a slim position indicator around bottom-center, and a small description/collection link at bottom-right. Product focus has one large garment on the left and a compact purchase block on the right. The rest of the rack fades away; it does not collapse into tiny garments.

## Observed timeline

| Frames / time | Visible behavior | Implementation target |
| --- | --- | --- |
| 0–21 / 0–0.70 s | Garments enter sequentially left to right; headline resolves from soft blur | 50–70 ms garment stagger and restrained one-time reveal |
| 21–455 / 0.70–15.17 s | Horizontal browsing; individually inspected garments turn broadside then return | Side-on resting yaw around 65–80°, 250–350 ms hanger turn, smooth continuous rack displacement |
| 456–463 / 15.20–15.43 s | Selected green hoodie rotates forward and enlarges; neighbours/header/rail fade | Animate the same model to left-side focus; no canvas remount |
| 463–470 / 15.43–15.67 s | Purchase panel appears at right; selected model settles | Controls enter after approximately 200 ms; total focus transition approximately 450–470 ms |
| 477–565 / 15.90–18.83 s | Large focused garment, front/back options, sizes and purchase controls | Keep the garment dominant, with compact controls and generous empty space |
| 566–578 / 18.87–19.27 s | Small garment copy lifts away toward the upper-right bag location | Success-only fly-to-bag feedback, approximately 400 ms |
| 574–591 / 19.13–19.70 s | Rack returns, selected garment returns to its place, right cart slides in | Coordinate return-to-rack with drawer reveal, leaving the rack visible behind it |
| 606–610 / 20.20–20.33 s | Cart closes; rack browsing resumes | Quick drawer dismissal and restored browsing interaction |

## Preserve and adapt

Keep the approved Angels/Demons colours, existing original artwork, product data and commerce behavior. Use the reference's layout and movement language; do not reproduce Nike branding or the social video's outer “POV”/comment captions.

The reference is a desktop page embedded inside a portrait video, not evidence of a real mobile layout. Mobile needs the same shallow rail, narrow neighbour silhouettes, readable selected product, native vertical scrolling, and product focus with controls below the model. Do not shrink desktop typography and touch targets to imitate the social-video framing.

Reduced motion should show the final poses without stagger, inertia, fly-to-bag or animated expansion. Model-loading and WebGL fallbacks must preserve the same composition using imagery.
