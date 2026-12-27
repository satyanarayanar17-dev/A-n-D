"""Drape the flat pattern: small-step XPBD cloth with isometric bending, friction and self-collision.

  python drape.py worn|hang [--seed N] [--out file.npz]

`worn`: the tee on an invisible body, arms relaxed. `hang`: on a hanger.
Heavy combed-cotton jersey, about 240 g/m2. Metres, kilograms, seconds.
"""
import argparse, time
import numpy as np
import numba as nb
from numba import njit, prange
from pattern import (build, bands, curve_distance, sleeve_points, shoulder_curve, SHOULDER, UNDERARM, HEM_HALF, HEM_SIDE, HEM_BAND, CUFF_BAND)

F = np.float64


@njit(cache=True, fastmath=True)
def smin(a, b, k):
    h = max(k - abs(a - b), 0.) / k
    return min(a, b) - h * h * k * .25


@njit(cache=True, fastmath=True)
def cone(px, py, pz, ax, ay, az, bx, by, bz, ra, rb):
    vx, vy, vz = bx - ax, by - ay, bz - az
    wx, wy, wz = px - ax, py - ay, pz - az
    t = (wx * vx + wy * vy + wz * vz) / (vx * vx + vy * vy + vz * vz)
    t = 0. if t < 0. else (1. if t > 1. else t)
    dx, dy, dz = wx - vx * t, wy - vy * t, wz - vz * t
    return np.sqrt(dx * dx + dy * dy + dz * dz) - (ra + (rb - ra) * t)


@njit(cache=True, fastmath=True)
def ellipsoid(px, py, pz, cx, cy, cz, rx, ry, rz):
    x, y, z = px - cx, py - cy, pz - cz
    k0 = np.sqrt((x / rx) ** 2 + (y / ry) ** 2 + (z / rz) ** 2)
    k1 = np.sqrt((x / rx ** 2) ** 2 + (y / ry ** 2) ** 2 + (z / rz ** 2) ** 2)
    return k0 * (k0 - 1.) / max(k1, 1e-9)


@njit(cache=True, fastmath=True)
def body_sdf(x, y, z, al, ar, tilt):
    # A relaxed, slightly asymmetric stance: the shoulders tilt a little.
    y = y - tilt * x
    d = cone(x, y, z, 0., -.04, -.014, 0., .13, .022, .064, .056)                       # neck
    for s, ang in ((1., al), (-1., ar)):
        jx, jy, jz = s * .176, -.100, -.008
        d = smin(d, cone(x, y, z, s * .04, -.054, -.016, jx, jy, jz, .052, .055), .05)  # shoulder line
        ex, ey, ez = jx + s * np.cos(ang) * .29, jy - np.sin(ang) * .29, jz + .035
        d = smin(d, cone(x, y, z, jx, jy, jz, ex, ey, ez, .055, .043), .035)            # upper arm
        d = smin(d, ellipsoid(x, y, z, s * .072, -.205, .058, .088, .078, .070), .05)   # chest
    d = smin(d, ellipsoid(x, y, z, 0., -.235, .008, .172, .215, .118), .05)
    d = smin(d, ellipsoid(x, y, z, 0., -.200, -.034, .150, .165, .094), .05)
    d = smin(d, ellipsoid(x, y, z, 0., -.470, .004, .182, .215, .108), .08)
    d = smin(d, ellipsoid(x, y, z, 0., -.715, .002, .226, .200, .116), .09)
    return d


@njit(cache=True, fastmath=True)
def hanger_sdf(x, y, z, al, ar, tilt):
    # Contoured wooden hanger: two arms, wider and flatter at the ends, bent slightly forward.
    y = y - tilt * x
    d = 1e9
    for s in (1., -1.):
        d = min(d, cone(x, y, z * .82, s * .012, -.020, 0., s * .120, -.040, .004, .010, .012))
        d = min(d, cone(x, y, z * .70, s * .120, -.040, .003, s * .214, -.083, .012, .012, .015))
    return d


