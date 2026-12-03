"""Taxiworld facade kit: the 3D source the facade atlas is baked from (see facade_bake.py).

Run: Blender --background --factory-startup --python tools/art/facade_kit.py -- <out_dir>
Writes <out_dir>/facade_kit.glb with one root per baked atlas row plus kit_door and kit_sign:
kit_window, kit_window_arched, kit_classical, kit_curtain, kit_office (4 x 3.5 m bays), kit_shopfront,
kit_door, kit_sign (4 x 4.2 m bays), kit_gothic (4 x 5.25 m), kit_dormer (a 4 x 2.8 m bay of mansard slope,
unrolled, with one dormer) and kit_louvre (a 4 x 2.8 m plant-room face: two louvre panels and a steel door).
Each root is one flat-shaded mesh, origin at the bottom centre of the bay on the wall plane (x = 0), Blender X out
of the wall, width along Y from -2 to +2, nothing further out than x = 0.3 or deeper than x = -RECESS. Faces turned into the wall are dropped.
Bay roots carry their own wall (material `wall`): the bay rectangle at x = 0 with the window openings cut out,
plus the reveals that line each opening back to the recessed glass. The bake turns `wall` into a shadow catcher,
so the building's own colour shows there in game. kit_sign is white so the client can tint it.
"""

import itertools
import math
import os
import sys

import bmesh
from mathutils import Vector
from mathutils.geometry import tessellate_polygon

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
    "wall": ("#B9A58E", 0.9),
    "stone": ("#F2E2B8", 0.8),
    "gothic_glass": ("#2A3A5C", 0.25),
    "curtain_glass": ("#3F7FC0", 0.15),
    "curtain_glint": ("#9CCFF5", 0.15),
    "office_glass": ("#4F86BB", 0.2),
    "office_blind": ("#8FC0E8", 0.5),
    "lead": ("#6E737A", 0.55),
    "steel": ("#9A9EA3", 0.45),
    "vent": ("#2E3136", 0.9),
}

LIMIT = {"kit_door": 150, "kit_sign": 20}
BAY_LIMIT = 600


def M(role):
    color, roughness = PALETTE[role]
    return material(role, color, roughness)


class Piece:
    def __init__(self):
        self.bm = bmesh.new()
        self.roles = []
        self.holes = []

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

    def opening(self, loop, depth=None):
        depth = RECESS if depth is None else depth
        outline = loop(0)
        self.holes.append(outline)
        cy = sum(y for y, _ in outline) / len(outline)
        cz = sum(z for _, z in outline) / len(outline)
        for (ay, az), (by, bz) in zip(outline, outline[1:] + outline[:1]):
            facing = (0, cy - (ay + by) / 2, cz - (az + bz) / 2)
            self.face([(0, ay, az), (0, by, bz), (-depth, by, bz), (-depth, ay, az)], "wall", facing)

    def wall(self, height):
        outer = [(-BAY_HALF, 0), (BAY_HALF, 0), (BAY_HALF, height), (-BAY_HALF, height)]
        loops = [outer, *self.holes]
        points = [(0, y, z) for loop in loops for y, z in loop]
        for triangle in tessellate_polygon([[Vector((y, z, 0)) for y, z in loop] for loop in loops]):
            self.face([points[i] for i in triangle], "wall", (1, 0, 0))

    def build(self, name, height=None):
        if height is not None:
            self.wall(height)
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


def glinted_span(piece, left, right, bottom, top, x, glass, glint):
    w = right - left
    lo, hi = left + 0.15 * w, left + 0.4 * w
    up_lo, up_hi = left + 0.55 * w, left + 0.8 * w
    piece.pane([(left, bottom), (lo, bottom), (up_lo, top), (left, top)], x, glass)
    piece.pane([(lo, bottom), (hi, bottom), (up_hi, top), (up_lo, top)], x, glint)
    piece.pane([(hi, bottom), (right, bottom), (right, top), (up_hi, top)], x, glass)


def glinted(piece, half, bottom, top, x, glass, glint):
    glinted_span(piece, -half, half, bottom, top, x, glass, glint)


RECESS = 0.15
BAY_HALF = 2.0
SASH_FRAME = 0.07
ARCHITRAVE = [(0.0, 0.14), (0.07, 0.14), (0.09, 0.11), (0.09, 0.0), (0.0, 0.0)]


def sash_frame(depth=RECESS):
    return [(-depth, -SASH_FRAME), (-depth + 0.07, -SASH_FRAME), (-depth + 0.07, 0.0)]


