# Angels & Demons — Two Sides. One You.

Interactive storefront concept based on the supplied screen recording's floating product and changing environment. This is a visual prototype, not a live shop.

Design read: cinematic fashion storefront for mobile and desktop; overhaul; visual variance 8/10, motion 7/10, density 3/10, asset dependence 9/10, brand fidelity 9/10. Narrative: reveal a garment, explore its design, cross to the other side. Warm and intimate for Angels; dark and charged for Demons. Keep copy short and product central.

System: warm ivory #eee8db, ink #241e18, antique gold #917042. Demons: near-black #11090c, ivory #f0e5d8, ember #ec6444 and deep red #7e1722. Oversized Georgia editorial headings and Helvetica Neue body. 8px spacing base, fine straight rules, pill only for the realm control. Ambient shadows; no floating UI cards. Realm change uses a 900ms crossfade, product float uses an 8s ease-in-out loop. Reduced motion disables float, particles, tilt and transition durations.

Assets: original ANGELS/DEMONS identity concepts and original Heaven Worn / Inner Fire artwork under dist/assets/angels-demons-brand/. Floating product cutouts derived with image generation from those exact references, labelled concept renders. Identity assets are not claims of a final approved trademark or manufacturing specification.

Do not invent prices, availability, garment weights, certifications, customer counts or checkout. The concept bag is local-only and clearly labelled. Product panel contains the original artwork, size selection and concept bag action.

Expanded catalogue: five original slogan tees plus one original Bloom tee per realm, twelve total. Gallery filters change the atmosphere, and every product has original front, back and detail views. Ambient motion revised to falling ivory feathers for Angels and falling charred crimson rose petals for Demons. No rising embers.

Final iteration: thirteen pieces, seven Angels including Dawn Bloom and six Demons. Realms are strictly separated in grid and slider. Original approved Heaven Worn and Inner Fire cutouts retained. Spatial product rail moves within the selected realm. 360 viewer uses sculpted textured garment geometry, with a Canvas software renderer when WebGL is unavailable. Side geometry is explicitly identified as modeled. Product observatory dialog uses a vignette, translucent warm/dark surfaces, ambient rim light and restrained instrument details.

Seven-part experience upgrade: a damped spring carousel with pointer drag, keyboard control and horizontal trackpad support; feather-to-petal world transition; a touch/pointer/keyboard artwork magnifier; shared 3D drape and modeled sides; a realm-specific Bloom editorial chapter and botanical lighting; fit/material/care panels and unannounced price fields; garment-to-bag flight, confirmation receipt and a themed drawer. Respects reduced motion. No final manufacturing measurements, prices, fabric claims or checkout invented. 360 remains a concept until a production garment model or turntable photographs are available.

360 edge correction: preserve all original cutout/artwork files, use smooth vector mattes on the 26 front/back views, and replace square alpha-cell extrusion with watertight triangulated curved cloth. A continuous perimeter seam removes detached side strips. Both renderers share the same manifold geometry; WebGL uses smooth normals, mipmaps and anisotropic filtering, and software renders at 2× minimum with opaque texture underpaint to prevent transparent triangle seams. Model geometry remains an approximation of the source artwork, not a production garment scan. Regenerate vectors/meshes with tools/build-garment-outlines.py (Pillow, NumPy, SciPy).
