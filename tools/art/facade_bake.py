"""Bake facade kit pieces into facade atlas tiles.

Run: Blender --background --factory-startup --python tools/art/facade_bake.py -- <facade_kit.glb> <out_dir> [size]
Writes one square RGBA PNG per atlas row (default 512 px), each a front-on orthographic Cycles render of one 4 m bay:

  sash.png       kit_window          atlas row `sash`      (4 x 3.5 m)
  arched.png     kit_window_arched   atlas row `arched`    (4 x 3.5 m)
  shopfront.png  kit_shopfront       atlas row `shopfront` (4 x 4.2 m, sign band left empty for the shader)

Top of the image is the top of the storey, left is -Y. The wall is a shadow catcher: wall pixels are transparent and
the shadows and occlusion the relief throws onto the wall become semi-transparent black. Neighbour bays are rendered
too, so shadows tile across bay edges. ImageMagick (`magick`) then quantises each tile to 256 colours, keeping its
8-bit alpha, which cuts the files to about a quarter.

The same bays are rendered a second time as surface maps, every surface lit only by an emission override:
R, G = the tangent-space normal's right (+Y) and up (+Z) components mapped to 0..1, B = ambient occlusion within
AO_DISTANCE, A = 1. The rows are stacked in atlas order (rows without kit pieces stay flat and unoccluded) into
facade_maps.png next to the kit, flipped vertically because compressed textures ignore flipY, then encoded with
`ktx2.sh data` as <out_dir>/maps-<tile>.ktx2, <tile> x 8 <tile> px, for every facade tile size in MAP_TILES.
"""

import math
import os
import subprocess
import sys
import tempfile

import bpy
from mathutils import Vector

ROWS = {
    "sash": ("kit_window", 3.5),
    "arched": ("kit_window_arched", 3.5),
    "shopfront": ("kit_shopfront", 4.2),
}
ATLAS_ORDER = ("sash", "classical", "glass", "gothic", "shopfront", "awning", "office", "arched")
BAY = 4.0
SUN = Vector((-0.8, 0.45, -0.55))
AO_DISTANCE = 0.35
FLAT_MAP = "rgb(128,128,255)"
MAP_TILES = (512, 256, 128)
KTX2 = os.path.join(os.path.dirname(os.path.abspath(__file__)), "ktx2.sh")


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


def wall(height, catcher=True):
    mesh = bpy.data.meshes.new("wall")
    mesh.from_pydata(
        [(0, -3 * BAY, -1), (0, 3 * BAY, -1), (0, 3 * BAY, height + 1), (0, -3 * BAY, height + 1)], [], [(0, 1, 2, 3)]
    )
    obj = bpy.data.objects.new("wall", mesh)
    obj.is_shadow_catcher = catcher
    bpy.context.scene.collection.objects.link(obj)


def map_material():
    material = bpy.data.materials.new("surface_maps")
    nodes, links = material.node_tree.nodes, material.node_tree.links
    nodes.clear()
    geometry = nodes.new("ShaderNodeNewGeometry")
    encode = nodes.new("ShaderNodeVectorMath")
    encode.operation = "MULTIPLY_ADD"
    encode.inputs[1].default_value = (0.5, 0.5, 0.5)
    encode.inputs[2].default_value = (0.5, 0.5, 0.5)
    links.new(geometry.outputs["Normal"], encode.inputs[0])
    split = nodes.new("ShaderNodeSeparateXYZ")
    links.new(encode.outputs["Vector"], split.inputs[0])
    occlusion = nodes.new("ShaderNodeAmbientOcclusion")
    occlusion.samples = 32
    occlusion.inputs["Distance"].default_value = AO_DISTANCE
    pack = nodes.new("ShaderNodeCombineColor")
    links.new(split.outputs["Y"], pack.inputs[0])
    links.new(split.outputs["Z"], pack.inputs[1])
    links.new(occlusion.outputs["AO"], pack.inputs[2])
    emission = nodes.new("ShaderNodeEmission")
    links.new(pack.outputs["Color"], emission.inputs["Color"])
    output = nodes.new("ShaderNodeOutputMaterial")
    links.new(emission.outputs["Emission"], output.inputs["Surface"])
    return material


def maps_setup(scene):
    scene.view_layers[0].material_override = map_material()
    scene.render.film_transparent = False
    scene.render.dither_intensity = 0
    scene.render.image_settings.color_mode = "RGB"
    scene.view_settings.view_transform = "Raw"
    scene.cycles.samples = 64
    scene.cycles.use_denoising = False


def quantise(path):
    subprocess.run(
        ["magick", path, "-dither", "None", "-colors", "256", "-define", "png:compression-level=9", f"PNG32:{path}"],
        check=True,
    )


def bay(glb, root, height, size):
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
    return scene


def bake(glb, row, root, height, out, size):
    scene = bay(glb, root, height, size)
    wall(height)
    scene.render.filepath = os.path.join(out, f"{row}.png")
    bpy.ops.render.render(write_still=True)
    quantise(scene.render.filepath)
    print(f"[facade_bake] {row}.png from {root} ({size} px, {BAY:g} x {height:g} m)")


def bake_maps(glb, row, root, height, out, size):
    scene = bay(glb, root, height, size)
    wall(height, catcher=False)
    maps_setup(scene)
    scene.render.filepath = os.path.join(out, f"{row}_maps.png")
    bpy.ops.render.render(write_still=True)
    print(f"[facade_bake] {row} maps from {root} ({size} px)")
    return scene.render.filepath


def stack_maps(tiles, size, atlas):
    rows = [tiles.get(row, f"xc:{FLAT_MAP}") for row in reversed(ATLAS_ORDER)]
    sources = [
        arg for tile in rows for arg in ("(", "-size", f"{size}x{size}", tile, "-resize", f"{size}x{size}!", ")")
    ]
    subprocess.run(["magick", *sources, "-append", "-flip", "+repage", "-alpha", "off", f"PNG24:{atlas}"], check=True)


def encode_maps(atlas, out):
    for tile in MAP_TILES:
        target = os.path.join(out, f"maps-{tile}.ktx2")
        subprocess.run([KTX2, "data", atlas, target, f"{tile}x{tile * len(ATLAS_ORDER)}"], check=True)
        print(f"[facade_bake] {target} ({os.path.getsize(target) // 1024} KB)")


def main():
    args = sys.argv[sys.argv.index("--") + 1 :]
    glb, out = args[0], args[1]
    size = int(args[2]) if len(args) > 2 else 512
    os.makedirs(out, exist_ok=True)
    for row, (root, height) in ROWS.items():
        bake(glb, row, root, height, out, size)
    with tempfile.TemporaryDirectory() as scratch:
        tiles = {row: bake_maps(glb, row, root, height, scratch, size) for row, (root, height) in ROWS.items()}
        atlas = os.path.join(os.path.dirname(os.path.abspath(glb)), "facade_maps.png")
        stack_maps(tiles, size, atlas)
    encode_maps(atlas, out)


main()
