#!/usr/bin/env python3
"""Cut the Angels & Demons logo out of the brand board image.

The board shows the winged emblem (angel wing | dagger | bat-style demon wing)
twice on black fabric: white puff print on the left, silver embroidery on the
right, each with captions and two macro close-ups underneath. This script keeps
only the mark ("the cut only"):

  * transparent PNG cut-outs for both versions (native size and a 2x copy),
  * per-layer PNGs (angel wing, dagger, demon wing),
  * a traced vector mark (SVG) in two detail levels, one path and split into
    three id-addressed paths so the wings can be tinted per side,
  * square icons, an Open Graph image and a brand.json manifest,
  * QA images (outline overlay, contact sheet) and a numeric check.

Both versions separate into exactly three connected components at a plain
brightness threshold. The script asserts that and refuses to continue
otherwise, so a bad source never produces a silently wrong logo.

Usage (from the repository root, inside tools/brand/.venv):
    python tools/brand/extract-logo.py
    python tools/brand/extract-logo.py --source path/to/other-board.png
"""
from __future__ import annotations

import argparse
import hashlib
import json
import sys
from dataclasses import dataclass
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw, ImageFont
from scipy import ndimage as ndi

try:
    import potrace  # potracer: pure-Python port of potrace
except ImportError:  # pragma: no cover - reported with a clear message below
    potrace = None

ROOT = Path(__file__).resolve().parents[2]
NAMES = ("angel-wing", "dagger", "demon-wing")  # left to right on the board
IVORY = (239, 231, 214)
GOLD = (216, 180, 106)
CRIMSON = (180, 56, 74)
NEAR_BLACK = (11, 10, 10)


# --------------------------------------------------------------------------- #
# small helpers
# --------------------------------------------------------------------------- #
def disk(radius: int) -> np.ndarray:
    r = int(radius)
    y, x = np.ogrid[-r : r + 1, -r : r + 1]
    return (x * x + y * y) <= r * r + 0.5


def luminance(rgb: np.ndarray) -> np.ndarray:
    f = rgb.astype(np.float32)
    return 0.2126 * f[..., 0] + 0.7152 * f[..., 1] + 0.0722 * f[..., 2]


def fmt(value: float) -> str:
    text = f"{value:.2f}".rstrip("0").rstrip(".")
    return "0" if text in ("-0", "") else text


def sha256(path: Path) -> str:
    return hashlib.sha256(path.read_bytes()).hexdigest()


def save_png(image: Image.Image, path: Path) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    image.save(path, format="PNG", optimize=True)


def fail(message: str) -> None:
    print(f"ERROR: {message}", file=sys.stderr)
    raise SystemExit(1)


# --------------------------------------------------------------------------- #
# board geometry
# --------------------------------------------------------------------------- #
def find_panels(lum: np.ndarray) -> tuple[tuple[int, int], tuple[int, int]]:
    """Locate the thin bright divider between the two panels."""
    h, w = lum.shape
    lo, hi = int(w * 0.45), int(w * 0.55)
    divider = lo + int(lum[:, lo:hi].mean(axis=0).argmax())
    gap = 4
    return (0, divider - gap), (divider + gap, w)


@dataclass(frozen=True)
class Variant:
    name: str
    panel: int  # 0 = left, 1 = right
    thresholds: tuple[int, ...]  # brightness thresholds tried in order
    merge: int  # dilation radius used only to decide which pixels belong together
    close: int  # closing radius that heals JPEG noise / thread gaps
    fill: bool  # fill enclosed holes (stitched wing membrane)


VARIANTS = (
    Variant("puff", 0, thresholds=(80, 70, 90, 100, 60), merge=0, close=1, fill=False),
    Variant("embroidery", 1, thresholds=(60, 55, 50, 70, 45), merge=3, close=3, fill=True),
)


# --------------------------------------------------------------------------- #
# masks and components
# --------------------------------------------------------------------------- #
def label_components(mask: np.ndarray, merge: int, min_area: int):
    """Label the big blobs, ordered left to right. Returns (labels, count)."""
    probe = ndi.binary_dilation(mask, structure=disk(merge)) if merge else mask
    raw, count = ndi.label(probe, structure=np.ones((3, 3), bool))
    if count == 0:
        return np.zeros(mask.shape, np.int32), 0
    index = np.arange(1, count + 1)
    areas = ndi.sum(probe, raw, index)
    keep = [i for i, a in zip(index, areas) if a >= min_area]
    centres = ndi.center_of_mass(probe, raw, keep)
    ordered = [k for _, k in sorted(zip((c[1] for c in centres), keep))]
    out = np.zeros(mask.shape, np.int32)
    for new_id, old_id in enumerate(ordered, start=1):
        out[raw == old_id] = new_id
    return out, len(ordered)


