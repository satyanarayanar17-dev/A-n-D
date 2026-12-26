"""Geometry of the A&D emblem sculpture, computed from the traced logo.

Run with a Python that has numpy, scipy, opencv and scikit-image:
    python emblem_geometry.py <out_dir>
Writes <out_dir>/emblem-geometry.npz (meshes, pivots) and debug images, and the
piece textures (normal + ORM).  build-emblem.py (Blender) turns the npz into
emblem.blend / emblem.glb.

Principle: every mesh is a 2D region of the logo mask given depth by a pure
shear in z.  The front orthographic silhouette is therefore the logo itself.
Units while building: SVG units (viewBox 594 x 430), 1 unit = 5 mm.
"""
import sys, re, os, json
import numpy as np, cv2
from scipy.spatial import Delaunay
from scipy.interpolate import PchipInterpolator
from scipy.ndimage import gaussian_filter1d, map_coordinates
from skimage.segmentation import watershed

HERE = os.path.dirname(os.path.abspath(__file__))
REPO = os.path.abspath(os.path.join(HERE, "..", "..", ".."))
LOGO = os.path.join(REPO, "assets", "brand", "logo")
OUT = sys.argv[1] if len(sys.argv) > 1 else os.path.join(REPO, "assets", "3d", "house", "emblem")
os.makedirs(OUT, exist_ok=True)
S = 4                      # raster px per SVG unit
W, H = 594 * S, 430 * S
UNIT = 0.005               # metres per SVG unit (2.97 m wide)
rng = np.random.default_rng(7)

# ----------------------------------------------------------------- SVG masks
def svg_masks():
    svg = open(os.path.join(LOGO, "mark-split.svg")).read()
    out = {}
    for pid, d in re.findall(r'<path id="([^"]+)" d="([^"]+)"', svg):
        toks = re.findall(r'[MLCZ]|-?\d*\.?\d+(?:e-?\d+)?', d)
        i, polys, cur, pos = 0, [], [], None
        while i < len(toks):
            t = toks[i]
            if t == 'M':
                if cur: polys.append(cur)
                pos = (float(toks[i+1]), float(toks[i+2])); cur = [pos]; i += 3; cmd = 'L'
            elif t == 'L': cmd = 'L'; i += 1
            elif t == 'C': cmd = 'C'; i += 1
            elif t == 'Z':
                if cur: polys.append(cur); cur = []
                i += 1
            else:
                if cmd == 'L':
                    pos = (float(toks[i]), float(toks[i+1])); cur.append(pos); i += 2
                else:
                    p0 = np.array(pos); p1, p2, p3 = [np.array((float(toks[i+k]), float(toks[i+k+1]))) for k in (0, 2, 4)]
                    for tt in np.linspace(0, 1, 7)[1:]:
                        q = (1-tt)**3*p0 + 3*(1-tt)**2*tt*p1 + 3*(1-tt)*tt**2*p2 + tt**3*p3
                        cur.append((q[0], q[1]))
                    pos = (p3[0], p3[1]); i += 6
        if cur: polys.append(cur)
        m = np.zeros((H, W), np.uint8)
        # even-odd fill, 1/16 px precision
        cv2.fillPoly(m, [np.round(np.array(p) * S * 16).astype(np.int32) for p in polys], 255, shift=4)
        out[pid] = m > 127
    return out

MASK = svg_masks()

def closed(m, r_units):
    """Close hairline shadow slits of the trace (they are creases, not holes)."""
    k = int(round(r_units * S)) * 2 + 1
    c = cv2.morphologyEx(m.astype(np.uint8), cv2.MORPH_CLOSE, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (k, k)))
    # the trace is stair-stepped (it came from a 594 px picture): fair the outline
    return cv2.GaussianBlur(c.astype(np.float32), (0, 0), SMOOTH * S) > 0.5
SMOOTH = float(os.environ.get("EMBLEM_SMOOTH", 0.8))
CLOSE = dict(angel=float(os.environ.get("EMBLEM_CLOSE_ANGEL", 2.2)), demon=float(os.environ.get("EMBLEM_CLOSE_DEMON", 3.0)))

def puff(name):
    im = cv2.imread(os.path.join(LOGO, "layers", "puff-%s.png" % name), cv2.IMREAD_UNCHANGED)
    g = cv2.cvtColor(im[:, :, :3], cv2.COLOR_BGR2GRAY).astype(np.float32)
    g = cv2.resize(g, (W, H), interpolation=cv2.INTER_CUBIC)
    return cv2.GaussianBlur(g, (0, 0), 2.0)

# ----------------------------------------------------------------- helpers
def spline(pts, n=None, step=1.5):
    """Smooth curve through pts (SVG units) -> samples in px, uniform arc length."""
    p = np.array(pts, float) * S
    if len(p) == 2:
        p = np.array([p[0], (p[0] + p[1]) / 2, p[1]])
    t = np.r_[0, np.cumsum(np.linalg.norm(np.diff(p, axis=0), axis=1))]
    fx, fy = PchipInterpolator(t, p[:, 0]), PchipInterpolator(t, p[:, 1])
    tt = np.linspace(0, t[-1], 2000)
    q = np.c_[fx(tt), fy(tt)]
    s = np.r_[0, np.cumsum(np.linalg.norm(np.diff(q, axis=0), axis=1))]
    if n is None: n = max(8, int(s[-1] / step))
    ss = np.linspace(0, s[-1], n)
    return np.c_[np.interp(ss, s, q[:, 0]), np.interp(ss, s, q[:, 1])], s[-1]

def sample(img, xy):
    return map_coordinates(img.astype(np.float32), [xy[:, 1], xy[:, 0]], order=1, mode='nearest')

def draw_poly(pts, thick=1, n=None):
    m = np.zeros((H, W), np.uint8)
    c, _ = spline(pts)
    cv2.polylines(m, [np.round(c).astype(np.int32)], False, 255, thick)
    return m > 0

def sweep(xy_units, origin, zmax, dmax, power=1.6):
    d = np.linalg.norm(xy_units - np.array(origin), axis=1)
    return zmax * np.clip(d / dmax, 0, 1.3) ** power

