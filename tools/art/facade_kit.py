"""Taxiworld facade kit: real 3D windows, doors and shopfronts for building walls near the camera.

Run: Blender --background --factory-startup --python tools/art/facade_kit.py -- <out_dir>
Writes <out_dir>/facade_kit.glb with five roots: kit_window, kit_window_arched (4 x 3.5 m bays),
kit_door, kit_shopfront, kit_sign (4 x 4.2 m bays). Each root is one flat-shaded mesh, origin at the
bottom centre of the bay on the wall plane (x = 0), Blender X out of the wall, width along Y from -2 to +2,
nothing further out than x = 0.3 or deeper than x = -0.05. Faces turned into the wall are dropped.
kit_sign is white so the client can tint it. Budget: 150 triangles per root, 20 for kit_sign.
"""

import itertools
import math
import os
import sys

import bmesh
from mathutils import Vector

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

from citykit import _object, export, material, reset  # noqa: E402

PALETTE = {
    "frame": ("#F7F5EE", 0.6),
    "glass": ("#2E4A6E", 0.25),
    "glint": ("#7FA8CF", 0.25),
    "shop_frame": ("#1F2A44", 0.5),
    "shop_glass": ("#8FC3E6", 0.2),
    "shop_glare": ("#D6EEFB", 0.2),
    "door_paint": ("#23395B", 0.45),
    "door_wood": ("#6B4426", 0.7),
    "gold": ("#E8B84A", 0.4),
    "step": ("#CFC8BC", 0.9),
    "sign": ("#FFFFFF", 0.6),
}

LIMIT = {"kit_window": 150, "kit_window_arched": 150, "kit_door": 150, "kit_shopfront": 150, "kit_sign": 20}


def M(role):
    color, roughness = PALETTE[role]
    return material(role, color, roughness)


class Piece:
    def __init__(self):
        self.bm = bmesh.new()
        self.roles = []

    def face(self, points, role, facing=None):
        face = self.bm.faces.new([self.bm.verts.new(p) for p in points])
        if role not in self.roles:
            self.roles.append(role)
        face.material_index = self.roles.index(role)
        face.normal_update()
        if facing is not None and face.normal.dot(Vector(facing)) < 0:
            face.normal_flip()
        return face

    def pane(self, outline, x, role):
        return self.face([(x, y, z) for y, z in outline], role, (1, 0, 0))

    def prism(self, outline, axis, lo, hi, role):
        place = {
            "X": lambda u, v, w: (w, u, v),
            "Y": lambda u, v, w: (u, w, v),
        }[axis]
        low = [place(u, v, lo) for u, v in outline]
        high = [place(u, v, hi) for u, v in outline]
        centre = sum((Vector(p) for p in low + high), Vector()) / (2 * len(outline))
        faces = [low, high]
        n = len(outline)
        faces += [[low[j], low[(j + 1) % n], high[(j + 1) % n], high[j]] for j in range(n)]
        for points in faces:
            mid = sum((Vector(p) for p in points), Vector()) / len(points)
            self.face(points, role, mid - centre)

    def box(self, y, z, x, role):
        outline = [(y[0], z[0]), (y[1], z[0]), (y[1], z[1]), (y[0], z[1])]
        self.prism(outline, "X", x[0], x[1], role)

    def ring(self, loop, profile, role, closed=True):
        loops = [[(x, y, z) for y, z in loop(e)] for x, e in profile]
        n = len(loops[0])
        faces = []
        for a, b in itertools.pairwise(loops):
            for j in range(n if closed else n - 1):
                k = (j + 1) % n
                faces.append(self.face([a[j], a[k], b[k], b[j]], role))
        if sum(f.normal.x * f.calc_area() for f in faces) < 0:
            for f in faces:
                f.normal_flip()

    def build(self, name):
        cull = [
            f for f in self.bm.faces if f.normal.x < -0.5 or (f.normal.z < -0.5 and f.calc_center_median().z < 0.001)
        ]
        bmesh.ops.delete(self.bm, geom=cull, context="FACES")
        bmesh.ops.remove_doubles(self.bm, verts=self.bm.verts, dist=0.0005)
        obj = _object(name, self.bm, None)
        for role in self.roles:
            obj.data.materials.append(M(role))
        bm = bmesh.new()
        bm.from_mesh(obj.data)
        bmesh.ops.triangulate(
            bm, faces=[f for f in bm.faces if len(f.verts) > 4], quad_method="FIXED", ngon_method="EAR_CLIP"
        )
        bm.to_mesh(obj.data)
        bm.free()
        return obj


def rect(half, bottom, top):
    return lambda e: [(-half - e, bottom - e), (half + e, bottom - e), (half + e, top + e), (-half - e, top + e)]


def arched(half, bottom, spring, steps=7, open_bottom=False):
    def loop(e):
        r = half + e
        arc = [
            (r * math.cos(math.pi * i / steps), spring + r * math.sin(math.pi * i / steps)) for i in range(steps + 1)
        ]
        foot = bottom if open_bottom else bottom - e
        return [(r, foot), *arc, (-r, foot)]

    return loop