@njit(cache=True, parallel=True, fastmath=True)
def collide(p, q, kind, al, ar, tilt, gap, mu):
    e = 1e-4
    n = len(p)
    for i in prange(n):
        x, y, z = p[i, 0], p[i, 1], p[i, 2]
        d = (body_sdf(x, y, z, al, ar, tilt) if kind == 0 else hanger_sdf(x, y, z, al, ar, tilt)) - gap
        if d >= 0.: continue
        if kind == 0:
            gx = body_sdf(x + e, y, z, al, ar, tilt) - body_sdf(x - e, y, z, al, ar, tilt)
            gy = body_sdf(x, y + e, z, al, ar, tilt) - body_sdf(x, y - e, z, al, ar, tilt)
            gz = body_sdf(x, y, z + e, al, ar, tilt) - body_sdf(x, y, z - e, al, ar, tilt)
        else:
            gx = hanger_sdf(x + e, y, z, al, ar, tilt) - hanger_sdf(x - e, y, z, al, ar, tilt)
            gy = hanger_sdf(x, y + e, z, al, ar, tilt) - hanger_sdf(x, y - e, z, al, ar, tilt)
            gz = hanger_sdf(x, y, z + e, al, ar, tilt) - hanger_sdf(x, y, z - e, al, ar, tilt)
        l = np.sqrt(gx * gx + gy * gy + gz * gz)
        if l < 1e-9: continue
        gx, gy, gz = gx / l, gy / l, gz / l
        p[i, 0] -= d * gx; p[i, 1] -= d * gy; p[i, 2] -= d * gz
        # Coulomb friction against the resting surface.
        tx, ty, tz = p[i, 0] - q[i, 0], p[i, 1] - q[i, 1], p[i, 2] - q[i, 2]
        c = tx * gx + ty * gy + tz * gz
        tx, ty, tz = tx - c * gx, ty - c * gy, tz - c * gz
        t = np.sqrt(tx * tx + ty * ty + tz * tz)
        if t > 1e-12:
            k = min(1., mu * (-d) / t)
            p[i, 0] -= k * tx; p[i, 1] -= k * ty; p[i, 2] -= k * tz


@njit(cache=True, fastmath=True)
def solve_edges(p, w, edges, rest, alpha):
    for k in range(len(edges)):
        i, j = edges[k, 0], edges[k, 1]
        dx, dy, dz = p[i, 0] - p[j, 0], p[i, 1] - p[j, 1], p[i, 2] - p[j, 2]
        l = np.sqrt(dx * dx + dy * dy + dz * dz)
        if l < 1e-9: continue
        c = l - rest[k]
        # Knits resist extension and buckle easily in compression.
        a = alpha[k] if c > 0 else alpha[k] * 3.
        s = -c / (w[i] + w[j] + a) / l
        p[i, 0] += w[i] * s * dx; p[i, 1] += w[i] * s * dy; p[i, 2] += w[i] * s * dz
        p[j, 0] -= w[j] * s * dx; p[j, 1] -= w[j] * s * dy; p[j, 2] -= w[j] * s * dz


@njit(cache=True, fastmath=True)
def solve_bending(p, w, quads, K, alpha):
    for h in range(len(quads)):
        cx = cy = cz = 0.; den = alpha[h]
        for m in range(4):
            i = quads[h, m]; k = K[h, m]
            cx += k * p[i, 0]; cy += k * p[i, 1]; cz += k * p[i, 2]
            den += w[i] * k * k
        for m in range(4):
            i = quads[h, m]; s = -w[i] * K[h, m] / den
            p[i, 0] += s * cx; p[i, 1] += s * cy; p[i, 2] += s * cz


