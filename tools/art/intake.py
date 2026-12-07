"""Model intake: one Tripo GLB in, one game-ready GLB out, checked against tools/art/budgets.json.

Run: Blender --background --factory-startup --python tools/art/intake.py -- <input.glb> [options]
     npm run art:intake -- tools/art/tripo/models/body_base_male.glb

The asset name is the file name and must be in the Tripo Queue (`intake_core.QUEUE`). The pure rules live in
`intake_core.py`; the delivery checklist is docs/art/Model Delivery.md.

Every asset: import, stand it in the contract frame (+X forward, Z up, feet on z = 0), decimate to the family budget,
unwrap into its slot of the shared atlas and bake the Tripo base colour there (Cycles Emit), rename to the contract and
export `<out>/models/<name>.glb` with UVs and an untextured white material. The atlas is `<source>/<atlas>_atlas.png`,
encoded to `<out>/textures/<atlas>-{1024,512,256}.ktx2` for the character kit and to
`<out>/textures/crowd-{1024,512}.ktx2` for the crowd.

Bodies: scaled to 1.75 m (male) or 1.68 m (female), facing checked, 18-bone armature fitted from the mesh, rigid
segment weights, expression and eye and mouth preset shape keys when the file carries the face parts `eye_l`, `eye_r`,
`brow_l`, `brow_r` and `mouth` (objects of those names, or else the loose shells of the body mesh that
`intake_core.face_shells` recognises), nose preset keys when it carries the optional object `nose`, and mitten-hand shape
keys. Pieces (hair, hats, tops, ...) are delivered already fitted on the base body; they are checked against it, then
weighted to the same skeleton. A piece fitted on the male body is also refitted to the female skeleton as `<name>_f.glb`;
with `--body female` intake writes only `<name>_f.glb`. A kind of `intake_core.MALE_ONLY` (beards) has no female file:
it is not refitted and `--body female` is refused. Animals are staged to `<source>/animals/<name>.glb`.

Crowd figures (`ped_<name>`): a whole dressed figure, stood like a body and never split into face parts. The same model
is decimated to a near and a far mesh, both unwrapped into the figure's cell of the `crowd` atlas and baked together.
The far mesh gets `intake_core.FAR_SHARE` of the cell and the front of the near head `intake_core.FACE_TEXELS` times
the texel density of the body (`intake_core.texel_scales`). `intake_core.colour_zones` sorts the faces into skin, hair,
top, bottom and detail; the zone texels turn neutral grey (`intake_core.neutral_texel`), the texels no face covers
take the colour of the nearest one that is covered, each zone gets its own white material and the colours the zones
had go to `asset.extras.zones`. Both meshes are rigged as a body, without shape keys, and written to `<out>/models/` as
`<name>.glb` and `<name>_far.glb`.
"""

import argparse
import json
import math
import os
import re
import shutil
import subprocess
import sys

import bmesh
import bpy
import numpy as np
from mathutils import Color, Matrix, Vector
from mathutils.bvhtree import BVHTree

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

import intake_core as core  # noqa: E402
from contract import art_check, publish, staging  # noqa: E402
from common import BUDGETS, descendants, hex_color, reset_scene, triangles  # noqa: E402

REPO = os.path.abspath(os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", ".."))
PAD = 6
MARGIN = 4
UNBAKED = (0.18, 0.18, 0.18, 1.0)
KTX2_SIZES = {"character_kit": (1024, 512, 256), "crowd": (1024, 512)}
KTX2_ENCODER = os.path.join(REPO, "tools", "art", "ktx2.sh")
POINT_LIMIT = 60000
WELD = 1e-5
BAKE_LIMIT = 60000
SURFACE_LIMIT = 6000
CROWD_ANGLE = 89
CROWD_PAD = 4
TEXEL_SAMPLE = 48
CAGE_START = 0.002
CHART_STEP = 4.0
FACE_COLOURS = {"eye": "#141418", "brow": "#2A1A12", "mouth": "#5A1E1E", "nose": "#FFFFFF"}
FACE_PART = re.compile(rf"^({'|'.join((*core.FACE_PARTS, core.NOSE))})(\.\d+)?$")


def fail(message):
    sys.exit(f"intake: {message}")


def parse():
    argv = sys.argv[sys.argv.index("--") + 1 :] if "--" in sys.argv else []
    parser = argparse.ArgumentParser(prog="intake")
    parser.add_argument("input", help="the Tripo GLB; its file name is the asset name")
    parser.add_argument("--out", default=os.path.join(REPO, "client", "public"), help="public root: models/ and textures/")
    parser.add_argument("--source", default=os.path.join(REPO, "tools", "art", "source"), help="atlas PNGs")
    parser.add_argument("--facing", default="+X", choices=sorted(core.FACING_TURN), help="where the model looks in Blender after import")
    parser.add_argument("--body", default="male", choices=("male", "female"), help="base body a piece was fitted on")
    parser.add_argument("--height", type=float, help="animals: height in metres")
    return parser.parse_args(argv)


def select_only(*objects, active=None):
    bpy.ops.object.select_all(action="DESELECT")
    for obj in objects:
        obj.select_set(True)
    bpy.context.view_layer.objects.active = active or objects[0]


def import_meshes(path):
    """Import a GLB and return its meshes unparented, with the node transforms baked into the vertices."""
    before = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=path)
    fresh = [obj for obj in bpy.data.objects if obj not in before]
    meshes = [obj for obj in fresh if obj.type == "MESH"]
    for obj in meshes:
        world = obj.matrix_world.copy()
        obj.parent = None
        obj.data.transform(world)
        obj.matrix_world = Matrix.Identity(4)
    for obj in fresh:
        if obj not in meshes:
            bpy.data.objects.remove(obj)
    if not meshes:
        fail(f"{path} has no mesh")
    return meshes


def triangle_corners(mesh):
    mesh.calc_loop_triangles()
    vertices = np.empty(len(mesh.vertices) * 3, dtype=np.float64)
    mesh.vertices.foreach_get("co", vertices)
    corners = np.empty(len(mesh.loop_triangles) * 3, dtype=np.int64)
    mesh.loop_triangles.foreach_get("vertices", corners)
    return vertices.reshape(-1, 3)[corners.reshape(-1, 3)]


