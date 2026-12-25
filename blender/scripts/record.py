"""A 12 inch record with every groove modelled.

Dimensions come from docs/REFERENCES.md. The cross-section is a polyline in the XZ plane; a Screw modifier spins it over a
small sector, and copies of that sector close the circle. Grooves are closed rings, not a spiral, and carry no music unless
`modulation` is set.
"""

import math

import bpy
from mathutils import Matrix

import studio

RADIUS, HOLE, LABEL, RAISED = 150.8, 3.62, 50.0, 50.8
FIRST, LAST, LOCKED, BEAD = 146.05, 60.3, 53.2, 148.85
Z_LABEL, Z_GROOVES, Z_BEAD = 0.95, 0.55, 0.95
PITCH = 0.113
# Middle of the documented 51 to 102 micrometres.
WIDTH = 0.0765
# Assumed: radius of the rounded bottom and shoulders. Not given in the references.
FILLET = 0.006
IOR = 1.54
TRACKS, GAP = 5, 1.1


def groove(r, z):
    """One groove from its inner to its outer land. The walls slope 45 degrees; bottom and shoulders are arcs."""
    half = WIDTH / 2
    cut = FILLET * math.tan(math.pi / 8)  # from a sharp corner to where its arc begins
    # Bottom arc: its centre lies above the sharp apex by FILLET x sqrt(2).
    bottom = z - half + FILLET * math.sqrt(2)
    right = [(FILLET * math.sin(a), bottom - FILLET * math.cos(a)) for a in (math.radians(d) for d in (0, 15, 30, 45))]
    shoulder = half + cut
    top = [
        (shoulder - FILLET * math.sin(a), z - FILLET + FILLET * math.cos(a))
        for a in (math.radians(d) for d in (45, 33.75, 22.5, 11.25, 0))
    ]
    # Extra points just inside the straight walls keep their normals straight where they meet the arcs.
    e = 0.0004
    wall = [(right[-1][0] + e, right[-1][1] + e), (top[0][0] - e, top[0][1] - e)]
    side = right + wall + top + [(shoulder + e, z)]
    return [(r - x, y) for x, y in reversed(side[1:])] + [(r + x, y) for x, y in side]


def groove_radii():
    """Centres of all grooves: lead-in, five tracks with gaps, run-out, locked groove."""
    radii = [FIRST]
    track = (FIRST - LAST - 1.6 - GAP * (TRACKS - 1)) / TRACKS
    edge = FIRST - 1.6
    for _ in range(TRACKS):
        count = int(track / PITCH)
        radii += [edge - PITCH * i for i in range(count + 1)]
        edge = radii[-1] - GAP
    radii += [LAST, LAST - 4.0, LOCKED]
    return sorted(set(radii))


def profile(first=0.0, last=1e9):
    """The front half of the cross-section, from the hole to the rim: (radius, height)."""
    smooth = lambda t: t * t * (3 - 2 * t)
    points = [(HOLE, 0), (HOLE, Z_LABEL - 0.12), (HOLE + 0.12, Z_LABEL), (RAISED - 0.5, Z_LABEL)]
    points += [
        (RAISED - 0.5 + 1.7 * i / 12, Z_LABEL + (Z_GROOVES - Z_LABEL) * smooth(i / 12)) for i in range(1, 13)
    ]
    for r in groove_radii():
        points += groove(r, Z_GROOVES)
    start = FIRST + 0.6
    points += [
        (start + (BEAD - start) * i / 16, Z_GROOVES + (Z_BEAD - Z_GROOVES) * smooth(i / 16)) for i in range(17)
    ]
    # Rim: both faces slope to a narrow rounded edge.
    points += [(RADIUS - 0.3, 0.42), (RADIUS - 0.09, 0.18), (RADIUS, 0)]
    return [p for p in points if first <= p[0] <= last]


