"""Construction textures shared by every tee: seams, twin-needle hems, rib, washed edges, knit and stitches.

  tee-height.webp   atlas, one channel: relief in millimetres, 0.5 = flat, full scale = 2.4 mm
  tee-mask.webp     atlas: R wash fade, G cavity, B rib and folded hems
  knit.webp         tileable jersey (24 x 24 mm): R relief, G yarn shade
  stitch.webp       tileable run of topstitching (8 stitches, 24 x 3 mm): RGB normal, alpha cover
"""
import sys, os
import numpy as np, cv2
from PIL import Image
from pattern import *
from pattern import bezier

S = lambda a, b, x: (lambda t: t * t * (3 - 2 * t))(np.clip((x - a) / (b - a), 0, 1))
G = lambda x, s: np.exp(-(x / s) ** 2)
rng = np.random.default_rng(11)


def save(path, values, size=None, **how):
    """0 to 1 in red, green, blue (and cover), saved small enough for the browser."""
    im = Image.fromarray((np.clip(values, 0, 1) * 255).round().astype(np.uint8))
    (im.resize(size, Image.LANCZOS) if size else im).save(path, method=5, **how)


def noise(h, w, lo, hi, sx=1., sy=1., power=1., seed=None, tile=True):
    """Band-limited noise, unit deviation. lo/hi: wavelengths in pixels. sx, sy stretch the grain."""
    r = np.random.default_rng(seed) if seed is not None else rng
    f = np.fft.rfft2(r.normal(size=(h, w)))
    fy = np.fft.fftfreq(h)[:, None] * sy; fx = np.fft.rfftfreq(w)[None] * sx
    k = np.hypot(fx, fy); k[0, 0] = 1
    band = S(1 / hi * .6, 1 / hi, k) * (1 - S(1 / lo, 1 / lo * 1.6, k)) / k ** power
    n = np.fft.irfft2(f * band, s=(h, w)); n -= n.mean()
    return (n / n.std()).astype(np.float32)


def arc(pts, curve):
    """Arc length of the nearest point on a curve."""
    a, b = curve[:-1], curve[1:]; best = np.full(len(pts), np.inf); s = np.zeros(len(pts)); run = 0.
    for p, q in zip(a, b):
        d = q - p; l = np.hypot(*d); t = np.clip(((pts - p) @ d) / max(l * l, 1e-12), 0, 1)
        e = np.hypot(pts[:, 0] - p[0] - t * d[0], pts[:, 1] - p[1] - t * d[1])
        near = e < best; best[near] = e[near]; s[near] = run + t[near] * l; run += l
    return s


def layer_maps(back, W, H):
    # Distances are smooth, so measure them on a quarter grid and enlarge.
    w, h = W // 2, H // 2
    u = (np.arange(w) + .5) / w; v = 1 - (np.arange(h) + .5) / h
    X, Y = np.meshgrid((u - .5) * ATLAS_W * (-1 if back else 1), v * LAYER_H + Y_LOW)
    flat = np.stack([X.ravel(), Y.ravel()], 1); isback = np.full(len(flat), back)
    info = bands(flat, isback)
    p = np.abs(flat) * [1, 0] + flat * [0, 1]
    up = lambda a: cv2.resize(np.clip(a, -1, 1).reshape(h, w).astype(np.float32), (W, H), interpolation=cv2.INTER_LINEAR) * 1000  # mm
    seam_curve = neck_seam(not back); top, bottom = sleeve_points()
    d = {k: up(info[k]) for k in ('armhole', 'collar', 'neck_edge', 'shoulder')}
    d['cuff'] = up(np.where(p[:, 0] > SHOULDER[0] - .04, info['cuff'], .5)); d['hem'] = up(info['hem'])
    side = np.minimum(curve_distance(p, np.array([UNDERARM, (HEM_HALF, HEM_SIDE)])), curve_distance(p, bezier(bottom, bottom + (-.03, .018), (UNDERARM[0] + .018, UNDERARM[1] - .004), UNDERARM)))
    d['side'] = up(side)
    # Which side of the armhole and of the collar seam a point is on.
    arm = armhole(); ax = np.interp(-p[:, 1], -arm[:, 1], arm[:, 0]); d['body'] = up(np.clip(ax - p[:, 0], -.2, .2))
    ys = np.interp(p[:, 0], seam_curve[::-1, 0], seam_curve[::-1, 1]); inrib = (p[:, 0] <= NECK_HALF + .001) & (p[:, 1] >= ys - 1e-6)
    d['ribside'] = up(np.where(inrib, info['collar'], -info['collar']))
    s_neck = arc(p, seam_curve); d['neck_arc'] = up(s_neck)
    d['X'] = up(X.ravel()); d['Y'] = up(Y.ravel())
    return d