def points_of(objects):
    """POINT_LIMIT surface points spread by area over the objects' triangles, however many triangles they have, so a
    slice through a large low-poly triangle is sampled across its full width and a raw scan costs no more than a kit
    mesh. Seeded, so a delivery always gives the same landmarks."""
    corners = np.concatenate([triangle_corners(obj.data) for obj in objects])
    a, b, c = corners[:, 0], corners[:, 1], corners[:, 2]
    area = np.linalg.norm(np.cross(b - a, c - a), axis=1)
    random = np.random.default_rng(0)
    pick = random.choice(len(area), size=POINT_LIMIT, p=area / area.sum())
    root, split = np.sqrt(random.random((POINT_LIMIT, 1))), random.random((POINT_LIMIT, 1))
    points = (1 - root) * a[pick] + root * (1 - split) * b[pick] + root * split * c[pick]
    return [tuple(point) for point in points.tolist()]


def transform(objects, matrix):
    for obj in objects:
        obj.data.transform(matrix)


def join(name, objects):
    select_only(*objects)
    if len(objects) > 1:
        bpy.ops.object.join()
    obj = bpy.context.view_layer.objects.active
    obj.name = obj.data.name = name
    return obj


def tri_count(obj):
    return sum(len(p.vertices) - 2 for p in obj.data.polygons)


def triangulate(mesh):
    bm = bmesh.new()
    bm.from_mesh(mesh)
    bmesh.ops.triangulate(bm, faces=bm.faces)
    bm.to_mesh(mesh)
    bm.free()


def decimated(high, target, name):
    """A triangle copy of `high` collapsed to at most `target` triangles."""
    low = collapsed(high, target, name)
    if low is None:
        fail(f"{name}: could not decimate to {target} tris")
    return low


def collapsed(high, target, name, welded=False):
    """A triangle copy of `high` collapsed to at most `target` triangles, or None when it does not collapse that far.
    `welded` joins first the vertices Tripo splits along UV seams and hard edges: a piece decimated without it falls
    apart into hundreds of UV islands that pack to nothing. Some welded meshes (a wire frame of crossing shells) stop
    collapsing above the budget."""
    low = high.copy()
    low.data = high.data.copy()
    low.name = low.data.name = name
    bpy.context.scene.collection.objects.link(low)
    if welded:
        bm = bmesh.new()
        bm.from_mesh(low.data)
        bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=WELD)
        bm.to_mesh(low.data)
        bm.free()
    triangulate(low.data)
    count = tri_count(low)
    if count <= target:
        return low
    modifier = low.modifiers.new("decimate", "DECIMATE")
    modifier.decimate_type = "COLLAPSE"
    modifier.use_collapse_triangulate = True
    ratio = target / count
    for _ in range(10):
        modifier.ratio = ratio
        mesh = bpy.data.meshes.new_from_object(low.evaluated_get(bpy.context.evaluated_depsgraph_get()))
        count = sum(len(p.vertices) - 2 for p in mesh.polygons)
        if count <= target:
            low.modifiers.remove(modifier)
            low.data = mesh
            return low
        bpy.data.meshes.remove(mesh)
        ratio *= target / count * 0.97
    mesh = low.data
    bpy.data.objects.remove(low)
    bpy.data.meshes.remove(mesh)
    return None


def loose_shells(bm):
    """The vertices of every connected shell of `bm`."""
    shells, seen = [], set()
    for seed in bm.verts:
        if seed in seen:
            continue
        seen.add(seed)
        shell, queue = [], [seed]
        while queue:
            vertex = queue.pop()
            shell.append(vertex)
            for edge in vertex.link_edges:
                other = edge.other_vert(vertex)
                if other not in seen:
                    seen.add(other)
                    queue.append(other)
        shells.append(shell)
    return shells


def split_face_shells(body):
    """Cuts the loose shells of `body` that are face parts into objects named after their part; the rest stays.

    Tripo splits vertices along UV seams, so they are welded first.
    """
    lm = core.fit_landmarks(points_of([body]))
    bm = bmesh.new()
    bm.from_mesh(body.data)
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=WELD)
    shells = loose_shells(bm)
    found = core.face_shells([core.bounds([tuple(v.co) for v in shell]) for shell in shells], lm)
    parts = []
    for part, index in found.items():
        order = {vertex: i for i, vertex in enumerate(shells[index])}
        faces = {face for vertex in shells[index] for face in vertex.link_faces}
        mesh = bpy.data.meshes.new(part)
        mesh.from_pydata([vertex.co.copy() for vertex in shells[index]], [], [[order[v] for v in face.verts] for face in faces])
        obj = bpy.data.objects.new(part, mesh)
        bpy.context.scene.collection.objects.link(obj)
        parts.append(obj)
    bmesh.ops.delete(bm, geom=[vertex for index in found.values() for vertex in shells[index]], context="VERTS")
    bm.to_mesh(body.data)
    bm.free()
    return parts


def level_mouth(parts, cy):
    """Replaces the mesh of the mouth part by the level, mirrored bar of `core.mouth_bar`."""
    for part in parts:
        if FACE_PART.match(part.name).group(1) != "mouth":
            continue
        raw = part.data
        mesh = bpy.data.meshes.new(raw.name)
        vertices, triangles = core.mouth_bar([tuple(v.co) for v in raw.vertices], cy)
        mesh.from_pydata(vertices, [], triangles)
        part.data = mesh
        bpy.data.meshes.remove(raw)


def lightened(parts):
    """Triangle copies of the face parts, each within `core.FACE_PART_TRIS`, replacing the originals."""
    light = [decimated(part, core.FACE_PART_TRIS, part.name) for part in parts]
    for part in parts:
        bpy.data.objects.remove(part)
    return light


def base_colour_image(obj):
    for mat in obj.data.materials:
        bsdf = next((n for n in mat.node_tree.nodes if n.bl_idname == "ShaderNodeBsdfPrincipled"), None)
        if bsdf and bsdf.inputs["Base Color"].links and getattr(bsdf.inputs["Base Color"].links[0].from_node, "image", None):
            return bsdf.inputs["Base Color"].links[0].from_node.image
    return None


