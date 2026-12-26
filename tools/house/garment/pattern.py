"""The flat sewing pattern of the A&D oversized tee, and a triangle mesh of its two layers.

A T-shirt is sewn from flat jersey, so its true rest shape is the flat lay: a front and a back
layer joined along the shoulders, sleeves and sides. Metres; y = 0 is the high point of the
shoulder, y grows upward, x is the wearer's left (viewer's right from the front).
"""
import numpy as np
from scipy.spatial import Delaunay, cKDTree

# One size (L), boxy and drop-shouldered like the approved artwork.
NECK_HALF = 0.120          # collar seam, half width at the shoulder
NECK_FRONT = -0.120        # collar seam depth, centre front
NECK_BACK = -0.030         # collar seam depth, centre back
RIB = 0.030                # collar rib height
SHOULDER = (0.292, -0.054) # drop-shoulder point (top of the armhole seam)
SLEEVE_LEN = 0.236
SLEEVE_ANGLE = np.radians(34)
CUFF = 0.212
UNDERARM = (0.300, -0.318)
HEM_HALF = 0.299
HEM_SIDE = -0.722
HEM_MID = -0.730
HEM_BAND = 0.024           # turned hem, double needle
CUFF_BAND = 0.024

# Atlas: front layer on top, back layer below, 1.02 m wide and 2 x 0.77 m tall.
ATLAS_W, LAYER_H = 1.02, 0.77
Y_LOW = -0.745


def polyline(points, h):
    """Resample a polyline at roughly h, keeping both ends."""
    points = np.asarray(points, float)
    seg = np.linalg.norm(np.diff(points, axis=0), axis=1)
    s = np.concatenate([[0], np.cumsum(seg)])
    n = max(1, int(round(s[-1] / h)))
    t = np.linspace(0, s[-1], n + 1)
    return np.stack([np.interp(t, s, points[:, 0]), np.interp(t, s, points[:, 1])], 1)


def bezier(p0, p1, p2, p3, n=60):
    t = np.linspace(0, 1, n)[:, None]
    p0, p1, p2, p3 = map(np.asarray, (p0, p1, p2, p3))
    return (1 - t) ** 3 * p0 + 3 * (1 - t) ** 2 * t * p1 + 3 * (1 - t) * t * t * p2 + t ** 3 * p3


def neck_seam(front):
    """Collar seam, right half, from the shoulder (x = NECK_HALF) to the centre."""
    d = NECK_FRONT if front else NECK_BACK
    if front:
        return bezier((NECK_HALF, 0), (NECK_HALF - .006, d * .62), (NECK_HALF * .62, d), (0, d))
    return bezier((NECK_HALF, 0), (NECK_HALF - .022, d * .75), (NECK_HALF * .6, d), (0, d))


def neck_edge(front):
    """Inner (free) edge of the rib."""
    d = (NECK_FRONT if front else NECK_BACK) + RIB
    a = NECK_HALF - RIB * .80
    top = RIB * .52
    if front:
        return bezier((a, top), (a - .004, d * .60), (a * .62, d), (0, d))
    return bezier((a, top), (a - .018, top * .5 + d * .5), (a * .6, d), (0, d))


def sleeve_points():
    d = np.array([np.cos(SLEEVE_ANGLE), -np.sin(SLEEVE_ANGLE)])
    n = np.array([-np.sin(SLEEVE_ANGLE), -np.cos(SLEEVE_ANGLE)])
    top = np.array(SHOULDER) + d * SLEEVE_LEN
    return top, top + n * CUFF + d * .006


def shoulder_curve():
    """Shoulder seam, rolling smoothly into the sleeve so the drop shoulder has no corner."""
    return bezier((NECK_HALF, 0), (.178, -.010), (.246, -.024), SHOULDER)


def armhole():
    return bezier(SHOULDER, (SHOULDER[0] - .012, -.13), (UNDERARM[0] - .020, -.23), UNDERARM)


def half_outline(front, h):
    """Right half, from the centre neck edge, around the garment, to the centre hem. Returns points and a tag per point."""
    cuff_top, cuff_bottom = sleeve_points()
    pieces = [
        ('neck', polyline(neck_edge(front)[::-1], h)),
        ('weld', polyline([neck_edge(front)[0], (NECK_HALF, 0)], h)),
        ('weld', polyline(shoulder_curve(), h)),
        ('weld', polyline([SHOULDER, cuff_top], h)),
        ('cuff', polyline([cuff_top, cuff_bottom], h)),
        ('weld', polyline(bezier(cuff_bottom, cuff_bottom + (-.03, .018), (UNDERARM[0] + .018, UNDERARM[1] - .004), UNDERARM), h)),
        ('weld', polyline([UNDERARM, (HEM_HALF, HEM_SIDE)], h)),
        ('hem', polyline(bezier((HEM_HALF, HEM_SIDE), (.2, HEM_SIDE - .003), (.1, HEM_MID), (0, HEM_MID)), h)),
    ]
    pts, tags = [], []
    for name, piece in pieces:
        start = 0 if not pts else 1
        for p in piece[start:]:
            pts.append(p); tags.append(name)
    return np.array(pts), tags