# ----------------------------------------------------------------- strip mesh
def strip_mesh(center, region, cap, nu, nv, zfun, thick=(1.6, 0.8), bevel=2.0, taper_root=0.0,
               wuv=28.0, round_tube=False, trim=True, dome=None, end_round=None, smooth=5.0,
               tip_taper=None, root_taper=None, knuckles=None, grow=0.0, ideal=None, splits=()):
    """Lens-shaped closed mesh along a centre line.
    center: control points (units) root->tip.  region: bool image the strip may occupy.
    cap: max half width (units) scalar or f(u).  zfun(xy_units, u, s, vrel, halfw) -> mid z (units).
    Returns dict(verts(units, z toward viewer), faces, uv, root, tip)."""
    c, L = spline(center)
    n0 = len(c)
    tan = np.gradient(c, axis=0); tan /= np.linalg.norm(tan, axis=1)[:, None] + 1e-9
    nor = np.c_[-tan[:, 1], tan[:, 0]]
    us = np.linspace(0, 1, n0)
    capf = cap if callable(cap) else (lambda u: cap)
    def measure(region):
        a = np.full(n0, np.nan); b = np.full(n0, np.nan)
        for i in range(n0):
            cp = capf(us[i]) * S
            ks = np.arange(-cp, cp + 0.25, 0.5)
            pts = c[i] + ks[:, None] * nor[i]
            xi = np.clip(np.round(pts[:, 0]).astype(int), 0, W-1); yi = np.clip(np.round(pts[:, 1]).astype(int), 0, H-1)
            ins = region[yi, xi]
            if not ins.any(): continue
            mid = len(ks) // 2
            if not ins[mid]:
                idx = np.where(ins)[0]; j = idx[np.argmin(np.abs(idx - mid))]
                if abs(ks[j]) > cp * 0.7: continue
                mid = j
            lo = mid
            while lo > 0 and ins[lo-1]: lo -= 1
            hi = mid
            while hi < len(ks)-1 and ins[hi+1]: hi += 1
            a[i], b[i] = ks[lo], ks[hi]
        return a, b
    def filled(a):
        v = ~np.isnan(a); ix = np.arange(n0)
        return np.interp(ix, ix[v], a[v]) if v.sum() >= 2 else np.zeros(n0)
    a, b = measure(region)
    valid = ~np.isnan(a)
    if not valid.any(): return None
    if ideal:
        # one whole blade: an ideal vane outline, let out or taken in a little to follow the drawing
        if valid.sum() < 4: return None
        a, b = filled(a), filled(b)
        sel = (us > 0.3) & (us < 0.85)
        Wa, Wb = np.percentile(-a[sel], 80), np.percentile(b[sel], 80)
        Wa, Wb = max(Wa, 0.3 * (Wa + Wb)), max(Wb, 0.3 * (Wa + Wb))
        shp = ideal[0](us)
        am, bm = measure(ideal[3])                 # how far the drawing lets the blade go
        am, bm = filled(am), filled(bm)
        am = gaussian_filter1d(am, smooth, mode='nearest'); bm = gaussian_filter1d(bm, smooth, mode='nearest')
        if ideal[2] is None:                     # width given by the cap alone
            Wa = Wb = np.array([capf(u) for u in us]) * S / np.maximum(shp, 0.05) * shp.max() if False else capf(0.5) * S
        hi = 1.0 if ideal[2] is None else ideal[2]
        if len(ideal) > 4:
            # centre the blade on its own visible part, then let it out to its full width inside the drawing
            ao, bo = measure(ideal[4]); vo = ~np.isnan(ao)
            if vo.sum() >= 6:
                mid = gaussian_filter1d(filled((ao + bo) / 2), 2 * smooth, mode='nearest')
                mid = mid * np.clip(us / 0.25, 0, 1)            # the root stays on the given line
                hw = hi * Wa * shp
                lo_ = ideal[1] * Wa * shp
                a = np.minimum(np.maximum(am, mid - hw), mid - lo_)
                b = np.maximum(np.minimum(bm, mid + hw), mid + lo_)
            else:
                a = -np.clip(np.minimum(-am, hi * Wa * shp), ideal[1] * Wa * shp, None)
                b = np.clip(np.minimum(bm, hi * Wb * shp), ideal[1] * Wb * shp, None)
        else:
            a = -np.clip(np.minimum(-am, hi * Wa * shp), ideal[1] * Wa * shp, None)
            b = np.clip(np.minimum(bm, hi * Wb * shp), ideal[1] * Wb * shp, None)
        valid[:] = True
    # longest valid block
    best, cur0 = (0, -1), None
    for i in range(n0 + 1):
        if i < n0 and valid[i]:
            if cur0 is None: cur0 = i
        else:
            if cur0 is not None and i - cur0 > best[1] - best[0]: best = (cur0, i)
            cur0 = None
    i0, i1 = best
    if i1 - i0 < 6: return None
    if not trim:
        pass
    a, b = a[i0:i1].copy(), b[i0:i1].copy(); c2, nor2, us2 = c[i0:i1], nor[i0:i1], us[i0:i1]
    a = gaussian_filter1d(a, smooth, mode='nearest') - grow * S; b = gaussian_filter1d(b, smooth, mode='nearest') + grow * S
    if tip_taper or root_taper:
        # one clean blade: the half width may never exceed a fair taper toward the point
        pos = np.linspace(0, 1, len(a)); hmax = np.percentile((b - a) / 2, 90)
        env = np.full(len(a), 1e9)
        if tip_taper: env = np.minimum(env, 1.3 * hmax * np.clip((1 - pos) / tip_taper, 0, 1) ** 0.6)
        if root_taper: env = np.minimum(env, 1.3 * hmax * np.clip(pos / root_taper, 0, 1) ** 0.6)
        mv = (a + b) / 2; hf = np.minimum((b - a) / 2, env)
        a, b = mv - hf, mv + hf
    for (su, side, depth) in splits:          # a soft split in the vane
        pos = np.linspace(0, 1, len(a)); cut = 1 - depth * np.exp(-((pos - su) / 0.012) ** 2)
        mv = (a + b) / 2
        if side > 0: b = mv + (b - mv) * cut
        else: a = mv + (a - mv) * cut
    m = len(a)
    # close both ends smoothly (quarter-round over a few px)
    dist = np.arange(m) * (L / (n0 - 1))
    endr = end_round * S if end_round else max(3.0, min(8.0, 0.25 * np.nanmax(b - a)))
    def endf(d): return np.sqrt(np.clip(1 - (1 - np.clip(d / endr, 0, 1)) ** 2, 0, 1))
    e = endf(dist) * endf(dist[-1] - dist)
    midv = (a + b) / 2
    half = np.maximum((b - a) / 2 * e, 0.12)
    a, b = midv - half, midv + half
    # resample to nu stations, denser near both ends
    tq = np.linspace(0, 1, nu); tq = 0.55 * (0.5 - 0.5 * np.cos(np.pi * tq)) + 0.45 * tq
    q = tq * (m - 1)
    def rs(arr): return np.interp(q, np.arange(m), arr)
    A, B = rs(a), rs(b)
    C = np.c_[rs(c2[:, 0]), rs(c2[:, 1])]; N = np.c_[rs(nor2[:, 0]), rs(nor2[:, 1])]
    N /= np.linalg.norm(N, axis=1)[:, None]
    U = rs(us2); D = rs(dist)
    shaft = gaussian_filter1d((A + B) / 2, 3, mode='nearest')
    shaft = np.clip(shaft, A + 0.1 * (B - A), B - 0.1 * (B - A))
    t = np.linspace(0, 1, nv)
    if round_tube: t = 0.5 - 0.5 * np.cos(np.pi * t)
    V = A[:, None] + (B - A)[:, None] * t[None, :]                    # px offsets
    P = C[:, None, :] + V[:, :, None] * N[:, None, :]                 # px
    xy = P.reshape(-1, 2) / S                                         # units
    halfw = np.repeat((B - A) / 2 / S, nv)
    sN = np.tile(t * 2 - 1, nu)
    vrel = ((V - shaft[:, None]) / S).reshape(-1)
    uu = np.repeat(tq, nv)
    dv = (np.minimum(t, 1 - t)[None, :] * (B - A)[:, None] / S).reshape(-1)
    du = np.repeat(np.minimum(D - D[0], D[-1] - D), nv) / S
    d = np.minimum(dv, du)
    if round_tube:
        r = np.maximum(halfw, 1e-3)
        f = np.sqrt(np.clip(1 - sN ** 2, 0, 1)) * np.sqrt(np.clip(1 - (1 - np.clip(du / np.maximum(r, .5), 0, 1)) ** 2, 0, 1))
        if knuckles:
            for kk in knuckles: f = f * (1 + 0.22 * np.exp(-((uu - kk) / 0.035) ** 2))
        zt, zb = r * f * thick[0], -r * f * thick[1]
    elif dome:
        T = np.clip(dome[0] * halfw, dome[1], dome[2])
        f = np.clip(1 - sN ** 2, 0, 1) ** 0.6 * np.clip(du / np.maximum(2.5 * T, 0.5), 0, 1) ** 0.5
        zt, zb = T * f, -0.45 * T * f
    else:
        f = np.sqrt(np.clip(1 - (1 - np.clip(d / bevel, 0, 1)) ** 2, 0, 1))
        zt, zb = thick[0] * f, -thick[1] * f
    zm = zfun(xy, uu, sN, vrel, halfw)
    top = np.c_[xy, zm + zt]; bot = np.c_[xy, zm + zb]
    idx = np.arange(nu * nv).reshape(nu, nv)
    border = np.zeros((nu, nv), bool); border[0, :] = border[-1, :] = True; border[:, 0] = border[:, -1] = True
    bidx = idx.copy(); cnt = nu * nv
    inner = np.where(~border.reshape(-1))[0]
    bidx.reshape(-1)[inner] = cnt + np.arange(len(inner))
    verts = np.vstack([top, bot[inner]])
    faces = []
    for i in range(nu - 1):
        for j in range(nv - 1):
            faces.append((idx[i, j], idx[i, j+1], idx[i+1, j+1], idx[i+1, j]))
            faces.append((bidx[i, j], bidx[i+1, j], bidx[i+1, j+1], bidx[i, j+1]))
    uvx = 0.5 + vrel * UNIT / (2 * wuv * UNIT)
    uvy = np.repeat(D, nv) / S * UNIT / (2 * wuv * UNIT)
    uv = np.c_[uvx, uvy]; uv = np.vstack([uv, uv[inner]])
    return dict(verts=verts, faces=np.array(faces), uv=uv, root=C[0] / S, tip=C[-1] / S,
                flex=None)

