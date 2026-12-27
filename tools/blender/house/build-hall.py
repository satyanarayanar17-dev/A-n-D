"""Build the entrance hall: hall.blend, hall.glb, the raw lightmap bake, manifest.json and review renders.

    blender --background --factory-startup --python tools/blender/house/build-hall.py -- [--export] [--bake 4096] [--samples 512] [--render] [--rsamples 160]

After --bake run hall_lightmap_post.py (numpy + opencv) to denoise and encode the lightmap WebPs.
Geometry is written in the glTF frame of plan.json (x right, y up, visitor walks toward -z) and converted
to Blender (x, -z, y).  Every surface belongs to a "patch": a flat or unrolled rectangle in metres that gives
both UV sets: Tile (1 unit = 1 m) and Light (unique atlas, padded).
"""
import bpy, sys, os, json, math
import numpy as np
from mathutils import Vector

HERE = os.path.dirname(os.path.abspath(__file__))
REPO = os.path.abspath(os.path.join(HERE, "..", "..", ".."))
SRC = os.path.join(REPO, "assets", "3d", "house", "hall")
REVIEW = os.path.join(REPO, "assets", "3d", "house", "review")
PUBLIC = os.path.join(REPO, "apps", "storefront", "public", "media", "house", "hall")
TEX = os.path.join(REPO, "apps", "storefront", "public", "media", "house", "textures")
EMBLEM_BLEND = os.path.join(REPO, "assets", "3d", "house", "emblem", "emblem.blend")
argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
def opt(name, default=None):
    if name in argv:
        i = argv.index(name)
        return argv[i + 1] if i + 1 < len(argv) and not argv[i + 1].startswith("--") else True
    return default
STAGE = os.path.join(SRC, "stage")      # hall.glb + manifest.json wait here; hall_lightmap_post.py publishes them with the light maps, manifest last
for d in (SRC, REVIEW, PUBLIC, STAGE): os.makedirs(d, exist_ok=True)
PLAN = json.load(open(os.path.join(REPO, "assets", "3d", "house", "plan.json")))["hall"]
rng = np.random.default_rng(11)

ATLAS = 4096
PAD = 8                     # px at 4096 (4 px in the 2048 copy)
X0, X1 = PLAN["bounds"]["x"]; ZB, ZF, CEIL = PLAN["bounds"]["zBack"], PLAN["bounds"]["zFront"], PLAN["bounds"]["ceiling"]
DEPTH = PLAN["portals"]["depth"]
COFFER = 0.7                # coffers rise above the 8 m rib line

# ------------------------------------------------------------------ builder
class Builder:
    def __init__(self):
        self.m = {}
        self.patches = []
    def patch(self, w, h, density=1.0):
        self.patches.append(dict(w=w, h=h, density=density)); return len(self.patches) - 1
    def add(self, mat, P, tile, pid, luv, faces):
        d = self.m.setdefault(mat, dict(P=[], tile=[], pid=[], luv=[], faces=[], n=0))
        off = d["n"]
        d["P"].append(np.asarray(P, float)); d["tile"].append(np.asarray(tile, float))
        d["pid"].append(np.full(len(P), pid)); d["luv"].append(np.asarray(luv, float))
        d["faces"] += [tuple(i + off for i in f) for f in faces]
        d["n"] += len(P)
    def pack(self):
        def attempt(ppm):
            # shelves, tallest first; each patch goes to the shelf that wastes least height, else opens a new shelf
            items = sorted(range(len(self.patches)), key=lambda i: -self.patches[i]["h"] * self.patches[i]["density"])
            shelves = []; y = 0; out = {}
            for i in items:
                p = self.patches[i]
                w = int(math.ceil(p["w"] * p["density"] * ppm)) + 2 * PAD; h = int(math.ceil(p["h"] * p["density"] * ppm)) + 2 * PAD
                if w > ATLAS: return None
                best = None
                for sh in shelves:
                    if sh["x"] + w <= ATLAS and h <= sh["h"] and (best is None or sh["h"] < best["h"]): best = sh
                if best is None:
                    if y + h > ATLAS: return None
                    best = dict(x=0, y=y, h=h); shelves.append(best); y += h
                out[i] = (best["x"], best["y"], w, h); best["x"] += w
            return out
        lo, hi = 5.0, 400.0
        for _ in range(40):
            mid = (lo + hi) / 2
            if attempt(mid): lo = mid
            else: hi = mid
        self.ppm = lo; self.rects = attempt(lo)
        return lo

B = Builder()

class Plane:
    """A flat patch: origin + u*U + v*V, relief d along N = U x V (into the room)."""
    def __init__(self, origin, U, V, w, h, density=1.0, lw=None, lh=None):
        self.o = np.array(origin, float); self.U = np.array(U, float); self.V = np.array(V, float)
        self.N = np.cross(self.U, self.V); self.w, self.h = w, h
        self.sx = (lw or w) / w; self.sy = (lh or h) / h
        self.pid = B.patch(lw or w, lh or h, density)
    def poly(self, mat, uv, d=None, off=(0.0, 0.0), rot=False, luv=None):
        uv = np.asarray(uv, float); d = np.zeros(len(uv)) if d is None else np.asarray(d, float)
        luv = uv if luv is None else np.asarray(luv, float)
        P = self.o + uv[:, :1] * self.U + uv[:, 1:2] * self.V + d[:, None] * self.N
        tile = uv[:, ::-1] + off if rot else uv + off
        B.add(mat, P, tile, self.pid, luv * [self.sx, self.sy], [tuple(range(len(uv)))])
    def rect(self, mat, u0, v0, u1, v1, d=0.0, off=None, rot=False):
        off = rng.uniform(0, 4, 2) if off is None else off
        self.poly(mat, [(u0, v0), (u1, v0), (u1, v1), (u0, v1)], [d] * 4, off, rot)
    def block(self, mat, u0, v0, u1, v1, joint, depth, rot=False, jmat=None):
        """One stone: a face with small bevels falling into the joints around it."""
        j = joint / 2; off = rng.uniform(0, 6, 2)
        a = [(u0 + j, v0 + j), (u1 - j, v0 + j), (u1 - j, v1 - j), (u0 + j, v1 - j)]
        b = [(u0, v0), (u1, v0), (u1, v1), (u0, v1)]
        self.poly(mat, a, None, off, rot)
        for k in range(4):
            k2 = (k + 1) % 4
            # the joint is thinner than a light map texel: it takes the light of the stone edge beside it (no area of its own in the atlas)
            self.poly(jmat or mat, [b[k], b[k2], a[k2], a[k]], [-depth, -depth, 0, 0], off, rot, luv=[a[k], a[k2], a[k2], a[k]])
    def blocks(self, mat, u0, v0, u1, v1, nx, ny, joint=0.008, depth=0.005, bond=False, rot=False):
        hs = (v1 - v0) / ny
        for r in range(ny):
            edges = list(np.linspace(u0, u1, nx + 1))
            if bond and r % 2:
                bw = (u1 - u0) / nx
                edges = [u0] + list(np.arange(u0 + bw / 2, u1 - 1e-6, bw)) + [u1]
            for c in range(len(edges) - 1):
                self.block(mat, edges[c], v0 + r * hs, edges[c + 1], v0 + (r + 1) * hs, joint, depth, rot)

def strip(mat, pts3d_a, pts3d_b, density=1.0, flip=False, off=None):
    """Unrolled patch between two matching polylines (a -> b is the v direction)."""
    A = np.asarray(pts3d_a, float); Bp = np.asarray(pts3d_b, float)
    s = np.r_[0, np.cumsum(np.linalg.norm(np.diff(A, axis=0), axis=1))]
    hgt = float(np.linalg.norm(Bp - A, axis=1).max())
    pid = B.patch(s[-1], hgt, density)
    off = rng.uniform(0, 4, 2) if off is None else off
    n = len(A)
    P = np.vstack([A, Bp]); luv = np.vstack([np.c_[s, np.zeros(n)], np.c_[s, np.full(n, hgt)]])
    faces = []
    for i in range(n - 1):
        f = (i, i + 1, n + i + 1, n + i)
        faces.append(f[::-1] if flip else f)
    B.add(mat, P, luv + off, pid, luv, faces)