def drop_small_holes(mask: np.ndarray, max_area: int) -> np.ndarray:
    holes = ~mask
    lab, count = ndi.label(holes)
    if count == 0:
        return mask
    areas = ndi.sum(holes, lab, np.arange(1, count + 1))
    touches_edge = np.zeros(count + 1, bool)
    for edge in (lab[0, :], lab[-1, :], lab[:, 0], lab[:, -1]):
        touches_edge[np.unique(edge)] = True
    small = np.zeros(count + 1, bool)
    small[1:] = areas <= max_area
    fill = small & ~touches_edge
    return mask | fill[lab]


@dataclass(frozen=True)
class Creases:
    """How the flat vector keeps the feather lines of the shaded puff print."""

    sigma_fine: float  # blur that keeps crease width
    sigma_wide: float  # blur that estimates the local surface level
    depth: float  # how much darker than its surroundings a crease must be
    min_island: int  # drop specks smaller than this (px at 1x)
    max_hole: int  # heal pin-holes smaller than this (px at 1x)


FULL_CREASE = Creases(1.2, 4.0, 8.0, 24, 10)
LITE_CREASE = Creases(1.6, 5.0, 14.0, 80, 24)


def flat_mask(lum: np.ndarray, sil: np.ndarray, p: Creases) -> np.ndarray:
    """Solid outer silhouette with the shading creases cut out as thin gaps.

    A plain brightness threshold turns the soft puff shading into blobs. Taking
    the closed outer shape and subtracting local dark ridges (difference of
    Gaussians) keeps the feather separations and the bat-wing ribs, which is
    what makes the flat mark read as the logo rather than as a silhouette.
    """
    pad = 4
    outer = ndi.binary_fill_holes(ndi.binary_closing(np.pad(sil, pad), structure=disk(3)))[pad:-pad, pad:-pad]
    dog = ndi.gaussian_filter(lum, p.sigma_fine) - ndi.gaussian_filter(lum, p.sigma_wide)
    flat = outer & ~(dog < -p.depth)
    flat = drop_small_holes(flat, p.max_hole)
    lab, count = ndi.label(flat, structure=np.ones((3, 3), bool))
    if count:
        areas = ndi.sum(flat, lab, np.arange(1, count + 1))
        keep = np.zeros(count + 1, bool)
        keep[1:] = areas >= p.min_island
        flat = keep[lab]
    return flat


def extract_masks(rgb: np.ndarray, variant: Variant, min_area: int = 300):
    """Return (silhouettes, threshold used) for the three components."""
    lum = luminance(rgb)
    pad = variant.close + variant.merge + 2
    padded = np.pad(lum, pad, constant_values=0)
    for threshold in variant.thresholds:
        base = padded > threshold
        labels, count = label_components(base, variant.merge, min_area)
        if count != 3:
            continue
        sils = []
        for k in (1, 2, 3):
            region = ndi.binary_dilation(labels == k, structure=disk(variant.merge)) if variant.merge else labels == k
            part = base & region
            if variant.close:
                part = ndi.binary_closing(part, structure=disk(variant.close))
            part = ndi.binary_fill_holes(part) if variant.fill else drop_small_holes(part, 24)
            sils.append(part[pad:-pad, pad:-pad])
        # sanity: the dagger is the narrow, tall piece in the middle
        boxes = [bbox_of(s) for s in sils]
        widths = [b[2] for b in boxes]
        heights = [b[3] for b in boxes]
        if widths[1] < 0.4 * max(widths[0], widths[2]) and heights[1] > max(heights[0], heights[2]):
            return sils, threshold
    fail(
        f"{variant.name}: could not split the mark into exactly three pieces "
        f"(angel wing, dagger, demon wing). Check --source and the brightness thresholds."
    )


def bbox_of(mask: np.ndarray) -> tuple[int, int, int, int]:
    ys, xs = np.where(mask)
    if xs.size == 0:
        return (0, 0, 0, 0)
    return (int(xs.min()), int(ys.min()), int(xs.max() - xs.min() + 1), int(ys.max() - ys.min() + 1))


