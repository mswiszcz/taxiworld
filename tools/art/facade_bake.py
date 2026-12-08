"""Bake facade kit pieces into facade atlas tiles.

Run: Blender --background --factory-startup --python tools/art/facade_bake.py -- <facade_kit.glb> <out_dir> [size]
Writes one square RGBA lossless WebP per atlas row (default 512 px), each a front-on orthographic Cycles render of
one 4 m bay:

  sash.webp      kit_window          atlas row `sash`      (4 x 3.5 m)
  classical.webp kit_classical       atlas row `classical` (4 x 3.5 m)
  glass.webp     kit_glass           atlas row `glass`     (4 x 3.5 m)
  gothic.webp    kit_gothic          atlas row `gothic`    (4 x 5.25 m)
  shopfront.webp kit_shopfront       atlas row `shopfront` (4 x 4.2 m, sign band left empty for the shader)
  office.webp    kit_office          atlas row `office`    (4 x 3.5 m)
  arched.webp    kit_window_arched   atlas row `arched`    (4 x 3.5 m)
  dormer.webp    kit_dormer          atlas row `dormer`    (4 x 2.8 m of unrolled mansard slope)
  stucco_ground.webp  kit_stucco_ground   atlas row `stucco_ground`  (4 x 3.5 m)
  stucco_balcony.webp kit_stucco_balcony  atlas row `stucco_balcony` (4 x 3.5 m)
  mansion.webp        kit_mansion         atlas row `mansion`        (4 x 3.5 m)

and one sheet for the named shops, shops.webp: the SHOP_BAYS faces (kit_shop_<type>, 4 x 3.15 m), each rendered square
and scaled to SHOP_CELL px, SHOP_COLUMNS per row in SHOP_BAYS order. A second, emission-only render marks the
`shop_paint` faces; their alpha becomes 0.5 (everything else is opaque), so the client multiplies those pixels by the
shop's tint and keeps the display's own colours.

Top of the image is the top of the storey, left is -Y. The kit's `wall` faces (the wall plane around the openings
and the reveals) become a shadow catcher: wall pixels are transparent and the shadows and occlusion the relief throws
onto the wall become semi-transparent black. Neighbour bays are rendered too, so shadows tile across bay edges.
ImageMagick (`magick`) then quantises each tile to 256 colours, keeping its 8-bit alpha, and writes it as lossless
WebP.

The same bays are rendered a second time as surface maps, every surface lit only by an emission override:
R, G = the tangent-space normal's right (+Y) and up (+Z) components mapped to 0..1, B = ambient occlusion within
AO_DISTANCE, A = height, x from -RECESS (0) to PROUD (1), so the wall plane sits at WALL_LEVEL. The rows are stacked
in atlas order (rows without kit pieces stay flat, unoccluded and at wall level) into facade_maps.png next to the kit,
flipped vertically because compressed textures ignore flipY, then encoded with `ktx2.sh data` as
<out_dir>/maps-<tile>.ktx2, <tile> x 12 <tile> px, for every facade tile size in MAP_TILES.
"""

import math
import os
import subprocess
import sys
import tempfile

import bmesh
import bpy
from mathutils import Vector

ROWS = {
    "sash": ("kit_window", 3.5),
    "classical": ("kit_classical", 3.5),
    "glass": ("kit_glass", 3.5),
    "gothic": ("kit_gothic", 5.25),
    "shopfront": ("kit_shopfront", 4.2),
    "office": ("kit_office", 3.5),
    "arched": ("kit_window_arched", 3.5),
    "dormer": ("kit_dormer", 2.8),
    "stucco_ground": ("kit_stucco_ground", 3.5),
    "stucco_balcony": ("kit_stucco_balcony", 3.5),
    "mansion": ("kit_mansion", 3.5),
}
ATLAS_ORDER = (
    "sash",
    "classical",
    "glass",
    "gothic",
    "shopfront",
    "awning",
    "office",
    "arched",
    "dormer",
    "stucco_ground",
    "stucco_balcony",
    "mansion",
)
BAY = 4.0
SUN = Vector((-0.8, 0.45, -0.55))
AO_DISTANCE = 0.35
RECESS = 0.15
PROUD = 0.3
WALL_LEVEL = RECESS / (RECESS + PROUD)
FLAT_MAP = f"rgba(128,128,255,{WALL_LEVEL:.4f})"
MAP_TILES = (512, 256, 128)
SHOP_BAYS = ("grocer", "cafe", "bakery", "books", "florist", "fashion", "pub", "agent")
SHOP_FACE = 3.15
SHOP_COLUMNS = 4
SHOP_CELL = 256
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