def sector(name, points, parent, angle, steps, copies, start=0.0):
    """Spins a cross-section about the record's axis over a small angle, as an editable modifier, and closes the circle
    with instances of that one piece, so that the grooves are in memory only once."""
    mesh = bpy.data.meshes.new(name)
    mesh.from_pydata([(r, 0, z) for r, z in points], [(i, i + 1) for i in range(len(points) - 1)], [])
    piece = bpy.data.objects.new(name, mesh)
    screw = piece.modifiers.new("spin", "SCREW")
    screw.axis = "Z"
    screw.angle = angle
    screw.steps = screw.render_steps = steps
    screw.use_smooth_shade = True
    screw.use_merge_vertices = False
    screw.use_normal_calculate = False
    collection = bpy.data.collections.new(name)
    collection.objects.link(piece)
    for i in range(copies):
        copy = studio.add_object(f"{name}{i}", None, parent, Matrix.Rotation(start + i * angle, 4, "Z"))
        copy.instance_type = "COLLECTION"
        copy.instance_collection = collection
        copy.empty_display_size = 0.01
    return mesh


def music(n, modulation):
    """Normal of grooves that carry music. `modulation` is its lateral speed in cm/s, root mean square.

    Music makes a groove sway sideways, which turns its walls about the record's axis by the ratio of the lateral speed to
    the speed of the groove under the needle (33 1/3 turns a minute). The land between grooves does not turn. The sway is
    applied to the shading normal: at this distance its displacement, some tens of micrometres, cannot be seen.
    """
    at = n.add("ShaderNodeSeparateXYZ", {"Vector": n.add("ShaderNodeTexCoord").outputs["Object"]})
    x, y = at.outputs[0], at.outputs[1]
    r = n.math("SQRT", n.math("ADD", n.math("MULTIPLY", x, x), n.math("MULTIPLY", y, y)))
    random = n.add("ShaderNodeObjectInfo").outputs["Random"]
    arc = n.math("MULTIPLY", n.math("ARCTAN2", y, x), r)
    ring = n.math("ROUND", n.math("DIVIDE", r, PITCH))
    # The rear face of a clear record plays other music.
    place = n.math("ADD", n.math("MULTIPLY", random, 900.0), n.math("MULTIPLY", n.math("LESS_THAN", at.outputs[2], 0), 71.3))
    where = n.add("ShaderNodeCombineXYZ", {0: n.math("MULTIPLY", arc, 1 / 0.8), 1: n.math("MULTIPLY", ring, 7.31), 2: place})
    noise = n.add("ShaderNodeTexNoise", {"Vector": where, "Scale": 1.0, "Detail": 2.0}, noise_dimensions="3D")
    speed = n.math("MULTIPLY", n.math("SUBTRACT", noise.outputs[0], 0.5), modulation / NOISE)
    turn = n.math("ARCTANGENT", n.math("DIVIDE", speed, n.math("MULTIPLY", r, 2 * math.pi * 0.1 / 1.8)))
    played = n.math("MULTIPLY", n.math("LESS_THAN", r, FIRST - 1), n.math("GREATER_THAN", r, LAST + 0.5))
    axis = n.add("ShaderNodeVectorTransform", {"Vector": (0, 0, 1)}, vector_type="NORMAL", convert_from="OBJECT", convert_to="WORLD")
    return n.add(
        "ShaderNodeVectorRotate",
        {"Vector": n.add("ShaderNodeNewGeometry").outputs["Normal"], "Axis": axis, "Angle": n.math("MULTIPLY", turn, played)},
        rotation_type="AXIS_ANGLE",
    )


def compound(deviation, modulation=0.0):
    """Black compound, with or without music."""
    material, n, bsdf = studio.dielectric("compound", studio.linear("#0a0a0b"), IOR, deviation)
    if modulation:
        n.set(bsdf.inputs["Normal"], music(n, modulation))
    return material


# Standard deviation of Blender's 3D noise with detail 2, measured by check_noise.py.
NOISE = 0.0815


def build(view, parent, options):
    global FILLET
    FILLET = options.fillet / 1000
    vinyl = compound(options.polish, options.modulation)
    if view["scene"] == "grooves":
        # Only the wedge in front of the lens: 75 degrees around the point the camera looks at.
        mesh = sector("grooves", profile(), parent, math.radians(5), 32, 15, math.radians(43.7 - 37.5))
    else:
        mesh = sector("grooves", profile(), parent, math.radians(5.625), 32, 64)
    mesh.materials.append(vinyl)
    label, _, _ = studio.dielectric("label", studio.linear("#e8dcc0"), 1.45, 0.36)
    z = Z_LABEL + 0.03
    mesh = sector("label", [(HOLE + 0.25, z), (LABEL - 0.05, z), (LABEL, z - 0.05)], parent, math.radians(90), 64, 4)
    mesh.materials.append(label)
