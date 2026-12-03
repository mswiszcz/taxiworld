"""Taxiworld city props: street furniture, trees, boats, a gull and clouds.

Run: Blender --background --factory-startup --python tools/art/city_props.py -- <out_dir> [--turntables <dir>]
Every prop is one joined, flat-shaded mesh named like its GLB, origin at ground centre
(boats at the waterline, the gull at its body centre), +X front, Z up.
"""

import itertools
import math
import os
import random
import sys

import bmesh
import bpy
from mathutils import Euler, Matrix, Vector

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

from citykit import (  # noqa: E402
    _object,
    box,
    cylinder,
    export,
    join,
    material,
    reset,
    sphere,
    turntable,
)

PALETTE = {
    "leaf": ("#4CBB4A", 0.85),
    "leaf_dark": ("#2E9E45", 0.85),
    "leaf_light": ("#7BD35A", 0.85),
    "trunk": ("#7A5233", 0.9),
    "red": ("#E2231A", 0.6),
    "pillar_red": ("#D21F1A", 0.55),
    "iron": ("#1E2124", 0.5),
    "gold": ("#E8B84A", 0.45),
    "wood": ("#A8703F", 0.85),
    "glass": ("#BFE6FF", 0.3),
    "pane": ("#CFE3EE", 0.3),
    "dark_glass": ("#24323F", 0.3),
    "stone": ("#CFC8BC", 0.9),
    "kerb": ("#9A9488", 0.9),
    "pink": ("#F29BB4", 0.8),
    "yellow": ("#FFD23F", 0.8),
    "lilac": ("#B9A7F2", 0.8),
    "orange": ("#FF8A00", 0.8),
    "white": ("#FFFFFF", 0.8),
    "cloud_shade": ("#DCE9F7", 0.9),
    "boat_white": ("#F5F7FA", 0.6),
    "river_blue": ("#1D7FD8", 0.6),
    "wing_grey": ("#C3CCD6", 0.8),
    "black": ("#1B1B1F", 0.7),
    "cone_orange": ("#FF6A00", 0.6),
    "hoarding": ("#5B2BC2", 0.8),
    "phone_glass": ("#8FA9BA", 0.3),
    "bench_wood": ("#C8742A", 0.7),
}


def M(role):
    if role == "glow":
        return material("glow", "#FFE7A0", 0.4, emission="#FFE7A0", strength=2.0)
    if role == "lamp_glow":
        return material("lamp_glow", "#FFC45A", 0.4, emission="#FFB23A", strength=2.0)
    color, roughness = PALETTE[role]
    return material(role, color, roughness)


def turn(obj, rot, pivot=(0, 0, 0)):
    p = Vector(pivot)
    obj.data.transform(Matrix.Translation(p) @ Euler(rot).to_matrix().to_4x4() @ Matrix.Translation(-p))
    return obj


def block(name, size, center, role, rot=(0, 0, 0)):
    obj = box(name, size, (center[0], center[1], center[2] - size[2] / 2), M(role))
    return turn(obj, rot, center)


def strut(name, start, end, radius, role, segments=4, end_radius=None):
    a, b = Vector(start), Vector(end)
    d = b - a
    obj = cylinder(name, radius, d.length, (0, 0, 0), M(role), segments=segments, top_radius=end_radius)
    obj.data.transform(Matrix.Translation(a) @ d.to_track_quat("Z", "Y").to_matrix().to_4x4())
    return obj


def outline_prism(name, outline, bottom, height, role):
    bm = bmesh.new()
    low = [bm.verts.new((x, y, bottom)) for x, y in outline]
    high = [bm.verts.new((x, y, bottom + height)) for x, y in outline]
    n = len(outline)
    bm.faces.new(list(reversed(low)))
    bm.faces.new(high)
    for j in range(n):
        k = (j + 1) % n
        bm.faces.new((low[j], low[k], high[k], high[j]))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    return _object(name, bm, M(role))


def prism(name, outline, plane, depth, role, offset=0.0):
    obj = outline_prism(name, outline, -depth / 2, depth, role)
    if plane == "XZ":
        turn(obj, (math.pi / 2, 0, 0))
        obj.data.transform(Matrix.Translation((0, offset, 0)))
    elif plane == "YZ":
        turn(obj, (math.pi / 2, 0, math.pi / 2))
        obj.data.transform(Matrix.Translation((offset, 0, 0)))
    else:
        obj.data.transform(Matrix.Translation((0, 0, offset)))
    return obj


def lump(name, at, radii, role, seed, subdivisions=2, jitter=0.12):
    rng = random.Random(seed)
    bm = bmesh.new()
    bmesh.ops.create_icosphere(bm, subdivisions=subdivisions, radius=1.0)
    for v in bm.verts:
        k = 1 + rng.uniform(-jitter, jitter)
        v.co = Vector((v.co.x * radii[0] * k + at[0], v.co.y * radii[1] * k + at[1], v.co.z * radii[2] * k + at[2]))
    return _object(name, bm, M(role))


def dome(name, radius, height, at, role, segments=12, rings=3):
    bm = bmesh.new()
    loops = []
    for i in range(rings):
        a = i / rings * math.pi / 2
        r, z = radius * math.cos(a), height * math.sin(a)
        loops.append([bm.verts.new((r * math.cos(2 * math.pi * j / segments), r * math.sin(2 * math.pi * j / segments), z)) for j in range(segments)])
    apex = bm.verts.new((0, 0, height))
    for low, high in itertools.pairwise(loops):
        for j in range(segments):
            k = (j + 1) % segments
            bm.faces.new((low[j], low[k], high[k], high[j]))
    for j in range(segments):
        bm.faces.new((loops[-1][j], loops[-1][(j + 1) % segments], apex))
    bm.faces.new(list(reversed(loops[0])))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bmesh.ops.translate(bm, vec=Vector(at), verts=bm.verts)
    return _object(name, bm, M(role))