# ------------------------------------------------------------------ portals
YS = PLAN["portals"]["angels"]["height"] - PLAN["portals"]["angels"]["width"] / 2      # springline 3.45
PH = PLAN["portals"]["angels"]["height"]
HALF = PLAN["portals"]["angels"]["width"] / 2
COURSE = CEIL / 6                            # one slab module for both sides: 1.333 m courses
SUR_A, SUR_T = 1.65, 4 * COURSE             # the monolithic surround: 3.3 wide, four courses high
RINGS = [(0.0, 0.0, 0.45), (0.10, 0.45, 0.95), (0.20, 0.95, DEPTH)]     # inset, depth from, depth to
VD, VW, VH = 2.0, 2.2, 5.2                  # the room glimpsed beyond each passage
SK, SKP = 0.12, 0.015                       # skirting

def ray_poly(poly, t, fallback):
    dx, dy = math.cos(t), math.sin(t); best = None
    for i in range(len(poly) - 1):
        (x1, y1), (x2, y2) = poly[i], poly[i + 1]
        den = dx * (y2 - y1) - dy * (x2 - x1)
        if abs(den) < 1e-9: continue
        tt = (x1 * (y2 - y1) - y1 * (x2 - x1)) / den
        uu = (x1 * dy - y1 * dx) / den
        if tt > 0 and -1e-6 <= uu <= 1 + 1e-6: best = tt if best is None else min(best, tt)
    return fallback if best is None else best

def profile(kind, s, half=HALF, ys=YS, top=PH, foot=0.0, corner=None, n=28):
    """Opening outline for inset s: (x', y, angle) from left jamb foot to right jamb foot; angle is None on the jambs.
    corner: (A, T) of the rectangle the surrounding face is stitched to, so that its corners get a point."""
    a = half - s
    extra = []
    if corner:
        c = math.atan2(corner[1] - ys, corner[0]); extra = [c, math.pi - c]
    if kind == "round":
        th = sorted(set(np.round(np.r_[np.linspace(math.pi, 0, n), extra], 6)), reverse=True)
        arch = [(a * math.cos(t), ys + a * math.sin(t), t) for t in th]
    else:
        rise = top - ys
        tp = rise - s
        poly = [(a, 0.0), (a, 0.10 * tp / rise), (0.38 * a / half, tp), (-0.38 * a / half, tp), (-a, 0.10 * tp / rise), (-a, 0.0)]
        base = [(half, 0.0), (half, 0.10), (0.38, rise), (-0.38, rise), (-half, 0.10), (-half, 0.0)]
        ths = sorted(set([round(math.atan2(y, x), 6) for x, y in base] + list(np.round(np.linspace(0, math.pi, 13), 6)) + [round(e, 6) for e in extra]), reverse=True)
        arch = [(ray_poly(poly, t, a) * math.cos(t), ys + ray_poly(poly, t, a) * math.sin(t), t) for t in ths]
    return [(-a, foot, None)] + arch + [(a, foot, None)]

def face_around(pl, mat, prof, ux, ys, A, T, off=None):
    """Fill the flat face between an opening outline and the rectangle (+-A, up to T) around it."""
    def out(pt):
        x, y, t = pt
        if t is None: return (math.copysign(A, x), y)
        dx, dy = math.cos(t), math.sin(t)
        r = min(A / max(abs(dx), 1e-9), (T - ys) / max(dy, 1e-9))
        return (r * dx, ys + r * dy)
    off = rng.uniform(0, 4, 2) if off is None else off
    for i in range(len(prof) - 1):
        a, b = prof[i], prof[i + 1]; ao, bo = out(a), out(b)
        pl.poly(mat, [(ux + ao[0], ao[1]), (ux + a[0], a[1]), (ux + b[0], b[1]), (ux + bo[0], bo[1])], None, off)

def portal(xc, kind, wall, mats, emit, name):
    """wall: the Plane of this half of the back wall (u = x - wall.o.x, v = y). mats: frame, ring0, ring1, ring2, steps, floor."""
    zw = ZB
    profs = [profile(kind, s, corner=(SUR_A, SUR_T)) for s, _, _ in RINGS]
    face_around(wall, mats[0], profs[0], xc - wall.o[0], YS, SUR_A, SUR_T)
    for k, (s, d0, d1) in enumerate(RINGS):
        pk = profs[k]
        strip(mats[1 + k], [(xc + x, y, zw - d0) for x, y, t in pk], [(xc + x, y, zw - d1) for x, y, t in pk])
        if k + 1 < len(RINGS):
            pn = profs[k + 1]
            pl = Plane((xc - HALF, 0, zw - d1), (1, 0, 0), (0, 1, 0), 2 * HALF, PH)
            off = rng.uniform(0, 4, 2)
            for i in range(len(pk) - 1):
                a, b, an, bn = pk[i], pk[i + 1], pn[i], pn[i + 1]
                pl.poly(mats[4], [(HALF + a[0], a[1]), (HALF + an[0], an[1]), (HALF + bn[0], bn[1]), (HALF + b[0], b[1])], None, off)
    Plane((xc - HALF, 0, zw), (1, 0, 0), (0, 0, -1), 2 * HALF, DEPTH).rect(mats[5], 0, 0, 2 * HALF, DEPTH)
    # the doorway plane: one flat sheet at constant z, cut to the innermost outline, planar UV 0..1 over its bounding rectangle
    # (u right, v up). The site renders the boutique through it; nothing stands in front of it.
    z = zw - DEPTH
    inner = profs[-1][::-1]                       # anticlockwise seen from the hall
    a = HALF - RINGS[-1][0]; top = max(y for x, y, t in inner)
    P = [(xc + x, y, z) for x, y, t in inner]
    uv = [((x + a) / (2 * a), y / top) for x, y, t in inner]
    B.add(emit, P, uv, B.patch(0.3, 0.6, 0.25), [(u * 0.3, v * 0.6) for u, v in uv], [tuple(range(len(P)))])
    return dict(name=name, z=z, x=xc, width=round(2 * a, 4), height=round(top, 4), sill=0.0, center=[xc, top / 2, z],
                shape=("round arch, springline %.3f" % YS if kind == "round" else "chamfered: jambs to %.3f, top flat %.3f wide" % (YS + 0.10 * (top - YS) / (PH - YS), 2 * 0.38 * a / HALF)),
                uv="planar 0..1 over the bounding rectangle, u right, v up", outerOpening=dict(width=2 * HALF, height=PH), passageDepth=DEPTH)

def vestibule(xc, side):
    """A shallow room behind the passage: just enough to sense a space beyond."""
    z0 = ZB - DEPTH; z1 = z0 - VD
    wallm = "limestone_b" if side < 0 else "basalt_b"
    Plane((xc - VW, 0, z0), (1, 0, 0), (0, 0, -1), 2 * VW, VD, 0.4).rect("floor_pale_b" if side < 0 else "floor_b", 0, 0, 2 * VW, VD)
    Plane((xc - VW, VH, z1), (1, 0, 0), (0, 0, 1), 2 * VW, VD, 0.3).rect(wallm, 0, 0, 2 * VW, VD)
    Plane((xc - VW, 0, z0), (0, 0, -1), (0, 1, 0), VD, VH, 0.4).rect(wallm, 0, 0, VD, VH)
    Plane((xc + VW, 0, z1), (0, 0, 1), (0, 1, 0), VD, VH, 0.4).rect(wallm, 0, 0, VD, VH)
    far = Plane((xc - VW, 0, z1), (1, 0, 0), (0, 1, 0), 2 * VW, VH, 0.8)
    if side < 0:
        # pale wall with an arched wardrobe niche, as in the boutique
        nh, nys, ntop, nfoot, nd = 0.5, 2.15, 2.65, 0.70, 0.40
        pr = profile("round", 0, half=nh, ys=nys, top=ntop, foot=nfoot, corner=(VW, VH), n=20)
        face_around(far, wallm, pr, VW, nys, VW, VH)
        far.rect(wallm, 0, 0, 2 * VW, nfoot)
        strip(wallm, [(xc + x, y, z1) for x, y, t in pr], [(xc + x, y, z1 - nd) for x, y, t in pr], density=0.8)
        Plane((xc - nh, nfoot, z1), (1, 0, 0), (0, 0, -1), 2 * nh, nd, 0.8).rect(wallm, 0, 0, 2 * nh, nd)             # sill
        nb = Plane((xc - nh, nfoot, z1 - nd), (1, 0, 0), (0, 1, 0), 2 * nh, ntop - nfoot, 0.8)
        off = rng.uniform(0, 4, 2); cen = (nh, nys - nfoot)
        for i in range(len(pr) - 1):
            a, b = pr[i], pr[i + 1]
            nb.poly(wallm, [cen, (nh + a[0], a[1] - nfoot), (nh + b[0], b[1] - nfoot)], None, off)
        nb.poly(wallm, [cen, (2 * nh, 0), (0, 0)], None, off)
        # a line of warm light at the back of the sill, washing up the niche
        Plane((xc - nh + 0.06, nfoot + 0.004, z1 - nd + 0.09), (1, 0, 0), (0, 0, -1), 2 * nh - 0.12, 0.04, 0.3).rect("emit_niche", 0, 0, 2 * nh - 0.12, 0.04, off=(0, 0))
        # and a rail, a hint of what hangs inside
        ry = 2.08
        Plane((xc - nh, ry + 0.012, z1 - nd + 0.14), (1, 0, 0), (0, -1, 0), 2 * nh, 0.024, 1.0, lh=0.1).rect("brass_b", 0, 0, 2 * nh, 0.024, off=(0, 0))
    else:
        sw = 0.03
        far.rect(wallm, 0, 0, VW - sw, VH); far.rect(wallm, VW + sw, 0, 2 * VW, VH)
        far.rect(wallm, VW - sw, 0, VW + sw, 0.9); far.rect(wallm, VW - sw, 4.3, VW + sw, VH)
        Plane((xc - sw, 0.9, z1 - 0.02), (1, 0, 0), (0, 1, 0), 2 * sw, 3.4, 0.3).rect("emit_redline", 0, 0, 2 * sw, 3.4, off=(0, 0))
    # light low in the middle of the far wall
    Plane((xc - 0.9, 0.003, z1 + 0.30), (1, 0, 0), (0, 0, -1), 1.8, 0.08, 0.3).rect("emit_beyond_warm" if side < 0 else "emit_beyond_ember", 0, 0, 1.8, 0.08, off=(0, 0))

