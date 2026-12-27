"""The grain of enzyme-washed cotton, taken from the approved pictures.

A plain stretch of a shirt's back is freed from folds and light, so that only the mottled dye is left, and
made to repeat without a seam. The browser lays it over every shirt (public/media/house/garment/wash.webp).

  python wash.py <folder with the enlarged pictures, see upscale.py> <output file> [name of a back]
"""
import sys, glob, os
import numpy as np, cv2

SPAN, LAP = 1024, 220      # the finished tile and the overlap that is cut open to close it, in enlarged pixels (0.28 mm)


def light(path):
    im = cv2.imread(path).astype(np.float32) / 255
    return np.log(np.maximum(im @ np.array([.0722, .7152, .2126], np.float32), .004))


def grain(l, k=4):
    """What is left when everything broader than a finger is taken away."""
    return l - cv2.GaussianBlur(l, (0, 0), 6 * k)


def best(l, size, k=4):
    """The calmest square below the print: no crease, no edge, no lettering."""
    s = cv2.resize(l, None, fx=1 / k, fy=1 / k, interpolation=cv2.INTER_AREA); g = grain(s, 1); soft = np.abs(cv2.GaussianBlur(g, (0, 0), 3)); n = size // k; top = None
    for y in range(int(.36 * s.shape[0]), int(.86 * s.shape[0]) - n, 6):
        for x in range(int(.24 * s.shape[1]), int(.76 * s.shape[1]) - n, 6):
            v = np.percentile(soft[y:y + n, x:x + n], 99.7)
            if top is None or v < top[0]: top = (v, y * k, x * k, g[y:y + n, x:x + n].std())
    return top


def cut(cost):
    """The cheapest way from top to bottom through the overlap."""
    c = cost.copy(); h, w = c.shape
    for y in range(1, h):
        a = np.pad(c[y - 1], 1, constant_values=1e9); c[y] += np.minimum(np.minimum(a[:-2], a[1:-1]), a[2:])
    x = int(c[-1].argmin()); path = [x]
    for y in range(h - 2, -1, -1):
        lo = max(0, x - 1); x = lo + int(c[y, lo:x + 2].argmin()); path.append(x)
    return np.array(path[::-1])


def close(t, lap):
    """Lay the far edge over the near one along the cheapest cut, so the tile goes on into itself."""
    n = t.shape[1] - lap; near, far = t[:, :lap], t[:, n:]; way = cut(cv2.GaussianBlur((near - far) ** 2, (0, 0), 4)); x = np.arange(lap)[None]; m = np.clip((x - way[:, None]) / 10 + .5, 0, 1).astype(np.float32); m = cv2.GaussianBlur(m, (0, 0), 2)
    out = t[:, :n].copy(); out[:, :lap] = near * m + far * (1 - m); return out


if __name__ == '__main__':
    folder, out = sys.argv[1:3]; size = SPAN + LAP; found = []
    for p in sorted(glob.glob(folder + '/*-back.png')):
        name = os.path.basename(p)[:-9]
        if len(sys.argv) > 3 and name not in sys.argv[3:]: continue
        l = light(p); v, y, x, dev = best(l, size); found.append((v / dev, name, y, x, dev)); print(f'{name:20s} calm {v / dev:.2f}  contrast {dev:.3f}  tone {np.exp(np.median(l[y:y + size, x:x + size])):.3f}', flush=True)
    _, name, y, x, _ = min(found); l = light(f'{folder}/{name}-back.png'); t = grain(l)[y:y + size, x:x + size]; t = close(close(t, LAP).T, LAP).T
    dev = t.std(); t = np.clip(t / dev, -3.2, 3.2); print('taken from', name, 'contrast', round(float(dev), 4)); cv2.imwrite(out, ((t / 6.4 + .5) * 255).round().astype(np.uint8), [cv2.IMWRITE_WEBP_QUALITY, 80])
