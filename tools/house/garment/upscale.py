"""Enlarge the approved garment pictures four times without changing them.

A super-resolution network proposes detail; back-projection then corrects it until shrinking the
result gives the approved picture back, pixel for pixel. Nothing is redrawn, only resolved.

  python upscale.py <model.onnx> <output folder> [names...]
"""
import sys, os, time
import numpy as np, cv2, onnxruntime as ort
from prints import load, IDS

K = 4


def run(session, im, tile=224, pad=16):
    H, W, _ = im.shape; out = np.zeros((H * K, W * K, 3), np.float32); name = session.get_inputs()[0].name
    src = np.pad(im, ((pad, pad + tile), (pad, pad + tile), (0, 0)), mode='reflect')
    for y in range(0, H, tile):
        for x in range(0, W, tile):
            t = src[y:y + tile + 2 * pad, x:x + tile + 2 * pad].transpose(2, 0, 1)[None].astype(np.float32)
            r = session.run(None, {name: t})[0][0].transpose(1, 2, 0)[pad * K:-pad * K, pad * K:-pad * K]
            h, w = min(tile, H - y) * K, min(tile, W - x) * K; out[y * K:y * K + h, x * K:x * K + w] = r[:h, :w]
    return out


def consistent(big, small, rounds=8):
    for _ in range(rounds):
        err = small - cv2.resize(big, (small.shape[1], small.shape[0]), interpolation=cv2.INTER_AREA)
        big = np.clip(big + cv2.resize(err, (big.shape[1], big.shape[0]), interpolation=cv2.INTER_CUBIC), 0, 1)
    return big


if __name__ == '__main__':
    model, out = sys.argv[1:3]; os.makedirs(out, exist_ok=True)
    s = ort.InferenceSession(model, providers=['DmlExecutionProvider', 'CPUExecutionProvider'])
    for name in sys.argv[3:] or IDS:
        for side in ('front', 'back'):
            t = time.time(); rgb, a = load(name, side)
            # Carry garment colour past its edge so the outline is not sharpened into a halo.
            solid = (a > .98).astype(np.float32); acc, wt = np.zeros_like(rgb), np.zeros_like(a)
            for sig in (2, 6, 20, 60):
                b = cv2.GaussianBlur(solid, (0, 0), sig); c = cv2.GaussianBlur(rgb * solid[..., None], (0, 0), sig); k = np.clip(b / .05, 0, 1) * (1 - wt); acc += c / np.maximum(b, 1e-5)[..., None] * k[..., None]; wt += k
            fill = rgb * solid[..., None] + (acc / np.maximum(wt, 1e-4)[..., None]) * (1 - solid[..., None])
            big = consistent(np.clip(run(s, fill), 0, 1), fill.astype(np.float32))
            err = np.abs(cv2.resize(big, (rgb.shape[1], rgb.shape[0]), interpolation=cv2.INTER_AREA) - fill)[a > .98]
            cv2.imwrite(f'{out}/{name}-{side}.png', cv2.cvtColor((big * 255).round().astype(np.uint8), cv2.COLOR_RGB2BGR), [cv2.IMWRITE_PNG_COMPRESSION, 2])
            print(f'{name}-{side} {time.time() - t:.1f}s, difference from the approved picture when shrunk: mean {err.mean() * 255:.2f}, max {err.max() * 255:.0f} of 255', flush=True)