def plain_skin_under(high, parts):
    """Gives the faces of `high` under each face part the plain skin colour found around it.

    Tripo paints a part's dark colour onto the skin beneath it; baked, it shows as a smudge when an eye closes. A face
    is under a part when its centre is in the part's box grown by `core.FACE_SKIN_MARGIN` of the height; the colour is
    the median of the texture at the corners of the faces in the next ring of the same width.
    """
    image, uvs = base_colour_image(high), high.data.uv_layers.active
    if image is None or uvs is None:
        return
    width, height = image.size
    pixels = np.empty(width * height * 4, dtype=np.float32)
    image.pixels.foreach_get(pixels)
    pixels = pixels.reshape(height, width, 4)
    margin = core.FACE_SKIN_MARGIN * high.dimensions.z

    def inside(point, lows, highs, grow):
        return all(lows[i] - grow <= point[i] <= highs[i] + grow for i in range(3))

    for part in parts:
        lows, highs = core.bounds([tuple(v.co) for v in part.data.vertices])
        near = [p for p in high.data.polygons if inside(p.center, lows, highs, 2 * margin)]
        under = [p for p in near if inside(p.center, lows, highs, margin)]
        around = [uvs.data[i].uv for p in near if p not in under for i in p.loop_indices]
        if not under or not around:
            continue
        samples = [pixels[int(uv[1] * height) % height, int(uv[0] * width) % width, :3] for uv in around]
        mat = bpy.data.materials.new("skin_under_face")
        colour = Color(np.median(samples, axis=0).tolist()).from_srgb_to_scene_linear()
        mat.node_tree.nodes["Principled BSDF"].inputs["Base Color"].default_value = (*colour, 1.0)
        high.data.materials.append(mat)
        for polygon in under:
            polygon.material_index = len(high.data.materials) - 1


def load_atlas(source, atlas, slot):
    path = os.path.join(source, f"{atlas}_atlas.png")
    if os.path.exists(path):
        image = bpy.data.images.load(path)
    else:
        image = bpy.data.images.new(f"{atlas}_atlas", core.ATLAS_SIZE, core.ATLAS_SIZE, alpha=False)
        image.pixels.foreach_set(np.tile(np.array(UNBAKED, dtype=np.float32), core.ATLAS_SIZE**2))
    image.name = f"{atlas}_atlas"
    if tuple(image.size) != (core.ATLAS_SIZE, core.ATLAS_SIZE):
        fail(f"{path} is {tuple(image.size)}, expected {core.ATLAS_SIZE} px square")
    pixels = np.empty(core.ATLAS_SIZE**2 * 4, dtype=np.float32)
    image.pixels.foreach_get(pixels)
    grid = pixels.reshape(core.ATLAS_SIZE, core.ATLAS_SIZE, 4)
    grid[slot.y : slot.y + slot.size, slot.x : slot.x + slot.size] = UNBAKED
    image.pixels.foreach_set(grid.reshape(-1))
    return image, path


def bake_material(image):
    mat = bpy.data.materials.new("atlas_bake")
    nodes, links = mat.node_tree.nodes, mat.node_tree.links
    tex = nodes.new("ShaderNodeTexImage")
    tex.image = image
    links.new(tex.outputs["Color"], nodes["Principled BSDF"].inputs["Base Color"])
    nodes.active = tex
    return mat


def emit_base_colour(obj):
    """Rewire every material of `obj` to emit its base colour, so the bake carries the colour and none of the lighting."""
    if not obj.data.materials:
        obj.data.materials.append(bpy.data.materials.new("untextured"))
    for mat in obj.data.materials:
        nodes, links = mat.node_tree.nodes, mat.node_tree.links
        bsdf = next((n for n in nodes if n.bl_idname == "ShaderNodeBsdfPrincipled"), None)
        out = next(n for n in nodes if n.bl_idname == "ShaderNodeOutputMaterial" and n.is_active_output)
        emit = nodes.new("ShaderNodeEmission")
        if bsdf is None:
            emit.inputs["Color"].default_value = (0.8, 0.8, 0.8, 1.0)
        elif bsdf.inputs["Base Color"].links:
            links.new(bsdf.inputs["Base Color"].links[0].from_socket, emit.inputs["Color"])
        else:
            emit.inputs["Color"].default_value = bsdf.inputs["Base Color"].default_value
        links.new(emit.outputs["Emission"], out.inputs["Surface"])


def unwrap(obj, slot, angle=60, pad=PAD, scales=None):
    """Unwraps `obj` into `slot`. With `scales` every island is first brought to one texel density, then the UVs of
    each face are scaled by its entry (`core.texel_scales`); faces that part ways become islands of their own."""
    mesh = obj.data
    for layer in list(mesh.uv_layers):
        mesh.uv_layers.remove(layer)
    for attribute in list(mesh.color_attributes):
        mesh.color_attributes.remove(attribute)
    mesh.uv_layers.new(name="UVMap")
    select_only(obj)
    bpy.ops.object.mode_set(mode="EDIT")
    bpy.ops.mesh.select_all(action="SELECT")
    bpy.ops.uv.smart_project(angle_limit=math.radians(angle), island_margin=0.0, scale_to_bounds=False)
    if scales is not None:
        bpy.ops.uv.select_all(action="SELECT")
        bpy.ops.uv.average_islands_scale()
        bpy.ops.object.mode_set(mode="OBJECT")
        uvs = mesh.uv_layers.active.data
        for polygon, scale in zip(mesh.polygons, scales):
            for i in polygon.loop_indices:
                uvs[i].uv *= scale
        spread_charts(mesh)
        bpy.ops.object.mode_set(mode="EDIT")
    bpy.ops.uv.select_all(action="SELECT")
    bpy.ops.uv.pack_islands(rotate=True, scale=True, margin_method="FRACTION", margin=pad / slot.size)
    bpy.ops.object.mode_set(mode="OBJECT")
    for loop in mesh.uv_layers.active.data:
        u, v = loop.uv
        loop.uv = ((slot.x + u * slot.size) / core.ATLAS_SIZE, (slot.y + v * slot.size) / core.ATLAS_SIZE)


