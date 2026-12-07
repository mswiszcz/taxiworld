"""Low-poly street props with their detail baked into one shared texture atlas, for mobile.

Run: Blender --background --factory-startup --python tools/art/prop_atlas.py -- <models_dir> <textures_dir> [--preview <dir>]

Every prop in `city_props.HIGH` is the bake source for a LOW silhouette built here. Each low prop is
UV-unwrapped into its own square region of one 1024 px atlas, regions `GAP` px apart. Cycles bakes
the high model's base colour times its own ambient occlusion onto it (selected-to-active, Emit pass,
no lights, so the game still does the lighting). Faces of glowing materials bake their emission colour
and keep a separate emissive material, so the client draws them unlit.

`SWATCHED` props (the embankment lamp, the pier, the moored sailing boat) are not baked: every face of a role is mapped onto one
flat texel of that role's colour, found in the region of an existing prop (`SWATCHES`), so they cost no atlas space.
Their faces are smooth so the exporter shares vertices: the client draws props flat-shaded, normals unused.

Writes `<name>.glb` per prop (UVs, untextured white materials `props_atlas` and `props_glow`), the lossless
atlas `tools/art/source/props_atlas.png`, its cell layout `props_atlas.json` (pixels from the top left, read by
tools/art/check.ts to prove every cell is baked), and `props_atlas-1024/512/256.ktx2` in `<textures_dir>`, encoded by
tools/art/ktx2.sh; the client loads one KTX2 per quality profile.
`--preview` also writes high and textured low GLBs for tools/art/board_render.py and a street sheet.
"""

import itertools
import json
import math
import os
import random
import subprocess
import sys

import bmesh
import bpy
import numpy as np
from mathutils import Vector
from mathutils.bvhtree import BVHTree
from mathutils.interpolate import poly_3d_calc
from numpy.lib.stride_tricks import sliding_window_view

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

from city_props import (  # noqa: E402
    HIGH,
    M,
    SIGNAL_LENSES,
    a_board_parts,
    barrel_parts,
    block,
    banner_pole_parts,
    bike_rack_parts,
    cafe_set_parts,
    canopy_arc,
    crate_stack_parts,
    face_quad,
    flower_cart_parts,
    guard_rail_parts,
    lathe,
    parasol_parts,
    preview,
    prism,
    signal_lamp,
    street_sign_parts,
    strut,
    traffic_light_parts,
    triangulate_ngons,
    vault,
)
from citykit import _object, box, cylinder, join, reset, triangles  # noqa: E402
from common import AO_ATTRIBUTE, bake_vertex_ao  # noqa: E402

