"""Taxiworld London landmarks: stylised low-poly hero props exported as GLBs.

Blender --background --factory-startup --python tools/art/landmarks.py -- <out_dir> [--turntables <dir>]
"""

import math
import os
import sys

import bmesh
import bpy
import numpy as np
from mathutils import Matrix, Vector

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

from citykit import _object as from_bmesh  # noqa: E402
from citykit import box, cylinder, export, join, material, polygon_prism, reset, sphere, triangles, turntable  # noqa: E402

TAU = math.tau

PALETTE = {
    "cream": "#F1DDB0",
    "sand": "#D9B77E",
    "portland": "#ECE6D6",
    "slate": "#3E4A5C",
    "gold": "#E8B84A",
    "bronze": "#6E5A3A",
    "dark_bronze": "#4A3F33",
    "glass_lancet": "#3B4A66",
    "glass_arched": "#3B4A66",
    "glass_sash": "#3B4A66",
    "white": "#F5F7FA",
    "light_glass": "#BFE6FF",
    "ink": "#262A36",
    "lead": "#8C9AA0",
    "granite": "#CFC6B4",
    "pale_granite": "#DCD3C0",
    "pink_granite": "#C9A78A",
    "glyph": "#9E7C62",
    "statue": "#5B6170",
    "deck": "#9AA3AE",
    "flag": "#E2231A",
}


def mat(key, roughness=0.8):
    return material(key, PALETTE[key], 0.4 if key == "gold" else roughness)


def T(x=0.0, y=0.0, z=0.0):
    return Matrix.Translation((x, y, z))


def R(angle, axis="Z"):
    return Matrix.Rotation(angle, 4, axis)


def place(objs, matrix):
    for obj in objs:
        obj.data.transform(matrix)
    return objs


def around(build, count=4, center=(0.0, 0.0), phase=0.0):
    cx, cy = center
    for i in range(count):
        place(build(i), T(cx, cy) @ R(phase + i * TAU / count) @ T(-cx, -cy))


def basis(direction, up):
    x = Vector(direction).normalized()
    up = Vector(up)
    if abs(x.dot(up.normalized())) > 0.99:
        up = Vector((1, 0, 0)) if abs(x.x) < 0.9 else Vector((0, 1, 0))
    y = up.cross(x).normalized()
    z = x.cross(y)
    return Matrix((x, y, z)).transposed().to_4x4()


def beam(name, a, b, size, mat_, up=(0, 0, 1)):
    """Box from point `a` to `b` with cross-section `size` (width, height)."""
    a, b = Vector(a), Vector(b)
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1.0)
    bmesh.ops.scale(bm, vec=((b - a).length, size[0], size[1]), verts=bm.verts)
    bm.transform(T(*((a + b) / 2)) @ basis(b - a, up))
    return from_bmesh(name, bm, mat_)


def strut(name, a, b, radius, mat_, top_radius=None, segments=8):
    a, b = Vector(a), Vector(b)
    bm = bmesh.new()
    bmesh.ops.create_cone(
        bm,
        cap_ends=True,
        segments=segments,
        radius1=radius,
        radius2=radius if top_radius is None else top_radius,
        depth=(b - a).length,
    )
    bmesh.ops.translate(bm, vec=(0, 0, (b - a).length / 2), verts=bm.verts)
    bm.transform(T(*a) @ basis(b - a, (1, 0, 0)) @ R(math.pi / 2, "Y"))
    return from_bmesh(name, bm, mat_)


def lathe(name, profile, mat_, segments=12, at=(0, 0, 0), phase=0.0, closed=False, notch=1.0, caps=True):
    """Revolve (radius, z) points around Z; radius 0 makes a pole, `notch` fluting, `caps` closes the open ends."""
    bm = bmesh.new()
    rings = []
    for radius, z in profile:
        if radius <= 0:
            rings.append([bm.verts.new((0, 0, z))])
            continue
        ring = []
        for i in range(segments):
            a = phase + i * TAU / segments
            r = radius * (notch if i % 2 else 1.0)
            ring.append(bm.verts.new((r * math.cos(a), r * math.sin(a), z)))
        rings.append(ring)
    pairs = list(zip(rings, rings[1:])) + ([(rings[-1], rings[0])] if closed else [])
    for lo, hi in pairs:
        for i in range(segments):
            j = (i + 1) % segments
            face = list(dict.fromkeys((lo[i % len(lo)], lo[j % len(lo)], hi[j % len(hi)], hi[i % len(hi)])))
            if len(face) >= 3:
                bm.faces.new(face)
    if caps and not closed:
        for ring in (rings[0], rings[-1]):
            if len(ring) > 2:
                bm.faces.new(ring)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.transform(T(*at))
    return from_bmesh(name, bm, mat_)


def pyramid(name, half, bottom, top, mat_, at=(0, 0)):
    return lathe(name, [(half * math.sqrt(2), bottom), (0, top)], mat_, 4, (at[0], at[1], 0), math.pi / 4)


def slab(name, points, depth, mat_, at=(0, 0, 0)):
    """Prism of a (y, z) outline extruded along +X by `depth`, offset by `at`.

    Thin slabs (depth <= 0.5) are wall inlays: their buried back face is left out."""
    bm = bmesh.new()
    back = [bm.verts.new((0, u, v)) for u, v in points]
    front = [bm.verts.new((depth, u, v)) for u, v in points]
    front_face = bm.faces.new(front)
    if depth > 0.5:
        bm.faces.new(back)
    for i in range(len(points)):
        j = (i + 1) % len(points)
        bm.faces.new((back[i], back[j], front[j], front[i]))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    if front_face.normal.x < 0:
        bmesh.ops.reverse_faces(bm, faces=bm.faces)
    bm.transform(T(*at))
    return from_bmesh(name, bm, mat_)


def arch(width, height, steps=1):
    """Pointed (equilateral) gothic arch outline, base centre at (0, 0)."""
    rise = min(0.866 * width, height * 0.6)
    squash = rise / (0.866 * width)
    spring = height - rise
    half = width / 2
    angles = [math.radians(60) * k / (steps + 1) for k in range(1, steps + 1)]
    right = [(-half + width * math.cos(a), spring + squash * width * math.sin(a)) for a in angles]
    left = [(-u, v) for u, v in reversed(right)]
    return [(-half, 0), (half, 0), (half, spring), *right, (0, height), *left, (-half, spring)]


def round_arch(width, height, steps=3):
    half = width / 2
    spring = height - half
    angles = [math.pi * k / (steps + 1) for k in range(steps + 2)]
    return [(-half, 0), (half, 0), *((half * math.cos(a), spring + half * math.sin(a)) for a in angles)]


def rect(width, height):
    return [(-width / 2, 0), (width / 2, 0), (width / 2, height), (-width / 2, height)]


def triangle(half, bottom, top):
    return [(-half, bottom), (half, bottom), (0, top)]