# --------------------------------------------------------------------------- #
# raster cut-outs
# --------------------------------------------------------------------------- #
def make_rgba(rgb: np.ndarray, mask: np.ndarray, feather: float = 0.8) -> np.ndarray:
    """Transparent cut-out: anti-aliased alpha, colours decontaminated at the edge."""
    alpha = ndi.gaussian_filter(mask.astype(np.float32), sigma=feather)
    alpha = np.clip((alpha - 0.2) / 0.6, 0.0, 1.0)
    core = ndi.binary_erosion(mask, iterations=1)
    if not core.any():
        core = mask
    idx = ndi.distance_transform_edt(~core, return_distances=False, return_indices=True)
    solid = rgb[idx[0], idx[1]]
    out = np.dstack([solid, np.round(alpha * 255).astype(np.uint8)])
    out[alpha <= 0, :3] = 0
    return out.astype(np.uint8)


def crop_to(arr: np.ndarray, box: tuple[int, int, int, int]) -> np.ndarray:
    x, y, w, h = box
    return arr[y : y + h, x : x + w]


# --------------------------------------------------------------------------- #
# vector tracing
# --------------------------------------------------------------------------- #
def trace(mask: np.ndarray, scale: int, sigma: float, turd: int, alphamax: float, tolerance: float):
    """Trace a boolean mask to bezier curves in 1x pixel coordinates."""
    if potrace is None:
        fail("potracer is not installed. Run: pip install -r tools/brand/requirements.txt")
    big = ndi.zoom(mask.astype(np.float32), scale, order=1)
    big = ndi.gaussian_filter(big, sigma=sigma) > 0.5
    # potracer draws the False pixels, so hand it the inverted mask.
    bitmap = potrace.Bitmap(~big)
    return bitmap.trace(
        turdsize=turd,
        turnpolicy=potrace.POTRACE_TURNPOLICY_MINORITY,
        alphamax=alphamax,
        opticurve=True,
        opttolerance=tolerance,
    )


def path_data(curves, scale: int, ox: float, oy: float) -> str:
    def p(pt) -> str:
        return f"{fmt(pt.x / scale + ox)} {fmt(pt.y / scale + oy)}"

    parts: list[str] = []
    for curve in curves:
        parts.append("M" + p(curve.start_point))
        for seg in curve.segments:
            if seg.is_corner:
                parts.append("L" + p(seg.c) + "L" + p(seg.end_point))
            else:
                parts.append("C" + p(seg.c1) + " " + p(seg.c2) + " " + p(seg.end_point))
        parts.append("Z")
    return "".join(parts)


def curve_polygon(curve, scale: int, ox: float, oy: float, samples: int = 8) -> list[tuple[float, float]]:
    pts: list[tuple[float, float]] = []
    cur = curve.start_point
    pts.append((cur.x / scale + ox, cur.y / scale + oy))
    for seg in curve.segments:
        end = seg.end_point
        if seg.is_corner:
            pts.append((seg.c.x / scale + ox, seg.c.y / scale + oy))
            pts.append((end.x / scale + ox, end.y / scale + oy))
        else:
            c1, c2 = seg.c1, seg.c2
            for i in range(1, samples + 1):
                t = i / samples
                u = 1 - t
                x = u**3 * cur.x + 3 * u * u * t * c1.x + 3 * u * t * t * c2.x + t**3 * end.x
                y = u**3 * cur.y + 3 * u * u * t * c1.y + 3 * u * t * t * c2.y + t**3 * end.y
                pts.append((x / scale + ox, y / scale + oy))
        cur = end
    return pts


def rasterize(curves, scale: int, ox: float, oy: float, shape: tuple[int, int], factor: int = 2) -> np.ndarray:
    """Even-odd raster of traced curves at `factor` x resolution (XOR of contour fills)."""
    h, w = shape
    acc = np.zeros((h * factor, w * factor), bool)
    for curve in curves:
        poly = [(x * factor, y * factor) for x, y in curve_polygon(curve, scale, ox, oy)]
        xs = [p[0] for p in poly]
        ys = [p[1] for p in poly]
        x0, x1 = max(int(min(xs)) - 2, 0), min(int(max(xs)) + 3, w * factor)
        y0, y1 = max(int(min(ys)) - 2, 0), min(int(max(ys)) + 3, h * factor)
        if x1 <= x0 or y1 <= y0:
            continue
        tile = Image.new("1", (x1 - x0, y1 - y0), 0)
        ImageDraw.Draw(tile).polygon([(x - x0, y - y0) for x, y in poly], fill=1)
        acc[y0:y1, x0:x1] ^= np.asarray(tile, dtype=bool)
    return acc