def hull(name, outline, rings, bands, deck_role):
    roles = list(dict.fromkeys([*bands, deck_role]))
    bm = bmesh.new()
    loops = [[bm.verts.new((x * sx, y * sy, z)) for x, y in outline] for z, sx, sy in rings]
    n = len(outline)
    for i, (low, high) in enumerate(itertools.pairwise(loops)):
        for j in range(n):
            k = (j + 1) % n
            face = bm.faces.new((low[j], low[k], high[k], high[j]))
            face.material_index = roles.index(bands[i])
    bm.faces.new(list(reversed(loops[0]))).material_index = roles.index(bands[0])
    bm.faces.new(loops[-1]).material_index = roles.index(deck_role)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    obj = _object(name, bm, None)
    for role in roles:
        obj.data.materials.append(M(role))
    return obj


def paint_by_normal(obj, rule):
    mats = obj.data.materials
    for poly in obj.data.polygons:
        role = rule(poly.normal, mats[poly.material_index].name)
        if role is None:
            continue
        target = M(role)
        if target.name not in mats:
            mats.append(target)
        poly.material_index = mats.find(target.name)


def triangulate_ngons(obj):
    bm = bmesh.new()
    bm.from_mesh(obj.data)
    bmesh.ops.triangulate(bm, faces=[f for f in bm.faces if len(f.verts) > 4], quad_method="FIXED", ngon_method="EAR_CLIP")
    bm.to_mesh(obj.data)
    bm.free()


def canopy(lumps, seed):
    return [lump(f"lump{i}", at, radii, role, seed + i) for i, (at, radii, role) in enumerate(lumps)]


def sunlit(normal, current):
    return "leaf_light" if current == "leaf" and normal.z > 0.72 else None


def tree_round():
    parts = [
        cylinder("trunk", 0.34, 3.6, (0, 0, 0), M("trunk"), segments=6, top_radius=0.2),
        strut("fork_a", (0, 0, 2.6), (0.55, 0.75, 4.2), 0.16, "trunk", 6, 0.09),
        strut("fork_b", (0, 0, 2.8), (-0.7, -0.45, 4.3), 0.15, "trunk", 6, 0.08),
    ]
    parts += canopy(
        [
            ((0.1, 0.0, 4.75), (2.15, 2.1, 1.85), "leaf"),
            ((1.0, 1.25, 4.1), (1.6, 1.5, 1.4), "leaf_dark"),
            ((-1.15, -0.95, 4.25), (1.65, 1.6, 1.45), "leaf_dark"),
            ((0.85, -1.15, 5.45), (1.45, 1.4, 1.3), "leaf"),
            ((-0.55, 0.75, 5.95), (1.35, 1.35, 1.1), "leaf"),
        ],
        seed=11,
    )
    obj = join("tree_round", parts)
    paint_by_normal(obj, sunlit)
    return obj


def tree_tall():
    parts = [
        cylinder("trunk", 0.3, 5.2, (0, 0, 0), M("trunk"), segments=6, top_radius=0.16),
        strut("fork", (0, 0, 3.4), (0.5, -0.4, 4.6), 0.13, "trunk", 6, 0.07),
    ]
    parts += canopy(
        [
            ((0.0, 0.0, 4.5), (1.8, 1.75, 1.6), "leaf_dark"),
            ((0.4, -0.35, 6.0), (1.65, 1.6, 1.6), "leaf"),
            ((-0.75, 0.6, 5.6), (1.2, 1.15, 1.2), "leaf_dark"),
            ((-0.3, 0.35, 7.3), (1.4, 1.4, 1.4), "leaf_light"),
            ((0.25, -0.1, 8.6), (0.95, 0.95, 0.9), "leaf"),
        ],
        seed=23,
    )
    obj = join("tree_tall", parts)
    paint_by_normal(obj, sunlit)
    return obj


