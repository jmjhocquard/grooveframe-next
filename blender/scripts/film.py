"""Clear shrink film over one corner of a sleeve, wrinkled by a cloth simulation.

The film lies on the board and runs over its edges down to a welded seam at half the depth. Heat shrinks it tight except
where the seam keeps it cool and where trapped air holds it off the corner; there it stays longer than the board below
and buckles. That excess is the only thing prescribed here. Where folds appear and how they run is left to the solver.

    blender ... --python film.py -- --out blender/scenes/film-corner.npz     simulate, about four minutes

render.py loads the result. The material is one thin-walled sheet: reflection from both faces of a clear film of index 1.5
with the light that bounces between them, and straight transmission for the rest. A solid of 19 micrometres would show the
same, but Cycles cannot sample lamps through refracting surfaces, so the board below it would stay dark or noisy.
"""

import math
import os
import sys

import bpy
import numpy as np
from mathutils import noise

IOR = 1.5
HALF = (157.5, 156.0, 1.73)  # half the closed 12 inch sleeve, as the engine builds it
EDGE = 0.4
GAP = 0.03  # film above board, at rest
LEFT, BOTTOM = 17.5, 46.0  # the simulated part reaches from here to the corner
CELL = 0.45
SEED = 11.0
FILE = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "scenes", "film-corner.npz")


def over_edge(walk, flat, z):
    """Follows the film across a face, round its edge and down the side: (position, height)."""
    r = EDGE + GAP
    if walk <= flat:
        return walk, z + GAP
    arc = (walk - flat) / r
    if arc <= math.pi / 2:
        return flat + r * math.sin(arc), z - EDGE + r * math.cos(arc)
    return flat + r, z - EDGE - (walk - flat - r * math.pi / 2)


def lines(start, half):
    """Grid lines along one direction, finer around the edge."""
    flat = half - EDGE
    side = HALF[2] - EDGE
    count = round((flat - start) / CELL)
    out = [start + (flat - start) * i / count for i in range(count + 1)]
    out += [flat + (EDGE + GAP) * math.pi / 2 * i / 3 for i in range(1, 4)]
    out += [out[-1] + side * i / 4 for i in range(1, 5)]
    return out


def excess(x, y):
    """How much longer than the board the film stays, as a share of its length."""
    across, up = HALF[0] - x, HALF[1] - y
    vary = lambda t, k: max(0.0, 0.7 + 1.0 * noise.noise((t / 17.0, k, SEED)) + 0.5 * noise.noise((t / 5.0, k + 3, SEED)))
    top = 0.05 * vary(x, 0.0) * math.exp(-max(up, 0) / 7.0)
    mouth = 0.03 * vary(y, 9.0) * math.exp(-max(across, 0) / 10.0)
    away = math.hypot(max(across, 0), max(up, 0))
    corner = 0.075 * math.exp(-away / 16.0)
    return max(top, mouth, corner)


def simulate(path, frames=100):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    xs, ys = lines(LEFT, HALF[0]), lines(BOTTOM, HALF[1])
    nx, ny = len(xs), len(ys)
    points, weights = [], []
    low, high = -0.09, 0.02  # the most it is too long, and the shrink that keeps the rest tight
    for walk_y in ys:
        for walk_x in xs:
            x, zx = over_edge(walk_x, HALF[0] - EDGE, HALF[2])
            y, zy = over_edge(walk_y, HALF[1] - EDGE, HALF[2])
            ripple = 0.004 * abs(noise.noise((walk_x / 6.0, walk_y / 6.0, SEED + 5)))
            points.append((x, y, min(zx, zy) + ripple))
            weights.append((high - max(excess(walk_x, walk_y), 0) - low) / (high - low))
    faces = [
        (j * nx + i, j * nx + i + 1, (j + 1) * nx + i + 1, (j + 1) * nx + i) for j in range(ny - 1) for i in range(nx - 1)
    ]
    mesh = bpy.data.meshes.new("film")
    mesh.from_pydata(points, [], faces)
    film = bpy.data.objects.new("film", mesh)
    scene.collection.objects.link(film)
    pin = film.vertex_groups.new(name="pin")
    border = [j * nx + i for j in range(ny) for i in range(nx) if i in (0, nx - 1) or j in (0, ny - 1)]
    pin.add(border, 1.0, "REPLACE")
    shrink = film.vertex_groups.new(name="shrink")
    for i, w in enumerate(weights):
        shrink.add([i], min(max(w, 0), 1), "REPLACE")

    # The board under the film, extended to the left and below so that no edge of it lies under the sheet.
    corners = [(x, y, z) for z in (-HALF[2], HALF[2]) for y in (-20, HALF[1]) for x in (-20, HALF[0])]
    block = bpy.data.meshes.new("block")
    block.from_pydata(corners, [], [(0, 2, 3, 1), (4, 5, 7, 6), (0, 1, 5, 4), (2, 6, 7, 3), (0, 4, 6, 2), (1, 3, 7, 5)])
    board = bpy.data.objects.new("block", block)
    scene.collection.objects.link(board)
    bevel = board.modifiers.new("rounded edges", "BEVEL")
    bevel.width, bevel.segments = EDGE, 4
    board.modifiers.new("solid", "COLLISION")
    board.collision.thickness_outer = 0.005
    board.collision.cloth_friction = 0.0

    cloth = film.modifiers.new("shrink", "CLOTH")
    s = cloth.settings
    s.quality = 10
    s.mass = 0.05
    s.time_scale = 0.6
    s.tension_stiffness = s.compression_stiffness = 60
    s.shear_stiffness = 30
    s.bending_stiffness = 25
    s.tension_damping = s.compression_damping = 10
    s.shear_damping = 10
    s.bending_damping = 1
    s.air_damping = 4
    s.vertex_group_mass = "pin"
    s.pin_stiffness = 50
    s.vertex_group_shrink = "shrink"
    s.shrink_min, s.shrink_max = low, high
    cloth.collision_settings.use_collision = True
    cloth.collision_settings.distance_min = 0.01
    cloth.collision_settings.collision_quality = 4
    cloth.collision_settings.use_self_collision = False
    # Nothing but its own tension holds the film down.
    scene.gravity = (0, 0, 0)
    scene.frame_start, scene.frame_end = 1, frames
    cloth.point_cache.frame_start, cloth.point_cache.frame_end = 1, frames
    for frame in range(1, frames + 1):
        scene.frame_set(frame)
    result = film.evaluated_get(bpy.context.evaluated_depsgraph_get()).to_mesh()
    out = np.empty(len(result.vertices) * 3, np.float32)
    result.vertices.foreach_get("co", out)
    out = out.reshape(ny, nx, 3)
    heights = out[..., 2] - HALF[2]
    inner = out[: ny - 8, : nx - 8]
    print("vertices", nx * ny, "highest", heights.max(), "lowest on the face", (inner[..., 2] - HALF[2]).min())
    # Stored in steps of 0.5 micrometres along z and 4 along x and y.
    np.savez_compressed(
        path,
        xy=np.round((out[..., :2] - (LEFT, BOTTOM)) / 0.004).astype(np.uint16),
        z=np.round(out[..., 2] / 0.0005).astype(np.int16),
    )


