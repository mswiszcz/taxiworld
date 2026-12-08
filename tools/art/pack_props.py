"""Street props and trees from the Poly Pro Universe pack, textured by the pack's own colour atlas.

Run: Blender --background --factory-startup --python tools/art/pack_props.py -- <models_dir> <textures_dir> <pack_src>

`<pack_src>` is the pack's `src` folder (FBX and Textures; never committed). Every model in `PROPS` and `TREES`
ends up on the pack's `T_SimpligonUniverse_02_A_01` swatch atlas, so the client samples that one texture, encoded as
`pack_props-1024/512.ktx2` in `<textures_dir>`; the GLBs carry UVs into it and white materials `pack_props` and
`pack_glow` (emissive, the faces the pack lights in `T_SimpligonUniverse_02_Emissive_03`).

Each prop in `PROPS` joins its parts, each turned by quarter turns so its back faces `back` and moved to `at`, then is
scaled by `scale`, centred on its footprint, lifted so its lowest point is at z = 0 and sunk `sink` below it. A tree keeps
the pack's origin, the ground line its trunk foot and roots are buried under, and sinks `TREE_SINK` deeper so a slope
shows no gap. Each prop in `FARS` also gets a far LOD `<name>_far.glb`: the near model fitted to its far triangle count. Parts textured from `OTHER_ATLAS` move each face to the nearest flat swatch of the atlas. Then ground
faces are dropped, the model fitted to its triangle budget, and every UV moved at least `MARGIN` texels inside its flat swatch so smaller atlas levels do not bleed the
neighbouring swatch in. Glowing faces are moved to the flat swatch nearest `LAMP_LIGHT`. Red faces of `ACCENTED`
props move to the white swatch with `_tint` 1. Tree crowns
(faces whose swatch hue is in `LEAF_HUES`) get `_tint` 1 and the trunk 0, so an instance tint colours only the crown. Crown faces then
move onto the atlas's white swatch and take one of three `CROWNS` colours (bushes and hedges, all foliage, `GREEN`) by their normal (underside, side, lit top),
as materials whose colour the client multiplies into the atlas. Each tree also gets a far LOD `<name>_far.glb`: its crown's
convex hull and a trunk, each face coloured like the nearest part of the near model.
"""

import colorsys
import math
import random
import os
import subprocess
import sys

import bmesh
import bpy
import numpy as np
from typing import NamedTuple

from mathutils import Matrix, Vector
from mathutils.bvhtree import BVHTree
from mathutils.interpolate import poly_3d_calc

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

from common import AO_ATTRIBUTE, bake_vertex_ao, export, tris_budget  # noqa: E402


class Part(NamedTuple):
    path: str
    at: tuple = (0.0, 0.0)
    back: float | None = None
    """Direction (radians) the part's tall back is turned towards, by quarter turns; None keeps the pack's facing."""
    turn: int = 0
    """Quarter turns for a part with no tall back, such as an A-board whose faces must look along X."""


class Prop(NamedTuple):
    parts: tuple
    scale: tuple = (1.0, 1.0, 1.0)
    foliage: bool = False
    """Every face is foliage, recoloured like a tree crown."""
    leaves: bool = False
    """Faces whose swatch hue is in `LEAF_HUES` are recoloured like a tree crown; petals and stones keep the atlas."""
    centred: bool = True
    """Footprint centred on the origin and lowest point at z = 0; False keeps the pack's origin."""
    sink: float = 0.0
    """Depth the model is sunk below z = 0 so a slope shows no gap under it."""