@njit(cache=True, fastmath=True)
def self_collide(p, q, flat, layer, seam_dist, r, mu):
    n = len(p); cell = r * 1.01
    lo0, lo1, lo2 = p[:, 0].min(), p[:, 1].min(), p[:, 2].min()
    nx = int((p[:, 0].max() - lo0) / cell) + 3; ny = int((p[:, 1].max() - lo1) / cell) + 3; nz = int((p[:, 2].max() - lo2) / cell) + 3
    ids = np.empty(n, np.int64)
    for i in range(n): ids[i] = (int((p[i, 0] - lo0) / cell) + 1) + nx * ((int((p[i, 1] - lo1) / cell) + 1) + ny * (int((p[i, 2] - lo2) / cell) + 1))
    order = np.argsort(ids); sid = ids[order]
    # First index of each occupied cell through binary search on the sorted ids.
    hits = 0
    for a in range(n):
        i = order[a]; ci = ids[i]
        for dz in (-1, 0, 1):
            for dy in (-1, 0, 1):
                c0 = ci + nx * (dy + ny * dz) - 1
                b = np.searchsorted(sid, c0)
                while b < n and sid[b] <= c0 + 2:
                    j = order[b]; b += 1
                    if j <= i: continue
                    dx, dyy, dzz = p[i, 0] - p[j, 0], p[i, 1] - p[j, 1], p[i, 2] - p[j, 2]
                    d2 = dx * dx + dyy * dyy + dzz * dzz
                    if d2 >= r * r or d2 < 1e-16: continue
                    if layer[i] == layer[j]:
                        fx, fy = flat[i, 0] - flat[j, 0], flat[i, 1] - flat[j, 1]
                        if fx * fx + fy * fy < 9. * r * r: continue
                    elif seam_dist[i] + seam_dist[j] < 3. * r: continue
                    d = np.sqrt(d2); s = .5 * (r - d) / d
                    p[i, 0] += s * dx; p[i, 1] += s * dyy; p[i, 2] += s * dzz
                    p[j, 0] -= s * dx; p[j, 1] -= s * dyy; p[j, 2] -= s * dzz
                    # Cloth-on-cloth friction: average the tangential motion a little.
                    for c in range(3):
                        v = (p[i, c] - q[i, c]) - (p[j, c] - q[j, c])
                        p[i, c] -= .25 * mu * v; p[j, c] += .25 * mu * v
                    hits += 1
    return hits


@njit(cache=True, fastmath=True)
def predict(p, v, q, g, dt, damp, wind):
    for i in range(len(p)):
        for c in range(3): q[i, c] = p[i, c]
        v[i, 1] -= g * dt
        for c in range(3):
            v[i, c] = (v[i, c] + wind[c] * dt) * damp
            p[i, c] += v[i, c] * dt


@njit(cache=True, fastmath=True)
def velocities(p, v, q, dt, vmax):
    for i in range(len(p)):
        s = 0.
        for c in range(3):
            v[i, c] = (p[i, c] - q[i, c]) / dt; s += v[i, c] * v[i, c]
        s = np.sqrt(s)
        if s > vmax:
            for c in range(3): v[i, c] *= vmax / s


def topology(m):
    tris, flat = m['tris'], m['flat']
    sides = {}
    for t, (a, b, c) in enumerate(tris):
        for i, j, k in ((a, b, c), (b, c, a), (c, a, b)):
            sides.setdefault((min(i, j), max(i, j)), []).append((k, t))
    edges = np.array(list(sides), dtype=np.int64)
    quads, areas, lay = [], [], []
    for (i, j), s in sides.items():
        if len(s) == 2:
            quads.append((i, j, s[0][0], s[1][0]))
    quads = np.array(quads, dtype=np.int64)
    x = np.concatenate([flat, np.zeros((len(flat), 1))], 1)
    e0 = x[quads[:, 1]] - x[quads[:, 0]]; e1 = x[quads[:, 2]] - x[quads[:, 0]]; e2 = x[quads[:, 3]] - x[quads[:, 0]]
    e3 = x[quads[:, 2]] - x[quads[:, 1]]; e4 = x[quads[:, 3]] - x[quads[:, 1]]
    cot = lambda a, b: (a * b).sum(1) / np.maximum(np.linalg.norm(np.cross(a, b), axis=1), 1e-9)
    c01, c02, c03, c04 = cot(e0, e1), cot(e0, e2), cot(-e0, e3), cot(-e0, e4)
    K = np.stack([c03 + c04, c01 + c02, -c01 - c03, -c02 - c04], 1)
    area = .5 * (np.linalg.norm(np.cross(e0, e1), axis=1) + np.linalg.norm(np.cross(e0, e2), axis=1))
    return edges, quads, K, area