def split_wall(piece, catcher):
    wall = piece.copy()
    wall.data = piece.data.copy()
    bpy.context.scene.collection.objects.link(wall)
    index = next(i for i, m in enumerate(piece.data.materials) if m.name.startswith("wall"))
    for target, keep in ((piece, False), (wall, True)):
        bm = bmesh.new()
        bm.from_mesh(target.data)
        bmesh.ops.delete(bm, geom=[f for f in bm.faces if (f.material_index == index) != keep], context="FACES")
        bm.to_mesh(target.data)
        bm.free()
    wall.is_shadow_catcher = catcher
    return wall


def emission_material(name):
    material = bpy.data.materials.new(name)
    nodes, links = material.node_tree.nodes, material.node_tree.links
    nodes.clear()
    emission = nodes.new("ShaderNodeEmission")
    output = nodes.new("ShaderNodeOutputMaterial")
    links.new(emission.outputs["Emission"], output.inputs["Surface"])
    return material, emission


def height_material():
    material, emission = emission_material("surface_height")
    nodes, links = material.node_tree.nodes, material.node_tree.links
    geometry = nodes.new("ShaderNodeNewGeometry")
    split = nodes.new("ShaderNodeSeparateXYZ")
    links.new(geometry.outputs["Position"], split.inputs[0])
    level = nodes.new("ShaderNodeMapRange")
    level.inputs["From Min"].default_value = -RECESS
    level.inputs["From Max"].default_value = PROUD
    links.new(split.outputs["X"], level.inputs["Value"])
    links.new(level.outputs["Result"], emission.inputs["Color"])
    return material


def map_material():
    material, emission = emission_material("surface_maps")
    nodes, links = material.node_tree.nodes, material.node_tree.links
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
    links.new(pack.outputs["Color"], emission.inputs["Color"])
    return material


def maps_setup(scene):
    scene.render.film_transparent = False
    scene.render.dither_intensity = 0
    scene.render.image_settings.color_mode = "RGB"
    scene.view_settings.view_transform = "Raw"
    scene.cycles.samples = 64
    scene.cycles.use_denoising = False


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


def bay(glb, root, height, size, catcher):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = scene_setup(size, height)
    bpy.ops.import_scene.gltf(filepath=glb)
    pieces = {o.name: o for o in bpy.context.selected_objects}
    piece = pieces.pop(root)
    for other in pieces.values():
        bpy.data.objects.remove(other)
    parts = [piece, split_wall(piece, catcher)]
    for side in (-1, 1):
        for part in parts:
            twin = part.copy()
            twin.location.y = side * BAY
            scene.collection.objects.link(twin)
    return scene


def bake(glb, row, root, height, out, size):
    scene = bay(glb, root, height, size, catcher=True)
    scene.render.filepath = os.path.join(out, f"{row}.png")
    bpy.ops.render.render(write_still=True)
    quantise(scene.render.filepath, os.path.join(out, f"{row}.webp"))
    print(f"[facade_bake] {row}.webp from {root} ({size} px, {BAY:g} x {height:g} m)")


