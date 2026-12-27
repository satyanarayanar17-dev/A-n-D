"""Separate each approved print from the photographed garment it sits on.

The approved pictures show print, dye, folds and studio light in one image. For a real 3D garment
the light and folds must come from the cloth, so this recovers two things per side, in image space:
  ink   : the artwork's own colours with the studio shading divided out (never redrawn or repainted)
  cover : how much ink covers the fabric (0 to 1)
plus the garment's dye colour. The protected originals in dist/ are only read.
"""
import json, os, sys
import numpy as np, cv2
from regions import FRONT, BACK

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '../../..'))
IDS = ['angels-heaven', 'angels-awakening', 'angels-halo', 'angels-light', 'angels-divine', 'angels-bloom', 'angels-dawn-bloom',
       'demons-fire', 'demons-wicked', 'demons-sin', 'demons-tempt', 'demons-rapture', 'demons-bloom']
to_lin = lambda s: np.where(s <= .04045, s / 12.92, ((s + .055) / 1.055) ** 2.4)
to_srgb = lambda l: np.where(l <= .0031308, l * 12.92, 1.055 * np.maximum(l, 1e-9) ** (1 / 2.4) - .055)
smooth = lambda a, b, x: (lambda t: t * t * (3 - 2 * t))(np.clip((x - a) / (b - a), 0, 1))


def lab(rgb_srgb):
    return cv2.cvtColor(np.clip(rgb_srgb, 0, 1).astype(np.float32), cv2.COLOR_RGB2LAB)


def load(name, side):
    im = cv2.imread(f'{ROOT}/dist/assets/cutouts/{name}-{side}.webp', cv2.IMREAD_UNCHANGED)
    im = cv2.cvtColor(im, cv2.COLOR_BGRA2RGBA).astype(np.float32) / 255
    return im[..., :3], im[..., 3]


def dye_colour(L, inner):
    """The commonest fabric colour: the densest point of the garment's pixels in Lab."""
    px = L[inner]
    h, e = np.histogramdd(px, bins=[50, 48, 48], range=[[0, 100], [-60, 60], [-60, 60]])
    h = cv2.GaussianBlur(h.astype(np.float32).reshape(50, -1), (1, 3), 0).reshape(h.shape)
    k = np.unravel_index(np.argmax(h), h.shape)
    c = np.array([(e[i][k[i]] + e[i][k[i] + 1]) / 2 for i in range(3)])
    near = np.linalg.norm((px - c) * [.6, 1.4, 1.4], axis=1) < 9
    return np.median(px[near], axis=0)


def blur_masked(v, w, s):
    k = (0, 0)
    if v.ndim == 3: w = w[..., None]
    a, b = cv2.GaussianBlur((v * w).astype(np.float32), k, s), cv2.GaussianBlur(np.repeat(w, v.shape[2], 2).astype(np.float32) if v.ndim == 3 else w.astype(np.float32), k, s)
    return a, b


def region_mask(regions, H, W, k):
    """Soft outlines, plus the ink thresholds that apply inside each."""
    m = np.zeros((H, W), np.float32); lo = np.full((H, W), 5., np.float32); hi = np.full((H, W), 13., np.float32)
    for pts, floor, ceil in regions:
        q = np.array(pts, np.float32) * k; one = np.zeros((H, W), np.float32)
        if len(q) == 2: cv2.rectangle(one, tuple(int(v) for v in q[0]), tuple(int(v) for v in q[1]), 1, -1)
        else: cv2.fillPoly(one, [q.round().astype(np.int32)], 1)
        inside = one > .5
        lo[inside] = np.minimum(lo[inside], floor); hi[inside] = np.minimum(hi[inside], ceil)
        m = np.maximum(m, one)
    return cv2.GaussianBlur(m, (0, 0), 1.6 * k), lo, hi


