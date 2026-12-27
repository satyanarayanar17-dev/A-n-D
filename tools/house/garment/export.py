"""Pack the draped tee for the browser: two levels of detail, turned hems, topstitching, neck label and
a coarse cage that carries the live cloth simulation.

  python export.py <drape folder> <output folder>

Drapes: {worn,hang-a,hang-b,hang-c}.npz from drape.py, each with an ao-*.npz beside it (see ao.py).
The finished ones are kept in assets/3d/house/garment.
"""
import json, os, sys, gzip
import numpy as np
from scipy.spatial import Delaunay, cKDTree
from pattern import *
from pattern import bezier, mirror
from drape import body_sdf, hanger_sdf

POSES = ['worn', 'hang-a', 'hang-b', 'hang-c']
RANGE = 1.7   # positions are stored in +-0.85 m


def normals(p, t):
    a, b, c = p[t[:, 0]], p[t[:, 1]], p[t[:, 2]]; n = np.zeros_like(p); f = np.cross(b - a, c - a)
    f /= np.maximum(np.linalg.norm(f, axis=1, keepdims=True), 1e-12)
    for i, (u, v, w) in enumerate(((a, b, c), (b, c, a), (c, a, b))):
        e, g = v - u, w - u; ang = np.arccos(np.clip((e * g).sum(1) / np.maximum(np.linalg.norm(e, axis=1) * np.linalg.norm(g, axis=1), 1e-12), -1, 1))
        np.add.at(n, t[:, i], f * ang[:, None])
    return n / np.maximum(np.linalg.norm(n, axis=1, keepdims=True), 1e-12)


class Sheet:
    """A triangulated layer pair in the flat, used to look values up at any flat point."""
    def __init__(s, flat, tris, tri_layer):
        s.flat, s.tris = flat, tris; s.of = []
        for l in (0, 1):
            t = tris[tri_layer == l]; ids = np.unique(t); re = np.full(len(flat), -1); re[ids] = np.arange(len(ids))
            d = Delaunay(flat[ids]); own = {tuple(sorted(x)): k for k, x in enumerate(re[t])}
            ok = np.array([tuple(sorted(x)) in own for x in d.simplices]); cen = flat[ids][d.simplices].mean(1)
            s.of.append((ids, d, ok, cKDTree(cen[ok]), np.flatnonzero(ok)))

    def find(s, pts, layer):
        """Three vertex ids and barycentric weights for each flat point."""
        I = np.zeros((len(pts), 3), int); W = np.zeros((len(pts), 3))
        for l in (0, 1):
            m = np.flatnonzero(layer == l)
            if not len(m): continue
            ids, d, ok, tree, good = s.of[l]; q = pts[m]; k = d.find_simplex(q); bad = (k < 0) | ~ok[np.maximum(k, 0)]
            if bad.any():  # just outside a curved edge: extend the nearest triangle
                _, near = tree.query(q[bad], k=6); cand = good[near]; best = np.full(bad.sum(), -1e9); pick = cand[:, 0].copy()
                for c in range(cand.shape[1]):
                    T = d.transform[cand[:, c]]; b = np.einsum('nij,nj->ni', T[:, :2], q[bad] - T[:, 2]); mn = np.minimum(b.min(1), 1 - b.sum(1)); better = mn > best
                    best[better] = mn[better]; pick[better] = cand[better, c]
                k[bad] = pick
            T = d.transform[k]; b = np.einsum('nij,nj->ni', T[:, :2], q - T[:, 2]); w = np.concatenate([b, 1 - b.sum(1, keepdims=True)], 1)
            I[m] = ids[d.simplices[k]]; W[m] = w
        return I, W


mix = lambda v, I, W: (v[I] * (W[..., None] if v.ndim > 1 else W)).sum(1)
unit = lambda v: v / np.maximum(np.linalg.norm(v, axis=-1, keepdims=True), 1e-12)