@dataclass(frozen=True)
class Detail:
    label: str
    scale: int
    sigma: float
    turd: int
    alphamax: float
    tolerance: float


FULL = Detail("full", scale=4, sigma=1.1, turd=12, alphamax=1.0, tolerance=0.25)
LITE = Detail("lite", scale=2, sigma=1.6, turd=60, alphamax=1.2, tolerance=0.9)


def svg_document(vb: tuple[float, float], body: str, root_attrs: str = "") -> str:
    w, h = vb
    return (
        f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {fmt(w)} {fmt(h)}" '
        f'width="{fmt(w)}" height="{fmt(h)}" {root_attrs}>{body}</svg>\n'
    )


# --------------------------------------------------------------------------- #
# composition helpers
# --------------------------------------------------------------------------- #
def flat_on(color: tuple[int, int, int], rgba: Image.Image, margin: int = 28) -> Image.Image:
    w, h = rgba.size
    canvas = Image.new("RGBA", (w + margin * 2, h + margin * 2), color + (255,))
    canvas.alpha_composite(rgba, (margin, margin))
    return canvas.convert("RGB")


def tint_alpha(mask_img: Image.Image, color: tuple[int, int, int]) -> Image.Image:
    solid = Image.new("RGBA", mask_img.size, color + (255,))
    solid.putalpha(mask_img)
    return solid