def spread_charts(mesh):
    """Moves every chart of `core.unfolded` to a place of its own, so that packing lays out no face on another."""
    uvs = mesh.uv_layers.active.data
    triangles, edges = [], {}
    for polygon in mesh.polygons:
        corners = [tuple(round(c, 6) for c in uvs[i].uv) for i in polygon.loop_indices]
        triangles.append(corners)
        for i in range(len(corners)):
            edges.setdefault(frozenset((corners[i], corners[(i + 1) % len(corners)])), []).append(polygon.index)
    links = [set() for _ in triangles]
    for faces in edges.values():
        for face in faces:
            links[face].update(other for other in faces if other != face)
    for polygon, chart in zip(mesh.polygons, core.unfolded(triangles, links)):
        for i in polygon.loop_indices:
            uvs[i].uv.x += CHART_STEP * chart


def clear_cage(low, count, reach):
    """A bake cage for the joined crowd `low`: each vertex pushed out along its normal by `reach`, or by half the gap
    when another part of the same half (the first `count` faces, or the rest) lies nearer, so a forearm that hangs
    beside the hip is not baked with the colour of the hip."""
    mesh = low.data
    points = [vertex.co.copy() for vertex in mesh.vertices]
    cage = low.copy()
    cage.data = mesh.copy()
    cage.name = "cage"
    bpy.context.scene.collection.objects.link(cage)
    for polygons in (mesh.polygons[:count], mesh.polygons[count:]):
        tree = BVHTree.FromPolygons(points, [tuple(polygon.vertices) for polygon in polygons])
        for index in {i for polygon in polygons for i in polygon.vertices}:
            normal = mesh.vertices[index].normal
            _, _, _, gap = tree.ray_cast(points[index] + normal * CAGE_START, normal, 2 * reach)
            cage.data.vertices[index].co = points[index] + normal * (reach if gap is None else min(reach, gap / 2))
    return cage


def bake(low, high, image, extrusion, cage=None):
    """Bakes the colour of `high` onto `low` in passes from a wide cage to a tight one; a later pass overwrites what it
    hits. With a `cage` object the tight pass uses it instead, and takes the outermost surface inside it."""
    scene = bpy.context.scene
    scene.render.engine = "CYCLES"
    scene.cycles.device = "CPU"
    scene.cycles.samples = 1
    emit_base_colour(high)
    low.data.materials.clear()
    low.data.materials.append(bake_material(image))
    select_only(high, low, active=low)
    for size, reach in ((extrusion * 4, extrusion * 12), (extrusion, extrusion * 3)):
        own = cage is not None and size == extrusion
        bpy.ops.object.bake(
            type="EMIT",
            use_selected_to_active=True,
            use_cage=own,
            cage_object=cage.name if own else "",
            cage_extrusion=0.0 if own else size,
            max_ray_distance=extrusion * 12 if own else reach,
            margin=MARGIN,
            margin_type="EXTEND",
            use_clear=False,
            target="IMAGE_TEXTURES",
        )
    if cage is not None:
        bpy.data.objects.remove(cage)


def stage_atlas(image, path, encode_to, scratch):
    """Renders the atlas PNG and its KTX2 levels into scratch; returns (staged, final) pairs."""
    scene = bpy.context.scene
    scene.view_settings.view_transform = "Standard"
    settings = scene.render.image_settings
    settings.file_format = "PNG"
    settings.color_mode = "RGB"
    staged = os.path.join(scratch, os.path.basename(path))
    image.save_render(staged, scene=scene)
    moves = [(staged, path)]
    if encode_to:
        atlas = os.path.basename(path).removesuffix("_atlas.png")
        for size in KTX2_SIZES[atlas]:
            name = f"{atlas}-{size}.ktx2"
            subprocess.run([KTX2_ENCODER, "color", staged, os.path.join(scratch, name), str(size)], check=True)
            moves.append((os.path.join(scratch, name), os.path.join(encode_to, name)))
    return moves


def plain(name, colour):
    """A new material named exactly `name`: one the input already brought under that name (a fitted piece's `glasses`,
    an intaken body's `skin`) is renamed out of the way, or the new one would be `name.001` and fail the contract."""
    mat = bpy.data.materials.new(name)
    mat.rename(name, mode="ALWAYS")
    bsdf = mat.node_tree.nodes["Principled BSDF"]
    bsdf.inputs["Base Color"].default_value = hex_color(colour)
    bsdf.inputs["Roughness"].default_value = 0.8
    return mat


def tag_face_parts(parts):
    materials = {}
    for obj in parts:
        part = FACE_PART.match(obj.name).group(1)
        family = part.split("_")[0]
        obj.vertex_groups.new(name=f"face_{part}").add(range(len(obj.data.vertices)), 1.0, "REPLACE")
        obj.data.materials.clear()
        if family not in materials:
            materials[family] = plain(family, FACE_COLOURS[family])
        obj.data.materials.append(materials[family])
        for layer in list(obj.data.uv_layers):
            obj.data.uv_layers.remove(layer)


def vertex_group_indices(obj, name):
    group = obj.vertex_groups.get(name)
    if group is None:
        return []
    return [v.index for v in obj.data.vertices if any(g.group == group.index for g in v.groups)]


def build_armature(bones, parent):
    data = bpy.data.armatures.new("rig")
    rig = bpy.data.objects.new("rig", data)
    bpy.context.scene.collection.objects.link(rig)
    rig.parent = parent
    select_only(rig)
    bpy.ops.object.mode_set(mode="EDIT")
    made = {}
    for bone in bones:
        edit = data.edit_bones.new(bone.name)
        edit.head = Vector(bone.head)
        tail = Vector(bone.tail)
        edit.tail = tail if (tail - edit.head).length > 0.01 else edit.head + Vector((0, 0, 0.01))
        made[bone.name] = edit
    for bone in bones:
        if bone.parent:
            made[bone.name].parent = made[bone.parent]
    bpy.ops.object.mode_set(mode="OBJECT")
    return rig