def column(x, y, z0, z1, stone, accent, radius=0.8, segments=8):
    return [
        box("col_plinth", (radius * 2.5, radius * 2.5, 0.4), (x, y, z0), stone),
        lathe(
            "col_shaft",
            [(radius * 1.2, z0 + 0.4), (radius, z0 + 0.9), (radius * 0.88, z1 - 0.9)],
            stone,
            segments,
            (x, y, 0),
        ),
        lathe("col_capital", [(radius * 0.9, z1 - 0.95), (radius * 1.4, z1 - 0.3), (0, z1 - 0.3)], accent, segments, (x, y, 0)),
        box("col_abacus", (radius * 2.7, radius * 2.7, 0.3), (x, y, z1 - 0.3), stone),
    ]


def portico(ys, half, stone, accent):
    """Steps, a row of columns at X -1 with returns at X -5, entablature to z 14, pediment to z 18."""
    for i in range(3):
        box("step", (11 - i, 2 * half + 2 - i * 0.6, 0.5), ((3 - i - 8) / 2, 0, i * 0.5), accent if i == 0 else stone)
    for y in ys:
        column(-1, y, 1.5, 12.7, stone, accent)
    for y in (ys[0], ys[-1]):
        column(-5, y, 1.5, 12.7, stone, accent)
    box("entablature", (7.4, 2 * half, 1.3), (-3.2, 0, 12.7), stone)
    box("frieze", (7.5, 2 * half + 0.1, 0.25), (-3.2, 0, 13.25), accent)
    box("cornice", (7.8, 2 * half + 0.6, 0.35), (-3.2, 0, 13.65), accent)
    slab("pediment", triangle(half + 0.3, 14, 18), 7.45, stone, (-7, 0, 0))
    slab("tympanum", triangle(half - 1.6, 14.35, 16.9), 0.1, accent, (0.45, 0, 0))
    for s in (-1, 1):
        beam("raking", (0.6, s * (half + 0.4), 13.95), (0.6, 0, 18.2), (0.5, 0.4), accent, up=(1, 0, 0))


def lion(x0, z0, body, mane):
    parts = [
        box("lion_body", (4.4, 2.6, 2.0), (x0 + 2.4, 0, z0), body),
        box("lion_haunch", (2.2, 3.0, 2.5), (x0 + 1.2, 0, z0), body, taper=0.85),
        box("lion_mane", (2.2, 3.3, 3.9), (x0 + 4.6, 0, z0), mane, taper=0.8),
        box("lion_head", (1.6, 2.0, 1.8), (x0 + 5.8, 0, z0 + 2.0), body),
        box("lion_muzzle", (0.9, 1.2, 0.9), (x0 + 6.7, 0, z0 + 2.1), body),
        box("lion_nose", (0.3, 0.6, 0.35), (x0 + 7.15, 0, z0 + 2.65), mane),
        beam("lion_tail", (x0 + 0.1, -1.1, z0 + 0.25), (x0 + 2.8, -1.7, z0 + 0.2), (0.4, 0.4), body),
    ]
    for s in (-1, 1):
        parts += [
            box("lion_ear", (0.45, 0.5, 0.5), (x0 + 5.5, s * 0.75, z0 + 3.6), mane),
            box("lion_paw", (2.7, 0.9, 0.8), (x0 + 5.8, s * 0.85, z0), body),
            box("lion_hindpaw", (1.6, 0.8, 0.6), (x0 + 2.2, s * 1.4, z0), body),
        ]
    return parts


def sphinx(x0, z0, body, head):
    parts = [
        box("sphinx_body", (3.2, 1.5, 1.3), (x0 + 1.7, 0, z0), body),
        box("sphinx_haunch", (1.6, 1.7, 1.6), (x0 + 0.8, 0, z0), body, taper=0.85),
        box("sphinx_chest", (1.3, 1.6, 2.2), (x0 + 3.4, 0, z0), body, taper=0.85),
        box("sphinx_nemes", (1.2, 1.7, 1.4), (x0 + 3.5, 0, z0 + 1.9), head, taper=0.55),
        box("sphinx_face", (0.8, 0.8, 0.9), (x0 + 3.9, 0, z0 + 2.1), body),
        beam("sphinx_tail", (x0 + 0.1, -0.7, z0 + 0.2), (x0 + 1.8, -0.95, z0 + 0.15), (0.25, 0.25), body),
    ]
    for s in (-1, 1):
        parts += [
            box("sphinx_paw", (1.8, 0.45, 0.45), (x0 + 4.4, s * 0.5, z0), body),
            box("sphinx_lappet", (0.5, 0.25, 1.1), (x0 + 3.7, s * 0.6, z0 + 1.2), head),
        ]
    return parts


def chamfered(half, cut):
    corner = [(half, -half + cut), (half, half - cut), (half - cut, half), (-half + cut, half)]
    return corner + [(-x, -y) for x, y in corner]


