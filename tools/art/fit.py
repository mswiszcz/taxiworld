"""Automatic fit: one raw Tripo kit piece in, the same piece sitting on the base body out, ready for intake.

Run: npm run art:fit -- <raw.glb> --body <body.glb> [--kind-body male|female] --out <dir>
     npm run art:fit -- tools/art/tripo/models/hair_neat.glb --body client/public/models/body_base_male.glb --out <dir>

The asset name is the file name and must be in the Tripo Queue. The body is an intake output (mesh `body`, eye parts
in material `eye`, contract frame). The rules are pure Python in `fit_core.py`; this script measures, applies the
transform, pushes the piece out of the body where the skin pokes through, checks the result against the regions of
`intake_core` and exports `<out>/<name>.glb` holding only the piece, textures kept. A piece outside its region goes to
`<out>/_rejected/<name>.glb` instead, and the run exits non-zero. See docs/art/Model Delivery.md#Automatic fit.
"""

import argparse
import json
import math
import os
import sys

import bmesh
import bpy
import numpy as np
from mathutils import Color, Matrix, Vector
from mathutils.bvhtree import BVHTree
from mathutils.kdtree import KDTree

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

import fit_core  # noqa: E402
import intake_core as core  # noqa: E402
from common import BUDGETS, reset_scene  # noqa: E402

POINT_LIMIT = 60000
MEASURE_LIMIT = 12000
PIECE_SAMPLES = 20000
POKE_SAMPLES = 6000
SMOOTHING = 0.03
POKE_REACH = 0.04
PUSH_ROUNDS = 3
REFINE_ROUNDS = 4
LONGEST_EDGE = 0.015
BRIM_THICKNESS = 0.008
LINING_DISTANCE = 0.15
WELD = 1e-5
FRONT_DEPTH = 0.012
GLASSES_GRID = 0.001
PLATE_CORNERS = 32
LENS_CORNERS = 12
LENS_DISTANCE = 0.1
LENS_MIN = 20
LENS_GAP = 0.001
CLEAR_LENS = (0.8, 0.85, 0.9)
ARM_SECTION = (0.0012, 0.0045)
DOME_AROUND = 16
DOME_RINGS = 4
BRIM_REACH = 0.015
BRIM_MIN = 0.08
BRIM_SPAN = 3
BRIM_DISTANCE = 0.1
CUFFED = ("hat_beanie",)
PANELLED = ("hat_cap_checker",)
CUFF_AROUND = 14
CUFF_RINGS = 3
CUFF_DEPTH = 0.006
CUFF_HEIGHT = 0.3
BAKE_SIZE = 512
BAKE_REACH = 0.01
BAKE_MARGIN = 4
OUTERMOST_HITS = 8
BACK_AROUND = 24
BACK_ROW = 0.01
BACK_INSET = 0.002
HEIGHT_TOLERANCE = 0.02
REJECTED = "_rejected"


def fail(message):
    sys.exit(f"fit: {message}")


def parse():
    argv = sys.argv[sys.argv.index("--") + 1 :] if "--" in sys.argv else []
    parser = argparse.ArgumentParser(prog="fit")
    parser.add_argument("input", help="the raw Tripo GLB; its file name is the asset name")
    parser.add_argument("--body", required=True, help="the base body GLB (an intake output) to fit on")
    parser.add_argument("--kind-body", default="male", choices=("male", "female"), help="which base body that is")
    parser.add_argument("--out", required=True, help="directory for <name>.glb")
    return parser.parse_args(argv)


def import_meshes(path):
    """The meshes of a GLB, unparented, with their node transforms baked into the vertices."""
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


def samples(obj, count, seed=0):
    """`count` surface points spread by area, seeded, with the normal of the triangle each lies on."""
    mesh = obj.data
    mesh.calc_loop_triangles()
    vertices = np.empty(len(mesh.vertices) * 3)
    mesh.vertices.foreach_get("co", vertices)
    corners = np.empty(len(mesh.loop_triangles) * 3, dtype=np.int64)
    mesh.loop_triangles.foreach_get("vertices", corners)
    tri = vertices.reshape(-1, 3)[corners.reshape(-1, 3)]
    a, b, c = tri[:, 0], tri[:, 1], tri[:, 2]
    cross = np.cross(b - a, c - a)
    area = np.linalg.norm(cross, axis=1)
    random = np.random.default_rng(seed)
    pick = random.choice(len(area), size=count, p=area / area.sum())
    root, split = np.sqrt(random.random((count, 1))), random.random((count, 1))
    points = (1 - root) * a[pick] + root * (1 - split) * b[pick] + root * split * c[pick]
    normals = cross[pick] / np.maximum(area[pick], 1e-12)[:, None]
    return [tuple(p) for p in points.tolist()], [tuple(n) for n in normals.tolist()]


