"""A colourless record in front of a printed card, with every groove of both faces modelled.

The card shines by itself with a known brightness, so a picture minus the one with a black card is exactly what the record
lets through, and the picture with the black card is exactly what it mirrors. Light that the record throws on a real card is
left out.
"""

import math

import bpy

import record
import studio

BEHIND = -5.2  # the face of the next record in the engine's arrangement, millimetres from the middle of this one
STRIPE = 10.0  # width of one stripe
CARDS = {"stripes": (0.8, 0.05), "plain": (0.6, 0.6), "black": (0.0, 0.0)}


def outline():
    """The closed cross-section: up the hole, out over the front, back over the rear face."""
    front = record.profile()
    # Two faces are never cut alike. Another pitch lets every part of a groove meet every part of one behind it.
    pitch, width = record.PITCH, record.WIDTH
    record.PITCH, record.WIDTH = pitch * 1.037, width * 1.037
    back = [(r, -z) for r, z in reversed(record.profile()) if (r, z) not in ((record.HOLE, 0), (record.RADIUS, 0))]
    record.PITCH, record.WIDTH = pitch, width
    return front + back + [front[0]]


def build(_view, parent, options):
    record.FILLET = options.fillet / 1000
    material, n = studio.new_material("clear compound")
    # A ray that meets a face from inside has crossed the compound since its last hit: Beer and Lambert, one stretch at a time.
    tint = (1, 1, 1)
    if options.dye:
        path = n.add("ShaderNodeLightPath").outputs["Ray Length"]
        inside = n.math("MULTIPLY", n.add("ShaderNodeNewGeometry").outputs["Backfacing"], n.math("DIVIDE", path, 2 * record.Z_GROOVES))
        left = [n.math("POWER", max(c, 0.002) ** options.pigment, inside) for c in studio.linear(options.dye)[:3]]
        tint = n.add("ShaderNodeCombineColor", {0: left[0], 1: left[1], 2: left[2]}).outputs[0]
    glass = n.add(
        "ShaderNodeBsdfGlass",
        {"Color": tint, "Roughness": studio.spread_to_roughness(options.polish), "IOR": record.IOR},
    )
    if options.modulation:
        n.set(glass.inputs["Normal"], record.music(n, options.modulation))
    n.output(glass)
    mesh = record.sector("grooves", outline(), parent, math.radians(5.625), 32, 64)
    mesh.materials.append(material)

    label, _, _ = studio.dielectric("label", studio.linear("#e8dcc0"), 1.45, 0.36)
    z = record.Z_LABEL + 0.03
    for side in (1, -1):
        points = [(record.HOLE + 0.25, side * z), (record.LABEL, side * z)]
        record.sector(f"label{side}", points, parent, math.radians(90), 64, 4).materials.append(label)

    light, dark = CARDS[options.card]
    material, n = studio.new_material("card")
    x = n.add("ShaderNodeSeparateXYZ", {"Vector": n.add("ShaderNodeTexCoord").outputs["Object"]}).outputs[0]
    odd = n.math("MODULO", n.math("FLOOR", n.math("ADD", n.math("DIVIDE", x, STRIPE), 1000)), 2)
    strength = n.math("ADD", dark, n.math("MULTIPLY", odd, light - dark))
    n.output(n.add("ShaderNodeEmission", {"Color": (1, 1, 1), "Strength": strength}))

    card = bpy.data.meshes.new("card")
    e = 600
    card.from_pydata([(-e, -e, BEHIND), (e, -e, BEHIND), (e, e, BEHIND), (-e, e, BEHIND)], [], [(0, 1, 2, 3)])
    card.materials.append(material)
    studio.add_object("card", card, parent)