def pointed(half, bottom, spring, steps=5):
    def loop(e):
        radius = 2 * half + e
        reach = math.acos(half / radius)
        right = [
            (-half + radius * math.cos(reach * i / steps), spring + radius * math.sin(reach * i / steps))
            for i in range(steps + 1)
        ]
        left = [(-y, z) for y, z in reversed(right[:-1])]
        return [(-(half + e), bottom - e), (half + e, bottom - e), *right, *left]

    return loop


def shifted(loop, centre):
    return lambda e: [(y + centre, z) for y, z in loop(e)]


def sill(piece, half, z, role="frame"):
    profile = [(0, z), (0.14, z), (0.14, z + 0.09), (0.11, z + 0.14), (0, z + 0.14)]
    piece.prism(profile, "Y", -half, half, role)


def lintel(piece, half, z, role="frame"):
    profile = [(0, z), (0.16, z), (0.16, z + 0.18), (0.1, z + 0.26), (0, z + 0.26)]
    piece.prism(profile, "Y", -half, half, role)


WINDOW_HALF = 0.85
WINDOW_BOTTOM = 0.66
WINDOW_TOP = 2.8


def sash_bars(piece, half, bottom, top, mid, depth=RECESS):
    piece.box((-0.035, 0.035), (bottom, top), (-depth + 0.02, -depth + 0.065), "frame")
    piece.box((-half, half), (mid - 0.05, mid + 0.05), (-depth + 0.02, -depth + 0.055), "frame")


def recessed_window(piece, loop):
    piece.opening(loop)
    piece.ring(loop, ARCHITRAVE, "frame")
    piece.ring(loop, sash_frame(), "frame")


def kit_window():
    inner = WINDOW_HALF - SASH_FRAME
    piece = Piece()
    recessed_window(piece, rect(WINDOW_HALF, WINDOW_BOTTOM, WINDOW_TOP))
    glinted(piece, inner, WINDOW_BOTTOM + SASH_FRAME, WINDOW_TOP - SASH_FRAME, -RECESS + 0.02, "glass", "glint")
    sash_bars(piece, WINDOW_HALF, WINDOW_BOTTOM, WINDOW_TOP, (WINDOW_BOTTOM + WINDOW_TOP) / 2)
    sill(piece, WINDOW_HALF + 0.28, WINDOW_BOTTOM - 0.14)
    lintel(piece, WINDOW_HALF + 0.3, WINDOW_TOP + 0.14)
    piece.box((-0.16, 0.16), (WINDOW_TOP + 0.06, WINDOW_TOP + 0.5), (0.0, 0.2), "frame")
    return piece.build("kit_window", 3.5)


def kit_window_arched():
    spring = 2.2
    inner = WINDOW_HALF - SASH_FRAME
    piece = Piece()
    recessed_window(piece, arched(WINDOW_HALF, WINDOW_BOTTOM, spring))
    glinted(piece, inner, WINDOW_BOTTOM + SASH_FRAME, spring, -RECESS + 0.02, "glass", "glint")
    piece.pane(arch_cap(inner, spring), -RECESS + 0.02, "glass")
    sash_bars(piece, WINDOW_HALF, WINDOW_BOTTOM, spring + inner, (WINDOW_BOTTOM + spring) / 2)
    sill(piece, WINDOW_HALF + 0.28, WINDOW_BOTTOM - 0.14)
    apex = spring + WINDOW_HALF + 0.14
    piece.box((-0.16, 0.16), (apex - 0.3, apex + 0.14), (0.0, 0.2), "frame")
    return piece.build("kit_window_arched", 3.5)


def kit_classical():
    half, bottom, top = 0.8, 0.7, 2.55
    piece = Piece()
    loop = rect(half, bottom, top)
    piece.opening(loop)
    piece.ring(loop, [(0.0, 0.2), (0.08, 0.2), (0.1, 0.17), (0.1, 0.0), (0.0, 0.0)], "frame")
    piece.ring(loop, sash_frame(), "frame")
    inner = half - SASH_FRAME
    glinted(piece, inner, bottom + SASH_FRAME, top - SASH_FRAME, -RECESS + 0.02, "glass", "glint")
    piece.box((-0.035, 0.035), (bottom, top), (-RECESS + 0.02, -RECESS + 0.065), "frame")
    transom = top - 0.65
    piece.box((-half, half), (transom - 0.045, transom + 0.045), (-RECESS + 0.02, -RECESS + 0.055), "frame")
    base = top + 0.2
    piece.box((-1.05, 1.05), (base, base + 0.16), (0.0, 0.16), "frame")
    piece.prism([(-1.2, base + 0.16), (1.2, base + 0.16), (0.0, base + 0.62)], "X", 0.0, 0.2, "frame")
    sill(piece, half + 0.3, bottom - 0.2 - 0.14)
    for side in (-1, 1):
        y = side * (half + 0.12)
        piece.box(sorted((y - 0.07, y + 0.07)), (bottom - 0.62, bottom - 0.34), (0.0, 0.11), "frame")
    return piece.build("kit_classical", 3.5)


