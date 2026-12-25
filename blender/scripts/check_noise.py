"""Measures the standard deviation of the shader noise that record.py uses for music, with the same settings.

    blender ... --python check_noise.py -- <folder for a temporary picture>
"""

import os
import sys

import bpy
import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import images  # noqa: E402
import studio  # noqa: E402

folder = os.path.abspath(sys.argv[sys.argv.index("--") + 1])
view = {"size": 512, "fov": 20, "camera": [0, 0, 100], "yaw": 0, "pitch": 0}
root = studio.start(view, 1, "CPU")
mesh = bpy.data.meshes.new("card")
mesh.from_pydata([(-20, -20, 0), (20, -20, 0), (20, 20, 0), (-20, 20, 0)], [], [(0, 1, 2, 3)])
studio.add_object("card", mesh, root)
material, n = studio.new_material("noise")
at = n.vector("MULTIPLY", n.add("ShaderNodeTexCoord").outputs["Object"], (4, 4, 4))
n.output(n.add("ShaderNodeEmission", {"Color": n.add("ShaderNodeTexNoise", {"Vector": at, "Scale": 1.0, "Detail": 2.0}, noise_dimensions="3D")}))
mesh.materials.append(material)
path = os.path.join(folder, "noise.exr")
studio.render(path)
data = images.load(path)[..., 0]
os.remove(path)
print(f"noise: mean {data.mean():.4f}, standard deviation {data.std():.4f}")