def atlas(out, W=2048):
    H = 1536; heights, masks = [], []
    for back in (False, True):
        d = layer_maps(back, W, H); n = lambda *a, **k: noise(H, W, *a, **k)
        px = W / (ATLAS_W * 1000)  # pixels per mm
        h = np.zeros((H, W), np.float32); fade = np.zeros_like(h); cav = np.zeros_like(h); thick = np.zeros_like(h)
        rag = n(3, 40, power=.6) * .5 + n(30, 200) * .5
        # Folded hems: a doubled band closed by two needle lines, with the slight twist ("roping") washing leaves.
        for key, along in (('hem', d['X']), ('cuff', d['X'] * .56 + d['Y'] * .83)):
            e = d[key]
            band = S(-1., .8, e) * (1 - S(23.6, 25.6, e)); h += .55 * band; thick = np.maximum(thick, band)
            wob = n(24, 120) * 2.4
            rope = np.sin((along + e * .85 + wob) * 2 * np.pi / 8.5) * S(1.5, 6, e) * (1 - S(14, 24, e)) * (.35 + .65 * S(-.4, .9, n(60, 240)))
            h += .17 * rope
            gather = np.sin((along + wob * 1.3) * 2 * np.pi / 6.2) * G(e - 28, 7) * S(.1, 1, n(50, 220))
            h += .13 * gather
            for at in (18., 23.2):
                h -= .34 * G(e - at, .85); cav += .55 * G(e - at, .8)
                fade += .42 * G(np.abs(e - at) - 1.5, 1.0) * S(-1.2, 1.1, rag)
            fade += (.95 * (1 - S(.4, 3.0, e)) + .32 * G(e - 25.5, 1.6)) * S(-1.6, .9, rag) * (e > -3) + .20 * band * np.clip(rope, 0, 1)
        # Armhole: seam groove, allowance pressed towards the body, twin needles.
        a = d['armhole']; body = d['body']; b = np.where(body > 0, a, -a)
        ridge = S(-.6, .8, b) * (1 - S(8.4, 10.5, b)); h += .42 * ridge - .75 * G(a, .9); cav += .8 * G(a, .8)
        wob = n(20, 90) * 1.8; along = d['Y'] * .97 + d['X'] * .2
        h += .14 * np.sin((along + wob) * 2 * np.pi / 6.8) * G(b - 5, 9) * S(-.2, .9, n(40, 160))
        for at in (2.4, 7.4): h -= .3 * G(b - at, .8); cav += .45 * G(b - at, .8); fade += .3 * G(np.abs(b - at) - 1.4, .9) * S(-1, 1, rag)
        fade += .55 * G(b - .9, 1.1) * S(-1.4, .8, rag) + .16 * ridge
        # Shoulder and side seams.
        for key, k in (('shoulder', .8), ('side', 1.)):
            q = d[key]; h += .34 * k * (1 - S(4.5, 7.5, q)) - .8 * k * G(q, .9); cav += .6 * k * G(q, .9); fade += .42 * k * G(q - 1.4, 1.3) * S(-1.2, .9, rag) + .12 * k * (1 - S(5, 9, q))
            h += .10 * np.sin((d['Y'] * (1 if key == 'side' else .2) + d['X'] * (0 if key == 'side' else 1) + wob) * 2 * np.pi / 7.5) * G(q - 7, 7)
        # Collar: ribbing along its short side, seam, and the twin line below it.
        r = d['ribside']; rib = S(-.2, .5, r)
        ribs = np.abs(np.sin(d['neck_arc'] * np.pi / 2.35 + n(40, 200) * .12)) ** .7
        h += rib * (.55 + .42 * (ribs - .5)) ; cav += rib * .55 * (1 - ribs) ** 2; thick = np.maximum(thick, rib)
        h += rib * .35 * (1 - S(.0, 4.5, d['neck_edge'])) * -1
        out_ = -r; ridge = S(-.4, .7, out_) * (1 - S(8.8, 11, out_)); h += .42 * ridge - .8 * G(r, .8); cav += .75 * G(r, .8)
        for at in (2.6, 7.6): h -= .3 * G(out_ - at, .8); cav += .45 * G(out_ - at, .8); fade += .34 * G(np.abs(out_ - at) - 1.4, .9) * S(-1, 1, rag)
        fade += .55 * G(out_ - .8, 1.2) * S(-1.4, .8, rag) + rib * (.42 * (1 - S(.6, 3.4, d['neck_edge'])) + .10 * ribs) + .12 * ridge
        # The cloth itself: soft creases kept from wear, never a pattern.
        crease = sum(k * (np.abs(noise(H, W, l * .6, l * 1.7, sx=sx, seed=s + back * 50)) ** .8 - .8) for k, l, sx, s in ((.055, 60, .8, 1), (.075, 130, 1.2, 2), (.018, 26, .9, 3)))
        h += crease * (1 - .75 * thick) * S(8, 30, np.minimum(d['hem'], np.minimum(d['collar'], d['armhole'])))
        # Wash: cloudy, slightly streaked down the length, drier-looking on raised threads.
        cloud = n(120, 700) * .5 + n(24, 140, sy=.45) * .35 + n(3, 16, sy=.5, power=.4) * .33
        fade = np.clip(fade, 0, 1); wash = np.clip(.5 + cloud * .16, 0, 1)
        heights.append(h); masks.append(np.stack([np.clip(.30 * wash + .78 * fade, 0, 1), np.clip(cav, 0, 1), thick], 2))
        print('layer', 'back' if back else 'front', 'relief mm', h.min().round(2), h.max().round(2), flush=True)
    H2 = np.vstack(heights); M = np.vstack(masks)
    save(f'{out}/tee-height.webp', .5 + H2 / 2.4, quality=94); save(f'{out}/tee-mask.webp', M, quality=86)


