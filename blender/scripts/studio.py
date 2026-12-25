"""The photo studio shared by all reference scenes: axes, camera, softboxes, room, materials and render settings.

Everything is written in the coordinates of the web engine: millimetres, front at +Z, up +Y, spine at -X. Blender's up is
+Z, so one matrix, WEB, turns web coordinates into Blender's. It is applied to the top of each hierarchy and nowhere else.

The light layout is the `studio` preset of packages/renderer/src/lightings.ts. The numbers are repeated here on purpose:
the reference must not run the code it is meant to check.
"""

import math

import bpy
import numpy as np
from mathutils import Matrix, Vector

# (x, y, z) in the web engine is (x, -z, y) in Blender.
WEB = Matrix.Rotation(math.pi / 2, 4, "X")

WARM, COOL, NEUTRAL = (1, 0.95, 0.87), (0.9, 0.95, 1), (1, 1, 1)
# position, width, height, intensity, falloff, feather, colour
SOFTBOXES = [
    ((0, 1250, 900), 1700, 1000, 1.2, 0.6, 0.25, NEUTRAL),
    ((-850, 330, 660), 210, 640, 17, 0.4, 0.045, WARM),
    ((860, 300, 650), 170, 580, 14, 0.4, 0.045, COOL),
    ((-760, -560, 720), 340, 260, 8, 0.4, 0.06, WARM),
    ((730, -580, 720), 340, 280, 8, 0.4, 0.06, COOL),
    ((-900, 260, -560), 300, 620, 1.3, 0.5, 0.2, WARM),
    ((900, 240, -560), 300, 620, 1.3, 0.5, 0.2, COOL),
]
ROOM_TOP, ROOM_BOTTOM = (0.13, 0.13, 0.137), (0.04, 0.0385, 0.037)
WHITE = 0.92
LUMA = np.array((0.2126, 0.7152, 0.0722))


def linear(hex_color):
    """An sRGB hex colour as linear light."""
    out = []
    for i in (1, 3, 5):
        v = int(hex_color[i : i + 2], 16) / 255
        out.append(v / 12.92 if v <= 0.04045 else ((v + 0.055) / 1.055) ** 2.4)
    return tuple(out)


def box_frame(position):
    """Axes of a softbox that faces the origin with its upper edge level: across, up, direction of its light."""
    direction = -Vector(position).normalized()
    across = Vector((0, 1, 0)).cross(direction).normalized()
    return across, direction.cross(across), direction


def light_scale():
    """Factor on all intensities that makes a white print facing the camera show WHITE.

    The light received from each box is summed over a fine grid of its surface, falloff included, with the inverse square
    law. That is slower than a closed formula and shares no step with the engine's.
    """
    received = 0.0
    steps = (np.arange(200) + 0.5) / 100 - 1
    u, v = np.meshgrid(steps, steps)
    for position, width, height, intensity, falloff, _, color in SOFTBOXES:
        across, up, direction = (np.array(a) for a in box_frame(position))
        p = np.array(position)[:, None, None] + across[:, None, None] * u * width / 2 + up[:, None, None] * v * height / 2
        r2 = (p * p).sum(0)
        cos_card = np.maximum(p[2], 0) / np.sqrt(r2)
        cos_box = np.maximum(-(p * direction[:, None, None]).sum(0), 0) / np.sqrt(r2)
        lamp = 1 - falloff * (u * u + v * v) / 2
        share = (lamp * cos_card * cos_box / (math.pi * r2)).mean() * width * height
        received += intensity * float(LUMA @ np.array(color)) * share
    room = float(LUMA @ ((np.array(ROOM_TOP) + np.array(ROOM_BOTTOM)) / 2))
    return (WHITE - room) / received


class Nodes:
    """A thin helper to write node trees as formulas."""

    def __init__(self, tree):
        self.tree = tree
        tree.nodes.clear()

    def add(self, kind, inputs=None, **props):
        node = self.tree.nodes.new(kind)
        for key, value in props.items():
            setattr(node, key, value)
        for key, value in (inputs or {}).items():
            self.set(node.inputs[key], value)
        return node

    def set(self, socket, value):
        if isinstance(value, bpy.types.NodeSocket):
            self.tree.links.new(value, socket)
        elif isinstance(value, bpy.types.Node):
            self.tree.links.new(value.outputs[0], socket)
        elif socket.type == "RGBA":
            socket.default_value = (*value[:3], 1)
        else:
            socket.default_value = value

    def math(self, operation, *values, clamp=False):
        node = self.add("ShaderNodeMath", operation=operation, use_clamp=clamp)
        for i, value in enumerate(values):
            self.set(node.inputs[i], value)
        return node.outputs[0]

    def vector(self, operation, *values):
        node = self.add("ShaderNodeVectorMath", operation=operation)
        for i, value in enumerate(values):
            self.set(node.inputs[i], value)
        return node.outputs[1] if operation in ("DOT_PRODUCT", "LENGTH") else node.outputs[0]

    def smoothstep(self, low, high, value):
        node = self.add("ShaderNodeMapRange", interpolation_type="SMOOTHSTEP")
        for key, v in (("Value", value), ("From Min", low), ("From Max", high), ("To Min", 0), ("To Max", 1)):
            self.set(node.inputs[key], v)
        return node.outputs[0]

    def output(self, shader, kind="ShaderNodeOutputMaterial"):
        self.set(self.add(kind).inputs["Surface"], shader)