# ----------------------------------------------------------------- region mesh
def region_mesh(region, pitch, ztop, zbot, uvscale=0.5, flexfun=None, bstep=None):
    """Closed mesh over an arbitrary 2D region (bool image). pitch in units.
    ztop/zbot(xy_units) -> z in units; they must agree on the boundary."""
    reg = region.astype(np.uint8)
    cs, _ = cv2.findContours(reg, cv2.RETR_CCOMP, cv2.CHAIN_APPROX_NONE)
    bstep = (bstep or pitch * 0.6) * S
    bpts = []
    for cnt in cs:
        p = cnt[:, 0, :].astype(float)
        if len(p) < 12: continue
        p = np.c_[gaussian_filter1d(p[:, 0], 1.5, mode='wrap'), gaussian_filter1d(p[:, 1], 1.5, mode='wrap')]
        seg = np.linalg.norm(np.diff(np.vstack([p, p[:1]]), axis=0), axis=1)
        s = np.r_[0, np.cumsum(seg)]
        n = max(6, int(s[-1] / bstep))
        ss = np.linspace(0, s[-1], n, endpoint=False)
        pp = np.vstack([p, p[:1]])
        bpts.append(np.c_[np.interp(ss, s, pp[:, 0]), np.interp(ss, s, pp[:, 1])])
    bpts = np.vstack(bpts)
    dt = cv2.distanceTransform(reg, cv2.DIST_L2, 5)
    ph = pitch * S
    ys = np.arange(0, H, ph * 0.866)
    ip = []
    for k, y in enumerate(ys):
        xs = np.arange((ph / 2 if k % 2 else 0), W, ph)
        ip.append(np.c_[xs, np.full(len(xs), y)])
    ip = np.vstack(ip)
    ip = ip[sample(dt, ip) > ph * 0.55]
    ip += rng.normal(0, ph * 0.04, ip.shape)
    pts = np.vstack([bpts, ip]); nb = len(bpts)
    tri = Delaunay(pts).simplices
    cen = pts[tri].mean(axis=1)
    keep = sample(cv2.GaussianBlur(reg.astype(np.float32), (0, 0), 0.8), cen) > 0.45
    tri = tri[keep]
    # consistent winding: counter-clockwise as seen from the front (y is flipped later)
    p0, p1, p2 = pts[tri[:, 0]], pts[tri[:, 1]], pts[tri[:, 2]]
    cr = (p1[:, 0]-p0[:, 0]) * (p2[:, 1]-p0[:, 1]) - (p1[:, 1]-p0[:, 1]) * (p2[:, 0]-p0[:, 0])
    tri[cr > 0] = tri[cr > 0][:, ::-1]        # image coords (y down): make them clockwise in image = CCW after flip
    used = np.zeros(len(pts), bool); used[tri.reshape(-1)] = True
    remap = -np.ones(len(pts), int); remap[used] = np.arange(used.sum())
    isb = (np.arange(len(pts)) < nb)[used]
    pts = pts[used]; tri = remap[tri]
    xy = pts / S
    top = np.c_[xy, ztop(xy)]; bot = np.c_[xy, zbot(xy)]
    inner = np.where(~isb)[0]
    bmap = np.arange(len(pts)); bmap[inner] = len(pts) + np.arange(len(inner))
    verts = np.vstack([top, bot[inner]])
    faces = np.vstack([tri, bmap[tri][:, ::-1]])
    uv = xy * UNIT / uvscale; uv = np.vstack([uv, uv[inner]])
    fl = None
    if flexfun is not None:
        f = flexfun(xy); fl = np.r_[f, f[inner]]
    return dict(verts=verts, faces=faces, uv=uv, flex=fl)