def morton(p):
    q = np.clip((p - p.min(0)) / np.ptp(p, axis=0).max() * 1023, 0, 1023).astype(np.int64); c = np.zeros(len(p), np.int64)
    for b in range(10): c |= ((q[:, 0] >> b) & 1) << (2 * b) | ((q[:, 1] >> b) & 1) << (2 * b + 1)
    return c


def open_edges():
    """Every free edge as a flat polyline with its inward direction and the depth of its turned hem."""
    top, bottom = sleeve_points(); d = np.array([np.cos(SLEEVE_ANGLE), -np.sin(SLEEVE_ANGLE)]); out = []
    for layer in (0, 1):
        e = neck_edge(layer == 0); full = np.vstack([e, mirror(e[::-1])[1:]])
        out.append(('neck', layer, full, RIB - .002))
        hem = bezier((HEM_HALF, HEM_SIDE), (.2, HEM_SIDE - .003), (.1, HEM_MID), (0, HEM_MID)); out.append(('hem', layer, np.vstack([hem, mirror(hem[::-1])[1:]]), .024))
        for sgn in (1, -1): out.append(('cuff', layer, np.array([top, bottom]) * [sgn, 1], .024))
    return out


def inward(line, kind):
    t = unit(np.gradient(line, axis=0)); n = np.stack([-t[:, 1], t[:, 0]], 1)
    mid = {'neck': (0, NECK_FRONT - .05), 'hem': (0, -.4)}.get(kind, (np.sign(line[0, 0]) * .2, -.2))
    s = np.sign(((np.array(mid) - line) * n).sum(1)); s = np.sign(np.median(s)) if kind != 'neck' else s
    return n * (s[:, None] if np.ndim(s) else s)


def strips(h):
    """Rows of flat points for the turned edges: (flat, layer, sink along the normal, reach past the edge), triangles."""
    F, L, sink, past, tri = [], [], [], [], []; base = 0
    for kind, layer, line, depth in open_edges():
        q = polyline(line, h); n = inward(q, kind)
        if kind == 'neck': n = unit(np.stack([-q[:, 0] * .55 / NECK_HALF, np.where(True, -1, 0) * np.ones(len(q))], 1)); 
        rows = [(0, 0, 0), (0, .0008, .0007), (0, .0017, 0), (depth * .5, .0015, 0), (depth, .0014, 0), (depth + .0006, .0002, 0)]
        m = len(q)
        for inn, sk, pa in rows: F.append(q + n * inn); L.append(np.full(m, layer)); sink.append(np.full(m, sk)); past.append(np.full(m, pa) if pa else np.zeros(m))
        for r in range(len(rows) - 1):
            for i in range(m - 1):
                a, b, c, d = base + r * m + i, base + r * m + i + 1, base + (r + 1) * m + i, base + (r + 1) * m + i + 1; tri += [(a, c, b), (b, c, d)]
        base += m * len(rows)
    return np.vstack(F), np.concatenate(L), np.concatenate(sink), np.concatenate(past), np.array(tri)


def offset_curve(c, k):
    t = unit(np.gradient(c, axis=0)); return c + np.stack([-t[:, 1], t[:, 0]], 1) * k


def stitch_lines():
    top, bottom = sleeve_points(); d = np.array([np.cos(SLEEVE_ANGLE), -np.sin(SLEEVE_ANGLE)]); out = []
    for layer in (0, 1):
        hem = bezier((HEM_HALF, HEM_SIDE), (.2, HEM_SIDE - .003), (.1, HEM_MID), (0, HEM_MID)); hem = np.vstack([hem, mirror(hem[::-1])[1:]])
        for at in (.0180, .0232): out.append((layer, hem * [.998, 1] + [0, at]))
        for sgn in (1, -1):
            for at in (.0180, .0232): out.append((layer, (np.array([top, bottom]) - d * at) * [sgn, 1]))
            arm = armhole()
            for at in (.0024, .0074):
                c = offset_curve(arm, -at); c = c if c[:, 0].mean() < arm[:, 0].mean() else offset_curve(arm, at); out.append((layer, c * [sgn, 1]))
        neck = neck_seam(layer == 0); neck = np.vstack([neck, mirror(neck[::-1])[1:]])
        for at in (.0026, .0076):
            c = offset_curve(neck, at); c = c if c[:, 1].mean() < neck[:, 1].mean() else offset_curve(neck, -at); out.append((layer, c))
    return out