def tree_guard(radius, height, segments=8):
    parts = [block("pit", (1.15, 1.15, 0.04), (0, 0, 0.02), "iron")]
    side = 2 * radius * math.sin(math.pi / segments) + 0.04
    for z in (0.35, height):
        for i in range(segments):
            a = (i + 0.5) * 2 * math.pi / segments
            c = (radius * math.cos(math.pi / segments) * math.cos(a), radius * math.cos(math.pi / segments) * math.sin(a), z)
            parts.append(block(f"ring{z}_{i}", (0.04, side, 0.05), c, "iron", (0, 0, a)))
    for i in range(segments // 2):
        a = i * 4 * math.pi / segments
        parts.append(block(f"post{i}", (0.05, 0.05, height), (radius * math.cos(a), radius * math.sin(a), height / 2), "iron"))
    return parts


def tree_small():
    parts = [cylinder("trunk", 0.16, 2.8, (0, 0, 0), M("trunk"), segments=6, top_radius=0.1)]
    parts += tree_guard(0.42, 0.95)
    parts += canopy(
        [
            ((0.0, 0.0, 3.3), (1.2, 1.2, 1.05), "leaf"),
            ((0.45, 0.4, 2.95), (0.8, 0.8, 0.7), "leaf_dark"),
            ((-0.35, -0.3, 3.75), (0.8, 0.8, 0.75), "leaf"),
        ],
        seed=37,
    )
    obj = join("tree_small", parts)
    paint_by_normal(obj, sunlit)
    return obj


def fluted(name, z0, z1, outer, inner, lobes, role):
    points = []
    for i in range(lobes * 2):
        a = i * math.pi / lobes
        r = outer if i % 2 == 0 else inner
        points.append((r * math.cos(a), r * math.sin(a)))
    return outline_prism(name, points, z0, z1 - z0, role)


def lathe(name, profile, segments, top_role, phase=0.0):
    """Revolve `profile` [(radius, z, role)] about Z; each role paints the band up to the next ring."""
    outline = [(math.cos(phase + 2 * math.pi * i / segments), math.sin(phase + 2 * math.pi * i / segments)) for i in range(segments)]
    rings = [(z, r, r) for r, z, _ in profile]
    return hull(name, outline, rings, [role for _, _, role in profile[:-1]], top_role)


def rod(name, points, radius, role):
    return [strut(f"{name}{i}", a, b, radius, role) for i, (a, b) in enumerate(itertools.pairwise(points))]


def lamp_post():
    profile = [
        (0.36, 0.0, "iron"),
        (0.36, 0.08, "iron"),
        (0.31, 0.13, "iron"),
        (0.28, 0.32, "iron"),
        (0.17, 0.48, "iron"),
        (0.11, 0.62, "iron"),
        (0.135, 0.66, "iron"),
        (0.135, 0.72, "iron"),
        (0.085, 0.76, "iron"),
        (0.075, 1.5, "iron"),
        (0.095, 1.53, "iron"),
        (0.095, 1.58, "iron"),
        (0.07, 1.61, "iron"),
        (0.065, 3.15, "iron"),
        (0.1, 3.2, "iron"),
        (0.13, 3.34, "iron"),
        (0.08, 3.4, "iron"),
        (0.08, 3.5, "iron"),
    ]
    parts = [
        lathe("post", profile, 8, "iron", math.pi / 8),
        block("lantern_base", (0.42, 0.42, 0.06), (0, 0, 3.53), "iron"),
        box("glass", (0.36, 0.36, 0.56), (0, 0, 3.56), M("lamp_glow"), taper=1.35),
        block("lantern_ring", (0.56, 0.56, 0.06), (0, 0, 4.15), "iron"),
        box("cap", (0.58, 0.58, 0.24), (0, 0, 4.18), M("iron"), taper=0.3),
        cylinder("spire", 0.07, 0.26, (0, 0, 4.42), M("iron"), segments=4, top_radius=0.0),
        sphere("finial", 0.05, (0, 0, 4.46), M("iron"), subdivisions=1),
    ]
    for sx in (-1, 1):
        for sy in (-1, 1):
            parts.append(strut(f"edge{sx}{sy}", (0.18 * sx, 0.18 * sy, 3.56), (0.245 * sx, 0.245 * sy, 4.12), 0.022, "iron"))
    for i in range(4):
        a = math.pi / 4 + i * math.pi / 2
        out = Vector((math.cos(a), math.sin(a), 0))
        scroll = [Vector((0, 0, z)) + out * r for r, z in ((0.08, 3.22), (0.2, 3.3), (0.24, 3.42), (0.2, 3.5), (0.15, 3.45))]
        parts += rod(f"scroll{i}", scroll, 0.026, "iron")
    return join("lamp_post", parts)


def pane_quad(name, center, axis, sign, w, h, role):
    bm = bmesh.new()
    cx, cy, cz = center
    corners = [(-w / 2, -h / 2), (w / 2, -h / 2), (w / 2, h / 2), (-w / 2, h / 2)]
    if axis == "X":
        verts = [bm.verts.new((cx, cy + u * sign, cz + v)) for u, v in corners]
    else:
        verts = [bm.verts.new((cx - u * sign, cy, cz + v)) for u, v in corners]
    bm.faces.new(verts)
    return _object(name, bm, M(role))


def phone_box():
    w, face = 0.86, 0.431
    parts = [
        block("plinth", (1.0, 1.0, 0.1), (0, 0, 0.05), "pillar_red"),
        block("plinth_step", (0.94, 0.94, 0.06), (0, 0, 0.13), "pillar_red"),
        block("body", (w, w, 2.0), (0, 0, 1.16), "pillar_red"),
        block("cornice", (0.98, 0.98, 0.07), (0, 0, 2.195), "pillar_red"),
        block("cornice_step", (0.92, 0.92, 0.05), (0, 0, 2.255), "pillar_red"),
        prism("vault_x", vault(0.47, 0.2, base=2.28), "XZ", 0.94, "pillar_red"),
        prism("vault_y", vault(0.47, 0.2, base=2.28), "YZ", 0.94, "pillar_red"),
        cylinder("crown_base", 0.09, 0.06, (0, 0, 2.47), M("pillar_red"), segments=8),
        sphere("crown", 0.075, (0, 0, 2.57), M("pillar_red"), subdivisions=1, squash=0.8),
    ]
    for sx in (-1, 1):
        for sy in (-1, 1):
            parts += [
                block(f"post{sx}{sy}", (0.12, 0.12, 2.04), (0.44 * sx, 0.44 * sy, 1.18), "pillar_red"),
                block(f"post_cap{sx}{sy}", (0.15, 0.15, 0.08), (0.44 * sx, 0.44 * sy, 2.06), "pillar_red"),
                block(f"post_foot{sx}{sy}", (0.15, 0.15, 0.1), (0.44 * sx, 0.44 * sy, 0.21), "pillar_red"),
            ]
    for axis, sign in (("X", 1), ("X", -1), ("Y", 1), ("Y", -1)):

        def at(u, z, depth=0.0, axis=axis, sign=sign):
            d = (face + depth) * sign
            return (d, u, z) if axis == "X" else (u, d, z)

        size = (lambda t, u, h: (t, u, h)) if axis == "X" else (lambda t, u, h: (u, t, h))
        parts += [
            pane_quad(f"glass{axis}{sign}", at(0, 1.3, 0.002), axis, sign, 0.6, 1.24, "phone_glass"),
            pane_quad(f"sign{axis}{sign}", at(0, 2.05, 0.004), axis, sign, 0.6, 0.1, "glow"),
            block(f"panel{axis}{sign}", size(0.03, 0.6, 0.4), at(0, 0.44, 0.01), "pillar_red"),
        ]
        for i, u in enumerate((-0.31, -0.1, 0.1, 0.31)):
            width = 0.035 if abs(u) < 0.2 else 0.05
            parts.append(pane_quad(f"mullion{axis}{sign}{i}", at(u, 1.3, 0.006), axis, sign, width, 1.28, "pillar_red"))
        for i in range(7):
            parts.append(pane_quad(f"bar{axis}{sign}{i}", at(0, 0.68 + i * 0.207, 0.006), axis, sign, 0.62, 0.035, "pillar_red"))
        for i in range(3):
            parts.append(pane_quad(f"louvre{axis}{sign}{i}", at(0, 0.38 + i * 0.05, 0.027), axis, sign, 0.28, 0.018, "iron"))
    parts.append(block("handle", (0.03, 0.025, 0.16), (face + 0.03, -0.25, 1.28), "gold"))
    return join("phone_box", parts)


def vault(radius, height, steps=6, base=2.22):
    return [(radius * math.cos(math.pi * i / steps), base + height * math.sin(math.pi * i / steps)) for i in range(steps + 1)]


def post_box():
    profile = [
        (0.33, 0.0, "black"),
        (0.33, 0.05, "black"),
        (0.31, 0.08, "black"),
        (0.31, 0.3, "black"),
        (0.29, 0.33, "pillar_red"),
        (0.28, 0.36, "pillar_red"),
        (0.28, 1.12, "pillar_red"),
        (0.3, 1.14, "pillar_red"),
        (0.3, 1.2, "pillar_red"),
        (0.32, 1.22, "pillar_red"),
        (0.32, 1.27, "pillar_red"),
        (0.29, 1.27, "pillar_red"),
    ]
    parts = [
        lathe("pillar", profile, 12, "pillar_red", math.pi / 12),
        fluted("ribs", 1.27, 1.36, 0.315, 0.27, 12, "pillar_red"),
        cylinder("cap_rim", 0.33, 0.04, (0, 0, 1.36), M("pillar_red"), segments=12),
        dome("cap", 0.32, 0.2, (0, 0, 1.4), "pillar_red"),
        sphere("knob", 0.045, (0, 0, 1.6), M("pillar_red"), subdivisions=1),
        block("slot_frame", (0.06, 0.32, 0.1), (0.27, 0, 1.0), "pillar_red"),
        block("slot", (0.03, 0.26, 0.04), (0.295, 0, 1.0), "black"),
    ]
    for y in (-1, 1):
        parts.append(block(f"hinge{y}", (0.05, 0.03, 0.08), (0, 0.285 * y, 0.95), "black"))
    return join("post_box", parts)


def bench():
    parts = []
    for i, x in enumerate((0.24, 0.135, 0.03, -0.075, -0.18)):
        parts.append(block(f"seat{i}", (0.085, 1.82, 0.05), (x, 0, 0.45), "bench_wood"))
    for i in range(5):
        x, z = -0.27 - i * 0.026, 0.54 + i * 0.095
        parts.append(block(f"back{i}", (0.06, 1.82, 0.075), (x, 0, z), "bench_wood", (0, -0.27, 0)))
    for y in (-0.95, 0.95):
        parts += rod(f"front_leg{y}", [(0.31, y, 0.0), (0.24, y, 0.12), (0.22, y, 0.26), (0.27, y, 0.42)], 0.045, "iron")
        parts += rod(f"back_leg{y}", [(-0.3, y, 0.0), (-0.23, y, 0.14), (-0.22, y, 0.3), (-0.26, y, 0.45), (-0.4, y, 0.96)], 0.045, "iron")
        parts += rod(f"rail{y}", [(0.3, y, 0.41), (-0.27, y, 0.41)], 0.035, "iron")
        parts += rod(f"brace{y}", [(0.23, y, 0.16), (0.1, y, 0.25), (-0.1, y, 0.25), (-0.23, y, 0.16)], 0.025, "iron")
        arm = [(-0.33, y, 0.68), (-0.05, y, 0.72), (0.18, y, 0.7), (0.29, y, 0.64), (0.31, y, 0.56), (0.26, y, 0.51), (0.2, y, 0.55), (0.22, y, 0.61), (0.26, y, 0.6)]
        parts += rod(f"arm{y}", arm, 0.035, "iron")
        parts += [
            block(f"foot_f{y}", (0.12, 0.08, 0.03), (0.31, y, 0.015), "iron"),
            block(f"foot_b{y}", (0.12, 0.08, 0.03), (-0.3, y, 0.015), "iron"),
        ]
    parts.append(block("stretcher", (0.03, 1.9, 0.03), (0.0, 0, 0.27), "iron"))
    return join("bench", parts)


def bus_stop():
    parts = [
        block("back_glass", (0.03, 3.45, 1.95), (-0.65, 0, 1.25), "glass"),
        block("back_rail", (0.06, 3.5, 0.06), (-0.65, 0, 1.1), "iron"),
        block("back_sill", (0.06, 3.5, 0.06), (-0.65, 0, 0.27), "iron"),
        block("roof_band", (1.6, 3.85, 0.14), (-0.05, 0, 2.47), "red"),
        block("roof", (1.5, 3.75, 0.06), (-0.05, 0, 2.57), "white"),
        block("seat", (0.32, 2.0, 0.06), (-0.45, 0, 0.52), "wood"),
        block("seat_leg_a", (0.05, 0.05, 0.5), (-0.45, -0.8, 0.25), "iron"),
        block("seat_leg_b", (0.05, 0.05, 0.5), (-0.45, 0.8, 0.25), "iron"),
        cylinder("sign_pole", 0.05, 3.05, (0.55, 2.25, 0), M("iron"), segments=6),
        cylinder("sign_disc", 0.36, 0.08, (0.51, 2.25, 2.75), M("red"), segments=14, axis="X"),
        cylinder("sign_face", 0.27, 0.1, (0.505, 2.25, 2.75), M("white"), segments=14, axis="X"),
    ]
    for y in (-1.75, 1.75):
        parts += [
            block(f"side_glass{y}", (1.15, 0.03, 1.95), (-0.08, y, 1.25), "glass"),
            block(f"post_back{y}", (0.08, 0.08, 2.4), (-0.65, y, 1.2), "iron"),
            block(f"post_front{y}", (0.08, 0.08, 2.4), (0.55, y, 1.2), "iron"),
        ]
    return join("bus_stop", parts)


def planter():
    parts = [
        block("box", (0.9, 2.0, 0.48), (0, 0, 0.24), "stone"),
        block("rim", (1.0, 2.1, 0.08), (0, 0, 0.51), "kerb"),
        block("plinth", (0.96, 2.06, 0.06), (0, 0, 0.03), "kerb"),
    ]
    rng = random.Random(51)
    for i, y in enumerate((-0.72, -0.25, 0.22, 0.7)):
        parts.append(lump(f"leaves{i}", (rng.uniform(-0.08, 0.08), y, 0.62), (0.4, 0.36, 0.24), "leaf", 60 + i, subdivisions=1))
    colours = ["pink", "yellow", "red", "pink", "yellow", "red", "yellow", "pink", "red", "yellow", "pink", "red"]
    for i, role in enumerate(colours):
        y = -0.82 + i * 0.15
        x = 0.2 if i % 2 == 0 else -0.18
        parts.append(lump(f"flower{i}", (x + rng.uniform(-0.05, 0.05), y, 0.78 + rng.uniform(0, 0.06)), (0.16, 0.16, 0.12), role, 80 + i, subdivisions=1, jitter=0.15))
    return join("planter", parts)


def stall():
    parts = [
        block("base", (2.4, 1.1, 0.88), (0, 0, 0.44), "wood"),
        block("counter", (2.6, 1.3, 0.1), (0, 0, 0.93), "wood"),
    ]
    for sx in (-1, 1):
        for sy in (-1, 1):
            parts.append(block(f"pole{sx}{sy}", (0.07, 0.07, 1.06), (1.2 * sx, 0.58 * sy, 1.51), "wood"))
    for i, (x, role) in enumerate(zip((-0.9, -0.3, 0.3, 0.9), ("red", "orange", "leaf", "yellow"))):
        parts += [
            block(f"crate{i}", (0.54, 0.5, 0.2), (x, 0.12, 1.08), "wood", (0, 0, 0.04 * (i - 1.5))),
            block(f"fill{i}", (0.46, 0.42, 0.08), (x, 0.12, 1.2), role, (0, 0, 0.04 * (i - 1.5))),
            lump(f"pile{i}", (x, 0.12, 1.24), (0.22, 0.2, 0.16), role, 90 + i, subdivisions=1, jitter=0.2),
        ]
    stripes = 8
    width = 2.6 / stripes
    roof = [(-0.65, 2.0), (0.0, 2.32), (0.65, 2.0), (0.65, 2.07), (0.0, 2.4), (-0.65, 2.07)]
    for i in range(stripes):
        x = -1.3 + width * (i + 0.5)
        role = "red" if i % 2 == 0 else "white"
        parts.append(prism(f"stripe{i}", roof, "YZ", width, role, x))
        flap = [(x - width / 2, 2.07), (x - width / 2, 1.9), (x, 1.78), (x + width / 2, 1.9), (x + width / 2, 2.07)]
        for y in (-0.655, 0.655):
            parts.append(prism(f"valance{i}{y}", flap, "XZ", 0.03, role, y))
    return join("stall", parts)


def bin_():
    parts = [
        cylinder("base", 0.33, 0.06, (0, 0, 0), M("iron"), segments=12),
        cylinder("body", 0.29, 0.62, (0, 0, 0.06), M("iron"), segments=12, top_radius=0.32),
        cylinder("band", 0.335, 0.07, (0, 0, 0.5), M("gold"), segments=12),
        cylinder("rim", 0.35, 0.05, (0, 0, 0.68), M("iron"), segments=12),
        dome("lid", 0.33, 0.14, (0, 0, 0.73), "iron"),
        sphere("knob", 0.04, (0, 0, 0.865), M("gold"), subdivisions=1),
    ]
    return join("bin", parts)


def bollard():
    parts = [
        cylinder("foot", 0.14, 0.14, (0, 0, 0), M("iron"), segments=10, top_radius=0.11),
        cylinder("body", 0.11, 0.66, (0, 0, 0.14), M("iron"), segments=10, top_radius=0.1),
        cylinder("band", 0.118, 0.06, (0, 0, 0.64), M("gold"), segments=10),
        cylinder("collar", 0.13, 0.05, (0, 0, 0.8), M("iron"), segments=10),
        dome("crown", 0.12, 0.09, (0, 0, 0.85), "iron", segments=10),
        sphere("knob", 0.025, (0, 0, 0.93), M("gold"), subdivisions=1),
    ]
    return join("bollard", parts)


def striped_board(name, length, height, z, depth, stripes, offset=0):
    width = length / stripes
    return [
        block(f"{name}{i}", (depth, width, height), (0, -length / 2 + width * (i + 0.5), z), "red" if (i + offset) % 2 == 0 else "white")
        for i in range(stripes)
    ]


def road_barrier():
    parts = striped_board("top", 2.0, 0.26, 1.02, 0.05, 8) + striped_board("low", 2.0, 0.18, 0.5, 0.05, 8, 1)
    for y in (-0.82, 0.82):
        parts += [
            block(f"post{y}", (0.07, 0.07, 1.12), (0, y, 0.6), "white"),
            block(f"foot{y}", (0.7, 0.16, 0.12), (0, y, 0.06), "black"),
        ]
    parts += [
        cylinder("lamp_stem", 0.025, 0.12, (0, 0.82, 1.15), M("black"), segments=6),
        cylinder("lamp", 0.07, 0.1, (0, 0.82, 1.26), M("glow"), segments=8),
    ]
    return join("road_barrier", parts)


def traffic_cone():
    parts = [
        block("base", (0.46, 0.46, 0.05), (0, 0, 0.025), "black"),
        cylinder("lower", 0.17, 0.3, (0, 0, 0.05), M("cone_orange"), segments=10, top_radius=0.125),
        cylinder("band", 0.126, 0.14, (0, 0, 0.35), M("white"), segments=10, top_radius=0.095),
        cylinder("upper", 0.095, 0.24, (0, 0, 0.49), M("cone_orange"), segments=10, top_radius=0.03),
    ]
    return join("traffic_cone", parts)


def sign_text(body, size, at):
    curve = bpy.data.curves.new("text", type="FONT")
    curve.body = body
    curve.size = size
    curve.align_x = "CENTER"
    curve.align_y = "CENTER"
    curve.offset = size * 0.035
    curve.resolution_u = 2
    obj = bpy.data.objects.new("text", curve)
    bpy.context.scene.collection.objects.link(obj)
    bpy.ops.object.select_all(action="DESELECT")
    obj.select_set(True)
    bpy.context.view_layer.objects.active = obj
    bpy.ops.object.convert(target="MESH")
    obj = bpy.context.view_layer.objects.active
    obj.data.transform(Matrix.Rotation(math.pi / 2, 4, "X"))
    obj.data.transform(Matrix.Rotation(math.pi / 2, 4, "Z"))
    obj.data.transform(Matrix.Translation(at))
    obj.data.materials.clear()
    obj.data.materials.append(M("black"))
    return obj


def road_closed_sign():
    parts = [
        block("border", (0.04, 1.24, 0.84), (0, 0, 1.48), "red"),
        block("face", (0.03, 1.08, 0.68), (0.02, 0, 1.48), "white"),
        sign_text("ROAD\nCLOSED", 0.22, (0.04, 0, 1.48)),
    ]
    for y in (-0.5, 0.5):
        parts += [
            block(f"leg{y}", (0.06, 0.06, 1.06), (-0.04, y, 0.53), "iron"),
            block(f"foot{y}", (0.7, 0.12, 0.08), (-0.04, y, 0.04), "black"),
            lump(f"sandbag{y}", (0.18, y, 0.1), (0.2, 0.14, 0.09), "wood", 120 + int(y * 10), subdivisions=1, jitter=0.08),
        ]
    return join("road_closed_sign", parts)


def hoarding_panel():
    parts = [
        block("panel", (0.08, 2.4, 2.56), (0, 0, 0.98), "hoarding"),
        block("cap", (0.12, 2.42, 0.16), (0, 0, 2.34), "white"),
    ]
    parts += [
        block(f"hazard{i}", (0.1, 0.3, 0.24), (0, -1.05 + 0.3 * i, 0.2), "yellow" if i % 2 == 0 else "black")
        for i in range(8)
    ]
    parts += [
        block("post", (0.14, 0.14, 2.8), (-0.08, 1.2, 1.1), "iron"),
        block("brace", (0.6, 0.08, 0.08), (-0.38, 1.2, 0.04), "iron"),
    ]
    return join("hoarding_panel", parts)


def hull_outline(length, half_width, bow):
    stern, tip = -length / 2, length / 2
    side = [
        (stern, 0.75),
        (stern + 0.35, 1.0),
        (tip - bow, 1.0),
        (tip - bow * 0.55, 0.82),
        (tip - bow * 0.2, 0.45),
        (tip, 0.0),
    ]
    right = [(x, -y * half_width) for x, y in side]
    left = [(x, y * half_width) for x, y in reversed(side[:-1])]
    return right + left


def boat_tour():
    outline = hull_outline(22, 2.5, 5.5)
    parts = [
        hull(
            "hull",
            outline,
            [(-0.8, 0.9, 0.78), (0.25, 0.98, 0.95), (0.55, 0.99, 0.98), (0.85, 1.0, 1.0), (1.3, 1.0, 1.0)],
            ["red", "boat_white", "river_blue", "boat_white"],
            "boat_white",
        ),
        block("cabin_wall", (14.0, 3.9, 0.5), (-0.7, 0, 1.55), "boat_white"),
        block("windows", (13.9, 3.84, 0.95), (-0.7, 0, 2.27), "dark_glass"),
        block("cabin_roof", (14.5, 4.15, 0.14), (-0.7, 0, 2.81), "boat_white"),
        block("roof_glass", (11.5, 3.3, 0.1), (-1.6, 0, 2.92), "glass"),
        block("cabin_nose", (1.3, 3.0, 1.45), (6.8, 0, 2.02), "boat_white", (0, 0.35, 0)),
        block("wheelhouse", (2.2, 2.5, 0.85), (4.6, 0, 3.3), "boat_white"),
        block("wheel_windows", (2.24, 2.54, 0.38), (4.6, 0, 3.4), "dark_glass"),
        block("wheel_roof", (2.6, 2.9, 0.12), (4.6, 0, 3.78), "boat_white"),
    ]
    for i in range(8):
        parts.append(block(f"mullion{i}", (0.16, 3.92, 0.95), (-6.6 + i * 1.7, 0, 2.27), "boat_white"))
    for y in (-2.05, 2.05):
        parts.append(cylinder(f"buoy_a{y}", 0.26, 0.08, (-3.0, y - 0.04, 1.55), M("red"), segments=8, axis="Y"))
        parts.append(block(f"top_rail{y}", (10.5, 0.05, 0.05), (-1.5, y * 0.97, 3.45), "iron"))
        for i in range(6):
            parts.append(block(f"top_post{y}{i}", (0.05, 0.05, 0.55), (-6.6 + i * 2.1, y * 0.97, 3.15), "iron"))
        parts.append(block(f"aft_rail{y}", (3.3, 0.05, 0.05), (-9.2, y * 0.92, 2.1), "iron"))
        for i in range(3):
            parts.append(block(f"aft_post{y}{i}", (0.05, 0.05, 0.8), (-10.4 + i * 1.3, y * 0.92, 1.7), "iron"))
    parts.append(block("stern_rail", (0.05, 4.0, 0.05), (-10.85, 0, 2.1), "iron"))
    return join("boat_tour", parts)


def boat_small():
    outline = hull_outline(8, 1.45, 2.4)
    parts = [
        hull(
            "hull",
            outline,
            [(-0.6, 0.88, 0.72), (0.45, 0.98, 0.96), (0.75, 1.0, 1.0)],
            ["red", "white"],
            "wood",
        ),
        block("bulwark_l", (5.0, 0.08, 0.2), (-0.9, 1.4, 0.85), "white"),
        block("bulwark_r", (5.0, 0.08, 0.2), (-0.9, -1.4, 0.85), "white"),
        block("cabin", (2.4, 1.9, 1.0), (-0.2, 0, 1.25), "white"),
        block("cabin_windows", (2.44, 1.94, 0.38), (-0.2, 0, 1.42), "dark_glass"),
        block("cabin_roof", (2.7, 2.15, 0.1), (-0.2, 0, 1.8), "red"),
        block("wheelhouse", (1.3, 1.5, 0.75), (0.25, 0, 2.22), "white"),
        block("wheel_windows", (1.34, 1.54, 0.3), (0.25, 0, 2.3), "dark_glass"),
        block("wheel_roof", (1.6, 1.8, 0.1), (0.25, 0, 2.64), "red"),
        cylinder("funnel", 0.24, 0.6, (-0.95, 0, 1.85), M("red"), segments=8),
        cylinder("funnel_top", 0.25, 0.15, (-0.95, 0, 2.45), M("iron"), segments=8),
        strut("mast", (0.25, 0, 2.69), (0.25, 0, 3.4), 0.035, "white"),
        block("bow_fender", (0.3, 0.5, 0.35), (3.95, 0, 0.55), "iron"),
    ]
    for y in (-1.47, 1.47):
        for i, x in enumerate((-2.6, -1.0, 0.6, 2.0)):
            parts.append(cylinder(f"tyre{y}{i}", 0.17, 0.1, (x, y - 0.05, 0.45), M("iron"), segments=6, axis="Y"))
    return join("boat_small", parts)


def gull():
    span, rise = 0.66, 0.25
    tilt = math.atan2(rise, span)
    parts = [
        lump("body", (-0.04, 0, 0), (0.24, 0.1, 0.095), "white", 7, subdivisions=1, jitter=0.0),
        block("head", (0.12, 0.11, 0.11), (0.17, 0, 0.04), "white"),
        prism("beak", [(0.22, -0.025), (0.33, 0.0), (0.22, 0.025)], "XY", 0.03, "yellow", 0.03),
    ]
    for side in (-1, 1):
        root, mid = 0.04, 0.42
        inner = [(0.08, root), (-0.09, root), (-0.11, mid), (0.05, mid)]
        tip = [(0.05, mid), (-0.11, mid), (-0.06, root + span)]
        inner = [(x, y * side) for x, y in inner]
        tip = [(x, y * side) for x, y in tip]
        wing = prism(f"wing{side}", inner, "XY", 0.025, "wing_grey", 0.01)
        end = prism(f"tip{side}", tip, "XY", 0.025, "iron", 0.01)
        for part in (wing, end):
            turn(part, (tilt * side, 0, 0), (0, root * side, 0.01))
        parts += [wing, end]
    return join("gull", parts)


def cloud(name, lumps, seed):
    parts = [lump(f"puff{i}", at, radii, "white", seed + i, subdivisions=sub, jitter=0.05) for i, (at, radii, sub) in enumerate(lumps)]
    obj = join(name, parts)
    for v in obj.data.vertices:
        v.co.z = max(v.co.z, 0.0)
    obj.data.update()
    paint_by_normal(obj, lambda n, _: "cloud_shade" if n.z < -0.3 else None)
    return obj


def cloud_a():
    return cloud(
        "cloud_a",
        [
            ((0.0, 0.0, 2.6), (7.0, 6.5, 6.6), 2),
            ((-9.2, 0.5, 1.4), (5.6, 5.2, 5.0), 2),
            ((9.2, -0.4, 1.2), (5.8, 5.6, 5.2), 2),
            ((-3.8, -3.2, 0.6), (4.2, 3.8, 4.0), 2),
            ((4.2, 3.0, 0.8), (4.0, 3.8, 4.2), 1),
        ],
        101,
    )


def cloud_b():
    return cloud(
        "cloud_b",
        [
            ((-5.5, 0.0, 2.0), (6.6, 6.2, 6.4), 2),
            ((5.0, 0.5, 1.6), (6.4, 6.0, 6.0), 2),
            ((12.2, -0.4, 0.6), (3.6, 3.6, 3.4), 2),
            ((-12.5, 0.6, 0.6), (3.4, 3.4, 3.2), 1),
            ((0.0, -3.4, 0.6), (4.4, 3.6, 3.8), 1),
        ],
        202,
    )


def cloud_c():
    return cloud(
        "cloud_c",
        [
            ((0.0, 0.0, 3.0), (6.6, 6.4, 7.0), 2),
            ((-8.8, 0.0, 1.2), (6.0, 5.6, 5.0), 2),
            ((8.6, 0.6, 1.0), (6.2, 5.8, 5.4), 2),
            ((-3.5, -3.4, 0.6), (3.8, 3.4, 3.6), 1),
            ((4.0, 3.4, 0.6), (4.2, 3.4, 4.0), 1),
        ],
        303,
    )


MODELS = {
    "tree_round": (tree_round, (17, 6, 3.6)),
    "tree_tall": (tree_tall, (21, 7, 4.8)),
    "tree_small": (tree_small, (11, 4, 2.3)),
    "lamp_post": (lamp_post, (9, 4, 2.4)),
    "phone_box": (phone_box, (5.5, 2.4, 1.3)),
    "post_box": (post_box, (3.8, 1.7, 0.8)),
    "bench": (bench, (4.2, 2.0, 0.5)),
    "bus_stop": (bus_stop, (8.5, 3.6, 1.3)),
    "planter": (planter, (4.2, 2.3, 0.4)),
    "stall": (stall, (6.5, 3.2, 1.2)),
    "bin": (bin_, (2.6, 1.4, 0.45)),
    "bollard": (bollard, (2.4, 1.2, 0.5)),
    "road_barrier": (road_barrier, (4.0, 1.8, 0.6)),
    "traffic_cone": (traffic_cone, (2.0, 0.9, 0.4)),
    "road_closed_sign": (road_closed_sign, (4.0, 1.8, 1.0)),
    "hoarding_panel": (hoarding_panel, (6.0, 2.4, 1.2)),
    "boat_tour": (boat_tour, (34, 11, 1.2)),
    "boat_small": (boat_small, (13, 5, 0.9)),
    "gull": (gull, (2.0, 0.9, 0.0)),
    "cloud_a": (cloud_a, (60, 18, 4)),
    "cloud_b": (cloud_b, (60, 18, 4)),
    "cloud_c": (cloud_c, (60, 18, 4)),
}

SHEETS = {
    "street": ["lamp_post", "phone_box", "post_box", "bench", "bus_stop", "planter", "stall", "bin", "bollard"],
    "trees": ["tree_small", "tree_round", "tree_tall", "lamp_post", "phone_box", "bus_stop"],
    "water": ["gull", "boat_small", "boat_tour"],
    "closure": ["hoarding_panel", "road_barrier", "road_closed_sign", "traffic_cone"],
    "sky": ["cloud_a", "cloud_b", "cloud_c"],
}


def preview(path, view, frames, resolution):
    bpy.context.scene.view_settings.view_transform = "Standard"
    turntable(path, *view, frames=frames, resolution=resolution)


def contact_sheet(path, names):
    objects = [MODELS[name][0]() for name in names]
    widths = [max(o.dimensions.x, o.dimensions.y) for o in objects]
    gap = 0.25 * sum(widths) / len(widths)
    total = sum(widths) + gap * (len(widths) - 1)
    direction = Vector((-math.sin(math.radians(30)), math.cos(math.radians(30)), 0))
    cursor = -total / 2
    for obj, w in zip(objects, widths):
        obj.location = direction * (cursor + w / 2)
        cursor += w + gap
    tallest = max(o.dimensions.z for o in objects)
    distance = max(total * 1.55, tallest * 3)
    preview(path, (distance, distance * 0.28, tallest * 0.45), 1, 1400)


def main():
    args = sys.argv[sys.argv.index("--") + 1 :] if "--" in sys.argv else []
    renders = args[args.index("--turntables") + 1] if "--turntables" in args else None
    for name, (build, view) in MODELS.items():
        reset()
        triangulate_ngons(build())
        export(name)
        if renders:
            preview(os.path.join(renders, f"pr-{name}"), view, 2, 480)
    if renders:
        for sheet, names in SHEETS.items():
            reset()
            contact_sheet(os.path.join(renders, f"pr-sheet-{sheet}"), names)


main()
