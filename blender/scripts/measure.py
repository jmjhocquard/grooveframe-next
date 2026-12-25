"""Compares Cycles references with web captures of the same views.

    blender ... --python measure.py -- --ref <folder of .exr> --web <folder of .png> --out <folder> [--ring 95]

Prints numbers in linear light relative to a white print, and writes for each view a developed reference and a pair.
"""

import argparse
import json
import math
import os
import sys

import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import images  # noqa: E402

parser = argparse.ArgumentParser(prog="measure.py")
parser.add_argument("--ref", required=True)
parser.add_argument("--web", required=True)
parser.add_argument("--out", required=True)
parser.add_argument("--only", nargs="*")
parser.add_argument("--variant", default="", help="suffix of the reference's file name")
options = parser.parse_args(sys.argv[sys.argv.index("--") + 1 :])
with open(os.path.join(HERE, "..", "views.json"), encoding="utf-8") as file:
    views = json.load(file)


def project(view, points, z=0.0):
    """Pixels where points of the product (x, y in millimetres, height z) appear."""
    a, b = math.radians(view["yaw"]), math.radians(view["pitch"])
    p = np.asarray(points, float)
    x, y = p[..., 0], p[..., 1]
    x, z1 = math.cos(a) * x + math.sin(a) * z, -math.sin(a) * x + math.cos(a) * z
    y, z2 = math.cos(b) * y - math.sin(b) * z1, math.sin(b) * y + math.cos(b) * z1
    cx, cy, cz = view["camera"]
    f = view["size"] / 2 / math.tan(math.radians(view["fov"]) / 2)
    d = cz - z2
    return view["size"] / 2 + f * (x - cx) / d, view["size"] / 2 - f * (y - cy) / d


def sample(image, u, v):
    """Bilinear reading."""
    u, v = np.clip(u - 0.5, 0, image.shape[1] - 1.001), np.clip(v - 0.5, 0, image.shape[0] - 1.001)
    i, j = u.astype(int), v.astype(int)
    fu, fv = u - i, v - j
    return (image[j, i] * (1 - fu) + image[j, i + 1] * fu) * (1 - fv) + (image[j + 1, i] * (1 - fu) + image[j + 1, i + 1] * fu) * fv


def ring(view, image, inner, outer, z, bins=360):
    """Mean luminance around a record between two radii, one value per degree, anticlockwise from +X."""
    angles = np.radians(np.arange(bins * 3) / 3)
    radii = np.linspace(inner, outer, 60)
    r, t = np.meshgrid(radii, angles)
    u, v = project(view, np.stack([r * np.cos(t), r * np.sin(t)], -1), z)
    values = sample(image, u, v)
    return values.mean(1).reshape(bins, 3).mean(1)


def peaks(curve, prominence=1.25):
    """Highlights around a ring: direction, height, and width at half height above the darkest tenth."""
    floor = np.percentile(curve, 10)
    n = len(curve)
    smooth = np.convolve(np.concatenate([curve[-3:], curve, curve[:3]]), np.ones(7) / 7, "valid")
    out = []
    for i in range(n):
        around = [smooth[(i + k) % n] for k in range(-12, 13)]
        if smooth[i] < max(around) or smooth[i] < floor * prominence:
            continue
        level = floor + (smooth[i] - floor) / 2
        left = next((k for k in range(n) if smooth[(i - k) % n] < level), n)
        right = next((k for k in range(n) if smooth[(i + k) % n] < level), n)
        out.append((i, float(smooth[i]), left + right))
    return float(floor), out


def record(view, ref, web):
    # Second track from the rim to the fourth, away from both layouts' run-out areas.
    for label, inner, outer in (("grooves 88-140 mm", 88, 140), ("inner grooves 80-90 mm", 80, 90)):
        for name, image in (("cycles", ref), ("web", web)):
            curve = ring(view, image, inner, outer, 0.55)
            floor, found = peaks(curve)
            text = ", ".join(f"{i} deg {h:.4f} (x{h / floor:.1f}, {w} deg wide)" for i, h, w in found)
            print(f"  {label:24s} {name:6s} mean {curve.mean():.4f} floor {floor:.4f} max {curve.max():.4f}: {text}")
        a, b = (ring(view, im, inner, outer, 0.55) for im in (ref, web))
        print(f"  {'':24s} web / cycles by 30 degrees:", " ".join(f"{b[i:i + 30].mean() / a[i:i + 30].mean():.2f}" for i in range(0, 360, 30)))
    for name, image in (("cycles", ref), ("web", web)):
        print(f"  label paper, {name}: {ring(view, image, 15, 45, 0.98).mean():.4f}")


def patch(view, image, x, y, z, half=6):
    g = np.linspace(-half, half, 25)
    xx, yy = np.meshgrid(x + g, y + g)
    u, v = project(view, np.stack([xx, yy], -1), z)
    return sample(image, u, v).mean()


def board(view, ref, web):
    z = view["package"]["depth"] / 2
    for y in (130, 60, 0, -60, -130):
        row = []
        for x in (-140, -90, -30, 30, 140):
            a, b = patch(view, ref, x, y, z), patch(view, web, x, y, z)
            row.append(f"{a:.3f}/{b:.3f} ({b / a:.2f})")
        print("  board, cycles/web, y", f"{y:5d}:", "  ".join(row))
    print(f"  sticker {patch(view, ref, 95, 95, z + 0.1):.3f}/{patch(view, web, 95, 95, z + 0.1):.3f}")