def ribbons(step=.0045, half=.0015):
    F, L, UV, tri = [], [], [], []; base = 0
    for layer, line in stitch_lines():
        q = polyline(line, step); t = unit(np.gradient(q, axis=0)); n = np.stack([-t[:, 1], t[:, 0]], 1); s = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(q, axis=0), axis=1))]) / .024
        m = len(q); F += [q - n * half, q + n * half]; L += [np.full(2 * m, layer)]; UV += [np.stack([s, np.zeros(m)], 1), np.stack([s, np.ones(m)], 1)]
        for i in range(m - 1): a, b, c, d = base + i, base + i + 1, base + m + i, base + m + i + 1; tri += [(a, b, c), (b, d, c)] if layer == 0 else [(a, c, b), (b, c, d)]
        base += 2 * m
    return np.vstack(F), np.concatenate(L), np.vstack(UV), np.array(tri)


def label(w=.046, h=.030, nx=8, ny=5):
    """Woven neck label, sewn inside the back just under the collar seam. Seen from the front through the neck."""
    x, y = np.meshgrid(np.linspace(-w / 2, w / 2, nx), np.linspace(0, -h, ny)); F = np.stack([x.ravel(), y.ravel() + NECK_BACK - .003], 1)
    uv = np.stack([(x.ravel() / w + .5), (y.ravel() / h + 1)], 1); tri = []
    for j in range(ny - 1):
        for i in range(nx - 1): a = j * nx + i; tri += [(a, a + nx, a + 1), (a + 1, a + nx, a + nx + 1)]
    return F, np.ones(len(F), int), uv, np.array(tri)


class Pack:
    def __init__(s): s.blob = bytearray(); s.head = {}
    def add(s, name, a, delta=True):
        a = np.ascontiguousarray(a); n = 1 if a.ndim == 1 else a.shape[1]; flat = a.reshape(-1, n)
        if delta:
            wide = flat.astype(np.int64); wide[1:] = wide[1:] - wide[:-1].copy(); flat = wide.astype(a.dtype)
        raw = np.frombuffer(np.ascontiguousarray(flat.T).tobytes(), np.uint8).reshape(-1, a.dtype.itemsize).T.tobytes()  # components, then byte planes
        s.head[name] = dict(type=a.dtype.name, n=n, count=len(flat), at=len(s.blob), delta=delta); s.blob += raw
    def save(s, path, extra):
        head = json.dumps(dict(arrays=s.head, **extra), separators=(',', ':')).encode(); head += b' ' * (-len(head) % 4)
        data = np.uint32(len(head)).tobytes() + head + bytes(s.blob)
        with open(path, 'wb') as f: f.write(gzip.compress(data, 9, mtime=0))
        print(os.path.basename(path), 'raw %.2f MB, sent %.2f MB' % (len(data) / 1e6, os.path.getsize(path) / 1e6))


def q16(p):
    assert np.abs(p).max() < RANGE / 2, 'position outside the packed range'
    return np.round(p / RANGE * 65534).astype(np.int16)


n16 = lambda n: np.clip(np.round(n * 32767), -32767, 32767).astype(np.int16)
u8 = lambda x: np.clip(np.round(x * 255), 0, 255).astype(np.uint8)


