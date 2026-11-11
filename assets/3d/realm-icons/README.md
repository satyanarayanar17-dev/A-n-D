# Realm sculptures

Original procedural bronze sculptures authored for the After Hours storefront: a tilted halo with folded feather for Angels, and a pair of tapered horns for Demons. These are new editable geometry, independent of the protected source archive.

- Editable masters: `angels.blend`, `demons.blend` in this directory.
- Web exports: `apps/storefront/public/media/realm/{angels,demons}.glb`.
- Transparent 384px posters: `apps/storefront/public/media/realm/{angels,demons}.png`.
- Rebuild: run Blender in background with `--factory-startup --python tools/blender/build-realm-icons.py` from the repository root. The script writes only these derived outputs and masters.

The exported objects use portable metallic/roughness materials with no external textures. The browser generates a small studio reflection environment and renders the icon only on initial load, realm transitions and visibility restoration. The live turn uses the same model geometry. Posters appear immediately and remain usable if WebGL or a model fails. The page-wide preference control is a native accessible switch independent of WebGL.

Verified both transparent renders visually; glTF exports are self-contained. The separate icon context is capped to 1.5 device pixels per CSS pixel and 72px, stops animation when hidden, and disposes geometry, materials, environment and renderer on unmount. Reduced motion uses a still pose.