def sticker_edge(view, ref, web):
    """Profiles across the edge of the sticker, at its upper right or its lowest part."""
    z = view["package"]["depth"] / 2
    s = np.linspace(-1.5, 3, 451)
    for name, image in (("cycles", ref), ("web", web)):
        total = 0
        for degrees in range(*((255, 286, 2) if view["name"] == "sticker-low" else (30, 61, 2))):
            c, d = math.cos(math.radians(degrees)), math.sin(math.radians(degrees))
            u, v = project(view, np.stack([95 + (25.5 + s) * c, 95 + (25.5 + s) * d], -1), z)
            total = total + sample(image, u, v) / 16
        board_level = total[-60:].mean()
        outside = total[s > 0.06]
        dark = 1 - outside.min() / board_level
        half = s[s > 0.06][np.nonzero(outside < board_level * (1 - dark / 2))[0][-1]] if dark > 0.004 else 0
        bright = total[(s > -0.3) & (s < 0.06)].max() / total[:60].mean()
        print(f"  sticker edge {name:6s}: board {board_level:.3f}, shadow {dark * 100:.1f} % deep, half gone {half:.2f} mm out; edge x{bright:.2f} of its face")


def film(view, ref, web):
    """Glints: pixels brighter than a print of 0.25 on a board of about 0.01."""
    z = view["package"]["depth"] / 2
    size = view["size"]
    # Work on the face of the board only, resampled at 0.1 mm.
    xs, ys = np.arange(60, 155, 0.1), np.arange(60, 153.5, 0.1)
    xx, yy = np.meshgrid(xs, ys)
    u, v = project(view, np.stack([xx, yy], -1), z)
    seen = (u > 2) & (u < size - 2) & (v > 2) & (v < size - 2)
    for name, image in (("cycles", ref), ("web", web)):
        f = np.where(seen, sample(image, u, v), 0)
        base = np.median(f[seen])
        glint = f > base + 0.12
        runs = []
        for row in list(glint) + list(glint.T):
            edges = np.flatnonzero(np.diff(np.concatenate([[0], row.astype(int), [0]])))
            runs += list((edges[1::2] - edges[::2]) * 0.1)
        runs = np.array(runs) if runs else np.zeros(1)
        width = np.median(runs[runs > 0]) if (runs > 0).any() else 0
        parts = {
            "top 20 mm": (yy > 136) & (xx < 130),
            "mouth 20 mm": (xx > 137.5) & (yy < 130),
            "corner 27 mm": (xx > 130) & (yy > 130),
            "centre": (xx < 137.5) & (yy < 136),
        }
        share = ", ".join(f"{k} {100 * glint[m & seen].mean():.1f} %" for k, m in parts.items() if (m & seen).any())
        high = np.percentile(f[seen], (50, 99, 99.9))
        print(f"  film {name:6s}: flat {base:.4f}, 99 % {high[1]:.3f}, 99.9 % {high[2]:.3f}, max {f.max():.2f}; glints: {share}; median width {width:.1f} mm")


os.makedirs(options.out, exist_ok=True)
for view in views:
    name = view["name"]
    path = os.path.join(options.ref, name + options.variant + ".exr")
    if (options.only and name not in options.only) or not os.path.exists(path):
        continue
    ref, cover = images.reference(path)
    web = images.web(options.web, name)
    plain = images.load(os.path.join(options.web, name + ".png"))[..., :3]
    print(f"{name}{options.variant}")
    images.save(os.path.join(options.ref, name + options.variant + ".png"), images.show(ref))
    gap = np.ones((ref.shape[0], 8, 3), np.float32)
    images.save(os.path.join(options.out, name + options.variant + ".png"), np.concatenate([images.show(ref), gap, plain], 1))
    a, b = images.luminance(ref), images.luminance(web)
    # Outlines have to agree before any brightness is compared.
    inside = np.abs(plain - np.array(images.BACKDROP)).max(-1) > 0.02
    if view["scene"] != "grooves" and not name.startswith("sticker"):
        rows, columns = [np.flatnonzero(m.any(1)) for m in (cover > 0.5, inside)], [np.flatnonzero(m.any(0)) for m in (cover > 0.5, inside)]
        print("  outline, cycles then web:", *(f"x {c[0]}-{c[-1]} y {r[0]}-{r[-1]}" for r, c in zip(rows, columns)))
    if view["scene"] == "record":
        record(view, a, b)
    elif name.startswith("sticker"):
        sticker_edge(view, a, b)
    elif view["scene"] == "board":
        board(view, a, b)
    elif view["scene"] == "film":
        film(view, a, b)
    else:
        for label, im in (("cycles", a), ("web", b)):
            blocks = im.reshape(8, 100, 8, 100).mean((1, 3))
            print(f"  {label}: mean {im.mean():.4f}, 99 % {np.percentile(im, 99):.3f}, 99.9 % {np.percentile(im, 99.9):.3f}; by eighths of the picture:")
            for line in blocks:
                print("   ", " ".join(f"{x:.3f}" for x in line))