def arch_cap(half, spring, steps=7):
    return [
        (half * math.cos(math.pi * i / steps), spring + half * math.sin(math.pi * i / steps)) for i in range(steps + 1)
    ]


def glinted(piece, half, bottom, top, x, glass, glint):
    w = 2 * half
    lo, hi = -half + 0.15 * w, -half + 0.4 * w
    up_lo, up_hi = -half + 0.55 * w, -half + 0.8 * w
    piece.pane([(-half, bottom), (lo, bottom), (up_lo, top), (-half, top)], x, glass)
    piece.pane([(lo, bottom), (hi, bottom), (up_hi, top), (up_lo, top)], x, glint)
    piece.pane([(hi, bottom), (half, bottom), (half, top), (up_hi, top)], x, glass)


def sill(piece, half, z, role="frame"):
    profile = [(0, z), (0.2, z), (0.2, z + 0.06), (0.14, z + 0.12), (0, z + 0.12)]
    piece.prism(profile, "Y", -half, half, role)


def lintel(piece, half, z, role="frame"):
    profile = [(0, z), (0.13, z), (0.13, z + 0.16), (0.08, z + 0.21), (0, z + 0.21)]
    piece.prism(profile, "Y", -half, half, role)


WINDOW_HALF = 0.85
WINDOW_BOTTOM = 0.66
WINDOW_TOP = 2.8
WINDOW_FRAME = 0.16
WINDOW_PROFILE = [(0.0, WINDOW_FRAME), (0.1, WINDOW_FRAME), (0.14, WINDOW_FRAME - 0.04), (0.14, 0.0), (0.03, 0.0)]


def sash_bars(piece, top, mid):
    piece.box((-0.035, 0.035), (WINDOW_BOTTOM, top), (0.03, 0.075), "frame")
    piece.box((-WINDOW_HALF, WINDOW_HALF), (mid - 0.055, mid + 0.055), (0.03, 0.09), "frame")


def kit_window():
    piece = Piece()
    piece.ring(rect(WINDOW_HALF, WINDOW_BOTTOM, WINDOW_TOP), WINDOW_PROFILE, "frame")
    glinted(piece, WINDOW_HALF, WINDOW_BOTTOM, WINDOW_TOP, 0.03, "glass", "glint")
    sash_bars(piece, WINDOW_TOP, (WINDOW_BOTTOM + WINDOW_TOP) / 2)
    sill(piece, WINDOW_HALF + 0.3, WINDOW_BOTTOM - WINDOW_FRAME - 0.12)
    lintel(piece, WINDOW_HALF + 0.3, WINDOW_TOP + WINDOW_FRAME)
    piece.box((-0.15, 0.15), (WINDOW_TOP + 0.08, WINDOW_TOP + 0.45), (0.0, 0.17), "frame")
    return piece.build("kit_window")


def kit_window_arched():
    spring = 2.2
    piece = Piece()
    piece.ring(arched(WINDOW_HALF, WINDOW_BOTTOM, spring), WINDOW_PROFILE, "frame")
    glinted(piece, WINDOW_HALF, WINDOW_BOTTOM, spring, 0.03, "glass", "glint")
    piece.pane(arch_cap(WINDOW_HALF, spring), 0.03, "glass")
    sash_bars(piece, spring + WINDOW_HALF, (WINDOW_BOTTOM + spring) / 2)
    sill(piece, WINDOW_HALF + 0.3, WINDOW_BOTTOM - WINDOW_FRAME - 0.12)
    apex = spring + WINDOW_HALF + WINDOW_FRAME
    piece.box((-0.15, 0.15), (apex - 0.28, apex + 0.12), (0.0, 0.18), "frame")
    return piece.build("kit_window_arched")


def kit_door():
    half, sill_z, spring, frame = 0.6, 0.3, 2.75, 0.22
    profile = [(0.0, frame), (0.12, frame), (0.17, frame - 0.05), (0.17, 0.0), (0.01, 0.0)]
    piece = Piece()
    piece.box((-1.0, 1.0), (0.0, 0.15), (0.0, 0.3), "step")
    piece.box((-0.9, 0.9), (0.15, sill_z), (0.0, 0.17), "step")
    piece.ring(arched(half, sill_z, spring, open_bottom=True), profile, "frame", closed=False)
    piece.pane([(-half, sill_z), (half, sill_z), (half, spring - 0.1), (-half, spring - 0.1)], 0.01, "door_paint")
    piece.box((-half, half), (spring - 0.1, spring + 0.02), (0.01, 0.06), "frame")
    piece.pane(arch_cap(half, spring + 0.02), 0.01, "glass")
    piece.box((-0.42, 0.42), (0.55, 1.35), (0.01, 0.06), "door_paint")
    piece.box((-0.42, 0.42), (1.55, 2.5), (0.01, 0.06), "door_paint")
    piece.box((0.36, 0.44), (1.4, 1.5), (0.01, 0.09), "gold")
    return piece.build("kit_door")