def simulate(kind, seed=1, h=.0078, frames=130, sub=46, verbose=True, bend=7.5e-6, start=None):
    m = build(h)
    flat, layer = m['flat'], m['layer']
    edges, quads, K, area = topology(m)
    rng = np.random.default_rng(seed)
    order = rng.permutation(len(edges)); edges = edges[order]
    order = rng.permutation(len(quads)); quads, K, area = quads[order], K[order], area[order]
    rest = np.linalg.norm(flat[edges[:, 0]] - flat[edges[:, 1]], axis=1)
    # Vertex mass from the flat area.
    tri = m['tris']; a, b, c = flat[tri[:, 0]], flat[tri[:, 1]], flat[tri[:, 2]]
    ta = .5 * np.abs((b - a)[:, 0] * (c - a)[:, 1] - (b - a)[:, 1] * (c - a)[:, 0])
    va = np.zeros(len(flat))
    for k in range(3): np.add.at(va, tri[:, k], ta / 3)
    info = bands(flat, layer == 1)
    thick = np.ones(len(flat))
    hemmed = (info['hem'] < .024) | (info['cuff'] < .024)
    thick[hemmed] = 1.9; thick[info['rib']] = 1.8
    w = 1 / (va * .24 * thick)
    stiff = np.ones(len(flat)); stiff[hemmed] = 5; stiff[info['rib']] = 9
    for name, k in (('armhole', 3.), ('shoulder', 4.), ('collar', 6.)): stiff[info[name] < .006] = np.maximum(stiff[info[name] < .006], k)
    B = bend * stiff[quads].mean(1)
    k_edge = 420. * np.sqrt(stiff[edges].mean(1))
    # Rib knit is sewn on under tension, so the free edge pulls in and stands up.
    ribby = info['rib'][edges[:, 0]] & info['rib'][edges[:, 1]]
    rest[ribby] *= .93
    # Washed cotton thread shrinks more than the knit, so every stitched line gathers the cloth a little.
    i, j = edges[:, 0], edges[:, 1]
    for name, at, amount in (('armhole', 0., .055), ('shoulder', 0., .03), ('hem', HEM_BAND, .045), ('cuff', CUFF_BAND, .05), ('hem', .001, .02), ('cuff', .001, .02)):
        near = np.abs(info[name] - at) < h * .55
        rest[near[i] & near[j] & ~ribby] *= 1 - amount
    top, bottom = sleeve_points(); absflat = np.abs(flat) * [1, 0] + flat * [0, 1]
    seam_dist = curve_distance(absflat, shoulder_curve())
    for line in ([SHOULDER, top], [bottom, UNDERARM], [UNDERARM, (HEM_HALF, HEM_SIDE)]): seam_dist = np.minimum(seam_dist, curve_distance(absflat, np.array(line)))
    side = np.where(layer == 0, 1., -1.); side[m['seam']] = 0
    x, y = flat[:, 0], flat[:, 1]
    if kind == 'worn':
        ax = np.abs(x); X = np.where(ax < .30, ax * .80, .24 + (ax - .30))
        depth = .150 * np.sqrt(np.clip(1 - (ax / .305) ** 2, 0, 1)) * np.clip((.0 - y + .06) / .10, 0, 1)
        sleeve = np.minimum(.078, 1.05 * np.sqrt(np.maximum(seam_dist, 0) * .108))
        z = np.where(ax < .285, np.maximum(depth, 0), sleeve)
        z = np.minimum(z, 1.25 * np.sqrt(np.maximum(seam_dist, 0) * .2))
        p = np.stack([np.sign(x) * X, y + .012, side * z], 1)
        ang0, ang1 = np.radians(34), np.radians(57)
        gap, mu, tilt = .0035, .32, .018 * (1 if seed % 2 else -1)
        kindn = 0
    else:
        z = .026 * np.clip(seam_dist / .03, 0, 1) ** .6
        p = np.stack([x, y + .006, side * z], 1)
        ang0 = ang1 = 0.; gap, mu, tilt, kindn = .0028, .55, .012 * (1 if seed % 2 else -1), 1
    if start is not None: p = start.copy()
    p = p.astype(F) + rng.normal(0, 2e-4, p.shape); v = np.zeros_like(p); q = p.copy()
    dt = 1 / 60 / sub
    ae = 1 / k_edge / dt ** 2; ab = area / (3 * B) / dt ** 2
    r = h * .72
    began = time.time()
    phase = rng.uniform(0, 6.28, 4)
    for f in range(frames):
        t = f / frames
        relax = f < (14 if kind == 'worn' else 4) and start is None
        g = 0. if relax else 9.81
        move = np.clip((f - 16) / 44, 0, 1); move = move * move * (3 - 2 * move)
        al = ang0 + (ang1 - ang0) * move + .035 * np.sin(phase[0]); ar = ang0 + (ang1 - ang0) * move + .035 * np.sin(phase[1])
        damp = .90 if relax else (.9992 if t < .62 else .9965 if t < .85 else .985)
        # A breath of air while it settles gives every drape its own folds.
        gust = 0. if relax or t > .6 else 1.
        wind = np.array([1.3 * np.sin(f * .11 + phase[2]), 0., 1.6 * np.sin(f * .083 + phase[3])]) * gust
        for s in range(sub):
            predict(p, v, q, g, dt, damp, wind)
            solve_edges(p, w, edges, rest, ae)
            solve_bending(p, w, quads, K, ab)
            if s % 3 == 0: hits = self_collide(p, q, flat, layer, seam_dist, r, .3)
            collide(p, q, kindn, al, ar, tilt, gap, mu)
            velocities(p, v, q, dt, 3.)
        if verbose and (f % 20 == 0 or f == frames - 1):
            l = np.linalg.norm(p[edges[:, 0]] - p[edges[:, 1]], axis=1) / rest - 1
            print(f'{kind} f{f:3d} {time.time() - began:6.1f}s speed {np.linalg.norm(v, axis=1).mean() * 1e3:7.2f} mm/s stretch mean {l.mean() * 100:+.2f}% p99 {np.percentile(l, 99) * 100:.1f}% hits {hits}', flush=True)
    return m, p, dict(tilt=tilt, arms=(al, ar))


if __name__ == '__main__':
    ap = argparse.ArgumentParser()
    ap.add_argument('kind', choices=['worn', 'hang']); ap.add_argument('--seed', type=int, default=1)
    ap.add_argument('--h', type=float, default=.0078); ap.add_argument('--frames', type=int, default=130); ap.add_argument('--sub', type=int, default=46)
    ap.add_argument('--out', required=True)
    a = ap.parse_args()
    m, p, extra = simulate(a.kind, a.seed, a.h, a.frames, a.sub)
    np.savez_compressed(a.out, p=p.astype(np.float32), **{k: v for k, v in m.items()}, tilt=extra['tilt'])
    print('bounds', p.min(0).round(3), p.max(0).round(3))