def elizabeth_tower():
    sand, cream, slate, gold, glass, ink = (mat(k) for k in ("sand", "cream", "slate", "gold", "glass_lancet", "ink"))
    face = material("clock_face", "#FFF6DC", 0.6, emission="#FFE9A8", strength=1.5)
    box("plinth", (15, 15, 2.5), (0, 0, 0), cream)
    box("shaft", (13.4, 13.4, 50), (0, 0, 2), sand)
    for z in (2.5, 9.9, 17.2, 24.5, 32.8, 40.8, 48.0):
        box("course", (14.6, 14.6, 0.6), (0, 0, z), cream)
    for sx in (-1, 1):
        for sy in (-1, 1):
            box("buttress", (1.4, 1.4, 49.5), (sx * 6.5, sy * 6.5, 2.5), sand)

    def shaft_side(_):
        parts = [box("rib", (0.6, 0.8, 48.5), (6.9, y, 3.1), cream) for y in (-4.5, -1.5, 1.5, 4.5)]
        for z, h in ((5.0, 9.5), (19.0, 11.0), (34.6, 12.5)):
            for y in (-3, 0, 3):
                parts.append(slab("window", arch(1.4, h), 0.2, glass, (6.65, y, z)))
        return parts

    around(shaft_side)
    box("corbel", (15.2, 15.2, 1.2), (0, 0, 50.8), cream, taper=1.05)
    box("clock_stage", (16, 16, 12), (0, 0, 52), sand)
    box("clock_cornice", (16.8, 16.8, 1.0), (0, 0, 63.6), cream)

    def clock_side(_):
        parts = [
            box("surround", (0.3, 9.8, 9.8), (8.15, 0, 53.1), gold),
            *place(
                [lathe("bezel", [(3.55, 0), (3.55, 0.8), (4.35, 0.8), (4.35, 0)], cream, 24, caps=False)],
                T(8.3, 0, 58) @ R(math.pi / 2, "Y"),
            ),
            cylinder("clock_face", 3.5, 0.3, (8.45, 0, 58), face, segments=24, axis="X"),
            cylinder("boss", 0.4, 0.4, (8.75, 0, 58), gold, segments=8, axis="X"),
        ]
        for k in range(12):
            a = k * TAU / 12
            width = 0.45 if k % 3 == 0 else 0.25
            inner = 2.55 if k % 3 == 0 else 2.85
            parts.append(
                beam(
                    "mark",
                    (8.8, inner * math.sin(a), 58 + inner * math.cos(a)),
                    (8.8, 3.3 * math.sin(a), 58 + 3.3 * math.cos(a)),
                    (width, 0.12),
                    ink,
                    up=(1, 0, 0),
                )
            )
        for length, angle, width, x in ((2.1, math.radians(305), 0.42, 8.85), (3.05, math.radians(60), 0.3, 8.97)):
            tip = (x, length * math.sin(angle), 58 + length * math.cos(angle))
            tail = (x, -0.5 * math.sin(angle), 58 - 0.5 * math.cos(angle))
            parts.append(beam("hand", tail, tip, (width, 0.12), ink, up=(1, 0, 0)))
        return parts

    around(clock_side)
    for sx in (-1, 1):
        for sy in (-1, 1):
            lathe("turret", [(0.85, 56), (0.85, 66.4)], sand, 8, (sx * 7.7, sy * 7.7, 0))
            lathe("turret_cap", [(1.0, 66.4), (0, 70.4)], gold, 8, (sx * 7.7, sy * 7.7, 0))
    polygon_prism("belfry", chamfered(7.8, 1.6), 64.6, 8.4, sand)

    def belfry_side(_):
        parts = []
        for y in (-3.7, 0, 3.7):
            parts.append(slab("belfry_frame", arch(3.1, 6.6), 0.45, gold, (7.75, y, 65.5)))
            parts.append(slab("belfry_opening", arch(1.9, 5.6), 0.4, ink, (7.85, y, 65.9)))
            parts.append(beam("belfry_mullion", (8.4, y, 65.9), (8.4, y, 71.2), (0.45, 0.3), gold, up=(1, 0, 0)))
        parts.append(box("lucarne", (1.6, 2.2, 2.4), (5.8, 0, 76.4), cream))
        parts.append(slab("lucarne_glass", rect(1.2, 1.6), 0.1, ink, (6.6, 0, 76.8)))
        parts.append(slab("lucarne_gable", triangle(1.25, 0, 1.4), 1.8, gold, (4.9, 0, 78.8)))
        for y in (-3.4, 3.4):
            parts.append(lathe("spikelet", [(0.35, 73.7), (0, 76.9)], gold, 4, (7.4, y, 0)))
        return parts

    around(belfry_side)
    polygon_prism("belfry_band", chamfered(8.1, 1.6), 73.0, 0.7, gold)
    box("roof", (14.4, 14.4, 16.4), (0, 0, 73.7), slate, taper=0.158)
    for sx in (-1, 1):
        for sy in (-1, 1):
            lathe("pinnacle", [(0.6, 73.7), (0.6, 77.7)], cream, 8, (sx * 6.8, sy * 6.8, 0))
            lathe("pinnacle_cap", [(0.75, 77.7), (0, 82.1)], gold, 8, (sx * 6.8, sy * 6.8, 0))
    box("lantern", (2.4, 2.4, 2.4), (0, 0, 89.6), gold)
    around(lambda _: [slab("lantern_light", arch(0.8, 1.5), 0.1, ink, (1.2, 0, 90.1))])
    lathe("spire", [(1.0, 92), (0, 95.3)], gold, 8)
    beam("finial", (0, 0, 95), (0, 0, 96), (0.2, 0.2), gold)


def london_eye():
    white, glass, deck = mat("white", 0.5), mat("light_glass", 0.2), mat("deck")
    radius, inner, nodes = 60.0, 56.5, 32

    def rim(r, k, x, n):
        a = k * TAU / n
        return (x, r * math.sin(a), r * math.cos(a))

    wheel = []
    for x in (-1.4, 1.4):
        wheel += [beam("rim", rim(radius, k, x, 48), rim(radius, k + 1, x, 48), (2.0, 2.0), white, (1, 0, 0)) for k in range(48)]
    wheel += [beam("rim_inner", rim(inner, k, 0, nodes), rim(inner, k + 1, 0, nodes), (1.35, 1.35), white, (1, 0, 0)) for k in range(nodes)]
    for k in range(nodes):
        node = rim(inner, k, 0, nodes)
        for x in (-1.4, 1.4):
            wheel.append(beam("rim_brace", node, rim(radius, k, x, nodes), (0.9, 0.9), white, (1, 0, 0)))
        wheel.append(beam("spoke", rim(7.2, k, 4.0 if k % 2 else -4.0, nodes), node, (0.7, 0.7), white, (1, 0, 0)))
    wheel += place(
        [
            lathe("hub", [(4.4, -5.0), (6.4, -3.4), (6.4, 3.4), (4.4, 5.0)], white, 12),
            lathe("hub_flange", [(8.4, -4.6), (8.4, -3.6)], white, 16),
            lathe("hub_flange", [(8.4, 3.6), (8.4, 4.6)], white, 16),
        ],
        R(math.pi / 2, "Y"),
    )
    wheel_obj = join("eye_wheel", wheel)
    wheel_obj.location = (0, 0, 69)

    frame = place(
        [lathe("axle", [(1.6, -9.0), (1.6, 3.2), (0.9, 3.9)], white, 12), box("spindle", (3.2, 5.0, 5.0), (-9.2, 0, -2.5), white)],
        T(0, 0, 69) @ R(math.pi / 2, "Y"),
    )
    legs = {}
    for s in (-1, 1):
        top, foot = Vector((-9.5, s * 2.2, 68.5)), Vector((-24, s * 18, 1.2))
        legs[s] = (foot, top)
        frame.append(strut("leg", foot, top, 1.5, white, top_radius=0.9, segments=8))
        frame.append(box("footing", (4.0, 4.0, 1.6), (-24, s * 18, 0), deck))
    for t in (0.3, 0.62):
        a = legs[-1][0].lerp(legs[-1][1], t)
        b = legs[1][0].lerp(legs[1][1], t)
        frame.append(beam("leg_tie", a, b, (0.8, 0.8), white))
    frame += [
        box("platform", (12, 30, 1.2), (2, 0, 0), deck),
        box("platform_edge", (0.3, 30, 1.0), (7.85, 0, 1.2), white),
        box("platform_canopy", (5, 22, 0.5), (5.5, 0, 4.5), white),
    ]
    for y in (-10, 0, 10):
        frame.append(box("canopy_post", (0.4, 0.4, 3.3), (7.5, y, 1.2), white))
    join("eye_frame", frame)

    capsule = place(
        [
            lathe("pod_glass", [(1.2, -3.0), (1.7, -1.6), (1.75, 0), (1.7, 1.6), (1.2, 3.0)], glass, 10),
            lathe("pod_end", [(1.25, 2.9), (0.85, 3.65), (0, 4.0)], white, 10),
            lathe("pod_end", [(0, -4.0), (0.85, -3.65), (1.25, -2.9)], white, 10),
        ],
        T(0, 0, -2.6) @ R(math.pi / 2, "Y"),
    )
    capsule += [
        box("pod_mount", (1.6, 1.0, 0.95), (0, 0, -0.95), white),
        box("pod_keel", (5.6, 1.4, 0.35), (0, 0, -4.5), white),
    ]
    join("eye_capsule", capsule)