def kit_gothic():
    half, bottom, spring = 0.3, 0.5, 3.9
    centres = (-0.5, 0.9)
    piece = Piece()
    piece.box((-BAY_HALF, -1.62), (0.0, 5.25), (0.0, 0.24), "stone")
    piece.prism([(0, 0.12), (0.12, 0.12), (0.12, 0.24), (0.07, 0.3), (0, 0.3)], "Y", -BAY_HALF, BAY_HALF, "stone")
    for centre in centres:
        loop = shifted(pointed(half, bottom, spring), centre)
        piece.opening(loop)
        piece.ring(loop, [(0.0, 0.12), (0.06, 0.12), (0.09, 0.08), (0.09, 0.0), (0.0, 0.0)], "stone")
        piece.pane(loop(0), -RECESS + 0.02, "gothic_glass")
        piece.box((centre - 0.03, centre + 0.03), (bottom, spring + 0.5), (-RECESS + 0.02, -RECESS + 0.065), "stone")
        piece.box((centre - half, centre + half), (2.35, 2.42), (-RECESS + 0.02, -RECESS + 0.055), "stone")
        piece.prism(
            [(0, bottom - 0.12), (0.12, bottom - 0.12), (0.12, bottom - 0.03), (0, bottom)],
            "Y",
            centre - half - 0.14,
            centre + half + 0.14,
            "stone",
        )
    return piece.build("kit_gothic", 5.25)


def kit_curtain():
    depth, top, band = 0.1, 3.42, 0.45
    piece = Piece()
    for lo, hi in ((-1.94, -0.06), (0.06, 1.94)):
        piece.opening(
            lambda e, lo=lo, hi=hi: [(lo - e, band - e), (hi + e, band - e), (hi + e, top + e), (lo - e, top + e)],
            depth,
        )
        glinted_span(piece, lo, hi, band, top, -depth, "curtain_glass", "curtain_glint")
    for y in ((-BAY_HALF, -1.94), (-0.06, 0.06), (1.94, BAY_HALF)):
        piece.box(y, (0.0, 3.5), (0.0, 0.12), "wall")
    piece.box((-BAY_HALF, BAY_HALF), (band - 0.12, band), (0.0, 0.1), "wall")
    return piece.build("kit_curtain", 3.5)


def kit_office():
    depth, bottom, top, blind = 0.12, 0.93, 2.84, 2.46
    piece = Piece()
    piece.opening(
        lambda e: [(-1.94 - e, bottom - e), (1.94 + e, bottom - e), (1.94 + e, top + e), (-1.94 - e, top + e)], depth
    )
    piece.pane([(-1.94, bottom), (1.94, bottom), (1.94, blind), (-1.94, blind)], -depth, "office_glass")
    piece.pane([(-1.94, blind), (1.94, blind), (1.94, top), (-1.94, top)], -depth, "office_blind")
    for y in (-2.0, -1.0, 0.0, 1.0, 2.0):
        piece.box((max(y - 0.06, -BAY_HALF), min(y + 0.06, BAY_HALF)), (bottom, top), (-depth, 0.05), "frame")
    piece.prism(
        [(0, bottom - 0.12), (0.12, bottom - 0.12), (0.12, bottom - 0.03), (0.08, bottom), (0, bottom)],
        "Y",
        -BAY_HALF,
        BAY_HALF,
        "frame",
    )
    return piece.build("kit_office", 3.5)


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
    return piece.build("kit_shopfront", 4.2)


def kit_sign():
    z0, z1 = 3.4, 4.0
    profile = [(0, z0), (0.08, z0), (0.12, z0 + 0.04), (0.12, z1 - 0.04), (0.08, z1), (0, z1)]
    piece = Piece()
    piece.prism(profile, "Y", -1.8, 1.8, "sign")
    return piece.build("kit_sign")


DORMER_SLOPE = 2.8