def new_material(name):
    material = bpy.data.materials.new(name)
    return material, Nodes(material.node_tree)


def add_object(name, data, parent=None, matrix=None):
    obj = bpy.data.objects.new(name, data)
    bpy.context.scene.collection.objects.link(obj)
    if parent:
        obj.parent = parent
    if matrix is not None:
        obj.matrix_local = matrix
    return obj


def add_softboxes():
    scale = light_scale()
    for i, (position, width, height, intensity, falloff, feather, color) in enumerate(SOFTBOXES):
        half = (width / 2, height / 2)
        reach = 1 + 2.2 * feather  # the soft edge runs past the nominal size
        mesh = bpy.data.meshes.new(f"softbox{i}")
        x, y = half[0] * reach, half[1] * reach
        mesh.from_pydata([(-x, -y, 0), (x, -y, 0), (x, y, 0), (-x, y, 0)], [], [(0, 1, 2, 3)])
        across, up, direction = box_frame(position)
        place = Matrix((across, up, direction)).transposed().to_4x4()
        place.translation = position
        obj = add_object(f"softbox{i}", mesh, matrix=WEB @ place)
        obj.visible_camera = False
        obj.visible_shadow = False

        material, n = new_material(f"softbox{i}")
        at = n.add("ShaderNodeSeparateXYZ", {"Vector": n.add("ShaderNodeTexCoord").outputs["Object"]})
        amount, rim = 1.0, 0.0
        for axis, h in enumerate(half):
            q = n.math("ABSOLUTE", at.outputs[axis])
            # An edge blurred by a Gaussian. The logistic curve below follows the error function to within 1 %.
            edge = n.math("DIVIDE", n.math("SUBTRACT", h, q), feather * h)
            seen = n.math("DIVIDE", 1.0, n.math("ADD", 1.0, n.math("EXPONENT", n.math("MULTIPLY", edge, -2.406))))
            amount = n.math("MULTIPLY", amount, seen)
            share = n.math("MINIMUM", n.math("DIVIDE", q, h), 1.0)
            rim = n.math("ADD", rim, n.math("MULTIPLY", share, share))
        lamp = n.math("SUBTRACT", 1.0, n.math("MULTIPLY", rim, falloff / 2))
        front = n.math("SUBTRACT", 1.0, n.add("ShaderNodeNewGeometry").outputs["Backfacing"])
        strength = n.math("MULTIPLY", n.math("MULTIPLY", amount, lamp), n.math("MULTIPLY", front, intensity * scale))
        glow = n.add("ShaderNodeEmission", {"Color": color, "Strength": strength})
        # Added to whatever is behind: a box never hides the room or another box, as in the engine.
        n.output(n.add("ShaderNodeAddShader", {0: glow, 1: n.add("ShaderNodeBsdfTransparent")}))
        material.cycles.emission_sampling = "FRONT"
        mesh.materials.append(material)
    return scale


def add_room(drape=True):
    """A vertical gradient. The side of the camera is draped in black, for every kind of ray."""
    world = bpy.data.worlds.new("room")
    bpy.context.scene.world = world
    n = Nodes(world.node_tree)
    d = n.add("ShaderNodeSeparateXYZ", {"Vector": n.add("ShaderNodeTexCoord").outputs["Generated"]})
    up, towards_camera = d.outputs[2], n.math("MULTIPLY", d.outputs[1], -1.0)
    mix = n.add("ShaderNodeMix", data_type="RGBA")
    n.set(mix.inputs[0], n.smoothstep(-1, 1, up))
    n.set(mix.inputs[6], ROOM_BOTTOM)
    n.set(mix.inputs[7], ROOM_TOP)
    strength = 1.0
    if drape:
        strength = n.math("SUBTRACT", 1.0, n.math("MULTIPLY", n.smoothstep(0.86, 0.985, towards_camera), 0.88))
    n.output(n.add("ShaderNodeBackground", {"Color": mix.outputs[2], "Strength": strength}), "ShaderNodeOutputWorld")
    world.cycles.sampling_method = "MANUAL"
    world.cycles.sample_map_resolution = 512