def icon_tile(mark: Image.Image, size: int, fill: float = 0.74, rounded: bool = False) -> Image.Image:
    canvas = Image.new("RGBA", (size, size), NEAR_BLACK + (255,))
    mw = int(size * fill)
    mh = int(mark.height * mw / mark.width)
    resized = mark.resize((mw, mh), Image.LANCZOS)
    canvas.alpha_composite(resized, ((size - mw) // 2, (size - mh) // 2))
    if rounded:
        mask = Image.new("L", (size, size), 0)
        ImageDraw.Draw(mask).rounded_rectangle((0, 0, size - 1, size - 1), radius=size // 5, fill=255)
        canvas.putalpha(mask)
        return canvas
    return canvas.convert("RGB")


def og_image(mark: Image.Image, width: int = 1200, height: int = 630) -> Image.Image:
    yy, xx = np.mgrid[0:height, 0:width].astype(np.float32)
    base = np.zeros((height, width, 3), np.float32) + np.array(NEAR_BLACK, np.float32)

    def glow(cx: float, cy: float, radius: float, color: tuple[int, int, int], strength: float) -> None:
        d = np.sqrt((xx - cx) ** 2 + (yy - cy) ** 2) / radius
        a = np.clip(1.0 - d, 0.0, 1.0) ** 2 * strength
        for c in range(3):
            base[..., c] = base[..., c] * (1 - a) + color[c] * a

    glow(width * 0.27, height * 0.5, width * 0.5, (214, 178, 108), 0.30)
    glow(width * 0.73, height * 0.5, width * 0.5, (96, 18, 36), 0.55)
    canvas = Image.fromarray(np.clip(base, 0, 255).astype(np.uint8), "RGB").convert("RGBA")
    mh = int(height * 0.56)
    mw = int(mark.width * mh / mark.height)
    resized = mark.resize((mw, mh), Image.LANCZOS)
    canvas.alpha_composite(resized, ((width - mw) // 2, (height - mh) // 2))
    return canvas.convert("RGB")


def label_tile(image: Image.Image, text: str, width: int = 560) -> Image.Image:
    ratio = width / image.width
    tile = image.resize((width, int(image.height * ratio)), Image.LANCZOS).convert("RGB")
    out = Image.new("RGB", (width, tile.height + 26), (30, 30, 30))
    out.paste(tile, (0, 26))
    ImageDraw.Draw(out).text((8, 7), text, fill=(235, 235, 235), font=ImageFont.load_default())
    return out


# --------------------------------------------------------------------------- #
# main pipeline
# --------------------------------------------------------------------------- #
def main() -> None:
    parser = argparse.ArgumentParser(description="Cut the A&D logo out of the brand board image.")
    parser.add_argument("--source", type=Path, default=ROOT / "assets/brand/source/logo-board-2026-11-11.jpeg")
    parser.add_argument("--out", type=Path, default=ROOT / "assets/brand/logo", help="master outputs")
    parser.add_argument("--web", type=Path, default=ROOT / "apps/storefront/public/brand", help="web-ready copies")
    parser.add_argument("--app", type=Path, default=ROOT / "apps/storefront/src/app", help="Next.js icon files")
    parser.add_argument("--qa", type=Path, default=ROOT / "test-results/brand-qa", help="QA images")
    parser.add_argument("--no-web", action="store_true", help="only write the masters and QA files")
    parser.add_argument("--zone", default="0.045:0.61", help="vertical fraction of the board holding the emblem")
    args = parser.parse_args()

    if not args.source.exists():
        fail(f"source image not found: {args.source}")
    board = Image.open(args.source).convert("RGB")
    rgb_all = np.asarray(board)
    lum_all = luminance(rgb_all)
    height = rgb_all.shape[0]
    z0, z1 = (float(v) for v in args.zone.split(":"))
    y0, y1 = int(height * z0), int(height * z1)
    panels = find_panels(lum_all)

    out, web, qa = args.out, args.web, args.qa
    for folder in (out, out / "layers", qa) + (() if args.no_web else (web, args.app)):
        folder.mkdir(parents=True, exist_ok=True)

    manifest: dict = {
        "version": 1,
        "source": args.source.relative_to(ROOT).as_posix() if args.source.is_relative_to(ROOT) else args.source.name,
        "sourceSha256": sha256(args.source),
        "sourceSize": [board.width, board.height],
        "variants": {},
    }
    results: dict[str, dict] = {}

    for variant in VARIANTS:
        px0, px1 = panels[variant.panel]
        zone = rgb_all[y0:y1, px0:px1]
        sils, threshold = extract_masks(zone, variant)
        union = np.zeros(sils[0].shape, bool)
        for s in sils:
            union |= s
        box = bbox_of(union)
        pad = 6
        bx, by = max(box[0] - pad, 0), max(box[1] - pad, 0)
        bw = min(box[2] + 2 * pad, union.shape[1] - bx)
        bh = min(box[3] + 2 * pad, union.shape[0] - by)
        window = (bx, by, bw, bh)
        rgb_crop = crop_to(zone, window)
        sils_crop = [crop_to(s, window) for s in sils]
        union_crop = crop_to(union, window)

        full = Image.fromarray(make_rgba(rgb_crop, union_crop), "RGBA")
        save_png(full, out / f"logo-{variant.name}.png")
        up = full.resize((full.width * 2, full.height * 2), Image.LANCZOS)
        save_png(up, out / f"logo-{variant.name}-2x-upscaled.png")
        for name, sil in zip(NAMES, sils_crop):
            layer = Image.fromarray(make_rgba(rgb_crop, sil), "RGBA")
            save_png(layer, out / "layers" / f"{variant.name}-{name}.png")

        results[variant.name] = {
            "rgb": rgb_crop,
            "sils": sils_crop,
            "full": full,
            "threshold": threshold,
            "window": window,
        }
        manifest["variants"][variant.name] = {
            "threshold": threshold,
            "closing": variant.close,
            "size": [full.width, full.height],
            "pieces": {n: list(bbox_of(s)) for n, s in zip(NAMES, sils_crop)},
        }
        print(f"{variant.name:11} threshold {threshold:3}  cut-out {full.width}x{full.height}px  "
              + "  ".join(f"{n} {bbox_of(s)[2]}x{bbox_of(s)[3]}" for n, s in zip(NAMES, sils_crop)))

    # ------------------------------------------------------------------ vector (puff print master)
    master = results["puff"]
    mh, mw = master["sils"][0].shape
    vb = (float(mw), float(mh))
    lum_master = luminance(master["rgb"])
    flats = {
        "full": [flat_mask(lum_master, s, FULL_CREASE) for s in master["sils"]],
        "lite": [flat_mask(lum_master, s, LITE_CREASE) for s in master["sils"]],
    }
    vectors: dict[str, dict] = {}
    traced: dict[str, dict] = {}
    iou_report: dict[str, dict] = {}
    for detail in (FULL, LITE):
        paths: dict[str, str] = {}
        traced[detail.label] = {}
        for name, mask in zip(NAMES, flats[detail.label]):
            bx, by, bw, bh = bbox_of(mask)
            margin = 4
            x0, y0b = max(bx - margin, 0), max(by - margin, 0)
            x1, y1b = min(bx + bw + margin, mw), min(by + bh + margin, mh)
            piece = mask[y0b:y1b, x0:x1]
            curves = trace(piece, detail.scale, detail.sigma, detail.turd, detail.alphamax, detail.tolerance)
            traced[detail.label][name] = (curves, x0, y0b, piece.shape)
            paths[name] = path_data(curves, detail.scale, x0, y0b)
            # numeric check: traced raster vs the mask it came from
            raster = rasterize(curves, detail.scale, 0, 0, piece.shape, factor=2)
            ref2 = np.kron(piece, np.ones((2, 2), bool))
            inter = np.logical_and(raster, ref2).sum()
            union_px = np.logical_or(raster, ref2).sum()
            iou_report.setdefault(detail.label, {})[name] = round(float(inter / max(union_px, 1)), 4)
        vectors[detail.label] = paths
    manifest["viewBox"] = f"0 0 {fmt(vb[0])} {fmt(vb[1])}"
    manifest["width"], manifest["height"] = fmt(vb[0]), fmt(vb[1])
    manifest["ids"] = list(NAMES)
    manifest["iou"] = iou_report
    worst = min(v for level in iou_report.values() for v in level.values())
    print("trace IoU (traced raster vs mask):", json.dumps(iou_report))
    if worst < 0.9:
        fail(f"vector trace deviates too far from the mask (worst IoU {worst}).")

    def split_svg(paths: dict[str, str]) -> str:
        body = "".join(f'<path id="{n}" d="{paths[n]}"/>' for n in NAMES)
        return svg_document(vb, body, 'fill="currentColor" fill-rule="evenodd"')

    def single_svg(paths: dict[str, str]) -> str:
        return svg_document(vb, f'<path d="{"".join(paths[n] for n in NAMES)}"/>', 'fill="currentColor" fill-rule="evenodd"')

    svg_files = {
        "mark.svg": single_svg(vectors["full"]),
        "mark-split.svg": split_svg(vectors["full"]),
        "mark-lite.svg": single_svg(vectors["lite"]),
        "mark-lite-split.svg": split_svg(vectors["lite"]),
    }
    for name, text in svg_files.items():
        (out / name).write_text(text, encoding="utf-8")
    manifest["svgBytes"] = {k: len(v.encode()) for k, v in svg_files.items()}

    # ------------------------------------------------------------------ icons + social image
    puff = master["full"]
    icons = {
        "icon-192.png": icon_tile(puff, 192),
        "icon-512.png": icon_tile(puff, 512),
        "apple-icon.png": icon_tile(puff, 180, fill=0.78),
        "og-image.png": og_image(puff.resize((puff.width * 2, puff.height * 2), Image.LANCZOS)),
    }
    for name, image in icons.items():
        save_png(image, out / name)
    favicon_path = "".join(vectors["lite"][n] for n in NAMES)
    scale_f = 512 * 0.72 / vb[0]
    fav = (
        '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512">'
        f'<rect width="512" height="512" rx="104" fill="#{NEAR_BLACK[0]:02x}{NEAR_BLACK[1]:02x}{NEAR_BLACK[2]:02x}"/>'
        f'<path transform="translate({fmt((512 - vb[0] * scale_f) / 2)} {fmt((512 - vb[1] * scale_f) / 2)}) scale({fmt(scale_f * 1000 / 1000)})" '
        f'fill="#{IVORY[0]:02x}{IVORY[1]:02x}{IVORY[2]:02x}" fill-rule="evenodd" d="{favicon_path}"/></svg>\n'
    )
    (out / "icon.svg").write_text(fav, encoding="utf-8")

    # ------------------------------------------------------------------ QA
    overlay = Image.fromarray(master["rgb"]).convert("RGB").resize((mw * 2, mh * 2), Image.LANCZOS)
    draw = ImageDraw.Draw(overlay)
    layers_rgba: dict[str, Image.Image] = {}
    for name in NAMES:
        curves, ox, oy, shp = traced["full"][name]
        for curve in curves:
            pts = [(x * 2, y * 2) for x, y in curve_polygon(curve, FULL.scale, ox, oy)]
            draw.line(pts + [pts[0]], fill=(255, 70, 70), width=1)
        raster = rasterize(curves, FULL.scale, 0, 0, shp, factor=2)
        full_raster = np.zeros((mh * 2, mw * 2), bool)
        full_raster[oy * 2 : oy * 2 + raster.shape[0], ox * 2 : ox * 2 + raster.shape[1]] = raster
        layers_rgba[name] = Image.fromarray((full_raster * 255).astype(np.uint8), "L")
    save_png(overlay, qa / "overlay-outline.png")

    sheet_tiles: list[Image.Image] = []
    sheet_tiles.append(label_tile(Image.fromarray(master["rgb"]), "source crop (puff print)"))
    sheet_tiles.append(label_tile(flat_on(NEAR_BLACK, puff := master["full"]), "puff cut-out on black"))
    sheet_tiles.append(label_tile(flat_on(IVORY, puff), "puff cut-out on ivory"))
    sheet_tiles.append(label_tile(flat_on((184, 138, 68), puff), "puff cut-out on gold"))
    emb = results["embroidery"]
    sheet_tiles.append(label_tile(Image.fromarray(emb["rgb"]), "source crop (embroidery)"))
    sheet_tiles.append(label_tile(flat_on(NEAR_BLACK, emb["full"]), "embroidery cut-out on black"))
    sheet_tiles.append(label_tile(flat_on(IVORY, emb["full"]), "embroidery cut-out on ivory"))
    union_raster = Image.fromarray(
        (np.logical_or.reduce([np.asarray(layers_rgba[n]) > 0 for n in NAMES]) * 255).astype(np.uint8), "L"
    )
    tinted = Image.new("RGBA", (mw * 2, mh * 2), NEAR_BLACK + (255,))
    for name, color in zip(NAMES, (GOLD, IVORY, CRIMSON)):
        tinted.alpha_composite(tint_alpha(layers_rgba[name], color))
    plain_on_black = Image.new("RGBA", (mw * 2, mh * 2), NEAR_BLACK + (255,))
    plain_on_black.alpha_composite(tint_alpha(union_raster, IVORY))
    on_ivory = Image.new("RGBA", (mw * 2, mh * 2), IVORY + (255,))
    on_ivory.alpha_composite(tint_alpha(union_raster, NEAR_BLACK))
    sheet_tiles.append(label_tile(plain_on_black, "traced vector, ivory on black"))
    sheet_tiles.append(label_tile(tinted, "traced vector split: angel gold / dagger ivory / demon crimson"))
    sheet_tiles.append(label_tile(on_ivory, "traced vector, black on ivory"))
    sheet_tiles.append(label_tile(overlay, "trace outline over source"))
    cols = 3
    rows = (len(sheet_tiles) + cols - 1) // cols
    cell_w = 560
    cell_h = max(t.height for t in sheet_tiles)
    sheet = Image.new("RGB", (cols * cell_w + (cols + 1) * 10, rows * cell_h + (rows + 1) * 10), (18, 18, 18))
    for i, tile in enumerate(sheet_tiles):
        sheet.paste(tile, (10 + (i % cols) * (cell_w + 10), 10 + (i // cols) * (cell_h + 10)))
    save_png(sheet, qa / "contact-sheet.png")

    # ------------------------------------------------------------------ publish web copies
    manifest_path = out / "brand.json"
    manifest_path.write_text(json.dumps(manifest, indent=2) + "\n", encoding="utf-8")
    if not args.no_web:
        copies = {
            "mark.svg": web / "mark.svg",
            "mark-split.svg": web / "mark-split.svg",
            "mark-lite.svg": web / "mark-lite.svg",
            "mark-lite-split.svg": web / "mark-lite-split.svg",
            "brand.json": web / "brand.json",
            "logo-puff.png": web / "logo-puff.png",
            "logo-embroidery.png": web / "logo-embroidery.png",
            "icon-192.png": web / "icon-192.png",
            "icon-512.png": web / "icon-512.png",
            "og-image.png": web / "og-image.png",
            "icon.svg": args.app / "icon.svg",
            "apple-icon.png": args.app / "apple-icon.png",
        }
        for name, target in copies.items():
            target.write_bytes((out / name).read_bytes())
    print(f"wrote masters to {out}")
    print(f"QA contact sheet: {qa / 'contact-sheet.png'}")


if __name__ == "__main__":
    main()
