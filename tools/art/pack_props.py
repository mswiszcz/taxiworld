"""Street props and trees from the Poly Pro Universe pack, textured by the pack's own colour atlas.

Run: Blender --background --factory-startup --python tools/art/pack_props.py -- <models_dir> <textures_dir> <pack_src>

`<pack_src>` is the pack's `src` folder (FBX and Textures; never committed). Every model in `PROPS` and `TREES`
uses the pack's `T_SimpligonUniverse_02_A_01` swatch atlas, so the client samples that one texture, encoded as
`pack_props-1024/512.ktx2` in `<textures_dir>`; the GLBs carry UVs into it and white materials `pack_props` and
`pack_glow` (emissive, the faces the pack lights in `T_SimpligonUniverse_02_Emissive_03`).

Each model is scaled to metres, lifted so its lowest point is at z = 0 (the pack's origin already sits at the centre
of the base or the trunk foot), turned with its back to -X if it is in `FACING_BACK`, its ground faces dropped, fitted
to its triangle budget, and every UV moved at least `MARGIN` texels inside its flat swatch so smaller atlas levels do not bleed the
neighbouring swatch in. Glowing faces are moved to the flat swatch nearest `LAMP_LIGHT`. Tree crowns
(faces whose swatch hue is in `LEAF_HUES`) get `_tint` 1 and the trunk 0, so an instance tint colours only the crown. Crown faces then
move onto the atlas's white swatch and take one of three `CROWNS` colours by their normal (underside, side, lit top),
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
from mathutils import Matrix, Vector
from mathutils.bvhtree import BVHTree
from mathutils.interpolate import poly_3d_calc

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

from common import AO_ATTRIBUTE, bake_vertex_ao, export, tris_budget  # noqa: E402

PROPS = {
    "bench": "Props/City/SM_Props_City_Park_Bench_01.fbx",
    "bin": "Props/City/SM_Props_Street_Dustbin_01.fbx",
    "bollard": "Props/City/SM_Props_Street_Bollard.fbx",
    "lamp_post": "Props/City/SM_Props_City_Park_Light_01.fbx",
}
TREES = {
    "tree_round": "Environment/Nature/Generic/SM_Envr_Nature_Tree_03.fbx",
    "tree_tall": "Environment/Nature/Generic/SM_Envr_Nature_Tree_04.fbx",
    "tree_small": "Environment/Nature/Generic/SM_Envr_Nature_Tree_07.fbx",
    "tree_autumn": "Environment/Nature/Generic/SM_Envr_Nature_Tree_06.fbx",
}
FACING_BACK = {"bench"}
"""Models turned so their tallest part (a bench back) is at -X, the side away from the street they face."""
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


def transform(obj, matrix):
    obj.data.transform(matrix)
    obj.data.update()


def face_street(obj):
    """Turned by quarter turns so the centroid of its top `1 - BACK_SHARE` of height lies towards -X."""
    top = max(v.co.z for v in obj.data.vertices)
    high = [v.co for v in obj.data.vertices if v.co.z > top * BACK_SHARE]
    back = sum(high, Vector()) / len(high)
    quarter = round((math.pi - math.atan2(back.y, back.x)) / (math.pi / 2))
    transform(obj, Matrix.Rotation(quarter * math.pi / 2, 4, "Z"))


def stand(obj):
    """Lowest point at z = 0; the pack's own origin already sits at the centre of the base or the trunk foot."""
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


def build(name, path, pack, rgb, emission):
    obj = import_fbx(os.path.join(pack, "FBX", "Individual Assets", path), name)
    if name in FACING_BACK:
        face_street(obj)
    stand(obj)
    drop_ground_faces(obj)
    fit_budget(obj, tris_budget(f"{name}.glb")[1])
    settle_uvs(obj, rgb)
    materials(obj, glow_faces(obj, emission), rgb)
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


def trunk(name, top, radius):
    bm = bmesh.new()
    bmesh.ops.create_cone(bm, cap_ends=True, segments=TRUNK_SIDES, radius1=radius, radius2=radius * 0.6, depth=top)
    bmesh.ops.translate(bm, vec=(0, 0, top / 2), verts=bm.verts)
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


def far_tree(name, near, crown, rgb, colours):
    leaves = [near.data.vertices[v].co.copy() for poly, leaf in zip(near.data.polygons, crown) if leaf for v in poly.vertices]
    canopy = hull(f"{name}_crown", leaves, CROWN_TRIS)
    coloured_like(canopy, near, crown, True, rgb)
    for mat in near.data.materials[:2]:
        canopy.data.materials.append(mat)
    recolour(canopy, rgb, [True] * len(canopy.data.polygons), colours)
    stem_points = [near.data.vertices[v].co for poly, leaf in zip(near.data.polygons, crown) if not leaf for v in poly.vertices if TRUNK_BAND[0] < near.data.vertices[v].co.z < TRUNK_BAND[1]]
    radius = float(np.median([Vector((c.x, c.y)).length for c in stem_points]))
    stem = trunk(f"{name}_trunk", axis_bottom(canopy) + TRUNK_INTO_CROWN, radius)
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
    near = {name: build(name, path, pack, rgb, emission) for name, path in PROPS.items()}
    fars = {}
    for name, path in TREES.items():
        tree = build(name, path, pack, rgb, emission)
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