def vane(u):
    root = 0.42 + 0.58 * np.clip(u / 0.3, 0, 1) ** 0.8
    tip = np.clip(1 - (np.clip(u - 0.42, 0, 1) / 0.58) ** 2.3, 0, 1) ** 0.95
    return root * tip + 0.004

def armshape(u):
    return np.where(u < 0.72, np.clip(u / 0.72, 0, 1) ** 0.85, 1 - 0.30 * ((u - 0.72) / 0.28) ** 2) + 0.02

def raster(meshes):
    m = np.zeros((H, W), np.uint8)
    for me in meshes:
        v = me['verts'][:, :2] * S
        for f in me['faces']:
            cv2.fillConvexPoly(m, np.round(v[list(f)] * 16).astype(np.int32), 255, shift=4)
    return m > 0

def iou(a, b): return (a & b).sum() / max(1, (a | b).sum())

# =================================================================== ANGEL WING
A_SHOULDER = (266.0, 244.0)
SWEEP = -float(os.environ.get("EMBLEM_SWEEP", 60.0))     # units: wings sweep back 0.30 m at the far tips
# name, layer (higher = nearer the viewer), control points root -> tip, cap half-width
FEATHERS = [
    ("A",  18, [(205, 142), (125, 108), (60, 82), (9, 59)], 17),
    ("B",  24, [(236, 160), (200, 124), (165, 105), (124, 88)], 9.5),
    ("A2", 17, [(200, 150), (135, 130), (85, 115), (66, 110)], 8),
    ("E",  23, [(228, 166), (195, 146), (165, 130), (126, 115)], 9.5),
    ("C",  16, [(215, 172), (140, 150), (100, 136), (60, 122), (13, 105)], 14.5),
    ("F",  22, [(218, 176), (200, 168), (180, 157), (155, 149)], 7),
    ("D",  21, [(212, 172), (150, 160), (101, 157)], 6.5),
    ("G",  15, [(216, 186), (165, 178), (140, 172), (90, 166), (33, 158)], 15),
    ("H",  14, [(200, 190), (130, 188), (92, 186)], 5.5),
    ("H2", 20, [(212, 190), (165, 189), (126, 193)], 6.5),
    ("I",  13, [(224, 197), (195, 196), (160, 200), (110, 208), (63, 214)], 16),
    ("I2", 12.5, [(225, 200), (195, 215), (160, 239)], 8.5),
    ("J",  12, [(226, 204), (205, 208), (185, 222), (150, 240), (110, 259)], 14),
    ("K",  11, [(229, 209), (212, 218), (200, 232), (180, 258), (154, 288)], 13),
    ("L",  10, [(235, 213), (220, 222), (214, 236), (203, 262), (189, 295)], 10.5),
    ("M",  9, [(243, 221), (234, 238), (230, 250), (222, 275), (211, 310)], 9.5),
    ("N",  8, [(254, 233), (248, 262), (246, 285), (246, 319)], 8.5),
    ("O",  7, [(260, 241), (261, 272), (263, 295), (266, 326)], 6.5),
]
COVERTS = ["A", "C", "D", "G", "H2", "I", "J", "K", "L", "M", "N", "O"]
SPLITS = {}      # splits live in the normal map; cut into the outline they read as damage
A_ARM_LINE = [(281, 364), (277.5, 330), (272, 296), (265, 262), (254, 232), (241, 208), (234.5, 190), (235, 172), (238, 156), (236, 141)]
A_HOOK = [(232, 160), (240, 163), (243, 170), (242, 177)]
A_ARM = [A_ARM_LINE[2:], [(228, 150), (222, 165), (224, 185)]]

def join(parts):
    off = 0; vs = []; fs = []; us = []
    for me in parts:
        vs.append(me['verts']); fs.append(me['faces'] + off); us.append(me['uv']); off += len(me['verts'])
    return dict(verts=np.vstack(vs), faces=np.vstack(fs), uv=np.vstack(us), flex=None, root=parts[0]['root'], tip=parts[0]['tip'])