def load_body(path, kind_body):
    body = next((obj for obj in import_meshes(path) if obj.name.split(".")[0] == "body"), None)
    if body is None:
        fail(f"{path} has no mesh named body; pass an intake output")
    points, normals = samples(body, POINT_LIMIT)
    lm = core.fit_landmarks(points)
    expected = core.body_height(core.reference_body(kind_body))
    if abs(lm.height - expected) > HEIGHT_TOLERANCE * expected:
        fail(f"{path} is {lm.height:.2f} m tall, body_base_{kind_body} is {expected:.2f} m; pass an intake output")
    eye = next(
        (
            i
            for i, slot in enumerate(body.material_slots)
            if slot.material and slot.material.name.split(".")[0] == "eye"
        ),
        None,
    )
    if eye is None:
        fail(f"{path} has no material eye; glasses and hair are placed from the eyes")
    eyes = [
        body.data.vertices[v].co for poly in body.data.polygons if poly.material_index == eye for v in poly.vertices
    ]
    middle = sum(eyes, Vector()) / len(eyes)
    step = max(1, POINT_LIMIT // MEASURE_LIMIT)
    measured = fit_core.Body(lm, tuple(points[::step]), tuple(normals[::step]), tuple(middle), max(v.x for v in eyes))
    return body, measured


def join(name, objects):
    bpy.ops.object.select_all(action="DESELECT")
    for obj in objects:
        obj.select_set(True)
    bpy.context.view_layer.objects.active = objects[0]
    if len(objects) > 1:
        bpy.ops.object.join()
    obj = bpy.context.view_layer.objects.active
    obj.name = obj.data.name = name
    return obj


def apply_fit(piece, fitted, cy):
    piece.data.transform(Matrix.Rotation(math.radians(core.FACING_TURN[fitted.facing]), 4, "Z"))
    for vertex in piece.data.vertices:
        vertex.co = fit_core.placed(tuple(vertex.co), fitted)
    if fitted.mirror:
        twin = piece.copy()
        twin.data = piece.data.copy()
        bpy.context.scene.collection.objects.link(twin)
        twin.data.transform(
            Matrix.Translation((0, cy, 0)) @ Matrix.Scale(-1, 4, (0, 1, 0)) @ Matrix.Translation((0, -cy, 0))
        )
        twin.data.flip_normals()
        piece = join(piece.name, [piece, twin])
    piece.data.update()
    return piece


def bvh(obj):
    return BVHTree.FromPolygons(
        [v.co.copy() for v in obj.data.vertices], [tuple(p.vertices) for p in obj.data.polygons]
    )


def worst_poke(body_points, body_normals, piece, reach):
    """(depth, count): skin that shows through the piece. A body sample pokes through when the piece passes under its
    skin (met within `reach` going inward) and nothing of the piece covers it (nothing met within `reach` going
    outward); the depth is how far under the skin the piece passes. A sole under a foot covers the foot and does
    not count."""
    tree = bvh(piece)
    worst, count = 0.0, 0
    for point, normal in zip(body_points, body_normals):
        outward = Vector(normal)
        if tree.ray_cast(Vector(point) + outward * 1e-4, outward, reach)[0] is not None:
            continue
        hit = tree.ray_cast(Vector(point) - outward * 1e-4, -outward, reach)
        if hit[0] is not None:
            worst = max(worst, hit[3])
            count += 1
    return worst, count


def refine(piece, longest):
    """Long edges of the piece split in two, up to `REFINE_ROUNDS` times, until none is longer than `longest`: a
    decimated piece has faces wider than a shoulder, and a flat face cuts through the skin between corners that clear
    it. UVs are interpolated."""
    mesh = bmesh.new()
    mesh.from_mesh(piece.data)
    for _ in range(REFINE_ROUNDS):
        edges = [e for e in mesh.edges if e.calc_length() > longest]
        if not edges:
            break
        bmesh.ops.subdivide_edges(mesh, edges=edges, cuts=1, use_grid_fill=True)
        bmesh.ops.triangulate(mesh, faces=mesh.faces)
    mesh.to_mesh(piece.data)
    mesh.free()
    piece.data.update()


def push_out(piece, body, height, front):
    """Every vertex of the piece moved by `fit_core.pushes` along the body's normal averaged over the skin within
    `SMOOTHING` of the height of its nearest skin point, a smooth field, so neighbouring vertices move alike. Returns
    the largest move. Vertices ahead of `front` (x) neither move nor need to. Where the skin curves sharply (the shoulder cap) the averaged normal is off the needed
    direction, and a move stretches the faces around it, so `main` refines and pushes up to `PUSH_ROUNDS` times, each
    round measured afresh."""
    tree = bvh(body)
    vertices = piece.data.vertices
    nearest = [tree.find_nearest(v.co) for v in vertices]
    depths = [
        (v.co - hit[0]).dot(hit[1]) if hit[0] is not None and v.co.x <= front else math.inf
        for v, hit in zip(vertices, nearest, strict=True)
    ]
    index = KDTree(len(vertices))
    for v in vertices:
        index.insert(v.co, v.index)
    index.balance()
    radius = fit_core.PUSH_RADIUS * height
    moves = fit_core.pushes(depths, lambda i: [(j, d) for _, j, d in index.find_range(vertices[i].co, radius)], height)
    for vertex, hit, move in zip(vertices, nearest, moves, strict=True):
        if move <= 0 or hit[0] is None or vertex.co.x > front:
            continue
        around = tree.find_nearest_range(hit[0], SMOOTHING * height)
        normal = sum((n for _, n, _, _ in around), Vector())
        if normal.length > 0:
            vertex.co += normal.normalized() * move
    piece.data.update()
    return max(moves, default=0.0)


def face_colours(obj):
    """Linear RGB of each face of `obj`: the median of its material's base colour texture at the face's corners, or the
    material's flat base colour when it has no texture."""
    uvs = obj.data.uv_layers.active
    sources = []
    for mat in obj.data.materials:
        bsdf = (
            next((n for n in mat.node_tree.nodes if n.bl_idname == "ShaderNodeBsdfPrincipled"), None) if mat else None
        )
        links = bsdf.inputs["Base Color"].links if bsdf else ()
        image = getattr(links[0].from_node, "image", None) if links else None
        if image is None or uvs is None:
            sources.append(tuple(bsdf.inputs["Base Color"].default_value[:3]) if bsdf else (0.8, 0.8, 0.8))
            continue
        width, height = image.size
        pixels = np.empty(width * height * 4, dtype=np.float32)
        image.pixels.foreach_get(pixels)
        sources.append(pixels.reshape(height, width, 4))
    colours = []
    for polygon in obj.data.polygons:
        source = sources[polygon.material_index] if sources else (0.8, 0.8, 0.8)
        if isinstance(source, tuple):
            colours.append(source)
            continue
        height, width = source.shape[:2]
        corners = [uvs.data[i].uv for i in polygon.loop_indices]
        texels = [source[int(uv[1] * height) % height, int(uv[0] * width) % width, :3] for uv in corners]
        colours.append(tuple(Color(np.median(texels, axis=0).tolist()).from_srgb_to_scene_linear()))
    return colours


def median_colour(obj, polygons):
    colours = face_colours(obj)
    return tuple(np.median([colours[p.index] for p in polygons], axis=0).tolist())


def flat_material(name, colour):
    mat = bpy.data.materials.new(name)
    mat.node_tree.nodes["Principled BSDF"].inputs["Base Color"].default_value = (*colour, 1.0)
    return mat


def build_gloves(name, raw, body_obj, lm):
    """A pair of fingerless gloves cut from the body's own hands, so they fit any body exactly. The body is welded where
    it is split along UV seams (so the shell stays closed); only faces whose every corner is weighted to the same hand
    are kept (`fit_core.hand_side`); they are cut across each hand (wrist to fingertip) at the cuff and the finger joints (a low-poly
    hand's faces run from the wrist to the fingertips; the cut's new corners carry no weights, hence the order); the
    faces whose every corner lies along the nearer hand between the cuts stay (`fit_core.on_glove`). They are pushed
    out along their normals by `GLOVE_OFFSET` of the height, the cuff and finger openings closed, in the material
    `gloves` coloured flat with the median texture colour of the raw Tripo glove `raw` (whose shape is not used)."""
    colour = median_colour(raw, raw.data.polygons)
    bones = {bone.name: bone for bone in core.skeleton(lm)}
    hands = {"l": (bones["hand_l"].head, lm.tip_l), "r": (bones["hand_r"].head, lm.tip_r)}
    middles = {side: Vector(core.lerp(wrist, tip, 0.5)) for side, (wrist, tip) in hands.items()}
    groups = {group.index: group.name for group in body_obj.vertex_groups}
    mesh = bmesh.new()
    mesh.from_mesh(body_obj.data)
    bmesh.ops.remove_doubles(mesh, verts=mesh.verts, dist=WELD)
    deform = mesh.verts.layers.deform.active
    if deform is None:
        fail(f"{name}: the body has no bone weights to find its hands by")
    sides = {v: fit_core.hand_side({groups[g]: w for g, w in v[deform].items()}) for v in mesh.verts}
    stray = [f for f in mesh.faces if len({sides[v] for v in f.verts}) > 1 or sides[f.verts[0]] is None]
    bmesh.ops.delete(mesh, geom=stray, context="FACES")
    for wrist, tip in hands.values():
        axis = Vector(core.sub(tip, wrist))
        for reach in (-fit_core.WRIST_CUFF, fit_core.FINGER_JOINT):
            geom = mesh.verts[:] + mesh.edges[:] + mesh.faces[:]
            bmesh.ops.bisect_plane(mesh, geom=geom, plane_co=Vector(wrist) + axis * reach, plane_no=axis)

    def covered(v):
        side = min(middles, key=lambda s: (v.co - middles[s]).length)
        return fit_core.on_glove(tuple(v.co), *hands[side])

    bmesh.ops.delete(mesh, geom=[f for f in mesh.faces if not all(covered(v) for v in f.verts)], context="FACES")
    bmesh.ops.delete(mesh, geom=[v for v in mesh.verts if not v.link_faces], context="VERTS")
    if not mesh.faces:
        fail(f"{name}: no hand faces found on the body")
    mesh.normal_update()
    for v in mesh.verts:
        v.co += v.normal * fit_core.GLOVE_OFFSET * lm.height
    bmesh.ops.holes_fill(mesh, edges=[e for e in mesh.edges if e.is_boundary], sides=0)
    bmesh.ops.triangulate(mesh, faces=mesh.faces)
    for face in mesh.faces:
        face.material_index = 0
    mesh.verts.layers.deform.remove(deform)
    data = bpy.data.meshes.new(name)
    mesh.to_mesh(data)
    mesh.free()
    data.materials.append(flat_material("gloves", colour))
    gloves = bpy.data.objects.new(name, data)
    bpy.context.scene.collection.objects.link(gloves)
    return gloves


def recolour_lining(piece, body):
    """Faces painted far off the piece's own colour (`LINING_DISTANCE` in linear RGB from its median face colour) get
    that colour, flat: `hair_bob` arrives with the inside of its side curtains painted teal, showing round the face."""
    colours = face_colours(piece)
    hair = np.median(colours, axis=0)
    piece.data.materials.append(flat_material(f"{piece.name}_lining", tuple(hair.tolist())))
    slot = len(piece.data.materials) - 1
    for polygon, colour in zip(piece.data.polygons, colours, strict=True):
        if np.linalg.norm(np.array(colour) - hair) > LINING_DISTANCE:
            polygon.material_index = slot


def closed_back(piece, body):
    """Closes the back of a hair shell that is open there (`hair_bob` arrives with a second face opening at the back,
    under a second fringe): rays from the head's vertical axis (at the forehead's middle) go out backwards in the
    `BACK_AROUND` directions behind the ears, every `BACK_ROW` of the height from the hair's lowest point behind
    that axis to its top. Where a ray finds no hair between two rows that do (`fit_core.patched`), a patch in the
    hair's median colour, flat, spans the gap at the interpolated distance less `BACK_INSET` of the height, so its
    edges tuck under the hair around it."""
    lm = body.lm
    _, _, x_middle, _ = fit_core.band(body)
    vertices = [v.co.copy() for v in piece.data.vertices]
    tree = BVHTree.FromPolygons(vertices, [tuple(p.vertices) for p in piece.data.polygons])
    behind = [v.z for v in vertices if v.x < x_middle]
    rows = math.ceil((max(behind) - min(behind)) / (BACK_ROW * lm.height)) + 1
    heights = [min(behind) + (max(behind) - min(behind)) * r / (rows - 1) for r in range(rows)]
    inset = BACK_INSET * lm.height
    grid = []
    for k in range(BACK_AROUND // 4 + 1, 3 * BACK_AROUND // 4):
        a = 2 * math.pi * k / BACK_AROUND
        direction = Vector((math.cos(a), math.sin(a), 0.0))
        origins = [Vector((x_middle, lm.cy, z)) for z in heights]
        hits = [outermost(tree, o, direction, lm.height) for o in origins]
        radii = [(h - o).length if h else None for h, o in zip(hits, origins, strict=True)]
        filled = fit_core.patched(radii)
        grid.append(
            [
                (o + direction * (f - inset), r is None) if f is not None else None
                for o, r, f in zip(origins, radii, filled, strict=True)
            ]
        )
    piece.data.materials.append(flat_material(f"{piece.name}_back", median_colour(piece, piece.data.polygons)))
    mesh = bmesh.new()
    mesh.from_mesh(piece.data)
    made = {}

    def vertex(k, r):
        if (k, r) not in made:
            made[k, r] = mesh.verts.new(grid[k][r][0])
        return made[k, r]

    for k in range(len(grid) - 1):
        for r in range(rows - 1):
            corners = [(k, r), (k + 1, r), (k + 1, r + 1), (k, r + 1)]
            cells = [grid[c][d] for c, d in corners]
            if all(cells) and any(gap for _, gap in cells):
                face = mesh.faces.new([vertex(c, d) for c, d in corners])
                face.material_index = len(piece.data.materials) - 1
    mesh.to_mesh(piece.data)
    mesh.free()


REPAIRS = {"hair_bob": (recolour_lining, closed_back)}


def export(piece, path):
    os.makedirs(os.path.dirname(path), exist_ok=True)
    bpy.ops.object.select_all(action="DESELECT")
    piece.select_set(True)
    bpy.ops.export_scene.gltf(
        filepath=path,
        export_format="GLB",
        use_selection=True,
        export_yup=True,
        export_texcoords=True,
        export_normals=False,
        export_materials="EXPORT",
        export_image_format="AUTO",
        export_animations=False,
        export_skins=False,
        export_morph=False,
        export_extras=False,
        export_cameras=False,
        export_lights=False,
    )


def fit_and_push(name, kind, piece, body_obj, body, pokes, reach):
    """The raw `piece` placed by `fit_core.fit`, refined and pushed clear of the skin up to `PUSH_ROUNDS` times, then
    repaired (`REPAIRS`), so a built part is not crumpled by the push. Hair gets a scalp (`add_scalp`); a hat is rebuilt
    low-poly (`rebuilt_hat`). Glasses are rigid instead: never refined or pushed, only rebuilt low-poly (`rebuilt_glasses`). Returns (piece, fit, poke before, largest move or for glasses their
    measures, poke after)."""
    lm = body.lm
    points, normals = samples(piece, PIECE_SAMPLES)
    try:
        fitted = fit_core.fit(kind, name, points, normals, body)
    except ValueError as error:
        fail(f"{name}: cannot be fitted: {error}")
    piece = apply_fit(piece, fitted, lm.cy)
    before = worst_poke(*pokes, piece, reach)
    if kind == "glasses":
        piece, measures = rebuilt_glasses(piece, body_obj, body)
        return piece, fitted, before, measures, worst_poke(*pokes, piece, reach)
    margin = 0.0
    for _ in range(PUSH_ROUNDS):
        refine(piece, LONGEST_EDGE * lm.height)
        move = push_out(piece, body_obj, lm.height, fit_core.held_front(kind, body))
        margin = max(margin, move)
        if move == 0.0:
            break
    for repair in REPAIRS.get(name, ()):
        repair(piece, body)
    if kind == "hair":
        piece = add_scalp(piece, body_obj, body)
    if kind == "hat":
        piece = rebuilt_hat(piece, body)
    return piece, fitted, before, margin, worst_poke(*pokes, piece, reach)


def scalp(body_obj, body, colour, lower=0.0, offset=fit_core.SCALP_OFFSET):
    """A scalp: the body's own skin faces weighted to the head (welded where the body is split along UV seams), cut
    along `fit_core.hairline` (its front and nape heights and the slope between, the front `lower` down; the cut's new
    corners carry no weights, hence the order), those above it moved out along their normals by `offset` of the
    height, in the material `hair_scalp` coloured flat `colour`."""
    lm = body.lm
    line = fit_core.hairline(body, lower)
    head = next((g.index for g in body_obj.vertex_groups if g.name == "head"), None)
    skin = next((i for i, m in enumerate(body_obj.data.materials) if m and m.name.split(".")[0] == "skin"), None)
    if head is None or skin is None:
        fail("the body has no head weights or skin material to build a scalp from")
    mesh = bmesh.new()
    mesh.from_mesh(body_obj.data)
    bmesh.ops.remove_doubles(mesh, verts=mesh.verts, dist=WELD)
    deform = mesh.verts.layers.deform.active

    def on_head(face):
        return face.material_index == skin and all(v[deform].get(head, 0.0) >= 0.5 for v in face.verts)

    bmesh.ops.delete(mesh, geom=[f for f in mesh.faces if not on_head(f)], context="FACES")
    slope = Vector((line.nape - line.front, 0.0, line.drop))
    for co, no in (
        ((0.0, 0.0, line.front), (0.0, 0.0, 1.0)),
        ((0.0, 0.0, line.nape), (0.0, 0.0, 1.0)),
        ((line.ear_back, 0.0, line.front), slope),
    ):
        geom = mesh.verts[:] + mesh.edges[:] + mesh.faces[:]
        bmesh.ops.bisect_plane(mesh, geom=geom, plane_co=co, plane_no=no)
    above = [f for f in mesh.faces if (m := f.calc_center_median()).z >= line.at(m.x)]
    bmesh.ops.delete(mesh, geom=[f for f in mesh.faces if f not in above], context="FACES")
    bmesh.ops.delete(mesh, geom=[v for v in mesh.verts if not v.link_faces], context="VERTS")
    mesh.normal_update()
    for v in mesh.verts:
        v.co += v.normal * offset * lm.height
    bmesh.ops.triangulate(mesh, faces=mesh.faces)
    mesh.verts.layers.deform.remove(deform)
    for face in mesh.faces:
        face.material_index = 0
    data = bpy.data.meshes.new("scalp")
    mesh.to_mesh(data)
    mesh.free()
    data.materials.append(flat_material("hair_scalp", colour))
    obj = bpy.data.objects.new("scalp", data)
    bpy.context.scene.collection.objects.link(obj)
    return obj


def add_scalp(piece, body_obj, body):
    """Merges a `scalp` in the hair's median face colour into hair, so no bare head shows wherever the raw hair is
    open."""
    return join(piece.name, [piece, scalp(body_obj, body, median_colour(piece, piece.data.polygons))])


def buzz_cut(name, raw, body_obj, body):
    """A buzz cut is a `scalp` alone, its hairline `fit_core.BUZZ_LOWER` lower on the forehead and
    `fit_core.BUZZ_OFFSET` of the height off the skin, in the raw Tripo cut's median colour: its own shell (a fringe
    ledge and a strap at the back) reads as a helmet."""
    colour = median_colour(raw, raw.data.polygons)
    cut = scalp(body_obj, body, colour, fit_core.BUZZ_LOWER, fit_core.BUZZ_OFFSET)
    cut.name = cut.data.name = name
    return cut


def budget(kind):
    with open(BUDGETS) as file:
        return core.family_for_kind(json.load(file), kind)[1]["trisPerRoot"]


def replaced(piece, mesh, materials):
    """`piece` with its mesh replaced by the bmesh `mesh` (triangulated) in `materials`."""
    bmesh.ops.triangulate(mesh, faces=mesh.faces)
    data = bpy.data.meshes.new(piece.name)
    mesh.to_mesh(data)
    mesh.free()
    for material in materials:
        data.materials.append(material)
    old = piece.data
    piece.data = data
    bpy.data.meshes.remove(old)
    return piece


def eye_centres(body_obj):
    """The centre of each eye of the body (left, then right): its `eye` material's corners on that side."""
    eye = next(i for i, m in enumerate(body_obj.data.materials) if m and m.name.split(".")[0] == "eye")
    corners = [
        body_obj.data.vertices[v].co for p in body_obj.data.polygons if p.material_index == eye for v in p.vertices
    ]
    middle = sum((c.y for c in corners)) / len(corners)
    sides = ([c for c in corners if c.y > middle], [c for c in corners if c.y <= middle])
    return [sum(side, Vector()) / len(side) for side in sides]


def rebuilt_glasses(piece, body_obj, body):
    """Glasses rebuilt for their budget from simple shapes, in flat colours: a flat frame front with the silhouette of
    the raw front, two flat lenses just ahead of it, two straight arms. The raw front is sampled by rays from ahead
    on a grid `GLASSES_GRID` apart; a hit on a face whose colour lies more than `LENS_DISTANCE` (linear RGB) from the
    arms' median colour is lens, and the empty cells the frame encloses are lens too (pale `CLEAR_LENS` when the raw
    has no lens faces). The front's outline keeps `PLATE_CORNERS` corners, each lens's `LENS_CORNERS`
    (`fit_core.outline`, `fit_core.simplified`). The front stands `fit_core.FRAME_GAP` of the height ahead of the face
    behind it (`fit_core.face_plane`), moved so the middle of its lenses (of its two halves, when it has no lens of its
    own) is the middle of the body's eyes. Each arm runs straight from the front's side, a quarter of its height over
    the eyes, back to the top of the ear (the ear's middle front to back, the forehead's side), its section the raw
    arm's height in its middle third, within `ARM_SECTION` of the body height. Returns the glasses and a line of
    measures: frame width over head width, the gap to the face, the worst eye-centre error. The face behind the front
    is measured on the body's own surface, by rays from ahead across the front's box, the nose (`fit_core.NOSE` either
    side of the centre line) left out."""
    lm = body.lm
    vertices = [v.co.copy() for v in piece.data.vertices]
    colours = face_colours(piece)
    centres = [p.center for p in piece.data.polygons]
    foremost = max(v.x for v in vertices)
    depth = FRONT_DEPTH * lm.height
    arm_faces = [i for i, c in enumerate(centres) if c.x < foremost - depth]
    frame_colour = np.median([colours[i] for i in arm_faces or range(len(colours))], axis=0)
    front = [v for v in vertices if v.x >= foremost - depth]
    ylo, zlo = min(v.y for v in front), min(v.z for v in front)
    columns = int((max(v.y for v in front) - ylo) / GLASSES_GRID) + 1
    rows = int((max(v.z for v in front) - zlo) / GLASSES_GRID) + 1
    tree = bvh(piece)
    hits, glass, lens_faces = set(), set(), []
    for i in range(columns):
        for j in range(rows):
            origin = Vector((foremost + depth, ylo + (i + 0.5) * GLASSES_GRID, zlo + (j + 0.5) * GLASSES_GRID))
            location, _, index, _ = tree.ray_cast(origin, Vector((-1.0, 0.0, 0.0)), 3 * depth)
            if location is None:
                continue
            hits.add((i, j))
            if np.linalg.norm(np.array(colours[index]) - frame_colour) > LENS_DISTANCE:
                glass.add((i, j))
                lens_faces.append(colours[index])
    if not hits:
        fail(f"{piece.name}: no frame front found to rebuild")
    plate = fit_core.grid_components(hits)[0]
    lens_cells = glass | fit_core.holes(plate)
    lens_colour = np.median(lens_faces, axis=0) if lens_faces else np.array(CLEAR_LENS)
    lenses = [g for g in fit_core.grid_components(lens_cells) if len(g) >= LENS_MIN][:2]
    split = (min(c[0] for c in plate) + max(c[0] for c in plate) + 1) / 2
    halves = lenses if len(lenses) == 2 else [{c for c in plate if c[0] >= split}, {c for c in plate if c[0] < split}]
    eyes = eye_centres(body_obj)
    cell_middles = sorted(
        (Vector(((sum(c[0] for c in g) / len(g) + 0.5), (sum(c[1] for c in g) / len(g) + 0.5))) for g in halves),
        key=lambda m: -m.x,
    )
    shift = (
        sum(
            ((Vector((e.y, e.z)) - (Vector((ylo, zlo)) + m * GLASSES_GRID)) for e, m in zip(eyes, cell_middles)),
            Vector((0.0, 0.0)),
        )
        / 2
    )
    half_width = (max(c[0] for c in plate) - min(c[0] for c in plate) + 1) * GLASSES_GRID / 2
    half_height = (max(c[1] for c in plate) - min(c[1] for c in plate) + 1) * GLASSES_GRID / 2
    skin = bvh(body_obj)
    middle = Vector((0.0, ylo + columns * GLASSES_GRID / 2 + shift.x, zlo + rows * GLASSES_GRID / 2 + shift.y))
    behind = []
    for i in range(columns):
        for j in range(rows):
            y, z = middle.y + (i + 0.5) * GLASSES_GRID - half_width, middle.z + (j + 0.5) * GLASSES_GRID - half_height
            if abs(y - body.eyes[1]) > fit_core.NOSE * lm.height:
                hit = skin.ray_cast(Vector((foremost + lm.height, y, z)), Vector((-1.0, 0.0, 0.0)), 2 * lm.height)[0]
                behind += [hit.x] if hit else []
    face = max(behind, default=fit_core.face_plane(body, half_width, half_height))
    x = face + fit_core.FRAME_GAP * lm.height

    def corner(c, ahead=0.0):
        return Vector((x + ahead, ylo + c[0] * GLASSES_GRID + shift.x, zlo + c[1] * GLASSES_GRID + shift.y))

    mesh = bmesh.new()
    outline = [corner(c) for c in fit_core.simplified(fit_core.outline(plate), PLATE_CORNERS)]
    mesh.faces.new([mesh.verts.new(p) for p in outline])
    for cells in lenses:
        lens = fit_core.simplified(fit_core.outline(cells), LENS_CORNERS)
        mesh.faces.new([mesh.verts.new(corner(c, LENS_GAP)) for c in lens]).material_index = 1
    ears = fit_core.ears(body)
    forehead = fit_core.band(body)[0] / 2
    section = ARM_SECTION[0] * lm.height
    arms = [v for v in vertices if v.x < foremost - depth]
    if arms:
        length = foremost - min(v.x for v in arms)
        third = [v.z for v in arms if foremost - 2 * length / 3 <= v.x <= foremost - length / 3]
        if third:
            section = min(ARM_SECTION[1] * lm.height, max(section, max(third) - min(third)))
    hinge_z = body.eyes[2] + half_height / 2
    for side in (1, -1):
        edge = max(outline, key=lambda p: side * p.y)
        ear = [p for p in ears if side * (p[1] - body.eyes[1]) > 0] or [(edge.x - 0.1 * lm.height, 0.0, hinge_z)]
        start = Vector((x, edge.y - side * section / 2, hinge_z))
        end = Vector((sum(p[0] for p in ear) / len(ear), body.eyes[1] + side * forehead, max(p[2] for p in ear)))
        half = Vector((0.0, section / 4, 0.0)), Vector((0.0, 0.0, section / 2))
        ring = [lambda p, a=a, b=b: p + a * half[0] + b * half[1] for a, b in ((1, 1), (-1, 1), (-1, -1), (1, -1))]
        near = [mesh.verts.new(f(start)) for f in ring]
        far = [mesh.verts.new(f(end)) for f in ring]
        for k in range(4):
            mesh.faces.new((near[k - 1], near[k], far[k], far[k - 1]))
        mesh.faces.new(far)
    width = max(p.y for p in outline) - min(p.y for p in outline)
    lens_centres = [
        Vector((x, ylo + m.x * GLASSES_GRID + shift.x, zlo + m.y * GLASSES_GRID + shift.y)) for m in cell_middles
    ]
    error = max((Vector((0.0, e.y - c.y, e.z - c.z))).length for e, c in zip(eyes, lens_centres))
    measures = (
        f"frame {width / fit_core.head_width(body):.2f} of the head wide, {1000 * (x - face):.1f} mm off "
        f"the face, eye centres off by {1000 * error:.1f} mm"
    )
    glasses = replaced(
        piece,
        mesh,
        [
            flat_material("glasses", tuple(frame_colour.tolist())),
            flat_material("glasses_lens", tuple(lens_colour.tolist())),
        ],
    )
    return glasses, measures


def outermost(tree, origin, direction, reach):
    """The farthest point where the ray from `origin` along `direction` crosses the surface in `tree`, within `reach`."""
    found, start = None, origin
    for _ in range(OUTERMOST_HITS):
        location, _, _, distance = tree.ray_cast(start, direction, reach)
        if location is None:
            break
        found, start = location, location + direction * WELD * 10
        reach -= distance
    return found


def rebuilt_hat(piece, body):
    """A hat rebuilt for its budget: a dome of `DOME_AROUND` columns and `DOME_RINGS` rings over the crown, each column
    starting at the crown's lowest point in its direction and climbing to the top in rings set on the crown's
    outermost surface along rays from the middle of the head at the forehead. The raw crown's colours, texture panels
    included, are baked onto it (`baked`); a brimmed hat's raw brim (and, when the brim's colour is its own, faces no more
    than `BRIM_REACH` behind the forehead's front nearer that colour than the crown's: a curved brim's root rising up the crown) and its inside
    (faces turned toward the middle of the head) are dropped first, so the dome's front does not take the colour of
    the brim or of a darker lining.

    A hat that reaches `BRIM_MIN` of the height ahead of the forehead (`fit_core.held_front`: a cap's peak, not a flat
    cap's short one) gets a brim (`brim`), the dome's front rim lowered or raised to its root; a hat in `CUFFED` gets a cuff (`cuff`) on a dome of `CUFF_AROUND` columns
    and `CUFF_RINGS` rings."""
    lm = body.lm
    name = piece.name
    around, rings = (CUFF_AROUND, CUFF_RINGS) if name in CUFFED else (DOME_AROUND, DOME_RINGS)
    vertices = [v.co.copy() for v in piece.data.vertices]
    reach_x = fit_core.held_front("hat", body) + BRIM_REACH * lm.height
    peaked = max(v.x for v in vertices) - fit_core.held_front("hat", body) >= BRIM_MIN * lm.height
    raw_brim = [p for p in piece.data.polygons if peaked and p.center.x > reach_x]
    crown = [p for p in piece.data.polygons if p.center.x <= reach_x]
    tree = BVHTree.FromPolygons(vertices, [tuple(p.vertices) for p in crown])
    _, _, x_middle, _ = fit_core.band(body)
    middle = Vector((x_middle, lm.cy, body.eyes[2] + fit_core.HAT_BAND * lm.height))
    used = {i for p in crown for i in p.vertices}
    mesh = bmesh.new()
    columns = []
    for k in range(around):
        a = 2 * math.pi * k / around
        sector = [
            vertices[i]
            for i in used
            if abs(
                (math.atan2(vertices[i].y - middle.y, vertices[i].x - middle.x) - a + math.pi) % (2 * math.pi) - math.pi
            )
            < math.pi / around
        ]
        rim = min(sector, key=lambda v: v.z) if sector else middle + Vector((math.cos(a), math.sin(a), 0.0)) * 0.05
        low = math.atan2(rim.z - middle.z, (rim - middle).xy.length)
        column = [rim]
        for r in range(1, rings + 1):
            e = low + (math.pi / 2 - low) * r / (rings + 1)
            direction = Vector((math.cos(e) * math.cos(a), math.cos(e) * math.sin(a), math.sin(e)))
            column.append(outermost(tree, middle, direction, lm.height) or column[-1])
        columns.append([mesh.verts.new(p) for p in column])
    apex = mesh.verts.new(outermost(tree, middle, Vector((0.0, 0.0, 1.0)), lm.height) or middle)
    for k in range(around):
        a, b = columns[k - 1], columns[k]
        for r in range(rings):
            mesh.faces.new((a[r], b[r], b[r + 1], a[r + 1]))
        mesh.faces.new((a[-1], b[-1], apex))
    if name in CUFFED:
        cuff(mesh, columns, middle, apex.co.z, lm)
    flat = None
    if raw_brim:
        crown_colour = np.array(median_colour(piece, crown))
        brim_colour = np.array(median_colour(piece, raw_brim))
        far = [vertices[i] for p in raw_brim for i in p.vertices]
        flat = brim_colour if np.linalg.norm(brim_colour - crown_colour) > BRIM_DISTANCE else crown_colour
        front = fit_core.held_front("hat", body)
        root = [v.z for v in vertices if front < v.x <= reach_x] or [columns[0][0].co.z]
        for k in range(-BRIM_SPAN, BRIM_SPAN + 1):
            columns[k][0].co.z = max(min(root), fit_core.brim_floor(lm))
        brim(mesh, [c[0].co for c in columns], far, lm)
        cut = bmesh.new()
        cut.from_mesh(piece.data)

        colours = np.array(face_colours(piece))
        apart = np.linalg.norm(brim_colour - crown_colour) > BRIM_DISTANCE
        brimmish = np.linalg.norm(colours - brim_colour, axis=1) < np.linalg.norm(colours - crown_colour, axis=1)

        def hidden(face):
            centre = face.calc_center_median()
            root = apart and centre.x > front - BRIM_REACH * lm.height and brimmish[face.index]
            return centre.x > reach_x or root or face.normal.dot(centre - middle) < 0

        cut.normal_update()
        bmesh.ops.delete(cut, geom=[f for f in cut.faces if hidden(f)], context="FACES")
        cut.to_mesh(piece.data)
        cut.free()
    bmesh.ops.recalc_face_normals(mesh, faces=mesh.faces)
    low = bpy.data.objects.new(f"{name}_low", bpy.data.meshes.new(f"{name}_low"))
    bpy.context.scene.collection.objects.link(low)
    replaced(low, mesh, [])
    baked(low, piece, "hat", lm.height, name in PANELLED, middle)
    if flat is not None:
        low.data.materials.append(flat_material("hat_brim", tuple(flat.tolist())))
    bpy.data.objects.remove(piece)
    low.name = low.data.name = name
    return low


def brim(mesh, rim, far, lm):
    """A brim on the dome of `mesh` whose bottom ring is `rim` (from straight ahead, counter-clockwise): one convex
    slab `BRIM_THICKNESS` of the height thick in material 1, its back edge the rim's `BRIM_SPAN` points either side of
    straight ahead (`rebuilt_hat` sets them all to the bottom of the raw brim's root, so the slab stays level instead of
    tilting up into the crown where the rim rises to the sides), its front edge a half-ellipse round the head's middle through the rim's two end points and the raw
    brim's (`far`) foremost point, sloping down as far as the raw brim's tip below the rim ahead, never below
    `fit_core.brim_floor`."""
    floor = fit_core.brim_floor(lm)
    thick = BRIM_THICKNESS * lm.height
    span = [rim[k] for k in range(-BRIM_SPAN, BRIM_SPAN + 1)]
    angle = 2 * math.pi * BRIM_SPAN / len(rim)
    centre = Vector(((rim[0].x + rim[len(rim) // 2].x) / 2, (rim[0].y + rim[len(rim) // 2].y) / 2))
    tip = max(far, key=lambda p: p.x)
    reach_x = max(tip.x - centre.x, (rim[0].xy - centre).length)
    reach_y = max(abs(span[0].y - centre.y), abs(span[-1].y - centre.y)) / math.sin(angle)
    drop = min(0.0, tip.z - rim[0].z)
    edges = []
    for k, root in enumerate(span):
        a = angle * (k - BRIM_SPAN) / BRIM_SPAN
        back = root
        outer = Vector((centre.x + reach_x * math.cos(a), centre.y + reach_y * math.sin(a), rim[0].z + drop))
        edges.append([Vector((p.x, p.y, max(p.z, floor))) for p in (back, outer)])
    bottom = [[mesh.verts.new(p) for p in pair] for pair in edges]
    top = [[mesh.verts.new(p + Vector((0.0, 0.0, thick))) for p in pair] for pair in edges]
    faces = []
    for k in range(1, len(edges)):
        faces.append(mesh.faces.new((top[k - 1][0], top[k - 1][1], top[k][1], top[k][0])))
        faces.append(mesh.faces.new((bottom[k][0], bottom[k][1], bottom[k - 1][1], bottom[k - 1][0])))
        faces.append(mesh.faces.new((bottom[k - 1][1], bottom[k][1], top[k][1], top[k - 1][1])))
    for k in (0, -1):
        faces.append(mesh.faces.new((bottom[k][0], bottom[k][1], top[k][1], top[k][0])))
    for face in faces:
        face.material_index = 1


def cuff(mesh, columns, middle, apex, lm):
    """A folded cuff round the dome of `mesh` (`columns` from its rim up): its rim ring copied `CUFF_DEPTH` of the
    height outward, a wall up `CUFF_HEIGHT` of the way from the rim to the top (`apex`), and a lip back in to the
    dome's first ring."""
    rims = [c[0] for c in columns]
    out = []
    for vertex in rims:
        away = (vertex.co.xy - middle.xy).normalized() * CUFF_DEPTH * lm.height
        base = vertex.co + Vector((away.x, away.y, 0.0))
        out.append(
            (mesh.verts.new(base), mesh.verts.new(base + Vector((0.0, 0.0, CUFF_HEIGHT * (apex - vertex.co.z)))))
        )
    for k in range(len(columns)):
        (a_low, a_high), (b_low, b_high) = out[k - 1], out[k]
        mesh.faces.new((rims[k - 1], rims[k], b_low, a_low))
        mesh.faces.new((a_low, b_low, b_high, a_high))
        mesh.faces.new((a_high, b_high, columns[k][1], columns[k - 1][1]))


def texel_points(obj, size):
    """The point of `obj`'s material-0 faces under each texel centre of its active UV map at `size` x `size`, NaN where
    no such face is."""
    mesh = obj.data
    mesh.calc_loop_triangles()
    uv = np.empty(len(mesh.loops) * 2)
    mesh.uv_layers.active.data.foreach_get("uv", uv)
    uv = uv.reshape(-1, 2) * size
    co = np.empty(len(mesh.vertices) * 3)
    mesh.vertices.foreach_get("co", co)
    co = co.reshape(-1, 3)
    points = np.full((size, size, 3), np.nan)
    for tri in mesh.loop_triangles:
        if tri.material_index != 0:
            continue
        a, b, c = uv[list(tri.loops)]
        edges = np.array([b - a, c - a]).T
        if abs(np.linalg.det(edges)) < 1e-12:
            continue
        low = np.clip(np.floor(np.min([a, b, c], axis=0)).astype(int), 0, size - 1)
        high = np.clip(np.ceil(np.max([a, b, c], axis=0)).astype(int), 0, size - 1)
        xs, ys = np.meshgrid(np.arange(low[0], high[0] + 1), np.arange(low[1], high[1] + 1))
        st = (np.stack([xs + 0.5, ys + 0.5], axis=-1) - a) @ np.linalg.inv(edges).T
        inside = (st[..., 0] >= 0) & (st[..., 1] >= 0) & (st.sum(axis=-1) <= 1)
        pa, pb, pc = co[list(tri.vertices)]
        world = pa + st[..., :1] * (pb - pa) + st[..., 1:] * (pc - pa)
        points[ys[inside], xs[inside]] = world[inside]
    return points


def cleaned(low, image, crown, panelled, middle):
    """`image` (baked onto `low`) with every `fit_core.stray` texel set to the crown's colour, and on a `panelled` hat
    the panel's texels below its `fit_core.panel_floor` too, so the panel's lower edge runs straight round the
    vertical axis through `middle`; there the `BAKE_MARGIN` texels round each UV island are grown again from the
    island's cleaned edge, so no panel colour is left in them."""
    size = image.size[0]
    pixels = np.empty(size * size * 4, dtype=np.float32)
    image.pixels.foreach_get(pixels)
    pixels = pixels.reshape(size, size, 4)
    colours = pixels[..., :3]
    bad = np.array([fit_core.stray(c, crown, panelled) for c in colours.reshape(-1, 3).tolist()]).reshape(size, size)
    if panelled:
        points = texel_points(low, size)
        known = ~np.isnan(points[..., 0])
        panel = known & ~bad & (np.linalg.norm(colours - np.array(crown), axis=-1) > fit_core.TEXEL_DISTANCE)
        texels = [(math.atan2(p[1] - middle.y, p[0] - middle.x), p[2]) for p in points[panel].tolist()]
        floor = fit_core.panel_floor(texels)
        if floor is not None:
            bad |= panel & (np.where(known, points[..., 2], np.inf) < floor)
        colours[bad] = crown
        for _ in range(BAKE_MARGIN):
            for axis, step in ((0, 1), (0, -1), (1, 1), (1, -1)):
                near = np.roll(known, step, axis=axis) & ~known
                colours[near] = np.roll(colours, step, axis=axis)[near]
                known |= near
    colours[bad] = crown
    image.pixels.foreach_set(pixels.ravel())


def baked(low, high, material, height, panelled, middle):
    """Bakes the colour of `high` onto `low` (unwrapped afresh) into a `BAKE_SIZE` texture of material `material`,
    casting from `BAKE_REACH` of the body height outside `low` inwards. The texture starts in `high`'s median colour, so
    where a ray finds nothing (an opening in the raw hat) the dome is not black; afterwards it is `cleaned` against that
    colour."""
    scene = bpy.context.scene
    scene.render.engine = "CYCLES"
    scene.cycles.device = "CPU"
    scene.cycles.samples = 1
    for mat in high.data.materials:
        bsdf = next(n for n in mat.node_tree.nodes if n.bl_idname == "ShaderNodeBsdfPrincipled")
        colour = bsdf.inputs["Base Color"]
        bsdf.inputs["Emission Strength"].default_value = 1.0
        if colour.links:
            mat.node_tree.links.new(colour.links[0].from_socket, bsdf.inputs["Emission Color"])
        else:
            bsdf.inputs["Emission Color"].default_value = colour.default_value
    image = bpy.data.images.new(f"{low.name}_colour", BAKE_SIZE, BAKE_SIZE)
    fill = Color(median_colour(high, high.data.polygons)).from_scene_linear_to_srgb()
    image.pixels.foreach_set(np.tile([*fill, 1.0], BAKE_SIZE * BAKE_SIZE).astype(np.float32))
    mat = bpy.data.materials.new(material)
    texture = mat.node_tree.nodes.new("ShaderNodeTexImage")
    texture.image = image
    mat.node_tree.links.new(texture.outputs["Color"], mat.node_tree.nodes["Principled BSDF"].inputs["Base Color"])
    mat.node_tree.nodes.active = texture
    low.data.materials.append(mat)
    low.data.uv_layers.new(name="UVMap")
    bpy.ops.object.select_all(action="DESELECT")
    low.select_set(True)
    bpy.context.view_layer.objects.active = low
    bpy.ops.object.mode_set(mode="EDIT")
    bpy.ops.mesh.select_all(action="SELECT")
    bpy.ops.uv.smart_project(island_margin=0.02)
    bpy.ops.object.mode_set(mode="OBJECT")
    high.select_set(True)
    reach = BAKE_REACH * height
    bpy.ops.object.bake(
        type="EMIT",
        use_selected_to_active=True,
        cage_extrusion=reach,
        max_ray_distance=3 * reach,
        margin=BAKE_MARGIN,
        use_clear=False,
    )
    cleaned(low, image, tuple(fill), panelled, middle)
    image.pack()


def describe(fitted):
    placement = fitted.placements[0]
    scale = (
        "x".join(f"{v:.3f}" for v in placement.scale) if len(set(placement.scale)) > 1 else f"{placement.scale[0]:.3f}"
    )
    sleeve = (
        f", sleeves {fitted.sleeve.raw:.0f} deg turned by {fitted.sleeve.delta:+.0f}"
        f", stretched x{fitted.sleeve.stretch:.2f}, moved {1000 * fitted.sleeve.shift[0]:+.0f},"
        f"{1000 * fitted.sleeve.shift[1]:+.0f} mm"
        if fitted.sleeve
        else ""
    )
    legs = (
        ", legs moved " + " / ".join(f"{1000 * dx:+.0f},{1000 * dy:+.0f} mm" for dx, dy in fitted.legs.shifts.values())
        if fitted.legs
        else ""
    )
    pair = (
        f", {len(fitted.placements)} parts" if len(fitted.placements) > 1 else (", mirrored" if fitted.mirror else "")
    )
    return f"facing {fitted.facing} ({fitted.cue}), scale {scale}{pair}{sleeve}{legs}"


def main():
    args = parse()
    name = os.path.splitext(os.path.basename(args.input))[0]
    try:
        kind = core.kind_of(name)
    except ValueError as error:
        fail(str(error))
    if kind not in core.PIECE_KINDS:
        fail(f"{name}: a {kind} is not a kit piece; only pieces are fitted")

    reset_scene()
    body_obj, body = load_body(os.path.abspath(args.body), args.kind_body)
    lm = body.lm
    piece = join(name, import_meshes(os.path.abspath(args.input)))
    for obj in [o for o in bpy.data.objects if o not in (piece, body_obj)]:
        bpy.data.objects.remove(obj)
    step = max(1, len(body.points) // POKE_SAMPLES)
    pokes = body.points[::step], body.normals[::step]
    reach = POKE_REACH * lm.height
    if kind == "gloves":
        raw, piece = piece, build_gloves(name, piece, body_obj, lm)
        bpy.data.objects.remove(raw)
        after = worst_poke(*pokes, piece, reach)
        summary = f"built from the body's hands, {1000 * fit_core.GLOVE_OFFSET * lm.height:.0f} mm off the skin"
    elif name == "hair_buzz":
        raw, piece = piece, buzz_cut(name, piece, body_obj, body)
        bpy.data.objects.remove(raw)
        after = worst_poke(*pokes, piece, reach)
        summary = f"the scalp alone, {1000 * fit_core.BUZZ_OFFSET * lm.height:.0f} mm off the skin"
    else:
        piece, fitted, before, margin, after = fit_and_push(name, kind, piece, body_obj, body, pokes, reach)
        move = margin if kind == "glasses" else f"pushed up to {1000 * margin:.0f} mm"
        summary = f"{describe(fitted)}; poke {1000 * before[0]:.0f} mm, {move}"
    if kind in ("hat", "glasses"):
        tris = sum(len(p.vertices) - 2 for p in piece.data.polygons)
        if tris > budget(kind):
            fail(f"{name}: rebuilt with {tris} triangles, over the {kind} budget of {budget(kind)}")
        summary += f", {tris} triangles"
    print(
        f"fit: {name} {summary}, worst left {1000 * after[0]:.0f} mm "
        f"({after[1]} of {len(pokes[0])} skin samples under the piece)"
    )

    final, _ = samples(piece, POINT_LIMIT)
    problems = core.fit_problems(name, kind, final, lm)
    bpy.data.objects.remove(body_obj)
    good, rejected = os.path.join(args.out, f"{name}.glb"), os.path.join(args.out, REJECTED, f"{name}.glb")
    path, stale = (rejected, good) if problems else (good, rejected)
    if os.path.exists(stale):
        os.remove(stale)
    export(piece, path)
    if problems:
        fail("\n".join(problems) + f"\n{name}: outside its region, written to {path} for the sheet only")
    print(f"fit: wrote {path}")


if __name__ == "__main__":
    main()
