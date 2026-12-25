"""A sleeve standing on a wide matt floor. The floor's light with and without it gives the share that the shadow takes."""

import bpy

import board
import studio

GAP = 0.2  # between sleeve and floor, as in the engine


def build(view, parent, options):
    if options.standing != "none":
        obj = board.slab(view, parent)
        if options.standing == "black":
            obj.data.materials.clear()
            material, n = studio.new_material("black")
            n.output(n.add("ShaderNodeBsdfDiffuse", {"Color": (0, 0, 0)}))
            obj.data.materials.append(material)
    y, reach = -view["package"]["height"] / 2 - GAP, 6000
    mesh = bpy.data.meshes.new("floor")
    mesh.from_pydata([(-reach, y, reach), (reach, y, reach), (reach, y, -reach), (-reach, y, -reach)], [], [(0, 1, 2, 3)])
    studio.add_object("floor", mesh, parent)
    material, n = studio.new_material("floor")
    # Of a middle grey, so that light going back and forth between floor and sleeve counts as in a room.
    n.output(n.add("ShaderNodeBsdfDiffuse", {"Color": (0.5, 0.5, 0.5)}))
    mesh.materials.append(material)