def nelsons_column():
    granite, pale = mat("granite"), mat("pale_granite")
    bronze, dark, statue = mat("bronze", 0.55), mat("dark_bronze", 0.6), mat("statue")
    for size, z in ((29, 0), (27, 0.4), (25, 0.8)):
        box("step", (size, size, 0.4), (0, 0, z), granite)
    box("pedestal_base", (10.6, 10.6, 1.4), (0, 0, 1.2), granite)
    box("pedestal", (9, 9, 8.2), (0, 0, 2.6), pale)
    box("pedestal_cornice", (10, 10, 1.2), (0, 0, 10.8), granite)

    def side(_):
        parts = [
            box("relief", (0.3, 6, 2.8), (4.6, 0, 7.6), bronze),
            box("lion_plinth", (8, 4.4, 2.2), (8.5, 0, 1.2), granite),
            box("lion_plinth_cap", (8.3, 4.7, 0.3), (8.5, 0, 3.1), pale),
        ]
        parts += [box("relief_figure", (0.2, 0.9, 1.9), (4.8, y, 7.9), dark) for y in (-2.0, -0.6, 0.8, 2.2)]
        return parts + lion(5.4, 3.4, dark, bronze)

    around(side)
    box("column_plinth", (5, 5, 0.8), (0, 0, 12), pale)
    lathe("column_base", [(2.1, 12.8), (2.1, 13.4), (1.75, 13.9), (0, 13.9)], pale, 12)
    lathe("column_shaft", [(1.7, 13.9), (1.45, 45.2)], pale, 24, notch=0.88)
    lathe("capital", [(1.4, 45.1), (1.6, 45.6), (2.4, 47.4), (0, 47.4)], bronze, 12)
    for sx in (-1, 1):
        for sy in (-1, 1):
            box("volute", (0.9, 0.9, 0.9), (sx * 1.85, sy * 1.85, 46.5), bronze)
    box("abacus", (4.6, 4.6, 0.7), (0, 0, 47.4), bronze)
    lathe("statue_drum", [(1.1, 48.1), (1.1, 49.3)], pale, 10)
    box("legs", (0.7, 0.9, 1.0), (0, 0, 49.3), statue)
    box("coat", (1.1, 1.2, 1.4), (0, 0, 50.0), statue, taper=0.75)
    box("coat_tail", (0.5, 1.1, 0.9), (-0.35, 0, 49.6), statue)
    box("head", (0.55, 0.55, 0.5), (0, 0, 51.35), statue)
    box("hat", (0.6, 1.4, 0.32), (0, 0, 51.68), statue, taper=0.55)
    beam("sword", (0.2, 0.7, 50.9), (0.5, 0.85, 49.4), (0.18, 0.18), statue)