def kit_shopfront():
    glass_y, glass_z = (-1.7, 0.56), (0.55, 3.3)
    door_y, door_top = (0.76, 1.7), 3.3
    frame = 0.1
    profile = [(0.0, frame), (0.1, frame), (0.1, 0.0), (0.03, 0.0)]
    piece = Piece()
    half, mid = (glass_y[1] - glass_y[0]) / 2, (glass_y[0] + glass_y[1]) / 2

    def shop_loop(e):
        return [(mid + y, z) for y, z in rect(half, *glass_z)(e)]

    def door_loop(e):
        return [
            (door_y[1] + e, 0.0),
            (door_y[1] + e, door_top + e),
            (door_y[0] - e, door_top + e),
            (door_y[0] - e, 0.0),
        ]

    piece.ring(shop_loop, profile, "shop_frame")
    riser = [(0, 0), (0.12, 0), (0.12, glass_z[0] - frame - 0.04), (0.08, glass_z[0] - frame), (0, glass_z[0] - frame)]
    piece.prism(riser, "Y", glass_y[0] - frame, glass_y[1] + frame, "shop_frame")
    w = glass_y[1] - glass_y[0]
    y0 = glass_y[0]
    b, t = glass_z
    piece.pane([(y0, b), (y0 + 0.1 * w, b), (y0 + 0.36 * w, t), (y0, t)], 0.03, "shop_glass")
    piece.pane([(y0 + 0.1 * w, b), (y0 + 0.24 * w, b), (y0 + 0.5 * w, t), (y0 + 0.36 * w, t)], 0.03, "shop_glare")
    piece.pane([(y0 + 0.24 * w, b), (glass_y[1], b), (glass_y[1], t), (y0 + 0.5 * w, t)], 0.03, "shop_glass")
    piece.box((mid - 0.04, mid + 0.04), glass_z, (0.03, 0.08), "shop_frame")
    piece.box(glass_y, (2.68, 2.76), (0.03, 0.07), "shop_frame")
    piece.ring(door_loop, profile, "shop_frame", closed=False)
    dy0, dy1 = door_y
    gy0, gy1, gz0, gz1 = dy0 + 0.14, dy1 - 0.14, 1.2, door_top - 0.25
    piece.pane([(dy0, 0.0), (dy1, 0.0), (dy1, gz0), (dy0, gz0)], 0.03, "door_wood")
    piece.pane([(dy0, gz1), (dy1, gz1), (dy1, door_top), (dy0, door_top)], 0.03, "door_wood")
    piece.pane([(dy0, gz0), (gy0, gz0), (gy0, gz1), (dy0, gz1)], 0.03, "door_wood")
    piece.pane([(gy1, gz0), (dy1, gz0), (dy1, gz1), (gy1, gz1)], 0.03, "door_wood")
    piece.pane([(gy0, gz0), (gy1, gz0), (gy1, gz1), (gy0, gz1)], 0.03, "shop_glass")
    piece.box((dy0 + 0.06, dy0 + 0.11), (0.95, 1.15), (0.03, 0.09), "gold")
    for side in (-1, 1):
        piece.box(sorted((side * 1.8, side * 2.0)), (0.0, 4.02), (0.0, 0.16), "frame")
    cornice = [(0, 4.02), (0.12, 4.02), (0.24, 4.12), (0.24, 4.2), (0, 4.2)]
    piece.prism(cornice, "Y", -2.0, 2.0, "frame")
    return piece.build("kit_shopfront")


def kit_sign():
    z0, z1 = 3.4, 4.0
    profile = [(0, z0), (0.08, z0), (0.12, z0 + 0.04), (0.12, z1 - 0.04), (0.08, z1), (0, z1)]
    piece = Piece()
    piece.prism(profile, "Y", -1.8, 1.8, "sign")
    return piece.build("kit_sign")


MODELS = {
    "kit_window": kit_window,
    "kit_window_arched": kit_window_arched,
    "kit_door": kit_door,
    "kit_shopfront": kit_shopfront,
    "kit_sign": kit_sign,
}


def triangle_count(obj):
    return sum(len(p.vertices) - 2 for p in obj.data.polygons)


def main():
    reset()
    roots = [build() for build in MODELS.values()]
    for root in roots:
        tris = triangle_count(root)
        low = [min(v.co[i] for v in root.data.vertices) for i in range(3)]
        high = [max(v.co[i] for v in root.data.vertices) for i in range(3)]
        print(
            f"[facade_kit] {root.name} {tris} tris x {low[0]:.2f}..{high[0]:.2f} y {low[1]:.2f}..{high[1]:.2f} z {low[2]:.2f}..{high[2]:.2f}"
        )
        if tris > LIMIT[root.name] or high[0] > 0.3001 or low[0] < -0.0501 or high[1] > 2.0001 or low[1] < -2.0001:
            raise SystemExit(f"{root.name} breaks the facade kit contract")
    export("facade_kit", roots)


main()