def skirting(o, U, w, mat):
    """o: foot of the wall line (already on the wall plane); U along the wall; room side = U x up."""
    Uv = np.array(U, float); N = np.cross(Uv, (0, 1, 0)); o = np.array(o, float)
    Plane(o + N * SKP, U, (0, 1, 0), w, SK, 1.0, lh=0.2).rect(mat, 0, 0, w, SK)
    Plane(o + [0, SK, 0], U, tuple(-N), w, SKP, 1.0, lh=0.1).rect(mat, 0, 0, w, SKP)      # top, normal up

def slabs(pl, mat, jmat, u0, v0, u1, v1, nx, ny):
    hs = (v1 - v0) / ny
    for r in range(ny):
        edges = np.linspace(u0, u1, nx + 1)
        for c in range(nx):
            pl.block(mat, edges[c], v0 + r * hs, edges[c + 1], v0 + (r + 1) * hs, 0.006, 0.006, jmat=jmat)

# ------------------------------------------------------------------ the room
W2 = X1                                   # 8
LEN = ZF - ZB                             # 16
xa, xd = PLAN["portals"]["angels"]["x"], PLAN["portals"]["demons"]["x"]
bwL = Plane((X0, 0, ZB), (1, 0, 0), (0, 1, 0), W2, CEIL, 1.5)
bwR = Plane((0, 0, ZB), (1, 0, 0), (0, 1, 0), W2, CEIL, 1.5)
for pl, mat, jm, xc, x0 in ((bwL, "limestone", "joint_pale", xa, X0), (bwR, "basalt", "joint_dark", xd, 0.0)):
    a0 = 0.01 if x0 == 0 else 0.0; a1 = W2 - (0.01 if x0 < 0 else 0.0)
    slabs(pl, mat, jm, a0, 0, (xc - SUR_A) - x0, SUR_T, 1, 4)
    slabs(pl, mat, jm, (xc + SUR_A) - x0, 0, a1, SUR_T, 1, 4)
    slabs(pl, mat, jm, a0, SUR_T, a1, CEIL, 4, 2)
portals = [portal(xa, "round", bwL, ("limestone",) * 6, "emit_angels", "portal_angels_glow"),
           portal(xd, "angular", bwR, ("basalt", "basalt", "steel", "steel", "steel", "basalt"), "emit_demons", "portal_demons_glow")]
vestibule(xa, -1); vestibule(xd, 1)
for (a, b, mat) in ((X0, xa - HALF, "limestone"), (xa + HALF, -0.01, "limestone"), (0.01, xd - HALF, "basalt"), (xd + HALF, X1, "basalt")):
    skirting((a, 0, ZB), (1, 0, 0), b - a, mat)

# side walls and the wall behind the visitor: same slabs, floor to ceiling
swL = Plane((X0, 0, ZF), (0, 0, -1), (0, 1, 0), LEN, CEIL, 0.8)
slabs(swL, "limestone", "joint_pale", 0, 0, LEN, CEIL, 8, 6)
swR = Plane((X1, 0, ZB), (0, 0, 1), (0, 1, 0), LEN, CEIL, 0.8)
slabs(swR, "basalt", "joint_dark", 0, 0, LEN, CEIL, 8, 6)
fwR = Plane((X1, 0, ZF), (-1, 0, 0), (0, 1, 0), W2, CEIL, 0.5)
slabs(fwR, "basalt", "joint_dark", 0, 0, W2 - 0.01, CEIL, 4, 6)
fwL = Plane((0, 0, ZF), (-1, 0, 0), (0, 1, 0), W2, CEIL, 0.5)
slabs(fwL, "limestone", "joint_pale", 0.01, 0, W2, CEIL, 4, 6)
skirting((X0, 0, ZF), (0, 0, -1), LEN, "limestone"); skirting((X1, 0, ZB), (0, 0, 1), LEN, "basalt")
skirting((X1, 0, ZF), (-1, 0, 0), W2 - 0.01, "basalt"); skirting((-0.01, 0, ZF), (-1, 0, 0), W2 - 0.01, "limestone")

# floor: pale honed travertine under the Angels half, black marble under the Demons half, split on the seam
Plane((X0, 0, ZF), (1, 0, 0), (0, 0, -1), W2, LEN, 0.8).rect("floor_pale", 0, 0, W2, LEN, off=(0, 0))
Plane((0, 0, ZF), (1, 0, 0), (0, 0, -1), W2, LEN, 0.8).rect("floor", 0, 0, W2, LEN, off=(0, 0))
JW = 0.004
for side, jm in ((-1, "joint_pale"), (1, "joint_dark")):
    xs0 = X0 if side < 0 else 0.012
    for k in range(1, 8):       # joints across
        z = ZF - 2 * k
        Plane((xs0, 0.0008, z + JW / 2), (1, 0, 0), (0, 0, -1), W2 - 0.012, JW, 0.5, lh=0.06).rect(jm, 0, 0, W2 - 0.012, JW, off=(0, 0))
    for k in range(1, 4):       # joints along
        x = side * 2 * k
        Plane((x - JW / 2, 0.0008, ZF), (1, 0, 0), (0, 0, -1), JW, LEN, 0.5, lw=0.06).rect(jm, 0, 0, JW, LEN, off=(0, 0))

# floor wash on the dark side: slim light slots let into the floor, grazing up the stone
SLOT = 0.08; SO = 0.35
WASH = []
def slot(emit, x0, z0, x1, z1):
    if abs(x1 - x0) > abs(z1 - z0):
        Plane((x0, 0.002, z0 + SLOT / 2), (1, 0, 0), (0, 0, -1), x1 - x0, SLOT, 0.25).rect(emit, 0, 0, x1 - x0, SLOT, off=(0, 0))
    else:
        Plane((x0 - SLOT / 2, 0.002, z0), (1, 0, 0), (0, 0, -1), SLOT, z0 - z1, 0.25).rect(emit, 0, 0, SLOT, z0 - z1, off=(0, 0))
    WASH.append(dict(material=emit, line=[[x0, 0.002, z0], [x1, 0.002, z1]]))
slot("emit_wash_ember", 0.5, ZB + SO, xd - SUR_A + 0.2, ZB + SO)
slot("emit_wash_warm", xa + SUR_A - 0.2, ZB + SO, -0.5, ZB + SO)
slot("emit_wash_ember", X1 - 0.6, ZF - 0.6, X1 - 0.6, ZB + 1.6)