NATURE = "Environment/Nature/Generic/SM_Envr_Nature_"
PLAY = "Props/City/SM_Props_City_PlayGround_Equipment_"
SHED = "Props/City/SM_Props_Street_Sidewalk_Shed"
CHAIR = "Interiors/Shop/SM_Props_Interior_Shop_Restaurant_Chair_02.fbx"
BENCH_SCALE = 0.78
"""The pack bench is 2.5 m wide with a 0.64 m seat; at this scale a seated crowd figure's feet reach the ground."""
PROPS = {
    "bench": Prop((Part("Props/City/SM_Props_City_Park_Bench_01.fbx", back=math.pi),), scale=(BENCH_SCALE,) * 3),
    "bin": Prop((Part("Props/City/SM_Props_Street_Dustbin_01.fbx"),)),
    "bollard": Prop((Part("Props/City/SM_Props_Street_Bollard.fbx"),)),
    "lamp_post": Prop((Part("Props/City/SM_Props_City_Park_Light_01.fbx"),)),
    "cafe_set": Prop(
        (
            Part("Interiors/Shop/SM_Props_Interior_Shop_Restaurant_Table_02.fbx"),
            Part(CHAIR, (0.0, 0.55), math.pi / 2),
            Part(CHAIR, (0.0, -0.55), -math.pi / 2),
        )
    ),
    "parasol": Prop((Part("Props/City/SM_Props_City_Beach_Umbrella_03.fbx"),), (0.75, 0.75, 0.95)),
    "a_board": Prop((Part("Props/City/SM_Props_Street_ShopBoard_02.fbx", turn=1),)),
    "barrel": Prop((Part("Props/Farm/SM_Props_Farm_Barrel_Wood.fbx"),), (0.67, 0.67, 0.67)),
    "crate_stack": Prop((Part("Environment/Nature/Farm/SM_Props_Farm_Crate_Filled_Stall_01.fbx", back=math.pi),)),
    "bush": Prop((Part("Environment/Nature/Generic/SM_Envr_Nature_Plant_Bush_03.fbx"),), (1.05, 1.05, 0.7), True),
    "hedge": Prop((Part("Environment/Nature/Generic/SM_Envr_Nature_Plant_Bush_Fence.fbx"),), (0.44, 1.0, 1.0), True),
    "guard_rail": Prop((Part("Props/City/SM_Props_Street_Barrier_01.fbx"),), (0.775, 1.0, 1.0)),
    "road_barrier": Prop((Part("Props/Road/SM_Envr_Road_Props_Barrier_03.fbx", turn=1),), (1.0, 1.053, 1.0)),
    "traffic_cone": Prop((Part("Props/Road/SM_Envr_Road_Props_Cone_Small.fbx"),), (0.95, 0.95, 1.6)),
    "rock": Prop((Part(NATURE + "Rock_01.fbx"),), (0.55, 0.55, 0.55), sink=0.12),
    "rock_flat": Prop((Part(NATURE + "Rock_03.fbx"),), (0.6, 0.6, 0.6), sink=0.06),
    "grass_tuft": Prop((Part(NATURE + "Plant_Grass_05.fbx"),), sink=0.03, leaves=True),
    "grass_clump": Prop((Part(NATURE + "Plant_Grass_06.fbx"),), sink=0.03, leaves=True),
    "flowers_yellow": Prop((Part(NATURE + "Plant_Flower_Group_04.fbx"),), sink=0.03, leaves=True),
    "flowers_white": Prop((Part(NATURE + "Plant_Flower_Group_02.fbx"),), sink=0.03, leaves=True),
    "fern": Prop((Part(NATURE + "Plant_03.fbx"),), sink=0.03, leaves=True),
    "reeds": Prop((Part(NATURE + "Plant_Reed_03.fbx"),), sink=0.05, leaves=True),
    "play_slide": Prop((Part(PLAY + "01.fbx"),), sink=0.02),
    "play_swing": Prop((Part(PLAY + "Swing_01.fbx"),), sink=0.02),
    "play_seesaw": Prop((Part(PLAY + "SeeSaw.fbx"),), sink=0.02),
    "scaffold": Prop((Part(SHED + "_Scaffold_01.fbx", turn=1), Part(SHED + ".fbx", turn=1)), sink=0.02),
}
FARS = {"play_swing": 300, "scaffold": 300}
"""Props tall enough to be seen past the far LOD distance -> triangles of their far LOD."""
ACCENTED = {"parasol"}
"""Props whose red faces move to the white swatch with `_tint` 1, so the instance tint picks their accent colour."""
ACCENT_HUES = (340, 20)
LIT = "lit"
TREES = {
    "tree_round": "Environment/Nature/Generic/SM_Envr_Nature_Tree_03.fbx",
    "tree_tall": "Environment/Nature/Generic/SM_Envr_Nature_Tree_04.fbx",
    "tree_small": "Environment/Nature/Generic/SM_Envr_Nature_Tree_07.fbx",
    "tree_autumn": "Environment/Nature/Generic/SM_Envr_Nature_Tree_06.fbx",
}
GREEN = ("#1F8A5A", "#4CBB4A", "#9BE04F")
CROWNS = {
    "tree_round": GREEN,
    "tree_tall": GREEN,
    "tree_small": ("#D9468E", "#F27FB5", "#FFB3D5"),
    "tree_autumn": ("#A8431B", "#E57F1E", "#FFD84A"),
}
"""tree -> crown (underside, side, lit top) colours, the palette of the trees the pack replaced."""
LIT_Z = 0.72
UNDER_Z = -0.3
WHITE = "#FFFFFF"
ATLAS = "Textures/T_SimpligonUniverse_02_A_01.png"
OTHER_ATLAS = "Textures/T_SimpligonUniverse_01_A.png"
"""The pack's other swatch atlas: faces textured from it move to the nearest flat swatch of `ATLAS`."""
EMISSION = "Textures/T_SimpligonUniverse_02_Emissive_03.png"
SIZES = (1024, 512)
REPO = os.path.abspath(os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", ".."))
KTX2_ENCODER = os.path.join(REPO, "tools", "art", "ktx2.sh")

MARGIN = 4
SEARCH = 24
FLAT = 0.02
GLOW = 0.2
LAMP_LIGHT = "#FFC45A"
LEAF_HUES = (50, 170)
FOOT = 0.02
BACK_SHARE = 0.8
CROWN_TRIS = 170
TRUNK_SIDES = 5
TRUNK_BAND = (0.6, 1.6)
TRUNK_INTO_CROWN = 0.3
TREE_SINK = 0.08


def load_rgb(path):
    image = bpy.data.images.load(path)
    width, height = image.size
    pixels = np.empty(width * height * 4, dtype=np.float32)
    image.pixels.foreach_get(pixels)
    bpy.data.images.remove(image)
    return pixels.reshape(height, width, 4)[:, :, :3]


def texel(rgb, uv):
    height, width = rgb.shape[:2]
    return min(width - 1, max(0, int(uv[0] * width))), min(height - 1, max(0, int(uv[1] * height)))


def uv_of(rgb, x, y):
    height, width = rgb.shape[:2]
    return (x + 0.5) / width, (y + 0.5) / height


def flat(rgb, x, y, colour):
    height, width = rgb.shape[:2]
    if not (MARGIN <= x < width - MARGIN and MARGIN <= y < height - MARGIN):
        return False
    window = rgb[y - MARGIN : y + MARGIN + 1, x - MARGIN : x + MARGIN + 1]
    return bool(np.abs(window - colour).max() <= FLAT)


SPIRAL = sorted(((dx, dy) for dx in range(-SEARCH, SEARCH + 1) for dy in range(-SEARCH, SEARCH + 1)), key=lambda d: d[0] ** 2 + d[1] ** 2)


def settle(rgb, uv, cache):
    """`uv` moved to the nearest texel of the same colour at least `MARGIN` texels inside its flat swatch."""
    x, y = texel(rgb, uv)
    if (x, y) not in cache:
        colour = rgb[y, x]
        cache[(x, y)] = next((uv_of(rgb, x + dx, y + dy) for dx, dy in SPIRAL if flat(rgb, x + dx, y + dy, colour)), None)
    return cache[(x, y)] or uv


def swatch(rgb, target):
    """UV of the centre of the flat swatch nearest the colour `target`, in the atlas's own (sRGB) values."""
    stride = 8
    grid = rgb[stride // 2 :: stride, stride // 2 :: stride]
    distance = np.abs(grid - target).sum(axis=2)
    for index in np.argsort(distance, axis=None)[:4000]:
        row, col = np.unravel_index(index, distance.shape)
        x, y = col * stride + stride // 2, row * stride + stride // 2
        if flat(rgb, x, y, rgb[y, x]):
            return uv_of(rgb, x, y)
    sys.exit(f"no flat swatch near {np.round(target * 255)}")


def hex_rgb(color):
    return np.array([int(color[i : i + 2], 16) / 255 for i in (1, 3, 5)], dtype=np.float32)


def import_fbx(path, name):
    before = set(bpy.data.objects)
    bpy.ops.import_scene.fbx(filepath=path)
    added = [obj for obj in bpy.data.objects if obj not in before]
    meshes = [obj for obj in added if obj.type == "MESH"]
    bpy.ops.object.select_all(action="DESELECT")
    for obj in meshes:
        obj.select_set(True)
    bpy.context.view_layer.objects.active = meshes[0]
    bpy.ops.object.parent_clear(type="CLEAR_KEEP_TRANSFORM")
    for obj in added:
        if obj.type != "MESH":
            bpy.data.objects.remove(obj)
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    if len(meshes) > 1:
        bpy.ops.object.join()
    obj = bpy.context.view_layer.objects.active
    obj.name = obj.data.name = name
    return obj


def uses(obj, atlas):
    image = os.path.basename(atlas)
    return any(node.type == "TEX_IMAGE" and node.image and node.image.filepath.endswith(image) for mat in obj.data.materials if mat and mat.node_tree for node in mat.node_tree.nodes)


def transform(obj, matrix):
    obj.data.transform(matrix)
    obj.data.update()


def turn_back(obj, direction):
    """Turned by quarter turns so the centroid of its top `1 - BACK_SHARE` of height lies towards `direction`."""
    top = max(v.co.z for v in obj.data.vertices)
    high = [v.co for v in obj.data.vertices if v.co.z > top * BACK_SHARE]
    back = sum(high, Vector()) / len(high)
    quarter = round((direction - math.atan2(back.y, back.x)) / (math.pi / 2))
    transform(obj, Matrix.Rotation(quarter * math.pi / 2, 4, "Z"))


def centre(obj):
    xs, ys = ([v.co[axis] for v in obj.data.vertices] for axis in (0, 1))
    transform(obj, Matrix.Translation((-(min(xs) + max(xs)) / 2, -(min(ys) + max(ys)) / 2, 0)))


def stand(obj):
    """Lowest point at z = 0; the pack's own origin already sits at the centre of the base."""
    transform(obj, Matrix.Translation((0, 0, -min(v.co.z for v in obj.data.vertices))))


def drop_ground_faces(obj):
    bm = bmesh.new()
    bm.from_mesh(obj.data)
    doomed = [f for f in bm.faces if f.normal.z < -0.9 and all(v.co.z < FOOT for v in f.verts)]
    bmesh.ops.delete(bm, geom=doomed, context="FACES_ONLY")
    bm.to_mesh(obj.data)
    bm.free()


def face_uvs(obj):
    uv = obj.data.uv_layers.active.data
    return [tuple(sum((uv[i].uv for i in poly.loop_indices), Vector((0, 0))) / poly.loop_total) for poly in obj.data.polygons]


def set_face_uv(obj, poly, value):
    uv = obj.data.uv_layers.active.data
    for i in poly.loop_indices:
        uv[i].uv = value


def settle_uvs(obj, rgb):
    cache = {}
    uv = obj.data.uv_layers.active.data
    for loop in uv:
        loop.uv = settle(rgb, tuple(loop.uv), cache)
    stuck = sum(1 for value in cache.values() if value is None)
    if stuck:
        print(f"[pack] {obj.name}: {stuck} texels have no flat swatch around them")


def leafy(colour):
    hue, _, saturation = colorsys.rgb_to_hls(*colour)
    return LEAF_HUES[0] <= hue * 360 <= LEAF_HUES[1] and saturation > 0.05


def crown_faces(obj, rgb):
    return [leafy(rgb[y, x]) for x, y in (texel(rgb, uv) for uv in face_uvs(obj))]


def accent(obj, rgb):
    def red(colour):
        hue, _, saturation = colorsys.rgb_to_hls(*colour)
        return (hue * 360 >= ACCENT_HUES[0] or hue * 360 <= ACCENT_HUES[1]) and saturation > 0.3

    faces = [red(colour_of(rgb, uv)) for uv in face_uvs(obj)]
    white_uv = swatch(rgb, hex_rgb(WHITE))
    for poly, on in zip(obj.data.polygons, faces):
        if on:
            set_face_uv(obj, poly, white_uv)
    mark_crown(obj, faces)


def mark_crown(obj, crown):
    """`_tint` per vertex: 1 on any vertex of a crown face, 0 on the trunk."""
    values = [0.0] * len(obj.data.vertices)
    for poly, leaf in zip(obj.data.polygons, crown):
        if leaf:
            for i in poly.vertices:
                values[i] = 1.0
    obj.data.attributes.new("_tint", "FLOAT", "POINT").data.foreach_set("value", values)


def recolour(obj, rgb, crown, colours):
    """Crown faces onto the atlas's white swatch, each with the `colours` material its normal picks: lit tops, sides, undersides."""
    white_uv = swatch(rgb, hex_rgb(WHITE))
    white = colour_of(rgb, white_uv)
    first = len(obj.data.materials)
    for colour in colours:
        obj.data.materials.append(crown_material(colour, white))
    for poly, leaf in zip(obj.data.polygons, crown):
        if leaf:
            poly.material_index = first + (poly.normal.z > UNDER_Z) + (poly.normal.z > LIT_Z)
            set_face_uv(obj, poly, white_uv)


def crown_material(colour, white):
    name = f"crown_{colour[1:]}"
    if name in bpy.data.materials:
        return bpy.data.materials[name]
    mat = bpy.data.materials.new(name)
    linear = [c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4 for c in np.minimum(1.0, hex_rgb(colour) / white)]
    bsdf = mat.node_tree.nodes["Principled BSDF"]
    bsdf.inputs["Base Color"].default_value = (*linear, 1.0)
    bsdf.inputs["Roughness"].default_value = 0.8
    return mat


def colour_of(rgb, uv):
    x, y = texel(rgb, uv)
    return rgb[y, x]


def glow_faces(obj, emission):
    return [colour_of(emission, uv).max() > GLOW for uv in face_uvs(obj)]


def materials(obj, lit, rgb):
    solid = bpy.data.materials.get("pack_props") or bpy.data.materials.new("pack_props")
    glow = bpy.data.materials.get("pack_glow") or bpy.data.materials.new("pack_glow")
    solid.node_tree.nodes["Principled BSDF"].inputs["Base Color"].default_value = (1, 1, 1, 1)
    solid.node_tree.nodes["Principled BSDF"].inputs["Roughness"].default_value = 0.8
    bsdf = glow.node_tree.nodes["Principled BSDF"]
    bsdf.inputs["Emission Color"].default_value = (1, 1, 1, 1)
    bsdf.inputs["Emission Strength"].default_value = 1.0
    obj.data.materials.clear()
    obj.data.materials.append(solid)
    obj.data.materials.append(glow)
    target = swatch(rgb, hex_rgb(LAMP_LIGHT)) if any(lit) else None
    for poly, on in zip(obj.data.polygons, lit):
        poly.material_index = int(on)
        if on:
            set_face_uv(obj, poly, target)


def fit_budget(obj, budget):
    """Coplanar faces dissolved, never across a UV seam, then edges collapsed if the triangle count still does not fit."""
    for degrees in (0.5, 1, 2, 4, 8):
        if tris(obj) <= budget:
            break
        bm = bmesh.new()
        bm.from_mesh(obj.data)
        bmesh.ops.dissolve_limit(bm, angle_limit=math.radians(degrees), verts=bm.verts, edges=bm.edges, delimit={"UV", "MATERIAL"})
        bmesh.ops.triangulate(bm, faces=bm.faces)
        bm.to_mesh(obj.data)
        bm.free()
    if tris(obj) > budget:
        modifier = obj.modifiers.new("decimate", "DECIMATE")
        modifier.ratio = (budget - 4) / tris(obj)
        bpy.context.view_layer.objects.active = obj
        bpy.ops.object.modifier_apply(modifier=modifier.name)


def tris(obj):
    return sum(len(p.vertices) - 2 for p in obj.data.polygons)


def part(name, spec, pack, rgb, emission, other):
    obj = import_fbx(os.path.join(pack, "FBX", "Individual Assets", spec.path), name)
    moved = uses(obj, OTHER_ATLAS)
    lit = [False] * len(obj.data.polygons) if moved else glow_faces(obj, emission)
    obj.data.attributes.new(LIT, "INT8", "FACE").data.foreach_set("value", [int(on) for on in lit])
    if moved:
        move_atlas(obj, other, rgb)
    if spec.back is not None:
        turn_back(obj, spec.back)
    transform(obj, Matrix.Rotation(spec.turn * math.pi / 2, 4, "Z"))
    transform(obj, Matrix.Translation((*spec.at, 0)))
    return obj


def move_atlas(obj, other, rgb):
    """Each face onto the flat swatch of `rgb` nearest the colour it samples from `other`; reports the worst colour shift."""
    cache = {}
    worst = 0.0
    for poly, uv in zip(obj.data.polygons, face_uvs(obj)):
        colour = colour_of(other, uv)
        key = tuple(np.round(colour * 255).astype(int))
        if key not in cache:
            cache[key] = swatch(rgb, colour)
            worst = max(worst, float(np.abs(colour_of(rgb, cache[key]) - colour).max()))
        set_face_uv(obj, poly, cache[key])
    print(f"[pack] {obj.name}: {len(cache)} colours moved from {os.path.basename(OTHER_ATLAS)}, worst shift {worst * 255:.0f}/255")


def build(name, prop, pack, rgb, emission, other):
    pieces = [part(f"{name}_{i}", spec, pack, rgb, emission, other) for i, spec in enumerate(prop.parts)]
    bpy.ops.object.select_all(action="DESELECT")
    for piece in pieces:
        piece.select_set(True)
    bpy.context.view_layer.objects.active = pieces[0]
    if len(pieces) > 1:
        bpy.ops.object.join()
    obj = pieces[0]
    obj.name = obj.data.name = name
    transform(obj, Matrix.Diagonal((*prop.scale, 1)))
    if prop.centred:
        centre(obj)
        stand(obj)
    transform(obj, Matrix.Translation((0, 0, -prop.sink)))
    drop_ground_faces(obj)
    fit_budget(obj, tris_budget(f"{name}.glb")[1])
    settle_uvs(obj, rgb)
    lit = [bool(value.value) for value in obj.data.attributes[LIT].data]
    obj.data.attributes.remove(obj.data.attributes[LIT])
    materials(obj, lit, rgb)
    if prop.foliage or prop.leaves:
        recolour(obj, rgb, [True] * len(obj.data.polygons) if prop.foliage else crown_faces(obj, rgb), GREEN)
    if name in ACCENTED:
        accent(obj, rgb)
    return obj


def hull(name, points, budget):
    bm = bmesh.new()
    verts = [bm.verts.new(p) for p in points]
    bmesh.ops.convex_hull(bm, input=verts)
    bmesh.ops.delete(bm, geom=[v for v in bm.verts if not v.link_faces], context="VERTS")
    bmesh.ops.triangulate(bm, faces=bm.faces)
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.scene.collection.objects.link(obj)
    if len(mesh.polygons) > budget:
        modifier = obj.modifiers.new("decimate", "DECIMATE")
        modifier.ratio = budget / len(mesh.polygons)
        bpy.context.view_layer.objects.active = obj
        bpy.ops.object.modifier_apply(modifier=modifier.name)
    return obj


def trunk(name, bottom, top, radius):
    bm = bmesh.new()
    bmesh.ops.create_cone(bm, cap_ends=True, segments=TRUNK_SIDES, radius1=radius, radius2=radius * 0.6, depth=top - bottom)
    bmesh.ops.translate(bm, vec=(0, 0, (top + bottom) / 2), verts=bm.verts)
    bmesh.ops.delete(bm, geom=[f for f in bm.faces if f.normal.z < -0.9], context="FACES_ONLY")
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.scene.collection.objects.link(obj)
    return obj


def axis_bottom(obj):
    bvh = BVHTree.FromObject(obj, bpy.context.evaluated_depsgraph_get())
    hit, *_ = bvh.ray_cast(Vector((0.03, 0.02, -1)), Vector((0, 0, 1)))
    return hit.z if hit else min(v.co.z for v in obj.data.vertices)


def coloured_like(far, near, crown, want, rgb):
    """Each face of `far` takes the settled UV centre of the nearest `near` face whose crown flag is `want`."""
    keep = [i for i, leaf in enumerate(crown) if leaf == want]
    points = [near.data.vertices[v].co for i in keep for v in near.data.polygons[i].vertices]
    faces, offset = [], 0
    for i in keep:
        count = len(near.data.polygons[i].vertices)
        faces.append(list(range(offset, offset + count)))
        offset += count
    bvh = BVHTree.FromPolygons(points, faces)
    centres = face_uvs(near)
    far.data.uv_layers.new(name="UVMap")
    cache = {}
    for poly in far.data.polygons:
        _, _, index, _ = bvh.find_nearest(poly.center)
        set_face_uv(far, poly, settle(rgb, centres[keep[index]], cache))


def far_prop(name, near, budget, rgb):
    obj = near.copy()
    obj.data = near.data.copy()
    obj.name = obj.data.name = name
    bpy.context.scene.collection.objects.link(obj)
    fit_budget(obj, budget)
    settle_uvs(obj, rgb)
    return obj


def far_tree(name, near, crown, rgb, colours):
    leaves = [near.data.vertices[v].co.copy() for poly, leaf in zip(near.data.polygons, crown) if leaf for v in poly.vertices]
    canopy = hull(f"{name}_crown", leaves, CROWN_TRIS)
    coloured_like(canopy, near, crown, True, rgb)
    for mat in near.data.materials[:2]:
        canopy.data.materials.append(mat)
    recolour(canopy, rgb, [True] * len(canopy.data.polygons), colours)
    stem_points = [near.data.vertices[v].co for poly, leaf in zip(near.data.polygons, crown) if not leaf for v in poly.vertices if TRUNK_BAND[0] < near.data.vertices[v].co.z < TRUNK_BAND[1]]
    radius = float(np.median([Vector((c.x, c.y)).length for c in stem_points]))
    stem = trunk(f"{name}_trunk", -TREE_SINK, axis_bottom(canopy) + TRUNK_INTO_CROWN, radius)
    coloured_like(stem, near, crown, False, rgb)
    stem.data.materials.append(near.data.materials[0])
    for part, value in ((canopy, 1.0), (stem, 0.0)):
        part.data.attributes.new("_tint", "FLOAT", "POINT").data.foreach_set("value", [value] * len(part.data.vertices))
    bpy.ops.object.select_all(action="DESELECT")
    canopy.select_set(True)
    stem.select_set(True)
    bpy.context.view_layer.objects.active = canopy
    bpy.ops.object.join()
    canopy.name = canopy.data.name = name
    return canopy


SEEN_RAYS = 600
SEEN_SEED = 5


def seen_ao(obj, tree, top):
    """Mean `_ao` where rays from a ring of directions around the horizon first hit `obj`, the occlusion a player sees."""
    rng = random.Random(SEEN_SEED)
    ao = obj.data.attributes[AO_ATTRIBUTE].data
    total, hits = 0.0, 0
    for _ in range(SEEN_RAYS):
        azimuth, elevation = rng.uniform(0, 2 * math.pi), math.radians(rng.uniform(-10, 30))
        direction = Vector((math.cos(azimuth) * math.cos(elevation), math.sin(azimuth) * math.cos(elevation), math.sin(elevation)))
        aim = Vector((rng.uniform(-3, 3), rng.uniform(-3, 3), rng.uniform(0, top)))
        _, _, index, _ = tree.ray_cast(aim - direction * 40, direction)
        if index is not None:
            corners = obj.data.polygons[index].vertices
            total += sum(ao[i].value for i in corners) / len(corners)
            hits += 1
    return total / hits


def match_far_ao(far, near):
    """The far tree takes the occlusion of the nearest point on its near model, scaled so both read alike from outside."""
    graph = bpy.context.evaluated_depsgraph_get()
    near_bvh, far_bvh = BVHTree.FromObject(near, graph), BVHTree.FromObject(far, graph)
    source = near.data.attributes[AO_ATTRIBUTE].data
    target = far.data.attributes[AO_ATTRIBUTE].data
    for vertex in far.data.vertices:
        point, _, index, _ = near_bvh.find_nearest(vertex.co)
        corners = near.data.polygons[index].vertices
        weights = poly_3d_calc([near.data.vertices[i].co for i in corners], point)
        target[vertex.index].value = sum(weight * source[i].value for weight, i in zip(weights, corners))
    top = max(vertex.co.z for vertex in near.data.vertices)
    gain = seen_ao(near, near_bvh, top) / seen_ao(far, far_bvh, top)
    for vertex in far.data.vertices:
        target[vertex.index].value = min(1.0, target[vertex.index].value * gain)


def encode(pack, textures):
    for size in SIZES:
        path = os.path.join(textures, f"pack_props-{size}.ktx2")
        subprocess.run([KTX2_ENCODER, "color-uastc", os.path.join(pack, ATLAS), path, str(size)], check=True)
        print(f"[pack] {os.path.basename(path)} {os.path.getsize(path) / 1024:.1f} KB")


def main():
    models, textures, pack = sys.argv[sys.argv.index("--") + 1 :][:3]
    bpy.ops.wm.read_factory_settings(use_empty=True)
    rgb = load_rgb(os.path.join(pack, ATLAS))
    emission = load_rgb(os.path.join(pack, EMISSION))
    other = load_rgb(os.path.join(pack, OTHER_ATLAS))
    near = {name: build(name, prop, pack, rgb, emission, other) for name, prop in PROPS.items()}
    fars = {f"{name}_far": far_prop(f"{name}_far", near[name], budget, rgb) for name, budget in FARS.items()}
    for name, path in TREES.items():
        tree = build(name, Prop((Part(path),), centred=False, sink=TREE_SINK), pack, rgb, emission, other)
        crown = crown_faces(tree, rgb)
        fars[f"{name}_far"] = far_tree(f"{name}_far", tree, crown, rgb, CROWNS[name])
        mark_crown(tree, crown)
        recolour(tree, rgb, crown, CROWNS[name])
        near[name] = tree
    bake_vertex_ao([*near.values(), *fars.values()])
    for far, obj in fars.items():
        match_far_ao(obj, near[far.removesuffix("_far")])
    for name, obj in {**near, **fars}.items():
        export([obj], f"{name}.glb", texcoords=True)
    os.makedirs(textures, exist_ok=True)
    encode(pack, textures)
    print(f"[pack] models in {models}")


if __name__ == "__main__":
    main()