def fountain():
    stone = mat("portland", roughness=0.78)
    granite = mat("granite", roughness=0.85)
    bronze = mat("bronze", roughness=0.45)
    dark_bronze = mat("dark_bronze", roughness=0.5)
    spray = material("spray", "#7AD8EE", 0.15, emission="#9EE8FA", strength=0.42)

    def water_tube(tag, pts, r0, r1, mat_, segs=8):
        bm = bmesh.new()
        uv_layer = bm.loops.layers.uv.verify()
        vecs = [Vector(p) for p in pts]
        n_pts = len(vecs)
        arcs = [0.0]
        for i in range(1, n_pts):
            arcs.append(arcs[-1] + (vecs[i] - vecs[i - 1]).length)

        t0 = (vecs[1] - vecs[0]).normalized()
        ref = Vector((0.0, 0.0, 1.0)) if abs(t0.z) < 0.92 else Vector((1.0, 0.0, 0.0))
        u_axis = t0.cross(ref).normalized()
        rings = []
        for i, p in enumerate(vecs):
            if i == 0:
                t = (vecs[1] - vecs[0]).normalized()
            elif i == n_pts - 1:
                t = (vecs[-1] - vecs[-2]).normalized()
            else:
                t = (vecs[i + 1] - vecs[i - 1]).normalized()
            u_ortho = u_axis - t * u_axis.dot(t)
            if u_ortho.length > 1e-6:
                u_axis = u_ortho.normalized()
            v_axis = t.cross(u_axis).normalized()
            r = r0 + (r1 - r0) * (i / max(1, n_pts - 1))
            ring = []
            for j in range(segs):
                a = j * TAU / segs
                ring.append(bm.verts.new(p + (u_axis * math.cos(a) + v_axis * math.sin(a)) * r))
            rings.append(ring)

        for i in range(n_pts - 1):
            lo, hi = rings[i], rings[i + 1]
            v0, v1 = arcs[i], arcs[i + 1]
            for j in range(segs):
                jn = (j + 1) % segs
                u0, u1 = j / segs, (j + 1) / segs
                f = bm.faces.new((lo[j], lo[jn], hi[jn], hi[j]))
                f.smooth = True
                for lp, uv in zip(f.loops, ((u0, v0), (u1, v0), (u1, v1), (u0, v1))):
                    lp[uv_layer].uv = uv

        bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
        obj = from_bmesh(tag, bm, mat_)
        for poly in obj.data.polygons:
            poly.use_smooth = True
        return obj

    def water_disc(tag, radius, z, mat_, segs=24, at=(0.0, 0.0), r_inner=0.0):
        bm = bmesh.new()
        uv_layer = bm.loops.layers.uv.verify()
        cx, cy = at
        if r_inner <= 0.0:
            hub = bm.verts.new((cx, cy, z))
            rim = [
                bm.verts.new((cx + radius * math.cos(j * TAU / segs), cy + radius * math.sin(j * TAU / segs), z))
                for j in range(segs)
            ]
            for j in range(segs):
                jn = (j + 1) % segs
                u0, u1 = j / segs, (j + 1) / segs
                f = bm.faces.new((hub, rim[j], rim[jn]))
                f.smooth = True
                for lp, uv in zip(f.loops, (((u0 + u1) * 0.5, 0.0), (u0, radius), (u1, radius))):
                    lp[uv_layer].uv = uv
        else:
            inner = [
                bm.verts.new((cx + r_inner * math.cos(j * TAU / segs), cy + r_inner * math.sin(j * TAU / segs), z))
                for j in range(segs)
            ]
            outer = [
                bm.verts.new((cx + radius * math.cos(j * TAU / segs), cy + radius * math.sin(j * TAU / segs), z))
                for j in range(segs)
            ]
            for j in range(segs):
                jn = (j + 1) % segs
                u0, u1 = j / segs, (j + 1) / segs
                f = bm.faces.new((inner[j], outer[j], outer[jn], inner[jn]))
                f.smooth = True
                for lp, uv in zip(
                    f.loops,
                    ((u0, 0.0), (u0, radius - r_inner), (u1, radius - r_inner), (u1, 0.0)),
                ):
                    lp[uv_layer].uv = uv
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
        obj = from_bmesh(tag, bm, mat_)
        for poly in obj.data.polygons:
            poly.use_smooth = True
        return obj

    def parabolic_pts(a, r0, z0, r1, z1, apex, steps=10):
        c, s = math.cos(a), math.sin(a)
        pts = []
        for i in range(steps + 1):
            t = i / steps
            r = r0 + (r1 - r0) * t
            z = z0 + (z1 - z0) * t + apex * 4 * t * (1 - t)
            pts.append((r * c, r * s, z))
        return pts

    # Stepped octagonal granite plinth (base z = 0 sits at waterLevel; extends to -0.2 below surface)
    lathe(
        "plinth",
        [
            (2.85, -0.2),
            (2.85, 0.5),
            (2.35, 0.65),
            (2.2, 0.95),
            (1.45, 1.15),
            (1.15, 1.55),
            (1.35, 1.75),
            (0, 1.75),
        ],
        granite,
        8,
        phase=math.pi / 8,
    )

    # Molded Portland stone main lower bowl
    lathe(
        "bowl",
        [
            (1.15, 1.65),
            (1.95, 1.9),
            (2.75, 2.25),
            (3.05, 2.55),
            (3.2, 2.75),
            (3.2, 2.95),
            (2.88, 2.95),
            (2.8, 2.68),
            (1.85, 2.55),
            (0, 2.55),
        ],
        stone,
        20,
    )
    water_disc("pool", 2.82, 2.80, spray, segs=24)

    # Four visible bronze dolphin sculptures on projecting plinth corners spouting smooth outer arcs
    for k in range(4):
        a = k * TAU / 4 + math.pi / 4
        c, s = math.cos(a), math.sin(a)
        lathe(
            f"fin_pedestal_{k}",
            [(0.55, 0.3), (0.44, 0.95), (0, 0.95)],
            dark_bronze,
            6,
            (c * 2.45, s * 2.45, 0),
        )
        tail = (c * 2.15, s * 2.15, 1.0)
        crest = (c * 2.55, s * 2.55, 1.85)
        head = (c * 3.05, s * 3.05, 1.48)
        snout = (c * 3.35, s * 3.35, 1.68)
        beam(f"dolphin_back_{k}", tail, crest, (0.44, 0.36), bronze, up=(c, s, 0))
        beam(f"dolphin_neck_{k}", crest, head, (0.38, 0.3), bronze, up=(c, s, 0))
        beam(f"dolphin_snout_{k}", head, snout, (0.24, 0.2), dark_bronze, up=(c, s, 0))
        beam(
            f"dolphin_fin_{k}",
            (c * 2.1, s * 2.1, 1.05),
            (c * 1.75, s * 1.75, 1.65),
            (0.42, 0.14),
            dark_bronze,
            up=(c, s, 0),
        )
        water_tube(f"dolphin_jet_{k}", parabolic_pts(a, 3.35, 1.68, 4.75, 0.28, 0.72, steps=10), 0.07, 0.12, spray, segs=8)
        water_disc(f"dolphin_splash_{k}", 0.42, 0.30, spray, segs=12, at=(c * 4.75, s * 4.75), r_inner=0.10)

    # Fluted central stone column + bronze collar supporting upper bowl
    lathe(
        "stem",
        [
            (0.85, 2.75),
            (0.56, 3.3),
            (0.48, 4.1),
            (0.82, 4.45),
            (0, 4.45),
        ],
        stone,
        12,
        notch=0.88,
    )
    lathe("stem_collar", [(0.72, 3.62), (0.84, 3.8), (0.72, 3.98)], bronze, 12)

    # Scalloped upper Portland stone bowl & pool
    lathe(
        "bowl_top",
        [
            (0.54, 4.32),
            (1.3, 4.65),
            (1.78, 4.92),
            (1.92, 5.15),
            (1.66, 5.15),
            (1.58, 4.95),
            (0, 4.95),
        ],
        stone,
        16,
        notch=0.92,
    )
    water_disc("pool_top", 1.60, 5.06, spray, segs=20)

    # Sculpted bronze finial nozzle
    lathe(
        "finial",
        [(0.44, 4.98), (0.3, 5.45), (0.48, 5.78), (0.24, 6.08), (0, 6.08)],
        dark_bronze,
        8,
    )

    # 12 slender parabolic cascades pouring from upper bowl -> lower pool
    for k in range(12):
        a = k * TAU / 12 + math.pi / 12
        water_tube(f"upper_jet_{k}", parabolic_pts(a, 1.75, 5.05, 2.48, 2.76, 0.55, steps=10), 0.06, 0.10, spray, segs=8)
    water_disc("upper_splash_ring", 2.65, 2.82, spray, segs=24, r_inner=2.25)

    # 12 slender overflow cascades falling gracefully from lower bowl rim
    for k in range(12):
        a = k * TAU / 12
        water_tube(f"lower_jet_{k}", parabolic_pts(a, 3.05, 2.9, 3.9, 0.28, 0.45, steps=10), 0.055, 0.095, spray, segs=8)

    # Smooth tapered central rising water plume & 8 delicate parabolic crown arcs
    plume_pts = [(0.0, 0.0, 5.95 + (8.25 - 5.95) * (i / 8)) for i in range(9)]
    water_tube("plume", plume_pts, 0.28, 0.14, spray, segs=12)
    for k in range(8):
        a = k * TAU / 8 + math.pi / 8
        water_tube(f"crown_jet_{k}", parabolic_pts(a, 0.14, 6.12, 1.25, 5.02, 1.28, steps=10), 0.06, 0.11, spray, segs=8)
    water_disc("top_splash_ring", 1.42, 5.08, spray, segs=20, r_inner=1.05)