def build_angel(dbg):
    mask = closed(MASK['angel-wing'], CLOSE['angel'])
    g = puff('angel-wing')
    elev = 255 - g
    markers = np.zeros((H, W), np.int32)
    for k, (nm, lay, pts, cap) in enumerate(FEATHERS):
        c, L = spline(pts)
        n = len(c); seg = c[int(n * 0.38): int(n * 0.96)]
        m = np.zeros((H, W), np.uint8); cv2.polylines(m, [np.round(seg).astype(np.int32)], False, 255, 3)
        markers[(m > 0) & mask & (markers == 0)] = k + 1
    ARM = len(FEATHERS) + 1
    for pl in A_ARM:
        markers[draw_poly(pl, 5) & mask] = ARM
    lab = watershed(elev, markers, mask=mask)
    if ((lab == 0) & mask).any():
        from scipy.ndimage import distance_transform_edt
        _, (iy, ix) = distance_transform_edt(lab == 0, return_indices=True)
        lab = np.where(mask, lab[iy, ix], 0)
    dbg['angel_labels'] = lab
    layers = np.array([0] + [f[1] for f in FEATHERS] + [99])
    laymap = layers[lab]
    sh = np.array(A_SHOULDER)
    def zsweep(xy): return sweep(xy, sh, SWEEP, 270.0, 1.6)
    meshes = []
    def feather_z(lay, seedj, lift=1.0):
        def zf(xy, u, s, vrel, halfw):
            z = zsweep(xy) + (lay - 18) * 0.8
            z = z - 0.07 * halfw * s ** 2 * (1 + u)                               # camber
            z = z + (0.07 + 0.05 * seedj[0]) * halfw * s * (0.4 + 1.2 * u)       # twist, growing to the tip
            z = z + 0.95 * np.exp(-(vrel / 1.0) ** 2) * (1 - 0.6 * u)            # raised rachis
            z = z + lift * ((2.0 + seedj[1]) * np.sin(u * np.pi * 1.5) * 0.8 - 1.5 * (1 - u) ** 3)   # S-curve along the length
            return z
        return zf
    for k, (nm, lay, pts, cap) in enumerate(FEATHERS):
        own = lab == k + 1
        if own.sum() < 50: print("  feather", nm, "has no region"); continue
        reg = cv2.dilate(own.astype(np.uint8), cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (9, 9))) > 0
        reg |= (laymap > lay)      # a feather runs on underneath everything that lies above it
        reg &= mask
        c, L = spline(pts)
        nu = int(np.clip(L / S / 2.0, 36, 100)); nv = 13
        capf = lambda u, cap=cap: cap * 1.25
        me = strip_mesh(pts, reg, capf, nu, nv, feather_z(lay, rng.uniform(-1, 1, 4)), dome=(0.20, 0.6, 2.4),
                        smooth=max(8.0, 0.06 * len(c)), end_round=0.4, grow=0.3, ideal=(vane, 0.3, None, mask, own), splits=SPLITS.get(nm, ()))
        if me is None: print("  feather", nm, "failed"); continue
        me.update(name=nm, kind='feather', mat='ivory', tex='angel')
        meshes.append(me)
    # coverts: short feathers lying on the roots of the long ones, next to the arm
    byname = {f[0]: f for f in FEATHERS}
    for i, nm in enumerate(COVERTS):
        _, lay, pts, cap = byname[nm]
        c, L = spline(pts)
        n = len(c); f0, f1 = 0.02, 0.30 + 0.10 * rng.uniform()
        sub = c[int(n * f0): int(n * f1)]
        sub = sub[np.linspace(0, len(sub) - 1, 5).astype(int)] / S
        me = strip_mesh([tuple(p) for p in sub], mask, cap * 0.8, 30, 13, feather_z(27 + (i % 2), rng.uniform(-1, 1, 4), 0.4),
                        dome=(0.22, 0.6, 2.0), smooth=6.0, end_round=0.4, ideal=(vane, 0.8, None, mask))
        if me is None: continue
        me.update(name="cov" + nm, kind='feather', mat='ivory', tex='angel')
        meshes.append(me)
    def arm_z(xy, u, s, vrel, halfw): return zsweep(xy) + 9.5 + 1.5 * np.sin(u * np.pi)
    a1 = strip_mesh(A_ARM_LINE, mask, 10.5, 120, 14, arm_z,
                    thick=(0.62, 0.38), round_tube=True, smooth=16.0, end_round=0.5, grow=0.3, ideal=(armshape, 0.8, None, mask))
    a2 = strip_mesh(A_HOOK, mask, lambda u: 7.0 * (1 - u) + 0.8, 26, 10, lambda xy, u, s, v, h: zsweep(xy) + 9.5 + 0 * u,
                    thick=(0.8, 0.5), round_tube=True, smooth=3.0, tip_taper=0.9, end_round=1.2, grow=0.3)
    a3 = strip_mesh([(229, 146), (222, 164), (223, 184), (231, 204), (243, 222)], mask, 7.0, 50, 12, lambda xy, u, s, v, h: zsweep(xy) + 8.0 + 0 * u,
                    thick=(0.5, 0.3), round_tube=True, smooth=8.0, tip_taper=0.3, root_taper=0.3, end_round=1.5, grow=0.3)
    arm = join([p for p in (a1, a2, a3) if p is not None])
    arm['uv'] = arm['verts'][:, :2] * UNIT / 0.4
    arm.update(name='angel_arm', kind='arm', mat='ivory', tex='dagger')
    return meshes, arm

# =================================================================== DEMON WING
D_SHOULDER = (324.0, 244.0)
GAP = float(os.environ.get('EMBLEM_GAP', 10.0))     # slits narrower than twice this between skin and bone are closed
KNUCKLE = (367.0, 158.0)
D_ARM_LINE = [(313, 361), (316, 322), (320, 276), (326, 243), (343, 216), (357, 191), (362.5, 168), (360, 148), (364, 130)]
D_HOOK = [(366, 141), (352, 139), (344, 158), (341, 177)]
BONES = [
    ("1", [(364, 152), (400, 119), (440, 93), (480, 75), (520, 66), (560, 63), (585, 65)], lambda u: 9.5 - 3.5 * u),
    ("2", [(364, 156), (420, 149), (470, 151), (505, 159), (530, 173), (544, 187)], lambda u: 6.2 - 3.6 * u),
    ("3", [(366, 162), (400, 190), (430, 225), (452, 255), (463, 273)], lambda u: 5.5 - 3.0 * u),
    ("4", [(355, 218), (359, 260), (365, 297)], lambda u: 4.2 - 2.2 * u),
]
MEMBR = [("1", [(430, 135), (480, 115), (520, 95), (520, 130), (480, 140)]),
         ("2", [(425, 192), (470, 186), (448, 225)]),
         ("3", [(374, 240), (400, 228), (430, 242)]),
         ("4", [(332, 281), (350, 273)])]