def inside(poly, pts):
    """Even-odd test, vectorised over points."""
    x, y = pts[:, 0], pts[:, 1]
    result = np.zeros(len(pts), bool)
    j = len(poly) - 1
    for i in range(len(poly)):
        xi, yi = poly[i]; xj, yj = poly[j]
        cross = (yi > y) != (yj > y)
        with np.errstate(divide='ignore', invalid='ignore'):
            result ^= cross & (x < (xj - xi) * (y - yi) / (yj - yi) + xi)
        j = i
    return result


def mirror(points):
    return points * [-1, 1]


def layer(front, h, rng):
    """One layer: boundary, seam lines and a relaxed interior, triangulated."""
    right, tags = half_outline(front, h)
    left, ltags = mirror(right)[1:-1][::-1], tags[1:-1][::-1]
    boundary = np.vstack([right, left]); btags = tags + ltags
    seams = []
    for curve in (neck_seam(front), armhole()):
        line = polyline(curve, h)
        seams += [line, mirror(line)]
    cuff_top, cuff_bottom = sleeve_points()
    d = np.array([np.cos(SLEEVE_ANGLE), -np.sin(SLEEVE_ANGLE)])
    seam_pts = np.unique(np.round(np.vstack(seams), 7), axis=0)
    tree_b = cKDTree(boundary)
    seam_pts = seam_pts[tree_b.query(seam_pts)[0] > .45 * h]
    # Hexagonal lattice with a little disorder, so wrinkles never follow a grid.
    ys = np.arange(-.75, .03, h * np.sqrt(3) / 2)
    grid = np.vstack([np.stack([np.arange(-.52, .52, h) + (h / 2 if k % 2 else 0), np.full(len(np.arange(-.52, .52, h)), y)], 1) for k, y in enumerate(ys)])
    grid += rng.normal(0, h * .10, grid.shape)
    grid = grid[inside(boundary, grid)]
    fixed = np.vstack([boundary, seam_pts])
    grid = grid[cKDTree(fixed).query(grid)[0] > .62 * h]
    pts = np.vstack([fixed, grid]); nf = len(fixed)
    for _ in range(12):  # a few Laplacian relaxation passes over the interior
        tri = triangles(pts, boundary)
        acc = np.zeros_like(pts); deg = np.zeros(len(pts))
        for a, b in ((0, 1), (1, 2), (2, 0)):
            np.add.at(acc, tri[:, a], pts[tri[:, b]]); np.add.at(acc, tri[:, b], pts[tri[:, a]])
            np.add.at(deg, tri[:, a], 1); np.add.at(deg, tri[:, b], 1)
        move = acc / np.maximum(deg, 1)[:, None] - pts
        pts[nf:] += move[nf:] * .5
    return pts, triangles(pts, boundary), boundary, btags


def triangles(pts, boundary):
    tri = Delaunay(pts).simplices
    c = pts[tri].mean(1)
    a, b, d = pts[tri[:, 0]], pts[tri[:, 1]], pts[tri[:, 2]]
    area = .5 * ((b - a)[:, 0] * (d - a)[:, 1] - (b - a)[:, 1] * (d - a)[:, 0])
    tri = tri[inside(boundary, c) & (np.abs(area) > 1e-8)]; area = area[inside(boundary, c) & (np.abs(area) > 1e-8)]
    tri[area < 0] = tri[area < 0][:, [0, 2, 1]]
    return tri


def curve_distance(pts, curve):
    a, b = curve[:-1], curve[1:]
    best = np.full(len(pts), np.inf)
    for p, q in zip(a, b):
        d = q - p; l = max(d @ d, 1e-12)
        t = np.clip(((pts - p) @ d) / l, 0, 1)
        best = np.minimum(best, np.linalg.norm(pts - (p + t[:, None] * d), axis=1))
    return best


