"""Compares the floor's shadow: share of light lost in Cycles and in the engine.

    run.sh shadow.py --ref <folder with <view>.print.exr, .black.exr and .none.exr> --web <captures> --out <folder>

The engine's share is the transparency of its capture. Prints both along lines over the floor and writes them side by side.
"""

import argparse
import os
import sys

import numpy as np

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import images  # noqa: E402

parser = argparse.ArgumentParser(prog="shadow.py")
parser.add_argument("--ref", required=True)
parser.add_argument("--web", required=True)
parser.add_argument("--out", required=True)
parser.add_argument("--views", nargs="+", default=["floor-left", "floor-close"])
options = parser.parse_args(sys.argv[sys.argv.index("--") + 1 :])
os.makedirs(options.out, exist_ok=True)


def blurred(a):
    k = np.ones(5) / 5
    return np.apply_along_axis(np.convolve, 1, np.apply_along_axis(np.convolve, 0, a, k, "same"), k, "same")


for view in options.views:
    light = {n: images.load(f"{options.ref}/{view}.{n}.exr") for n in ("print", "black", "none")}
    bare = np.maximum(images.luminance(light["none"][..., :3]), 1e-4)
    capture = images.load(f"{options.web}/{view}.png")
    engine = capture[..., 3]
    # The sleeve is opaque in the capture; a margin keeps its softened edge out of the comparison.
    sleeve = engine > 0.985
    near = blurred(sleeve.astype(np.float32)) > 0.001
    floor = (light["none"][..., 3] > 0.99) & ~near
    lost = {n: 1 - blurred(images.luminance(light[n][..., :3])) / blurred(bare) for n in ("print", "black")}
    lost["engine"] = blurred(engine)
    print(view)
    for n, a in lost.items():
        print(f"  {n:7s} mean {a[floor].mean():.3f}, deepest 1 % {np.percentile(a[floor], 99):.3f}")
    h, w = engine.shape
    print("  difference engine - print by eighths of the picture, floor only:")
    d = np.where(floor, lost["engine"] - lost["print"], np.nan)
    for j in range(8):
        part = [d[j * h // 8 : (j + 1) * h // 8, i * w // 8 : (i + 1) * w // 8] for i in range(8)]
        print("   ", " ".join("  .   " if np.isfinite(p).sum() < 200 else f"{np.nanmean(p):+.3f}" for p in part))
    for share in (0.3, 0.5, 0.7):
        x = int(share * w)
        rows = [y for y in range(h) if floor[y, x]]
        below = [y for y in rows if sleeve[:, x].any() and y > np.flatnonzero(sleeve[:, x]).max()]
        if below:
            text = " | ".join(f"{y - below[0]}px " + " ".join(f"{lost[n][y, x]:.3f}" for n in ("print", "black", "engine")) for y in below[:3] + below[8:60:12])
            print(f"  below the sleeve at {share:.0%} (print, black, engine): {text}")
    row = [np.where(floor, 1 - lost[n], 0.0 if n == "print" else 0.0) for n in ("print", "black", "engine")]
    images.save(f"{options.out}/{view}.png", np.repeat(np.concatenate(row, 1)[..., None], 3, 2))