def build_demon(dbg):
    mask = closed(MASK['demon-wing'], CLOSE['demon'])
    g = puff('demon-wing')
    sh = np.array(D_SHOULDER)
    def zsweep(xy): return sweep(xy, sh, SWEEP, 280.0, 1.6)
    bones = []
    for nm, pts, capf in BONES:
        def zf(xy, u, s, vrel, halfw): return zsweep(xy) + 1.0 + 1.5 * (1 - u)
        c, L = spline(pts)
        me = strip_mesh(pts, mask, capf, int(np.clip(L / S / 1.8, 24, 120)), 14, zf, thick=(1.05, 0.8), round_tube=True,
                        smooth=10.0, tip_taper=0.3, end_round=1.5, knuckles=(0.36, 0.68), grow=0.4)
        me.update(name=nm, kind='bone', mat='lacquer', tex='dagger')
        bones.append(me)
    def arm_z(xy, u, s, vrel, halfw): return zsweep(xy) + 2.0 + 1.5 * np.sin(u * np.pi)
    a1 = strip_mesh(D_ARM_LINE, mask, 10.0, 120, 14, arm_z,
                    thick=(0.75, 0.5), round_tube=True, smooth=16.0, end_round=0.5, grow=0.3, ideal=(armshape, 0.8, None, mask))
    a2 = strip_mesh(D_HOOK, mask, lambda u: 13.0 * (1 - u) + 0.8, 30, 10, lambda xy, u, s, v, h: zsweep(xy) + 2.5 + 0 * u,
                    thick=(0.8, 0.5), round_tube=True, smooth=3.0, tip_taper=0.9, end_round=1.2, grow=0.3)
    arm = join([a1, a2])
    arm['uv'] = arm['verts'][:, :2] * UNIT / 0.4
    arm.update(name='demon_arm', kind='arm', mat='lacquer', tex='dagger')
    bonecov = raster(bones); armcov = raster([arm])
    solid = bonecov | armcov
    maskG = closed(MASK['demon-wing'] | solid, GAP)       # the skin reaches its bones: hairline shadow slits closed
    rest = maskG & ~solid
    markers = np.zeros((H, W), np.int32)
    for k, (nm, pl) in enumerate(MEMBR):
        markers[draw_poly(pl, 3) & rest] = k + 1
    lab = watershed(255 - g, markers, mask=rest)
    dbg['demon_labels'] = lab + solid * 9
    dbone = cv2.distanceTransform((~solid).astype(np.uint8), cv2.DIST_L2, 5) / S
    dfree = cv2.distanceTransform((maskG | solid).astype(np.uint8), cv2.DIST_L2, 5) / S
    membranes = []
    kn = np.array(KNUCKLE)
    for k, (nm, pl) in enumerate(MEMBR):
        own = lab == k + 1
        if own.sum() < 100: print("  membrane", nm, "empty"); continue
        # the skin runs on under the bones it is stretched from
        near = cv2.dilate(own.astype(np.uint8), cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (2 * 14 + 1, 2 * 14 + 1))) > 0
        reg = near & (own | solid)
        reg = (cv2.GaussianBlur(reg.astype(np.float32), (0, 0), 7.0) > 0.5) & (maskG | solid)
        from scipy.ndimage import binary_fill_holes
        reg = binary_fill_holes(reg)
        nl, cl = cv2.connectedComponents(reg.astype(np.uint8))
        sizes = np.bincount(cl.reshape(-1)); sizes[0] = 0
        reg = cl == np.argmax(sizes)
        D = max(4.0, float(dbone[own].max()))
        dreg = cv2.distanceTransform(reg.astype(np.uint8), cv2.DIST_L2, 5) / S
        def flex(xy, D=D):
            return np.clip(sample(dbone, xy * S) / D, 0, 1) ** 0.8
        def zm(xy, D=D, k=k):
            f = flex(xy)
            ang = np.arctan2(xy[:, 1] - kn[1], xy[:, 0] - kn[0])
            rad = np.linalg.norm(xy - kn, axis=1)
            folds = np.cos(ang * (46 + 7 * k) + 0.02 * rad) * 0.5 + 0.5 * np.cos(ang * 23 + 1.3 * k)
            z = zsweep(xy) + 0.6 - min(0.30 * D, 7.0) * np.sin(f * np.pi / 2) ** 1.3
            z = z + 0.5 * folds * np.clip(np.sin(f * np.pi), 0, 1) ** 0.8 * np.clip(rad / 60, 0.3, 1.2)
            return z
        def edge(xy):
            d = sample(dreg, xy * S)
            return np.sqrt(np.clip(1 - (1 - np.clip(d / 1.2, 0, 1)) ** 2, 0, 1))
        def rim(xy):
            df = sample(dfree, xy * S); db = sample(dbone, xy * S)
            return 1.3 * np.exp(-((df - 1.6) / 1.3) ** 2) * np.clip(db / 4.0, 0, 1)
        me = region_mesh(reg, 2.5, lambda xy: zm(xy) + (0.4 + rim(xy)) * edge(xy), lambda xy: zm(xy) - (0.4 + 0.5 * rim(xy)) * edge(xy),
                         uvscale=0.4, flexfun=flex)
        me.update(name=nm, kind='membrane', mat='membrane', tex='demon')
        membranes.append(me)
    return bones, membranes, arm

# =================================================================== DAGGER
def build_dagger(dbg):
    mask = MASK['dagger']
    ys, xs = np.where(mask)
    top, bot = ys.min() / S, (ys.max() + 1) / S
    roww = gaussian_filter1d(mask.sum(axis=1).astype(float), 2) / 2 / S          # half width per row (units)
    yrow = (np.arange(H) + 0.5) / S
    gy = float(yrow[np.argmax(gaussian_filter1d(mask.sum(axis=1).astype(float), 6))])
    cols = np.where(mask[int(gy * S)])[0]
    hw_guard = (cols.max() - cols.min() + 1) / 2 / S
    # the axis: mean x of the blade rows well away from the guard
    far = (np.abs(yrow - gy) > 30) & (mask.sum(axis=1) > 0)
    cxs = np.array([(np.where(r)[0].min() + np.where(r)[0].max() + 1) / 2 for r in mask[far]]) / S
    kx = np.polyfit(yrow[far], cxs, 1)                    # the drawn dagger leans a hair: follow it
    gx = float(np.polyval(kx, gy))
    def axx(y): return np.polyval(kx, y)
    centre = (gx, gy)
    # straight edges: linear taper of the blade above the guard, gentle quadratic below
    up = (yrow > top + 4) & (yrow < gy - 16); lo = (yrow > gy + 16) & (yrow < bot - 4)
    ku = np.polyfit(yrow[up] - top, roww[up], 1)
    kl = np.polyfit(bot - yrow[lo], roww[lo], 2)
    def half(y):
        wu = np.polyval(ku, y - top); wl = np.polyval(kl, bot - y)
        t = np.clip((y - (gy - 10)) / 20, 0, 1)
        w = wu * (1 - t) + wl * t
        flare = np.interp(y, yrow, np.minimum(gaussian_filter1d(roww, 6), 11.0)) * np.clip(1 - np.abs(y - gy) / 26, 0, 1) ** 0.5
        w = np.maximum(w, flare)
        w = np.where(np.abs(y - gy) < 60, np.maximum(w, 0.97 * np.interp(y, yrow, np.minimum(gaussian_filter1d(roww, 8), 11.0))), w)
        ends = np.minimum(np.clip((y - top) / 6, 0, 1), np.clip((bot - y) / 6, 0, 1)) ** 0.8
        return np.maximum(w, 0.9) * np.clip(ends, 0.02, 1)
    everything = np.ones((H, W), bool)
    def flat(xy, u, s, vrel, halfw): return np.zeros(len(u))
    nu, nv = 160, 13
    col = strip_mesh([(axx(bot), bot), (axx((top + bot) / 2), (top + bot) / 2), (axx(top), top)], everything, lambda u: float(half(bot + (top - bot) * u)),
                     nu, nv, flat, thick=(1.0, 1.0), bevel=1.0, end_round=0.5, smooth=0.01)
    v = col['verts']
    hw = half(v[:, 1])
    s = np.clip(np.abs(v[:, 0] - axx(v[:, 1])) / np.maximum(hw, 0.05), 0, 1)
    sign = np.where(np.arange(len(v)) < nu * nv, 1.0, -1.0)
    # double-edged section: flat bevels rising to a crisp central ridge
    hgt = np.clip(hw * 0.55, 0.3, 3.6)
    v[:, 2] = sign * hgt * (1 - s)
    col.update(name='blade', kind='dagger', mat='gilt', tex='dagger')
    # guard: symmetric, from the mean of both halves of the drawing
    colh = gaussian_filter1d(mask[int((gy - 14) * S):int((gy + 14) * S)].sum(axis=0).astype(float), 3) / 2 / S
    xcol = (np.arange(W) + 0.5) / S
    dd = np.linspace(0, hw_guard, 80)
    hs = 0.5 * (np.interp(gx - dd, xcol, colh) + np.interp(gx + dd, xcol, colh))
    hs = np.minimum(hs, 12.0)
    hs = gaussian_filter1d(hs, 2) * np.clip((hw_guard - dd) / 5, 0, 1) ** 0.7
    def ghalf(u):
        return float(max(0.25, np.interp(abs(u - 0.5) * 2 * hw_guard, dd, hs)))
    gnu = 90
    gd = strip_mesh([(gx - hw_guard, gy), (gx, gy), (gx + hw_guard, gy)], everything, ghalf, gnu, nv, flat,
                    thick=(1.0, 1.0), bevel=1.0, end_round=0.5, smooth=0.01)
    v = gd['verts']
    ax = np.clip(np.abs(v[:, 0] - gx) / hw_guard, 0, 1)
    hv = np.array([ghalf(0.5 + 0.5 * a) for a in ax])
    s = np.clip(np.abs(v[:, 1] - gy) / np.maximum(hv, 0.05), 0, 1)
    sign = np.where(np.arange(len(v)) < gnu * nv, 1.0, -1.0)
    v[:, 2] = sign * (np.clip(hv * 0.7, 0.3, 5.0) + 1.3 * (1 - ax) ** 2) * (1 - s ** 2) ** 0.5
    gd.update(name='guard', kind='dagger', mat='gilt', tex='dagger')
    meshes = [col, gd]
    for me in meshes:
        me['uv'] = me['verts'][:, :2] * UNIT / 0.4
    return meshes, centre

