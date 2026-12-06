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
from common import reset_scene  # noqa: E402

POINT_LIMIT = 60000
MEASURE_LIMIT = 12000
PIECE_SAMPLES = 20000
POKE_SAMPLES = 6000
SMOOTHING = 0.03
POKE_REACH = 0.04
PUSH_ROUNDS = 3
REFINE_ROUNDS = 4
LONGEST_EDGE = 0.015
BRIM_THICKNESS = 0.004
LINING_DISTANCE = 0.3
WELD = 1e-5
BRIM_BINS = 64
BRIM_RINGS = 6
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
    """Linear RGB of each face of `obj`: the median of its base colour texture at the face's corners, or the
    material's flat base colour when it has no texture."""
    for mat in obj.data.materials:
        bsdf = next((n for n in mat.node_tree.nodes if n.bl_idname == "ShaderNodeBsdfPrincipled"), None)
        if bsdf is None:
            continue
        links = bsdf.inputs["Base Color"].links
        image = getattr(links[0].from_node, "image", None) if links else None
        uvs = obj.data.uv_layers.active
        if image is None or uvs is None:
            return [tuple(bsdf.inputs["Base Color"].default_value[:3])] * len(obj.data.polygons)
        width, height = image.size
        pixels = np.empty(width * height * 4, dtype=np.float32)
        image.pixels.foreach_get(pixels)
        pixels = pixels.reshape(height, width, 4)
        colours = []
        for polygon in obj.data.polygons:
            corners = [uvs.data[i].uv for i in polygon.loop_indices]
            texels = [pixels[int(uv[1] * height) % height, int(uv[0] * width) % width, :3] for uv in corners]
            colours.append(tuple(Color(np.median(texels, axis=0).tolist()).from_srgb_to_scene_linear()))
        return colours
    return [(0.8, 0.8, 0.8)] * len(obj.data.polygons)


def median_colour(obj, polygons):
    colours = face_colours(obj)
    return tuple(np.median([colours[p.index] for p in polygons], axis=0).tolist())


def flat_material(name, colour):
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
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


def islands(obj):
    """Vertex index sets of the connected parts of `obj`, vertices at the same spot (split along UV seams) joined."""
    parent = list(range(len(obj.data.vertices)))

    def root(i):
        while parent[i] != i:
            parent[i] = parent[parent[i]]
            i = parent[i]
        return i

    spots = {}
    for v in obj.data.vertices:
        spot = tuple(round(c, 6) for c in v.co)
        parent[root(v.index)] = root(spots.setdefault(spot, v.index))
    for edge in obj.data.edges:
        parent[root(edge.vertices[0])] = root(edge.vertices[1])
    parts = {}
    for v in obj.data.vertices:
        parts.setdefault(root(v.index), set()).add(v.index)
    return list(parts.values())


def fill_brim(piece, lm):
    """A brim delivered as a tube outline only (`hat_cap_checker`) filled into a solid curved slab `BRIM_THICKNESS` of
    the height thick, in the outline's own colour. The outline is the part of the cap furthest forward; its edge is its
    farthest vertex from its middle in each of `BRIM_BINS` directions around it, and the slab runs in `BRIM_RINGS`
    rings from that middle out to the edge, so it follows the outline's curve. The outline stays as the brim's
    rim. Nothing of the brim (outline or slab, keeping its thickness) droops below `fit_core.brim_floor`."""
    outline = max(islands(piece), key=lambda part: sum(piece.data.vertices[i].co.x for i in part) / len(part))
    points = [piece.data.vertices[i].co for i in outline]
    middle = sum(points, Vector()) / len(points)
    bins = {}
    for p in points:
        key = int((math.atan2(p.y - middle.y, p.x - middle.x) + math.pi) / (2 * math.pi) * BRIM_BINS) % BRIM_BINS
        if key not in bins or (p - middle).xy.length > (bins[key] - middle).xy.length:
            bins[key] = p
    rim = [bins[k] for k in sorted(bins)]
    colour = median_colour(piece, [p for p in piece.data.polygons if p.vertices[0] in outline])
    piece.data.materials.append(flat_material("hat", colour))
    slot = len(piece.data.materials) - 1
    mesh = bmesh.new()
    mesh.from_mesh(piece.data)
    half = Vector((0.0, 0.0, BRIM_THICKNESS * lm.height / 2))
    floor = fit_core.brim_floor(lm)

    def above(point, side):
        lowest = floor + (2 * half.z if side > 0 else 0.0)
        return Vector((point.x, point.y, max(point.z, lowest)))

    for v in mesh.verts:
        if v.index in outline:
            v.co.z = max(v.co.z, floor)
    for side in (1, -1):
        centre = mesh.verts.new(above(middle + side * half, side))
        rings = [
            [mesh.verts.new(above(middle + (p - middle) * r / BRIM_RINGS + side * half, side)) for p in rim]
            for r in range(1, BRIM_RINGS + 1)
        ]
        faces = [(centre, rings[0][i - 1], rings[0][i]) for i in range(len(rim))]
        faces += [(a[i - 1], b[i - 1], b[i], a[i]) for a, b in zip(rings, rings[1:]) for i in range(len(rim))]
        for corners in faces:
            face = mesh.faces.new(corners if side > 0 else corners[::-1])
            face.material_index = slot
        if side > 0:
            top = rings[-1]
        else:
            for i in range(len(rim)):
                face = mesh.faces.new((top[i - 1], top[i], rings[-1][i], rings[-1][i - 1]))
                face.material_index = slot
    mesh.to_mesh(piece.data)
    mesh.free()
    piece.data.update()