if __name__ == "__main__":
    args = sys.argv[sys.argv.index("--") + 1 :] if "--" in sys.argv else []
    simulate(args[args.index("--out") + 1] if "--out" in args else FILE)
else:
    import board
    import studio

    def settle(z, passes):
        """Removes the solver's jitter from one cell to the next, which would show as hammered metal. Each pass blurs heights by half a cell; the rounded edges stay as they are."""
        z = z.astype(float)
        keep = 7  # rows and columns that run over the edges
        for _ in range(passes):
            around = (z[:-2, 1:-1] + z[2:, 1:-1] + z[1:-1, :-2] + z[1:-1, 2:]) / 4
            inner = np.zeros_like(z, bool)
            inner[1:-keep, 1:-keep] = True
            next_z = z.copy()
            next_z[1:-1, 1:-1] = (z[1:-1, 1:-1] + around) / 2
            z = np.where(inner, next_z, z)
        return z

    def sheet_material():
        material, n = studio.new_material("film")
        # Fresnel sees the back of a sheet as the way out of a solid; a thin sheet reflects alike from both sides.
        geometry = n.add("ShaderNodeNewGeometry")
        r = n.add("ShaderNodeFresnel", {"IOR": n.math("ADD", IOR, n.math("MULTIPLY", geometry.outputs["Backfacing"], 1 / IOR - IOR))}).outputs[0]
        both = n.math("DIVIDE", n.math("MULTIPLY", r, 2.0), n.math("ADD", 1.0, r))
        mirror = n.add("ShaderNodeBsdfAnisotropic", {"Color": (1, 1, 1), "Roughness": studio.spread_to_roughness(0.012)}, distribution="GGX")
        n.output(n.add("ShaderNodeMixShader", {0: both, 1: n.add("ShaderNodeBsdfTransparent"), 2: mirror}))
        return material

    def build(view, parent, options):
        board.slab(view, parent)
        data = np.load(options.film or FILE)
        xy = data["xy"] * 0.004 + np.array((LEFT, BOTTOM))
        z = data["z"] * 0.0005
        ny, nx = z.shape
        z = settle(z, options.film_smooth)
        # The simulated corner, then the flat rest of the front.
        points = np.concatenate([xy, z[..., None]], -1).reshape(-1, 3)
        index = np.arange(nx * ny).reshape(ny, nx)
        faces = np.stack([index[:-1, :-1], index[:-1, 1:], index[1:, 1:], index[1:, :-1]], -1).reshape(-1, 4)
        mesh = bpy.data.meshes.new("film")
        mesh.from_pydata(points.tolist(), [], faces.tolist())
        mesh.shade_smooth()
        obj = studio.add_object("film", mesh, parent)
        finer = obj.modifiers.new("finer", "SUBSURF")
        finer.levels = finer.render_levels = 1
        material = sheet_material()
        mesh.materials.append(material)
        flat = HALF[2] + GAP
        rest = bpy.data.meshes.new("film, flat part")
        x0, y0 = -HALF[0], -HALF[1]
        rest.from_pydata(
            [(x0, y0, flat), (LEFT, y0, flat), (LEFT, HALF[1], flat), (x0, HALF[1], flat), (HALF[0], y0, flat), (HALF[0], BOTTOM, flat), (LEFT, BOTTOM, flat)],
            [],
            [(0, 1, 2, 3), (1, 4, 5, 6)],
        )
        studio.add_object("film, flat part", rest, parent)
        rest.materials.append(material)
