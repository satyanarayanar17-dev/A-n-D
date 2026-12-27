# Finishes a boutique after build-boutiques.py: encodes the raw Cycles bakes into the lightmap
# contract of assets/3d/house/plan.json and writes manifest.json + sources.json.
#   python encode-lightmaps.py <angels|demons> [scratch dir]
import sys, os, json
import numpy as np
import cv2
from PIL import Image

THEME = sys.argv[1]
ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..', '..'))
SCRATCH = sys.argv[2] if len(sys.argv) > 2 else os.path.join(ROOT, '.local/house/boutiques')
OUT = os.path.join(ROOT, 'apps/storefront/public/media/house', THEME)
build = json.load(open(os.path.join(SCRATCH, f'{THEME}-build.json')))
rng = np.random.default_rng(3)


def srgb(x):
    return np.where(x <= 0.0031308, 12.92 * x, 1.055 * np.power(np.maximum(x, 1e-9), 1 / 2.4) - 0.055)


def fill_empty(img, rounds=24):
    """push valid texels into the never-baked ones so mip-maps and bilinear taps do not pick up black"""
    valid = (img.max(axis=2) > 0).astype(np.uint8)
    out = img.copy()
    k = np.ones((3, 3), np.uint8)
    for _ in range(rounds):
        if valid.all():
            break
        s = cv2.blur(out * valid[..., None], (3, 3))
        w = cv2.blur(valid.astype(np.float32), (3, 3))
        grow = (valid == 0) & (w > 0)
        out[grow] = s[grow] / w[grow][:, None]
        valid = np.where(grow, 1, valid).astype(np.uint8)
    rest = valid == 0
    if rest.any():
        out[rest] = np.median(img[img.max(axis=2) > 0], axis=0) * 0.5
    return out


lightmaps = {}
for lm in ('architecture', 'fixtures', 'alcove'):
    if not os.path.exists(os.path.join(SCRATCH, f'{THEME}-{lm}.npy')):
        continue
    L = np.load(os.path.join(SCRATCH, f'{THEME}-{lm}.npy')).astype(np.float32)
    L = np.nan_to_num(L, nan=0.0, posinf=0.0, neginf=0.0)
    L = np.maximum(L, 0)
    lit = L[L.max(axis=2) > 0]
    # range: bright enough for the sun patches, but not stretched by the few texels that sit right under a lamp
    r = min(float(np.percentile(lit.max(axis=1), 99.9)) * 1.08, 12.0 * float(lit.mean()))
    r = round(max(r, 0.5), 3)
    # fireflies: a texel far above its 5x5 median is replaced by that median
    med = cv2.medianBlur(L, 5)
    hot = L.max(axis=2) > 3.0 * med.max(axis=2) + 0.05
    L[hot] = med[hot]
    L = fill_empty(L)
    res = L.shape[0]
    files = {}
    for size in (4096, 2048):
        if size > res:           # never upscale: both keys then point at the largest real file
            continue
        M = L if size == res else cv2.resize(L, (size, size), interpolation=cv2.INTER_AREA if size < res else cv2.INTER_CUBIC)
        e = srgb(np.clip(M / r, 0, 1)) * 255.0 + rng.uniform(-0.5, 0.5, M.shape)
        im = Image.fromarray(np.clip(np.rint(e), 0, 255).astype(np.uint8), 'RGB')
        name = f'lightmap-{lm}-{size}.webp'
        im.save(os.path.join(OUT, name), quality=95, method=5)
        files[str(size)] = name
    files.setdefault('4096', files['2048'])
    lightmaps[lm] = dict(files=files, range=r, bakedResolution=res,
                         mean=round(float(lit.mean()), 4), median=round(float(np.median(lit)), 4))
    print(lm, 'range', r, 'mean', lit.mean(), 'res', res)

texdir = os.path.join(ROOT, 'apps/storefront/public/media/house/textures')
materials, emissive = {}, {}
used = {m['material'] for m in build['meshes']}
for name, spec in build['materials'].items():
    if name not in used:
        continue
    if 'emit' in spec:
        emissive[name] = dict(color=spec['emit'], intensity=spec['intensity'])
        continue
    m = dict(tint=spec.get('tint', [1, 1, 1]), roughness=spec.get('rough', 0.6), metalness=spec.get('metal', 0.0))
    if spec.get('tex') and os.path.exists(os.path.join(texdir, spec['tex'] + '-color.webp')):
        t = spec['tex']
        m['textures'] = dict(color=f'/media/house/textures/{t}-color.webp', normal=f'/media/house/textures/{t}-normal.webp',
                             rough=f'/media/house/textures/{t}-rough.webp')
        m['metresPerRepeat'] = spec['mpr']
        m['roughnessFromTexture'] = 'remap texture 0..1 to roughness-0.12 .. roughness+0.12'
    if 'opacity' in spec:
        m['opacity'] = spec['opacity']
    if spec.get('sheen'):
        m['sheen'] = spec['sheen']
    materials[name] = m

meshes = {}
for m in build['meshes']:
    meshes[m['name']] = dict(material=m['material'], lightmap=m['lightmap'], range=lightmaps[m['lightmap']]['range'], triangles=m['triangles'])

manifest = dict(
    room=THEME,
    quality=build['quality'],
    axes='glTF / three.js: +X right, +Y up, visitor walks toward -Z; metres; see assets/3d/house/plan.json',
    glb='room.glb (meshopt; TEXCOORD_0 = Tile in metres, TEXCOORD_1 = Light; no textures embedded)',
    lightmapContract=dict(
        uv='TEXCOORD_1, flipY = false (as any glTF texture)',
        decode='L = range * sRGB_decode(texel); L is the light a white surface shows (Cycles diffuse direct + indirect, no colour); multiply by albedo',
        note='emit_ materials and metals take no lightmap; exposure used for the review renders: AgX, exposure %s' % '0.0'),
    lightmaps=lightmaps,
    meshes=meshes,
    materials=materials,
    emissive=emissive,
    lights=build['lights'],
    triangles=sum(m['triangles'] for m in build['meshes']),
)
json.dump(manifest, open(os.path.join(OUT, 'manifest.json'), 'w'), indent=1)

src = {}
for listed in [os.path.join(ROOT, 'assets/3d/house', t, 'sources.json') for t in ('angels', 'demons')]:   # tile sets already credited in the repository
    if os.path.exists(listed): src.update(json.load(open(listed))['textures'])
fresh = os.path.join(SCRATCH, 'tex', 'sources_used.json')                                                    # and any new ones
if os.path.exists(fresh): src.update(json.load(open(fresh)))
usedtex = {s.get('tex') for n, s in build['materials'].items() if n in used and s.get('tex')}
json.dump(dict(note='All tile sets are CC0 1.0. Geometry, lighting and lightmaps are made by tools/blender/house/build-boutiques.py; no downloaded models.',
               textures={k: v for k, v in src.items() if k in usedtex}),
          open(os.path.join(ROOT, 'assets/3d/house', THEME, 'sources.json'), 'w'), indent=1)
print('manifest:', len(meshes), 'meshes', manifest['triangles'], 'triangles', len(materials), 'materials', len(emissive), 'emissive')
