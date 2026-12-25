"""Builds one view and renders it.

    blender --background --factory-startup --python render.py -- --view record-front --out <folder> [options]

Writes <view>.exr: linear light, relative to a white print, not denoised. develop.py turns it into a picture.
"""

import argparse
import json
import os
import sys
import time

import bpy

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import board  # noqa: E402
import clear  # noqa: E402
import floor  # noqa: E402
import record  # noqa: E402
import studio  # noqa: E402

parser = argparse.ArgumentParser(prog="render.py")
parser.add_argument("--view", required=True)
parser.add_argument("--out", required=True)
parser.add_argument("--name", help="file name, when it should differ from the view's")
parser.add_argument("--samples", type=int, default=1024)
parser.add_argument("--size", type=int, help="pixels, 800 by default")
parser.add_argument("--device", choices=("GPU", "CPU"), default="GPU")
parser.add_argument("--save", help="also write an editable .blend file here")
parser.add_argument("--no-render", action="store_true")
parser.add_argument("--polish", type=float, default=0.012, help="spread of slopes of the bare compound")
parser.add_argument("--modulation", type=float, default=0.0, help="music on the record, cm/s, root mean square")
parser.add_argument("--fillet", type=float, default=6, help="radius of groove bottom and shoulders, micrometres")
parser.add_argument("--film", help="another simulated corner than the stored one")
parser.add_argument("--film-smooth", type=int, default=6, help="passes that remove jitter of the simulation")
parser.add_argument("--bounces", type=int, default=12, help="0 leaves out light that reflects twice, as inside a groove")
parser.add_argument("--coat", choices=("ggx", "beckmann"), default="ggx", help="shape of the slopes of printed coats")
parser.add_argument("--no-drape", action="store_true", help="leave the camera's side of the room lit")
parser.add_argument("--card", choices=("stripes", "plain", "black"), default="stripes", help="what lies behind a clear record")
parser.add_argument("--dye", help="colour of a clear record, such as #30343a")
parser.add_argument("--pigment", type=float, default=0.4025, help="how deep that colour is: its power over the thickness of the disc")
parser.add_argument("--standing", choices=("print", "black", "none"), default="print", help="what stands on the floor")
options = parser.parse_args(sys.argv[sys.argv.index("--") + 1 :])

with open(os.path.join(HERE, "..", "views.json"), encoding="utf-8") as file:
    view = next(v for v in json.load(file) if v["name"] == options.view)
if options.size:
    view["size"] = options.size

started = time.time()
product = studio.start(view, options.samples, options.device, drape=not options.no_drape)
if view["scene"] == "film":
    import film

    film.build(view, product, options)
else:
    {"record": record, "grooves": record, "board": board, "clear": clear, "floor": floor}[view["scene"]].build(view, product, options)
bpy.context.scene.cycles.max_bounces = options.bounces
bpy.context.view_layer.update()
if options.save:
    bpy.context.scene.render.filepath = "//"
    # Only the scene: a normal save also stores window layouts, which hold the folders of whoever made the file.
    bpy.data.libraries.write(os.path.abspath(options.save), {bpy.context.scene}, compress=True)
if not options.no_render:
    os.makedirs(options.out, exist_ok=True)
    built = time.time()
    studio.render(os.path.join(os.path.abspath(options.out), options.name or view["name"]))
    print(f"built in {built - started:.1f} s, rendered in {time.time() - built:.1f} s")
