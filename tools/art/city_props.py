"""Taxiworld city props: street furniture, trees, closures, boats and a gull.

Run: Blender --background --factory-startup --python tools/art/city_props.py -- <out_dir> [--turntables <dir>]
Every prop is one joined, flat-shaded mesh named like its GLB, origin at ground centre
(boats at the waterline, the gull at its body centre), +X front, Z up.

`MODELS` are exported as they are. `HIGH` are the detailed street props and trees: they are
only bake sources for the low-poly, atlas-textured GLBs that tools/art/prop_atlas.py writes.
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
from common import bake_vertex_ao  # noqa: E402

PALETTE = {
    "leaf": ("#4CBB4A", 0.85),
    "leaf_dark": ("#2E9E45", 0.85),
    "leaf_light": ("#9BE04F", 0.85),
    "leaf_under": ("#1F8A5A", 0.85),
    "autumn": ("#F2A21D", 0.85),
    "autumn_dark": ("#D4601C", 0.85),
    "autumn_light": ("#FFD84A", 0.85),
    "autumn_under": ("#A8431B", 0.85),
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
    "boat_white": ("#F5F7FA", 0.6),
    "river_blue": ("#1D7FD8", 0.6),
    "wing_grey": ("#C3CCD6", 0.8),
    "black": ("#1B1B1F", 0.7),
    "cone_orange": ("#FF6A00", 0.6),
    "hoarding": ("#5B2BC2", 0.8),
    "phone_glass": ("#8FA9BA", 0.3),
    "bench_wood": ("#C8742A", 0.7),
    "blossom": ("#F27FB5", 0.8),
    "blossom_light": ("#FFB3D5", 0.8),
    "blossom_dark": ("#D9468E", 0.8),
    "frame": ("#3A3D4A", 0.5),
    "shelter_roof": ("#7B3FD0", 0.5),
    "sandstone": ("#E8D2A4", 0.9),
    "sandstone_dark": ("#CDB386", 0.9),
    "cart_yellow": ("#FFC21A", 0.5),
    "cart_yellow_dark": ("#F2A90F", 0.5),
    "chrome": ("#C9CED6", 0.3),
    "bun": ("#E7A653", 0.8),
    "sausage": ("#B5452B", 0.7),
    "void": ("#08090B", 0.9),
    "banner": ("#1FB8B0", 0.8),
    "crate_wood": ("#C99A5B", 0.85),
    "crate_dark": ("#8A5E34", 0.85),
    "tomato": ("#E8412B", 0.8),
    "chalk": ("#2B3036", 0.9),
}


POSTER = {"poster_sky": "#FF6FB0", "poster_warm": "#FFB23A", "poster_tower": "#7B3FD0"}
SIGNAL = {"signal_red": "#FF3B2F", "signal_amber": "#FFB020", "signal_green": "#3CFF7A"}


def M(role):
    if role == "glow":
        return material("glow", "#FFE7A0", 0.4, emission="#FFE7A0", strength=2.0)
    if role in POSTER:
        return material(role, POSTER[role], 0.4, emission=POSTER[role], strength=1.2)
    if role in SIGNAL:
        return material(role, SIGNAL[role], 0.4, emission=SIGNAL[role], strength=1.6)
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


LIT = {"leaf": "leaf_light", "blossom": "blossom_light", "autumn": "autumn_light"}
UNDER = {"leaf": "leaf_under", "leaf_dark": "leaf_under", "blossom": "blossom_dark", "autumn": "autumn_under", "autumn_dark": "autumn_under"}


def two_tone(normal, current):
    """Lit tops take the light accent of their role, undersides the cool shade."""
    if normal.z > 0.72:
        return LIT.get(current)
    if normal.z < -0.3:
        return UNDER.get(current)
    return None


def leafy(clusters, seed):
    return [lump(f"cluster{i}", at, radii, role, seed + i, subdivisions=sub) for i, (at, radii, role, sub) in enumerate(clusters)]


def trunk(points, radii, flare):
    parts = [cylinder("flare", flare, 0.45, (*points[0][:2], 0), M("trunk"), segments=6, top_radius=radii[0])]
    for i, (a, b) in enumerate(itertools.pairwise(points)):
        parts.append(strut(f"trunk{i}", a, b, radii[i], "trunk", 6, radii[i + 1]))
    return parts


def broad_tree(name, light, dark, seed):
    parts = trunk([(0, 0, 0.3), (0.3, 0.05, 1.4), (-0.05, 0, 2.5), (0.05, 0.05, 3.4)], (0.4, 0.32, 0.26, 0.2), 0.66)
    parts += [
        strut("fork_a", (0, 0, 2.7), (1.0, 0.8, 4.0), 0.16, "trunk", 6, 0.08),
        strut("fork_b", (0, 0, 2.8), (-1.0, -0.6, 4.1), 0.15, "trunk", 6, 0.08),
    ]
    parts += leafy(
        [
            ((0.0, 0.0, 5.4), (2.1, 2.1, 1.6), light, 2),
            ((1.45, 1.1, 4.4), (1.4, 1.35, 1.2), dark, 2),
            ((-1.5, -1.05, 4.5), (1.4, 1.35, 1.2), dark, 2),
            ((1.25, -1.5, 4.9), (1.3, 1.25, 1.1), light, 2),
            ((-1.15, 1.5, 4.8), (1.3, 1.3, 1.1), light, 1),
            ((0.4, 1.9, 5.9), (1.0, 0.95, 0.85), light, 1),
            ((-0.5, -1.8, 5.9), (1.0, 0.95, 0.85), light, 1),
            ((0.0, 0.1, 3.9), (1.5, 1.5, 0.8), dark, 1),
        ],
        seed=seed,
    )
    obj = join(name, parts)
    paint_by_normal(obj, two_tone)
    return obj


def tree_round():
    return broad_tree("tree_round", "leaf", "leaf_dark", 11)


def tree_autumn():
    return broad_tree("tree_autumn", "autumn", "autumn_dark", 71)


def tree_tall():
    parts = trunk([(0, 0, 0.3), (0.05, 0, 2.8)], (0.22, 0.15), 0.34)
    column = [(2.6, 1.5, 1.0), (3.7, 2.1, 1.1), (4.9, 2.4, 1.2), (6.1, 2.3, 1.2), (7.3, 2.0, 1.1), (8.4, 1.5, 1.0), (9.3, 0.9, 0.8)]
    clusters = []
    for i, (z, r, h) in enumerate(column):
        a = i * 2.3
        clusters.append(((0.12 * math.cos(a), 0.12 * math.sin(a), z + h * 0.5), (r, r * 0.95, h), "leaf_dark" if i < 3 else "leaf", 2 if i % 2 == 0 else 1))
    for i, z in enumerate((3.2, 4.3, 5.4, 6.5, 7.6, 8.5)):
        a = 1.1 + i * 2.1
        r = 1.5 - 0.1 * i
        clusters.append(((r * math.cos(a), r * math.sin(a), z), (0.8, 0.8, 0.8), "leaf_dark" if i < 2 else "leaf", 1))
    parts += leafy(clusters, seed=23)
    obj = join("tree_tall", parts)
    paint_by_normal(obj, two_tone)
    return obj


def tree_small():
    parts = trunk([(0, 0, 0.3), (0.22, 0.05, 1.1), (-0.08, -0.05, 1.8), (0.08, 0, 2.4)], (0.32, 0.26, 0.2, 0.15), 0.52)
    tips = []
    for i in range(6):
        a = i * math.pi / 3 + 0.3
        reach = 1.7 if i % 2 == 0 else 1.4
        tip = (reach * math.cos(a), reach * math.sin(a), 2.9 + 0.15 * (i % 3))
        tips.append(tip)
        parts.append(strut(f"branch{i}", (0.05, 0, 2.0 + 0.08 * (i % 3)), tip, 0.09, "trunk", 5, 0.04))
    clusters = [((0.05, 0.0, 3.8), (1.5, 1.5, 0.95), "blossom", 2)]
    for i, (x, y, z) in enumerate(tips):
        clusters.append(((x, y, z + 0.2), (0.85, 0.85, 0.65), "blossom_dark" if i % 2 else "blossom", 1))
        clusters.append(((x * 0.55, y * 0.55, z + 0.75), (0.7, 0.7, 0.55), "blossom", 1))
    parts += leafy(clusters, seed=37)
    obj = join("tree_small", parts)
    paint_by_normal(obj, two_tone)
    return obj


def bush():
    parts = leafy(
        [
            ((0.0, 0.0, 0.5), (0.85, 0.8, 0.5), "leaf", 2),
            ((0.5, 0.35, 0.4), (0.55, 0.55, 0.38), "leaf_dark", 1),
            ((-0.5, -0.3, 0.42), (0.55, 0.5, 0.4), "leaf_dark", 1),
            ((0.1, -0.5, 0.35), (0.45, 0.45, 0.32), "leaf", 1),
            ((-0.2, 0.5, 0.5), (0.5, 0.45, 0.4), "leaf", 1),
        ],
        seed=81,
    )
    obj = join("bush", parts)
    paint_by_normal(obj, two_tone)
    return obj


def hedge():
    outline = [(-0.42, 0.0), (-0.46, 0.5), (-0.36, 0.95), (-0.15, 1.12), (0.15, 1.12), (0.36, 0.95), (0.46, 0.5), (0.42, 0.0)]
    body = prism("body", outline, "YZ", 2.0, "leaf_dark")
    parts = [body]
    for i in range(5):
        x = -0.8 + i * 0.4
        parts.append(lump(f"tuft{i}", (x, 0.0, 1.0), (0.32, 0.4, 0.2), "leaf", 90 + i, subdivisions=1))
    obj = join("hedge", parts)
    paint_by_normal(obj, two_tone)
    return obj


def flower_planter():
    w, d = 1.8, 0.62
    parts = [
        block("plinth", (w + 0.08, d + 0.08, 0.08), (0, 0, 0.04), "sandstone_dark"),
        block("box", (w, d, 0.5), (0, 0, 0.33), "sandstone"),
        block("rim", (w + 0.1, d + 0.1, 0.08), (0, 0, 0.62), "sandstone_dark"),
        block("soil", (w - 0.1, d - 0.1, 0.04), (0, 0, 0.66), "trunk"),
        lump("foliage", (0, 0, 0.78), (0.82, 0.26, 0.2), "leaf", 95, subdivisions=2, jitter=0.1),
        lump("foliage_a", (0.45, 0.05, 0.84), (0.34, 0.24, 0.2), "leaf_dark", 96, subdivisions=1),
        lump("foliage_b", (-0.45, -0.05, 0.84), (0.34, 0.24, 0.2), "leaf_dark", 97, subdivisions=1),
    ]
    rng = random.Random(53)
    roles = ["red", "white", "yellow", "pink", "red", "orange"]
    for i in range(18):
        x = -0.78 + 1.56 * ((i * 7) % 18) / 17
        y = 0.2 * math.sin(i * 2.1)
        z = 0.88 + 0.04 * ((i * 5) % 4)
        role = roles[i % len(roles)]
        parts.append(block(f"flower{i}", (0.17, 0.17, 0.05), (x, y, z), role, (rng.uniform(-0.3, 0.3), rng.uniform(-0.3, 0.3), rng.uniform(0, 1.5))))
        parts.append(block(f"heart{i}", (0.06, 0.06, 0.04), (x, y, z + 0.03), "yellow" if role != "yellow" else "orange"))
    obj = join("flower_planter", parts)
    paint_by_normal(obj, two_tone)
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
        lathe("pillar", profile, 10, "pillar_red", math.pi / 10),
        fluted("ribs", 1.27, 1.36, 0.315, 0.27, 12, "pillar_red"),
        cylinder("cap_rim", 0.33, 0.04, (0, 0, 1.36), M("pillar_red"), segments=12),
        dome("cap", 0.32, 0.2, (0, 0, 1.4), "pillar_red"),
        sphere("knob", 0.045, (0, 0, 1.6), M("pillar_red"), subdivisions=1),
        block("slot_frame", (0.06, 0.32, 0.1), (0.27, 0, 1.0), "pillar_red"),
        block("slot", (0.03, 0.26, 0.04), (0.295, 0, 1.0), "black"),
        block("plate", (0.03, 0.15, 0.09), (0.285, 0, 0.85), "white"),
        block("cipher", (0.03, 0.09, 0.07), (0.285, 0, 0.66), "gold"),
    ]
    for y in (-1, 1):
        parts.append(block(f"hinge{y}", (0.05, 0.03, 0.08), (0, 0.285 * y, 0.95), "black"))
    return join("post_box", parts)


def bench_slats():
    parts = [block(f"seat{i}", (0.085, 1.82, 0.05), (x, 0, 0.45), "bench_wood") for i, x in enumerate((0.24, 0.135, 0.03, -0.075, -0.18))]
    for i in range(5):
        x, z = -0.27 - i * 0.026, 0.54 + i * 0.095
        parts.append(block(f"back{i}", (0.06, 1.82, 0.075), (x, 0, z), "bench_wood", (0, -0.27, 0)))
    return parts


def bench():
    parts = bench_slats()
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
        prism("roof", canopy_arc(0.95, 0.26, 0.15), "XZ", 3.95, "shelter_roof"),
        block("fascia", (1.8, 3.9, 0.12), (-0.05, 0, 2.42), "frame"),
        block("bench", (0.36, 1.9, 0.06), (-0.42, 0.25, 0.5), "bench_wood"),
        block("poster", (0.04, 0.78, 1.55), (-0.66, -1.32, 1.28), "frame"),
    ]
    for y in (-0.45, 0.95):
        parts += [
            block(f"bench_leg{y}", (0.06, 0.06, 0.47), (-0.42, y, 0.235), "frame"),
            block(f"bench_foot{y}", (0.3, 0.08, 0.04), (-0.42, y, 0.02), "frame"),
        ]
    for i, (y0, y1) in enumerate(((-0.92, 0.42), (0.42, 1.85))):
        parts.append(block(f"back_glass{i}", (0.03, y1 - y0, 1.75), (-0.66, (y0 + y1) / 2, 1.3), "glass"))
    for y in (-1.85, -0.92, 0.42, 1.85):
        parts.append(block(f"mullion{y}", (0.06, 0.07, 2.25), (-0.66, y, 1.15), "frame"))
    for y in (-1.9, 1.9):
        parts += [
            block(f"side_glass{y}", (1.15, 0.03, 1.75), (-0.06, y, 1.3), "glass"),
            block(f"post_back{y}", (0.12, 0.12, 2.36), (-0.66, y, 1.18), "frame"),
            block(f"post_front{y}", (0.12, 0.12, 2.36), (0.56, y, 1.18), "frame"),
            block(f"foot_back{y}", (0.22, 0.22, 0.08), (-0.66, y, 0.04), "frame"),
            block(f"foot_front{y}", (0.22, 0.22, 0.08), (0.56, y, 0.04), "frame"),
            block(f"rail{y}", (1.2, 0.06, 0.06), (-0.05, y, 0.42), "frame"),
        ]
    art = [((-0.635, -1.32, 1.28), 0.7, 1.45, "poster_sky"), ((-0.632, -1.32, 0.88), 0.7, 0.65, "poster_warm")]
    for i, (at, w, h, role) in enumerate(art):
        parts.append(pane_quad(f"art{i}", at, "X", 1, w, h, role))
    for i, (y, h) in enumerate(((-1.55, 0.7), (-1.4, 1.05), (-1.25, 0.55), (-1.1, 0.85))):
        parts.append(pane_quad(f"tower{i}", (-0.628, y, 0.62 + h / 2), "X", 1, 0.12, h, "poster_tower"))
    return join("bus_stop", parts)


def canopy_arc(half, rise, thickness, steps=6):
    top = [(half * (2 * i / steps - 1), 2.48 + rise * math.sin(math.pi * i / steps)) for i in range(steps + 1)]
    bottom = [(x, z - thickness) for x, z in reversed(top)]
    return top + bottom


def planter():
    w = 1.3
    parts = [
        block("plinth", (w + 0.08, w + 0.08, 0.08), (0, 0, 0.04), "sandstone_dark"),
        block("box", (w, w, 0.6), (0, 0, 0.38), "sandstone"),
        block("rim", (w + 0.1, w + 0.1, 0.08), (0, 0, 0.72), "sandstone_dark"),
        block("soil", (w - 0.1, w - 0.1, 0.04), (0, 0, 0.77), "trunk"),
    ]
    for axis, sign in (("X", 1), ("X", -1), ("Y", 1), ("Y", -1)):
        d = (w / 2 + 0.01) * sign
        size = (0.03, w - 0.3, 0.34) if axis == "X" else (w - 0.3, 0.03, 0.34)
        inner = (0.03, w - 0.44, 0.22) if axis == "X" else (w - 0.44, 0.03, 0.22)
        at = (d, 0, 0.38) if axis == "X" else (0, d, 0.38)
        at_in = (d + 0.01 * sign, 0, 0.38) if axis == "X" else (0, d + 0.01 * sign, 0.38)
        parts += [block(f"frame{axis}{sign}", size, at, "sandstone_dark"), block(f"panel{axis}{sign}", inner, at_in, "sandstone")]
    parts += [
        lump("shrub", (0, 0, 0.8), (0.66, 0.66, 0.5), "leaf", 60, subdivisions=2, jitter=0.1),
        lump("shrub_a", (0.35, 0.3, 0.98), (0.35, 0.33, 0.28), "leaf_dark", 61, subdivisions=1),
        lump("shrub_b", (-0.32, -0.28, 0.98), (0.35, 0.33, 0.28), "leaf_dark", 62, subdivisions=1),
    ]
    rng = random.Random(51)
    for i in range(14):
        a = i * 2.4
        r = 0.15 + 0.5 * ((i * 7) % 10) / 10
        x, y = r * math.cos(a), r * math.sin(a)
        rise = math.sqrt(max(0.0, 1 - (r / 0.68) ** 2))
        z = 0.8 + 0.5 * rise
        tilt = math.acos(min(1.0, 0.25 + rise))
        role = "pink" if i % 3 else "yellow"
        parts.append(block(f"flower{i}", (0.19, 0.19, 0.05), (x, y, z), role, (-tilt * math.sin(a), tilt * math.cos(a), rng.uniform(0, 1.5))))
        parts.append(block(f"heart{i}", (0.07, 0.07, 0.04), (x * 1.02, y * 1.02, z + 0.03), "yellow" if role == "pink" else "orange"))
    obj = join("planter", parts)
    paint_by_normal(obj, two_tone)
    return obj


def stall():
    parts = [
        block("body", (0.78, 1.5, 0.5), (0, 0, 0.72), "cart_yellow"),
        block("lip", (0.86, 1.58, 0.06), (0, 0, 0.98), "cart_yellow_dark"),
        block("skirt", (0.82, 1.54, 0.06), (0, 0, 0.47), "cart_yellow_dark"),
        block("chassis", (0.6, 1.62, 0.05), (0, 0, 0.38), "iron"),
        block("handle_bar", (0.5, 0.04, 0.04), (0.62, 0.55, 0.92), "iron"),
        block("handle_bar_b", (0.5, 0.04, 0.04), (0.62, -0.55, 0.92), "iron"),
        block("handle", (0.04, 1.14, 0.04), (0.86, 0, 0.92), "iron"),
        block("stand", (0.04, 0.04, 0.4), (0.3, 0, 0.2), "iron"),
        cylinder("pole", 0.025, 1.3, (0, 0, 1.0), M("chrome"), segments=6),
        block("grill", (0.36, 0.42, 0.12), (-0.08, -0.45, 1.07), "chrome"),
        box("bun_case", (0.34, 0.4, 0.2), (-0.08, 0.45, 1.01), M("glass"), taper=0.8),
    ]
    for i, y in enumerate((0.36, 0.45, 0.54)):
        parts.append(lump(f"bun{i}", (-0.08, y, 1.06), (0.12, 0.05, 0.04), "bun", 140 + i, subdivisions=1, jitter=0.05))
    for i, (y, role) in enumerate(((-0.05, "red"), (0.07, "yellow"), (0.19, "red"))):
        parts.append(cylinder(f"bottle{i}", 0.04, 0.2, (0.1, y, 1.01), M(role), segments=6, top_radius=0.02))
    for y in (-0.84, 0.84):
        parts += [
            cylinder(f"tyre{y}", 0.33, 0.14, (0, y - 0.07, 0.33), M("black"), segments=14, axis="Y"),
            cylinder(f"hub{y}", 0.17, 0.16, (0, y - 0.08, 0.33), M("chrome"), segments=8, axis="Y"),
        ]
    parts += umbrella(0.72, 2.25, 16)
    parts += hot_dog(0.395)
    return join("stall", parts)


def umbrella(radius, top, segments):
    rings = ((0.0, top), (0.55 * radius, top - 0.1), (radius, top - 0.32))
    parts = []
    for role in ("red", "white"):
        bm = bmesh.new()
        apex = bm.verts.new((0, 0, top))
        for i in range(segments):
            if (i % 2 == 0) != (role == "red"):
                continue
            a0, a1 = 2 * math.pi * i / segments, 2 * math.pi * (i + 1) / segments
            mid_r, mid_z = rings[1]
            rim_r, rim_z = rings[2]
            m0 = bm.verts.new((mid_r * math.cos(a0), mid_r * math.sin(a0), mid_z))
            m1 = bm.verts.new((mid_r * math.cos(a1), mid_r * math.sin(a1), mid_z))
            p0 = bm.verts.new((rim_r * math.cos(a0), rim_r * math.sin(a0), rim_z))
            p1 = bm.verts.new((rim_r * math.cos(a1), rim_r * math.sin(a1), rim_z))
            mid = (a0 + a1) / 2
            tip = bm.verts.new((rim_r * 1.02 * math.cos(mid), rim_r * 1.02 * math.sin(mid), rim_z - 0.09))
            bm.faces.new((apex, m0, m1))
            bm.faces.new((m0, p0, p1, m1))
            bm.faces.new((p0, tip, p1))
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
        parts.append(_object(f"umbrella_{role}", bm, M(role)))
    parts.append(sphere("umbrella_cap", 0.05, (0, 0, top + 0.02), M("white"), subdivisions=1))
    return parts


def hot_dog(face):
    bun = [(0.36 * math.cos(2 * math.pi * i / 12), 0.69 + 0.11 * math.sin(2 * math.pi * i / 12)) for i in range(12)]
    sausage = [(0.42 * math.cos(2 * math.pi * i / 10), 0.74 + 0.055 * math.sin(2 * math.pi * i / 10)) for i in range(10)]
    parts = [
        block("picture", (0.02, 1.1, 0.4), (face, 0, 0.72), "cart_yellow_dark"),
        prism("bun_art", bun, "YZ", 0.02, "bun", face + 0.012),
        prism("sausage_art", sausage, "YZ", 0.02, "sausage", face + 0.022),
    ]
    for i in range(5):
        y = -0.28 + i * 0.14
        parts.append(block(f"mustard{i}", (0.01, 0.12, 0.025), (face + 0.032, y, 0.74), "yellow", (0.6 if i % 2 else -0.6, 0, 0)))
    for i in range(6):
        a = i * math.pi / 3
        parts.append(block(f"burst{i}", (0.01, 0.06, 0.02), (face + 0.012, 0.47 * math.cos(a), 0.74 + 0.16 * math.sin(a)), "red", (a, 0, 0)))
    return parts


def bin_():
    profile = [
        (0.31, 0.0, "iron"),
        (0.31, 0.05, "iron"),
        (0.29, 0.07, "iron"),
        (0.28, 0.1, "iron"),
        (0.28, 0.7, "iron"),
        (0.3, 0.71, "gold"),
        (0.3, 0.75, "iron"),
        (0.285, 0.76, "iron"),
        (0.285, 0.97, "iron"),
        (0.305, 0.98, "iron"),
        (0.305, 1.02, "iron"),
        (0.27, 1.02, "iron"),
    ]
    parts = [
        lathe("body", profile, 10, "iron", math.pi / 10),
        dome("lid", 0.27, 0.08, (0, 0, 1.02), "iron"),
        cylinder("knob", 0.05, 0.04, (0, 0, 1.09), M("iron"), segments=8),
    ]
    for i in range(12):
        a = (i + 0.5) * 2 * math.pi / 12
        parts.append(block(f"rib{i}", (0.03, 0.03, 0.56), (0.285 * math.cos(a), 0.285 * math.sin(a), 0.4), "iron", (0, 0, a)))
    for x in (1, -1):
        parts.append(curved_panel(f"slot{x}", 0.29, -0.55, 0.55, 0.8, 0.93, "void", flip=x < 0))
    return join("bin", parts)


def curved_panel(name, radius, a0, a1, z0, z1, role, steps=3, flip=False):
    bm = bmesh.new()
    turn_by = math.pi if flip else 0.0
    angles = [turn_by + a0 + (a1 - a0) * i / steps for i in range(steps + 1)]
    low = [bm.verts.new((radius * math.cos(a), radius * math.sin(a), z0)) for a in angles]
    high = [bm.verts.new((radius * math.cos(a), radius * math.sin(a), z1)) for a in angles]
    for i in range(steps):
        bm.faces.new((low[i], low[i + 1], high[i + 1], high[i]))
    return _object(name, bm, M(role))


def bollard():
    profile = [
        (0.21, 0.0, "iron"),
        (0.21, 0.05, "iron"),
        (0.18, 0.07, "iron"),
        (0.18, 0.1, "iron"),
        (0.14, 0.13, "iron"),
        (0.09, 0.68, "iron"),
        (0.1, 0.69, "gold"),
        (0.1, 0.72, "iron"),
        (0.12, 0.73, "iron"),
        (0.12, 0.85, "iron"),
        (0.13, 0.86, "iron"),
        (0.12, 0.89, "iron"),
        (0.1, 0.93, "iron"),
        (0.065, 0.955, "iron"),
        (0.025, 0.965, "iron"),
    ]
    parts = [
        lathe("body", profile, 10, "iron", math.pi / 10),
        cylinder("knob_stalk", 0.025, 0.04, (0, 0, 0.96), M("iron"), segments=6),
        sphere("knob", 0.042, (0, 0, 1.02), M("iron"), subdivisions=1),
    ]
    for i in range(4):
        a = i * math.pi / 2
        parts.append(cylinder(f"boss{i}", 0.022, 0.02, (0.12 * math.cos(a), 0.12 * math.sin(a), 0.79), M("gold"), segments=6, axis="X" if i % 2 == 0 else "Y"))
        parts.append(cylinder(f"bolt{i}", 0.018, 0.02, (0.17 * math.cos(a + math.pi / 4), 0.17 * math.sin(a + math.pi / 4), 0.07), M("gold"), segments=6))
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


def face_quad(name, corners, role):
    bm = bmesh.new()
    bm.faces.new([bm.verts.new(c) for c in corners])
    return _object(name, bm, M(role))


def disc(name, centre, radius, role, segments=6):
    """One flat polygon facing +X at `centre`, for a lens or a lit lamp."""
    bm = bmesh.new()
    cx, cy, cz = centre
    bm.faces.new([bm.verts.new((cx, cy + radius * math.cos(2 * math.pi * i / segments), cz + radius * math.sin(2 * math.pi * i / segments))) for i in range(segments)])
    return _object(name, bm, M(role))


SIGNAL_LENSES = {"signal_red": 3.18, "signal_amber": 2.92, "signal_green": 2.66}
SIGNAL_FACE = 0.304
LAMP_LIFT = 0.012


def signal_lamp(role, detailed=True):
    return [disc("lamp", (SIGNAL_FACE + LAMP_LIFT, 0, SIGNAL_LENSES[role]), 0.085, role)]


def traffic_light_parts(detailed=True):
    profile = [(0.09, 0.0, "iron"), (0.09, 0.3, "white"), (0.09, 0.6, "iron"), (0.09, 0.9, "white"), (0.09, 1.2, "iron"), (0.07, 2.45, "iron")]
    parts = [
        lathe("pole", profile, 5, "iron", math.pi / 5),
        block("board", (0.04, 0.46, 1.1), (0.0, 0, 2.92), "white"),
        block("head", (0.28, 0.3, 0.92), (0.16, 0, 2.92), "iron"),
        block("button", (0.12, 0.14, 0.22), (0.0, 0.14, 1.3), "iron"),
    ]
    for role, z in SIGNAL_LENSES.items():
        parts.append(disc(f"lens_{role}", (SIGNAL_FACE, 0, z), 0.085, "dark_glass"))
        parts.append(box(f"visor_{role}", (0.16, 0.2, 0.07), (SIGNAL_FACE - 0.02, 0, z + 0.1), M("iron"), taper=0.7))
    if detailed:
        parts.append(block("cap", (0.32, 0.34, 0.05), (0.16, 0, 3.4), "iron"))
        parts.append(block("button_face", (0.01, 0.1, 0.1), (0.065, 0.14, 1.3), "yellow"))
        parts += [block(f"bolt{i}", (0.02, 0.04, 0.04), (0.02, 0.17 * (1 if i else -1), 2.5 + 0.8 * (i // 2)), "chrome") for i in range(4)]
    return parts


def traffic_light():
    return join("traffic_light", traffic_light_parts())


def guard_rail_parts(detailed=True):
    parts = [
        block("post_a", (0.08, 0.08, 1.05), (-0.96, 0, 0.525), "iron"),
        block("post_b", (0.08, 0.08, 1.05), (0.96, 0, 0.525), "iron"),
        block("top", (2.0, 0.07, 0.07), (0, 0, 1.0), "white"),
        block("middle", (1.92, 0.05, 0.05), (0, 0, 0.62), "iron"),
        block("low", (1.92, 0.05, 0.05), (0, 0, 0.2), "iron"),
    ]
    if detailed:
        parts += [block(f"bar{i}", (0.03, 0.03, 0.86), (-0.6 + 0.4 * i, 0, 0.57), "iron") for i in range(4)]
    return parts


def guard_rail():
    return join("guard_rail", guard_rail_parts())


SIGN_LETTERING = (
    (-0.25, -0.03, 2.415, 2.465, "iron"),
    (0.0, 0.17, 2.415, 2.465, "iron"),
    (0.2, 0.27, 2.365, 2.395, "red"),
)
"""Plate lettering as (y0, y1, z0, z1, role) seen from the front: two word bars and a district tag, no real name."""


def street_sign_parts(detailed=True):
    parts = [
        box("pole", (0.06, 0.06, 2.3), (0, 0, 0), M("iron")),
        block("plate", (0.03, 0.66, 0.26), (0, 0, 2.43), "iron"),
        face_quad("front", [(0.016, -0.3, 2.34), (0.016, 0.3, 2.34), (0.016, 0.3, 2.52), (0.016, -0.3, 2.52)], "white"),
        face_quad("back", [(-0.016, 0.3, 2.34), (-0.016, -0.3, 2.34), (-0.016, -0.3, 2.52), (-0.016, 0.3, 2.52)], "white"),
    ]
    if detailed:
        parts.append(block("cap", (0.1, 0.1, 0.04), (0, 0, 2.32), "iron"))
        for side in (1, -1):
            x = 0.02 * side
            for i, (y0, y1, z0, z1, role) in enumerate(SIGN_LETTERING):
                quad = [(x, y0 * side, z0), (x, y1 * side, z0), (x, y1 * side, z1), (x, y0 * side, z1)]
                parts.append(face_quad(f"lettering{side}{i}", quad, role))
    return parts


def street_sign():
    return join("street_sign", street_sign_parts())


def banner_pole_parts(detailed=True):
    profile = [(0.17, 0.0, "iron"), (0.08, 0.3, "iron"), (0.075, 4.3, "iron")]
    parts = [
        lathe("pole", profile, 6, "iron", math.pi / 6),
        block("arm", (0.9, 0.05, 0.05), (0.45, 0, 4.1), "iron"),
        block("flag", (0.55, 0.03, 1.8), (0.5, 0, 3.1), "banner"),
        block("trim", (0.6, 0.04, 0.12), (0.5, 0, 2.2), "yellow"),
    ]
    if detailed:
        parts.append(block("cap", (0.14, 0.14, 0.06), (0, 0, 4.33), "iron"))
        parts.append(block("rail", (0.6, 0.04, 0.04), (0.5, 0, 4.0), "iron"))
    return parts


def banner_pole():
    return join("banner_pole", banner_pole_parts())


def bike_rack_parts(detailed=True):
    sides = 4 if detailed else 3
    parts = []
    for i, x in enumerate((-0.45, 0.45)):
        parts += [
            strut(f"leg_a{i}", (x, -0.4, 0.0), (x, -0.4, 0.78), 0.035, "chrome", sides),
            strut(f"leg_b{i}", (x, 0.4, 0.0), (x, 0.4, 0.78), 0.035, "chrome", sides),
            strut(f"bar{i}", (x, -0.43, 0.78), (x, 0.43, 0.78), 0.035, "chrome", sides),
        ]
    if detailed:
        parts += [block(f"foot{i}", (0.08, 0.9, 0.02), (x, 0, 0.01), "iron") for i, x in enumerate((-0.45, 0.45))]
    return parts


def bike_rack():
    return join("bike_rack", bike_rack_parts())


def cafe_chair(name, y, facing, detailed):
    """A bistro chair centred at `y`, its back on the far side from the table (`facing` = -1 for y > 0)."""
    back_y = y - facing * 0.19
    parts = [
        block(f"{name}_seat", (0.42, 0.42, 0.05), (0, y, 0.45), "bench_wood"),
        block(f"{name}_back", (0.42, 0.05, 0.4), (0, back_y, 0.7), "bench_wood"),
    ]
    if detailed:
        parts += [block(f"{name}_leg{sx}{sy}", (0.04, 0.04, 0.43), (0.18 * sx, y + 0.18 * sy, 0.215), "wood") for sx in (-1, 1) for sy in (-1, 1)]
        parts.append(block(f"{name}_rail", (0.36, 0.03, 0.05), (0, back_y, 0.56), "iron"))
    else:
        for sy in (-1, 1):
            side = [(-0.21, y + 0.18 * sy, 0.0), (0.21, y + 0.18 * sy, 0.0), (0.21, y + 0.18 * sy, 0.43), (-0.21, y + 0.18 * sy, 0.43)]
            parts += [face_quad(f"{name}_leg{sy}", side, "wood"), face_quad(f"{name}_leg_back{sy}", list(reversed(side)), "wood")]
    return parts


def cafe_set_parts(detailed=True):
    segments = 10 if detailed else 5
    parts = [
        cylinder("table_top", 0.4, 0.04, (0, 0, 0.7), M("white"), segments=segments),
        strut("pedestal", (0, 0, 0.04), (0, 0, 0.7), 0.035, "iron", 4 if detailed else 3),
    ]
    if detailed:
        parts.append(cylinder("table_base", 0.22, 0.04, (0, 0, 0), M("iron"), segments=10))
    else:
        parts.append(block("table_base", (0.3, 0.3, 0.04), (0, 0, 0.02), "iron"))
    parts += cafe_chair("chair_a", 0.62, -1, detailed) + cafe_chair("chair_b", -0.62, 1, detailed)
    return parts


def cafe_set():
    return join("cafe_set", cafe_set_parts())


def parasol_parts(detailed=True):
    segments = 8
    bm = bmesh.new()
    apex = bm.verts.new((0, 0, 2.62))
    under = bm.verts.new((0, 0, 2.5))
    mid = [bm.verts.new((0.6 * math.cos(2 * math.pi * i / segments), 0.6 * math.sin(2 * math.pi * i / segments), 2.5)) for i in range(segments)]
    rim = [bm.verts.new((1.2 * math.cos(2 * math.pi * i / segments), 1.2 * math.sin(2 * math.pi * i / segments), 2.1)) for i in range(segments)]
    for i in range(segments):
        k = (i + 1) % segments
        bm.faces.new((apex, mid[i], mid[k]))
        bm.faces.new((mid[i], rim[i], rim[k], mid[k]))
        bm.faces.new((under, rim[k], rim[i]))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    parts = [
        _object("canopy", bm, M("white")),
        strut("pole", (0, 0, 0.06), (0, 0, 2.55), 0.035, "iron", 4 if detailed else 3),
        block("base", (0.5, 0.5, 0.06), (0, 0, 0.03), "iron"),
    ]
    if detailed:
        parts.append(sphere("finial", 0.05, (0, 0, 2.66), M("iron"), subdivisions=1))
    return parts


def parasol():
    return join("parasol", parasol_parts())


def a_board_parts(detailed=True):
    height = 0.86

    def on_panel(side, z, lift):
        return (0.28 - 0.26 * z / height) * side + lift * side

    parts = []
    for side in (1, -1):
        corners = [(on_panel(side, 0.0, 0), -0.26, 0.0), (on_panel(side, 0.0, 0), 0.26, 0.0), (on_panel(side, height, 0), 0.26, height), (on_panel(side, height, 0), -0.26, height)]
        facing = corners if side > 0 else list(reversed(corners))
        parts += [face_quad(f"panel_{side}", facing, "wood"), face_quad(f"panel_back_{side}", list(reversed(facing)), "wood")]
        for name, half, z0, z1, lift, role in (("chalk", 0.21, 0.12, 0.74, 0.012, "chalk"), ("scrawl", 0.13, 0.36, 0.52, 0.02, "white")):
            quad = [(on_panel(side, z0, lift), -half, z0), (on_panel(side, z0, lift), half, z0), (on_panel(side, z1, lift), half, z1), (on_panel(side, z1, lift), -half, z1)]
            parts.append(face_quad(f"{name}_{side}", quad if side > 0 else list(reversed(quad)), role))
    if detailed:
        parts.append(block("hinge", (0.08, 0.5, 0.04), (0, 0, 0.84), "wood"))
    return parts


def a_board():
    return join("a_board", a_board_parts())


def crate(name, size, centre, role="crate_wood", rot=(0, 0, 0), detailed=True):
    parts = [block(name, size, centre, role, rot)]
    if detailed:
        for dz in (-0.08, 0.08):
            parts.append(block(f"{name}_slat{dz}", (size[0] + 0.02, size[1] + 0.02, 0.03), (centre[0], centre[1], centre[2] + dz), "crate_dark", rot))
    return parts


def crate_stack_parts(detailed=True):
    parts = []
    for i, y in enumerate((-0.32, 0.32)):
        parts += crate(f"crate{i}", (0.42, 0.6, 0.32), (0, y, 0.16), detailed=detailed)
    parts += crate("crate_top", (0.42, 0.6, 0.3), (0, 0.0, 0.47), rot=(0, 0, 0.2), detailed=detailed)
    for i, (y, role) in enumerate(((-0.32, "tomato"), (0.32, "orange"))):
        if detailed:
            parts.append(lump(f"produce{i}", (0, y, 0.36), (0.18, 0.26, 0.09), role, 160 + i, subdivisions=1, jitter=0.06))
        else:
            parts.append(box(f"produce{i}", (0.34, 0.5, 0.08), (0, y, 0.32), M(role), taper=0.7))
    return parts


def crate_stack():
    return join("crate_stack", crate_stack_parts())


def barrel_parts(detailed=True):
    if detailed:
        profile = [(0.27, 0.0, "wood"), (0.33, 0.14, "iron"), (0.34, 0.22, "wood"), (0.36, 0.42, "wood"), (0.355, 0.5, "iron"), (0.34, 0.62, "wood"), (0.33, 0.72, "iron"), (0.27, 0.85, "wood")]
    else:
        profile = [(0.27, 0.0, "wood"), (0.355, 0.34, "wood"), (0.355, 0.52, "wood"), (0.27, 0.85, "wood")]
    return [lathe("barrel", profile, 8, "crate_dark", math.pi / 8)]


def barrel():
    return join("barrel", barrel_parts())


def flower_cart_parts(detailed=True):
    parts = [
        block("bed", (0.8, 1.5, 0.3), (0, 0, 0.62), "cart_yellow"),
        block("lip", (0.88, 1.58, 0.05), (0, 0, 0.79), "cart_yellow_dark"),
        block("bed_floor", (0.7, 1.4, 0.04), (0, 0, 0.46), "cart_yellow_dark"),
        strut("handle_a", (-0.4, 0.55, 0.7), (-1.0, 0.55, 0.78), 0.025, "iron", 4 if detailed else 3),
        strut("handle_b", (-0.4, -0.55, 0.7), (-1.0, -0.55, 0.78), 0.025, "iron", 4 if detailed else 3),
        strut("prop_leg", (0.3, 0, 0.0), (0.3, 0, 0.47), 0.025, "iron", 4 if detailed else 3),
        block("greens", (0.7, 1.35, 0.06), (0, 0, 0.84), "leaf_dark"),
    ]
    for y in (-0.84, 0.84):
        parts.append(cylinder(f"tyre{y}", 0.33, 0.14, (0, y - 0.07, 0.33), M("black"), segments=10 if detailed else 6, axis="Y"))
    for i, (x, y, role) in enumerate(((0.18, -0.48, "red"), (-0.16, -0.16, "yellow"), (0.18, 0.16, "pink"), (-0.16, 0.48, "lilac"))):
        if detailed:
            parts.append(lump(f"bloom{i}", (x, y, 0.98), (0.2, 0.2, 0.17), role, 170 + i, subdivisions=1, jitter=0.1))
        else:
            parts.append(box(f"bloom{i}", (0.32, 0.3, 0.2), (x, y, 0.87), M(role), taper=0.5))
    parts.append(strut("pole", (-0.3, 0, 0.84), (-0.3, 0, 2.05), 0.03, "chrome", 4 if detailed else 3))
    parts.append(block("awning", (1.0, 1.7, 0.05), (-0.3, 0, 2.05), "orange"))
    return parts


def flower_cart():
    return join("flower_cart", flower_cart_parts())


HIGH = {
    "tree_round": tree_round,
    "tree_tall": tree_tall,
    "tree_small": tree_small,
    "tree_autumn": tree_autumn,
    "bush": bush,
    "hedge": hedge,
    "flower_planter": flower_planter,
    "lamp_post": lamp_post,
    "phone_box": phone_box,
    "post_box": post_box,
    "bench": bench,
    "bus_stop": bus_stop,
    "planter": planter,
    "stall": stall,
    "bin": bin_,
    "bollard": bollard,
    "traffic_light": traffic_light,
    "guard_rail": guard_rail,
    "street_sign": street_sign,
    "banner_pole": banner_pole,
    "bike_rack": bike_rack,
    "cafe_set": cafe_set,
    "parasol": parasol,
    "a_board": a_board,
    "crate_stack": crate_stack,
    "barrel": barrel,
    "flower_cart": flower_cart,
    **{role: (lambda role=role: join(role, signal_lamp(role))) for role in SIGNAL_LENSES},
}

MODELS = {
    "road_barrier": (road_barrier, (4.0, 1.8, 0.6)),
    "traffic_cone": (traffic_cone, (2.0, 0.9, 0.4)),
    "road_closed_sign": (road_closed_sign, (4.0, 1.8, 1.0)),
    "hoarding_panel": (hoarding_panel, (6.0, 2.4, 1.2)),
    "boat_tour": (boat_tour, (34, 11, 1.2)),
    "boat_small": (boat_small, (13, 5, 0.9)),
    "gull": (gull, (2.0, 0.9, 0.0)),
}

SHEETS = {
    "water": ["gull", "boat_small", "boat_tour"],
    "closure": ["hoarding_panel", "road_barrier", "road_closed_sign", "traffic_cone"],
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
        bake_vertex_ao([obj for obj in bpy.context.scene.objects if obj.parent is None])
        export(name)
        if renders:
            preview(os.path.join(renders, f"pr-{name}"), view, 2, 480)
    if renders:
        for sheet, names in SHEETS.items():
            reset()
            contact_sheet(os.path.join(renders, f"pr-sheet-{sheet}"), names)


if __name__ == "__main__":
    main()