def bake_maps(glb, row, root, height, out, size):
    scene = bay(glb, root, height, size, catcher=False)
    maps_setup(scene)
    renders = {}
    for name, material in (("maps", map_material()), ("height", height_material())):
        scene.view_layers[0].material_override = material
        scene.render.filepath = renders[name] = os.path.join(out, f"{row}_{name}.png")
        bpy.ops.render.render(write_still=True)
    tile = os.path.join(out, f"{row}_tile.png")
    subprocess.run(
        [
            "magick",
            renders["maps"],
            renders["height"],
            "-alpha",
            "off",
            "-compose",
            "CopyOpacity",
            "-composite",
            f"PNG32:{tile}",
        ],
        check=True,
    )
    print(f"[facade_bake] {row} maps from {root} ({size} px)")
    return tile


def stack_maps(tiles, size, atlas):
    rows = [tiles.get(row, f"xc:{FLAT_MAP}") for row in reversed(ATLAS_ORDER)]
    sources = [
        arg for tile in rows for arg in ("(", "-size", f"{size}x{size}", tile, "-resize", f"{size}x{size}!", ")")
    ]
    subprocess.run(["magick", *sources, "-append", "-flip", "+repage", f"PNG32:{atlas}"], check=True)


def encode_maps(atlas, out):
    for tile in MAP_TILES:
        target = os.path.join(out, f"maps-{tile}.ktx2")
        subprocess.run([KTX2, "data", atlas, target, f"{tile}x{tile * len(ATLAS_ORDER)}"], check=True)
        print(f"[facade_bake] {target} ({os.path.getsize(target) // 1024} KB)")


def bake_shop(glb, name, out, size):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = scene_setup(size, SHOP_FACE)
    bpy.ops.import_scene.gltf(filepath=glb)
    root = f"kit_shop_{name}"
    for other in [o for o in bpy.context.selected_objects if o.name != root]:
        bpy.data.objects.remove(other)
    piece = bpy.data.objects[root]
    colour = os.path.join(out, f"{name}_colour.png")
    scene.render.filepath = colour
    bpy.ops.render.render(write_still=True)
    tint, keep = emission_material("tint"), emission_material("keep")
    tint[1].inputs["Color"].default_value = (1, 1, 1, 1)
    keep[1].inputs["Color"].default_value = (0, 0, 0, 1)
    for slot in piece.material_slots:
        slot.material = tint[0] if slot.material.name.startswith("shop_paint") else keep[0]
    maps_setup(scene)
    mask = os.path.join(out, f"{name}_mask.png")
    scene.render.filepath = mask
    bpy.ops.render.render(write_still=True)
    tile = os.path.join(out, f"{name}_tile.png")
    subprocess.run(
        [
            "magick",
            colour,
            "(",
            mask,
            "-colorspace",
            "gray",
            "-evaluate",
            "multiply",
            "0.5",
            "-negate",
            ")",
            "-alpha",
            "off",
            "-compose",
            "CopyOpacity",
            "-composite",
            f"PNG32:{tile}",
        ],
        check=True,
    )
    print(f"[facade_bake] shop {name} from {root} ({size} px, {BAY:g} x {SHOP_FACE:g} m)")
    return tile


def bake_shops(glb, out, size):
    with tempfile.TemporaryDirectory() as scratch:
        tiles = [bake_shop(glb, name, scratch, size) for name in SHOP_BAYS]
        rows = [tiles[k : k + SHOP_COLUMNS] for k in range(0, len(tiles), SHOP_COLUMNS)]
        cell = f"{SHOP_CELL}x{SHOP_CELL}!"
        sources = [
            arg for row in rows for arg in ("(", *[a for t in row for a in (t, "-resize", cell)], "+append", ")")
        ]
        sheet = os.path.join(scratch, "shops.png")
        subprocess.run(["magick", *sources, "-append", "+repage", f"PNG32:{sheet}"], check=True)
        quantise(sheet, os.path.join(out, "shops.webp"))
    print(f"[facade_bake] shops.webp ({len(SHOP_BAYS)} bays, {SHOP_COLUMNS} x {len(rows)} cells of {SHOP_CELL} px)")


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
    bake_shops(glb, out, size)


main()
