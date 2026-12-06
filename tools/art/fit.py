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
from mathutils import Matrix, Vector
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


def push_out(piece, body, height):
    """Every vertex of the piece moved by `fit_core.pushes` along the body's normal averaged over the skin within
    `SMOOTHING` of the height of its nearest skin point, a smooth field, so neighbouring vertices move alike. Returns
    the largest move. Where the skin curves sharply (the shoulder cap) the averaged normal is off the needed
    direction, and a move stretches the faces around it, so `main` refines and pushes up to `PUSH_ROUNDS` times, each
    round measured afresh."""
    tree = bvh(body)
    vertices = piece.data.vertices
    nearest = [tree.find_nearest(v.co) for v in vertices]
    depths = [
        (v.co - hit[0]).dot(hit[1]) if hit[0] is not None else math.inf
        for v, hit in zip(vertices, nearest, strict=True)
    ]
    index = KDTree(len(vertices))
    for v in vertices:
        index.insert(v.co, v.index)
    index.balance()
    radius = fit_core.PUSH_RADIUS * height
    moves = fit_core.pushes(depths, lambda i: [(j, d) for _, j, d in index.find_range(vertices[i].co, radius)], height)
    for vertex, hit, move in zip(vertices, nearest, moves, strict=True):
        if move <= 0 or hit[0] is None:
            continue
        around = tree.find_nearest_range(hit[0], SMOOTHING * height)
        normal = sum((n for _, n, _, _ in around), Vector())
        if normal.length > 0:
            vertex.co += normal.normalized() * move
    piece.data.update()
    return max(moves, default=0.0)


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
    points, normals = samples(piece, PIECE_SAMPLES)
    try:
        fitted = fit_core.fit(kind, name, points, normals, body)
    except ValueError as error:
        fail(f"{name}: cannot be fitted: {error}")
    piece = apply_fit(piece, fitted, lm.cy)

    step = max(1, len(body.points) // POKE_SAMPLES)
    pokes = body.points[::step], body.normals[::step]
    reach = POKE_REACH * lm.height
    before = worst_poke(*pokes, piece, reach)
    margin = 0.0
    for _ in range(PUSH_ROUNDS):
        refine(piece, LONGEST_EDGE * lm.height)
        move = push_out(piece, body_obj, lm.height)
        margin = max(margin, move)
        if move == 0.0:
            break
    after = worst_poke(*pokes, piece, reach)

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
    print(
        f"fit: {name} facing {fitted.facing} ({fitted.cue}), scale {scale}{pair}{sleeve}{legs}; "
        f"poke {1000 * before[0]:.0f} mm, pushed up to {1000 * margin:.0f} mm, worst left {1000 * after[0]:.0f} mm "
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