def knit(out, N=1024, wales=32, courses=42):
    """Single jersey seen from the right side: columns of interlocking Vs, spun from slightly uneven cotton."""
    y, x = np.mgrid[0:N, 0:N].astype(np.float32) / N
    sway = noise(N, N, 120, 500, sx=.35, sy=1.6, seed=5) * .07
    u = x * wales + sway; v = y * courses + noise(N, N, 120, 700, seed=9) * .16
    slub = noise(N, N, 30, 260, sx=.22, sy=3.2, seed=7)
    relief = np.zeros((N, N), np.float32); lean = np.zeros((N, N), np.float32)
    fu = u % 1.
    for leg in (0, 1):
        c, sgn = (.26, 1.) if leg == 0 else (.74, -1.)
        for k in (-1, 0, 1, 2):
            # A leg is a plump ellipse, tilted outwards going up, overlapping the next course.
            du = fu - c; dv = (v % 1.) + 0. - k + .5 - .0
            th = np.arctan(.62) * sgn                     # lean of the loop leg
            a = du * np.cos(th) - dv * np.sin(th) * .78; b_ = du * np.sin(th) + dv * np.cos(th) * .78
            r2 = (a / (.235 + .018 * slub)) ** 2 + (b_ / .60) ** 2
            z = np.sqrt(np.clip(1 - r2, 0, 1)) * (.80 + .20 * np.clip(-b_ / .6, -1, 1))
            fibres = .05 * np.sin((a * 9.5 + b_ * 3.6 * sgn) * 2 * np.pi) * (z > .15)
            z = z + fibres; pick = z > relief
            relief = np.where(pick, z, relief); lean = np.where(pick, sgn, lean)
    fuzz = noise(N, N, 1.6, 9, power=.35, seed=8); mott = noise(N, N, 40, 900, power=1.1, seed=10)
    pad = 24; wrap = np.pad(relief, pad, mode='wrap'); relief = cv2.GaussianBlur(wrap, (0, 0), 1.5)[pad:-pad, pad:-pad]
    relief = np.clip(relief + fuzz * .035 + slub * .03, 0, 1.15) / 1.15
    shade = np.clip(.5 + .30 * (relief - .55) + slub * .055 + fuzz * .035 + mott * .03, 0, 1)
    save(f'{out}/knit.webp', np.stack([relief, shade, np.zeros_like(relief)], 2), quality=90)


def stitch(out, W=1024, H=128, count=8):
    """Eight lockstitches, 3 mm each on a 3 mm wide strip: plump, twisted, slightly slanted, sinking at both ends."""
    y, x = np.mgrid[0:H, 0:W].astype(np.float32); u = x / W * count; v = (y / (H - 1) - .5) * 3.0  # mm across
    jitter = np.random.default_rng(4)
    height = np.zeros((H, W), np.float32); cover = np.zeros((H, W), np.float32)
    for k in range(-1, count + 1):
        j = jitter.normal(size=4) if 0 <= k < count else np.zeros(4)
        t = u - k - .5; along = t * 3.0
        c = v - (.05 * j[0] + along * (.055 + .02 * j[1])); half = 1.34 + .05 * j[2]
        rad = .40 * np.sqrt(np.clip(1 - (along / (half + .12)) ** 6, 0, 1)) + 1e-4
        inside = np.abs(along) < half + .12
        z = np.sqrt(np.clip(1 - (c / rad) ** 2, 0, 1)) * .42 * np.clip(1 - (along / (half + .16)) ** 4, 0, 1)
        ply = .5 + .5 * np.sin((along * 2.1 + c * 2.4) * 2 * np.pi / 1.0)
        z = z * (.86 + .14 * ply) * inside; height = np.maximum(height, z); cover = np.maximum(cover, S(1.08, .90, np.abs(c) / rad) * inside)
    height = cv2.GaussianBlur(height, (0, 0), 1.3)
    mm = W / (count * 3.0); gx = np.gradient(np.hstack([height[:, -8:], height, height[:, :8]]), axis=1)[:, 8:-8] * mm; gy = np.gradient(height, axis=0) * (H - 1) / 3.0
    n = np.stack([-gx, gy, np.ones_like(gx)], 2); n /= np.linalg.norm(n, axis=2, keepdims=True)
    save(f'{out}/stitch.webp', np.dstack([n * .5 + .5, cover]), size=(512, 64), lossless=True, exact=True)


if __name__ == '__main__':
    out = sys.argv[1]; os.makedirs(out, exist_ok=True)
    what = sys.argv[2:] or ['atlas', 'knit', 'stitch']
    for w in what: globals()[w](out)