# =================================================================== textures
def height_to_normal(h, strength):
    gx = (np.roll(h, -1, 1) - np.roll(h, 1, 1)) * 0.5 * strength
    gy = (np.roll(h, -1, 0) - np.roll(h, 1, 0)) * 0.5 * strength
    n = np.dstack([-gx, gy, np.ones_like(h)])       # OpenGL (+Y up); image rows go down, v goes up
    n /= np.linalg.norm(n, axis=2, keepdims=True)
    return ((n * 0.5 + 0.5) * 255 + 0.5).astype(np.uint8)

def tile_noise(n, octaves, seed, persistence=0.55, base=4):
    r = np.random.default_rng(seed); out = np.zeros((n, n), np.float32); amp = 1.0
    for o in range(octaves):
        k = base * 2 ** o
        if k > n: break
        g = r.normal(size=(k, k)).astype(np.float32)
        g = np.tile(g, (3, 3))
        big = cv2.resize(g, (3 * n, 3 * n), interpolation=cv2.INTER_CUBIC)[n:2*n, n:2*n]
        out += amp * big; amp *= persistence
    return out / np.abs(out).max()

def save_tex(name, height, rough, ao, strength, dirs):
    nrm = height_to_normal(height, strength)
    orm = np.dstack([np.clip(ao, 0, 1), np.clip(rough, 0, 1), np.ones_like(ao)])
    orm = (orm * 255 + 0.5).astype(np.uint8)
    for d in dirs:
        os.makedirs(d, exist_ok=True)
        cv2.imwrite(os.path.join(d, "emblem-%s-normal.png" % name), cv2.cvtColor(nrm, cv2.COLOR_RGB2BGR))
        cv2.imwrite(os.path.join(d, "emblem-%s-orm.png" % name), cv2.cvtColor(orm, cv2.COLOR_RGB2BGR))

def build_textures(texdir):
    n = 2048
    yy, xx = np.mgrid[0:n, 0:n].astype(np.float32) / n
    v = 1.0 - yy                       # uv v goes up
    # --- feathers: shaft at u = 0.5, barbs raking toward the tip (v up), 0.28 m per tile
    a = np.abs(xx - 0.5)
    warp = tile_noise(n, 5, 1) * 0.012 + tile_noise(n, 3, 2, base=2) * 0.02
    ph = (v + warp * 0.5 - a * 1.35 - 0.6 * a * a) * 128
    barb = 0.5 + 0.5 * np.cos(2 * np.pi * ph)
    barb = barb ** 0.7
    fine = 0.5 + 0.5 * np.cos(2 * np.pi * (ph / 8 + tile_noise(n, 4, 3) * 0.9))
    split = np.clip(1 - np.abs(((v + warp * 0.5 - a * 1.35 - 0.6 * a * a) * 3.0 + 0.37) % 1.0 - 0.5) / 0.012, 0, 1) * np.clip((a - 0.05) * 10, 0, 1) * (tile_noise(n, 2, 5, base=3) > 0.1)
    shaft = np.exp(-(a / 0.011) ** 2)
    grain = tile_noise(n, 7, 4, base=64)
    h = (barb * 0.5 + fine * 0.5 - split * 1.6) * np.clip(a / 0.015, 0, 1) + shaft * 3.0 + grain * 0.05
    rough = 0.80 + 0.10 * grain + 0.08 * (1 - barb) - 0.15 * shaft
    ao = 1 - 0.30 * (1 - barb) * np.clip(a / 0.02, 0, 1) - 0.4 * split
    save_tex("angel", h, rough, ao, 4.5, [texdir])
    # --- demon: leather grain (membrane) + fine pores; tile 0.4 m
    cells = tile_noise(n, 6, 11, base=96)
    wr = np.abs(tile_noise(n, 5, 12, base=24))
    pores = np.clip(tile_noise(n, 3, 13, base=256) - 0.45, 0, 1)
    h = -wr ** 0.6 * 0.9 + cells * 0.25 - pores * 0.8
    rough = 0.78 + 0.14 * cells + 0.1 * wr
    ao = 1 - 0.35 * wr ** 0.6 - 0.3 * pores
    save_tex("demon", h, rough, ao, 3.0, [texdir])
    # --- dagger: fine vertical draw-file lines with soft hammer tone; tile 0.4 m
    lines = tile_noise(n, 1, 21, base=512)[:1, :].repeat(n, 0)
    lines = cv2.GaussianBlur(lines + tile_noise(n, 3, 22, base=128) * 0.25, (0, 0), 0.6)
    soft = tile_noise(n, 3, 23, base=6)
    h = lines * 0.06 + soft * 0.5
    rough = 0.82 + 0.16 * lines + 0.06 * soft
    ao = np.ones_like(h) - 0.08 * np.abs(lines)
    save_tex("dagger", h, rough, ao, 1.6, [texdir])