def abbey_west_front():
    stone, sand, slate = mat("portland"), mat("sand"), mat("slate")
    glass, lead, gold = mat("glass_lancet"), mat("ink"), mat("gold")
    for s in (-1, 1):
        cy = s * 11
        box("tower", (10, 10, 58), (-5, cy, 0), stone)
        for z in (20, 32, 44):
            box("band", (10.4, 10.4, 0.6), (-5, cy, z), sand)
        box("parapet", (10.8, 10.8, 1.4), (-5, cy, 57.6), sand)
        for dx in (-1, 1):
            for dy in (-1, 1):
                px, py = -5 + dx * 4.9, cy + dy * 4.9
                box("buttress", (2.0, 2.0, 20), (px, py, 0), stone)
                box("buttress", (1.6, 1.6, 58), (px, py, 0), stone)
                lathe("pinnacle", [(0.9, 59), (0.9, 63)], stone, 8, (px, py, 0))
                lathe("pinnacle_cap", [(1.05, 63), (0, 67.4)], sand, 8, (px, py, 0))
                lathe("pinnacle_tip", [(0.25, 67.0), (0, 68)], gold, 4, (px, py, 0))

        def tower_side(_, cy=cy):
            parts = [slab("belfry_frame", arch(6.0, 12.5, 2), 0.2, sand, (-0.05, cy, 45)) ]
            parts += [slab("louvre", arch(2.2, 10.5), 0.25, glass, (0.05, cy + y, 46)) for y in (-1.5, 1.5)]
            parts.append(slab("lancet", arch(2.0, 8.5), 0.25, glass, (-0.05, cy, 33.5)))
            parts += [slab("lancet", arch(1.5, 6.5), 0.25, glass, (-0.05, cy + y, 22)) for y in (-1.6, 1.6)]
            for y in (-3.2, -1.1, 1.1, 3.2):
                parts.append(box("merlon", (0.9, 1.1, 0.9), (-0.45, cy + y, 59), sand))
            return parts

        around(tower_side, center=(-5, cy))
    box("nave", (12, 12, 24), (-6, 0, 0), stone)
    slab("gable", triangle(6.2, 23.9, 32), 1.2, stone, (-1.0, 0, 0))
    slab("roof", triangle(6.4, 23.6, 31.4), 11.0, slate, (-12, 0, 0))
    for s in (-1, 1):
        beam("coping", (0.25, s * 6.4, 23.8), (0.25, 0, 32.2), (0.6, 0.5), sand, up=(1, 0, 0))
    lathe("gable_cross", [(0.35, 31.6), (0.35, 33.4)], gold, 4, phase=math.pi / 4)
    box("gable_cross_arm", (0.5, 1.4, 0.4), (0, 0, 32.4), gold)
    for z in (9.2, 23.6):
        box("nave_band", (0.5, 12, 0.6), (0.1, 0, z), sand)
    slab("window_frame", arch(8.4, 14.6, 2), 0.25, sand, (0.1, 0, 9.8))
    slab("west_window", arch(7.0, 13.2, 2), 0.25, glass, (0.25, 0, 10.5))
    for y in (-1.75, 0, 1.75):
        top = 10.5 + 13.2 - (2.0 if y else 0.4)
        beam("mullion", (0.6, y, 10.5), (0.6, y, top), (0.22, 0.14), lead, up=(1, 0, 0))
    for z in (14.0, 17.6):
        beam("transom", (0.6, -3.5, z), (0.6, 3.5, z), (0.2, 0.14), lead, up=(1, 0, 0))
    slab("door_frame", arch(5.6, 8.6, 2), 0.3, sand, (0.1, 0, 0))
    slab("door", arch(4.0, 7.2, 2), 0.3, lead, (0.25, 0, 0))


def gallery_portico():
    stone, accent, lead, glass, gold = mat("cream"), mat("sand"), mat("lead", 0.6), mat("glass_sash"), mat("gold")
    arched_glass = mat("glass_arched")
    portico([-13 + k * 26 / 7 for k in range(8)], 14, stone, accent)
    box("facade", (2, 40, 15.2), (-7, 0, 0), stone)
    box("facade_cornice", (2.4, 40.6, 0.6), (-7, 0, 15.2), accent)
    box("balustrade", (2.0, 40, 0.9), (-7, 0, 15.8), stone)
    for y in (-20, -14.8, 14.8, 20):
        box("pilaster", (0.4, 0.9, 15.2), (-5.9, y, 0), accent)
    for s in (-1, 1):
        for y in (16.2, 18.4):
            for z in (3.0, 9.0):
                slab("window", rect(1.4, 3.2), 0.15, glass, (-6.0, s * y, z))
                box("window_cap", (0.3, 2.0, 0.35), (-5.9, s * y, z + 3.3), accent)
    for y in (-4.5, 0, 4.5):
        slab("door", rect(2.0, 4.6), 0.15, glass, (-6.0, y, 1.5))
        box("door_cap", (0.3, 2.6, 0.4), (-5.9, y, 6.3), accent)
        slab("window", rect(1.5, 3.0), 0.15, glass, (-6.0, y, 8.0))
    box("dome_block", (14, 16, 15.9), (-15, 0, 0), stone)
    box("dome_block_cornice", (14.4, 16.4, 0.5), (-15, 0, 15.4), accent)
    cx = -16
    lathe("drum_base", [(6.45, 15.9), (6.45, 16.8)], accent, 16, (cx, 0, 0), math.pi / 16)
    lathe("drum", [(6.0, 16.8), (6.0, 21.7)], stone, 16, (cx, 0, 0), math.pi / 16)
    lathe("drum_cornice", [(6.5, 21.6), (6.5, 22.25)], accent, 16, (cx, 0, 0), math.pi / 16)
    around(lambda _: [box("drum_pilaster", (0.5, 0.7, 4.9), (cx + 6.0, 0, 16.8), accent)], 8, (cx, 0))
    around(lambda _: [slab("drum_window", round_arch(1.5, 3.2), 0.2, arched_glass, (cx + 5.85, 0, 17.6))], 8, (cx, 0), math.pi / 8)
    profile = [(6.0, 22.2), (5.65, 24.6), (4.65, 26.8), (3.1, 28.6), (1.5, 29.7), (1.3, 30.0)]
    lathe("dome", profile, lead, 16, (cx, 0, 0), math.pi / 16)

    def rib(_):
        pts = [(cx + r * math.cos(math.pi / 16) + 0.12, 0, z) for r, z in profile]
        return [beam("dome_rib", a, b, (0.45, 0.45), accent, up=(0, 1, 0)) for a, b in zip(pts, pts[1:])]

    around(rib, 8, (cx, 0))
    lathe("lantern", [(1.3, 29.9), (1.3, 31.4), (1.6, 31.6), (1.6, 31.9), (0.6, 32.4), (0, 32.6)], stone, 8, (cx, 0, 0))
    around(lambda _: [slab("lantern_light", round_arch(0.6, 1.1, 1), 0.1, arched_glass, (cx + 1.18, 0, 30.1))], 4, (cx, 0), math.pi / 8)
    sphere("lantern_ball", 0.32, (cx, 0, 32.72), gold)