def extract(name, side, picture=None):
    rgb, alpha = picture or load(name, side)
    H, W = alpha.shape; k = W / 768; edge = 9 * k
    solid = (alpha > .98).astype(np.uint8)
    dist = cv2.distanceTransform(solid, cv2.DIST_L2, 5)
    region, floor, ceil = region_mask((FRONT if side == 'front' else BACK)[name], H, W, k)
    L = lab(rgb); lin = to_lin(rgb)
    body = dist > edge
    base_lab = dye_colour(L, body)
    base = to_lin(cv2.cvtColor(base_lab.astype(np.float32)[None, None], cv2.COLOR_LAB2RGB)[0, 0])
    # Fabric = base dye times a grey shading value; print breaks that relation.
    ratio = lin / np.maximum(base, .004)
    shade = np.median(ratio, axis=2)
    recol = to_srgb(np.clip(base * np.clip(shade, .2, 3)[..., None], 0, 1))
    chroma = np.linalg.norm((lab(recol) - L)[..., 1:], axis=2)
    fabric = body & (np.abs(L[..., 0] - base_lab[0]) < 17) & (chroma < 7)
    n = int(round(5 * k)) | 1
    fabric = cv2.morphologyEx(fabric.astype(np.uint8), cv2.MORPH_OPEN, np.ones((n, n), np.uint8)).astype(np.float32)
    # Studio light: a smooth field measured on fabric and carried across the print, fine to coarse.
    light = np.zeros((H, W), np.float32); known = np.zeros((H, W), np.float32)
    for s in (9, 18, 36, 72, 150):
        a, b = blur_masked(np.clip(shade, .3, 2.2), fabric, s * k)
        ok = np.clip(b / .22, 0, 1) * (1 - known)
        light += ok * a / np.maximum(b, 1e-5); known += ok
    light = np.where(known > .02, light / np.maximum(known, .02), 1.)
    light = cv2.GaussianBlur(light.astype(np.float32), (0, 0), 6 * k)
    ink = np.clip(lin / np.maximum(light, .3)[..., None], 0, 1)
    A = lab(to_srgb(ink)); A = cv2.bilateralFilter(A, 0, 6, 1.2 * k)
    delta = (A - base_lab) * [1., 1.25, 1.25]
    # Faint regions only count ink that is darker than the dye or clearly coloured or bright, not wash noise.
    de = np.linalg.norm(delta, axis=2)
    t = np.clip((de - floor) / (ceil - floor), 0, 1); cover = t * t * (3 - 2 * t)
    core = (cv2.GaussianBlur((de > ceil).astype(np.float32), (0, 0), 5 * k) > .06).astype(np.float32)
    cover *= smooth(.12, .5, cv2.GaussianBlur(core, (0, 0), 4 * k))
    cover *= region * smooth(edge * .3, edge * .6, dist)
    n, labels, stats, _ = cv2.connectedComponentsWithStats((cover > .25).astype(np.uint8), connectivity=8)
    tiny = stats[:, cv2.CC_STAT_AREA] < 7 * k * k; tiny[0] = False
    cover[tiny[labels]] = 0
    # Carry ink colour a little past its edge so a crisp cover never picks up fabric colour.
    a, b = blur_masked(ink.astype(np.float32), (cover > .82).astype(np.float32), 1.6 * k)
    spread = a / np.maximum(b, 1e-4)
    mix = np.clip(b / .05, 0, 1) * (1 - smooth(.55, .92, cover))[..., None]
    ink = ink * (1 - mix) + spread * mix
    return dict(ink=ink.astype(np.float32), cover=cover.astype(np.float32), base=base.astype(np.float32), alpha=alpha, light=light)


if __name__ == '__main__':
    out = sys.argv[1]; os.makedirs(out, exist_ok=True)
    only = sys.argv[2:] or IDS
    tiles = []
    for name in only:
        row = []
        for side in ('front', 'back'):
            r = extract(name, side)
            np.savez_compressed(f'{out}/{name}-{side}.npz', **r)
            comp = r['base'] * (1 - r['cover'][..., None]) + r['ink'] * r['cover'][..., None]
            row += [to_srgb(np.where(r['alpha'][..., None] > .5, comp, .18)), np.repeat(r['cover'][..., None], 3, 2)]
        rgb, a = load(name, 'front'); row.insert(0, rgb * a[..., None] + .46 * (1 - a[..., None]))
        tiles.append(np.hstack([cv2.resize(t.astype(np.float32), (384, 448), interpolation=cv2.INTER_AREA) for t in row]))
        print(name, 'dye', (to_srgb(r['base']) * 255).round().astype(int), flush=True)
    half = (len(tiles) + 1) // 2
    cols = [np.vstack(tiles[:half]), np.vstack(tiles[half:] + ([np.zeros_like(tiles[0])] if len(tiles) % 2 else []))] if len(tiles) > 1 else tiles
    img = np.hstack(cols) if len(cols) > 1 else cols[0]
    cv2.imwrite(f'{out}/sheet.jpg', cv2.cvtColor((np.clip(img, 0, 1) * 255).astype(np.uint8), cv2.COLOR_RGB2BGR), [cv2.IMWRITE_JPEG_QUALITY, 88])