def build(h=.0078, seed=3):
    """Both layers welded along the seams. Returns a dict of arrays."""
    rng = np.random.default_rng(seed)
    front = layer(True, h, rng); back = layer(False, h, rng)
    fp, ft, fb, ftags = front; bp, bt, bb, btags = back
    weld_f = {i for i, t in enumerate(ftags)}
    # Weld back boundary points onto matching front boundary points (shared seams have identical samples).
    tree = cKDTree(fp[:len(fb)])
    remap = np.full(len(bp), -1)
    dist, idx = tree.query(bp[:len(bb)])
    for i in range(len(bb)):
        if dist[i] < 1e-6 and (btags[i] == 'weld' or ftags[idx[i]] == 'weld' or btags[i] in ('cuff', 'hem', 'neck')):
            # Only true seam points: cuffs, hem and neck stay open except at their end points.
            on_open = btags[i] in ('cuff', 'hem', 'neck') and ftags[idx[i]] == btags[i]
            if not on_open: remap[i] = idx[i]
    cuff_top, cuff_bottom = sleeve_points()
    ends = [cuff_top, cuff_bottom, (HEM_HALF, HEM_SIDE), (neck_edge(True)[0]), SHOULDER, UNDERARM, (NECK_HALF, 0)]
    for e in ends:
        for p in (np.asarray(e), np.asarray(e) * [-1, 1]):
            i = int(np.argmin(np.linalg.norm(bp[:len(bb)] - p, axis=1))); j = int(np.argmin(np.linalg.norm(fp[:len(fb)] - p, axis=1)))
            if np.linalg.norm(bp[i] - p) < 1e-5 and np.linalg.norm(fp[j] - p) < 1e-5: remap[i] = j
    new = remap < 0
    remap[new] = np.arange(new.sum()) + len(fp)
    flat = np.vstack([fp, bp[new]])
    layer_of = np.concatenate([np.zeros(len(fp), int), np.ones(new.sum(), int)])
    seam = np.zeros(len(flat), bool); seam[remap[:len(bb)][remap[:len(bb)] < len(fp)]] = True
    tri_front = ft                       # faces +z
    tri_back = remap[bt][:, [0, 2, 1]]   # faces -z
    tris = np.vstack([tri_front, tri_back]); tri_layer = np.concatenate([np.zeros(len(tri_front), int), np.ones(len(tri_back), int)])
    return dict(flat=flat, layer=layer_of, seam=seam, tris=tris, tri_layer=tri_layer, h=h)


def atlas_uv(flat, back):
    x = np.where(back, -flat[:, 0], flat[:, 0])
    u = x / ATLAS_W + .5
    v = (flat[:, 1] - Y_LOW) / LAYER_H * .5 + np.where(back, 0, .5)
    return np.stack([u, v], 1)


def bands(flat, back):
    """Construction masks at flat points: distance to each seam and whether a point lies in a rib, hem or cuff band."""
    p = np.abs(flat) * [1, 1]; p[:, 1] = flat[:, 1]
    cuff_top, cuff_bottom = sleeve_points()
    d = np.array([np.cos(SLEEVE_ANGLE), -np.sin(SLEEVE_ANGLE)])
    cuff = -((p - (cuff_top + cuff_bottom) / 2) @ d)      # distance inside the cuff edge
    hem = p[:, 1] - np.interp(p[:, 0], [0, .1, .2, HEM_HALF], [HEM_MID, HEM_MID + .001, HEM_SIDE - .003, HEM_SIDE])
    out = {}
    out['armhole'] = curve_distance(p, armhole())
    out['collar'] = np.where(back, curve_distance(p, neck_seam(False)), curve_distance(p, neck_seam(True)))
    edge = np.where(back, curve_distance(p, neck_edge(False)), curve_distance(p, neck_edge(True)))
    out['neck_edge'] = edge
    seam_f, seam_b = neck_seam(True), neck_seam(False)
    yseam = np.where(back, np.interp(p[:, 0], seam_b[::-1, 0], seam_b[::-1, 1]), np.interp(p[:, 0], seam_f[::-1, 0], seam_f[::-1, 1]))
    out['rib'] = (p[:, 0] <= NECK_HALF + .001) & (p[:, 1] >= yseam - 1e-6)
    out['cuff'] = np.where(p[:, 0] > SHOULDER[0] - .02, cuff, 1.0)
    out['hem'] = np.where(p[:, 0] < HEM_HALF + .005, hem, 1.0)
    out['shoulder'] = curve_distance(p, shoulder_curve())
    return out


if __name__ == '__main__':
    m = build()
    print('verts', len(m['flat']), 'tris', len(m['tris']), 'seam verts', m['seam'].sum())
    e = np.sort(np.vstack([m['tris'][:, [0, 1]], m['tris'][:, [1, 2]], m['tris'][:, [2, 0]]]), 1)
    u, c = np.unique(e, axis=0, return_counts=True)
    print('edges', len(u), 'open boundary edges', (c == 1).sum(), 'non-manifold', (c > 2).sum())
    l = np.linalg.norm(m['flat'][u[:, 0]] - m['flat'][u[:, 1]], axis=1)
    print('edge length mm: min %.2f mean %.2f max %.2f' % (l.min() * 1e3, l.mean() * 1e3, l.max() * 1e3))
