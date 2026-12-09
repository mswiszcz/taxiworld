"""Taxiworld animals: sculpted Simpligon-style low-poly pets, birds and the mounted guard.

Run: Blender --background --factory-startup --python tools/art/animals.py -- <out_dir> [--renders <dir>]
Each animal is an empty root with one mesh per animated part. A part's origin is its pivot:
<root>_body, <root>_head, <root>_tail, <root>_leg_fl/fr/rl/rr, <root>_wing_l/r.
+X front, Z up, Y left, origin on the ground (water birds at the waterline).
Material `coat` is tinted per instance; `animal` keeps the atlas colour untinted.
"""

import argparse
import math
import os
import subprocess
import sys

import bmesh
import bpy
import numpy as np
from mathutils import Euler, Matrix, Vector

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

from common import (  # noqa: E402
    Builder,
    bake_vertex_ao,
    beam,
    box,
    clear_materials,
    descendants,
    empty,
    export,
    material,
    reset_scene,
)

REPO = os.path.abspath(os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", ".."))
ATLAS_SIZE = 1024
ATLAS_PAD = 8
ATLAS_PNG = os.path.join(REPO, "tools", "art", "source", "pack_animals.png")
KTX2_ENCODER = os.path.join(REPO, "tools", "art", "ktx2.sh")
TEXTURES_DIR = os.path.join(REPO, "client", "public", "textures")
ATLAS_SIZES = (1024, 512)
NEUTRAL = 0.8
DECIMATE_TRIES = 14

# Non-overlapping tiles (x0, y0, x1, y1) in Blender pixel coordinates (origin bottom-left).
TILES = {
    "horse": (0, 0, 512, 512),
    "dog": (512, 0, 896, 384),
    "swan": (896, 0, 1024, 256),
    "fox": (0, 512, 384, 896),
    "cat": (384, 512, 768, 896),
    "pigeon": (768, 512, 1024, 768),
    "duck": (768, 768, 1024, 1024),
}

# Semantic zone names -> integer IDs baked into zone_bake; `COAT_ZONES` collapse to material `coat`.
ZONES = [
    "coat",
    "coat_dark",
    "cream",
    "black",
    "pink",
    "red",
    "gold",
    "eye_dark",
    "eye_green",
    "eye_amber",
    "eye_orange",
    "fox",
    "fox_dark",
    "pigeon",
    "pigeon_neck",
    "pigeon_dark",
    "pigeon_cere",
    "duck_body",
    "duck_breast",
    "duck_tail",
    "mallard",
    "yellow",
    "swan",
    "orange",
    "horse",
    "hoof",
    "cloth",
    "saddle",
    "tunic",
    "silver",
    "breeches",
    "boots",
    "skin",
    "plume",
    "belt",
]
ZONE_ID = {name: i for i, name in enumerate(ZONES)}
COAT_ZONES = {"coat", "coat_dark"}
PREVIEW_TINTS = {"dog": "#E8973A", "cat": "#E8913A"}

_zone_mats = {}


def zmat(name):
    if name not in _zone_mats:
        _zone_mats[name] = material(f"z_{name}", "#FFFFFF", 0.8)
    return _zone_mats[name]


def select_only(*objects, active=None):
    bpy.ops.object.select_all(action="DESELECT")
    for obj in objects:
        obj.select_set(True)
    bpy.context.view_layer.objects.active = active or objects[0]


def ring(center, ry, rz, sides=8, pitch=0.0, top_bias=1.0, bottom_bias=1.0, angle_offset=0.0):
    """Horizontal-spine cross-section ring in the Y-Z plane, pitched about Y."""
    if ry == 0.0 and rz == 0.0:
        return [Vector(center)]
    rot = Matrix.Rotation(pitch, 3, "Y")
    c = Vector(center)
    pts = []
    for i in range(sides):
        a = angle_offset + 2.0 * math.pi * i / sides
        y = math.sin(a) * ry
        z_raw = math.cos(a) * rz
        z = z_raw * (top_bias if z_raw >= 0 else bottom_bias)
        pts.append(c + rot @ Vector((0.0, y, z)))
    return pts


def vring(center, rx, ry, sides=6, pitch=0.0, front_bias=1.0, back_bias=1.0, angle_offset=0.0):
    """Vertical-spine cross-section ring in the X-Y plane, pitched about Y."""
    if rx == 0.0 and ry == 0.0:
        return [Vector(center)]
    rot = Matrix.Rotation(pitch, 3, "Y")
    c = Vector(center)
    pts = []
    for i in range(sides):
        a = angle_offset + 2.0 * math.pi * i / sides
        x_raw = math.cos(a) * rx
        x = x_raw * (front_bias if x_raw >= 0 else back_bias)
        y = math.sin(a) * ry
        pts.append(c + rot @ Vector((x, y, 0.0)))
    return pts


def add_colored_bmesh(builder, bm, face_mats):
    for mat in face_mats.values():
        if mat not in builder.mats:
            builder.mats.append(mat)
    vmap = {v: builder.bm.verts.new(v.co) for v in bm.verts}
    for face in bm.faces:
        mat = face_mats[face]
        made = builder.bm.faces.new([vmap[v] for v in face.verts])
        made.material_index = builder.mats.index(mat)
    bm.free()


def loft(sections, default_mat, face_mat_fn=None, cap_start=True, cap_end=True):
    """Connects consecutive cross-section rings into a watertight closed bmesh with per-face materials."""
    bm = bmesh.new()
    rings = [[bm.verts.new(p) for p in sec] for sec in sections]
    n_sides = next(len(r) for r in rings if len(r) > 1)
    face_meta = {}

    def record(face, r_idx, s_idx):
        face_meta[face] = (r_idx, s_idx)

    for r_idx in range(len(rings) - 1):
        r0, r1 = rings[r_idx], rings[r_idx + 1]
        if len(r0) == 1 and len(r1) == n_sides:
            apex = r0[0]
            for s in range(n_sides):
                s_next = (s + 1) % n_sides
                record(bm.faces.new([apex, r1[s_next], r1[s]]), r_idx, s)
        elif len(r0) == n_sides and len(r1) == 1:
            apex = r1[0]
            for s in range(n_sides):
                s_next = (s + 1) % n_sides
                record(bm.faces.new([r0[s], r0[s_next], apex]), r_idx, s)
        else:
            for s in range(n_sides):
                s_next = (s + 1) % n_sides
                record(bm.faces.new([r0[s], r0[s_next], r1[s_next], r1[s]]), r_idx, s)

    if cap_start and len(rings[0]) > 1:
        record(bm.faces.new(list(reversed(rings[0]))), -1, 0)
    if cap_end and len(rings[-1]) > 1:
        record(bm.faces.new(list(rings[-1])), len(rings) - 1, 0)

    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.normal_update()

    if face_mat_fn is None:
        return bm, default_mat

    face_mats = {}
    for face in bm.faces:
        r_idx, s_idx = face_meta[face]
        center = face.calc_center_median()
        mat = face_mat_fn(r_idx, s_idx, center, face.normal)
        face_mats[face] = mat if mat is not None else default_mat
    return bm, face_mats


def tri_count(obj):
    return sum(len(p.vertices) - 2 for p in obj.data.polygons)


def eval_tris(obj):
    evaluated = obj.evaluated_get(bpy.context.evaluated_depsgraph_get())
    mesh = evaluated.to_mesh()
    mesh.calc_loop_triangles()
    count = len(mesh.loop_triangles)
    evaluated.to_mesh_clear()
    return count


def sculpt_object(obj, subsurf_levels, target_tris):
    """Subdivides an organic base cage and decimates via collapse triangulation for Simpligon facets."""
    select_only(obj)
    if subsurf_levels > 0:
        sub = obj.modifiers.new("subsurf", "SUBSURF")
        sub.levels = subsurf_levels
        sub.render_levels = subsurf_levels
        bpy.ops.object.modifier_apply(modifier=sub.name)
    have = tri_count(obj)
    if target_tris and have > target_tris:
        dec = obj.modifiers.new("decimate", "DECIMATE")
        dec.decimate_type = "COLLAPSE"
        dec.use_collapse_triangulate = True
        for _ in range(DECIMATE_TRIES):
            dec.ratio = max(0.02, min(1.0, dec.ratio * (target_tris / have) * 0.99))
            have = eval_tris(obj)
            if have <= target_tris:
                break
        bpy.ops.object.modifier_apply(modifier=dec.name)
    bm = bmesh.new()
    bm.from_mesh(obj.data)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(obj.data)
    bm.free()
    for poly in obj.data.polygons:
        poly.use_smooth = False


def sculpt_piece(pieces, subsurf=1, target_tris=None):
    """Subdivides and decimates an individual sub-mesh, returning `(bm, face_mats)` for clean multi-part composition."""
    obj = make_mesh_object("_tmp_sculpt", pieces)
    mesh_data = obj.data
    sculpt_object(obj, subsurf, target_tris)
    mats = list(mesh_data.materials)
    bm = bmesh.new()
    bm.from_mesh(mesh_data)
    face_mats = {face: mats[face.material_index] for face in bm.faces}
    bpy.data.objects.remove(obj, do_unlink=True)
    bpy.data.meshes.remove(mesh_data)
    return bm, face_mats


def make_mesh_object(name, pieces, parent=None, loc=(0, 0, 0)):
    builder = Builder()
    for bm, mat in pieces:
        if isinstance(mat, dict):
            add_colored_bmesh(builder, bm, mat)
        else:
            builder.add(bm, mat)
    return builder.object(name, parent, loc)


def part(root, suffix, loc, sculpted, crisp=(), subsurf=2, target_tris=None, floor_snap=False):
    """Builds a sculpted animated part and optionally joins crisp un-decimated detail pieces."""
    obj = make_mesh_object(f"{root.name}_{suffix}", sculpted, root, loc)
    if subsurf > 0 or target_tris is not None:
        sculpt_object(obj, subsurf, target_tris)
    if crisp:
        crisp_obj = make_mesh_object(f"{root.name}_{suffix}_crisp", crisp, root, loc)
        select_only(obj, crisp_obj, active=obj)
        bpy.ops.object.join()
    if floor_snap:
        floor_z = -loc[2]
        verts = obj.data.vertices
        min_z = min(v.co.z for v in verts)
        for v in verts:
            if v.co.z <= min_z + 0.014:
                v.co.z = floor_z
    for poly in obj.data.polygons:
        poly.use_smooth = False
    return obj


def simple_part(root, suffix, loc, pieces):
    return make_mesh_object(f"{root.name}_{suffix}", pieces, root, loc)


def ear_cupped(base, tip, width, depth, side, mat_outer, mat_inner):
    """Smooth 6-sided sculpted cupped animal ear anchored deep inside the skull (placed in `crisp`)."""
    bx, by, bz = base
    tx, ty, tz = tip
    hw = width * 0.5
    hd = depth * 0.5
    rx, ry, rz = bx, by - side * hw * 0.15, bz - width * 0.45
    m1x, m1y, m1z = bx * 0.6 + tx * 0.4, by * 0.6 + ty * 0.4, bz * 0.6 + tz * 0.4
    m2x, m2y, m2z = bx * 0.25 + tx * 0.75, by * 0.25 + ty * 0.75, bz * 0.25 + tz * 0.75

    def ear_ring(cx, cy, cz, scale):
        w = hw * scale
        d = hd * scale
        return [
            Vector((cx + d * 0.45, cy - side * w * 0.4, cz)),
            Vector((cx + d * 0.25, cy + side * w * 0.35, cz - w * 0.15)),
            Vector((cx - d * 0.25, cy + side * w * 0.65, cz - w * 0.05)),
            Vector((cx - d * 0.85, cy + side * w * 0.3, cz)),
            Vector((cx - d * 0.75, cy - side * w * 0.2, cz + w * 0.1)),
            Vector((cx - d * 0.15, cy - side * w * 0.4, cz + w * 0.08)),
        ]

    sections = [
        ear_ring(rx, ry, rz, 1.0),
        ear_ring(bx, by, bz, 0.95),
        ear_ring(m1x, m1y, m1z, 0.72),
        ear_ring(m2x, m2y, m2z, 0.42),
        [Vector((tx, ty, tz))],
    ]
    return loft(sections, mat_outer, lambda r, s, c, n: mat_inner if (r >= 1 and s in (0, 1, 5)) else mat_outer)


def eye_dome(pos, rx, ry, rz, mat):
    """Low-poly faceted eye sphere/dome (24 tris) kept crisp outside decimation."""
    bm = bmesh.new()
    bmesh.ops.create_icosphere(bm, subdivisions=1, radius=1.0)
    bmesh.ops.scale(bm, vec=Vector((rx, ry, rz)), verts=bm.verts)
    bmesh.ops.translate(bm, vec=Vector(pos), verts=bm.verts)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    return bm, mat


def sculpted_leg(root, name, pivot, joints, radii, mat_upper, mat_lower=None, lower_from=2, paw_bias=1.45, target_tris=72):
    """Builds a subdivided & decimated 4-segment bent leg with rounded shoulder/hock/paw."""
    sections = []
    last = len(joints) - 1
    for i, ((jx, jy, jz), (rx, ry, pitch)) in enumerate(zip(joints, radii)):
        fb = paw_bias if i == last else 1.0
        sections.append(vring((jx, jy, jz), rx, ry, sides=6, pitch=pitch, front_bias=fb))

    def mat_fn(r_idx, s_idx, center, normal):
        if mat_lower is not None and r_idx >= lower_from:
            return mat_lower
        return mat_upper

    bm, mats_out = loft(sections, mat_upper, face_mat_fn=mat_fn if mat_lower is not None else None)
    return part(root, f"leg_{name}", pivot, [(bm, mats_out)], subsurf=2, target_tris=target_tris, floor_snap=True)


def dog():
    root = empty("dog")

    body_sections = [
        ring((-0.32, 0, 0.47), 0.08, 0.09, sides=8, pitch=-0.3),
        ring((-0.24, 0, 0.48), 0.145, 0.15, sides=8, pitch=-0.1),
        ring((-0.07, 0, 0.46), 0.132, 0.138, sides=8, top_bias=0.96, bottom_bias=0.92),
        ring((0.12, 0, 0.46), 0.165, 0.17, sides=8, pitch=0.1, bottom_bias=1.06),
        ring((0.24, 0, 0.51), 0.135, 0.145, sides=8, pitch=0.35),
        ring((0.29, 0, 0.58), 0.095, 0.10, sides=8, pitch=0.55),
    ]

    def body_mat(r_idx, s_idx, center, normal):
        if r_idx >= 1 and s_idx in (3, 4, 5) and center.z < 0.44:
            return zmat("cream")
        if r_idx in (1, 2) and s_idx in (0, 1, 7):
            return zmat("coat_dark")
        return zmat("coat")

    collar_sections = [
        ring((0.245, 0, 0.525), 0.142, 0.146, sides=8, pitch=0.5),
        ring((0.285, 0, 0.575), 0.128, 0.132, sides=8, pitch=0.5),
    ]
    tag = (
        box((0.022, 0.045, 0.048), (0.315, 0, 0.460), bevel=0.008, rot=("Y", 0.3)),
        zmat("gold"),
    )

    part(
        root,
        "body",
        (0, 0, 0),
        [loft(body_sections, zmat("coat"), body_mat)],
        crisp=[loft(collar_sections, zmat("red")), tag],
        subsurf=2,
        target_tris=240,
    )

    head_sections = [
        ring((-0.04, 0, -0.025), 0.088, 0.092, sides=8, pitch=0.25),
        ring((0.05, 0, 0.085), 0.145, 0.138, sides=8, pitch=0.05, top_bias=1.05),
        ring((0.14, 0, 0.082), 0.132, 0.118, sides=8),
        ring((0.20, 0, 0.038), 0.088, 0.075, sides=8, pitch=0.05),
        ring((0.285, 0, 0.024), 0.062, 0.055, sides=8),
        ring((0.32, 0, 0.028), 0.0, 0.0, sides=8),
    ]

    def head_mat(r_idx, s_idx, center, normal):
        if r_idx >= 4:
            return zmat("black")
        if r_idx == 3:
            return zmat("black") if s_idx in (0, 1, 7) and center.x > 0.255 else zmat("cream")
        if r_idx == 2 and s_idx in (3, 4, 5):
            return zmat("cream")
        return zmat("coat")

    tongue = loft(
        [
            ring((0.19, 0, -0.026), 0.032, 0.012, sides=6, pitch=0.35),
            ring((0.25, 0, -0.058), 0.026, 0.010, sides=6, pitch=0.55),
            ring((0.265, 0, -0.072), 0.0, 0.0, sides=6),
        ],
        zmat("pink"),
    )

    part(
        root,
        "head",
        (0.29, 0, 0.58),
        [loft(head_sections, zmat("coat"), head_mat)],
        crisp=[
            tongue,
            ear_cupped((0.03, 0.090, 0.175), (0.08, 0.165, 0.275), 0.10, 0.09, 1, zmat("coat_dark"), zmat("pink")),
            ear_cupped((0.03, -0.090, 0.175), (0.08, -0.165, 0.275), 0.10, 0.09, -1, zmat("coat_dark"), zmat("pink")),
            eye_dome((0.158, 0.062, 0.122), 0.024, 0.026, 0.026, zmat("eye_dark")),
            eye_dome((0.158, -0.062, 0.122), 0.024, 0.026, 0.026, zmat("eye_dark")),
        ],
        subsurf=2,
        target_tris=200,
    )

    tail_sections = [
        vring((0.03, 0, -0.01), 0.048, 0.045, sides=6, pitch=0.8),
        vring((-0.07, 0, 0.07), 0.055, 0.052, sides=6, pitch=0.5),
        vring((-0.13, 0, 0.20), 0.042, 0.040, sides=6, pitch=0.2),
        vring((-0.10, 0, 0.27), 0.0, 0.0, sides=6),
    ]
    part(
        root,
        "tail",
        (-0.29, 0, 0.51),
        [loft(tail_sections, zmat("coat"), lambda r, s, c, n: zmat("cream") if r >= 2 else zmat("coat"))],
        subsurf=2,
        target_tris=80,
    )

    for side_name, sy in (("fl", 0.078), ("fr", -0.078)):
        sculpted_leg(
            root,
            side_name,
            (0.18, sy, 0.36),
            [(0.0, 0.0, 0.12), (0.0, 0.0, 0.05), (-0.012, 0.0, -0.15), (0.010, 0.0, -0.31), (0.030, 0.0, -0.35)],
            [(0.070, 0.056, 0.0), (0.065, 0.052, 0.0), (0.048, 0.042, 0.0), (0.042, 0.038, 0.0), (0.052, 0.046, 0.0)],
            zmat("coat"),
            zmat("cream"),
            lower_from=3,
            target_tris=74,
        )
    for side_name, sy in (("rl", 0.078), ("rr", -0.078)):
        sculpted_leg(
            root,
            side_name,
            (-0.20, sy, 0.38),
            [(0.0, 0.0, 0.12), (0.0, 0.0, 0.05), (-0.048, 0.0, -0.16), (-0.010, 0.0, -0.33), (0.024, 0.0, -0.37)],
            [(0.084, 0.062, 0.15), (0.078, 0.058, 0.15), (0.054, 0.045, -0.08), (0.042, 0.038, 0.0), (0.052, 0.046, 0.0)],
            zmat("coat"),
            zmat("cream"),
            lower_from=3,
            target_tris=74,
        )
    return root


def cat():
    root = empty("cat")

    body_sections = [
        ring((-0.23, 0, 0.33), 0.068, 0.078, sides=8, pitch=-0.25),
        ring((-0.13, 0, 0.34), 0.096, 0.105, sides=8),
        ring((0.02, 0, 0.335), 0.088, 0.095, sides=8, bottom_bias=0.92),
        ring((0.15, 0, 0.345), 0.095, 0.105, sides=8, pitch=0.15),
        ring((0.21, 0, 0.39), 0.066, 0.072, sides=8, pitch=0.45),
    ]

    def body_mat(r_idx, s_idx, center, normal):
        if r_idx >= 3 and s_idx in (3, 4, 5) and center.z < 0.33:
            return zmat("cream")
        return zmat("coat")

    part(root, "body", (0, 0, 0), [loft(body_sections, zmat("coat"), body_mat)], subsurf=2, target_tris=230)

    head_sections = [
        ring((-0.02, 0, -0.01), 0.062, 0.064, sides=8, pitch=0.25),
        ring((0.04, 0, 0.06), 0.125, 0.108, sides=8, top_bias=0.96),
        ring((0.10, 0, 0.055), 0.112, 0.094, sides=8),
        ring((0.136, 0, 0.034), 0.058, 0.046, sides=8),
        ring((0.156, 0, 0.030), 0.0, 0.0, sides=8),
    ]

    def head_mat(r_idx, s_idx, center, normal):
        if r_idx >= 2 and s_idx in (3, 4, 5) and center.z < 0.045:
            return zmat("cream")
        return zmat("coat")

    part(
        root,
        "head",
        (0.22, 0, 0.40),
        [loft(head_sections, zmat("coat"), head_mat)],
        crisp=[
            ear_cupped((0.03, 0.064, 0.122), (0.04, 0.098, 0.238), 0.082, 0.072, 1, zmat("coat"), zmat("pink")),
            ear_cupped((0.03, -0.064, 0.122), (0.04, -0.098, 0.238), 0.082, 0.072, -1, zmat("coat"), zmat("pink")),
            eye_dome((0.152, 0.0, 0.034), 0.013, 0.016, 0.012, zmat("pink")),
            eye_dome((0.112, 0.045, 0.078), 0.018, 0.022, 0.020, zmat("eye_green")),
            eye_dome((0.112, -0.045, 0.078), 0.018, 0.022, 0.020, zmat("eye_green")),
        ],
        subsurf=2,
        target_tris=190,
    )

    tail_sections = [
        vring((0.03, 0, -0.01), 0.034, 0.034, sides=6, pitch=1.1),
        vring((-0.10, 0, 0.04), 0.034, 0.034, sides=6, pitch=0.7),
        vring((-0.18, 0, 0.16), 0.032, 0.032, sides=6, pitch=0.25),
        vring((-0.16, 0, 0.29), 0.028, 0.028, sides=6, pitch=-0.2),
        vring((-0.11, 0, 0.34), 0.0, 0.0, sides=6),
    ]
    part(root, "tail", (-0.21, 0, 0.35), [loft(tail_sections, zmat("coat"))], subsurf=2, target_tris=88)

    for side_name, sy in (("fl", 0.048), ("fr", -0.048)):
        sculpted_leg(
            root,
            side_name,
            (0.15, sy, 0.25),
            [(0.0, 0.0, 0.10), (0.0, 0.0, 0.04), (-0.008, 0.0, -0.11), (0.006, 0.0, -0.22), (0.022, 0.0, -0.245)],
            [(0.046, 0.038, 0.0), (0.042, 0.035, 0.0), (0.034, 0.030, 0.0), (0.030, 0.028, 0.0), (0.036, 0.032, 0.0)],
            zmat("coat"),
            zmat("cream"),
            lower_from=3,
            target_tris=70,
        )
    for side_name, sy in (("rl", 0.048), ("rr", -0.048)):
        sculpted_leg(
            root,
            side_name,
            (-0.15, sy, 0.26),
            [(0.0, 0.0, 0.10), (0.0, 0.0, 0.04), (-0.036, 0.0, -0.11), (-0.008, 0.0, -0.225), (0.016, 0.0, -0.255)],
            [(0.056, 0.042, 0.15), (0.050, 0.038, 0.12), (0.038, 0.032, -0.08), (0.030, 0.028, 0.0), (0.036, 0.032, 0.0)],
            zmat("coat"),
            zmat("cream"),
            lower_from=3,
            target_tris=70,
        )
    return root


def fox():
    root = empty("fox")

    body_sections = [
        ring((-0.30, 0, 0.46), 0.082, 0.095, sides=8, pitch=-0.22),
        ring((-0.16, 0, 0.46), 0.125, 0.135, sides=8),
        ring((0.03, 0, 0.45), 0.120, 0.130, sides=8, bottom_bias=0.95),
        ring((0.19, 0, 0.47), 0.148, 0.165, sides=8, pitch=0.18, bottom_bias=1.14),
        ring((0.28, 0, 0.56), 0.095, 0.105, sides=8, pitch=0.5),
    ]

    def body_mat(r_idx, s_idx, center, normal):
        if s_idx in (3, 4, 5) and r_idx >= 1 and center.z < 0.44:
            return zmat("cream")
        return zmat("fox")

    part(root, "body", (0, 0, 0), [loft(body_sections, zmat("fox"), body_mat)], subsurf=2, target_tris=250)

    head_sections = [
        ring((-0.02, 0, -0.02), 0.080, 0.085, sides=8, pitch=0.25),
        ring((0.05, 0, 0.07), 0.158, 0.122, sides=8, top_bias=1.0, bottom_bias=0.86),
        ring((0.14, 0, 0.055), 0.122, 0.096, sides=8),
        ring((0.25, 0, 0.015), 0.058, 0.052, sides=8),
        ring((0.37, 0, -0.004), 0.030, 0.028, sides=8),
        ring((0.405, 0, -0.002), 0.0, 0.0, sides=8),
    ]

    def head_mat(r_idx, s_idx, center, normal):
        if r_idx >= 4 and center.x > 0.35:
            return zmat("black")
        if r_idx >= 1 and s_idx in (3, 4, 5):
            return zmat("cream")
        return zmat("fox")

    part(
        root,
        "head",
        (0.28, 0, 0.56),
        [loft(head_sections, zmat("fox"), head_mat)],
        crisp=[
            ear_cupped((0.02, 0.070, 0.130), (0.04, 0.118, 0.295), 0.095, 0.09, 1, zmat("fox_dark"), zmat("cream")),
            ear_cupped((0.02, -0.070, 0.130), (0.04, -0.118, 0.295), 0.095, 0.09, -1, zmat("fox_dark"), zmat("cream")),
            eye_dome((0.155, 0.054, 0.092), 0.020, 0.020, 0.020, zmat("eye_amber")),
            eye_dome((0.155, -0.054, 0.092), 0.020, 0.020, 0.020, zmat("eye_amber")),
        ],
        subsurf=2,
        target_tris=220,
    )

    tail_sections = [
        ring((0.06, 0, 0.0), 0.058, 0.060, sides=8, pitch=-0.2),
        ring((-0.12, 0, -0.01), 0.125, 0.130, sides=8, pitch=-0.15),
        ring((-0.28, 0, -0.05), 0.118, 0.122, sides=8, pitch=-0.25),
        ring((-0.40, 0, -0.09), 0.065, 0.070, sides=8, pitch=-0.3),
        ring((-0.50, 0, -0.12), 0.0, 0.0, sides=8),
    ]
    part(
        root,
        "tail",
        (-0.28, 0, 0.47),
        [loft(tail_sections, zmat("fox"), lambda r, s, c, n: zmat("cream") if r >= 2 else zmat("fox"))],
        subsurf=2,
        target_tris=140,
    )

    for side_name, sy in (("fl", 0.062), ("fr", -0.062)):
        sculpted_leg(
            root,
            side_name,
            (0.20, sy, 0.36),
            [(0.0, 0.0, 0.11), (0.0, 0.0, 0.04), (-0.012, 0.0, -0.15), (0.008, 0.0, -0.31), (0.028, 0.0, -0.35)],
            [(0.052, 0.042, 0.0), (0.048, 0.038, 0.0), (0.040, 0.034, 0.0), (0.035, 0.032, 0.0), (0.044, 0.038, 0.0)],
            zmat("fox"),
            zmat("fox_dark"),
            lower_from=2,
            target_tris=74,
        )
    for side_name, sy in (("rl", 0.062), ("rr", -0.062)):
        sculpted_leg(
            root,
            side_name,
            (-0.20, sy, 0.37),
            [(0.0, 0.0, 0.11), (0.0, 0.0, 0.04), (-0.046, 0.0, -0.16), (-0.010, 0.0, -0.32), (0.020, 0.0, -0.36)],
            [(0.068, 0.050, 0.15), (0.060, 0.044, 0.12), (0.042, 0.036, -0.08), (0.035, 0.032, 0.0), (0.044, 0.038, 0.0)],
            zmat("fox"),
            zmat("fox_dark"),
            lower_from=2,
            target_tris=74,
        )
    return root


def pigeon():
    root = empty("pigeon")

    body_sections = [
        ring((-0.25, 0, 0.155), 0.058, 0.014, sides=8, pitch=-0.25),
        ring((-0.14, 0, 0.18), 0.070, 0.040, sides=8, pitch=-0.25),
        ring((-0.03, 0, 0.18), 0.098, 0.088, sides=8, pitch=-0.2),
        ring((0.08, 0, 0.21), 0.092, 0.088, sides=8, pitch=0.18),
        ring((0.115, 0, 0.260), 0.060, 0.058, sides=8, pitch=0.22),
    ]

    def body_mat(r_idx, s_idx, center, normal):
        if r_idx <= 0:
            return zmat("pigeon_dark")
        if r_idx >= 3:
            return zmat("pigeon_neck")
        return zmat("pigeon")

    legs_crisp = []
    for sy in (0.042, -0.042):
        bm_leg, mat_leg = loft(
            [
                vring((0.02, sy, 0.12), 0.015, 0.013, sides=6),
                vring((0.015, sy, 0.018), 0.012, 0.011, sides=6),
                vring((0.025, sy, 0.0), 0.026, 0.020, sides=6, front_bias=1.5),
            ],
            zmat("pink"),
        )
        min_z = min(v.co.z for v in bm_leg.verts)
        for v in bm_leg.verts:
            if v.co.z <= min_z + 0.008:
                v.co.z = 0.0
        bmesh.ops.recalc_face_normals(bm_leg, faces=bm_leg.faces)
        legs_crisp.append((bm_leg, mat_leg))
        # Subtle forward toe spurs on ground
        for angle in (-0.35, 0.0, 0.35):
            toe = box((0.032, 0.008, 0.008), (0.045 + math.cos(angle) * 0.012, sy + math.sin(angle) * 0.014, 0.004), rot=("Z", angle))
            legs_crisp.append((toe, zmat("pink")))

    part(
        root,
        "body",
        (0, 0, 0),
        [loft(body_sections, zmat("pigeon"), body_mat)],
        crisp=legs_crisp,
        subsurf=2,
        target_tris=240,
    )

    head_sections = [
        ring((-0.04, 0, -0.035), 0.056, 0.054, sides=8, pitch=0.1),
        ring((-0.01, 0, 0.005), 0.052, 0.052, sides=8, pitch=0.05),
        ring((0.018, 0, 0.042), 0.056, 0.056, sides=8),
        ring((0.058, 0, 0.050), 0.042, 0.042, sides=8, pitch=0.15),
        ring((0.075, 0, 0.044), 0.024, 0.022, sides=8, pitch=0.25),
    ]
    beak_sections = [
        ring((0.072, 0, 0.043), 0.022, 0.020, sides=6, pitch=0.25),
        ring((0.092, 0, 0.038), 0.016, 0.015, sides=6, pitch=0.30),
        ring((0.125, 0, 0.022), 0.0, 0.0, sides=6),
    ]

    part(
        root,
        "head",
        (0.125, 0, 0.25),
        [loft(head_sections, zmat("pigeon"), lambda r, s, c, n: zmat("pigeon_neck") if r == 0 else zmat("pigeon"))],
        crisp=[
            loft(beak_sections, zmat("pigeon_dark"), lambda r, s, c, n: zmat("pigeon_cere") if r == 0 else zmat("pigeon_dark")),
            eye_dome((0.046, 0.045, 0.056), 0.013, 0.011, 0.013, zmat("eye_orange")),
            eye_dome((0.046, -0.045, 0.056), 0.013, 0.011, 0.013, zmat("eye_orange")),
        ],
        subsurf=2,
        target_tris=120,
    )

    for name, side in (("wing_l", 1), ("wing_r", -1)):
        wing_sections = [
            [
                Vector((0.075, 0.0, 0.0)),
                Vector((0.040, 0.0, 0.018)),
                Vector((-0.095, 0.0, 0.008)),
                Vector((-0.075, 0.0, -0.012)),
            ],
            [
                Vector((0.058, side * 0.075, 0.005)),
                Vector((0.020, side * 0.075, 0.018)),
                Vector((-0.115, side * 0.075, 0.005)),
                Vector((-0.095, side * 0.075, -0.010)),
            ],
            [
                Vector((0.010, side * 0.145, 0.002)),
                Vector((-0.020, side * 0.145, 0.012)),
                Vector((-0.130, side * 0.145, 0.002)),
                Vector((-0.110, side * 0.145, -0.008)),
            ],
            [Vector((-0.135, side * 0.195, -0.002))],
        ]
        part(
            root,
            name,
            (0.03, side * 0.085, 0.24),
            [loft(wing_sections, zmat("pigeon"), lambda r, s, c, n: zmat("pigeon_dark") if r >= 1 else zmat("pigeon"))],
            subsurf=2,
            target_tris=110,
        )
    return root


def duck():
    root = empty("duck")
    simple_part(
        root,
        "body",
        (0, 0, 0),
        [
            (box((0.44, 0.26, 0.2), (0, 0, 0.06), bevel=0.03), zmat("duck_body")),
            (box((0.12, 0.22, 0.16), (0.17, 0, 0.1)), zmat("duck_breast")),
        ],
    )
    simple_part(
        root,
        "head",
        (0.18, 0, 0.14),
        [
            (box((0.08, 0.09, 0.12), (0.02, 0, 0.06)), zmat("swan")),
            (box((0.16, 0.13, 0.13), (0.04, 0, 0.17), bevel=0.02), zmat("mallard")),
            (box((0.1, 0.08, 0.035), (0.16, 0, 0.14)), zmat("yellow")),
            (box((0.02, 0.03, 0.03), (0.125, 0.06, 0.2)), zmat("black")),
            (box((0.02, 0.03, 0.03), (0.125, -0.06, 0.2)), zmat("black")),
        ],
    )
    simple_part(root, "tail", (-0.22, 0, 0.1), [(box((0.1, 0.14, 0.06), (-0.03, 0, 0.04), rot=("Y", -0.5)), zmat("duck_tail"))])
    for name, side in (("wing_l", 1), ("wing_r", -1)):
        simple_part(
            root,
            name,
            (0.02, side * 0.12, 0.12),
            [(box((0.28, 0.2, 0.03), (-0.06, side * 0.1, 0)), zmat("duck_tail"))],
        )
    return root


def swan():
    root = empty("swan")
    simple_part(
        root,
        "body",
        (0, 0, 0),
        [
            (box((0.74, 0.38, 0.28), (0, 0, 0.08), bevel=0.04), zmat("swan")),
            (box((0.3, 0.2, 0.12), (-0.38, 0, 0.18), rot=("Y", -0.4)), zmat("swan")),
        ],
    )
    simple_part(
        root,
        "head",
        (0.3, 0, 0.18),
        [
            (beam((0, 0, 0), (0.08, 0, 0.42), 0.09), zmat("swan")),
            (box((0.18, 0.1, 0.1), (0.12, 0, 0.45)), zmat("swan")),
            (box((0.12, 0.06, 0.05), (0.24, 0, 0.43)), zmat("orange")),
            (box((0.04, 0.07, 0.06), (0.18, 0, 0.45)), zmat("black")),
        ],
    )
    for name, side in (("wing_l", 1), ("wing_r", -1)):
        simple_part(
            root,
            name,
            (0.05, side * 0.14, 0.2),
            [(box((0.46, 0.3, 0.05), (-0.12, side * 0.15, 0)), zmat("swan"))],
        )
    return root


def pose_bone_world(arm, bone_name, euler_xyz):
    pb = arm.pose.bones[bone_name]
    pb.rotation_mode = "QUATERNION"
    cur_m = pb.matrix.to_3x3()
    rot_w = Euler(euler_xyz, "XYZ").to_matrix()
    pb.rotation_quaternion = pb.rotation_quaternion @ (cur_m.inverted() @ rot_w @ cur_m).to_quaternion()
    bpy.context.view_layer.update()


def pose_cavalry_rig(arm):
    bpy.context.view_layer.objects.active = arm
    bpy.ops.object.mode_set(mode="POSE")
    pose_bone_world(arm, "chest", (0.0, -0.04, 0.0))
    for side, s in (("l", 1), ("r", -1)):
        pose_bone_world(arm, f"thigh_{side}", (s * 0.44, -0.78, 0.0))
        pose_bone_world(arm, f"shin_{side}", (-s * 0.42, 0.96, 0.0))
        pose_bone_world(arm, f"foot_{side}", (0.0, -0.15, -s * 0.25))
        pose_bone_world(arm, f"upper_arm_{side}", (-s * 0.46, -0.22, 0.0))
        pose_bone_world(arm, f"forearm_{side}", (0.0, -0.94, -s * 0.48))
        pose_bone_world(arm, f"hand_{side}", (s * 0.45, 0.15, -s * 0.35))
    bpy.ops.object.mode_set(mode="OBJECT")


def build_cavalry_rider(saddle_seat_z, bit_left, bit_right):
    """Imports and poses real Poly Pro `body_base_male.glb` + `ped_suit_man.glb` into a Cavalry Life Guard."""
    models_dir = os.path.join(REPO, "client", "public", "models")

    def import_gltf_objs(filename):
        before = set(bpy.data.objects)
        bpy.ops.import_scene.gltf(filepath=os.path.join(models_dir, filename))
        objs = [o for o in bpy.data.objects if o not in before]
        arm = next(o for o in objs if o.type == "ARMATURE")
        mesh = next(o for o in objs if o.type == "MESH" and o.name != "Icosphere")
        return objs, arm, mesh

    def cleanup_objs(objs):
        meshes = {o.data for o in objs if o.type == "MESH" and o.data}
        arms = {o.data for o in objs if o.type == "ARMATURE" and o.data}
        for o in objs:
            if o.name in bpy.data.objects:
                bpy.data.objects.remove(o, do_unlink=True)
        for m in meshes:
            if m.users == 0:
                bpy.data.meshes.remove(m)
        for a in arms:
            if a.users == 0:
                bpy.data.armatures.remove(a)

    # 1. Bald Poly Pro head & neck from `body_base_male.glb` (untouched facial topology + 3D eyes/brows)
    head_objs, head_arm, head_mesh = import_gltf_objs("body_base_male.glb")
    head_old_mats = [m.name if m else "skin" for m in head_mesh.data.materials]
    head_zone_mats = [zmat("eye_dark") if "detail" in name else zmat("skin") for name in head_old_mats]
    head_mesh.data.materials.clear()
    for zm in head_zone_mats:
        head_mesh.data.materials.append(zm)
    pose_cavalry_rig(head_arm)
    select_only(head_mesh)
    for mod in list(head_mesh.modifiers):
        bpy.ops.object.modifier_apply(modifier=mod.name)

    # 2. Poly Pro male uniform body, limbs, hands, and boots from `ped_suit_man.glb`
    suit_objs, suit_arm, suit_mesh = import_gltf_objs("ped_suit_man.glb")
    vgroups = suit_mesh.vertex_groups
    vg_names = [vg.name for vg in vgroups]

    def vert_weights(v):
        return {vg_names[g.group]: g.weight for g in v.groups}

    # Remove suited head/hair above neck collar so `body_base_male` bald head + neck seats cleanly
    bm_cut = bmesh.new()
    bm_cut.from_mesh(suit_mesh.data)
    verts_orig = suit_mesh.data.vertices
    to_del = []
    for bv, ov in zip(bm_cut.verts, verts_orig):
        w = vert_weights(ov)
        if w:
            top_bone = max(w.items(), key=lambda kv: kv[1])[0]
            if top_bone == "head" or (top_bone == "neck" and ov.co.z > 1.468):
                to_del.append(bv)
    if to_del:
        bmesh.ops.delete(bm_cut, geom=to_del, context="VERTS")
    bm_cut.to_mesh(suit_mesh.data)
    bm_cut.free()

    # Assign Cavalry uniform zone materials per polygon in rest space before posing & light decimation
    zone_order = ["tunic", "silver", "breeches", "boots"]
    zone_list = [zmat(zn) for zn in zone_order]
    suit_mesh.data.materials.clear()
    for zm in zone_list:
        suit_mesh.data.materials.append(zm)
    mesh_verts = suit_mesh.data.vertices
    for poly in suit_mesh.data.polygons:
        b_scores = {}
        center = Vector((0.0, 0.0, 0.0))
        for vi in poly.vertices:
            v = mesh_verts[vi]
            center += v.co
            for g in v.groups:
                bn = vg_names[g.group]
                b_scores[bn] = b_scores.get(bn, 0.0) + g.weight
        center /= max(1, len(poly.vertices))
        dom = max(b_scores.items(), key=lambda kv: kv[1])[0] if b_scores else "chest"
        if dom in ("hand_l", "hand_r"):
            zi = 2  # white leather gauntlets
        elif dom in ("forearm_l", "forearm_r"):
            zi = 2 if abs(center.y) > 0.39 else 0
        elif dom in ("upper_arm_l", "upper_arm_r"):
            zi = 0
        elif dom == "chest":
            zi = 0 if (center.z > 1.41 or (abs(center.y) > 0.162 and center.z > 1.31)) else 1
        elif dom == "spine":
            zi = 1  # lower silver cuirass plate
        elif dom == "hips":
            thigh_w = b_scores.get("thigh_l", 0.0) + b_scores.get("thigh_r", 0.0)
            zi = 2 if (thigh_w > 0.45 * len(poly.vertices) or center.z < 0.84) else 0
        elif dom in ("thigh_l", "thigh_r"):
            zi = 2
        elif dom in ("shin_l", "shin_r"):
            zi = 2 if center.z > 0.35 else 3
        else:
            zi = 3
        poly.material_index = zi

    pose_cavalry_rig(suit_arm)
    select_only(suit_mesh)
    for mod in list(suit_mesh.modifiers):
        bpy.ops.object.modifier_apply(modifier=mod.name)
    sculpt_object(suit_mesh, subsurf_levels=0, target_tris=560)

    # Read posed landmarks from arm/body before extracting shifted bmeshes
    dx, dz = -0.04, saddle_seat_z - 0.75
    shift = Vector((dx, 0.0, dz))

    def mesh_to_piece(mesh_obj):
        mats = list(mesh_obj.data.materials)
        bm = bmesh.new()
        bm.from_mesh(mesh_obj.data)
        bmesh.ops.transform(bm, matrix=mesh_obj.matrix_world, verts=bm.verts)
        bmesh.ops.translate(bm, vec=shift, verts=bm.verts)
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
        face_mats = {face: mats[face.material_index] for face in bm.faces}
        return bm, face_mats

    head_piece = mesh_to_piece(head_mesh)
    suit_piece = mesh_to_piece(suit_mesh)

    # Exact world landmarks of the posed rider for snug gear fitting
    hand_l = Vector(suit_arm.pose.bones["hand_l"].tail) * 0.5 + Vector(suit_arm.pose.bones["hand_l"].head) * 0.5 + shift
    hand_r = Vector(suit_arm.pose.bones["hand_r"].tail) * 0.5 + Vector(suit_arm.pose.bones["hand_r"].head) * 0.5 + shift
    foot_l = Vector(suit_arm.pose.bones["foot_l"].head) * 0.4 + Vector(suit_arm.pose.bones["foot_l"].tail) * 0.6 + shift
    foot_r = Vector(suit_arm.pose.bones["foot_r"].head) * 0.4 + Vector(suit_arm.pose.bones["foot_r"].tail) * 0.6 + shift
    arm_l_h = Vector(suit_arm.pose.bones["upper_arm_l"].head) + shift
    arm_r_h = Vector(suit_arm.pose.bones["upper_arm_r"].head) + shift
    waist_c = Vector(suit_arm.pose.bones["spine"].head) + shift

    head_vs = [v.co for v in head_piece[0].verts]
    hx0 = min(v.x for v in head_vs)
    hx1 = max(v.x for v in head_vs)
    hy1 = max(abs(v.y) for v in head_vs)
    hz1 = max(v.z for v in head_vs)
    hcx = 0.5 * (hx0 + hx1)
    detail_vs = [v.co for f, m in head_piece[1].items() if m.name == "z_eye_dark" for v in f.verts]
    eye_z_min = min(v.z for v in detail_vs) if detail_vs else (hz1 - 0.14)
    helmet_rim_z = eye_z_min + 0.044

    cleanup_objs(head_objs)
    cleanup_objs(suit_objs)

    # Single unified Life Guards helmet dome with sloped rear neck skirt above brow
    rider_helmet = sculpt_piece(
        [
            loft(
                [
                    vring((hcx - 0.022, 0, helmet_rim_z - 0.025), 0.122, hy1 + 0.020, sides=10, front_bias=0.96, back_bias=1.34),
                    vring((hcx - 0.014, 0, helmet_rim_z + 0.012), 0.118, hy1 + 0.020, sides=10, front_bias=1.06, back_bias=1.18),
                    vring((hcx - 0.010, 0, helmet_rim_z + 0.070), 0.112, hy1 + 0.016, sides=10, front_bias=1.04, back_bias=1.08),
                    vring((hcx - 0.010, 0, hz1 + 0.022), 0.088, 0.088, sides=10),
                    vring((hcx - 0.010, 0, hz1 + 0.058), 0.042, 0.042, sides=10),
                ],
                zmat("silver"),
            ),
        ],
        subsurf=1,
        target_tris=92,
    )

    spike_z = hz1 + 0.08
    rider_plume = sculpt_piece(
        [
            loft(
                [
                    vring((hcx - 0.015, 0, spike_z + 0.03), 0.024, 0.024, sides=6),
                    vring((hcx - 0.080, 0, spike_z + 0.05), 0.046, 0.044, sides=6, pitch=0.20),
                    vring((hcx - 0.190, 0, spike_z - 0.06), 0.066, 0.060, sides=6, pitch=0.55),
                    vring((hcx - 0.280, 0, spike_z - 0.25), 0.062, 0.056, sides=6, pitch=0.25),
                    vring((hcx - 0.310, 0, spike_z - 0.42), 0.038, 0.036, sides=6, pitch=0.10),
                    vring((hcx - 0.320, 0, spike_z - 0.52), 0.0, 0.0, sides=6),
                ],
                zmat("plume"),
            )
        ],
        subsurf=1,
        target_tris=52,
    )

    visor_bm = box((0.048, hy1 * 1.65, 0.016), (0.0, 0.0, 0.0))
    bmesh.ops.rotate(visor_bm, cent=Vector((0, 0, 0)), matrix=Matrix.Rotation(0.22, 3, "Y"), verts=visor_bm.verts)
    bmesh.ops.translate(visor_bm, vec=Vector((hx1 + 0.004, 0.0, helmet_rim_z)), verts=visor_bm.verts)

    crisp = [
        (visor_bm, zmat("gold")),
        (box((0.022, 0.048, 0.052), (hx1 + 0.006, 0, helmet_rim_z + 0.065)), zmat("gold")),
        (box((0.034, 0.034, 0.085), (hcx - 0.01, 0, hz1 + 0.090)), zmat("gold")),
        loft(
            [
                vring((waist_c.x - 0.01, 0, waist_c.z + 0.01), 0.145, 0.180, sides=10),
                vring((waist_c.x - 0.01, 0, waist_c.z + 0.055), 0.148, 0.185, sides=10),
            ],
            zmat("saddle"),
        ),
        (box((0.024, 0.045, 0.042), (waist_c.x + 0.132, 0, waist_c.z + 0.032)), zmat("gold")),
    ]

    for arm_h, foot_p, hand_p, bit_p, side in (
        (arm_l_h, foot_l, hand_l, bit_left, 1),
        (arm_r_h, foot_r, hand_r, bit_right, -1),
    ):
        ep_bm = box((0.082, 0.090, 0.026), (0.0, 0.0, 0.0))
        bmesh.ops.rotate(ep_bm, cent=Vector((0, 0, 0)), matrix=Matrix.Rotation(-side * 0.44, 3, "X"), verts=ep_bm.verts)
        bmesh.ops.translate(ep_bm, vec=Vector((arm_h.x, arm_h.y + side * 0.01, arm_h.z + 0.06)), verts=ep_bm.verts)
        crisp.append((ep_bm, zmat("gold")))
        # Leather reins directly from posed Poly Pro hands to exact horse bit rings
        crisp.append((beam(hand_p, bit_p, 0.010), zmat("saddle")))
        # Stirrup strap + silver stirrup iron hugging posed boot sole
        crisp.append((beam((-0.02, foot_p.y - side * 0.018, saddle_seat_z - 0.02), (foot_p.x - 0.02, foot_p.y, foot_p.z - 0.020), 0.012), zmat("saddle")))
        crisp.append((box((0.085, 0.048, 0.024), (foot_p.x - 0.02, foot_p.y, foot_p.z - 0.028)), zmat("silver")))

    return [head_piece, suit_piece, rider_helmet, rider_plume], crisp


def horse():
    root = empty("horse")

    # Muscular Black Charger barrel (~1:1 chest-to-leg ratio: brisket z=0.78, withers z=1.48, saddle z=1.38)
    barrel_sections = [
        ring((-0.82, 0, 1.22), 0.145, 0.155, sides=10, pitch=-0.42),
        ring((-0.68, 0, 1.24), 0.240, 0.260, sides=10, pitch=-0.20, top_bias=0.95, bottom_bias=0.95),
        ring((-0.44, 0, 1.19), 0.250, 0.290, sides=10, pitch=-0.05, top_bias=0.96, bottom_bias=1.06),
        ring((-0.14, 0, 1.11), 0.232, 0.295, sides=10, top_bias=0.92, bottom_bias=1.08),
        ring((0.18, 0, 1.11), 0.238, 0.325, sides=10, pitch=0.06, top_bias=0.95, bottom_bias=1.06),
        ring((0.42, 0, 1.13), 0.235, 0.335, sides=10, pitch=0.16, top_bias=1.04, bottom_bias=1.05),
        ring((0.57, 0, 1.11), 0.178, 0.230, sides=10, pitch=0.30),
        ring((0.63, 0, 1.07), 0.105, 0.120, sides=10, pitch=0.50),
    ]
    horse_barrel = sculpt_piece(
        [loft(barrel_sections, zmat("horse"))],
        subsurf=2,
        target_tris=240,
    )

    # Quilted navy shabraque draping neatly down both flanks
    shabraque_sections = [
        ring((-0.54, 0, 1.20), 0.262, 0.285, sides=10, pitch=-0.10, top_bias=0.96),
        ring((-0.28, 0, 1.16), 0.252, 0.292, sides=10, pitch=-0.02, top_bias=0.96),
        ring((-0.02, 0, 1.13), 0.248, 0.290, sides=10, pitch=0.02, top_bias=0.96),
        ring((0.22, 0, 1.15), 0.254, 0.305, sides=10, pitch=0.08, top_bias=0.98),
    ]
    shabraque = sculpt_piece(
        [
            loft(
                shabraque_sections,
                zmat("horse"),
                lambda r, s, c, n: zmat("cloth") if (c.z > 0.98 and n.z > -0.25) else zmat("horse"),
            )
        ],
        subsurf=1,
        target_tris=88,
    )

    saddle = sculpt_piece(
        [
            loft(
                [
                    ring((-0.24, 0, 1.46), 0.135, 0.040, sides=8, pitch=-0.32),
                    ring((-0.14, 0, 1.41), 0.165, 0.040, sides=8),
                    ring((-0.02, 0, 1.40), 0.172, 0.038, sides=8),
                    ring((0.12, 0, 1.45), 0.155, 0.048, sides=8, pitch=0.32),
                ],
                zmat("saddle"),
            ),
            loft(
                [
                    vring((-0.04, 0, 1.40), 0.150, 0.252, sides=8),
                    vring((-0.01, 0, 1.21), 0.132, 0.262, sides=8),
                    vring((0.02, 0, 1.07), 0.105, 0.260, sides=8),
                ],
                zmat("saddle"),
            ),
        ],
        subsurf=1,
        target_tris=64,
    )

    head_pivot = Vector((0.48, 0.0, 1.24))
    bit_l_local = Vector((0.59, 0.078, 0.21))
    bit_r_local = Vector((0.59, -0.078, 0.21))
    rider_pieces, rider_crisp = build_cavalry_rider(
        saddle_seat_z=1.40,
        bit_left=head_pivot + bit_l_local,
        bit_right=head_pivot + bit_r_local,
    )

    horse_crisp = [
        (beam((0.44, 0.0, 0.86), (0.56, 0.0, 1.14), 0.020), zmat("saddle")),
        (beam((-0.02, 0.240, 1.08), (-0.02, 0.228, 0.83), 0.018), zmat("saddle")),
        (beam((-0.02, -0.240, 1.08), (-0.02, -0.228, 0.83), 0.018), zmat("saddle")),
    ]
    part(
        root,
        "body",
        (0, 0, 0),
        [horse_barrel, shabraque, saddle, *rider_pieces],
        crisp=[*horse_crisp, *rider_crisp],
        subsurf=0,
    )

    # Proud arched dressage neck + bold sculpted equine head with broad jowl & square muzzle
    neck_piece = sculpt_piece(
        [
            loft(
                [
                    vring((-0.14, 0, -0.18), 0.245, 0.195, sides=8, pitch=0.42),
                    vring((0.00, 0, 0.14), 0.205, 0.155, sides=8, pitch=0.50),
                    vring((0.10, 0, 0.40), 0.168, 0.128, sides=8, pitch=0.60),
                    vring((0.18, 0, 0.62), 0.135, 0.106, sides=8, pitch=0.72),
                ],
                zmat("horse"),
            )
        ],
        subsurf=2,
        target_tris=84,
    )
    head_piece = sculpt_piece(
        [
            loft(
                [
                    ring((0.16, 0, 0.68), 0.106, 0.140, sides=8, pitch=0.38),
                    ring((0.24, 0, 0.58), 0.126, 0.176, sides=8, pitch=0.64, top_bias=0.78, bottom_bias=1.55),
                    ring((0.35, 0, 0.51), 0.116, 0.138, sides=8, pitch=0.76, bottom_bias=1.28),
                    ring((0.46, 0, 0.39), 0.090, 0.106, sides=8, pitch=0.80, bottom_bias=1.10),
                    ring((0.56, 0, 0.27), 0.078, 0.090, sides=8, pitch=0.82),
                    ring((0.62, 0, 0.20), 0.090, 0.086, sides=8, pitch=0.82, top_bias=1.08, bottom_bias=0.95),
                    ring((0.65, 0, 0.16), 0.072, 0.068, sides=8, pitch=0.82),
                ],
                zmat("horse"),
                lambda r, s, c, n: zmat("boots") if r >= 4 else zmat("horse"),
            )
        ],
        subsurf=2,
        target_tris=114,
    )
    mane_piece = sculpt_piece(
        [
            loft(
                [
                    vring((-0.18, 0, 0.04), 0.062, 0.044, sides=6, pitch=0.45),
                    vring((-0.02, 0, 0.36), 0.070, 0.046, sides=6, pitch=0.52),
                    vring((0.10, 0, 0.62), 0.066, 0.044, sides=6, pitch=0.65),
                    vring((0.20, 0, 0.77), 0.048, 0.036, sides=6, pitch=0.75),
                    vring((0.30, 0, 0.69), 0.018, 0.016, sides=6, pitch=-0.5),
                ],
                zmat("hoof"),
            )
        ],
        subsurf=1,
        target_tris=42,
    )
    head_crisp = [
        ear_cupped((0.19, 0.068, 0.71), (0.24, 0.086, 0.90), 0.075, 0.075, 1, zmat("horse"), zmat("hoof")),
        ear_cupped((0.19, -0.068, 0.71), (0.24, -0.086, 0.90), 0.075, 0.075, -1, zmat("horse"), zmat("hoof")),
        eye_dome((0.36, 0.100, 0.545), 0.024, 0.024, 0.024, zmat("eye_dark")),
        eye_dome((0.36, -0.100, 0.545), 0.024, 0.024, 0.024, zmat("eye_dark")),
        (beam((0.29, 0.098, 0.66), (0.29, -0.098, 0.66), 0.011), zmat("saddle")),
        loft(
            [
                ring((0.49, 0, 0.35), 0.088, 0.100, sides=8, pitch=0.80),
                ring((0.52, 0, 0.32), 0.086, 0.098, sides=8, pitch=0.80),
            ],
            zmat("saddle"),
        ),
        (beam((0.27, 0.104, 0.63), tuple(bit_l_local), 0.010), zmat("saddle")),
        (beam((0.27, -0.104, 0.63), tuple(bit_r_local), 0.010), zmat("saddle")),
        (box((0.024, 0.014, 0.024), tuple(bit_l_local)), zmat("gold")),
        (box((0.024, 0.014, 0.024), tuple(bit_r_local)), zmat("gold")),
    ]
    part(root, "head", tuple(head_pivot), [neck_piece, head_piece, mane_piece], crisp=head_crisp, subsurf=0)

    tail_sections = [
        vring((0.04, 0, 0.02), 0.072, 0.068, sides=6, pitch=0.35),
        vring((-0.14, 0, 0.00), 0.098, 0.090, sides=6, pitch=0.25),
        vring((-0.24, 0, -0.18), 0.114, 0.100, sides=6, pitch=0.10),
        vring((-0.26, 0, -0.50), 0.098, 0.092, sides=6),
        vring((-0.22, 0, -0.78), 0.065, 0.060, sides=6),
        vring((-0.18, 0, -0.92), 0.0, 0.0, sides=6),
    ]
    part(root, "tail", (-0.78, 0, 1.30), [loft(tail_sections, zmat("hoof"))], subsurf=2, target_tris=72)

    for side_name, sy in (("fl", 0.160), ("fr", -0.160)):
        sculpted_leg(
            root,
            side_name,
            (0.38, sy, 0.90),
            [
                (0.0, 0.0, 0.28),
                (-0.020, 0.0, 0.00),
                (0.005, 0.0, -0.22),
                (0.022, 0.0, -0.42),
                (0.005, 0.0, -0.62),
                (-0.016, 0.0, -0.73),
                (0.014, 0.0, -0.82),
                (0.032, 0.0, -0.90),
            ],
            [
                (0.175, 0.112, 0.10),
                (0.135, 0.095, 0.0),
                (0.096, 0.074, 0.0),
                (0.074, 0.060, 0.0),
                (0.052, 0.048, 0.0),
                (0.060, 0.052, 0.0),
                (0.070, 0.062, 0.0),
                (0.086, 0.078, 0.0),
            ],
            zmat("horse"),
            zmat("hoof"),
            lower_from=6,
            paw_bias=1.35,
            target_tris=82,
        )
    for side_name, sy in (("rl", 0.160), ("rr", -0.160)):
        sculpted_leg(
            root,
            side_name,
            (-0.52, sy, 0.96),
            [
                (0.030, 0.0, 0.30),
                (0.070, 0.0, 0.06),
                (-0.040, 0.0, -0.20),
                (-0.160, 0.0, -0.42),
                (-0.110, 0.0, -0.68),
                (-0.125, 0.0, -0.79),
                (-0.095, 0.0, -0.88),
                (-0.075, 0.0, -0.96),
            ],
            [
                (0.245, 0.125, 0.18),
                (0.195, 0.105, 0.10),
                (0.122, 0.080, -0.15),
                (0.088, 0.062, -0.10),
                (0.052, 0.046, 0.0),
                (0.060, 0.052, 0.0),
                (0.070, 0.062, 0.0),
                (0.086, 0.078, 0.0),
            ],
            zmat("horse"),
            zmat("hoof"),
            lower_from=6,
            paw_bias=1.35,
            target_tris=82,
        )
    return root


def pack_species_uvs(roots):
    """Unwraps each species across its parts and packs into its dedicated padded tile in `TILES`."""
    for root in roots:
        meshes = [obj for obj in descendants(root) if obj.type == "MESH"]
        for obj in meshes:
            if not obj.data.uv_layers:
                obj.data.uv_layers.new(name="UVMap")
            obj.data.uv_layers.active = obj.data.uv_layers[0]
        select_only(*meshes, active=meshes[0])
        bpy.ops.object.mode_set(mode="EDIT")
        bpy.ops.mesh.select_all(action="SELECT")
        bpy.ops.uv.smart_project(angle_limit=math.radians(66), island_margin=0.02)
        bpy.ops.uv.pack_islands(margin=0.02)
        bpy.ops.object.mode_set(mode="OBJECT")

        x0, y0, x1, y1 = TILES[root.name]
        u0 = (x0 + ATLAS_PAD) / ATLAS_SIZE
        v0 = (y0 + ATLAS_PAD) / ATLAS_SIZE
        du = (x1 - x0 - 2 * ATLAS_PAD) / ATLAS_SIZE
        dv = (y1 - y0 - 2 * ATLAS_PAD) / ATLAS_SIZE
        for obj in meshes:
            uv_data = obj.data.uv_layers.active.data
            for loop in uv_data:
                loop.uv.x = u0 + loop.uv.x * du
                loop.uv.y = v0 + loop.uv.y * dv


def root_bounds(root):
    corners = [
        obj.matrix_world @ Vector(c)
        for obj in descendants(root)
        if obj.type == "MESH"
        for c in obj.bound_box
    ]
    low = Vector(min(c[i] for c in corners) for i in range(3))
    high = Vector(max(c[i] for c in corners) for i in range(3))
    span = Vector(max(1e-4, high[i] - low[i]) for i in range(3))
    return low, span


def make_bake_image(name):
    img = bpy.data.images.new(name, ATLAS_SIZE, ATLAS_SIZE, alpha=False, float_buffer=True)
    img.colorspace_settings.name = "Non-Color"
    buf = np.zeros((ATLAS_SIZE, ATLAS_SIZE, 4), dtype=np.float32)
    buf[:, :, 3] = 1.0
    img.pixels.foreach_set(buf.ravel())
    return img


def setup_bake_materials(mode, image, low=None, span=None):
    """Configures temporary Cycles Emission nodes on all `z_*` materials for position/normal/zone baking."""
    for name, mat in _zone_mats.items():
        mat.use_nodes = True
        tree = mat.node_tree
        tree.nodes.clear()
        out = tree.nodes.new("ShaderNodeOutputMaterial")
        emit = tree.nodes.new("ShaderNodeEmission")
        img_node = tree.nodes.new("ShaderNodeTexImage")
        img_node.image = image
        tree.nodes.active = img_node
        tree.links.new(emit.outputs["Emission"], out.inputs["Surface"])

        if mode == "pos":
            geom = tree.nodes.new("ShaderNodeNewGeometry")
            sub = tree.nodes.new("ShaderNodeVectorMath")
            sub.operation = "SUBTRACT"
            sub.inputs[1].default_value = tuple(low)
            div = tree.nodes.new("ShaderNodeVectorMath")
            div.operation = "DIVIDE"
            div.inputs[1].default_value = tuple(span)
            scale = tree.nodes.new("ShaderNodeVectorMath")
            scale.operation = "SCALE"
            scale.inputs["Scale"].default_value = 0.9
            add = tree.nodes.new("ShaderNodeVectorMath")
            add.operation = "ADD"
            add.inputs[1].default_value = (0.05, 0.05, 0.05)
            tree.links.new(geom.outputs["Position"], sub.inputs[0])
            tree.links.new(sub.outputs["Vector"], div.inputs[0])
            tree.links.new(div.outputs["Vector"], scale.inputs[0])
            tree.links.new(scale.outputs["Vector"], add.inputs[0])
            tree.links.new(add.outputs["Vector"], emit.inputs["Color"])
        elif mode == "nrm":
            geom = tree.nodes.new("ShaderNodeNewGeometry")
            scale = tree.nodes.new("ShaderNodeVectorMath")
            scale.operation = "SCALE"
            scale.inputs["Scale"].default_value = 0.45
            add = tree.nodes.new("ShaderNodeVectorMath")
            add.operation = "ADD"
            add.inputs[1].default_value = (0.5, 0.5, 0.5)
            tree.links.new(geom.outputs["Normal"], scale.inputs[0])
            tree.links.new(scale.outputs["Vector"], add.inputs[0])
            tree.links.new(add.outputs["Vector"], emit.inputs["Color"])
        elif mode == "zone":
            zid = ZONE_ID[name]
            obj_info = tree.nodes.new("ShaderNodeObjectInfo")
            add_half = tree.nodes.new("ShaderNodeMath")
            add_half.operation = "ADD"
            add_half.inputs[1].default_value = 0.5
            div_part = tree.nodes.new("ShaderNodeMath")
            div_part.operation = "DIVIDE"
            div_part.inputs[1].default_value = 16.0
            comb = tree.nodes.new("ShaderNodeCombineXYZ")
            comb.inputs["X"].default_value = (zid + 0.5) / 64.0
            comb.inputs["Z"].default_value = 1.0
            tree.links.new(obj_info.outputs["Object Index"], add_half.inputs[0])
            tree.links.new(add_half.outputs["Value"], div_part.inputs[0])
            tree.links.new(div_part.outputs["Value"], comb.inputs["Y"])
            tree.links.new(comb.outputs["Vector"], emit.inputs["Color"])


def bake_geometry_maps(roots):
    """Bakes root-local 3D positions, normals, and zone/part IDs for all species into 1024x1024 buffers."""
    scene = bpy.context.scene
    scene.render.engine = "CYCLES"
    scene.cycles.device = "CPU"
    scene.cycles.samples = 1
    scene.cycles.use_denoising = False

    part_order = ["body", "leg_fl", "leg_fr", "leg_rl", "leg_rr", "tail", "head", "wing_l", "wing_r"]
    all_meshes = [obj for r in roots for obj in descendants(r) if obj.type == "MESH"]
    for root in roots:
        for obj in descendants(root):
            if obj.type == "MESH":
                suffix = obj.name[len(root.name) + 1 :]
                obj.pass_index = part_order.index(suffix) if suffix in part_order else 0

    pos_img = make_bake_image("pos_bake")
    nrm_img = make_bake_image("nrm_bake")
    zone_img = make_bake_image("zone_bake")

    bounds_by_root = {root.name: root_bounds(root) for root in roots}

    for mode, img in (("pos", pos_img), ("nrm", nrm_img), ("zone", zone_img)):
        if mode != "pos":
            setup_bake_materials(mode, img)
        for root in roots:
            meshes = [obj for obj in descendants(root) if obj.type == "MESH"]
            if mode == "pos":
                low, span = bounds_by_root[root.name]
                setup_bake_materials("pos", img, low, span)
            for obj in all_meshes:
                obj.hide_render = obj not in meshes
            select_only(*meshes, active=meshes[0])
            bpy.ops.object.bake(type="EMIT", margin=0, use_clear=False)

    for obj in all_meshes:
        obj.hide_render = False

    def read_buf(img):
        arr = np.empty(ATLAS_SIZE * ATLAS_SIZE * 4, dtype=np.float32)
        img.pixels.foreach_get(arr)
        return arr.reshape(ATLAS_SIZE, ATLAS_SIZE, 4)[:, :, :3]

    pos_arr = read_buf(pos_img)
    nrm_arr = read_buf(nrm_img)
    zone_arr = read_buf(zone_img)

    # Reconstruct true root-local coordinates per species tile
    world_pos = np.zeros_like(pos_arr)
    for name, (x0, y0, x1, y1) in TILES.items():
        low, span = bounds_by_root[name]
        tile_pos = pos_arr[y0:y1, x0:x1]
        for c in range(3):
            world_pos[y0:y1, x0:x1, c] = low[c] + ((tile_pos[:, :, c] - 0.05) / 0.9) * span[c]

    world_nrm = (nrm_arr - 0.5) / 0.45
    mask = zone_arr[:, :, 2] > 0.5
    zone_ids = np.clip(np.round(zone_arr[:, :, 0] * 64.0 - 0.5).astype(np.int32), 0, len(ZONES) - 1)
    part_ids = np.clip(np.round(zone_arr[:, :, 1] * 16.0 - 0.5).astype(np.int32), 0, 8)

    for img in (pos_img, nrm_img, zone_img):
        bpy.data.images.remove(img)
    return world_pos, world_nrm, zone_ids, part_ids, mask


def hex_srgb(value):
    value = value.lstrip("#")
    return np.array([int(value[i : i + 2], 16) / 255.0 for i in (0, 2, 4)], dtype=np.float32)


def hash_noise(x, y, z, freq):
    """Smooth deterministic 3D value noise in [-1, 1] for painterly fur/feather/cloth texture."""
    px, py, pz = x * freq, y * freq, z * freq
    ix, iy, iz = np.floor(px), np.floor(py), np.floor(pz)
    fx, fy, fz = px - ix, py - iy, pz - iz
    fx = fx * fx * (3.0 - 2.0 * fx)
    fy = fy * fy * (3.0 - 2.0 * fy)
    fz = fz * fz * (3.0 - 2.0 * fz)

    def h(ox, oy, oz):
        n = (ix + ox) * 157.0 + (iy + oy) * 113.0 + (iz + oz) * 271.0
        return np.mod(np.sin(n) * 43758.5453, 1.0) * 2.0 - 1.0

    c00 = h(0, 0, 0) * (1 - fx) + h(1, 0, 0) * fx
    c10 = h(0, 1, 0) * (1 - fx) + h(1, 1, 0) * fx
    c01 = h(0, 0, 1) * (1 - fx) + h(1, 0, 1) * fx
    c11 = h(0, 1, 1) * (1 - fx) + h(1, 1, 1) * fx
    c0 = c00 * (1 - fy) + c10 * fy
    c1 = c01 * (1 - fy) + c11 * fy
    return c0 * (1 - fz) + c1 * fz


def paint_eye(rgb, sel, px, py, pz, center_x, eye_y, eye_z, iris_col, slit=False, fwd=0.8):
    """Paints sclera rim, coloured iris, pupil, and bright catchlight onto faceted eye domes."""
    if not np.any(sel):
        return
    dx = px[sel] - center_x
    dy = np.abs(py[sel]) - eye_y
    dz = pz[sel] - eye_z
    r = np.sqrt(dx * dx + dy * dy + dz * dz) + 1e-6
    side_w = math.sqrt(max(0.0, 1.0 - fwd * fwd))
    out = dx * fwd + dy * side_w
    lateral = -dx * side_w + dy * fwd
    vert = dz

    col = np.broadcast_to(hex_srgb("#F7F5EE"), (len(dx), 3)).copy()
    in_iris = (out / r) > 0.25
    col[in_iris] = iris_col

    if slit:
        in_pupil = (np.abs(lateral / r) < 0.20) & (np.abs(vert / r) < 0.58) & (out > 0)
    else:
        in_pupil = (np.hypot(lateral / r, vert / r) < 0.42) & (out > 0)
    col[in_pupil] = hex_srgb("#141418")

    catch = (np.hypot(lateral / r - 0.16, vert / r - 0.26) < 0.17) & (out > 0)
    col[catch] = hex_srgb("#FFFFFF")
    rgb[sel] = col


def dilate_margins(atlas, mask, passes=10):
    """Flood-fills uncovered texels outward from UV islands so mipmaps never bleed background."""
    out = atlas.copy()
    covered = mask.copy()
    for _ in range(passes):
        if np.all(covered):
            break
        acc = np.zeros_like(out)
        cnt = np.zeros(covered.shape, dtype=np.float32)
        for dy, dx in ((-1, 0), (1, 0), (0, -1), (0, 1), (-1, -1), (-1, 1), (1, -1), (1, 1)):
            shifted_mask = np.roll(np.roll(covered, dy, axis=0), dx, axis=1)
            shifted_col = np.roll(np.roll(out, dy, axis=0), dx, axis=1)
            acc += shifted_col * shifted_mask[:, :, None]
            cnt += shifted_mask.astype(np.float32)
        fill = (~covered) & (cnt > 0)
        out[fill] = acc[fill] / cnt[fill, None]
        covered |= fill
    return out


def paint_atlas(world_pos, world_nrm, zone_ids, part_ids, mask):
    """Paints stylized Simpligon textures in sRGB space using baked 3D coords, normals, and zone IDs."""
    atlas = np.full((ATLAS_SIZE, ATLAS_SIZE, 3), 0.5, dtype=np.float32)

    base_palette = {
        "coat": "#CCCCCC",
        "coat_dark": "#6E6E6E",
        "cream": "#F4ECDC",
        "black": "#1D1D22",
        "pink": "#F28AA0",
        "red": "#E2231A",
        "gold": "#F0BE42",
        "eye_dark": "#261B16",
        "eye_green": "#7ED94A",
        "eye_amber": "#F2A82E",
        "eye_orange": "#F28A1E",
        "fox": "#E8742A",
        "fox_dark": "#2A1F1C",
        "pigeon": "#8E97AB",
        "pigeon_dark": "#4A5263",
        "pigeon_neck": "#479E7B",
        "pigeon_cere": "#ECE9E2",
        "duck_body": "#C9C3B6",
        "duck_breast": "#8A4E2E",
        "duck_tail": "#2B2B30",
        "mallard": "#2E8A57",
        "yellow": "#F2C230",
        "swan": "#FAFAF7",
        "orange": "#F28A1E",
        "horse": "#231D1B",
        "hoof": "#121010",
        "cloth": "#1F2E66",
        "saddle": "#3D261C",
        "tunic": "#D4192C",
        "silver": "#D4DBE3",
        "breeches": "#F3F1EB",
        "boots": "#16161B",
        "skin": "#F2BD9C",
        "plume": "#FAF8F2",
        "belt": "#F5F2EB",
    }

    # Initial flat palette per zone
    for zname, hexv in base_palette.items():
        atlas[mask & (zone_ids == ZONE_ID[zname])] = hex_srgb(hexv)

    px, py, pz = world_pos[:, :, 0], world_pos[:, :, 1], world_pos[:, :, 2]
    nx, ny, nz = world_nrm[:, :, 0], world_nrm[:, :, 1], world_nrm[:, :, 2]
    fur = hash_noise(px * 0.7, py, pz, 28.0) * 0.045 + hash_noise(px, py, pz, 70.0) * 0.025

    def tile_mask(species):
        x0, y0, x1, y1 = TILES[species]
        m = np.zeros_like(mask)
        m[y0:y1, x0:x1] = mask[y0:y1, x0:x1]
        return m

    # --- DOG ---
    tm = tile_mask("dog")
    z_coat = tm & (zone_ids == ZONE_ID["coat"])
    z_coat_dark = tm & (zone_ids == ZONE_ID["coat_dark"])
    z_cream = tm & (zone_ids == ZONE_ID["cream"])
    # Coat greyscale centered around 0.80 sRGB with gentle fur + top-highlight gradient
    atlas[z_coat] = np.clip(NEUTRAL + fur[z_coat, None] + nz[z_coat, None] * 0.04, 0.58, 0.94)
    # Dark saddle / ears around 0.42 sRGB (tints smoothly with any breed colour)
    atlas[z_coat_dark] = np.clip(0.42 + fur[z_coat_dark, None] * 0.7 + nz[z_coat_dark, None] * 0.03, 0.28, 0.56)
    # Cream markings with soft fur grain
    atlas[z_cream] = np.clip(hex_srgb("#F5EDE0") + fur[z_cream, None] * 0.5, 0.0, 1.0)
    # Dog collar clean crimson leather with subtle grain
    z_collar = tm & (zone_ids == ZONE_ID["red"])
    atlas[z_collar] = np.clip(hex_srgb("#DE221B") + fur[z_collar, None] * 0.25, 0.0, 1.0)
    # Dog eyes with friendly dark iris + catchlight
    paint_eye(atlas, tm & (zone_ids == ZONE_ID["eye_dark"]), px, py, pz, 0.448, 0.062, 0.702, hex_srgb("#3B2418"))

    # --- CAT ---
    tm = tile_mask("cat")
    z_coat = tm & (zone_ids == ZONE_ID["coat"])
    z_cream = tm & (zone_ids == ZONE_ID["cream"])
    # Tabby stripes on body, legs, and ringed tail
    stripe_wave = np.sin(px * 38.0 + np.abs(py) * 8.0 - pz * 10.0)
    tail_rings = np.sin(pz * 52.0 - px * 18.0)
    is_tail = part_ids == 5
    is_head = part_ids == 6
    brow_m = is_head & (pz > 0.48) & (px > 0.25) & (np.cos(py * 115.0) > 0.35)
    stripe = (
        ((~is_tail & ~is_head) & (stripe_wave > 0.32) & (pz > 0.14))
        | (is_tail & (tail_rings > 0.15))
        | brow_m
    )
    coat_val = np.where(stripe, 0.42, NEUTRAL) + fur + nz * 0.04
    atlas[z_coat] = np.clip(coat_val[z_coat, None], 0.30, 0.94)
    atlas[z_cream] = np.clip(hex_srgb("#F6EFE2") + fur[z_cream, None] * 0.4, 0.0, 1.0)
    paint_eye(atlas, tm & (zone_ids == ZONE_ID["eye_green"]), px, py, pz, 0.332, 0.045, 0.478, hex_srgb("#68D63B"), slit=True)

    # --- FOX ---
    tm = tile_mask("fox")
    z_fox = tm & (zone_ids == ZONE_ID["fox"])
    z_fox_dark = tm & (zone_ids == ZONE_ID["fox_dark"])
    z_cream = tm & (zone_ids == ZONE_ID["cream"])
    # Rich orange fur gradient (brighter spine, warmer flanks)
    dorsal = np.clip((nz + 0.5) * 0.5, 0.0, 1.0)
    fox_col = hex_srgb("#D65E1E") * (1.0 - dorsal[:, :, None]) + hex_srgb("#F48532") * dorsal[:, :, None]
    atlas[z_fox] = np.clip(fox_col[z_fox] + fur[z_fox, None] * 0.85, 0.0, 1.0)
    # Tail zig-zag chevron into cream tip
    tail_m = tm & (part_ids == 5)
    zig = -0.52 - 0.045 * np.abs(np.sin(py * 24.0 + pz * 16.0))
    tail_tip = tail_m & (px < zig)
    atlas[tail_m & ~tail_tip] = np.clip(fox_col[tail_m & ~tail_tip] + fur[tail_m & ~tail_tip, None] * 0.85, 0.0, 1.0)
    atlas[tail_tip] = np.clip(hex_srgb("#F7F0E2") + fur[tail_tip, None] * 0.4, 0.0, 1.0)
    atlas[z_cream] = np.clip(hex_srgb("#F7F0E2") + fur[z_cream, None] * 0.45, 0.0, 1.0)
    # Fox dark socks with crisp fur transition
    atlas[z_fox_dark] = np.clip(hex_srgb("#2B201D") + fur[z_fox_dark, None] * 0.4, 0.0, 1.0)
    paint_eye(atlas, tm & (zone_ids == ZONE_ID["eye_amber"]), px, py, pz, 0.435, 0.054, 0.652, hex_srgb("#EAA228"), fwd=0.65)

    # --- PIGEON ---
    tm = tile_mask("pigeon")
    feather = hash_noise(px * 1.5, py * 1.5, pz, 55.0) * 0.04
    z_pig = tm & (zone_ids == ZONE_ID["pigeon"])
    z_neck = tm & (zone_ids == ZONE_ID["pigeon_neck"])
    z_pdark = tm & (zone_ids == ZONE_ID["pigeon_dark"])
    atlas[z_pig] = np.clip(hex_srgb("#949DB0") + feather[z_pig, None] + nz[z_pig, None] * 0.04, 0.0, 1.0)
    # Iridescent emerald green -> violet purple collar band
    irid_t = np.clip((pz - 0.16) / 0.11, 0.0, 1.0)
    neck_col = hex_srgb("#9454A6") * (1.0 - irid_t[:, :, None]) + hex_srgb("#3AA67C") * irid_t[:, :, None]
    atlas[z_neck] = np.clip(neck_col[z_neck] + feather[z_neck, None] * 0.7, 0.0, 1.0)
    # Pigeon wing twin dark bars + pale covert highlight
    wing_m = tm & ((part_ids == 7) | (part_ids == 8))
    span_y = np.abs(py)
    bar1 = (span_y > 0.13) & (span_y < 0.16)
    bar2 = (span_y > 0.19) & (span_y < 0.22)
    tips = span_y >= 0.23
    covert = span_y <= 0.13
    atlas[wing_m & covert] = np.clip(hex_srgb("#AAB3C4") + feather[wing_m & covert, None], 0.0, 1.0)
    atlas[wing_m & (bar1 | bar2 | tips)] = hex_srgb("#3C4252")
    atlas[wing_m & (~covert & ~bar1 & ~bar2 & ~tips)] = hex_srgb("#788194")
    atlas[z_pdark] = np.clip(hex_srgb("#464D5E") + feather[z_pdark, None] * 0.5, 0.0, 1.0)
    paint_eye(atlas, tm & (zone_ids == ZONE_ID["eye_orange"]), px, py, pz, 0.171, 0.045, 0.306, hex_srgb("#F58C1E"), fwd=0.35)

    # --- HORSE + HOUSEHOLD CAVALRY RIDER ---
    tm = tile_mask("horse")
    z_horse = tm & (zone_ids == ZONE_ID["horse"])
    z_cloth = tm & (zone_ids == ZONE_ID["cloth"])
    z_tunic = tm & (zone_ids == ZONE_ID["tunic"])
    z_silver = tm & (zone_ids == ZONE_ID["silver"])
    z_breeches = tm & (zone_ids == ZONE_ID["breeches"])
    z_plume = tm & (zone_ids == ZONE_ID["plume"])
    z_skin = tm & (zone_ids == ZONE_ID["skin"])
    horse_grain = hash_noise(px, py, pz, 16.0) * 0.025

    # Glossy charcoal-black horse coat with warm muscular highlights & forehead white blaze
    coat_h = hex_srgb("#332A26") + np.maximum(0.0, nz[:, :, None]) * 0.065 + horse_grain[:, :, None]
    atlas[z_horse] = np.clip(coat_h[z_horse], 0.0, 1.0)
    blaze = (
        z_horse
        & (part_ids == 6)
        & (np.abs(py) < 0.024)
        & (px > 0.78)
        & (px < 1.12)
        & (pz > 1.46)
        & (pz < 1.84)
    )
    atlas[blaze] = hex_srgb("#F4F0E8")

    # Quilted navy saddlecloth with crisp gold braided border
    quilt = np.abs(np.sin((px + pz) * 26.0) * np.sin((px - pz) * 26.0))
    atlas[z_cloth] = np.clip(hex_srgb("#1E2E68") * (0.9 + 0.18 * quilt[z_cloth, None]), 0.0, 1.0)
    cloth_border = z_cloth & ((pz < 1.03) | (px < -0.49) | (px > 0.18))
    atlas[cloth_border] = hex_srgb("#EDC046")

    # Cavalry tunic with thin gold collar piping & white cross-belt over silver cuirass
    atlas[z_tunic] = np.clip(hex_srgb("#D61A2E") + horse_grain[z_tunic, None] * 0.6, 0.0, 1.0)
    collar_band = z_tunic & (pz > 2.08)
    atlas[collar_band] = hex_srgb("#F0BE42")
    atlas[z_silver] = np.clip(hex_srgb("#BDC7D6") + nz[z_silver, None] * 0.08 + np.abs(nx[z_silver, None]) * 0.05, 0.0, 1.0)
    cross_belt = z_silver & (pz < 2.15) & (np.abs(py * 0.9 + (pz - 1.92) * 0.65) < 0.032)
    atlas[cross_belt] = hex_srgb("#FAF8F2")

    # Subtle Poly Pro mouth smile under 3D modeled `body_base_male` eyes & eyebrows (`z_eye_dark`)
    mouth = z_skin & (px > 0.05) & (np.abs(py) < 0.022) & (np.abs(pz - 2.215) < 0.005)
    atlas[mouth] = hex_srgb("#944B3E")

    # Stranded plume highlight
    strand = np.sin(py * 75.0 + px * 35.0) * 0.05
    atlas[z_plume] = np.clip(hex_srgb("#F8F6EE") + strand[z_plume, None], 0.0, 1.0)

    paint_eye(atlas, tm & (zone_ids == ZONE_ID["eye_dark"]) & (pz < 2.1), px, py, pz, 0.84, 0.100, 1.785, hex_srgb("#2E1D15"), fwd=0.45)

    return dilate_margins(atlas, mask, passes=10)


def srgb_to_linear(arr):
    return np.where(arr <= 0.04045, arr / 12.92, ((arr + 0.055) / 1.055) ** 2.4)


def save_and_encode_atlas(atlas):
    os.makedirs(os.path.dirname(ATLAS_PNG), exist_ok=True)
    img = bpy.data.images.new("pack_animals", ATLAS_SIZE, ATLAS_SIZE, alpha=False)
    linear = srgb_to_linear(np.clip(atlas, 0.0, 1.0))
    rgba = np.concatenate([linear, np.ones((ATLAS_SIZE, ATLAS_SIZE, 1), dtype=np.float32)], axis=2)
    img.pixels.foreach_set(rgba.ravel())
    img.filepath_raw = ATLAS_PNG
    img.file_format = "PNG"
    img.save()
    bpy.data.images.remove(img)
    print(f"wrote {ATLAS_PNG} ({os.path.getsize(ATLAS_PNG)} bytes)")

    os.makedirs(TEXTURES_DIR, exist_ok=True)
    for size in ATLAS_SIZES:
        out_ktx2 = os.path.join(TEXTURES_DIR, f"pack_animals-{size}.ktx2")
        subprocess.run([KTX2_ENCODER, "color-uastc", ATLAS_PNG, out_ktx2, str(size)], check=True)
        print(f"wrote {out_ktx2} ({os.path.getsize(out_ktx2)} bytes)")


def collapse_to_runtime_materials(roots):
    """Collapses all temporary `z_*` materials into `coat` (tinted) and `animal` (untinted)."""
    mat_coat = material("coat", "#FFFFFF", 0.75)
    mat_animal = material("animal", "#FFFFFF", 0.75)
    for root in roots:
        for obj in descendants(root):
            if obj.type != "MESH":
                continue
            old_mats = list(obj.data.materials)
            has_coat = any(m and m.name.removeprefix("z_") in COAT_ZONES for m in old_mats)
            has_animal = any(m and m.name.removeprefix("z_") not in COAT_ZONES for m in old_mats)
            remap = {}
            new_mats = []
            if has_animal:
                new_mats.append(mat_animal)
            if has_coat:
                new_mats.append(mat_coat)
            for idx, m in enumerate(old_mats):
                zname = m.name.removeprefix("z_") if m else "animal"
                target = mat_coat if zname in COAT_ZONES else mat_animal
                remap[idx] = new_mats.index(target)
            mapped = [remap[poly.material_index] for poly in obj.data.polygons]
            obj.data.materials.clear()
            for m in new_mats:
                obj.data.materials.append(m)
            for poly, m_idx in zip(obj.data.polygons, mapped):
                poly.material_index = m_idx


def render_previews(out_dir, models_dir):
    """Renders textured & tinted EEVEE turntables (front 3/4, side, rear) for the 5 rebuilt animals."""
    os.makedirs(out_dir, exist_ok=True)
    views = {"front": 35, "side": 90, "rear": 215}

    for species in ("dog", "cat", "fox", "pigeon", "horse"):
        bpy.ops.wm.read_factory_settings(use_empty=True)
        scene = bpy.context.scene
        scene.render.engine = "BLENDER_EEVEE"
        scene.render.resolution_x = 900
        scene.render.resolution_y = 600
        scene.view_settings.view_transform = "Standard"
        world = bpy.data.worlds.new("sky")
        world.use_nodes = True
        world.node_tree.nodes["Background"].inputs[0].default_value = (0.62, 0.82, 1.0, 1)
        world.node_tree.nodes["Background"].inputs[1].default_value = 0.85
        scene.world = world
        sun = bpy.data.objects.new("sun", bpy.data.lights.new("sun", "SUN"))
        sun.data.energy = 3.2
        sun.rotation_euler = (math.radians(40), math.radians(10), math.radians(35))
        scene.collection.objects.link(sun)
        bpy.ops.mesh.primitive_plane_add(size=60)
        camera = bpy.data.objects.new("camera", bpy.data.cameras.new("camera"))
        camera.data.lens = 50
        scene.collection.objects.link(camera)
        scene.camera = camera

        bpy.ops.import_scene.gltf(filepath=os.path.join(models_dir, "animals.glb"))
        img = bpy.data.images.load(ATLAS_PNG, check_existing=True)

        tops = [o for o in bpy.context.scene.objects if o.parent is None and o.type == "EMPTY"]
        shown = next(o for o in tops if o.name == species)
        for top in tops:
            for obj in [top] + list(top.children_recursive):
                obj.hide_render = top is not shown

        for mat in bpy.data.materials:
            mat.use_nodes = True
            bsdf = mat.node_tree.nodes["Principled BSDF"]
            tex = mat.node_tree.nodes.new("ShaderNodeTexImage")
            tex.image = img
            if mat.name.split(".")[0] == "coat" and species in PREVIEW_TINTS:
                mix = mat.node_tree.nodes.new("ShaderNodeMix")
                mix.data_type = "RGBA"
                mix.blend_type = "MULTIPLY"
                mix.inputs[0].default_value = 1.0
                c_srgb = hex_srgb(PREVIEW_TINTS[species]) / NEUTRAL
                lin = [c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4 for c in c_srgb]
                mix.inputs[7].default_value = (*lin, 1.0)
                mat.node_tree.links.new(tex.outputs["Color"], mix.inputs[6])
                mat.node_tree.links.new(mix.outputs[2], bsdf.inputs["Base Color"])
            else:
                mat.node_tree.links.new(tex.outputs["Color"], bsdf.inputs["Base Color"])

        objs = [shown] + list(shown.children_recursive)
        corners = [o.matrix_world @ Vector(c) for o in objs if o.type == "MESH" for c in o.bound_box]
        low = Vector(min(c[i] for c in corners) for i in range(3))
        high = Vector(max(c[i] for c in corners) for i in range(3))
        centre = (low + high) / 2
        size = (high - low).length

        for view, azimuth in views.items():
            angle = math.radians(azimuth)
            camera.location = centre + Vector((math.cos(angle) * size * 1.65, math.sin(angle) * size * 1.65, size * 0.28))
            camera.rotation_euler = (centre - camera.location).to_track_quat("-Z", "Y").to_euler()
            scene.render.filepath = os.path.join(out_dir, f"animals-{species}-{view}.png")
            bpy.ops.render.render(write_still=True)


def parse_args():
    argv = sys.argv[sys.argv.index("--") + 1 :] if "--" in sys.argv else []
    parser = argparse.ArgumentParser(prog="animals")
    parser.add_argument("out_dir", nargs="?", default="client/public/models")
    parser.add_argument("--renders", help="optional directory for textured EEVEE preview renders")
    return parser.parse_args(argv)


def build():
    args = parse_args()
    reset_scene()
    clear_materials()
    _zone_mats.clear()

    roots = [dog(), cat(), fox(), pigeon(), duck(), swan(), horse()]
    pack_species_uvs(roots)
    world_pos, world_nrm, zone_ids, part_ids, mask = bake_geometry_maps(roots)
    atlas = paint_atlas(world_pos, world_nrm, zone_ids, part_ids, mask)
    save_and_encode_atlas(atlas)

    collapse_to_runtime_materials(roots)
    bake_vertex_ao(roots)
    export(roots, "animals.glb", texcoords=True)

    if args.renders:
        render_previews(args.renders, os.path.abspath(args.out_dir))


if __name__ == "__main__":
    build()