# ceiling: a spine along the seam, ribs across, coffers between; light coves in the coffers along the walls
SP = 0.2; RIB = 0.2; CD = 0.5
ribs = [ZB + 2 * k for k in range(1, 8)]
COVES = []
for side, mat, cove in ((-1, "limestone", "emit_cove_warm"), (1, "basalt", "emit_cove_ember")):
    xin, xout = side * SP, side * W2
    xl, xr = min(xin, xout), max(xin, xout)
    Plane((min(0, side * SP), CEIL, ZB), (1, 0, 0), (0, 0, 1), SP, LEN, CD).rect(mat, 0, 0, SP, LEN)
    for zr in ribs:
        Plane((xl, CEIL, zr - RIB), (1, 0, 0), (0, 0, 1), xr - xl, 2 * RIB, CD).rect(mat, 0, 0, xr - xl, 2 * RIB)
    bays = [ZB] + ribs + [ZF]
    for b in range(8):
        z0 = bays[b] + (RIB if b > 0 else 0); z1 = bays[b + 1] - (RIB if b < 7 else 0)
        Plane((xl, CEIL + COFFER, z0), (1, 0, 0), (0, 0, 1), xr - xl, z1 - z0, CD).rect(mat, 0, 0, xr - xl, z1 - z0)      # coffer top
        Plane((xl, CEIL, z0), (1, 0, 0), (0, 1, 0), xr - xl, COFFER, CD).rect(mat, 0, 0, xr - xl, COFFER)                  # facing +z
        Plane((xr, CEIL, z1), (-1, 0, 0), (0, 1, 0), xr - xl, COFFER, CD).rect(mat, 0, 0, xr - xl, COFFER)                 # facing -z
        if side < 0:
            Plane((xin, CEIL, z0), (0, 0, 1), (0, 1, 0), z1 - z0, COFFER, CD).rect(mat, 0, 0, z1 - z0, COFFER)              # spine side, faces -x
            Plane((xout, CEIL, z1), (0, 0, -1), (0, 1, 0), z1 - z0, COFFER, CD).rect(mat, 0, 0, z1 - z0, COFFER)           # wall side, faces +x
        else:
            Plane((xin, CEIL, z1), (0, 0, -1), (0, 1, 0), z1 - z0, COFFER, CD).rect(mat, 0, 0, z1 - z0, COFFER)             # faces +x
            Plane((xout, CEIL, z0), (0, 0, 1), (0, 1, 0), z1 - z0, COFFER, CD).rect(mat, 0, 0, z1 - z0, COFFER)            # faces -x
        # cove along the side wall in this bay
        cx0 = (xout + 0.04) if side < 0 else (xout - 0.04 - 0.22)
        Plane((cx0, CEIL + COFFER - 0.008, z0 + 0.08), (1, 0, 0), (0, 0, 1), 0.22, z1 - z0 - 0.16, 0.2).rect(cove, 0, 0, 0.22, z1 - z0 - 0.16, off=(0, 0))
        COVES.append(dict(material=cove, center=[cx0 + 0.11, CEIL + COFFER - 0.008, (z0 + z1) / 2], size=[0.22, z1 - z0 - 0.16]))
    # cove along the back wall
    bx0, bx1 = (xl + 0.3, xr - 0.25) if side < 0 else (xl + 0.25, xr - 0.3)
    if side > 0:        # the ivory back wall carries the headline high up: it is lit from the floor and fades upward, so no cove there
        Plane((bx0, CEIL + COFFER - 0.008, ZB + 0.04), (1, 0, 0), (0, 0, 1), bx1 - bx0, 0.22, 0.2).rect(cove, 0, 0, bx1 - bx0, 0.22, off=(0, 0))
        COVES.append(dict(material=cove, center=[(bx0 + bx1) / 2, CEIL + COFFER - 0.008, ZB + 0.15], size=[bx1 - bx0, 0.22]))
    px0 = 0.55 if side > 0 else -1.75
    Plane((px0, CEIL + COFFER - 0.01, -0.45), (1, 0, 0), (0, 0, 1), 1.2, 0.9, 0.25).rect("emit_oculus", 0, 0, 1.2, 0.9, off=(0, 0))

# brass inlay along the seam: floor, back wall, spine, front wall
BR = 0.014
basin = PLAN["basin"]; R = basin["radius"]; BH = basin["height"]
for z0, z1 in ((ZF, R), (-R, ZB)):
    L = abs(z1 - z0)
    Plane((-BR, 0.0015, z0), (1, 0, 0), (0, 0, -1), 2 * BR, L, 1.0, lw=0.12).rect("brass", 0, 0, 2 * BR, L, off=(0, 0))
Plane((-BR, 0, ZB + 0.002), (1, 0, 0), (0, 1, 0), 2 * BR, CEIL, 1.0, lw=0.12).rect("brass", 0, 0, 2 * BR, CEIL, off=(0, 0))
Plane((-BR, CEIL - 0.002, ZB), (1, 0, 0), (0, 0, 1), 2 * BR, LEN, 0.5, lw=0.12).rect("brass", 0, 0, 2 * BR, LEN, off=(0, 0))
Plane((BR, 0, ZF - 0.002), (-1, 0, 0), (0, 1, 0), 2 * BR, CEIL, 0.5, lw=0.12).rect("brass", 0, 0, 2 * BR, CEIL, off=(0, 0))

# a long slot of light in the spine, either side of the brass
SLW = 0.05
for x0 in (BR + 0.012, -BR - 0.012 - SLW):
    Plane((x0, CEIL - 0.003, ZB + 0.3), (1, 0, 0), (0, 0, 1), SLW, LEN - 0.6, 0.25, lw=0.1).rect("emit_seam", 0, 0, SLW, LEN - 0.6, off=(0, 0))