def skin(obj, bones, rig, height, surface=None):
    """Rigid segment weights, one vertex group per bone, and the armature modifier. A piece takes the weights of the
    nearest point of the body `surface` it was fitted on; face parts follow the head alone."""
    face = {i for part in (*core.FACE_PARTS, core.NOSE) for i in vertex_group_indices(obj, f"face_{part}")}
    groups = {b.name: obj.vertex_groups.new(name=b.name) for b in bones}
    weights = []
    for vertex in obj.data.vertices:
        point = tuple(vertex.co)
        if vertex.index in face:
            shares = {"head": 1.0}
        elif surface:
            shares = core.surface_weights(point, surface, bones, height)
        else:
            shares = core.segment_weights(point, bones, height)
        weights.append(shares)
        for bone, share in shares.items():
            groups[bone].add([vertex.index], share, "REPLACE")
    modifier = obj.modifiers.new("rig", "ARMATURE")
    modifier.object = rig
    return weights


def shape_keys(obj, bones, weights, height):
    base = np.empty(len(obj.data.vertices) * 3, dtype=np.float32)
    obj.data.vertices.foreach_get("co", base)
    base = base.reshape(-1, 3)
    obj.shape_key_add(name="Basis", from_mix=False)
    parts = {part: indices for part in (*core.FACE_PARTS, core.NOSE) if (indices := vertex_group_indices(obj, f"face_{part}"))}
    keys = {}
    for key, offsets in core.face_keys([tuple(p) for p in base.tolist()], parts, height).items():
        moved = base.copy()
        for i, offset in offsets.items():
            moved[i] += offset
        keys[key] = moved
    by_name = {b.name: b for b in bones}
    for side in core.SIDES:
        hand = by_name[f"hand_{side}"]
        indices = [i for i, shares in enumerate(weights) if shares.get(hand.name, 0) >= 0.5]
        for shape in core.HAND_SHAPES:
            moved = base.copy()
            for i in indices:
                moved[i] += core.hand_offset(shape, tuple(base[i]), hand.head, hand.tail, (1.0, 0.0, 0.0))
            keys[f"{shape}_{side}"] = moved
    for name, coords in keys.items():
        key = obj.shape_key_add(name=name, from_mix=False)
        key.value = 0.0
        key.data.foreach_set("co", coords.reshape(-1))
    return list(keys)


def export_glb(root, path):
    select_only(*descendants(root))
    bpy.ops.export_scene.gltf(
        filepath=path,
        export_format="GLB",
        use_selection=True,
        export_apply=False,
        export_yup=True,
        export_texcoords=True,
        export_normals=False,
        export_materials="EXPORT",
        export_image_format="NONE",
        export_skins=True,
        export_morph=True,
        export_morph_normal=False,
        export_animations=False,
        export_extras=False,
        export_cameras=False,
        export_lights=False,
    )


def stand_body(name, kind, objects, args):
    turn = Matrix.Rotation(math.radians(core.FACING_TURN[args.facing]), 4, "Z")
    transform(objects, turn)
    points = points_of(objects)
    if kind != "animal":
        if not core.feet_face_forward(points):
            fail(f"{name} does not face forward after --facing={args.facing}; pass the direction the figure's nose points to in Blender")
        scale, offset = core.body_placement(points, core.body_height(name))
    else:
        if args.height is None:
            fail(f"{name}: animals need --height")
        lows, highs = core.bounds(points)
        scale = args.height / (highs[2] - lows[2])
        offset = (-(lows[0] + highs[0]) / 2 * scale, -(lows[1] + highs[1]) / 2 * scale, -lows[2] * scale)
    transform(objects, Matrix.Translation(offset) @ Matrix.Scale(scale, 4))


def reference_skeleton(out, body):
    path = os.path.join(out, "models", f"{core.reference_body(body)}.glb")
    if not os.path.exists(path):
        fail(f"pieces are checked against {path}; run intake on {core.reference_body(body)} first")
    body = next((o for o in import_meshes(path) if o.name.split(".")[0] == "body"), None)
    if body is None:
        fail(f"{path} has no mesh node named body")
    points = points_of([body])
    for obj in list(bpy.data.objects):
        bpy.data.objects.remove(obj)
    return points


def export_checked(root, output, models, scratch, family, fit=None, zones=None, packed=False):
    """Exports `root` as `<output>.glb` into scratch, marks it with its zone colours and a female piece with how it
    was fitted, packs the vertex data when `packed` (`core.quantized`, crowd figures and kit pieces), and runs the art:check rules
    on it; returns (staged, final)."""
    filename = f"{output}.glb"
    staged = os.path.join(scratch, filename)
    export_glb(root, staged)
    with open(staged, "rb") as file:
        marked = file.read()
    if zones:
        marked = core.with_extra(marked, "zones", zones)
    if fit:
        marked = core.with_fit(marked, fit)
    with open(staged, "wb") as file:
        file.write(core.quantized(marked) if packed else marked)
    problems = art_check(staged, family)
    if problems:
        shutil.rmtree(scratch, ignore_errors=True)
        fail("\n".join(problems) + f"\n{filename} not written")
    return staged, os.path.join(models, filename)


def refit(name, kind, low, root, weights, bones, female_points):
    """Moves a male-fitted piece onto the female skeleton in place and rigs it there; a poor fit is only a warning."""
    female = core.fit_landmarks(female_points)
    target = core.skeleton(female)
    source, by_name = {b.name: b for b in bones}, {b.name: b for b in target}
    for vertex, shares in zip(low.data.vertices, weights):
        vertex.co = core.refit_point(tuple(vertex.co), shares, source, by_name)
    for problem in core.fit_problems(name, kind, points_of([low]), female):
        print(f"intake: warning: {problem} after the refit to {core.reference_body('female')}")
    bpy.data.objects.remove(low.parent)
    rig = build_armature(target, root)
    low.parent = rig
    low.modifiers["rig"].object = rig
    root.name = f"{name}_f"


def decoded(srgb):
    return np.where(srgb <= 0.04045, srgb / 12.92, ((srgb + 0.055) / 1.055) ** 2.4)


def encoded(linear):
    return np.where(linear <= 0.0031308, linear * 12.92, 1.055 * linear ** (1 / 2.4) - 0.055)


