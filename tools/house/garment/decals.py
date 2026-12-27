"""Lay every approved print onto the sewing pattern as ink: colour plus cover, ready for the browser.

The pictures show the tee worn, so cloth near the sides turns away from the camera. Each picture is
unrolled onto the flat pattern with one smooth, symmetrical curve per height, fixed by landmarks
(collar seam, hem, body edges), so from the front the 3D tee reads exactly like the approved picture.

  python decals.py <enlarged pictures> <output folder> [names...]
"""
import json, os, sys, time
import numpy as np, cv2
from PIL import Image
from pattern import NECK_FRONT, NECK_BACK, HEM_MID, HEM_HALF
from prints import *
from regions import FRONT, BACK, LAND, STRAY, OWN_COLOUR, ALONE, SLEEVE, RAYS, SEAMS

CENTRE = 385.
K = 4


def ink_and_cover(name, side, folder):
    low = extract(name, side); rgb, alpha = load(name, side); H, W = alpha.shape
    path = f'{folder}/{name}-{side}.png'
    big = cv2.cvtColor(cv2.imread(path), cv2.COLOR_BGR2RGB).astype(np.float32) / 255; BH, BW = big.shape[:2]
    light = cv2.resize(low['light'], (BW, BH), interpolation=cv2.INTER_LINEAR)
    ink = np.clip(to_lin(big) / np.maximum(light, .3)[..., None], 0, 1).astype(np.float32)
    region, floor, ceil = region_mask((FRONT if side == 'front' else BACK)[name], BH, BW, K)
    base = low['base']; base_lab = lab(to_srgb(base)[None, None])[0, 0]
    A = lab(to_srgb(ink)); A = cv2.bilateralFilter(A, 7, 7, 2.2)
    de = np.linalg.norm((A - base_lab) * [1., 1.25, 1.25], axis=2).astype(np.float32)
    # Inside an illustration every tone is ink. At its outline the edge sits half way between cloth and
    # the local ink, which also discards the faint dark rim sharpening leaves around bright lettering.
    t = np.clip((de - floor) / (ceil - floor), 0, 1); tone = t * t * (3 - 2 * t)
    q = cv2.resize(de, (W, H), interpolation=cv2.INTER_AREA); local = cv2.GaussianBlur(cv2.dilate(q, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (7, 7))), (0, 0), 1.5)
    local = cv2.resize(local, (BW, BH), interpolation=cv2.INTER_LINEAR); edge = smooth(.30, .60, de / np.maximum(local, ceil * 1.15))
    solid = cv2.erode((cv2.morphologyEx(low['cover'], cv2.MORPH_CLOSE, np.ones((5, 5), np.uint8)) > .8).astype(np.uint8), cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (7, 7))).astype(np.float32)
    solid = cv2.resize(cv2.GaussianBlur(solid, (0, 0), 1.2), (BW, BH), interpolation=cv2.INTER_LINEAR)
    guide = cv2.resize(cv2.dilate(low['cover'], np.ones((3, 3))), (BW, BH), interpolation=cv2.INTER_LINEAR)
    cover = (tone * solid + edge * (1 - solid)) * smooth(.02, .22, guide) * region
    k = np.maximum(ink @ base / (base @ base), 1e-3)   # how bright a colour is, measured in the cloth's own
    if (name, side) in OWN_COLOUR:
        off = np.linalg.norm(ink - k[..., None] * base, axis=2) / (k * np.linalg.norm(base)); off = cv2.GaussianBlur(off.astype(np.float32), (0, 0), 1.5)
        cover *= np.where(k > 1.02, smooth(*OWN_COLOUR[name, side], off), 1.).astype(np.float32)
    for points in STRAY.get((name, side), ()):
        gone = np.zeros((BH, BW), np.uint8); cv2.fillPoly(gone, [(np.array(points) * K).round().astype(np.int32)], 255); cover *= 1 - cv2.GaussianBlur(gone, (0, 0), 1.6).astype(np.float32) / 255
    if (name, side) in RAYS:
        words, *ring = RAYS[name, side]; dark = np.zeros((BH, BW), np.uint8)
        for (middle, axes, turn), full in zip(ring, (1, 0)): cv2.ellipse(dark, (tuple(v * K for v in middle), tuple(v * K for v in axes), turn), full, -1)
        cv2.fillPoly(dark, [(np.array(words) * K).round().astype(np.int32)], 1); dark = cv2.GaussianBlur(dark.astype(np.float32), (0, 0), 2.)
        cover *= dark + (1 - dark) * smooth(1.02, 1.16, k.astype(np.float32))
    for above, below in SEAMS.get((name, side), ()):
        (y0, l0, r0), (y1, l1, r1) = np.array(above) * K, np.array(below) * K; rows = np.arange(int(y0) + 1, int(y1)); t = ((rows - y0) / (y1 - y0))[:, None]; left, right = l0 + (l1 - l0) * t, r0 + (r1 - r0) * t; u = (np.arange(BW)[None] - left) / (right - left)
        for layer in (ink, cover):
            a, b = (cv2.remap(layer, (l + u * (r - l)).astype(np.float32), np.full(u.shape, y, np.float32), cv2.INTER_LINEAR) for y, l, r in ((int(y0), l0, r0), (int(y1), l1, r1))); w = t[..., None] if layer.ndim == 3 else t; near = np.clip(np.minimum(u + .35, 1.35 - u) / .1, 0, 1); near = near[..., None] if layer.ndim == 3 else near
            layer[rows] = layer[rows] * (1 - near) + (a * (1 - w) + b * w) * near
    for way, line, rim in SLEEVE.get((name, side), ()):
        line = np.array(line, np.float32) * K; rows = np.arange(int(line[0, 1]), int(line[-1, 1])); at = np.interp(rows, line[:, 1], line[:, 0])[:, None]; x = np.arange(BW, dtype=np.float32)[None]
        past = (x - at) * way; within = (past > 0) & (past < 12 * K); back = np.where(within, at - past * way * .8, x).astype(np.float32); y = np.broadcast_to(rows[:, None], back.shape).astype(np.float32)
        ink[rows] = cv2.remap(ink, back, y, cv2.INTER_LINEAR); cover[rows] = cv2.remap(cover, back, y, cv2.INTER_LINEAR)
        rim = (np.array(rim) * K).round().astype(np.int32); gone = np.zeros((BH, BW), np.uint8); edge_ = rim[0, 0] + way * 40 * K; cv2.fillPoly(gone, [np.vstack([rim, [[edge_, rim[-1, 1]], [edge_, rim[0, 1]]]])], 255); cover *= 1 - cv2.GaussianBlur(gone, (0, 0), 1.6).astype(np.float32) / 255
        pen = np.zeros((BH, BW), np.uint8); cv2.polylines(pen, [rim], False, 255, 3, cv2.LINE_AA); pen = cv2.GaussianBlur(pen, (0, 0), 1.).astype(np.float32) / 255 * .8; full = ink[cover > .9]; dark = np.median(full[np.argsort(full.sum(1))[:len(full) // 50]], axis=0)
        ink = (ink * (1 - pen[..., None]) + dark * pen[..., None]).astype(np.float32); cover = np.maximum(cover, pen)
    if (name, side) in LETTERS:
        x0, y0, x1, y1 = (int(v * K) for v in LETTERS[name, side]); part = A[y0:y1, x0:x1] - base_lab; far_ = np.linalg.norm(part, axis=2)
        pick = far_ > np.percentile(far_[cover[y0:y1, x0:x1] > .5], 78); d = np.median(part[pick], axis=0); along = (part @ d) / (d @ d)
        cover[y0:y1, x0:x1] = smooth(.34, .70, along) * region[y0:y1, x0:x1]; colour = np.median(ink[y0:y1, x0:x1][pick], axis=0); ink[y0:y1, x0:x1] = ink[y0:y1, x0:x1] * .35 + colour * .65
    # Drop marks that never become proper ink: folds, hem stitches and stains in the photograph.
    q = cv2.resize(cover, (W, H), interpolation=cv2.INTER_AREA); n, marks, stats, _ = cv2.connectedComponentsWithStats((q > .05).astype(np.uint8), connectivity=8)
    top = np.zeros(n); np.maximum.at(top, marks.ravel(), q.ravel()); weak = (top < (.42 if (name, side) not in FAINT_ART else 0)) | ((stats[:, 4] < 5) & (top < .7))
    if name in ALONE:
        way, most = ALONE[name]; tint = cv2.resize(A[..., 0] - base_lab[0], (W, H), interpolation=cv2.INTER_AREA); mean = np.bincount(marks.ravel(), (tint * q).ravel(), n) / np.maximum(np.bincount(marks.ravel(), q.ravel(), n), 1e-6)
        kept = np.zeros(n, bool); box = LETTERS.get((name, side))
        if box: kept[np.unique(marks[int(box[1]):int(box[3]), int(box[0]):int(box[2])])] = True
        weak |= (mean * way > 0) & (stats[:, 4] <= most) & ~kept
    weak[0] = False
    drop = cv2.resize(cv2.dilate(weak[marks].astype(np.float32), np.ones((3, 3))), (BW, BH), interpolation=cv2.INTER_LINEAR); cover = cover * (1 - np.clip(drop, 0, 1))
    a, b = blur_masked(ink, (cover > .85).astype(np.float32), 5.); near = np.clip(b / .04, 0, 1); spread = a / np.maximum(b, 1e-4)
    mixin = near * (1 - smooth(.6, .95, cover))[..., None]; ink = ink * (1 - mixin) + spread * mixin
    # Everything far from ink takes a broad local ink colour, so small mip levels never bleed cloth or black.
    acc, wt = np.zeros_like(ink), np.zeros((BH, BW, 1), np.float32); small = cv2.resize(ink * cover[..., None], (W, H), interpolation=cv2.INTER_AREA); sc = cv2.resize(cover, (W, H), interpolation=cv2.INTER_AREA)
    sacc, swt = np.zeros((H, W, 3), np.float32), np.zeros((H, W, 1), np.float32)
    for sig in (3, 9, 27, 80, 240):
        x = cv2.GaussianBlur(small, (0, 0), sig); y = cv2.GaussianBlur(sc, (0, 0), sig)[..., None]; k = np.clip(y / .03, 0, 1) * (1 - swt); sacc += x / np.maximum(y, 1e-5) * k; swt += k
    wide = cv2.resize(sacc / np.maximum(swt, 1e-3), (BW, BH), interpolation=cv2.INTER_LINEAR)
    far = 1 - np.clip(cover[..., None] / .02 + near, 0, 1); ink = ink * (1 - far) + wide * far
    return ink, cover, base


# Artwork that runs off the body in the picture: (from picture row, half width in metres kept true to scale).
RUNS_OFF = {('angels-light', 'front'): (438, .12), ('angels-awakening', 'front'): (470, .13), ('angels-halo', 'front'): (480, .13), ('angels-dawn-bloom', 'front'): (0, .12),
            ('demons-bloom', 'front'): (0, .12), ('demons-wicked', 'front'): (330, .15), ('angels-dawn-bloom', 'back'): (420, .10), ('demons-bloom', 'back'): (520, .10)}
FAINT_ART = {('demons-rapture', 'front'), ('demons-rapture', 'back'), ('demons-bloom', 'front'), ('demons-bloom', 'back'), ('angels-dawn-bloom', 'front'), ('angels-dawn-bloom', 'back')}   # smoke and fine grey lettering
CARRIES_ON = {('angels-heaven', 'front')}   # the cloud bank simply continues around the sides
# Where a sleeve hides the end of a wing, petal or ray, it is drawn out to a point instead of stopping dead:
# (column where the picture ends, top and bottom of the artwork there, row of the tip, length of the tip), in picture pixels.
TIPS = {('demons-wicked', 'front'): [(212, 344, 489, 350, 50), (568, 353, 508, 352, 52)],
        ('demons-bloom', 'front'): [(577, 356, 421, 386, 30), (577, 437, 474, 464, 16), (575, 552, 682, 614, 24)],
        ('angels-light', 'front'): [(197, 444, 459, 441, 34), (586, 585, 614, 617, 28)]}
# Set a little smaller than in the picture, because the fold at the armhole would swallow the last letter: (scale, metres to the side, height that stays).
SMALLER = {('angels-bloom', 'back'): (.95, -.006, -.137)}
# One-colour lettering on the small back pictures: (x0, y0, x1, y1). Anything that is not the letter colour is a smudge.
LETTERS = {('angels-halo', 'back'): (306, 184, 484, 211), ('angels-light', 'back'): (322, 170, 440, 191), ('demons-tempt', 'back'): (314, 180, 452, 205), ('demons-wicked', 'back'): (286, 192, 478, 224),
           ('angels-heaven', 'back'): (330, 159, 438, 180), ('angels-awakening', 'back'): (328, 187, 444, 213), ('angels-divine', 'back'): (326, 244, 450, 276), ('angels-bloom', 'back'): (231, 212, 559, 249),
           ('demons-fire', 'back'): (325, 155, 436, 175), ('demons-sin', 'back'): (348, 178, 443, 206), ('demons-rapture', 'back'): (336, 255, 441, 281), ('demons-bloom', 'back'): (296, 207, 482, 227), ('demons-bloom', 'front'): (324, 668, 453, 690)}


def picture_xy(name, side, x, y):
    """Pattern metres to picture pixels (768 x 896). Lettering keeps its true proportions; only artwork that
    runs off the body is eased outwards, so that it still meets the seams of the real panel."""
    if (name, side) in SMALLER: size, aside, still = SMALLER[name, side]; x, y = (x - aside) / size, still + (y - still) / size
    collar, hem, arm, bottom = LAND[name][0 if side == 'front' else 1]; top = NECK_FRONT if side == 'front' else NECK_BACK
    sy = (hem - collar) / (top - HEM_MID); py = collar + (top - y) * sy; S = sy * (.93 if side == 'front' else .97)
    edge = arm + (bottom - arm) * np.clip((py - 500) / (hem - 500), 0, 1.05) - 11 * np.clip((530 - py) / 40, 0, 1)
    ax = np.abs(x); f = ax * S
    if (name, side) in RUNS_OFF:
        start, x0 = RUNS_OFF[name, side]; span = HEM_HALF - x0; u = np.maximum(ax - x0, 0) / span
        c = np.clip(2 * (1 - (edge / S - x0) / span), 0, .9); eased = (np.minimum(ax, x0) + span * (u - c * u * u / 2)) * S
        k = np.clip((py - start) / 60, 0, 1) if start else 1.; k = k * k * (3 - 2 * k) if start else 1.; f = f + (eased - f) * k
    px = CENTRE + np.sign(x) * f
    return px, py


def drawn_out(name, side, px, py):
    """Past the end of the picture the artwork narrows to a tip. Returns where to look, and what to keep."""
    qx, qy, keep = px.copy(), py.copy(), np.ones_like(px)
    for right in (False, True):
        tips = [t for t in TIPS[name, side] if (t[0] > CENTRE) == right]
        if not tips: continue
        beyond = (px > min(t[0] for t in tips)) if right else (px < max(t[0] for t in tips)); keep[beyond] = 0
        for limit, y0, y1, tip, length in tips:
            d = (px - limit) * (1 if right else -1); s = np.clip(d / length, 0, 1) ** 1.5; top, low = y0 + (tip - y0) * s, y1 + (tip - y1) * s
            here = beyond & (d < length) & (py > top) & (py < low); past = np.maximum(d, 0) * .45
            qx = np.where(here, np.where(d > 0, limit - past * (1 if right else -1), px), qx); qy = np.where(here, y0 + (py - top) / np.maximum(low - top, 1e-3) * (y1 - y0), qy); keep[here] = 1
    return qx, qy, keep


def carried_on(name, x, px, py):
    """Beyond the picture's edge, borrow cloud from further in (and lower or higher), blended over a soft seam."""
    collar, hem, arm, bottom = LAND[name][0]; edge = arm + (bottom - arm) * np.clip((py - 500) / (hem - 500), 0, 1.05) - 11 * np.clip((530 - py) / 40, 0, 1)
    f = np.abs(px - CENTRE); w = np.clip((f - (edge - 26)) / 20, 0, 1); w = w * w * (3 - 2 * w)
    k = np.clip((py - 318) / 447, 0, 1); qx = CENTRE + np.sign(x) * (f - 128); qy = py + 120 - 190 * k
    return qx, qy, np.where(py < 300, 0 * w, w), np.where((py < 432) & (f > edge - 6), 0., 1.)


def lay(name, side, ink, cover, longest):
    """Resample into a tight pattern-space rectangle around the print."""
    n = 512; X, Y = np.meshgrid(np.linspace(-.306, .306, n), np.linspace(-.004, -.744, n)); px, py = picture_xy(name, side, X, Y)
    keep = 1.
    if (name, side) in TIPS: px, py, keep = drawn_out(name, side, px, py)
    probe = cv2.remap(cv2.resize(cover, (768, 896), interpolation=cv2.INTER_AREA), px.astype(np.float32), py.astype(np.float32), cv2.INTER_LINEAR) * keep; hit = np.argwhere(probe > .06)
    (r0, c0), (r1, c1) = hit.min(0), hit.max(0); x0, x1, y1, y0 = X[0, c0] - .006, X[0, c1] + .006, min(Y[r0, 0] + .006, -.002), Y[r1, 0] - .006
    w, h = x1 - x0, y1 - y0; W = int(round(longest * w / max(w, h) / 4)) * 4; H = int(round(longest * h / max(w, h) / 4)) * 4
    # Supersample twice, then shrink: clean edges without shimmer.
    X, Y = np.meshgrid(x0 + (np.arange(W * 2) + .5) / (W * 2) * w, y1 - (np.arange(H * 2) + .5) / (H * 2) * h); px, py = picture_xy(name, side, X, Y); ends = None
    if (name, side) in TIPS: px, py, ends = drawn_out(name, side, px, py)
    mx, my = ((px + .5) * K - .5).astype(np.float32), ((py + .5) * K - .5).astype(np.float32)
    A = cv2.remap(cover, mx, my, cv2.INTER_LINEAR); C = cv2.remap(ink, mx, my, cv2.INTER_CUBIC, borderMode=cv2.BORDER_REPLICATE)
    if ends is not None: A = A * ends.astype(np.float32)
    if (name, side) in CARRIES_ON:
        qx, qy, w, keep = carried_on(name, X, px, py); m2x, m2y = ((qx + .5) * K - .5).astype(np.float32), ((qy + .5) * K - .5).astype(np.float32); w = w.astype(np.float32)
        A2 = cv2.remap(cover, m2x, m2y, cv2.INTER_LINEAR); C2 = cv2.remap(ink, m2x, m2y, cv2.INTER_CUBIC, borderMode=cv2.BORDER_REPLICATE)
        A = A * keep.astype(np.float32) * (1 - w) + A2 * w; C = C * (1 - w[..., None]) + C2 * w[..., None]
        A = A * smooth(y0 + .001, y0 + .018, Y).astype(np.float32)   # the clouds thin out before the hem, with no hard edge
    A = cv2.resize(A, (W, H), interpolation=cv2.INTER_AREA); C = cv2.resize(C, (W, H), interpolation=cv2.INTER_AREA)
    out = np.dstack([to_srgb(np.clip(C, 0, 1)), np.clip(A, 0, 1)]); return (np.clip(out, 0, 1) * 255).round().astype(np.uint8), [round(float(v), 5) for v in (x0, y0, x1, y1)]


if __name__ == '__main__':
    folder, out = sys.argv[1:3]; os.makedirs(out, exist_ok=True); path = f'{out}/prints.json'
    book = json.load(open(path)) if os.path.exists(path) else {}
    for name in sys.argv[3:] or IDS:
        t = time.time(); entry = {}
        for side in ('front', 'back'):
            ink, cover, base = ink_and_cover(name, side, folder)
            if side == 'front': entry['dye'] = [round(float(v), 5) for v in base]
            longest = 2048 if side == 'front' else 1024
            im, rect = lay(name, side, ink, cover, longest); size = [im.shape[1], im.shape[0]]
            Image.fromarray(im, 'RGBA').save(f'{out}/{name}-{side}-close.webp', quality=88, alpha_quality=92, method=5, exact=True)
            half = cv2.resize(im, (size[0] // 2, size[1] // 2), interpolation=cv2.INTER_AREA)
            Image.fromarray(half, 'RGBA').save(f'{out}/{name}-{side}.webp', quality=84, alpha_quality=88, method=5, exact=True)
            entry[side] = dict(rect=rect, size=size)
        book[name] = entry; json.dump(book, open(path, 'w'), indent=1)
        print(name, entry['front']['size'], entry['back']['size'], [os.path.getsize(f'{out}/{name}-{s}.webp') // 1024 for s in ('front', 'front-close', 'back', 'back-close')], 'kB %.1fs' % (time.time() - t), flush=True)
