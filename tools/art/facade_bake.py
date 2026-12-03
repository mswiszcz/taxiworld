"""Bake facade kit pieces into facade atlas tiles.

Run: Blender --background --factory-startup --python tools/art/facade_bake.py -- <facade_kit.glb> <out_dir> [size]
Writes one square RGBA lossless WebP per atlas row (default 512 px), each a front-on orthographic Cycles render of
one 4 m bay:

  sash.webp      kit_window          atlas row `sash`      (4 x 3.5 m)
  arched.webp    kit_window_arched   atlas row `arched`    (4 x 3.5 m)
  shopfront.webp kit_shopfront       atlas row `shopfront` (4 x 4.2 m, sign band left empty for the shader)

Top of the image is the top of the storey, left is -Y. The wall is a shadow catcher: wall pixels are transparent and
the shadows and occlusion the relief throws onto the wall become semi-transparent black. Neighbour bays are rendered
too, so shadows tile across bay edges. ImageMagick (`magick`) then quantises each tile to 256 colours, keeping its
8-bit alpha, and writes it as lossless WebP: 22, 22 and 42 KB at 512 px.
"""

import math
import os
import subprocess
import sys

import bpy
from mathutils import Vector

ROWS = {
    "sash": ("kit_window", 3.5),
    "arched": ("kit_window_arched", 3.5),
    "shopfront": ("kit_shopfront", 4.2),
}
BAY = 4.0
SUN = Vector((-0.8, 0.45, -0.55))


def scene_setup(size, height):
    scene = bpy.context.scene
    scene.render.engine = "CYCLES"
    scene.cycles.samples = 128
    scene.cycles.use_denoising = True
    scene.render.film_transparent = True
    scene.view_settings.view_transform = "Standard"
    scene.render.image_settings.file_format = "PNG"
    scene.render.image_settings.color_mode = "RGBA"
    scene.render.resolution_x = size
    scene.render.resolution_y = size
    scene.render.pixel_aspect_x = BAY
    scene.render.pixel_aspect_y = height
    world = bpy.data.worlds.new("studio")
    world.node_tree.nodes["Background"].inputs[0].default_value = (1, 1, 1, 1)
    world.node_tree.nodes["Background"].inputs[1].default_value = 0.6
    scene.world = world
    sun = bpy.data.objects.new("sun", bpy.data.lights.new("sun", "SUN"))
    sun.data.energy = 1.25
    sun.data.angle = math.radians(8)
    sun.rotation_euler = SUN.normalized().to_track_quat("-Z", "Y").to_euler()
    scene.collection.objects.link(sun)
    camera = bpy.data.objects.new("camera", bpy.data.cameras.new("camera"))
    camera.data.type = "ORTHO"
    camera.data.sensor_fit = "HORIZONTAL"
    camera.data.ortho_scale = BAY
    camera.location = (10, 0, height / 2)
    camera.rotation_euler = Vector((-1, 0, 0)).to_track_quat("-Z", "Y").to_euler()
    scene.collection.objects.link(camera)
    scene.camera = camera
    return scene


def wall(height):
    mesh = bpy.data.meshes.new("wall")
    mesh.from_pydata(
        [(0, -3 * BAY, -1), (0, 3 * BAY, -1), (0, 3 * BAY, height + 1), (0, -3 * BAY, height + 1)], [], [(0, 1, 2, 3)]
    )
    obj = bpy.data.objects.new("wall", mesh)
    obj.is_shadow_catcher = True
    bpy.context.scene.collection.objects.link(obj)


def quantise(render, webp):
    subprocess.run(
        [
            "magick",
            render,
            "-dither",
            "None",
            "-colors",
            "256",
            "-define",
            "webp:lossless=true",
            "-define",
            "webp:exact=true",
            "-define",
            "webp:method=6",
            webp,
        ],
        check=True,
    )
    os.remove(render)


def bake(glb, row, root, height, out, size):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = scene_setup(size, height)
    bpy.ops.import_scene.gltf(filepath=glb)
    pieces = {o.name: o for o in bpy.context.selected_objects}
    piece = pieces.pop(root)
    for other in pieces.values():
        bpy.data.objects.remove(other)
    for side in (-1, 1):
        twin = piece.copy()
        twin.location.y = side * BAY
        scene.collection.objects.link(twin)
    wall(height)
    scene.render.filepath = os.path.join(out, f"{row}.png")
    bpy.ops.render.render(write_still=True)
    quantise(scene.render.filepath, os.path.join(out, f"{row}.webp"))
    print(f"[facade_bake] {row}.webp from {root} ({size} px, {BAY:g} x {height:g} m)")


def main():
    args = sys.argv[sys.argv.index("--") + 1 :]
    glb, out = args[0], args[1]
    size = int(args[2]) if len(args) > 2 else 512
    os.makedirs(out, exist_ok=True)
    for row, (root, height) in ROWS.items():
        bake(glb, row, root, height, out, size)


main()
