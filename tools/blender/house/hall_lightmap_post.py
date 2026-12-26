"""Denoise and encode the hall lightmap baked by build-hall.py --bake.

    python hall_lightmap_post.py [--range R] [--name architecture]
Reads assets/3d/house/hall/lightmap-raw.npy (float, row 0 = v 0) and writes
apps/storefront/public/media/house/hall/lightmap-<name>-4096.webp and -2048.webp per the contract in plan.json:
stored = sRGB_encode(clamp(L / range, 0, 1)), 8 bit, dithered.  Updates manifest.json with the range.
"""
import os, sys, json, numpy as np, cv2
HERE = os.path.dirname(os.path.abspath(__file__))
REPO = os.path.abspath(os.path.join(HERE, "..", "..", ".."))
SRC = os.path.join(REPO, "assets", "3d", "house", "hall")
PUBLIC = os.path.join(REPO, "apps", "storefront", "public", "media", "house", "hall")
def opt(n, d=None): return sys.argv[sys.argv.index(n) + 1] if n in sys.argv else d
name = opt("--name", "architecture")
L = np.load(os.path.join(SRC, "lightmap-raw.npy")).astype(np.float32)
cov = np.load(os.path.join(SRC, "lightmap-coverage.npy")) > 0
S = L.shape[0]
L = np.nan_to_num(L, nan=0.0, posinf=0.0, neginf=0.0); L = np.maximum(L, 0)
W3 = np.array([0.2126, 0.7152, 0.0722], np.float32)
lum = L @ W3
vals = lum[cov]
rng_ = opt("--range")
if rng_ is None:
    p = float(np.percentile(vals, 99.8))
    rng_ = next(r for r in (1, 1.5, 2, 3, 4, 6, 8, 12, 16, 24, 32, 64) if r >= p * 1.1)
rng_ = float(rng_)
# 1. white specks: a texel far above its neighbourhood median is replaced by the median (two passes)
for _ in range(2):
    med = cv2.medianBlur(L, 5)
    hot = (L @ W3) > 1.6 * (med @ W3) + 0.01 * rng_
    L[hot] = med[hot]
    print("specks replaced: %d" % int(hot.sum()))
# 2. grain: edge-preserving smoothing in a perceptual space; light on architecture is smooth, shadow edges stay
P = np.sqrt(np.clip(L / rng_, 0, 4))
for sc, ss in ((0.05, 2), (0.04, 4), (0.03, 6), (0.02, 9)):
    P = cv2.bilateralFilter(P, d=0, sigmaColor=sc, sigmaSpace=ss * S / 4096 * 1.5)
L = (P ** 2) * rng_
# 3. never a pure black corner
L = np.maximum(L, 0.003 * rng_ * cov[..., None])
def encode(Lf):
    x = np.clip(Lf / rng_, 0, 1)
    s = np.where(x <= 0.0031308, 12.92 * x, 1.055 * np.power(np.maximum(x, 1e-9), 1 / 2.4) - 0.055)
    d = np.random.default_rng(5).uniform(-0.5, 0.5, s.shape).astype(np.float32)
    return np.clip(np.round(s * 255 + d), 0, 255).astype(np.uint8)
def save(Lf, fn):
    img = encode(Lf)[::-1]                       # file row 0 = v 1 (as Blender / glTF textures, flipY = false)
    cv2.imwrite(os.path.join(PUBLIC, fn), cv2.cvtColor(img, cv2.COLOR_RGB2BGR), [cv2.IMWRITE_WEBP_QUALITY, 95])
    return os.path.getsize(os.path.join(PUBLIC, fn))