def kit_dormer():
    half, post, bottom, top, face, rise = 1.1, 0.32, 0.5, 1.62, 0.24, 0.36
    glass_half, glass_bottom, glass_top = half - post, 0.64, 1.5
    glass_x = face - 0.12
    eave = half + 0.12
    piece = Piece()
    piece.box((-half - 0.1, half + 0.1), (bottom - 0.22, bottom), (0.0, 0.05), "lead")
    piece.box((-half - 0.04, half + 0.04), (bottom - 0.06, bottom + 0.04), (0.0, face + 0.05), "frame")
    for side in (-1, 1):
        piece.box(sorted((side * half, side * glass_half)), (bottom + 0.04, top), (0.0, face), "frame")
    piece.box((-glass_half, glass_half), (bottom + 0.04, glass_bottom), (0.0, face), "frame")
    piece.box((-glass_half, glass_half), (glass_top, top), (0.0, face), "frame")
    piece.ring(
        rect(glass_half, glass_bottom, glass_top),
        [(glass_x - 0.02, -SASH_FRAME), (glass_x + 0.05, -SASH_FRAME), (glass_x + 0.05, 0.0)],
        "frame",
    )
    inner = glass_half - SASH_FRAME
    glinted(piece, inner, glass_bottom + SASH_FRAME, glass_top - SASH_FRAME, glass_x, "glass", "glint")
    piece.box((-0.03, 0.03), (glass_bottom + SASH_FRAME, glass_top - SASH_FRAME), (glass_x, glass_x + 0.045), "frame")
    mid = (glass_bottom + glass_top) / 2
    piece.box((-inner, inner), (mid - 0.04, mid + 0.04), (glass_x, glass_x + 0.035), "frame")
    piece.prism([(-eave, top), (eave, top), (0.0, top + rise)], "X", 0.0, face, "lead")
    for side in (-1, 1):
        rake = [(side * eave, top), (0.0, top + rise), (0.0, top + rise + 0.1), (side * eave, top + 0.1)]
        piece.prism(rake, "X", 0.0, face + 0.04, "frame")
    return piece.build("kit_dormer", DORMER_SLOPE)


PLANT_ROOM = 2.8
LOUVRE_DEPTH = 0.12
LOUVRE_PITCH = 0.11


def louvre(piece, left, right, bottom, top):
    def loop(e):
        return [(left - e, bottom - e), (right + e, bottom - e), (right + e, top + e), (left - e, top + e)]

    piece.opening(loop, LOUVRE_DEPTH)
    piece.ring(loop, [(0.0, 0.09), (0.07, 0.09), (0.08, 0.07), (0.08, 0.0), (0.0, 0.0)], "steel")
    piece.pane(loop(0), -LOUVRE_DEPTH, "vent")
    blades = round((top - bottom) / LOUVRE_PITCH)
    pitch = (top - bottom) / blades
    for z in (top - i * pitch for i in range(blades)):
        blade = [(-0.1, z), (-0.1, z - 0.025), (0.04, z - 0.115), (0.04, z - 0.09)]
        piece.prism(blade, "Y", left, right, "steel")


def kit_louvre():
    door_y, door_top = (0.75, 1.7), 2.15
    piece = Piece()
    for left, right in ((-1.8, -0.75), (-0.55, 0.5)):
        louvre(piece, left, right, 0.8, 2.2)

    def door_loop(e):
        return [
            (door_y[1] + e, 0.0),
            (door_y[1] + e, door_top + e),
            (door_y[0] - e, door_top + e),
            (door_y[0] - e, 0.0),
        ]

    piece.ring(door_loop, [(0.0, 0.08), (0.06, 0.08), (0.06, 0.0), (0.01, 0.0)], "steel", closed=False)
    piece.pane([(door_y[0], 0.0), (door_y[1], 0.0), (door_y[1], door_top), (door_y[0], door_top)], 0.01, "steel")
    piece.box((door_y[0] + 0.05, door_y[1] - 0.05), (0.06, 0.3), (0.01, 0.025), "steel")
    piece.box((door_y[0] + 0.07, door_y[0] + 0.15), (1.0, 1.08), (0.01, 0.07), "vent")
    return piece.build("kit_louvre", PLANT_ROOM)


MODELS = {
    "kit_window": kit_window,
    "kit_window_arched": kit_window_arched,
    "kit_classical": kit_classical,
    "kit_gothic": kit_gothic,
    "kit_curtain": kit_curtain,
    "kit_office": kit_office,
    "kit_door": kit_door,
    "kit_shopfront": kit_shopfront,
    "kit_sign": kit_sign,
    "kit_dormer": kit_dormer,
    "kit_louvre": kit_louvre,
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
        limit = LIMIT.get(root.name, BAY_LIMIT)
        if tris > limit or high[0] > 0.3001 or low[0] < -RECESS - 0.0001 or high[1] > 2.0001 or low[1] < -2.0001:
            raise SystemExit(f"{root.name} breaks the facade kit contract")
    export("facade_kit", roots)


main()