def add_camera(view):
    camera = bpy.data.cameras.new("camera")
    camera.sensor_fit = "VERTICAL"
    camera.angle = math.radians(view["fov"])
    camera.clip_start, camera.clip_end = 1, 10000
    obj = add_object("camera", camera, matrix=WEB @ Matrix.Translation(view["camera"]))
    bpy.context.scene.camera = obj


def add_product(view):
    """The empty that carries the product: turned by its yaw, then its pitch, in front of the fixed camera."""
    turn = Matrix.Rotation(math.radians(view["pitch"]), 4, "X") @ Matrix.Rotation(math.radians(view["yaw"]), 4, "Y")
    return add_object("product", None, matrix=WEB @ turn)


def spread_to_roughness(deviation):
    """Blender's roughness for a surface whose slopes vary by the given standard deviation in each direction.

    Microfacet widths are alpha = sqrt(2) x deviation, and Blender squares its roughness to get alpha.
    """
    return math.sqrt(math.sqrt(2) * deviation)


def dielectric(name, color, ior, deviation, coat="ggx"):
    """A coloured body under a clear coat: ink on coated board, paper, or record compound."""
    material, n = new_material(name)
    if coat == "beckmann":
        # The same coat with a Gaussian spread of slopes, which has no long tails. Fresnel is taken at the mean slope.
        mirror = n.add(
            "ShaderNodeBsdfAnisotropic",
            {"Color": (1, 1, 1), "Roughness": spread_to_roughness(deviation)},
            distribution="BECKMANN",
        )
        body = n.add("ShaderNodeBsdfDiffuse", {"Color": color})
        n.output(n.add("ShaderNodeMixShader", {0: n.add("ShaderNodeFresnel", {"IOR": ior}), 1: body, 2: mirror}))
        return material, n, mirror
    bsdf = n.add(
        "ShaderNodeBsdfPrincipled",
        {"Base Color": color, "Roughness": spread_to_roughness(deviation), "IOR": ior},
    )
    n.output(bsdf)
    return material, n, bsdf


def start(view, samples, device, drape=True):
    """An empty scene with studio and camera. Returns the product's root."""
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    scene.unit_settings.system = "METRIC"
    scene.unit_settings.scale_length = 0.001
    scene.unit_settings.length_unit = "MILLIMETERS"
    scene.render.engine = "CYCLES"
    scene.render.resolution_x = scene.render.resolution_y = view["size"]
    scene.render.film_transparent = True
    cycles = scene.cycles
    cycles.samples = samples
    cycles.use_adaptive_sampling = False
    # No denoiser and no clamping: both would change the brightness and width of highlights.
    cycles.use_denoising = False
    cycles.sample_clamp_direct = cycles.sample_clamp_indirect = 0
    cycles.caustics_reflective = cycles.caustics_refractive = True
    cycles.blur_glossy = 0
    cycles.max_bounces = 12
    cycles.diffuse_bounces, cycles.glossy_bounces, cycles.transparent_max_bounces = 4, 8, 32
    scene.view_settings.view_transform = "Standard"
    scene.view_settings.look = "None"
    use_device(device)
    add_softboxes()
    add_room(drape)
    add_camera(view)
    return add_product(view)


def use_device(device):
    scene = bpy.context.scene
    preferences = bpy.context.preferences.addons["cycles"].preferences
    if device == "GPU":
        for kind in ("HIP", "OPTIX", "CUDA", "ONEAPI", "METAL"):
            try:
                preferences.compute_device_type = kind
            except TypeError:
                continue
            preferences.refresh_devices()
            found = [d for d in preferences.devices if d.type == kind]
            if found:
                for d in preferences.devices:
                    d.use = d.type == kind
                scene.cycles.device = "GPU"
                print("rendering on", kind, [d.name for d in found])
                return
    scene.cycles.device = "CPU"
    scene.render.threads_mode = "FIXED"
    scene.render.threads = 8
    print("rendering on the processor, 8 threads")


def render(path):
    settings = bpy.context.scene.render.image_settings
    settings.file_format = "OPEN_EXR"
    settings.color_mode = "RGBA"
    settings.color_depth = "16"
    settings.exr_codec = "ZIP"
    bpy.context.scene.render.filepath = path
    bpy.ops.render.render(write_still=True)