def st_martin_steeple():
    stone, accent, slate, gold, glass, ink = (mat(k) for k in ("portland", "sand", "slate", "gold", "glass_lancet", "ink"))
    portico([-10 + k * 4 for k in range(6)], 11, stone, accent)
    box("nave", (20, 22.4, 14.2), (-16, 0, 0), stone)
    box("nave_cornice", (20.4, 23, 0.5), (-16, 0, 13.9), accent)
    slab("roof", triangle(11.5, 14.2, 18.2), 19.6, slate, (-26, 0, 0))
    for s in (-1, 1):
        for x in (-10, -14, -18, -22):
            for z, h in ((2.5, 4.2), (8.2, 4.6)):
                place([slab("nave_window", arch(1.6, h), 0.15, glass, (11.15, -s * x, z))], R(s * math.pi / 2))
    tx = -9
    box("tower", (7, 7, 20), (tx, 0, 14), stone)
    box("tower_band", (7.6, 7.6, 0.6), (tx, 0, 26), accent)
    box("tower_cornice", (7.9, 7.9, 1.0), (tx, 0, 33), accent)

    def tower_side(_):
        parts = [
            slab("tower_frame", arch(2.6, 6.0), 0.15, accent, (tx + 3.45, 0, 18.6)),
            slab("tower_window", arch(1.8, 5.0), 0.2, glass, (tx + 3.5, 0, 19.0)),
            cylinder("clock_ring", 1.8, 0.2, (tx + 3.5, 0, 29.8), ink, segments=16, axis="X"),
            cylinder("clock_face", 1.5, 0.2, (tx + 3.6, 0, 29.8), gold, segments=16, axis="X"),
            beam("hand", (tx + 3.85, 0, 29.6), (tx + 3.85, 0.2, 31.0), (0.18, 0.1), ink, up=(1, 0, 0)),
            beam("hand", (tx + 3.9, -0.1, 29.8), (tx + 3.9, -0.9, 29.4), (0.22, 0.1), ink, up=(1, 0, 0)),
        ]
        return parts

    around(tower_side, center=(tx, 0))
    for sx in (-1, 1):
        for sy in (-1, 1):
            lathe("urn", [(0.25, 34), (0.45, 34.5), (0.3, 35.2), (0, 35.5)], stone, 6, (tx + sx * 3.4, sy * 3.4, 0))
    lathe("tier1", [(3.0, 34), (3.0, 40)], stone, 8, (tx, 0, 0), math.pi / 8)
    lathe("tier1_cornice", [(3.35, 39.9), (3.35, 40.6)], accent, 8, (tx, 0, 0), math.pi / 8)
    around(lambda _: [slab("tier1_opening", arch(1.2, 3.8), 0.15, ink, (tx + 2.72, 0, 35))], 8, (tx, 0))
    lathe("tier2", [(2.3, 40.6), (2.3, 44.5)], stone, 8, (tx, 0, 0), math.pi / 8)
    lathe("tier2_cornice", [(2.6, 44.4), (2.6, 45.0)], accent, 8, (tx, 0, 0), math.pi / 8)
    around(lambda _: [slab("tier2_opening", arch(0.9, 2.5), 0.15, ink, (tx + 2.06, 0, 41.3))], 8, (tx, 0))
    lathe("tier3", [(1.7, 45.0), (1.7, 47.4), (1.85, 47.6)], stone, 8, (tx, 0, 0), math.pi / 8)
    around(lambda _: [slab("tier3_opening", rect(0.6, 1.2), 0.12, ink, (tx + 1.5, 0, 45.6))], 8, (tx, 0))
    lathe("spire", [(1.35, 47.5), (0.22, 57.2), (0, 57.5)], stone, 8, (tx, 0, 0), math.pi / 8)
    lathe("spire_band", [(1.3, 49.4), (1.3, 49.8)], gold, 8, (tx, 0, 0), math.pi / 8)
    sphere("spire_ball", 0.3, (tx, 0, 57.45), gold)
    beam("vane", (tx, 0, 57.6), (tx, 0, 58.0), (0.12, 0.12), gold)


def cleopatras_needle():
    granite, pink, glyph = mat("granite"), mat("pink_granite"), mat("glyph")
    bronze, dark = mat("bronze", 0.55), mat("dark_bronze", 0.6)
    box("step", (6.2, 6.2, 0.6), (0, 0, 0), granite)
    box("step", (5.6, 5.6, 0.6), (0, 0, 0.6), granite)
    box("die", (4.6, 4.6, 2.4), (0, 0, 1.2), granite)
    box("cap", (5.0, 5.0, 0.4), (0, 0, 3.6), granite)
    box("obelisk", (2.4, 2.4, 18), (0, 0, 4), pink, taper=1.6 / 2.4)
    lathe("pyramidion", [(0.8 * math.sqrt(2), 22), (0.42 * math.sqrt(2), 23.6)], pink, 4, phase=math.pi / 4)
    pyramid("tip", 0.45, 23.55, 25, bronze)
    rows = [(6.0, 1.0), (7.5, 1.4), (9.4, 0.8), (10.8, 1.6), (13.0, 1.0), (14.6, 1.3), (16.6, 0.9), (18.2, 1.2)]
    widths = (0.62, 0.42, 0.52)

    def face(_):
        parts = [box("plaque", (0.15, 2.6, 1.4), (2.35, 0, 1.7), bronze)]
        for i, (z, h) in enumerate(rows):
            half = 1.2 - 0.4 * (z - 4) / 18
            for j, y in enumerate((-0.42, 0.42)):
                w = widths[(i + j) % 3]
                parts.append(slab("glyph", rect(w, h), 0.12, glyph, (half - 0.05, y * half / 1.2, z)))
        return parts

    around(face)
    for s in (-1, 1):
        box("sphinx_plinth", (2.8, 5.8, 1.8), (0, s * 7, 0), granite)
        box("sphinx_plinth_cap", (3.1, 6.1, 0.3), (0, s * 7, 1.8), granite)
        place(sphinx(-2.4, 0, bronze, dark), T(0, s * 7, 2.1) @ R(-s * math.pi / 2))