def recolour_lining(piece, lm):
    """Faces painted far off the piece's own colour (`LINING_DISTANCE` in linear RGB from its median face colour) get
    that colour, flat: `hair_bob` arrives with the inside of its side curtains painted teal, showing round the face."""
    colours = face_colours(piece)
    hair = np.median(colours, axis=0)
    piece.data.materials.append(flat_material(f"{piece.name}_lining", tuple(hair.tolist())))
    slot = len(piece.data.materials) - 1
    for polygon, colour in zip(piece.data.polygons, colours, strict=True):
        if np.linalg.norm(np.array(colour) - hair) > LINING_DISTANCE:
            polygon.material_index = slot


REPAIRS = {"hat_cap_checker": fill_brim, "hair_bob": recolour_lining}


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
    repaired (`REPAIRS`), so a built part is not crumpled by the push. Glasses are rigid instead: never refined or
    pushed, only grown whole about the bridge (`widen`). Returns (piece, fit, poke before, largest move, poke after)."""
    lm = body.lm
    points, normals = samples(piece, PIECE_SAMPLES)
    try:
        fitted = fit_core.fit(kind, name, points, normals, body)
    except ValueError as error:
        fail(f"{name}: cannot be fitted: {error}")
    piece = apply_fit(piece, fitted, lm.cy)
    before = worst_poke(*pokes, piece, reach)
    if kind == "glasses":
        growth = widen(piece, body, pokes, reach)
        return piece, fitted, before, growth - 1.0, worst_poke(*pokes, piece, reach)
    margin = 0.0
    for _ in range(PUSH_ROUNDS):
        refine(piece, LONGEST_EDGE * lm.height)
        move = push_out(piece, body_obj, lm.height, fit_core.held_front(kind, body))
        margin = max(margin, move)
        if move == 0.0:
            break
    if name in REPAIRS:
        REPAIRS[name](piece, lm)
    return piece, fitted, before, margin, worst_poke(*pokes, piece, reach)


def widen(piece, body, pokes, reach):
    """Grows rigid glasses uniformly about the bridge (front middle at eye height) by `fit_core.widening` until no head
    sample shows through them; returns the growth kept."""
    vertices = piece.data.vertices
    original = [v.co.copy() for v in vertices]
    bridge = Vector((max(v.x for v in original), body.lm.cy, body.eyes[2]))
    head = [(p, n) for p, n in zip(*pokes, strict=True) if p[2] > body.lm.neck_top]
    points, normals = [p for p, _ in head], [n for _, n in head]

    def grow(growth):
        for vertex, co in zip(vertices, original, strict=True):
            vertex.co = bridge + (co - bridge) * growth
        piece.data.update()

    def clear(growth):
        grow(growth)
        return worst_poke(points, normals, piece, reach)[1] == 0

    growth = fit_core.widening(clear)
    grow(growth)
    return growth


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
    else:
        piece, fitted, before, margin, after = fit_and_push(name, kind, piece, body_obj, body, pokes, reach)
        move = f"grown x{1 + margin:.2f}" if kind == "glasses" else f"pushed up to {1000 * margin:.0f} mm"
        summary = f"{describe(fitted)}; poke {1000 * before[0]:.0f} mm, {move}"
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