# basin: a low ring of stone around a still dark pool, split by the seam like the room
NSEG = 96; BV = 0.012; RIM = 0.24; POOL_Y = BH - 0.05
ang = np.linspace(0, 2 * math.pi, NSEG + 1)
def ring(r, y): return [(r * math.sin(a), y, r * math.cos(a)) for a in ang]       # starts at +z (front), goes toward +x
def half(i): return "basalt" if i < NSEG // 2 else "limestone"
rings = [ring(R, 0.0), ring(R, BH - BV), ring(R - BV, BH), ring(R - RIM + BV, BH), ring(R - RIM, BH - BV), ring(R - RIM - 0.01, POOL_Y)]
for (ra, rb) in zip(rings[:-1], rings[1:]):
    for h0, h1 in ((0, NSEG // 2), (NSEG // 2, NSEG)):
        strip(half(h0), ra[h0:h1 + 1], rb[h0:h1 + 1], flip=True)
pr = R - RIM - 0.01
P = [(0, POOL_Y, 0)] + ring(pr, POOL_Y)[:-1]
luv = [(p[0] + pr, p[2] + pr) for p in P]
B.add("water", P, luv, B.patch(2 * pr, 2 * pr, 0.5), luv, [(0, i + 1, (i + 1) % NSEG + 1) for i in range(NSEG)])
for z0 in (R - RIM, -R):
    Plane((-BR, BH + 0.0015, z0 + RIM), (1, 0, 0), (0, 0, -1), 2 * BR, RIM, 1.0, lw=0.12).rect("brass", 0, 0, 2 * BR, RIM, off=(0, 0))

# one low bench on each side, against the back wall: a single block of stone floating on a recessed base
BENCH = []
BL, BD, BHH, BB, BI = 2.0, 0.5, 0.45, 0.06, 0.04
for side, mat in ((-1, "limestone"), (1, "basalt")):
    cx = side * 6.7; x0, x1 = cx - BL / 2, cx + BL / 2; zf = ZB + BD
    Plane((x0, BHH, zf), (1, 0, 0), (0, 0, -1), BL, BD).rect(mat, 0, 0, BL, BD)                                   # seat
    Plane((x0, BB, zf), (1, 0, 0), (0, 1, 0), BL, BHH - BB).rect(mat, 0, 0, BL, BHH - BB)                         # front
    Plane((x1, BB, zf), (0, 0, -1), (0, 1, 0), BD, BHH - BB).rect(mat, 0, 0, BD, BHH - BB)                        # end facing +x
    Plane((x0, BB, ZB), (0, 0, 1), (0, 1, 0), BD, BHH - BB).rect(mat, 0, 0, BD, BHH - BB)                         # end facing -x
    Plane((x0, BB, zf - BI), (1, 0, 0), (0, 0, 1), BL, BI, 1.0, lh=0.1).rect(mat, 0, 0, BL, BI)                    # underside lip
    Plane((x0 + BI, 0, zf - BI), (1, 0, 0), (0, 1, 0), BL - 2 * BI, BB, 1.0, lh=0.1).rect("joint_dark", 0, 0, BL - 2 * BI, BB, off=(0, 0))   # recessed base
    BENCH.append(dict(center=[cx, BHH / 2, ZB + BD / 2], size=[BL, BHH, BD], material=mat))

# dark metal: blades standing off the basalt wall
FIN_D, FIN_T = 0.32, 0.05
for k in range(8):
    z = ZB + 1.0 + 2 * k
    Plane((X1, SK, z + FIN_T / 2), (-1, 0, 0), (0, 1, 0), FIN_D, CEIL - SK, 0.6).rect("steel", 0, 0, FIN_D, CEIL - SK)            # faces +z
    Plane((X1 - FIN_D, SK, z - FIN_T / 2), (1, 0, 0), (0, 1, 0), FIN_D, CEIL - SK, 0.6).rect("steel", 0, 0, FIN_D, CEIL - SK)   # faces -z
    Plane((X1 - FIN_D, SK, z - FIN_T / 2), (0, 0, 1), (0, 1, 0), FIN_T, CEIL - SK, 1.0, lw=0.12).rect("steel", 0, 0, FIN_T, CEIL - SK)  # edge

ppm = B.pack()
print("HALL atlas px per metre at density 1: %.1f, patches %d" % (ppm, len(B.patches)))
json.dump(dict(atlas=ATLAS, pad=PAD, ppm=ppm, walls={k: dict(rect=B.rects[pl.pid], density=B.patches[pl.pid]["density"], w=pl.w, h=pl.h)
                                                      for k, pl in (("back_angels", bwL), ("back_demons", bwR), ("side_angels", swL), ("side_demons", swR))}),
          open(os.path.join(SRC, "patches.json"), "w"), indent=1)

# ------------------------------------------------------------------ Blender objects
bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene; col = scene.collection
MESH_NAMES = {"limestone": "arch_limestone", "joint_pale": "arch_joint_pale", "floor_pale": "floor_mirror_angels",
              "basalt": "arch_basalt", "joint_dark": "arch_joint_dark", "floor": "floor_mirror_demons",
              "steel": "arch_steel", "brass": "arch_brass", "water": "basin_water", "limestone_b": "beyond_limestone", "basalt_b": "beyond_basalt", "floor_pale_b": "beyond_floor_pale", "floor_b": "beyond_floor", "brass_b": "beyond_brass",
              "emit_seam": "emit_seam", "emit_beyond_warm": "beyond_emit_warm", "emit_beyond_ember": "beyond_emit_ember",
              "emit_angels": "portal_angels_glow", "emit_demons": "portal_demons_glow",
              "emit_cove_warm": "emit_cove_warm", "emit_cove_ember": "emit_cove_ember", "emit_wash_warm": "emit_wash_warm",
              "emit_wash_ember": "emit_wash_ember", "emit_niche": "beyond_emit_niche", "emit_redline": "beyond_emit_redline", "emit_oculus": "emit_oculus"}
E = lambda k, d: float(os.environ.get(k, d))
# tint multiplies the colour texture; "color" is what the plain GLB material carries; "bake" is the diffuse albedo for light bounce
MATS = {
    "limestone":  dict(color=(0.80, 0.75, 0.68), rough=0.62, metal=0.0, bake=(0.78, 0.73, 0.66), tex="hall-limestone", repeat=5.0, tint=(1.0, 1.0, 1.0), nscale=0.5),
    "joint_pale": dict(color=(0.36, 0.33, 0.29), rough=0.9, metal=0.0, bake=(0.4, 0.37, 0.33), tex=None, repeat=1.0, tint=(1, 1, 1)),
    "floor_pale": dict(color=(0.64, 0.60, 0.54), rough=0.22, metal=0.0, bake=(0.62, 0.58, 0.52), tex="hall-limestone", repeat=5.0, tint=(0.80, 0.795, 0.79), nscale=0.3),
    "basalt":     dict(color=(0.060, 0.055, 0.055), rough=0.50, metal=0.0, bake=(0.085, 0.078, 0.078), tex="hall-basalt", repeat=2.4, tint=(0.135, 0.125, 0.125), nscale=0.2),
    "joint_dark": dict(color=(0.012, 0.011, 0.011), rough=0.9, metal=0.0, bake=(0.02, 0.02, 0.02), tex=None, repeat=1.0, tint=(1, 1, 1)),
    "floor":      dict(color=(0.022, 0.021, 0.022), rough=0.10, metal=0.0, bake=(0.05, 0.048, 0.05), tex="hall-floor", repeat=3.0, tint=(0.42, 0.41, 0.42), nscale=0.3),
    "steel":      dict(color=(0.045, 0.042, 0.040), rough=0.38, metal=1.0, bake=(0.08, 0.075, 0.07), tex="hall-steel", repeat=1.5, tint=(0.75, 0.72, 0.70), nscale=0.5),
    "brass":      dict(color=(0.78, 0.57, 0.26), rough=0.28, metal=1.0, bake=(0.5, 0.38, 0.2), tex=None, repeat=1.0, tint=(1, 1, 1)),
    "water":      dict(color=(0.01, 0.01, 0.01), rough=0.03, metal=0.0, bake=(0.02, 0.02, 0.022), tex=None, repeat=1.0, tint=(0.01, 0.01, 0.01)),
}
for k in ("limestone", "basalt", "floor_pale", "floor", "brass"): MATS[k + "_b"] = MATS[k]
# the rooms sensed beyond the doorways are in the bake (their light spills into the hall) and in the review renders,
# but not in hall.glb: the site shows the real boutiques through the doorway planes
BEYOND = {"limestone_b", "basalt_b", "floor_pale_b", "floor_b", "brass_b", "emit_niche", "emit_redline", "emit_beyond_warm", "emit_beyond_ember"}
GOLD = (1.0, 0.92, 0.78); RED = (1.0, 0.035, 0.04)
EMIT = {
    "emit_angels":     dict(color=GOLD, strength=E("HALL_E_ANGELS", 1.2), veil=True),
    "emit_demons":     dict(color=RED, strength=E("HALL_E_DEMONS", 1.2), veil=True),
    "emit_cove_warm":  dict(color=GOLD, strength=E("HALL_E_COVE_WARM", 2.0)),
    "emit_cove_ember": dict(color=(1.0, 0.07, 0.05), strength=E("HALL_E_COVE_EMBER", 34.0)),
    "emit_wash_warm":  dict(color=GOLD, strength=E("HALL_E_WASH_WARM", 16.0)),
    "emit_wash_ember": dict(color=(1.0, 0.06, 0.05), strength=E("HALL_E_WASH_EMBER", 30.0)),
    "emit_niche":      dict(color=(1.0, 0.84, 0.62), strength=E("HALL_E_NICHE", 16.0)),
    "emit_redline":    dict(color=RED, strength=E("HALL_E_REDLINE", 40.0)),
    "emit_oculus":     dict(color=(1.0, 0.93, 0.84), strength=E("HALL_E_OCULUS", 0.8)),
    "emit_seam":       dict(color=(1.0, 0.90, 0.72), strength=E("HALL_E_SEAM", 9.0)),
    "emit_beyond_warm":  dict(color=GOLD, strength=E("HALL_E_WASH_WARM", 16.0)),
    "emit_beyond_ember": dict(color=(1.0, 0.06, 0.05), strength=E("HALL_E_WASH_EMBER", 30.0)),
}
objs = {}
tri_total = 0
manifest_meshes = {}
for mat, d in B.m.items():
    P = np.vstack(d["P"]); tile = np.vstack(d["tile"]); pid = np.concatenate(d["pid"]); luv = np.vstack(d["luv"])
    # weld coincident corners inside each patch so the surfaces are continuous (keeps UVs: same patch, same place)
    key = np.round(np.c_[P, pid, tile], 5)
    _, first, inv = np.unique(key, axis=0, return_index=True, return_inverse=True)
    inv = np.asarray(inv).reshape(-1)
    P, tile, pid, luv = P[first], tile[first], pid[first], luv[first]
    faces = [tuple(int(inv[i]) for i in f) for f in d["faces"]]
    light = np.empty_like(luv)
    for i in np.unique(pid):
        x, y, w, h = B.rects[int(i)]; pp = B.patches[int(i)]; m = pid == i
        light[m, 0] = (x + PAD + luv[m, 0] * pp["density"] * ppm) / ATLAS
        light[m, 1] = (y + PAD + luv[m, 1] * pp["density"] * ppm) / ATLAS
    me = bpy.data.meshes.new(MESH_NAMES[mat])
    me.from_pydata(np.c_[P[:, 0], -P[:, 2], P[:, 1]].tolist(), [], faces)
    me.update()
    li = np.empty(len(me.loops), int); me.loops.foreach_get("vertex_index", li)
    t = me.uv_layers.new(name="Tile"); t.data.foreach_set("uv", tile[li].reshape(-1))
    l = me.uv_layers.new(name="Light"); l.data.foreach_set("uv", light[li].reshape(-1))
    me.polygons.foreach_set("use_smooth", [True] * len(me.polygons))
    me.set_sharp_from_angle(angle=math.radians(28))
    o = bpy.data.objects.new(MESH_NAMES[mat], me); col.objects.link(o)
    m = bpy.data.materials.new(mat); m.use_nodes = True
    me.materials.append(m)
    objs[mat] = o
    nt = sum(len(p.vertices) - 2 for p in me.polygons)
    if mat not in BEYOND:
        tri_total += nt
        manifest_meshes[MESH_NAMES[mat]] = dict(material=mat, lightmap="architecture", range=None, triangles=nt)
print("HALL meshes %d triangles %d" % (len(objs), tri_total))

def set_export_materials():
    for mat, o in objs.items():
        m = o.data.materials[0]; nt = m.node_tree
        for n in list(nt.nodes):
            if n.type not in ("BSDF_PRINCIPLED", "OUTPUT_MATERIAL"): nt.nodes.remove(n)
        b = nt.nodes["Principled BSDF"]
        if mat in EMIT:
            e = EMIT[mat]
            b.inputs["Base Color"].default_value = (0, 0, 0, 1)
            b.inputs["Emission Color"].default_value = (*e["color"], 1); b.inputs["Emission Strength"].default_value = e["strength"]
            if e.get("veil"):
                b.inputs["Alpha"].default_value = 0.35
                try: m.surface_render_method = "BLENDED"
                except Exception: pass
        else:
            M = MATS[mat]
            b.inputs["Base Color"].default_value = (*M["color"], 1); b.inputs["Roughness"].default_value = M["rough"]; b.inputs["Metallic"].default_value = M["metal"]

def set_bake_materials(img):
    for mat, o in objs.items():
        m = o.data.materials[0]; nt = m.node_tree; nt.nodes.clear()
        out = nt.nodes.new("ShaderNodeOutputMaterial")
        if mat in EMIT:
            o.hide_render = bool(EMIT[mat].get("veil"))
            e = nt.nodes.new("ShaderNodeEmission"); e.inputs[0].default_value = (*EMIT[mat]["color"], 1); e.inputs[1].default_value = EMIT[mat]["strength"]
            nt.links.new(e.outputs[0], out.inputs[0])
        else:
            dfs = nt.nodes.new("ShaderNodeBsdfDiffuse"); dfs.inputs[0].default_value = (*MATS[mat]["bake"], 1)
            nt.links.new(dfs.outputs[0], out.inputs[0])
            t = nt.nodes.new("ShaderNodeTexImage"); t.image = img; nt.nodes.active = t; t.select = True
            uvn = nt.nodes.new("ShaderNodeUVMap"); uvn.uv_map = "Light"; nt.links.new(uvn.outputs[0], t.inputs[0])

def set_render_materials():
    for mat, o in objs.items():
        m = o.data.materials[0]; nt = m.node_tree; nt.nodes.clear()
        out = nt.nodes.new("ShaderNodeOutputMaterial"); b = nt.nodes.new("ShaderNodeBsdfPrincipled")
        nt.links.new(b.outputs[0], out.inputs[0])
        if mat in EMIT:
            e = EMIT[mat]; b.inputs["Base Color"].default_value = (0, 0, 0, 1)
            b.inputs["Emission Color"].default_value = (*e["color"], 1); b.inputs["Emission Strength"].default_value = e["strength"]
            if e.get("veil"):
                # brightest low in the middle, dying away toward the reveals
                nt.nodes.remove(b)
                uvn = nt.nodes.new("ShaderNodeUVMap"); uvn.uv_map = "Tile"
                sep = nt.nodes.new("ShaderNodeSeparateXYZ"); nt.links.new(uvn.outputs[0], sep.inputs[0])
                def math_(op, a, b_=None, v=None):
                    n = nt.nodes.new("ShaderNodeMath"); n.operation = op
                    if isinstance(a, float): n.inputs[0].default_value = a
                    else: nt.links.new(a, n.inputs[0])
                    if b_ is not None:
                        if isinstance(b_, float): n.inputs[1].default_value = b_
                        else: nt.links.new(b_, n.inputs[1])
                    return n.outputs[0]
                dx = math_("ABSOLUTE", math_("SUBTRACT", sep.outputs[0], 0.5))
                gx = math_("POWER", math_("SUBTRACT", 1.0, math_("MULTIPLY", dx, 2.0)), 1.5)
                gy = math_("POWER", math_("SUBTRACT", 1.0, sep.outputs[1]), 2.0)
                g = math_("MULTIPLY", math_("MULTIPLY", gx, gy), e["strength"])
                em = nt.nodes.new("ShaderNodeEmission"); em.inputs[0].default_value = (*e["color"], 1); nt.links.new(g, em.inputs[1])
                tr = nt.nodes.new("ShaderNodeBsdfTransparent"); add = nt.nodes.new("ShaderNodeAddShader")
                nt.links.new(em.outputs[0], add.inputs[0]); nt.links.new(tr.outputs[0], add.inputs[1]); nt.links.new(add.outputs[0], out.inputs[0])
            continue
        M = MATS[mat]
        b.inputs["Base Color"].default_value = (*M["color"], 1); b.inputs["Roughness"].default_value = M["rough"]; b.inputs["Metallic"].default_value = M["metal"]
        if M["tex"]:
            uvn = nt.nodes.new("ShaderNodeUVMap"); uvn.uv_map = "Tile"
            mp = nt.nodes.new("ShaderNodeMapping"); mp.inputs["Scale"].default_value = (1 / M["repeat"], 1 / M["repeat"], 1)
            nt.links.new(uvn.outputs[0], mp.inputs[0])
            def tex(kind, cs):
                t = nt.nodes.new("ShaderNodeTexImage"); t.image = bpy.data.images.load(os.path.join(TEX, "%s-%s.webp" % (M["tex"], kind)), check_existing=True)
                t.image.colorspace_settings.name = cs; nt.links.new(mp.outputs[0], t.inputs[0]); return t
            c = tex("color", "sRGB"); mix = nt.nodes.new("ShaderNodeMix"); mix.data_type = "RGBA"; mix.blend_type = "MULTIPLY"
            mix.inputs["Factor"].default_value = 1.0
            nt.links.new(c.outputs[0], mix.inputs["A"]); mix.inputs["B"].default_value = (*M["tint"], 1)
            nt.links.new(mix.outputs["Result"], b.inputs["Base Color"])
            r = tex("rough", "Non-Color"); rm = nt.nodes.new("ShaderNodeMapRange")
            rm.inputs["To Min"].default_value = max(0.02, M["rough"] - 0.12); rm.inputs["To Max"].default_value = M["rough"] + 0.12
            nt.links.new(r.outputs[0], rm.inputs["Value"]); nt.links.new(rm.outputs["Result"], b.inputs["Roughness"])
            n = tex("normal", "Non-Color"); nm = nt.nodes.new("ShaderNodeNormalMap"); nm.uv_map = "Tile"; nm.inputs["Strength"].default_value = M.get("nscale", 0.6)
            nt.links.new(n.outputs[0], nm.inputs["Color"]); nt.links.new(nm.outputs[0], b.inputs["Normal"])

def cycles(samples):
    scene.render.engine = "CYCLES"
    prefs = bpy.context.preferences.addons["cycles"].preferences
    prefs.compute_device_type = "OPTIX"; prefs.get_devices()
    for dv in prefs.devices: dv.use = dv.type == "OPTIX"
    scene.cycles.device = "GPU"; scene.cycles.samples = samples
    scene.cycles.use_denoising = True; scene.cycles.denoiser = "OPTIX"
    scene.cycles.sample_clamp_indirect = 6.0; scene.cycles.max_bounces = 8; scene.cycles.diffuse_bounces = 6
    scene.cycles.caustics_reflective = False; scene.cycles.caustics_refractive = False

# lights that help the emitting surfaces throw their light out into the hall
world = bpy.data.worlds.new("night"); world.use_nodes = True
world.node_tree.nodes["Background"].inputs[0].default_value = (0.010, 0.010, 0.012, 1)
world.node_tree.nodes["Background"].inputs[1].default_value = float(os.environ.get("HALL_AMBIENT", 1.0))
scene.world = world
def g2b(p): return Vector((p[0], -p[2], p[1]))
LIGHTS = []
def area(name, pos, target, size, power, color, spread=180.0):
    if power <= 0: return None
    ld = bpy.data.lights.new(name, "AREA"); ld.shape = "RECTANGLE"; ld.size = size[0]; ld.size_y = size[1]; ld.energy = power; ld.color = color
    ld.spread = math.radians(spread)
    o = bpy.data.objects.new(name, ld); col.objects.link(o); o.visible_camera = False
    o.location = g2b(pos); d = g2b(target) - o.location
    o.rotation_euler = d.to_track_quat("-Z", "Y").to_euler()
    dn = (np.array(target, float) - np.array(pos, float)); dn /= np.linalg.norm(dn)
    LIGHTS.append(dict(name=name, type="area", position=[round(float(v), 3) for v in pos], direction=[round(float(v), 4) for v in dn],
                       size=list(size), color=list(color), watts=power, note="bake only"))
    return o
ZV = ZB - DEPTH
# the doorway light thrown out across the hall floor, from inside each room beyond
area("L_spill_angels", (xa, 2.6, ZV - 1.2), (xa * 0.5, 0.0, 5.0), (1.6, 2.6), E("HALL_SPILL_ANGELS", 240), GOLD, 110)
area("L_spill_demons", (xd, 2.6, ZV - 1.2), (xd * 0.5, 0.0, 5.0), (1.6, 2.6), E("HALL_SPILL_DEMONS", 900), RED, 110)
# soft light inside the rooms beyond, from above
area("L_room_angels", (xa, VH - 0.1, ZV - 1.1), (xa, 0, ZV - 1.5), (2.4, 1.0), E("HALL_ROOM_ANGELS", 26), GOLD)
area("L_room_demons", (xd, VH - 0.1, ZV - 1.1), (xd, 0, ZV - 1.5), (2.4, 1.0), E("HALL_ROOM_DEMONS", 60), RED)
# wall washers hidden in the ceiling coves: narrow beams grazing down the stone, so each wall falls off from top to bottom
WASH_W = (1.0, 0.90, 0.74); WASH_E = (1.0, 0.27, 0.17)
for i, x in enumerate((1.75, 6.3)):
    area("L_wash_demons_back_%d" % (i + 1), (x, CEIL - 0.25, ZB + 0.40), (x, 0.0, ZB + 0.10), (0.9, 0.12), E("HALL_WASH_DEMONS", 70), WASH_E, 64)
    area("L_wash_angels_back_%d" % (i + 1), (-x, CEIL - 0.25, ZB + 0.40), (-x, 0.0, ZB + 0.10), (0.9, 0.12), E("HALL_WASH_ANGELS_BACK", 0), WASH_W, 64)
for i, z in enumerate((-1.5, 3.0, 7.5)):
    area("L_wash_demons_side_%d" % (i + 1), (X1 - 0.45, CEIL - 0.25, z), (X1 - 0.12, 0.0, z), (0.12, 0.9), E("HALL_WASH_DEMONS", 70), WASH_E, 64)
    area("L_wash_angels_side_%d" % (i + 1), (X0 + 0.45, CEIL - 0.25, z), (X0 + 0.12, 0.0, z), (0.12, 0.9), E("HALL_WASH_ANGELS", 16), WASH_W, 64)
# continuous grazing light at the ceiling line down every wall, and a soft lift onto the coffers so the ceiling reads as a plane
for side, tag, col_, pg, pu in ((-1, "angels", WASH_W, E("HALL_GRAZE_ANGELS", 22), E("HALL_UP_ANGELS", 16)), (1, "demons", WASH_E, E("HALL_GRAZE_DEMONS", 115), E("HALL_UP_DEMONS", 160))):
    xw = side * W2
    area("L_graze_%s_back" % tag, (side * 4.0, CEIL - 0.06, ZB + 0.30), (side * 4.0, 0.0, ZB + 0.16), (7.4, 0.10), pg if side > 0 else E("HALL_GRAZE_ANGELS_BACK", 0), col_, 100)
    area("L_graze_%s_side" % tag, (xw - side * 0.30, CEIL - 0.06, 3.0), (xw - side * 0.16, 0.0, 3.0), (0.10, 15.4), pg * 2, col_, 100)
    area("L_graze_%s_front" % tag, (side * 4.0, CEIL - 0.06, ZF - 0.30), (side * 4.0, 0.0, ZF - 0.16), (7.4, 0.10), pg * 0.6, col_, 100)
    area("L_up_%s" % tag, (xw - side * 0.5, CEIL - 0.5, 3.0), (side * 3.0, CEIL + COFFER, 3.0), (0.15, 15.0), pu, col_, 160)
# the ivory back wall is lit from its foot: brightest low, fading upward past the headline band (y 5.0 to 6.4)
area("L_base_angels_back", (-4.0, 0.05, ZB + 0.45), (-4.0, 0.8, ZB), (7.2, 0.06), E("HALL_BASE_ANGELS", 340), WASH_W, 80)
# the key light on the sculpture (the site has a live one; here it gives the bake its soft shadow and bounce)
sd = bpy.data.lights.new("L_emblem", "SPOT"); sd.energy = E("HALL_KEY", 1400); sd.spot_size = math.radians(40); sd.spot_blend = 0.7
sd.color = (1.0, 0.94, 0.86); sd.shadow_soft_size = 0.45
key = bpy.data.objects.new("L_emblem", sd); col.objects.link(key)
KEYPOS = (-1.6, 7.2, 5.6)
key.location = g2b(KEYPOS); key.rotation_euler = (g2b((0, 2.6, 0)) - key.location).to_track_quat("-Z", "Y").to_euler()
kd = np.array((0, 2.6, 0), float) - np.array(KEYPOS); kd /= np.linalg.norm(kd)
LIGHTS.append(dict(name="L_emblem", type="spot", position=list(KEYPOS), direction=[round(float(v), 4) for v in kd], target=[0, 2.6, 0], angleDeg=40.0,
                   color=[1.0, 0.94, 0.86], watts=sd.energy, note="in the bake as a soft occluder shadow and bounce; replace with the live key light"))

def add_emblem(diffuse):
    if not os.path.exists(EMBLEM_BLEND): return
    with bpy.data.libraries.load(EMBLEM_BLEND, link=False) as (src, dst):
        dst.objects = list(src.objects)
    for o in dst.objects:
        if o is not None: col.objects.link(o)
    root = bpy.data.objects["emblem"]
    sc = PLAN["emblem"]["width"] / 2.97; ec = PLAN["emblem"]["center"]
    root.location = g2b((ec[0], ec[1] + 0.06, ec[2])); root.scale = (sc, sc, sc)
    # in the hall the feathered wing and dagger are gilt, the membrane wing is crimson lacquer
    cache = {}
    for o in dst.objects:
        if o is None or o.type != "MESH": continue
        par = o.parent.name if o.parent else ""
        look = "red" if par == "demon_wing" else "gold"
        if diffuse:
            if look not in cache:
                m = bpy.data.materials.new("bake_" + look); m.use_nodes = True; nt = m.node_tree; nt.nodes.clear()
                out = nt.nodes.new("ShaderNodeOutputMaterial"); d = nt.nodes.new("ShaderNodeBsdfDiffuse")
                d.inputs[0].default_value = (0.80, 0.58, 0.24, 1) if look == "gold" else (0.42, 0.02, 0.03, 1)
                nt.links.new(d.outputs[0], out.inputs[0]); cache[look] = m
            o.data.materials[0] = cache[look]
        elif look == "gold":
            m = o.data.materials[0]
            if m.name not in cache:
                b = m.node_tree.nodes["Principled BSDF"]
                for n in m.node_tree.nodes:
                    if n.type == "MATH" and n.operation == "MULTIPLY" and n.outputs[0].links and n.outputs[0].links[0].to_socket.name == "Metallic":
                        n.inputs[1].default_value = 1.0
                    if n.type == "MATH" and n.operation == "MULTIPLY" and n.outputs[0].links and n.outputs[0].links[0].to_socket.name == "Roughness":
                        n.inputs[1].default_value = 0.30
                b.inputs["Base Color"].default_value = (1.0, 0.72, 0.30, 1); cache[m.name] = True

cam_d = bpy.data.cameras.new("hall_camera"); cam = bpy.data.objects.new("hall_camera", cam_d); col.objects.link(cam)
cp, ct = PLAN["camera"]["position"], PLAN["camera"]["target"]
cam.location = g2b(cp); cam.rotation_euler = (g2b(ct) - g2b(cp)).to_track_quat("-Z", "Y").to_euler()
cam_d.sensor_fit = "VERTICAL"; cam_d.angle_y = math.radians(PLAN["camera"]["fovY"]); cam_d.clip_start = 0.1; cam_d.clip_end = 100
scene.camera = cam

# ------------------------------------------------------------------ export
set_export_materials()
if opt("--export"):
    bpy.ops.wm.save_as_mainfile(filepath=os.path.join(SRC, "hall.blend"), compress=True)
    bpy.ops.object.select_all(action="DESELECT")
    for mat, o in objs.items(): o.select_set(mat not in BEYOND)
    bpy.ops.export_scene.gltf(filepath=os.path.join(STAGE, "hall.glb"), export_format="GLB", use_selection=True,
                              export_image_format="NONE", export_meshopt_compression_enable=True,
                              export_meshopt_extension="EXT_meshopt_compression", export_texcoords=True, export_normals=True,
                              export_apply=False, export_yup=True, export_animations=False, export_cameras=False, export_lights=False)
    TP = "/media/house/textures/"
    manifest = dict(
        room="hall", quality=("final" if int(opt("--bake", 0) or 0) >= 4096 else "quick"),
        axes="glTF / three.js: +X right, +Y up, visitor walks toward -Z; metres; see assets/3d/house/plan.json",
        glb="hall.glb (meshopt; TEXCOORD_0 = Tile in metres, TEXCOORD_1 = Light; no textures embedded; the emblem is not in it)",
        lightmapContract=dict(uv="TEXCOORD_1, flipY = false (as any glTF texture)",
                              decode="L = range * sRGB_decode(texel); L is the light a white surface shows (Cycles diffuse direct + indirect, no colour); multiply by albedo",
                              note="emit_ materials and metals take no lightmap; baked with the emblem in place (gilt + crimson, diffuse stand-ins) as a soft occluder; "
                                   "review renders: AgX, exposure 0.0"),
        lightmaps={"architecture": dict(files={"4096": "lightmap-architecture-4096.webp", "2048": "lightmap-architecture-2048.webp"},
                                        range=None, bakedResolution=None, mean=None, median=None, pixelsPerMetre=round(ppm, 1))},
        meshes=manifest_meshes,
        materials={k: dict(tint=list(v["tint"]), roughness=v["rough"], metalness=v["metal"],
                           textures=(None if not v["tex"] else {m: TP + "%s-%s.webp" % (v["tex"], m) for m in ("color", "normal", "rough")}),
                           metresPerRepeat=v["repeat"], roughnessFromTexture="remap texture 0..1 to roughness-0.12 .. roughness+0.12",
                           color=list(v["color"]), normalScale=v.get("nscale", 0.5)) for k, v in MATS.items() if k not in BEYOND},
        emissive={k: dict(color=list(v["color"]), intensity=round(min(v["strength"], 6.0), 3), bakeStrength=v["strength"], **({"veil": "planar UV 0..1 (u right, v up); exported alpha-blended at 0.35; animate freely"} if v.get("veil") else {}))
                  for k, v in EMIT.items() if k not in BEYOND},
        lights=LIGHTS,
        triangles=tri_total,
        portals=dict(angels={k: portals[0][k] for k in ("z", "x", "width", "height", "sill")}, demons={k: portals[1][k] for k in ("z", "x", "width", "height", "sill")}),
        places=dict(
            portal_angels_glow=portals[0], portal_demons_glow=portals[1],
            roomBeyond=dict(note="not in hall.glb: stand-in rooms behind the doorway planes, only in the bake (light spill) and review renders", depth=VD, halfWidth=VW, height=VH),
            basin_water=dict(center=[0, POOL_Y, 0], radius=pr, note="still black water: give it the live reflection"),
            seam_slot=dict(material="emit_seam", y=CEIL - 0.003, z=[ZB + 0.3, ZF - 0.3], note="two 5 cm slots of light in the ceiling spine, either side of the brass"),
            basin=dict(center=[0, 0, 0], radius=R, height=BH),
            emblem=dict(position=PLAN["emblem"]["center"], width=PLAN["emblem"]["width"], scale=round(PLAN["emblem"]["width"] / 2.97, 4),
                        note="emblem.glb origin is the dagger guard centre; add +0.06 m in y to centre its frame on this point"),
            coves=COVES, wash_slots=WASH, benches=BENCH,
            oculus=dict(center=[0, CEIL + COFFER - 0.01, 0], note="two panels either side of the seam, above the emblem"),
            brass_seam=dict(x=0, width=2 * BR), steel_fins=dict(x=X1 - FIN_D, z=[ZB + 1.0 + 2 * k for k in range(8)]),
            floor=dict(angels="floor_mirror_angels (x < 0, pale honed travertine)", demons="floor_mirror_demons (x > 0, black marble)", joints="2 m grid, separate meshes arch_joint_*"),
            camera=PLAN["camera"]),
    )
    json.dump(manifest, open(os.path.join(STAGE, "manifest.json"), "w"), indent=1)
    print("EXPORTED hall.glb", os.path.getsize(os.path.join(STAGE, "hall.glb")))

# ------------------------------------------------------------------ bake
size = opt("--bake")
if size:
    size = int(size)
    img = bpy.data.images.new("lightmap", size, size, alpha=False, float_buffer=True)
    img.colorspace_settings.name = "Non-Color"
    set_bake_materials(img)
    add_emblem(True)
    cycles(int(opt("--samples", 256)))
    scene.cycles.use_denoising = False
    scene.cycles.bake_type = "DIFFUSE"
    bk = scene.render.bake
    bk.use_pass_direct = True; bk.use_pass_indirect = True; bk.use_pass_color = False
    bk.margin = max(2, PAD * size // ATLAS); bk.margin_type = "EXTEND"; bk.use_clear = False; bk.target = "IMAGE_TEXTURES"
    bpy.ops.object.select_all(action="DESELECT")
    first = None
    for mat, o in objs.items():
        if mat in EMIT: continue
        o.hide_render = False
        o.data.uv_layers.active = o.data.uv_layers["Light"]; o.data.uv_layers["Light"].active_render = True
        o.select_set(True); first = first or o
    bpy.context.view_layer.objects.active = first
    bpy.ops.object.bake(type="DIFFUSE")
    arr = np.empty(size * size * 4, np.float32); img.pixels.foreach_get(arr)
    np.save(os.path.join(SRC, "lightmap-raw.npy"), arr.reshape(size, size, 4)[:, :, :3])
    # coverage mask: which texels belong to a surface
    cov = np.zeros((size, size), np.uint8)
    for i, (x, y, w, h) in B.rects.items():
        s = size / ATLAS
        cov[int((y + PAD) * s):int(math.ceil((y + h - PAD) * s)), int((x + PAD) * s):int(math.ceil((x + w - PAD) * s))] = 255
    np.save(os.path.join(SRC, "lightmap-coverage.npy"), cov)
    print("BAKED", size)
    for o in list(bpy.data.objects):
        if o.name == "emblem" or (o.parent and (o.parent.name in ("emblem", "angel_wing", "demon_wing"))): bpy.data.objects.remove(o)
    for o in objs.values(): o.hide_render = False
    for mat, o in objs.items():
        o.data.uv_layers.active = o.data.uv_layers["Tile"]; o.data.uv_layers["Tile"].active_render = True

# ------------------------------------------------------------------ review renders
if opt("--render"):
    set_render_materials()
    for mat, o in objs.items():
        o.data.uv_layers.active = o.data.uv_layers["Tile"]; o.data.uv_layers["Tile"].active_render = True
    if not opt("--no-emblem"): add_emblem(False)
    cycles(int(opt("--rsamples", 160)))
    scene.view_settings.view_transform = "AgX"; scene.view_settings.look = "AgX - Medium High Contrast"
    scene.view_settings.exposure = float(os.environ.get("HALL_EXPOSURE", 0.0))
    scene.render.image_settings.file_format = "PNG"
    views = {"hall-camera": (cp, ct, PLAN["camera"]["fovY"], (1600, 900))}
    if opt("--views"):
        views.update({
            "hall-portrait": (cp, ct, PLAN["camera"]["fovY"], (720, 1280)),
            "hall-angels-side": ((4.5, 1.7, 6.5), (-3.7, 2.4, -5.0), 46, (1600, 900)),
            "hall-demons-side": ((-4.5, 1.7, 6.5), (3.7, 2.4, -5.0), 46, (1600, 900)),
            "hall-up": ((0, 1.6, 9.5), (0, 7.5, -2.0), 60, (1600, 900)),
        })
    for name, (p, t, fov, (w, h)) in views.items():
        cam.location = g2b(p); cam.rotation_euler = (g2b(t) - g2b(p)).to_track_quat("-Z", "Y").to_euler()
        cam_d.angle_y = math.radians(fov)
        scene.render.resolution_x, scene.render.resolution_y = w, h; scene.render.resolution_percentage = 100
        scene.render.filepath = os.path.join(REVIEW, name + ".png")
        bpy.ops.render.render(write_still=True)
        print("RENDERED", name)
