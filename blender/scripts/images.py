"""Reading and writing pictures, and the screen curve of the web engine, forwards and backwards."""

import os

import bpy
import numpy as np

SHOULDER = 0.8
SPAN = 1 - SHOULDER
LUMA = np.array((0.2126, 0.7152, 0.0722), np.float32)
BACKDROP = 0xC9 / 255, 0xC9 / 255, 0xC6 / 255


def load(path):
    """Pixels as stored, first row at the top, four channels."""
    image = bpy.data.images.load(os.path.abspath(path), check_existing=False)
    if not path.endswith(".exr"):
        image.colorspace_settings.name = "Non-Color"
        image.alpha_mode = "CHANNEL_PACKED"
    w, h = image.size
    data = np.empty(w * h * 4, np.float32)
    image.pixels.foreach_get(data)
    bpy.data.images.remove(image)
    return data.reshape(h, w, 4)[::-1].copy()


def save(path, rgb):
    h, w = rgb.shape[:2]
    image = bpy.data.images.new("out", w, h, alpha=False)
    image.colorspace_settings.name = "Non-Color"
    data = np.ones((h, w, 4), np.float32)
    data[..., :3] = np.clip(rgb, 0, 1)
    image.pixels.foreach_set(data[::-1].ravel())
    image.filepath_raw = os.path.abspath(path)
    image.file_format = "PNG"
    image.save()
    bpy.data.images.remove(image)


def to_srgb(c):
    c = np.clip(c, 0, 1)
    return np.where(c <= 0.0031308, 12.92 * c, 1.055 * np.maximum(c, 1e-6) ** (1 / 2.4) - 0.055)


def from_srgb(c):
    return np.where(c <= 0.04045, c / 12.92, ((c + 0.055) / 1.055) ** 2.4)


def before_shoulder(c):
    return np.where(c <= SHOULDER, c, SHOULDER - SPAN * np.log(1 - (np.minimum(c, 0.9999) - SHOULDER) / SPAN))


def show(c, stops=0.0):
    """Linear light to the screen, as the engine does it."""
    c = np.maximum(c, 0) * 2.0**stops
    c = c + 0.16 * np.maximum(c.max(-1, keepdims=True) - 1, 0)
    c = np.where(c < SHOULDER, c, SHOULDER + SPAN * (1 - np.exp(-(c - SHOULDER) / SPAN)))
    return to_srgb(c)


def reference(path):
    """A Cycles render over the backdrop, in linear light, and its coverage."""
    data = load(path)
    a = data[..., 3:]
    return data[..., :3] + (1 - a) * before_shoulder(from_srgb(np.array(BACKDROP, np.float32))), a[..., 0]


def web(folder, name):
    """Linear light of a web capture, from pictures taken at -3, 0 and +3 stops.

    Each pixel comes from the brightest picture in which it is still below the shoulder, so that dark areas are not read
    from a handful of 8-bit steps and highlights are not read from the flat end of the curve.
    """
    out = None
    for suffix, stops in ((".dark", -3), ("", 0), (".bright", 3)):
        path = os.path.join(folder, name + suffix + ".png")
        if not os.path.exists(path):
            continue
        shown = from_srgb(load(path)[..., :3])
        value = before_shoulder(shown) / 2.0**stops
        if out is None:
            out = value
        else:
            good = shown.max(-1, keepdims=True) < 0.75
            out = np.where(good, value, out)
    if out is None:
        raise FileNotFoundError(f"{folder}/{name}*.png")
    return out


def luminance(rgb):
    return rgb @ LUMA