def main(src, out):
    os.makedirs(out, exist_ok=True)
    fine = [np.load(f'{src}/{n}.npz') for n in POSES]; ao = [np.load(f'{src}/ao-{n}.npz') for n in POSES]
    flat, tris, tl, layer = fine[0]['flat'], fine[0]['tris'], fine[0]['tri_layer'], fine[0]['layer']
    for f in fine: assert len(f['flat']) == len(flat)
    P = [f['p'].astype(float) for f in fine]; N = [normals(p, tris) for p in P]
    sheet = Sheet(flat, tris, tl)
    # The cage for the live cloth.
    cage = build(.046, seed=2); cf, cl = cage['flat'], cage['layer']; csheet = Sheet(cf, cage['tris'], cage['tri_layer'])
    I, W = sheet.find(cf, cl); cp = [mix(p, I, W) for p in P]
    print('cage', len(cf), 'vertices', len(cage['tris']), 'triangles; fine', len(flat), len(tris))

    def bind(f, l):
        I, W = csheet.find(f, l); W = np.clip(W, -1.5, 1.9); return I.astype(np.uint16), np.round(W * 16384).astype(np.int16)

    def level(name, h):
        pack = Pack(); mesh = dict(flat=flat, layer=layer, tris=tris, tri_layer=tl) if h is None else build(h)
        f, l, t = mesh['flat'], mesh['layer'], mesh['tris']
        order = np.lexsort((morton(f), l)); re = np.empty(len(f), int); re[order] = np.arange(len(f)); f, l, t = f[order], l[order], re[t]
        sf, sl, sink, past, st = strips(.0062 if h is None else .012)
        F, L = np.vstack([f, sf]), np.concatenate([l, sl]); T = np.vstack([t, st + len(f)]); T = T[np.lexsort((T.max(1), T.min(1) // 24))]
        T0 = t[np.argsort(t.min(1), kind='stable')]; T = np.vstack([T0, st + len(f)])
        flag = np.concatenate([np.zeros(len(f)), np.ones(len(sf))]); I, W = sheet.find(F, L)
        # Atlas side: a welded vertex belongs to the front layer, so corners on the back sheet need their own copy.
        side = np.concatenate([mesh['tri_layer'][np.argsort(t.min(1), kind='stable')], sl[st[:, 0]]]); need = {}
        T2 = T.copy(); extra = []
        for k in np.flatnonzero(side == 1):
            for c in range(3):
                v = T[k, c]
                if L[v] == 0:
                    if v not in need: need[v] = len(F) + len(extra); extra.append(v)
                    T2[k, c] = need[v]
        extra = np.array(extra, int); allv = np.concatenate([np.arange(len(F)), extra]); T = T2
        back = np.concatenate([L == 1, np.ones(len(extra), bool)]); F, I, W, flag = F[allv], I[allv], W[allv], flag[allv]
        sk = np.concatenate([np.zeros(len(f)), sink])[allv]; pa = np.concatenate([np.zeros(len(f)), past])[allv]; L_ = L[allv]
        uv = atlas_uv(F, back); pack.add('uv', np.round(np.clip(uv, 0, 1) * 65535).astype(np.uint16)); pack.add('flag', u8(flag))
        bi, bw = bind(F, L_); pack.add('bindIndex', bi); pack.add('bindWeight', bw)
        for k, pose in enumerate(POSES):
            p = mix(P[k], I, W); n = unit(mix(N[k], I, W)); a, b = mix(ao[k]['outer'], I, W), mix(ao[k]['inner'], I, W)
            if len(sf):
                s = np.flatnonzero(flag > .5); edge = F[s]; g = np.array([[.004, 0], [0, .004]])
                gx = [mix(P[k], *sheet.find(F[s] + d, L_[s])) for d in g]  # local cloth directions
                nn = n[s].copy(); du, dv = gx[0] - p[s], gx[1] - p[s]
                kinds = np.where(np.abs(F[s, 0]) > SHOULDER[0] + .01, 2, np.where(F[s, 1] > -.2, 0, 1))
                top, bottom = sleeve_points(); d = np.array([np.cos(SLEEVE_ANGLE), -np.sin(SLEEVE_ANGLE)])
                dirn = np.zeros((len(s), 2)); dirn[kinds == 2] = np.stack([np.sign(F[s][kinds == 2, 0]) * d[0], np.full((kinds == 2).sum(), d[1])], 1); dirn[kinds == 1] = [0, -1]
                ne = F[s][kinds == 0]; dirn[kinds == 0] = unit(np.stack([-ne[:, 0] * .55 / NECK_HALF * -1, np.ones(len(ne))], 1)) * [-1, 1]
                outw = unit(du * dirn[:, :1] + dv * dirn[:, 1:]); p[s] += outw * pa[s][:, None] - nn * sk[s][:, None]
                rim = np.where(sk[s] < 1e-6, 1., np.where(pa[s] > 0, .15, -1.)); n[s] = unit(nn * rim[:, None] + outw * np.where(pa[s] > 0, 1., np.where(sk[s] < 1e-6, .35, .05))[:, None])
                a[s] = np.where(pa[s] > 0, a[s], np.where(sk[s] < 1e-6, a[s], b[s]))
            if k == 0:   # an edge can run either way round, so make every triangle of a turned hem face where its normals point
                A, B, C = T.T; wrong = ((np.cross(p[B] - p[A], p[C] - p[A]) * (n[A] + n[B] + n[C])).sum(1) < 0) & (np.arange(len(T)) >= len(t)); T[wrong] = T[wrong][:, [0, 2, 1]]
                pack.add('index', T.astype(np.uint32) if len(F) > 65535 else T.astype(np.uint16)); print('turned triangles re-faced', int(wrong.sum()), 'of', len(T) - len(t))
            pack.add(f'{pose}/position', q16(p)); pack.add(f'{pose}/normal', n16(n)); pack.add(f'{pose}/ao', np.stack([u8(a), u8(b)], 1))
        info = dict(vertices=len(F), triangles=len(T))
        if h is None:
            for part, (sf_, sl_, suv, stri), lift in (('stitch', ribbons(), .00042), ('label', label(), -.0016)):
                I2, W2 = sheet.find(sf_, sl_); pack.add(f'{part}/uv', np.round(suv * (256 if part == 'stitch' else 65535)).astype(np.uint16)); pack.add(f'{part}/atlas', np.round(np.clip(atlas_uv(sf_, sl_ == 1), 0, 1) * 65535).astype(np.uint16))
                bi, bw = bind(sf_, sl_); pack.add(f'{part}/bindIndex', bi); pack.add(f'{part}/bindWeight', bw); pack.add(f'{part}/index', stri.astype(np.uint16))
                for k, pose in enumerate(POSES):
                    n = unit(mix(N[k], I2, W2)); pack.add(f'{part}/{pose}/position', q16(mix(P[k], I2, W2) + n * lift)); pack.add(f'{part}/{pose}/normal', n16(n * (1 if part == 'stitch' else -1)))
                    pack.add(f'{part}/{pose}/ao', u8(mix(ao[k]['outer' if part == 'stitch' else 'inner'], I2, W2)))
                info[part] = len(stri)
        print(name, info); pack.save(f'{out}/tee-{name}.bin', dict(range=RANGE, poses=POSES, **info))

    level('fine', None); level('light', .0118)
    pack = Pack(); pack.add('index', cage['tris'].astype(np.uint16)); pack.add('flat', q16(cf * .5)); pack.add('layer', u8(cl))
    for k, pose in enumerate(POSES):
        tilt = float(fine[k]['tilt']); p = cp[k]
        d = np.array([body_sdf(*v, .99, .99, tilt) if pose == 'worn' else hanger_sdf(*v, 0., 0., tilt) for v in p])
        n = mix(N[k], I, W); pack.add(f'{pose}/position', q16(p)); pack.add(f'{pose}/normal', n16(unit(n))); pack.add(f'{pose}/contact', u8(np.exp(-np.maximum(d - .004, 0) / .012)))
        print(pose, 'cage contacts', int((d < .008).sum()), 'bounds', P[k].min(0).round(3), P[k].max(0).round(3))
    pack.save(f'{out}/tee-cage.bin', dict(range=RANGE, poses=POSES, vertices=len(cf), triangles=len(cage['tris'])))


if __name__ == '__main__':
    main(*sys.argv[1:3])