ATLAS = 1024
GAP = 12
PAD = 2
MARGIN = 6
KTX2_SIZES = (1024, 512, 256)
REPO = os.path.abspath(os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", ".."))
ATLAS_LAYOUT = os.path.join(REPO, "tools", "art", "source", "props_atlas.json")
ATLAS_PNG = os.path.join(REPO, "tools", "art", "source", "props_atlas.png")
KTX2_ENCODER = os.path.join(REPO, "tools", "art", "ktx2.sh")
UNBAKED = (0.18, 0.18, 0.18, 1.0)
AO_STRENGTH = 0.55
GLOW_ROLES = {"glow", "lamp_glow", "poster_sky", "poster_warm", "poster_tower", "signal_red", "signal_amber", "signal_green"}
SWATCHES = {
    "stone": ("planter", "#E8D2A4"),
    "iron": ("lamp_post", "#1E2124"),
    "lamp_glow": ("lamp_post", "#FFB23A"),
    "trunk": ("tree_tall", "#7A5233"),
    "white": ("stall", "#FFFFFF"),
    "pillar_red": ("phone_box", "#D21F1A"),
}
"""role -> (prop whose atlas region holds the colour, wanted sRGB colour)."""
SWATCH_WINDOWS = (8, 5, 3)
SWATCH_SPREAD = 0.04
SWATCH_DISTANCE = 0.3


def drop_floor(obj):
    bm = bmesh.new()
    bm.from_mesh(obj.data)
    floor = [f for f in bm.faces if f.normal.z < -0.99 and all(v.co.z < 1e-3 for v in f.verts)]
    bmesh.ops.delete(bm, geom=floor, context="FACES_ONLY")
    bm.to_mesh(obj.data)
    bm.free()
    return obj


def turned(profile, segments, name="body"):
    return drop_floor(lathe(name, [(r, z, "iron") for r, z in profile], segments, "iron", math.pi / segments))


def blob(name, at, radii, seed, rings=4, segments=6, jitter=0.1):
    rng = random.Random(seed)
    bm = bmesh.new()
    bmesh.ops.create_uvsphere(bm, u_segments=segments, v_segments=rings, radius=1.0)
    for v in bm.verts:
        k = 1 + rng.uniform(-jitter, jitter)
        v.co = Vector((v.co.x * radii[0] * k + at[0], v.co.y * radii[1] * k + at[1], v.co.z * radii[2] * k + at[2]))
    return _object(name, bm, M("leaf"))


def pane(name, corners, role="glass"):
    """Two back-to-back quads through `corners` (counter-clockwise seen from the front)."""
    bm = bmesh.new()
    bm.faces.new([bm.verts.new(c) for c in corners])
    bm.faces.new([bm.verts.new(c) for c in reversed(corners)])
    return _object(name, bm, M(role))


def column(name, rings, seed, segments=8, jitter=0.1):
    """Closed lumpy column through `rings` [(z, radius)], each vertex pushed in or out by `jitter`."""
    rng = random.Random(seed)
    bm = bmesh.new()
    loops = []
    for i, (z, r) in enumerate(rings):
        phase = (i % 2) * math.pi / segments
        loops.append(
            [
                bm.verts.new((r * (1 + rng.uniform(-jitter, jitter)) * math.cos(phase + 2 * math.pi * j / segments), r * (1 + rng.uniform(-jitter, jitter)) * math.sin(phase + 2 * math.pi * j / segments), z))
                for j in range(segments)
            ]
        )
    for low, high in itertools.pairwise(loops):
        for j in range(segments):
            k = (j + 1) % segments
            bm.faces.new((low[j], low[k], high[k], high[j]))
    bm.faces.new(list(reversed(loops[0])))
    bm.faces.new(loops[-1])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    return _object(name, bm, M("leaf"))


CUBE = {
    "-x": ((0, 0, 0), (0, 0, 1), (0, 1, 1), (0, 1, 0)),
    "+x": ((1, 0, 0), (1, 1, 0), (1, 1, 1), (1, 0, 1)),
    "-y": ((0, 0, 0), (1, 0, 0), (1, 0, 1), (0, 0, 1)),
    "+y": ((0, 1, 0), (0, 1, 1), (1, 1, 1), (1, 1, 0)),
    "-z": ((0, 0, 0), (0, 1, 0), (1, 1, 0), (1, 0, 0)),
    "+z": ((0, 0, 1), (1, 0, 1), (1, 1, 1), (0, 1, 1)),
}


def cuboid(name, low, high, role, faces, taper=1.0):
    """Box from corner `low` to `high` with only the named `faces`; `taper` scales the top about its centre."""
    centre = [(low[i] + high[i]) / 2 for i in range(2)]

    def corner(ix, iy, iz):
        scale = taper if iz else 1.0
        x = centre[0] + ((high[0] if ix else low[0]) - centre[0]) * scale
        y = centre[1] + ((high[1] if iy else low[1]) - centre[1]) * scale
        return (x, y, high[2] if iz else low[2])

    bm = bmesh.new()
    verts = {}
    for face in faces:
        bm.faces.new([verts.setdefault(c, bm.verts.new(corner(*c))) for c in CUBE[face]])
    return _object(name, bm, M(role))


def pyramid(name, base, half, height, role):
    bm = bmesh.new()
    ring = [bm.verts.new((x * half, y * half, base)) for x, y in ((-1, -1), (1, -1), (1, 1), (-1, 1))]
    apex = bm.verts.new((0, 0, base + height))
    for i in range(4):
        bm.faces.new((ring[i], ring[(i + 1) % 4], apex))
    return _object(name, bm, M(role))


def embankment_lamp():
    sides = ("-x", "+x", "-y", "+y")
    return [
        cuboid("foot", (-0.2, -0.2, 0.0), (0.2, 0.2, 0.42), "stone", sides, taper=0.6),
        cuboid("shaft", (-0.11, -0.11, 0.4), (0.11, 0.11, 2.56), "iron", sides, taper=0.75),
        cuboid("collar", (-0.18, -0.18, 1.0), (0.18, 0.18, 1.28), "iron", sides, taper=0.6),
        cuboid("lantern", (-0.28, -0.28, 2.55), (0.28, 0.28, 3.0), "lamp_glow", sides, taper=1.12),
        cuboid("lantern_base", (-0.28, -0.28, 2.55), (0.28, 0.28, 2.55), "iron", ("-z",)),
        pyramid("cap", 3.0, 0.28 * 1.12, 0.2, "iron"),
    ]


def beam(name, start, end, half, role):
    """Square beam of side `2 * half` from `start` to `end`, sides only."""
    a, b = Vector(start), Vector(end)
    axis = (b - a).normalized()
    across = axis.cross(Vector((0, 0, 1)))
    across = across.normalized() if across.length > 1e-6 else Vector((1, 0, 0))
    up = across.cross(axis)
    corners = [(across * su + up * sv) * half for su, sv in ((1, 1), (-1, 1), (-1, -1), (1, -1))]
    bm = bmesh.new()
    low = [bm.verts.new(a + c) for c in corners]
    high = [bm.verts.new(b + c) for c in corners]
    for j in range(4):
        k = (j + 1) % 4
        bm.faces.new((low[k], low[j], high[j], high[k]))
    return _object(name, bm, M(role))


def pier():
    """Viewing jetty. Origin: middle of the shore end at the coping top; +X out over the river."""
    length, half, deck = 8.0, 1.5, 0.15
    post, rail_top, bar = 0.1, deck + 1.0, 0.18
    pile, pile_bottom = 0.225, deck - 30.3
    rail_y = half - post
    parts = [cuboid("deck", (0, -half, -deck), (length, half, deck), "trunk", ("-x", "+x", "-y", "+y", "-z", "+z"))]
    for side in (-1, 1):
        y = side * rail_y
        parts.append(cuboid(f"rail{side}", (0, y - bar / 2, rail_top - bar), (length, y + bar / 2, rail_top), "trunk", ("-x", "+x", "-y", "+y", "-z", "+z")))
        for x in (post, length / 2, length - post):
            parts.append(cuboid(f"post{side}{x}", (x - post, y - post, deck), (x + post, y + post, rail_top - bar), "trunk", ("-x", "+x", "-y", "+y")))
    end = length - post
    parts.append(cuboid("rail_end", (end - bar / 2, -rail_y + bar / 2, rail_top - bar), (end + bar / 2, rail_y - bar / 2, rail_top), "trunk", ("-x", "+x", "-z", "+z")))
    piles = [(x, side * (half - pile)) for x in (length / 2, length - pile) for side in (-1, 1)]
    for x, y in piles:
        parts.append(cuboid(f"pile{x}{y}", (x - pile, y - pile, pile_bottom), (x + pile, y + pile, -deck), "iron", ("-x", "+x", "-y", "+y")))
    high, low = -deck - 0.3, -deck - 3.9
    for p, q in ((piles[0], piles[2]), (piles[1], piles[3]), (piles[2], piles[3])):
        parts.append(beam(f"brace{p}{q}a", (*p, high), (*q, low), 0.125, "iron"))
        parts.append(beam(f"brace{p}{q}b", (*p, low), (*q, high), 0.125, "iron"))
    return parts


def boat_sail():
    """Small moored sailing boat. Origin: hull centre at the waterline; +X is the bow."""
    sheer = [(-2.9, 0.8, 0.65), (0.3, 1.0, 0.7), (2.0, 0.6, 0.8), (3.0, 0.0, 0.92)]
    keel = [(-2.7, 0.6, -0.35), (0.3, 0.7, -0.35), (1.9, 0.3, -0.35), (2.6, 0.0, -0.35)]

    def ring(points):
        return [*points, *[(x, -y, z) for x, y, z in reversed(points[:-1])]]

    top = ring(sheer)
    stripe = [(x, y, z - 0.22) for x, y, z in top]
    bottom = ring(keel)
    bm_parts = []
    for name, upper, lower, role in (("stripe", top, stripe, "pillar_red"), ("hull", stripe, bottom, "white")):
        bm = bmesh.new()
        hi = [bm.verts.new(p) for p in upper]
        lo = [bm.verts.new(p) for p in lower]
        for j in range(len(hi)):
            k = (j + 1) % len(hi)
            bm.faces.new((lo[k], lo[j], hi[j], hi[k]))
        bm_parts.append(_object(name, bm, M(role)))
    deck = bmesh.new()
    deck.faces.new([deck.verts.new(p) for p in reversed(top)])
    bm_parts.append(_object("deck", deck, M("white")))
    mast, boom = 0.4, 1.45
    return [
        *bm_parts,
        cuboid("cabin", (-1.5, -0.55, 0.6), (0.1, 0.55, 1.15), "white", ("-x", "+x", "-y", "+y", "+z")),
        face_quad("window_l", [(-0.1, 0.56, 0.82), (-1.3, 0.56, 0.82), (-1.3, 0.56, 1.0), (-0.1, 0.56, 1.0)], "iron"),
        face_quad("window_r", [(-1.3, -0.56, 0.82), (-0.1, -0.56, 0.82), (-0.1, -0.56, 1.0), (-1.3, -0.56, 1.0)], "iron"),
        beam("mast", (mast, 0, 0.7), (mast, 0, 7.7), 0.07, "iron"),
        beam("boom", (mast, 0, boom), (-2.6, 0, boom), 0.05, "iron"),
        pane("mainsail", [(mast - 0.1, 0, boom + 0.08), (-2.55, 0, boom + 0.08), (mast - 0.1, 0, 7.5)], "white"),
        pane("jib", [(mast + 0.12, 0, 1.25), (2.85, 0, 0.98), (mast + 0.12, 0, 6.6)], "white"),
    ]


SWATCHED = {"embankment_lamp": embankment_lamp, "pier": pier, "boat_sail": boat_sail}


def lamp_post_low():
    parts = [
        turned([(0.36, 0.0), (0.36, 0.1), (0.13, 0.6), (0.135, 0.72), (0.075, 0.8), (0.065, 3.15), (0.13, 3.34), (0.08, 3.5)], 8),
        block("lantern_base", (0.42, 0.42, 0.06), (0, 0, 3.53), "iron"),
        box("glass", (0.36, 0.36, 0.56), (0, 0, 3.56), M("lamp_glow"), taper=1.35),
        block("lantern_ring", (0.56, 0.56, 0.06), (0, 0, 4.15), "iron"),
        box("cap", (0.58, 0.58, 0.24), (0, 0, 4.18), M("iron"), taper=0.3),
        cylinder("spire", 0.07, 0.3, (0, 0, 4.42), M("iron"), segments=4, top_radius=0.0),
    ]
    for i in range(4):
        a = math.pi / 4 + i * math.pi / 2
        out = Vector((math.cos(a), math.sin(a), 0))
        parts.append(strut(f"bracket{i}", Vector((0, 0, 3.2)) + out * 0.06, Vector((0, 0, 3.46)) + out * 0.24, 0.03, "iron", 3))
    return parts


def phone_box_low():
    parts = [
        drop_floor(block("plinth", (1.0, 1.0, 0.16), (0, 0, 0.08), "pillar_red")),
        block("body", (0.86, 0.86, 2.04), (0, 0, 1.18), "pillar_red"),
        block("cornice", (0.98, 0.98, 0.12), (0, 0, 2.22), "pillar_red"),
        prism("vault_x", vault(0.47, 0.2, steps=4, base=2.28), "XZ", 0.94, "pillar_red"),
        prism("vault_y", vault(0.47, 0.2, steps=4, base=2.28), "YZ", 0.94, "pillar_red"),
        cylinder("crown", 0.09, 0.18, (0, 0, 2.46), M("pillar_red"), segments=6, top_radius=0.03),
    ]
    for sx in (-1, 1):
        for sy in (-1, 1):
            parts.append(block(f"post{sx}{sy}", (0.13, 0.13, 2.0), (0.44 * sx, 0.44 * sy, 1.16), "pillar_red"))
    d, w, z0, z1 = 0.436, 0.3, 2.0, 2.1
    parts += [
        face_quad("sign_px", [(d, -w, z0), (d, w, z0), (d, w, z1), (d, -w, z1)], "glow"),
        face_quad("sign_nx", [(-d, w, z0), (-d, -w, z0), (-d, -w, z1), (-d, w, z1)], "glow"),
        face_quad("sign_py", [(w, d, z0), (-w, d, z0), (-w, d, z1), (w, d, z1)], "glow"),
        face_quad("sign_ny", [(-w, -d, z0), (w, -d, z0), (w, -d, z1), (-w, -d, z1)], "glow"),
    ]
    return parts


def post_box_low():
    profile = [(0.33, 0.0), (0.33, 0.07), (0.29, 0.33), (0.28, 1.12), (0.32, 1.2), (0.32, 1.38), (0.24, 1.52), (0.06, 1.62)]
    return [turned(profile, 10)]


def bench_low():
    end = [(0.34, 0.0), (0.33, 0.42), (0.3, 0.6), (0.3, 0.7), (-0.05, 0.73), (-0.42, 0.98), (-0.36, 0.42), (-0.34, 0.0), (-0.22, 0.0), (0.0, 0.25), (0.22, 0.0)]
    parts = [
        block("seat", (0.52, 1.84, 0.06), (0.03, 0, 0.45), "bench_wood"),
        block("back", (0.07, 1.84, 0.46), (-0.33, 0, 0.73), "bench_wood", (0, -0.27, 0)),
    ]
    for y in (-0.95, 0.95):
        parts.append(drop_floor(prism(f"end{y}", end, "XZ", 0.05, "iron", y)))
    return parts


def bus_stop_low():
    parts = [
        prism("roof", canopy_arc(0.95, 0.26, 0.15, steps=3), "XZ", 3.95, "shelter_roof"),
        block("fascia", (1.8, 3.9, 0.12), (-0.05, 0, 2.42), "frame"),
        block("bench", (0.36, 1.9, 0.06), (-0.42, 0.25, 0.5), "bench_wood"),
        block("poster", (0.04, 0.78, 1.55), (-0.66, -1.32, 1.28), "frame"),
        face_quad("poster_art", [(-0.635, -1.69, 0.53), (-0.635, -0.95, 0.53), (-0.635, -0.95, 2.03), (-0.635, -1.69, 2.03)], "poster_sky"),
        pane("back_glass", [(-0.66, -0.92, 0.42), (-0.66, 1.85, 0.42), (-0.66, 1.85, 2.18), (-0.66, -0.92, 2.18)]),
    ]
    for y in (-0.45, 0.95):
        parts.append(drop_floor(block(f"bench_leg{y}", (0.06, 0.06, 0.47), (-0.42, y, 0.235), "frame")))
    for y in (-1.9, 1.9):
        parts.append(pane(f"side_glass{y}", [(-0.62, y, 0.42), (0.5, y, 0.42), (0.5, y, 2.18), (-0.62, y, 2.18)]))
        for x in (-0.66, 0.56):
            parts.append(drop_floor(block(f"post{x}{y}", (0.12, 0.12, 2.36), (x, y, 1.18), "frame")))
    return parts


def bin_low():
    profile = [(0.31, 0.0), (0.31, 0.07), (0.28, 0.1), (0.29, 0.98), (0.305, 1.02), (0.22, 1.08), (0.05, 1.12)]
    return [turned(profile, 10)]


def bollard_low():
    profile = [(0.21, 0.0), (0.21, 0.06), (0.14, 0.13), (0.09, 0.68), (0.12, 0.72), (0.12, 0.87), (0.07, 0.95), (0.03, 0.97), (0.045, 1.03), (0.012, 1.065)]
    return [turned(profile, 10)]


def planter_low():
    return [
        drop_floor(block("box", (1.38, 1.38, 0.68), (0, 0, 0.34), "sandstone")),
        block("rim", (1.4, 1.4, 0.1), (0, 0, 0.73), "sandstone_dark"),
        blob("shrub", (0, 0, 0.74), (0.7, 0.7, 0.62), 60, rings=5, segments=8, jitter=0.06),
    ]


def stall_low():
    parts = [
        block("body", (0.78, 1.5, 0.5), (0, 0, 0.72), "cart_yellow"),
        block("lip", (0.86, 1.58, 0.06), (0, 0, 0.98), "cart_yellow_dark"),
        block("grill", (0.36, 0.42, 0.12), (-0.08, -0.45, 1.07), "chrome"),
        box("bun_case", (0.34, 0.4, 0.2), (-0.08, 0.45, 1.01), M("glass"), taper=0.8),
        strut("pole", (0, 0, 1.0), (0, 0, 2.27), 0.03, "chrome", 3),
        strut("handle_a", (0.37, 0.55, 0.92), (0.86, 0.55, 0.92), 0.025, "iron", 3),
        strut("handle_b", (0.37, -0.55, 0.92), (0.86, -0.55, 0.92), 0.025, "iron", 3),
        strut("handle", (0.86, -0.57, 0.92), (0.86, 0.57, 0.92), 0.025, "iron", 3),
        strut("stand", (0.3, 0, 0.0), (0.3, 0, 0.47), 0.025, "iron", 3),
        umbrella_low(0.74, 2.27, 8),
    ]
    for y in (-0.84, 0.84):
        parts.append(cylinder(f"wheel{y}", 0.33, 0.16, (0, y - 0.08, 0.33), M("black"), segments=8, axis="Y"))
    return parts


def umbrella_low(radius, top, segments):
    bm = bmesh.new()
    apex = bm.verts.new((0, 0, top))
    under = bm.verts.new((0, 0, top - 0.22))
    mid = [bm.verts.new((0.55 * radius * math.cos(2 * math.pi * i / segments), 0.55 * radius * math.sin(2 * math.pi * i / segments), top - 0.1)) for i in range(segments)]
    rim = [bm.verts.new((radius * math.cos(2 * math.pi * i / segments), radius * math.sin(2 * math.pi * i / segments), top - 0.36)) for i in range(segments)]
    for i in range(segments):
        k = (i + 1) % segments
        bm.faces.new((apex, mid[i], mid[k]))
        bm.faces.new((mid[i], rim[i], rim[k], mid[k]))
        bm.faces.new((under, rim[k], rim[i]))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    return _object("umbrella", bm, M("red"))


def broad_low(seed):
    return [
        cylinder("trunk", 0.42, 4.2, (0, 0, 0), M("trunk"), segments=5, top_radius=0.16),
        blob("crown", (0.0, 0.0, 5.35), (2.1, 2.1, 1.6), seed, rings=7, segments=10),
        blob("lobe_a", (1.45, 1.1, 4.4), (1.4, 1.35, 1.2), seed + 1, segments=8),
        blob("lobe_b", (-1.5, -1.05, 4.5), (1.4, 1.35, 1.2), seed + 2, segments=8),
        blob("lobe_c", (1.25, -1.5, 4.9), (1.3, 1.25, 1.1), seed + 3, segments=8),
        blob("lobe_d", (-1.15, 1.5, 4.8), (1.3, 1.3, 1.1), seed + 4, segments=8),
        blob("top", (0.0, 0.2, 6.0), (1.1, 1.1, 0.8), seed + 5, rings=5, segments=7),
    ]


def tree_round_low():
    return broad_low(11)


def tree_autumn_low():
    return broad_low(71)


def tree_tall_low():
    rings = [(2.6, 0.9), (3.7, 2.1), (4.9, 2.4), (6.1, 2.3), (7.3, 2.0), (8.4, 1.5), (9.3, 0.9), (10.3, 0.15)]
    return [
        cylinder("trunk", 0.34, 2.8, (0, 0, 0), M("trunk"), segments=5, top_radius=0.14),
        column("crown", rings, 23, segments=10, jitter=0.08),
        blob("bump_a", (1.5, 0.6, 4.2), (0.9, 0.9, 0.9), 24, segments=8),
        blob("bump_b", (-1.4, -0.9, 6.4), (0.9, 0.9, 0.9), 25, segments=8),
        blob("bump_c", (0.4, 1.5, 8.0), (0.7, 0.7, 0.7), 26, rings=5, segments=7),
    ]


def tree_small_low():
    parts = [
        cylinder("trunk", 0.34, 3.1, (0, 0, 0), M("trunk"), segments=5, top_radius=0.14),
        blob("crown", (0.05, 0.0, 3.8), (1.9, 1.9, 1.0), 37, rings=7, segments=10),
        blob("lobe_a", (1.6, 0.6, 3.3), (1.0, 1.0, 0.8), 38, segments=8),
        blob("lobe_b", (-1.5, -0.7, 3.4), (1.0, 1.0, 0.8), 39, segments=8),
        blob("lobe_c", (0.2, -1.6, 3.2), (0.95, 0.95, 0.75), 40, segments=8),
        blob("lobe_d", (0.3, 0.2, 4.45), (1.0, 1.0, 0.6), 41, rings=5, segments=7),
    ]
    for i in range(3):
        a = i * 2 * math.pi / 3 + 0.3
        parts.append(strut(f"branch{i}", (0.05, 0, 2.0), (1.3 * math.cos(a), 1.3 * math.sin(a), 3.0), 0.08, "trunk", 3, 0.04))
    return parts


def far_tree(crown, trunk_height, trunk_radius):
    return [
        cylinder("trunk", trunk_radius, trunk_height, (0, 0, 0), M("trunk"), segments=4, top_radius=trunk_radius * 0.4),
        blob("crown", *crown, 5, rings=5, segments=8),
    ]


def tree_round_far():
    return far_tree(((0.0, 0.0, 5.0), (2.95, 2.85, 1.9)), 4.0, 0.35)


def tree_autumn_far():
    return far_tree(((0.0, 0.0, 5.0), (2.95, 2.85, 1.9)), 4.0, 0.35)


def tree_tall_far():
    return far_tree(((0.0, 0.0, 6.6), (2.45, 2.45, 3.7)), 3.3, 0.3)


def tree_small_far():
    return far_tree(((0.0, 0.0, 3.72), (2.5, 2.5, 1.28)), 3.1, 0.3)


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


def bush_low():
    return [
        blob("body", (0.0, 0.0, 0.5), (0.85, 0.8, 0.5), 81, rings=4, segments=7),
        blob("lobe_a", (0.5, 0.35, 0.4), (0.55, 0.55, 0.38), 82, rings=3, segments=6),
        blob("lobe_b", (-0.5, -0.3, 0.42), (0.55, 0.5, 0.4), 83, rings=3, segments=6),
    ]


def hedge_low():
    outline = [(-0.42, 0.0), (-0.46, 0.5), (-0.36, 0.95), (-0.15, 1.12), (0.15, 1.12), (0.36, 0.95), (0.46, 0.5), (0.42, 0.0)]
    return [drop_floor(prism("body", outline, "YZ", 2.0, "leaf_dark"))]


def flower_planter_low():
    return [
        drop_floor(block("box", (1.8, 0.62, 0.62), (0, 0, 0.31), "sandstone")),
        block("rim", (1.9, 0.72, 0.08), (0, 0, 0.66), "sandstone_dark"),
        blob("bed", (0, 0, 0.7), (0.85, 0.28, 0.3), 95, rings=4, segments=8, jitter=0.06),
    ]


def drop_top(obj, z):
    bm = bmesh.new()
    bm.from_mesh(obj.data)
    top = [f for f in bm.faces if f.normal.z > 0.99 and all(abs(v.co.z - z) < 1e-3 for v in f.verts)]
    bmesh.ops.delete(bm, geom=top, context="FACES_ONLY")
    bm.to_mesh(obj.data)
    bm.free()
    return obj


def furniture(parts, capped_at=None):
    """Low parts without ground faces and, for a post that ends under another part, without that cap."""
    return lambda: [drop_top(drop_floor(part), capped_at) if capped_at else drop_floor(part) for part in parts(detailed=False)]


LOW = {
    "lamp_post": (lamp_post_low, 0.08, 1.0),
    "phone_box": (phone_box_low, 0.1, 1.3),
    "post_box": (post_box_low, 0.08, 1.2),
    "bench": (bench_low, 0.1, 1.0),
    "bus_stop": (bus_stop_low, 0.1, 1.0),
    "planter": (planter_low, 0.15, 1.0),
    "stall": (stall_low, 0.12, 1.3),
    "bin": (bin_low, 0.06, 1.2),
    "bollard": (bollard_low, 0.06, 1.2),
    "tree_round": (tree_round_low, 0.5, 0.2),
    "tree_autumn": (tree_autumn_low, 0.5, 0.2),
    "tree_tall": (tree_tall_low, 0.5, 0.2),
    "tree_small": (tree_small_low, 0.5, 0.2),
    "tree_round_far": (tree_round_far, 0.6, 0.04),
    "tree_autumn_far": (tree_autumn_far, 0.6, 0.04),
    "tree_tall_far": (tree_tall_far, 0.6, 0.04),
    "tree_small_far": (tree_small_far, 0.6, 0.04),
    "bush": (bush_low, 0.2, 0.5),
    "hedge": (hedge_low, 0.15, 0.7),
    "flower_planter": (flower_planter_low, 0.15, 1.0),
    "traffic_light": (furniture(traffic_light_parts), 0.06, 1.0),
    "guard_rail": (furniture(guard_rail_parts), 0.06, 1.0),
    "street_sign": (furniture(street_sign_parts, capped_at=2.3), 0.05, 1.0),
    "banner_pole": (furniture(banner_pole_parts), 0.08, 1.0),
    "bike_rack": (furniture(bike_rack_parts), 0.1, 1.0),
    "cafe_set": (furniture(cafe_set_parts), 0.06, 0.3),
    "parasol": (furniture(parasol_parts), 0.08, 0.1),
    "a_board": (furniture(a_board_parts), 0.04, 0.4),
    "crate_stack": (furniture(crate_stack_parts), 0.05, 0.3),
    "barrel": (furniture(barrel_parts), 0.05, 0.25),
    "flower_cart": (furniture(flower_cart_parts), 0.06, 0.3),
    **{role: ((lambda role=role: signal_lamp(role)), 0.03, 12.0) for role in SIGNAL_LENSES},
}
"""name -> (low builder, cage extrusion in metres, texel density weight)."""

BAKE_SOURCE = {"tree_round_far": "tree_round", "tree_autumn_far": "tree_autumn", "tree_tall_far": "tree_tall", "tree_small_far": "tree_small"}
"""Far LODs bake from the high model of the tree they stand in for."""


def bake_materials(image):
    mats = {}
    for name, glow in (("props_atlas", False), ("props_glow", True)):
        mat = bpy.data.materials.new(f"{name}_bake")
        mat.use_nodes = True
        nodes, links = mat.node_tree.nodes, mat.node_tree.links
        bsdf = nodes["Principled BSDF"]
        tex = nodes.new("ShaderNodeTexImage")
        tex.image = image
        tex.interpolation = "Closest"
        links.new(tex.outputs["Color"], bsdf.inputs["Base Color"])
        if glow:
            links.new(tex.outputs["Color"], bsdf.inputs["Emission Color"])
            bsdf.inputs["Emission Strength"].default_value = 1.0
        nodes.active = tex
        mats[glow] = mat
    return mats


def export_materials():
    mats = {}
    for name, glow in (("props_atlas", False), ("props_glow", True)):
        mat = bpy.data.materials.new(name)
        mat.use_nodes = True
        bsdf = mat.node_tree.nodes["Principled BSDF"]
        bsdf.inputs["Base Color"].default_value = (1, 1, 1, 1)
        bsdf.inputs["Roughness"].default_value = 0.8
        if glow:
            bsdf.inputs["Emission Color"].default_value = (1, 1, 1, 1)
            bsdf.inputs["Emission Strength"].default_value = 1.0
        mats[glow] = mat
    return mats


TINT_ATTRIBUTE = "_tint"
BARK_PARTS = ("trunk", "branch")


def mark_bark(parts):
    """`_tint` per vertex: 0 on trunk and branches, 1 elsewhere, so an instance tint colours only the crown."""
    for part in parts:
        mask = part.data.attributes.new(TINT_ATTRIBUTE, "FLOAT", "POINT")
        value = 0.0 if part.name.startswith(BARK_PARTS) else 1.0
        mask.data.foreach_set("value", [value] * len(part.data.vertices))
    return parts


def build_low(name, parts):
    obj = join(name, mark_bark(parts) if name.startswith("tree") else parts)
    triangulate_ngons(obj)
    roles = [obj.data.materials[p.material_index].name for p in obj.data.polygons]
    flags = [role in GLOW_ROLES for role in roles]
    obj.data.materials.clear()
    obj.data.materials.append(M("iron"))
    obj.data.materials.append(M("glow"))
    for poly, lit in zip(obj.data.polygons, flags):
        poly.material_index = 1 if lit else 0
    return obj, roles


def set_materials(obj, mats):
    obj.data.materials[0] = mats[False]
    obj.data.materials[1] = mats[True]


def swatch_texels(path, regions):
    """role -> UV of the centre of a flat window of the role's colour inside its prop's region.

    Tries the widest window first, so the colour survives the smaller KTX2 levels; falls back to the
    texel whose colour distance plus spread is lowest."""
    image = bpy.data.images.load(path)
    width, height = image.size
    pixels = np.empty(width * height * 4, dtype=np.float32)
    image.pixels.foreach_get(pixels)
    bpy.data.images.remove(image)
    rgb = pixels.reshape(height, width, 4)[:, :, :3]
    texels = {}
    for role, (prop, color) in SWATCHES.items():
        x, y, side = regions[prop]
        crop = rgb[y : y + side, x : x + side]
        target = np.array([int(color[i : i + 2], 16) / 255 for i in (1, 3, 5)], dtype=np.float32)
        for window in SWATCH_WINDOWS:
            size = 2 * window + 1
            windows = sliding_window_view(crop, (size, size), axis=(0, 1))
            centre = crop[window : side - window, window : side - window]
            spread = np.abs(windows - centre[..., None, None]).max(axis=(2, 3, 4))
            distance = np.abs(centre - target).sum(axis=2)
            fit = (spread <= SWATCH_SPREAD) & (distance <= SWATCH_DISTANCE)
            score = np.where(fit, distance, np.inf) if fit.any() else distance + spread
            row, col = np.unravel_index(np.argmin(score), score.shape)
            if fit.any():
                break
        px, py = x + window + col, y + window + row
        print(f"[atlas] swatch {role}: texel {px},{py} window {window} spread {spread[row, col]:.3f} colour {np.round(centre[row, col] * 255)}")
        texels[role] = ((px + 0.5) / width, (py + 0.5) / height)
    return texels


def build_swatched(name, texels):
    obj, roles = build_low(name, SWATCHED[name]())
    uvs = obj.data.uv_layers.new(name="UVMap")
    for poly, role in zip(obj.data.polygons, roles):
        poly.use_smooth = True
        for loop in poly.loop_indices:
            uvs.data[loop].uv = texels[role]
    return obj


def surface_area(obj):
    return sum(p.area for p in obj.data.polygons)


def layout(weights):
    """Square regions, side proportional to sqrt(weight), skyline-packed into the atlas. -> {name: (x, y, side)}"""
    order = sorted(weights, key=weights.get, reverse=True)

    def place(scale):
        skyline, spots = [(0, ATLAS, 0)], {}
        for name in order:
            side = int(math.sqrt(weights[name]) * scale) + GAP
            best = None
            for i, (x, _, _) in enumerate(skyline):
                if x + side > ATLAS:
                    break
                top = max(h for sx, w, h in skyline[i:] if sx < x + side)
                if top + side <= ATLAS and (best is None or top < best[1]):
                    best = (x, top)
            if best is None:
                return None
            x, top = best
            spots[name] = (x + GAP, top + GAP, side - GAP)
            covered = [(sx, w, h) for sx, w, h in skyline if sx + w <= x or sx >= x + side]
            for sx, w, h in skyline:
                if sx < x < sx + w:
                    covered.append((sx, x - sx, h))
                if sx < x + side < sx + w:
                    covered.append((x + side, sx + w - x - side, h))
            skyline = sorted([*covered, (x, side, top + side)])
        return spots

    low, high = 1.0, 2000.0
    while high - low > 0.25:
        mid = (low + high) / 2
        low, high = (mid, high) if place(mid) else (low, mid)
    print(f"[atlas] layout scale {low:.2f}")
    return place(low)


def select_only(*objects, active=None):
    bpy.ops.object.select_all(action="DESELECT")
    for obj in objects:
        obj.select_set(True)
    bpy.context.view_layer.objects.active = active or objects[0]


def unwrap(obj, region):
    x, y, side = region
    select_only(obj)
    obj.data.uv_layers.new(name="UVMap")
    bpy.ops.object.mode_set(mode="EDIT")
    bpy.ops.mesh.select_all(action="SELECT")
    bpy.ops.uv.smart_project(angle_limit=math.radians(60), island_margin=0.0, scale_to_bounds=False)
    bpy.ops.uv.select_all(action="SELECT")
    bpy.ops.uv.pack_islands(rotate=True, scale=True, margin_method="FRACTION", margin=PAD / side)
    bpy.ops.object.mode_set(mode="OBJECT")
    for loop in obj.data.uv_layers.active.data:
        u, v = loop.uv
        loop.uv = ((x + u * side) / ATLAS, (y + v * side) / ATLAS)


def bake_source(high, ao_distance):
    for slot in high.material_slots:
        mat = slot.material
        nodes, links = mat.node_tree.nodes, mat.node_tree.links
        bsdf = nodes.get("Principled BSDF")
        if bsdf is None:
            for node in nodes:
                if node.bl_idname == "ShaderNodeAmbientOcclusion":
                    node.inputs["Distance"].default_value = ao_distance
            continue
        out = nodes["Material Output"]
        emit = nodes.new("ShaderNodeEmission")
        strength = bsdf.inputs["Emission Strength"].default_value
        if strength > 0:
            emit.inputs["Color"].default_value = bsdf.inputs["Emission Color"].default_value
        else:
            ao = nodes.new("ShaderNodeAmbientOcclusion")
            ao.only_local = True
            ao.samples = 16
            ao.inputs["Distance"].default_value = ao_distance
            shade = nodes.new("ShaderNodeMath")
            shade.operation = "MULTIPLY_ADD"
            links.new(ao.outputs["AO"], shade.inputs[0])
            shade.inputs[1].default_value = AO_STRENGTH
            shade.inputs[2].default_value = 1 - AO_STRENGTH
            tint = nodes.new("ShaderNodeVectorMath")
            tint.operation = "SCALE"
            tint.inputs[0].default_value = bsdf.inputs["Base Color"].default_value[:3]
            links.new(shade.outputs["Value"], tint.inputs["Scale"])
            links.new(tint.outputs["Vector"], emit.inputs["Color"])
        nodes.remove(bsdf)
        links.new(emit.outputs["Emission"], out.inputs["Surface"])


def bake(low, high, extrusion, ao_distance):
    """Bake twice into the same pixels: a wide cage first, so rays the tight cage misses keep a colour."""
    bake_source(high, ao_distance)
    select_only(high, low, active=low)
    for cage, reach in ((extrusion * 4, extrusion * 12), (extrusion, extrusion * 3)):
        bpy.ops.object.bake(
            type="EMIT",
            use_selected_to_active=True,
            cage_extrusion=cage,
            max_ray_distance=reach,
            margin=MARGIN,
            margin_type="EXTEND",
            use_clear=False,
            target="IMAGE_TEXTURES",
        )


def export_glb(path, obj, texcoords=True):
    select_only(obj)
    bpy.ops.export_scene.gltf(
        filepath=path,
        export_format="GLB",
        use_selection=True,
        export_apply=True,
        export_yup=True,
        export_texcoords=texcoords,
        export_attributes=True,
        export_normals=True,
        export_materials="EXPORT",
        export_extras=False,
        export_animations=False,
        export_cameras=False,
        export_lights=False,
    )
    return os.path.getsize(path)


def save_atlas(image, folder):
    scene = bpy.context.scene
    scene.view_settings.view_transform = "Standard"
    settings = scene.render.image_settings
    settings.file_format = "PNG"
    settings.color_mode = "RGB"
    image.save_render(ATLAS_PNG, scene=scene)
    sizes = {}
    for size in KTX2_SIZES:
        path = os.path.join(folder, f"props_atlas-{size}.ktx2")
        subprocess.run([KTX2_ENCODER, "color", ATLAS_PNG, path, str(size)], check=True)
        sizes[os.path.basename(path)] = os.path.getsize(path)
    return sizes


def street_sheet(path, objects):
    widths = [max(o.dimensions.x, o.dimensions.y) for o in objects]
    gap = 0.6
    total = sum(widths) + gap * (len(widths) - 1)
    direction = Vector((-math.sin(math.radians(30)), math.cos(math.radians(30)), 0))
    cursor = -total / 2
    for obj, w in zip(objects, widths):
        obj.location = direction * (cursor + w / 2)
        cursor += w + gap
    tallest = max(o.dimensions.z for o in objects)
    distance = max(total * 1.4, tallest * 3)
    bpy.context.scene.render.engine = "BLENDER_EEVEE"
    preview(path, (distance, distance * 0.28, tallest * 0.45), 1, 1600)


def main():
    args = sys.argv[sys.argv.index("--") + 1 :]
    models, textures = args[0], args[1]
    previews = args[args.index("--preview") + 1] if "--preview" in args else None
    for folder in (models, textures, previews):
        if folder:
            os.makedirs(folder, exist_ok=True)
    reset()
    scene = bpy.context.scene
    scene.render.engine = "CYCLES"
    scene.cycles.device = "CPU"
    scene.cycles.samples = 24
    highs, lows = {}, {}
    for name in LOW:
        highs[name] = HIGH[BAKE_SOURCE.get(name, name)]()
        highs[name].name = f"{name}_high"
        lows[name], _ = build_low(name, LOW[name][0]())
        if previews:
            export_glb(os.path.join(previews, f"high-{name}.glb"), highs[name], texcoords=False)
    regions = layout({name: surface_area(low) * LOW[name][2] for name, low in lows.items()})
    print(f"[atlas] atlas {ATLAS} px")
    with open(ATLAS_LAYOUT, "w") as out:
        json.dump({name: {"x": x, "y": ATLAS - y - side, "side": side} for name, (x, y, side) in regions.items()}, out, indent=2)
        out.write("\n")
    image = bpy.data.images.new("props_atlas", ATLAS, ATLAS, alpha=False)
    image.generated_color = UNBAKED
    bake_mats = bake_materials(image)
    for name, low in lows.items():
        unwrap(low, regions[name])
        set_materials(low, bake_mats)
    for name, low in lows.items():
        extrusion = LOW[name][1]
        bake(low, highs[name], extrusion, 0.6 if name.startswith("tree") else 0.25)
    for name, low in lows.items():
        x, y, side = regions[name]
        print(f"[atlas] {name}: {triangles([highs[name]])} -> {triangles([low])} tris, region {side}px at {x},{y}")
    for file, size in save_atlas(image, textures).items():
        print(f"[atlas] {file} {size / 1024:.1f} KB")
    if previews:
        for name, low in lows.items():
            export_glb(os.path.join(previews, f"low-{name}.glb"), low)
    texels = swatch_texels(ATLAS_PNG, regions)
    swatched = {name: build_swatched(name, texels) for name in SWATCHED}
    bake_vertex_ao([*lows.values(), *swatched.values()])
    for far, near in BAKE_SOURCE.items():
        match_far_ao(lows[far], lows[near])
    plain = export_materials()
    for name, low in {**lows, **swatched}.items():
        set_materials(low, plain)
        size = export_glb(os.path.join(models, f"{name}.glb"), low)
        print(f"[atlas] {name}.glb {size / 1024:.1f} KB, {triangles([low])} tris")
    if previews:
        for name, low in lows.items():
            set_materials(low, bake_mats)
        for high in highs.values():
            bpy.data.objects.remove(high)
        street_sheet(os.path.join(previews, "atlas-street"), [lows[n] for n in SHEET])


SHEET = ["tree_small", "lamp_post", "phone_box", "post_box", "bench", "bus_stop", "tree_round", "planter", "stall", "bin", "bollard", "tree_tall", "tree_autumn", "bush", "hedge", "flower_planter", "tree_round_far", "traffic_light", "guard_rail", "street_sign", "banner_pole", "bike_rack", "cafe_set", "parasol", "a_board", "crate_stack", "barrel", "flower_cart"]

if __name__ == "__main__":
    main()