out = {}
small = cv2.resize(L, (2048, 2048), interpolation=cv2.INTER_AREA) if S != 2048 else L
big = L if S == 4096 else cv2.resize(L, (4096, 4096), interpolation=cv2.INTER_CUBIC)
out["lightmap-%s-4096.webp" % name] = save(big, "lightmap-%s-4096.webp" % name)
out["lightmap-%s-2048.webp" % name] = save(small, "lightmap-%s-2048.webp" % name)
lum = L @ W3; vals = lum[cov]
stats = dict(range=rng_, bakedResolution=S, files=out, clippedFraction=float((vals > rng_).mean()), min=float(vals.min()),
             mean=round(float(vals.mean()), 4), median=round(float(np.median(vals)), 4),
             percentiles={str(p): round(float(np.percentile(vals, p)), 4) for p in (1, 10, 50, 90, 99, 99.9)},
             residualGrain=float(np.median(np.abs(cv2.Laplacian(np.sqrt(np.clip(lum / rng_, 0, 1)).astype(np.float32), cv2.CV_32F))[cov])))
print(json.dumps(stats, indent=1))
json.dump(stats, open(os.path.join(SRC, "lightmap-%s-stats.json" % name), "w"), indent=1)
# publish: light maps are already written; then the GLB; the manifest goes last and never without its range
import shutil
STAGE = os.path.join(SRC, "stage")
mp = os.path.join(STAGE, "manifest.json")
if os.path.exists(mp):
    shutil.copyfile(os.path.join(STAGE, "hall.glb"), os.path.join(PUBLIC, "hall.glb"))
    m = json.load(open(mp))
    m["lightmaps"][name].update(range=rng_, bakedResolution=S, mean=stats["mean"], median=stats["median"])
    m["quality"] = "final" if S >= 4096 else "quick"
    for k, v in m["meshes"].items():
        if v.get("lightmap") == name: v["range"] = rng_
    assert m["lightmaps"][name]["range"] and all(v["range"] for v in m["meshes"].values())
    tmp = os.path.join(PUBLIC, "manifest.json.tmp")
    json.dump(m, open(tmp, "w"), indent=1); os.replace(tmp, os.path.join(PUBLIC, "manifest.json"))
    print("PUBLISHED hall.glb + light maps + manifest, range", rng_)
# light on the walls by height, for the art direction (L: 1.0 = a white surface shows 1.0)
pj = os.path.join(SRC, "patches.json")
if os.path.exists(pj):
    pt = json.load(open(pj)); k = S / pt["atlas"]; bands = {}
    for wn, w in pt["walls"].items():
        x, y, ww, hh = w["rect"]; sc = w["density"] * pt["ppm"] * k
        x0 = (x + pt["pad"]) * k; y0 = (y + pt["pad"]) * k
        row = []
        for yy in range(int(w["h"])):
            a = lum[int(y0 + yy * sc):int(y0 + (yy + 1) * sc), int(x0):int(x0 + w["w"] * sc)]
            row.append(round(float(np.median(a)), 3))
        bands[wn] = row
        print("L by metre of height, %-12s" % wn, row)
    a = pt["walls"]["back_angels"]; x, y, ww, hh = a["rect"]; sc = a["density"] * pt["ppm"] * k
    hb = lum[int((y + pt["pad"]) * k + 5.0 * sc):int((y + pt["pad"]) * k + 6.4 * sc), int((x + pt["pad"]) * k):int((x + pt["pad"]) * k + 8 * sc)]
    print("headline band (ivory back wall, y 5.0-6.4): median L %.3f, max %.3f" % (float(np.median(hb)), float(np.percentile(hb, 99))))
    stats["wallLightByMetre"] = bands; stats["headlineBand"] = dict(median=float(np.median(hb)), p99=float(np.percentile(hb, 99)))
    json.dump(stats, open(os.path.join(SRC, "lightmap-%s-stats.json" % name), "w"), indent=1)
prev = cv2.resize(encode(L)[::-1], (1024, 1024), interpolation=cv2.INTER_AREA)
cv2.imwrite(os.path.join(SRC, "lightmap-%s-preview.png" % name), cv2.cvtColor(prev, cv2.COLOR_RGB2BGR))