def face_texels(mesh, slot):
    """The triangle that covers each texel of `slot` (-1 where none does), from the mesh's UVs."""
    owner = np.full((slot.size, slot.size), -1, dtype=np.int32)
    uvs = mesh.uv_layers.active.data
    for polygon in mesh.polygons:
        a, b, c = (
            np.array(uvs[i].uv) * core.ATLAS_SIZE - (slot.x + 0.5, slot.y + 0.5) for i in polygon.loop_indices
        )
        low = np.maximum(np.floor(np.minimum(np.minimum(a, b), c)), 0).astype(int)
        high = np.minimum(np.ceil(np.maximum(np.maximum(a, b), c)), slot.size - 1).astype(int)
        area = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])
        if abs(area) < 1e-9 or (high < low).any():
            continue
        y, x = np.mgrid[low[1] : high[1] + 1, low[0] : high[0] + 1]
        u = ((x - a[0]) * (c[1] - a[1]) - (y - a[1]) * (c[0] - a[0])) / area
        v = ((b[0] - a[0]) * (y - a[1]) - (b[1] - a[1]) * (x - a[0])) / area
        inside = (u >= 0) & (v >= 0) & (u + v <= 1)
        owner[low[1] : high[1] + 1, low[0] : high[0] + 1][inside] = polygon.index
    return owner


def grown(owner, steps):
    """`owner` with every triangle spread `steps` texels into the empty texels around it: the bake's margin."""
    for _ in range(steps):
        padded = np.pad(owner, 1, constant_values=-1)
        for near in (padded[:-2, 1:-1], padded[2:, 1:-1], padded[1:-1, :-2], padded[1:-1, 2:]):
            owner = np.where(owner < 0, near, owner)
    return owner