# =================================================================== main
def main():
    dbg = {}
    feathers, aarm = build_angel(dbg)
    bones, membranes, darm = build_demon(dbg)
    dagger, gcentre = build_dagger(dbg)
    report = {}
    report['angel-wing'] = iou(raster(feathers + [aarm]), MASK['angel-wing'])
    report['demon-wing'] = iou(raster(bones + membranes + [darm]), MASK['demon-wing'])
    report['dagger'] = iou(raster(dagger), MASK['dagger'])
    print("2D IoU", report)
    def outer(m):
        k = cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (41, 41))
        return cv2.morphologyEx(m.astype(np.uint8), cv2.MORPH_CLOSE, k) > 0
    report_outer = {
        'angel-wing': iou(outer(raster(feathers + [aarm])), outer(MASK['angel-wing'])),
        'demon-wing': iou(outer(raster(bones + membranes + [darm])), outer(MASK['demon-wing'])),
        'dagger': iou(outer(raster(dagger)), outer(MASK['dagger']))}
    print("2D IoU outer outline (slits < 5 cm closed)", report_outer)
    # debug picture
    lab = dbg['angel_labels'] + np.where(dbg['demon_labels'] > 0, dbg['demon_labels'] + 30, 0)
    col = np.random.default_rng(3).integers(60, 255, (80, 3)).astype(np.uint8); col[0] = 0
    vis = col[lab % 80]
    for nm, lay, pts, cap in FEATHERS + [('arm', 0, A_ARM_LINE, 0), ('', 0, D_ARM_LINE, 0), ('', 0, A_HOOK, 0), ('', 0, D_HOOK, 0)]:
        c, _ = spline(pts); cv2.polylines(vis, [np.round(c).astype(np.int32)], False, (255, 255, 255), 2)
        cv2.putText(vis, nm, tuple(np.round(c[len(c) * 2 // 3]).astype(int)), cv2.FONT_HERSHEY_SIMPLEX, 0.9, (0, 0, 0), 3)
    for nm, pts, _ in BONES:
        c, _ = spline(pts); cv2.polylines(vis, [np.round(c).astype(np.int32)], False, (255, 255, 255), 2)
    allm = raster(feathers + [aarm] + bones + membranes + [darm] + dagger)
    ref = MASK['angel-wing'] | MASK['demon-wing'] | MASK['dagger']
    ov = np.zeros((H, W, 3), np.uint8); ov[allm & ref] = (200, 200, 200); ov[allm & ~ref] = (0, 0, 255); ov[~allm & ref] = (255, 120, 0)
    cv2.imwrite(os.path.join(OUT, "debug-silhouette.png"), cv2.resize(ov, None, fx=0.6, fy=0.6, interpolation=cv2.INTER_AREA))
    cv2.imwrite(os.path.join(OUT, "debug-labels.png"), cv2.resize(vis, None, fx=0.6, fy=0.6, interpolation=cv2.INTER_AREA))

    # ---------------- to metres, glTF frame (x right, y up, z to viewer), origin at guard centre
    g = np.array(gcentre)
    def conv(v):
        o = np.empty_like(v); o[:, 0] = (v[:, 0] - g[0]) * UNIT; o[:, 1] = -(v[:, 1] - g[1]) * UNIT; o[:, 2] = v[:, 2] * UNIT
        return o
    def p2(p, z=0.0): return [(p[0] - g[0]) * UNIT, -(p[1] - g[1]) * UNIT, z * UNIT]
    objs = []
    def add(name, parent, me, origin, ydir=None):
        objs.append(dict(name=name, parent=parent, verts=conv(me['verts']), faces=me['faces'], uv=me['uv'],
                         flex=me.get('flex'), mat=me['mat'], tex=me['tex'], origin=origin, ydir=ydir))
    # dagger: join blade + guard
    dg = join(dagger); dg.update(mat='gilt', tex='dagger')
    add('dagger', 'emblem', dg, [0, 0, 0])
    # feathers ordered outermost/top -> innermost/bottom by the angle of their tip around the shoulder
    sh = np.array(A_SHOULDER)
    def ang(me):
        d = me['tip'] - sh; return np.arctan2(-d[1], -d[0])           # 0 = pointing left, grows upward
    feathers.sort(key=lambda me: -ang(me))
    add('angel_arm', 'angel_wing', aarm, p2(A_SHOULDER))
    names = {}
    for i, me in enumerate(feathers):
        root = me['root']; tip = me['tip']
        zr = float(me['verts'][0:13, 2].mean())
        d = np.array([tip[0] - root[0], -(tip[1] - root[1])]); d /= np.linalg.norm(d)
        add('feather_%02d' % (i + 1), 'angel_wing', me, p2(root, zr), [float(d[0]), float(d[1]), 0.0])
        names[me['name']] = 'feather_%02d' % (i + 1)
    add('demon_arm', 'demon_wing', darm, p2(D_SHOULDER))
    for i, me in enumerate(bones):
        root = me['root']; tip = me['tip']; zr = float(me['verts'][0:12, 2].mean())
        d = np.array([tip[0] - root[0], -(tip[1] - root[1])]); d /= np.linalg.norm(d)
        add('bone_%02d' % (i + 1), 'demon_wing', me, p2(root, zr), [float(d[0]), float(d[1]), 0.0])
    for i, me in enumerate(membranes):
        add('membrane_%02d' % (i + 1), 'demon_wing', me, p2(KNUCKLE, 2.0))
    empties = dict(emblem=dict(parent=None, origin=[0, 0, 0]),
                   angel_wing=dict(parent='emblem', origin=p2(A_SHOULDER)),
                   demon_wing=dict(parent='emblem', origin=p2(D_SHOULDER)))
    tris = sum(len(o['faces']) * (2 if o['faces'].shape[1] == 4 else 1) for o in objs)
    print("objects", len(objs), "triangles", tris)
    np.savez_compressed(os.path.join(OUT, "emblem-geometry.npz"), objs=np.array(objs, dtype=object),
                        empties=np.array(empties, dtype=object), allow_pickle=True)
    # reference masks for the silhouette check (y up, origin info)
    ref = dict(guard=[float(g[0]), float(g[1])], unit=UNIT, iou2d=report, iou2d_outer=report_outer, feather_names=names, triangles=tris)
    json.dump(ref, open(os.path.join(OUT, "emblem-geometry.json"), "w"), indent=1)
    for k, m in MASK.items():
        cv2.imwrite(os.path.join(OUT, "ref-mask-%s.png" % k), (m * 255).astype(np.uint8))
    if "--no-textures" not in sys.argv:
        build_textures(os.path.join(OUT, "textures"))

main()