def victoria_tower():
    sand, cream, glass, gold = mat("sand"), mat("cream"), mat("glass_lancet"), mat("gold")
    red, white = mat("flag", 0.7), mat("white", 0.5)
    box("plinth", (20.6, 20.6, 1.5), (0, 0, 0), cream)
    box("body", (20, 20, 88), (0, 0, 0), sand)
    for z in (18, 42, 66):
        box("band", (20.6, 20.6, 0.7), (0, 0, z), cream)
    for z in (30.5, 54.5, 78.5):
        box("transom", (20.3, 20.3, 0.5), (0, 0, z), cream)
    box("parapet", (20.8, 20.8, 2.2), (0, 0, 88), cream)

    def side(i):
        parts = [box("rib", (0.6, 0.6, 69), (10.0, y, 18.7), cream) for y in (-7.5, -2.5, 2.5, 7.5)]
        for z in (19.5, 43.5, 67.5):
            parts += [slab("window", arch(2.6, 20.0), 0.25, glass, (9.95, y, z)) for y in (-5, 0, 5)]
        if i % 2 == 0:
            parts.append(slab("entrance_frame", arch(12.5, 16.5, 2), 0.4, cream, (9.9, 0, 0)))
            parts.append(slab("entrance", arch(9.5, 14.5, 2), 0.35, glass, (10.1, 0, 0)))
        else:
            parts += [slab("window", arch(3.0, 9.0), 0.25, glass, (9.95, y, 5)) for y in (-4.5, 4.5)]
        parts += [box("merlon", (1.0, 1.4, 1.0), (10.0, y, 90.2), cream) for y in (-6, -2, 2, 6)]
        for y in (-4, 4):
            parts.append(lathe("pinnacle", [(0.55, 88), (0.55, 92)], sand, 6, (10.1, y, 0)))
            parts.append(lathe("pinnacle_cap", [(0.7, 92), (0, 95)], gold, 6, (10.1, y, 0)))
        return parts

    around(side)
    for sx in (-1, 1):
        for sy in (-1, 1):
            at = (sx * 9.9, sy * 9.9, 0)
            lathe("turret", [(1.75, 0), (1.75, 92)], sand, 8, at, math.pi / 8)
            for z in (30, 60, 88):
                lathe("turret_band", [(2.0, z), (2.0, z + 0.9)], cream, 8, at, math.pi / 8)
            lathe("turret_cap", [(2.0, 92), (2.0, 92.5), (1.3, 94.4), (0.55, 96.4), (0, 98)], gold, 8, at, math.pi / 8)
    lathe("flagpole", [(0.25, 90), (0.18, 111.5), (0, 111.8)], white, 6)
    sphere("pole_ball", 0.3, (0, 0, 111.9), gold)
    box("flag", (0.12, 7.0, 4.2), (0, 3.8, 106.8), red)


def palace_spire():
    sand, cream, slate, gold, glass = (mat(k) for k in ("sand", "cream", "slate", "gold", "glass_lancet"))
    phase = math.pi / 8
    apothem = 7 * math.cos(phase)
    lathe("base", [(7, 0), (7, 14)], sand, 8, phase=phase)
    lathe("plinth", [(7.25, 0), (7.25, 1.2)], cream, 8, phase=phase)
    lathe("cornice", [(7.35, 13.4), (7.35, 14.5)], cream, 8, phase=phase)

    def face(_):
        parts = [slab("window_frame", arch(3.8, 8.6, 2), 0.15, cream, (apothem - 0.05, 0, 3.6))]
        parts += [slab("window", arch(1.3, 6.8), 0.2, glass, (apothem, y, 4.4)) for y in (-0.95, 0.95)]
        return parts

    around(face, 8)

    def pinnacle(_):
        at = (7.1, 0, 0)
        return [
            lathe("pinnacle", [(0.55, 9), (0.55, 16)], sand, 6, at),
            lathe("pinnacle_cap", [(0.7, 16), (0, 19.6)], cream, 6, at),
            lathe("pinnacle_tip", [(0.2, 19.2), (0, 20.3)], gold, 4, at),
        ]

    around(pinnacle, 8, phase=phase)
    lathe("spire", [(6.0, 14.5), (0.3, 30.6)], slate, 8, phase=phase)

    def rib(_):
        return [beam("spire_rib", (6.05, 0, 14.5), (0.35, 0, 30.5), (0.45, 0.45), sand, up=(0, 1, 0))]

    around(rib, 8, phase=phase)

    def lucarne(_):
        return [
            box("lucarne", (1.8, 1.6, 2.2), (4.6, 0, 17), sand),
            slab("lucarne_gable", triangle(0.95, 0, 1.2), 1.8, sand, (3.7, 0, 19.2)),
            slab("lucarne_glass", arch(0.9, 1.7), 0.1, glass, (5.5, 0, 17.2)),
        ]

    around(lucarne, 4)
    lathe("finial", [(0.45, 30.3), (0.45, 30.8), (0.15, 31.2), (0.35, 31.5), (0, 32)], gold, 6)


def palace_pinnacle():
    sand, cream, gold = mat("sand"), mat("cream"), mat("gold")
    box("shaft", (1.2, 1.2, 3.0), (0, 0, 0), sand)
    box("band", (1.4, 1.4, 0.3), (0, 0, 3.0), cream)
    pyramid("cap", 0.6, 3.3, 4.5, sand)
    pyramid("tip", 0.16, 4.3, 5.0, gold)


MODELS = [
    (elizabeth_tower, (165, 70, 48)),
    (london_eye, (230, 70, 64)),
    (nelsons_column, (95, 35, 24)),
    (fountain, (19, 8.5, 4.2)),
    (abbey_west_front, (125, 50, 32)),
    (gallery_portico, (80, 30, 12)),
    (st_martin_steeple, (100, 40, 26)),
    (cleopatras_needle, (50, 18, 11)),
    (victoria_tower, (190, 80, 52)),
    (palace_spire, (60, 25, 15)),
    (palace_pinnacle, (11, 5, 2.4)),
]


def finish(name):
    if name == "london_eye":
        return
    join(name, [o for o in bpy.context.scene.objects if o.type == "MESH"])


def eye_preview():
    capsule = bpy.data.objects["eye_capsule"]
    for k in range(32):
        a = k * TAU / 32
        copy = capsule.copy()
        copy.location = (0, 66 * math.sin(a), 69 + 66 * math.cos(a))
        bpy.context.scene.collection.objects.link(copy)


def contact_sheet(paths, out):
    images = [bpy.data.images.load(p) for p in paths]
    w, h = images[0].size
    sheet = np.zeros((h * 2, w * 2, 4), dtype=np.float32)
    for k, image in enumerate(images):
        pixels = np.empty(w * h * 4, dtype=np.float32)
        image.pixels.foreach_get(pixels)
        r, c = divmod(k, 2)
        sheet[(1 - r) * h : (2 - r) * h, c * w : (c + 1) * w] = pixels.reshape(h, w, 4)
    result = bpy.data.images.new("sheet", w * 2, h * 2, alpha=True)
    result.pixels.foreach_set(sheet.ravel())
    result.filepath_raw = out
    result.file_format = "PNG"
    result.save()


def main():
    args = sys.argv[sys.argv.index("--") + 1 :] if "--" in sys.argv else []
    shots = args[args.index("--turntables") + 1] if "--turntables" in args else None
    only = set(args[args.index("--only") + 1].split(",")) if "--only" in args else None
    for build, (distance, height, target) in MODELS:
        name = build.__name__
        if only is not None and name not in only:
            continue
        reset()
        build()
        finish(name)
        export(name)
        print(f"[landmarks] {name}: {triangles()} tris")
        if name == "london_eye":
            pod = triangles([bpy.data.objects["eye_capsule"]])
            print(f"[landmarks] london_eye with 32 capsules: {triangles() + 31 * pod} tris")
        if shots:
            if name == "london_eye":
                eye_preview()
            base = os.path.join(shots, f"lm-{name}")
            bpy.context.scene.view_settings.view_transform = "Standard"
            turntable(base, distance, height, target, frames=4, resolution=480)
            contact_sheet([f"{base}_{i}.png" for i in range(4)], f"{base}.png")


main()