def baked_faces(mesh, slot, cell, owner):
    """(centre, linear rgb, area, texels) of every face: the median of its texels in the baked `cell` and up to
    `TEXEL_SAMPLE` of them, or the texel under its middle when it covers none."""
    uvs = mesh.uv_layers.active.data
    faces = []
    for polygon in mesh.polygons:
        texels = cell[owner == polygon.index]
        if len(texels):
            colour = np.median(texels, axis=0)
        else:
            u, v = np.mean([uvs[i].uv for i in polygon.loop_indices], axis=0) * core.ATLAS_SIZE
            colour = cell[min(max(int(v) - slot.y, 0), slot.size - 1), min(max(int(u) - slot.x, 0), slot.size - 1)]
            texels = colour[None]
        sample = [tuple(texel) for texel in texels[:: -(-len(texels) // TEXEL_SAMPLE)].tolist()]
        faces.append((tuple(polygon.center), tuple(float(channel) for channel in colour), polygon.area, sample))
    return faces


def neutral_zones(cell, owner, zones, medians, flat=(), margin=MARGIN):
    """Turns the texels of every recoloured zone, with `margin` texels around them, into the neutral grey that keeps
    their shading (`core.neutral_texel`); in the faces of `flat` a texel of another zone's colour turns plain."""
    spread = grown(owner, margin)
    for strays in (False, True):
        for zone in medians:
            mask = np.isin(spread, [i for i, own in enumerate(zones) if own == zone and (i in flat) == strays])
            texels = [core.neutral_texel(texel, zone, medians, strays) for texel in cell[mask].tolist()]
            cell[mask] = np.array(texels).reshape(-1, 3)


def flooded(cell, owner):
    """`cell` with every texel no face covers given the colour of the nearest covered one, so that no unbaked texel
    is left to bleed into an island when the atlas is shrunk."""
    source = np.where(owner.reshape(-1) >= 0, np.arange(owner.size), -1).reshape(owner.shape)
    while (source < 0).any():
        source = grown(source, 1)
    return cell.reshape(-1, 3)[source]


def slot_cell(image, slot):
    """(the whole atlas as rows of rgba, the linear rgb of `slot` in it) of `image`."""
    pixels = np.empty(core.ATLAS_SIZE**2 * 4, dtype=np.float32)
    image.pixels.foreach_get(pixels)
    grid = pixels.reshape(core.ATLAS_SIZE, core.ATLAS_SIZE, 4)
    return grid, decoded(grid[slot.y : slot.y + slot.size, slot.x : slot.x + slot.size, :3].astype(np.float64))


def store_cell(image, slot, grid, cell):
    grid[slot.y : slot.y + slot.size, slot.x : slot.x + slot.size, :3] = encoded(cell)
    image.pixels.foreach_set(grid.reshape(-1))


def zone_materials(mesh, zones, order):
    """Gives every face of `mesh` the white material named after its zone, the materials in `order`."""
    names = [zone for zone in order if zone in zones]
    mesh.materials.clear()
    for zone in names:
        mesh.materials.append(plain(zone, "#FFFFFF"))
    for polygon, zone in zip(mesh.polygons, zones):
        polygon.material_index = names.index(zone)


def tinted(low, image, slot, kind):
    """Makes a kit piece tintable: the faces of its main colour (`core.piece_zones`) keep the `kind` material and are
    baked neutral with their shading, the rest get `detail` and keep their colours. Returns {kind: the colour it was}."""
    grid, cell = slot_cell(image, slot)
    owner = face_texels(low.data, slot)
    faces = baked_faces(low.data, slot, cell, owner)
    zones = core.piece_zones(kind, faces)
    neutral_zones(cell, owner, zones, {kind: core.zone_median(faces, zones, kind)})
    store_cell(image, slot, grid, cell)
    zone_materials(low.data, zones, (kind, core.DETAIL))
    return {kind: core.zone_colour(faces, zones, kind)}


def projected(low, material):
    """A painted piece (`core.PAINTED`) laid into its row of the skin sheet: every face takes the front or the back
    view (`core.skin_sides`) and its corners the UVs of that view (`core.skin_uv`), all on the one tinted material.
    Nothing is baked: the row's paintings come from `skins.py`."""
    mesh = low.data
    bm = bmesh.new()
    bm.from_mesh(mesh)
    bm.faces.ensure_lookup_table()
    normals = [tuple(face.normal * face.calc_area()) for face in bm.faces]
    links = [sorted({other.index for edge in face.edges for other in edge.link_faces if other is not face}) for face in bm.faces]
    bm.free()
    sides = core.skin_sides(normals, links)
    lows, highs = core.bounds([tuple(v.co) for v in mesh.vertices])
    for layer in list(mesh.uv_layers):
        mesh.uv_layers.remove(layer)
    uvs = mesh.uv_layers.new(name="UVMap").data
    for polygon, side in zip(mesh.polygons, sides, strict=True):
        for i in polygon.loop_indices:
            uvs[i].uv = core.skin_uv(tuple(mesh.vertices[mesh.loops[i].vertex_index].co), side, lows, highs)
    mesh.materials.clear()
    mesh.materials.append(plain(material, "#FFFFFF"))


def halves(low, count):
    """The joined `low` cut back into its first `count` faces and the rest, as two objects."""
    rest = low.copy()
    rest.data = low.data.copy()
    bpy.context.scene.collection.objects.link(rest)
    for obj, doomed in ((low, lambda index: index >= count), (rest, lambda index: index < count)):
        bm = bmesh.new()
        bm.from_mesh(obj.data)
        bmesh.ops.delete(bm, geom=[face for face in bm.faces if doomed(face.index)], context="FACES")
        bm.to_mesh(obj.data)
        bm.free()
    return low, rest


def main_surface(high, share):
    """A welded copy of `high` without the loose shells too small to model (`core.main_shells`): what a near or far
    mesh is decimated from. Tripo splits vertices along UV seams and hard edges, so they are welded first."""
    main = high.copy()
    main.data = high.data.copy()
    main.name = main.data.name = "main"
    bpy.context.scene.collection.objects.link(main)
    bm = bmesh.new()
    bm.from_mesh(main.data)
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=WELD)
    shells = loose_shells(bm)
    areas = [sum(face.calc_area() for face in {face for vertex in shell for face in vertex.link_faces}) for shell in shells]
    kept = set(core.main_shells(areas, share))
    bmesh.ops.delete(bm, geom=[v for i, shell in enumerate(shells) if i not in kept for v in shell], context="VERTS")
    bm.to_mesh(main.data)
    bm.free()
    return main, len(kept), len(shells)


def press_face(high):
    """Moves `high`'s vertices to `core.pressed_face`, in world space."""
    world = high.matrix_world
    points = [tuple(world @ v.co) for v in high.data.vertices]
    fronts = core.pressed_face(points, core.crowd_landmarks(points))
    inverse = world.inverted()
    for vertex, point, x in zip(high.data.vertices, points, fronts):
        vertex.co = inverse @ Vector((x, point[1], point[2]))
    high.data.update()


def crowd_figure(name, high, args, budgets, slot):
    """Writes a stood dressed figure as `<name>.glb` and `<name>_far.glb` with colour zones; see the module docstring."""
    spec = core.KINDS["ped"]
    far_name = f"{name}{core.FAR_SUFFIX}"
    family, budget = core.family_for_kind(budgets, "ped")
    far_family, far_budget = core.family_of(budgets, f"{far_name}.glb")
    if name in core.PRESSED_FACES:
        press_face(high)
        print(f"intake: {name} face pressed flat")
    meshes = []
    for label, tris, share in (("near", budget["trisPerRoot"], core.MAIN_SHELL), ("far", far_budget["trisPerRoot"], core.FAR_SHELL)):
        main, kept, shells = main_surface(high, share)
        meshes.append(decimated(main, tris, label))
        bpy.data.objects.remove(main)
        print(f"intake: {name} {label} modelled from {kept} of {shells} loose shells; the rest are baked on")
    near, far = meshes
    landmarks = core.crowd_landmarks(points_of([near]))
    count = len(near.data.polygons)
    low = join("low", [near, far])
    image, atlas_path = load_atlas(args.source, spec.atlas, slot)
    polygons = low.data.polygons
    shown = [
        polygon.center.z > landmarks.neck_top and polygon.center.x > landmarks.cx and polygon.normal.x > 0
        for polygon in polygons
    ]
    unwrap(low, slot, CROWD_ANGLE, CROWD_PAD, core.texel_scales([polygon.area for polygon in polygons], shown, count))
    extrusion = 0.012 * landmarks.height
    bake(low, high, image, extrusion, clear_cage(low, count, 4 * extrusion))
    bpy.data.objects.remove(high)

    grid, cell = slot_cell(image, slot)
    owner = face_texels(low.data, slot)
    faces = baked_faces(low.data, slot, cell, owner)
    zones = core.colour_zones(faces, landmarks, landmarks.height)
    problem = core.zones_problem(name, zones[:count]) or core.zones_problem(far_name, zones[count:])
    if problem:
        fail(problem)
    medians = core.zone_medians(faces, zones)
    flat = set(range(len(zones))) - core.marked_faces(faces, zones, landmarks, landmarks.height)
    neutral_zones(cell, owner, zones, medians, flat, 0)
    store_cell(image, slot, grid, flooded(cell, owner))
    colours = core.zone_colours(faces, zones)
    zone_materials(low.data, zones, (*core.ZONES, core.DETAIL))
    near, far = halves(low, count)

    bones = core.skeleton(landmarks)
    root = bpy.data.objects.new(name, None)
    bpy.context.scene.collection.objects.link(root)
    rig = build_armature(bones, root)
    models = os.path.join(args.out, "models")
    scratch = staging(models)
    written = []
    for output, obj, own in ((name, near, family), (far_name, far, far_family)):
        root.name = output
        obj.name = obj.data.name = spec.mesh
        obj.parent = rig
        skin(obj, bones, rig, landmarks.height)
        written.append((*export_checked(root, output, models, scratch, own, zones=colours, packed=True), triangles(root), own))
        mesh = obj.data
        bpy.data.objects.remove(obj)
        bpy.data.meshes.remove(mesh)
    publish([*(move[:2] for move in written), *stage_atlas(image, atlas_path, os.path.join(args.out, "textures"), scratch)], scratch)
    for _, path, tris, own in written:
        print(
            f"intake: {os.path.basename(path)} {tris} tris ({own} budget {budgets['families'][own]['trisPerRoot']}), "
            f"{os.path.getsize(path)} bytes, atlas slot {slot}"
        )
    print(f"intake: zones {', '.join(f'{zone} {colour}' for zone, colour in colours.items())}")


def main():
    args = parse()
    name = os.path.splitext(os.path.basename(args.input))[0]
    try:
        kind = core.kind_of(name)
    except ValueError as error:
        fail(str(error))
    with open(BUDGETS) as file:
        budgets = json.load(file)
    family, budget = core.family_for_kind(budgets, kind)
    spec = core.KINDS[kind]
    slot = core.slot_for(name)

    reset_scene()
    piece = kind in core.PIECE_KINDS
    problem = core.body_problem(name, kind, args.body)
    if problem:
        fail(problem)
    body_points = reference_skeleton(args.out, args.body) if piece else None
    female_points = reference_skeleton(args.out, "female") if core.refits(kind, args.body) else None
    output = f"{name}_f" if piece and args.body == "female" else name
    objects = import_meshes(os.path.abspath(args.input))
    parts = [] if kind == "ped" else [o for o in objects if FACE_PART.match(o.name)]
    high = join("high", [o for o in objects if o not in parts])
    if kind in ("body", "animal", "ped"):
        stand_body(name, kind, [high, *parts], args)
    else:
        lm = core.fit_landmarks(body_points)
        problems = core.fit_problems(name, kind, points_of([high]), lm)
        if problems:
            fail("\n".join(problems) + "\nPieces must sit on the base body; see docs/art/Model Delivery.md")
    if kind == "body" and not any(FACE_PART.match(o.name).group(1) in core.FACE_PARTS for o in parts):
        shells = split_face_shells(high)
        print(f"intake: {name} face parts from loose shells: {', '.join(part.name for part in shells) or 'none'}")
        parts += shells
    if kind == "body":
        level_mouth(parts, core.fit_landmarks(points_of([high])).cy)
    parts = lightened(parts)
    face_tris = sum(tri_count(part) for part in parts)
    present = {FACE_PART.match(o.name).group(1) for o in parts}
    problem = core.face_parts_problem(name, present) or core.face_budget_problem(
        name, face_tris, budget["trisPerRoot"]
    )
    if problem:
        fail(problem)
    plain_skin_under(high, parts)

    if tri_count(high) > BAKE_LIMIT:
        raw, high = high, decimated(high, BAKE_LIMIT, "high")
        bpy.data.objects.remove(raw)
    if kind == "ped":
        return crowd_figure(name, high, args, budgets, slot)
    low = collapsed(high, budget["trisPerRoot"], "low", welded=True) if piece else None
    if piece and low is None:
        print(f"intake: {name} does not collapse to the budget welded: decimated with Tripo's split seams")
    low = low or decimated(high, budget["trisPerRoot"] - face_tris, "low")
    image, zones = None, None
    if name in core.PAINTED:
        projected(low, spec.material)
    else:
        image, atlas_path = load_atlas(args.source, spec.atlas, slot)
        unwrap(low, slot, *((CROWD_ANGLE, CROWD_PAD) if piece else ()))
        height = max(v.co.z for v in low.data.vertices) - min(v.co.z for v in low.data.vertices)
        bake(low, high, image, extrusion=0.012 * height)
        zones = tinted(low, image, slot, spec.material) if piece else None
    bpy.data.objects.remove(high)

    tag_face_parts(parts)
    select_only(low, *parts, active=low)
    if parts:
        bpy.ops.object.join()
    if not piece:
        low.data.materials[0] = plain(spec.material, "#FFFFFF")
    low.name = low.data.name = spec.mesh if kind != "animal" else name
    root = bpy.data.objects.new(output, None)
    bpy.context.scene.collection.objects.link(root)
    low.parent = root

    keys = []
    if kind != "animal":
        landmarks = core.fit_landmarks(body_points or points_of([low]))
        bones = core.skeleton(landmarks)
        rig = build_armature(bones, root)
        low.parent = rig
        surface = None
        if body_points:
            surface = core.piece_surface(kind, body_points[:: max(1, len(body_points) // SURFACE_LIMIT)], bones, landmarks.height)
        weights = skin(low, bones, rig, landmarks.height, surface)
        if kind == "body":
            keys = shape_keys(low, bones, weights, landmarks.height)
            if not present & set(core.FACE_PARTS):
                print(f"intake: {name} has no face parts ({', '.join(core.FACE_PARTS)}): no expression shape keys")
            if core.NOSE not in present:
                print(f"intake: {name} has no nose part: no nose presets")

    shipped = kind != "animal"
    models = os.path.join(args.out, "models") if shipped else os.path.join(args.source, "animals")
    scratch = staging(models)
    hand_fitted = piece and args.body == "female"
    written = [export_checked(root, output, models, scratch, family, core.FIT_HAND if hand_fitted else None, zones, piece)]
    if female_points is not None:
        female_path = os.path.join(models, f"{name}_f.glb")
        existing = None
        if os.path.exists(female_path):
            with open(female_path, "rb") as file:
                existing = file.read()
        if core.refit_replaces(existing):
            refit(name, kind, low, root, weights, bones, female_points)
            written.append(export_checked(root, f"{name}_f", models, scratch, family, core.FIT_AUTO, zones, piece))
        else:
            print(f"intake: {name}_f.glb is hand-fitted: kept (deliver with --body female to replace it, or delete it to refit)")
    moves = stage_atlas(image, atlas_path, os.path.join(args.out, "textures") if shipped else None, scratch) if image else []
    publish([*written, *moves], scratch)
    for _, path in written:
        print(
            f"intake: {os.path.basename(path)} {triangles(root)} tris ({family} budget {budget['trisPerRoot']}), "
            f"{os.path.getsize(path)} bytes, {f'atlas slot {slot}' if slot else 'skin sheet row'}"
        )
    if keys:
        print(f"intake: shape keys {', '.join(keys)}")
    if zones:
        print(f"intake: tinted {', '.join(f'{zone} {colour}' for zone, colour in zones.items())}")


if __name__ == "__main__":
    main()
