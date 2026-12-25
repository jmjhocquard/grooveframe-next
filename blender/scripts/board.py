"""A printed board the size of a 12 inch sleeve, with a round sticker 0.1 mm thick."""

import math

import bpy

import studio

# Standard deviation of the coat's slopes, as named finishes. Same values as the engine, so that only optics differ.
FINISH = {"matte": 0.4, "satin": 0.11, "gloss": 0.004}
EDGE = 0.4


def slab(view, parent, coat="ggx"):
    size = view["package"]
    x, y, z = size["width"] / 2, size["height"] / 2, size["depth"] / 2
    mesh = bpy.data.meshes.new("board")
    corners = [(sx * x, sy * y, sz * z) for sz in (-1, 1) for sy in (-1, 1) for sx in (-1, 1)]
    faces = [(0, 2, 3, 1), (4, 5, 7, 6), (0, 1, 5, 4), (2, 6, 7, 3), (0, 4, 6, 2), (1, 3, 7, 5)]
    mesh.from_pydata(corners, [], faces)
    mesh.shade_smooth()
    obj = studio.add_object("board", mesh, parent)
    bevel = obj.modifiers.new("rounded edges", "BEVEL")
    bevel.width, bevel.segments, bevel.harden_normals = EDGE, 6, True
    material, _, _ = studio.dielectric("print", studio.linear(view["printColor"]), 1.5, FINISH[view["finish"]], coat)
    mesh.materials.append(material)
    return obj


def sticker(view, parent):
    s = view["sticker"]
    if not s:
        return
    r, t, soft = s["width"] / 2, s["thickness"], 0.02
    # Face, slightly rounded cut edge, side. A Screw modifier spins it, as for the record.
    points = [(0, t), (r - soft - 0.002, t)]
    points += [(r - soft + soft * math.sin(a), t - soft + soft * math.cos(a)) for a in (math.radians(d) for d in (0, 22.5, 45, 67.5, 90))]
    points += [(r, t - soft - 0.002), (r, 0.0)]
    mesh = bpy.data.meshes.new("sticker")
    mesh.from_pydata([(x, 0, z) for x, z in points], [(i, i + 1) for i in range(len(points) - 1)], [])
    obj = studio.add_object("sticker", mesh, parent)
    obj.location = (s["x"], s["y"], view["package"]["depth"] / 2)
    screw = obj.modifiers.new("spin", "SCREW")
    screw.steps = screw.render_steps = 512
    screw.use_smooth_shade = True
    screw.use_merge_vertices = True
    screw.merge_threshold = 1e-5
    material, _, _ = studio.dielectric("sticker", studio.linear(s["color"]), 1.5, 0.36)
    mesh.materials.append(material)


def build(view, parent, options):
    slab(view, parent, options.coat)
    sticker(view, parent)
