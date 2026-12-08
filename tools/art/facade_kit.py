"""Taxiworld facade kit: the 3D source the facade atlas is baked from (see facade_bake.py).

Run: Blender --background --factory-startup --python tools/art/facade_kit.py -- <out_dir>
Writes <out_dir>/facade_kit.glb with one root per module. London modules at real proportions, modelled in the
Poly Pro Universe pack's language: clean low poly, crisp bevelled mouldings, flat palette colours (PALETTE, sampled
from the pack's T_SimpligonUniverse_01_A swatches), relief that bakes to soft occlusion.

  kit_window          Georgian terrace storey: two 6-over-6 sashes (0.96 x 1.75 m), stone lintel, keystone, sill
  kit_window_arched   classical stone storey: two arched 2-over-2 sashes, architrave, keystone, imposts, string course
  kit_classical       stucco terrace upper storey: two 2-over-2 sashes in architraves under cornice hoods on consoles
  kit_stucco_balcony  stucco terrace first floor: French windows under hoods behind a cast-iron balcony
  kit_stucco_ground   stucco terrace ground floor: banded rustication, 6-over-6 sashes, keystones
  kit_mansion         mansion block storey: paired sashes with small-paned tops, stone mullion, stone bands, brick piers
  kit_office          inter-war office storey: steel casements in flat stone surrounds
  kit_glass           modern office storey: storey-height glazing on 1 m aluminium mullions over a spandrel
  kit_gothic          gothic storey (4 x 5.25 m)
  kit_shopfront       Victorian shopfront (4 x 4.2 m) in dark paint with a blank fascia board: the generic retail bay
  kit_shop_<type>     shop bay faces (4 x 3.5 m, below the fascia) for the named shops: the shopfront frame
                      (pilasters, stall riser, glazing bars, transom lights, recessed door left, right or centre) in
                      `shop_paint`, which the client tints per shop, and a window display in flat colour blocks:
                      grocer, cafe, bakery, books, florist, fashion, pub, agent (SHOP_BAYS)
  kit_door            Georgian door: six-panel door, fanlight, pilaster surround, two steps
  kit_cornice         4 m run of modillion cornice, 0.7 m tall
  kit_sign            a tintable white fascia board
  kit_dormer          a 4 x 2.8 m bay of mansard slope, unrolled, with one dormer

Storey modules are 4 x 3.5 m bays. Each root is one flat-shaded mesh, origin at the bottom centre of the bay on the
wall plane (x = 0), Blender X out of the wall, width along Y from -2 to +2, nothing further out than x = 0.3 or
deeper than x = -RECESS. Faces turned into the wall are dropped.
Bay roots carry their own wall (material `wall`): the bay rectangle at x = 0 with the window openings cut out, the
reveals that line each opening back to the recessed glass, and any relief in the wall's own material (rustication,
piers, keystones in render). The bake turns `wall` into a shadow catcher, so the building's own colour shows there in
game. Glass is blue enough (B - R >= 0.16) for the shader's glass mask; no other role is. kit_sign is white so the
client can tint it.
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
    "frame": ("#EEEEEE", 0.6),
    "stone": ("#DDC59C", 0.85),
    "glass": ("#4C668C", 0.25),
    "glint": ("#73A2B4", 0.25),
    "iron": ("#413F3E", 0.5),
    "steel": ("#99A0A2", 0.45),
    "shop_frame": ("#3F4951", 0.5),
    "shop_glass": ("#73A2B4", 0.2),
    "door_paint": ("#3F4951", 0.45),
    "door_wood": ("#7A5B45", 0.7),
    "gold": ("#D6AD3B", 0.4),
    "step": ("#ABA39A", 0.9),
    "sign": ("#FFFFFF", 0.6),
    "wall": ("#B9A58E", 0.9),
    "gothic_stone": ("#F2E2B8", 0.8),
    "gothic_glass": ("#2A3A5C", 0.25),
    "lead": ("#6A6A65", 0.55),
    "shop_paint": ("#EEEEEE", 0.55),
    "shop_back": ("#C6BEB5", 0.9, 0.25),
    "shop_floor": ("#A1947B", 0.8),
    "shop_warm": ("#B4956E", 0.9, 0.35),
    "lamp": ("#D29531", 0.6, 1.5),
    "crate": ("#705846", 0.8),
    "counter_top": ("#A1947B", 0.6),
    "cup": ("#ECEAE9", 0.5),
    "board": ("#2A2A2A", 0.7),
    "fruit_red": ("#B2403C", 0.6),
    "fruit_orange": ("#C85833", 0.6),
    "fruit_green": ("#6C9451", 0.6),
    "fruit_yellow": ("#D29531", 0.6),
    "loaf": ("#9C6C37", 0.8),
    "loaf_light": ("#B4956E", 0.8),
    "loaf_dark": ("#794929", 0.8),
    "book_blue": ("#366492", 0.7),
    "book_red": ("#B2403C", 0.7),
    "book_green": ("#536A3A", 0.7),
    "book_purple": ("#8B549B", 0.7),
    "book_oxblood": ("#743434", 0.7),
    "bloom_pink": ("#BC8685", 0.7),
    "bucket": ("#646566", 0.5),
    "leaf": ("#536A3A", 0.8),
    "mannequin": ("#D5D2CF", 0.6),
    "frosted": ("#CAC9C7", 0.3),
}

LIMIT = {"kit_door": 300, "kit_sign": 20, "kit_cornice": 200}
SHOP_LIMIT = 2400
BAY_LIMIT = 600


def M(role):
    color, roughness, *glow = PALETTE[role]
    return material(role, color, roughness, color if glow else None, *glow)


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
BAR = 0.022
ARCHITRAVE = [(0.0, 0.14), (0.07, 0.14), (0.09, 0.11), (0.09, 0.0), (0.0, 0.0)]
SURROUND = [(0.0, 0.16), (0.05, 0.16), (0.07, 0.13), (0.07, 0.0), (0.0, 0.0)]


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


def ledge(piece, left, right, z, role="stone"):
    profile = [(0, z), (0.12, z), (0.12, z + 0.08), (0.09, z + 0.12), (0, z + 0.12)]
    piece.prism(profile, "Y", left, right, role)


def dressing(piece, left, right, z, height, depth, role="stone", bevel=0.025):
    profile = [(0, z), (depth, z), (depth, z + height - bevel), (depth - bevel, z + height), (0, z + height)]
    piece.prism(profile, "Y", left, right, role)


def hood(piece, left, right, z, role="frame"):
    profile = [(0, z), (0.08, z), (0.16, z + 0.08), (0.16, z + 0.15), (0, z + 0.15)]
    piece.prism(profile, "Y", left, right, role)


def bars(piece, centre, inner, bottom, top, across, up, x, role="frame"):
    for k in range(1, across):
        y = centre - inner + 2 * inner * k / across
        piece.box((y - BAR, y + BAR), (bottom, top), (x, x + 0.035), role)
    for k in range(1, up):
        z = bottom + (top - bottom) * k / up
        piece.box((centre - inner, centre + inner), (z - BAR, z + BAR), (x, x + 0.03), role)


def sash(piece, centre, half, bottom, top, across=3, up=2, upper_only=False, depth=RECESS, role="frame"):
    loop = shifted(rect(half, bottom, top), centre)
    piece.opening(loop, depth)
    piece.ring(loop, sash_frame(depth), "frame")
    inner, x = half - SASH_FRAME, -depth + 0.02
    low, high = bottom + SASH_FRAME, top - SASH_FRAME
    glinted_span(piece, centre - inner, centre + inner, low, high, x, "glass", "glint")
    if up == 0:
        bars(piece, centre, inner, low, high, across, 3, x, role)
        return
    mid = (bottom + top) / 2
    bars(piece, centre, inner, mid, high, across, up, x, role)
    if not upper_only:
        bars(piece, centre, inner, low, mid, across, up, x, role)
    piece.box((centre - inner, centre + inner), (mid - 0.04, mid + 0.04), (x, x + 0.05), "frame")


def arched_sash(piece, centre, half, bottom, spring):
    loop = shifted(arched(half, bottom, spring), centre)
    piece.opening(loop)
    piece.ring(loop, sash_frame(), "frame")
    inner = half - SASH_FRAME
    x = -RECESS + 0.02
    glinted_span(piece, centre - inner, centre + inner, bottom + SASH_FRAME, spring, x, "glass", "glint")
    piece.pane([(y + centre, z) for y, z in arch_cap(inner, spring)], x, "glass")
    piece.box((centre - BAR, centre + BAR), (bottom, spring + inner), (x, x + 0.035), "frame")
    mid = (bottom + spring) / 2
    piece.box((centre - inner, centre + inner), (mid - 0.04, mid + 0.04), (x, x + 0.05), "frame")
    return loop


TERRACE = {"half": 0.52, "bottom": 0.8, "top": 2.72}
CENTRES = (-1.0, 1.0)


def kit_window():
    piece = Piece()
    half, bottom, top = TERRACE["half"], TERRACE["bottom"], TERRACE["top"]
    for c in CENTRES:
        sash(piece, c, half, bottom, top)
        dressing(piece, c - half - 0.14, c + half + 0.14, top, 0.24, 0.05)
        piece.box((c - 0.1, c + 0.1), (top - 0.02, top + 0.3), (0.0, 0.07), "stone")
        ledge(piece, c - half - 0.12, c + half + 0.12, bottom - 0.12)
    return piece.build("kit_window", 3.5)


def kit_window_arched():
    half, bottom, spring = 0.56, 0.85, 2.25
    piece = Piece()
    dressing(piece, -BAY_HALF, BAY_HALF, 0.0, 0.26, 0.09, "frame")
    for c in CENTRES:
        loop = arched_sash(piece, c, half, bottom, spring)
        piece.ring(loop, ARCHITRAVE, "frame")
        apex = spring + half + 0.14
        piece.prism(
            [(c - 0.1, apex - 0.2), (c + 0.1, apex - 0.2), (c + 0.13, apex + 0.16), (c - 0.13, apex + 0.16)],
            "X",
            0.0,
            0.12,
            "frame",
        )
        for side in (-1, 1):
            y = c + side * (half + 0.14)
            piece.box(sorted((y, y + side * 0.14)), (spring - 0.14, spring), (0.0, 0.11), "frame")
        ledge(piece, c - half - 0.2, c + half + 0.2, bottom - 0.12, "frame")
    return piece.build("kit_window_arched", 3.5)


STUCCO = {"half": 0.5, "bottom": 0.75, "top": 2.6}


def stucco_window(piece, c, half, bottom, top, across, up):
    sash(piece, c, half, bottom, top, across, up)
    piece.ring(shifted(rect(half, bottom, top), c), SURROUND, "frame")
    reach = half + 0.16
    piece.box((c - reach, c + reach), (top + 0.16, top + 0.34), (0.0, 0.06), "frame")
    hood(piece, c - reach - 0.12, c + reach + 0.12, top + 0.34)
    for side in (-1, 1):
        y = c + side * reach
        piece.box(sorted((y, y + side * 0.11)), (top - 0.3, top + 0.34), (0.0, 0.12), "frame")


def kit_classical():
    piece = Piece()
    for c in CENTRES:
        stucco_window(piece, c, STUCCO["half"], STUCCO["bottom"], STUCCO["top"], 2, 1)
        ledge(piece, c - STUCCO["half"] - 0.2, c + STUCCO["half"] + 0.2, STUCCO["bottom"] - 0.28, "frame")
    return piece.build("kit_classical", 3.5)


def kit_stucco_balcony():
    half, bottom, top = 0.55, 0.2, 2.7
    piece = Piece()
    piece.box((-BAY_HALF, BAY_HALF), (0.0, 0.12), (0.0, 0.3), "frame")
    for c in CENTRES:
        stucco_window(piece, c, half, bottom, top, 2, 3)
    for z in ((0.17, 0.21), (0.92, 0.98)):
        piece.box((-BAY_HALF, BAY_HALF), z, (0.22, 0.27), "iron")
    for k in range(16):
        y = -BAY_HALF + 0.125 + k * 0.25
        piece.box((y - 0.012, y + 0.012), (0.12, 0.95), (0.235, 0.255), "iron")
    return piece.build("kit_stucco_balcony", 3.5)


def kit_stucco_ground():
    half, bottom, top = STUCCO["half"], 0.9, 2.55
    piece = Piece()
    piece.box((-BAY_HALF, BAY_HALF), (0.0, 0.45), (0.0, 0.05), "wall")
    clear = [(c - half - 0.08, c + half + 0.08) for c in CENTRES]
    for k in range(1, 7):
        lo, hi = 0.45 * k + 0.04, 0.45 * (k + 1)
        spans = [(-BAY_HALF, BAY_HALF)]
        if hi > bottom - 0.12 and lo < top + 0.1:
            spans = [(-BAY_HALF, clear[0][0]), (clear[0][1], clear[1][0]), (clear[1][1], BAY_HALF)]
        for left, right in spans:
            joint = [(0, lo), (0.035, lo + 0.03), (0.035, hi - 0.03), (0, hi)]
            piece.prism(joint, "Y", left, right, "wall")
    for c in CENTRES:
        sash(piece, c, half, bottom, top)
        piece.prism(
            [(c - 0.1, top - 0.02), (c + 0.1, top - 0.02), (c + 0.14, top + 0.4), (c - 0.14, top + 0.4)],
            "X",
            0.0,
            0.08,
            "wall",
        )
        ledge(piece, c - half - 0.1, c + half + 0.1, bottom - 0.12, "frame")
    return piece.build("kit_stucco_ground", 3.5)


def kit_mansion():
    half, bottom, top, gap = 0.42, 0.85, 2.5, 0.13
    piece = Piece()
    for side in (-1, 1):
        piece.box(sorted((side * BAY_HALF, side * (BAY_HALF - 0.28))), (0.0, 3.5), (0.0, 0.06), "wall")
    ledge(piece, -BAY_HALF, BAY_HALF, bottom - 0.12)
    dressing(piece, -BAY_HALF, BAY_HALF, top, 0.3, 0.1)
    piece.box((-gap, gap), (bottom, top), (0.0, 0.05), "stone")
    for c in (-(gap + half), gap + half):
        sash(piece, c, half, bottom, top, 3, 2, upper_only=True)
    return piece.build("kit_mansion", 3.5)


def kit_office():
    half, bottom, top = 0.75, 0.85, 2.65
    piece = Piece()
    flat = [(0.0, 0.14), (0.04, 0.14), (0.04, 0.0), (0.0, 0.0)]
    for c in CENTRES:
        piece.ring(shifted(rect(half, bottom, top), c), flat, "frame")
        sash(piece, c, half, bottom, top, 3, 0, depth=0.12, role="steel")
        ledge(piece, c - half - 0.14, c + half + 0.14, bottom - 0.12, "frame")
    return piece.build("kit_office", 3.5)


def kit_glass():
    depth, bottom, top, edge = 0.1, 0.9, 3.35, 1.97
    piece = Piece()
    piece.opening(
        lambda e: [(-edge - e, bottom - e), (edge + e, bottom - e), (edge + e, top + e), (-edge - e, top + e)], depth
    )
    for k in range(4):
        left = -2.0 + k
        glinted_span(piece, max(left, -edge), min(left + 1.0, edge), bottom, top, -depth, "glass", "glint")
    for y in (-2.0, -1.0, 0.0, 1.0, 2.0):
        piece.box((max(y - 0.04, -BAY_HALF), min(y + 0.04, BAY_HALF)), (bottom, top), (-depth, 0.06), "steel")
    piece.box((-edge, edge), (2.72, 2.76), (-depth, -depth + 0.04), "steel")
    piece.box((-BAY_HALF, BAY_HALF), (bottom - 0.06, bottom), (0.0, 0.06), "steel")
    return piece.build("kit_glass", 3.5)


def kit_door():
    half, sill_z, spring, frame = 0.5, 0.3, 2.45, 0.16
    piece = Piece()
    piece.box((-1.0, 1.0), (0.0, 0.15), (0.0, 0.3), "step")
    piece.box((-0.85, 0.85), (0.15, sill_z), (0.0, 0.18), "step")
    profile = [(0.0, frame), (0.06, frame), (0.08, frame - 0.03), (0.08, 0.0), (0.01, 0.0)]
    piece.ring(arched(half, sill_z, spring, open_bottom=True), profile, "frame", closed=False)
    for side in (-1, 1):
        y = side * (half + 0.16)
        piece.box(sorted((y, y + side * 0.2)), (sill_z, spring + 0.1), (0.0, 0.14), "frame")
        piece.box(sorted((y - side * 0.02, y + side * 0.24)), (spring + 0.1, spring + 0.22), (0.0, 0.17), "frame")
    piece.pane([(-half, sill_z), (half, sill_z), (half, spring - 0.06), (-half, spring - 0.06)], 0.01, "door_paint")
    piece.box((-half, half), (spring - 0.06, spring + 0.02), (0.01, 0.05), "frame")
    piece.pane(arch_cap(half, spring + 0.02), 0.01, "glass")
    for k in range(1, 4):
        angle = math.pi * k / 4
        dy, dz = math.cos(angle), math.sin(angle)
        ny, nz = -dz * 0.015, dy * 0.015
        z0 = spring + 0.02
        piece.face(
            [
                (0.03, ny, z0 + nz),
                (0.03, dy * half + ny, z0 + dz * half + nz),
                (0.03, dy * half - ny, z0 + dz * half - nz),
                (0.03, -ny, z0 - nz),
            ],
            "frame",
            (1, 0, 0),
        )
    for lo, hi in ((0.5, 1.1), (1.25, 1.75), (1.9, 2.3)):
        for side in (-1, 1):
            piece.box(sorted((side * 0.06, side * 0.42)), (lo, hi), (0.01, 0.045), "door_paint")
    piece.box((-0.03, 0.03), (1.15, 1.3), (0.01, 0.09), "gold")
    return piece.build("kit_door")


SHOP = {"pier": 0.2, "riser": 0.55, "transom": 2.95, "head": 3.35, "top": 3.5, "door": 0.95, "post": 0.07}
SHOP_DOORS = {"left": -1, "centre": 0, "right": 1}
INSIDE = (-RECESS + 0.01, -0.03)


def shop_frame(piece, door, paint, back="shop_back"):
    pier, riser, transom, head, top, post = (SHOP[k] for k in ("pier", "riser", "transom", "head", "top", "post"))
    edge = BAY_HALF - pier
    for side in (-1, 1):
        outer = sorted((side * BAY_HALF, side * edge))
        piece.box(outer, (0.0, top), (0.0, 0.1), paint)
        piece.box(sorted((side * (BAY_HALF - 0.03), side * (edge + 0.03))), (0.35, top - 0.3), (0.1, 0.14), paint)
        piece.box(sorted((side * BAY_HALF, side * (edge - 0.02))), (0.0, 0.35), (0.0, 0.17), paint)
        piece.box(sorted((side * BAY_HALF, side * (edge - 0.04))), (top - 0.3, top), (0.0, 0.18), paint)
    piece.box((-edge, edge), (head, top), (0.0, 0.12), paint)
    piece.box((-edge, edge), (transom - 0.05, transom + 0.05), (0.0, 0.09), paint)
    piece.pane([(-edge, transom), (edge, transom), (edge, head), (-edge, head)], -0.04, "shop_glass")
    lights = max(2, round(2 * edge / 0.5))
    for k in range(1, lights):
        y = -edge + 2 * edge * k / lights
        piece.box((y - 0.02, y + 0.02), (transom, head), (0.0, 0.05), paint)
    width = SHOP["door"]
    centre = SHOP_DOORS[door] * (edge - post - width / 2)
    left, right = centre - width / 2, centre + width / 2
    piece.box((left - post, left), (0.0, transom), (0.0, 0.1), paint)
    piece.box((right, right + post), (0.0, transom), (0.0, 0.1), paint)
    recess = -0.12
    piece.pane([(left, 0.0), (right, 0.0), (right, transom - 0.05), (left, transom - 0.05)], recess, paint)
    for y, facing in ((left, 1), (right, -1)):
        piece.face([(0.0, y, 0.0), (0.0, y, transom), (recess, y, transom), (recess, y, 0.0)], paint, (0, facing, 0))
    piece.face(
        [
            (0.0, left, transom - 0.05),
            (0.0, right, transom - 0.05),
            (recess, right, transom - 0.05),
            (recess, left, transom - 0.05),
        ],
        paint,
        (0, 0, -1),
    )
    piece.box((left, right), (0.0, 0.05), (recess, 0.06), "step")
    glass = (left + 0.13, right - 0.13, 1.1, transom - 0.2)
    piece.pane(
        [(glass[0], glass[2]), (glass[1], glass[2]), (glass[1], glass[3]), (glass[0], glass[3])], recess + 0.01, back
    )
    for y0, y1, z0, z1 in (
        (glass[0] - 0.04, glass[0], glass[2] - 0.04, glass[3] + 0.04),
        (glass[1], glass[1] + 0.04, glass[2] - 0.04, glass[3] + 0.04),
        (glass[0], glass[1], glass[2] - 0.04, glass[2]),
        (glass[0], glass[1], glass[3], glass[3] + 0.04),
    ):
        piece.box((y0, y1), (z0, z1), (recess, recess + 0.04), paint)
    piece.box((left + 0.13, right - 0.13), (0.35, 0.95), (recess, recess + 0.03), paint)
    piece.box((left + 0.06, right - 0.06), (0.06, 0.24), (recess, recess + 0.02), "steel")
    knob = right - 0.1 if SHOP_DOORS[door] <= 0 else left + 0.05
    piece.box((knob, knob + 0.05), (1.0, 1.12), (recess, recess + 0.05), "gold")
    spans = [(lo, hi) for lo, hi in ((-edge, left - post), (right + post, edge)) if hi - lo > 0.2]
    for lo, hi in spans:
        piece.box((lo, hi), (0.0, riser), (0.0, 0.1), paint)
        piece.box((lo + 0.08, hi - 0.08), (0.1, riser - 0.12), (0.1, 0.12), paint)
        piece.box((lo, hi), (riser - 0.05, riser + 0.02), (0.0, 0.14), paint)
        piece.pane([(lo, riser), (hi, riser), (hi, transom), (lo, transom)], INSIDE[0], back)
        piece.box((lo, lo + 0.04), (riser, transom), (0.0, 0.06), paint)
        piece.box((hi - 0.04, hi), (riser, transom), (0.0, 0.06), paint)
        if hi - lo > 1.6:
            mid = (lo + hi) / 2
            piece.box((mid - 0.03, mid + 0.03), (riser, transom), (0.0, 0.06), paint)
        piece.box((lo, hi), (riser, riser + 0.08), (INSIDE[0], INSIDE[0] + 0.12), "shop_floor")
    return spans


def crate(piece, lo, hi, z, fruit, depth=0.1):
    piece.box((lo, hi), (z, z + 0.2), (INSIDE[0] + 0.02, INSIDE[0] + 0.02 + depth), "crate")
    piece.box(
        (lo + 0.02, hi - 0.02), (z + 0.08, z + 0.1), (INSIDE[0] + 0.02 + depth, INSIDE[0] + 0.03 + depth), "door_wood"
    )
    step = (hi - lo) / 4
    for k in range(4):
        y = lo + step * (k + 0.5)
        piece.box(
            (y - 0.045, y + 0.045), (z + 0.2, z + 0.29), (INSIDE[0] + 0.03, INSIDE[0] + 0.12), fruit[k % len(fruit)]
        )


def shelf(piece, lo, hi, z, depth=0.12):
    piece.box((lo, hi), (z - 0.03, z), (INSIDE[0], INSIDE[0] + depth), "crate")


def display_grocer(piece, spans):
    fruit = ("fruit_red", "fruit_orange", "fruit_green", "fruit_yellow")
    for lo, hi in spans:
        cols = max(2, round((hi - lo) / 0.55))
        w = (hi - lo) / cols
        for row, z in enumerate((0.6, 1.05, 1.5)):
            for k in range(cols):
                tone = fruit[(row * 2 + k) % 4 :] + fruit[: (row * 2 + k) % 4]
                crate(piece, lo + k * w + 0.03, lo + (k + 1) * w - 0.03, z, tone[:1] * 2 + tone[1:2])
        piece.box((lo + 0.1, hi - 0.1), (2.05, 2.4), (INSIDE[0], INSIDE[0] + 0.02), "fruit_green")


def display_cafe(piece, spans):
    for i, (lo, hi) in enumerate(spans):
        piece.box((lo, hi), (0.55, 1.05), (INSIDE[0], INSIDE[0] + 0.1), "crate")
        piece.box((lo, hi), (1.05, 1.1), (INSIDE[0], INSIDE[0] + 0.12), "counter_top")
        count = max(2, int((hi - lo) / 0.3))
        for k in range(count):
            y = lo + (hi - lo) * (k + 0.5) / count
            piece.box((y - 0.05, y + 0.05), (1.1, 1.24), (INSIDE[0] + 0.03, INSIDE[0] + 0.1), "cup")
        m = (lo + hi) / 2
        if i == 0:
            piece.box((m - 0.45, m + 0.45), (1.55, 2.3), (INSIDE[0], INSIDE[0] + 0.03), "board")
            for k in range(4):
                z = 2.12 - k * 0.15
                piece.box(
                    (m - 0.35, m + (0.3 if k % 2 else 0.15)), (z, z + 0.05), (INSIDE[0] + 0.03, INSIDE[0] + 0.04), "cup"
                )
        for y in (lo + (hi - lo) * 0.15, hi - (hi - lo) * 0.15):
            piece.box((y - 0.01, y + 0.01), (2.2, 2.6), (INSIDE[0] + 0.05, INSIDE[0] + 0.07), "iron")
            piece.box((y - 0.12, y + 0.12), (2.05, 2.2), (INSIDE[0] + 0.02, INSIDE[0] + 0.1), "lamp")


def display_bakery(piece, spans):
    for lo, hi in spans:
        for row, z in enumerate((0.95, 1.5, 2.05)):
            shelf(piece, lo + 0.05, hi - 0.05, z)
            count = max(2, int((hi - lo - 0.1) / 0.32))
            step = (hi - lo - 0.1) / count
            for k in range(count):
                y = lo + 0.05 + step * (k + 0.5)
                tone = ("loaf_light", "loaf_dark", "loaf")[(row + k) % 3]
                piece.box((y - 0.12, y + 0.12), (z, z + 0.14), (INSIDE[0] + 0.02, INSIDE[0] + 0.1), tone)
                piece.box((y - 0.08, y + 0.08), (z + 0.14, z + 0.2), (INSIDE[0] + 0.03, INSIDE[0] + 0.09), tone)
        piece.box((lo + 0.05, hi - 0.05), (0.55, 0.7), (INSIDE[0], INSIDE[0] + 0.1), "crate")


def display_books(piece, spans):
    colours = ("book_blue", "book_red", "book_green", "fruit_yellow", "book_purple", "book_oxblood", "cup")
    n = 0
    for lo, hi in spans:
        for z in (0.62, 1.12, 1.62, 2.12):
            shelf(piece, lo, hi, z)
            y = lo + 0.04
            while y < hi - 0.12:
                width = (0.06, 0.09, 0.05, 0.08, 0.07)[n % 5]
                height = (0.36, 0.3, 0.4, 0.33, 0.38)[n % 5]
                piece.box((y, y + width), (z, z + height), (INSIDE[0] + 0.02, INSIDE[0] + 0.1), colours[n % 7])
                y += width + 0.012
                n += 1


def display_florist(piece, spans):
    blooms = ("bloom_pink", "fruit_yellow", "cup", "fruit_red", "book_purple")
    n = 0
    for lo, hi in spans:
        for row, (z, reach) in enumerate(((0.55, 0.12), (0.95, 0.06), (1.35, 0.0))):
            piece.box((lo + 0.04, hi - 0.04), (z - 0.04, z), (INSIDE[0], INSIDE[0] + reach + 0.04), "crate")
            count = max(2, int((hi - lo) / 0.4))
            step = (hi - lo) / count
            for k in range(count):
                y = lo + step * (k + 0.5) + (0.08 if row == 1 else 0.0)
                piece.box((y - 0.11, y + 0.11), (z, z + 0.24), (INSIDE[0] + reach, INSIDE[0] + reach + 0.06), "bucket")
                piece.box(
                    (y - 0.15, y + 0.15), (z + 0.24, z + 0.36), (INSIDE[0] + reach, INSIDE[0] + reach + 0.05), "leaf"
                )
                for d, dz in ((-0.09, 0.4), (0.0, 0.47), (0.09, 0.41)):
                    piece.box(
                        (y + d - 0.045, y + d + 0.045),
                        (z + dz - 0.045, z + dz + 0.045),
                        (INSIDE[0] + reach + 0.02, INSIDE[0] + reach + 0.07),
                        blooms[n % 5],
                    )
                    n += 1
        for k in range(3):
            y = lo + (hi - lo) * (k + 1) / 4
            piece.box((y - 0.16, y + 0.16), (2.0, 2.35), (INSIDE[0] + 0.01, INSIDE[0] + 0.05), "leaf")


def bolts(piece, lo, hi):
    colours = ("book_blue", "fruit_red", "fruit_yellow", "book_green", "bloom_pink", "book_purple", "cup")
    for row, z in enumerate((0.95, 1.6, 2.25)):
        shelf(piece, lo + 0.04, hi - 0.04, z)
        count = max(2, int((hi - lo - 0.08) / 0.34))
        step = (hi - lo - 0.08) / count
        for k in range(count):
            y = lo + 0.04 + step * (k + 0.5)
            for level in range(3):
                bottom = z + level * 0.12
                tone = colours[(row * 5 + k * 2 + level) % 7]
                piece.box((y - 0.14, y + 0.14), (bottom, bottom + 0.11), (INSIDE[0] + 0.02, INSIDE[0] + 0.1), tone)


def display_fashion(piece, spans):
    clothes = ("book_blue", "book_oxblood", "cup", "fruit_yellow", "book_green")
    for i, (lo, hi) in enumerate(spans):
        if i:
            bolts(piece, lo, hi)
            continue
        piece.box((lo + 0.08, hi - 0.08), (2.2, 2.23), (INSIDE[0], INSIDE[0] + 0.03), "iron")
        count = max(3, int((hi - lo) / 0.2))
        for k in range(count):
            y = lo + 0.12 + (hi - lo - 0.24) * (k + 0.5) / count
            piece.box((y - 0.07, y + 0.07), (1.45, 2.18), (INSIDE[0] + 0.005, INSIDE[0] + 0.02), clothes[(k + i) % 5])
        m = (lo + hi) / 2 - 0.2
        piece.box((m - 0.18, m + 0.18), (0.55, 0.62), (INSIDE[0] + 0.03, INSIDE[0] + 0.12), "iron")
        piece.box((m - 0.02, m + 0.02), (0.62, 1.05), (INSIDE[0] + 0.06, INSIDE[0] + 0.09), "iron")
        piece.prism(
            [(m - 0.13, 1.05), (m + 0.13, 1.05), (m + 0.22, 1.75), (m + 0.12, 1.9), (m - 0.12, 1.9), (m - 0.22, 1.75)],
            "X",
            INSIDE[0] + 0.04,
            INSIDE[0] + 0.13,
            "mannequin",
        )
        piece.box((m - 0.035, m + 0.035), (1.9, 1.97), (INSIDE[0] + 0.06, INSIDE[0] + 0.11), "mannequin")
        piece.prism(
            [(m - 0.09 + 0.09 * math.cos(math.pi * k / 4), 2.06 + 0.09 * math.sin(math.pi * k / 4)) for k in range(8)],
            "X",
            INSIDE[0] + 0.05,
            INSIDE[0] + 0.12,
            "mannequin",
        )


def display_pub(piece, spans):
    for lo, hi in spans:
        piece.pane([(lo, 0.55), (hi, 0.55), (hi, 1.55), (lo, 1.55)], -0.02, "frosted")
        piece.box((lo, hi), (1.53, 1.58), (-0.02, 0.04), "gold")
        for y in (lo + (hi - lo) * 0.3, lo + (hi - lo) * 0.7):
            piece.box((y - 0.01, y + 0.01), (2.25, 2.6), (INSIDE[0] + 0.05, INSIDE[0] + 0.07), "iron")
            piece.prism(
                [(y - 0.16, 2.0), (y + 0.16, 2.0), (y + 0.06, 2.25), (y - 0.06, 2.25)],
                "X",
                INSIDE[0] + 0.02,
                INSIDE[0] + 0.1,
                "lamp",
            )
        piece.box((lo + 0.1, hi - 0.1), (1.55, 1.85), (INSIDE[0], INSIDE[0] + 0.04), "door_wood")


def display_agent(piece, spans):
    for lo, hi in spans:
        cols = max(2, int((hi - lo) / 0.42))
        step = (hi - lo) / cols
        for row, z in enumerate((0.8, 1.38, 1.96)):
            for k in range(cols):
                y = lo + step * (k + 0.5)
                piece.box((y - 0.01, y + 0.01), (z - 0.1, z + 0.46), (INSIDE[0] + 0.02, INSIDE[0] + 0.04), "steel")
                piece.box((y - 0.15, y + 0.15), (z, z + 0.42), (INSIDE[0] + 0.04, INSIDE[0] + 0.06), "cup")
                piece.box(
                    (y - 0.12, y + 0.12),
                    (z + 0.24, z + 0.38),
                    (INSIDE[0] + 0.06, INSIDE[0] + 0.065),
                    ("book_blue", "leaf", "fruit_orange")[(row + k) % 3],
                )


SHOP_BAYS = {
    "grocer": ("left", display_grocer),
    "cafe": ("right", display_cafe),
    "bakery": ("centre", display_bakery),
    "books": ("left", display_books),
    "florist": ("right", display_florist),
    "fashion": ("centre", display_fashion),
    "pub": ("left", display_pub),
    "agent": ("right", display_agent),
}


def shop_bay(name, door, display):
    piece = Piece()
    display(piece, shop_frame(piece, door, "shop_paint", "shop_warm" if name == "pub" else "shop_back"))
    return piece.build(f"kit_shop_{name}")


def kit_shopfront():
    top = 4.2
    piece = Piece()
    spans = shop_frame(piece, "right", "shop_frame")
    inner = BAY_HALF - SHOP["pier"] - 0.01
    piece.holes.append([(-inner, 0.01), (inner, 0.01), (inner, SHOP["head"]), (-inner, SHOP["head"])])
    for lo, hi in spans:
        for z in (1.2, 1.9):
            shelf(piece, lo + 0.05, hi - 0.05, z)
    face = SHOP["top"]
    piece.box((-BAY_HALF, BAY_HALF), (face, top), (0.0, 0.1), "shop_frame")
    piece.prism(
        [(0, face), (0.2, face), (0.2, face + 0.06), (0.14, face + 0.1), (0, face + 0.1)],
        "Y",
        -BAY_HALF,
        BAY_HALF,
        "shop_frame",
    )
    piece.prism(
        [(0, top - 0.14), (0.14, top - 0.14), (0.26, top - 0.04), (0.26, top), (0, top)],
        "Y",
        -BAY_HALF,
        BAY_HALF,
        "shop_frame",
    )
    piece.box((-BAY_HALF + 0.3, BAY_HALF - 0.3), (face + 0.22, top - 0.24), (0.1, 0.13), "shop_frame")
    return piece.build("kit_shopfront", top)


def kit_cornice():
    piece = Piece()
    piece.box((-BAY_HALF, BAY_HALF), (0.0, 0.3), (0.0, 0.04), "frame")
    piece.prism([(0, 0.3), (0.08, 0.3), (0.08, 0.36), (0.0, 0.36)], "Y", -BAY_HALF, BAY_HALF, "frame")
    piece.prism([(0, 0.46), (0.26, 0.46), (0.28, 0.6), (0.24, 0.7), (0, 0.7)], "Y", -BAY_HALF, BAY_HALF, "frame")
    for k in range(10):
        y = -BAY_HALF + 0.2 + 0.4 * k
        piece.box((y - 0.05, y + 0.05), (0.36, 0.46), (0.0, 0.22), "frame")
    return piece.build("kit_cornice")


def kit_gothic():
    half, bottom, spring = 0.3, 0.5, 3.9
    centres = (-0.5, 0.9)
    piece = Piece()
    piece.box((-BAY_HALF, -1.62), (0.0, 5.25), (0.0, 0.24), "gothic_stone")
    piece.prism(
        [(0, 0.12), (0.12, 0.12), (0.12, 0.24), (0.07, 0.3), (0, 0.3)], "Y", -BAY_HALF, BAY_HALF, "gothic_stone"
    )
    for centre in centres:
        loop = shifted(pointed(half, bottom, spring), centre)
        piece.opening(loop)
        piece.ring(loop, [(0.0, 0.12), (0.06, 0.12), (0.09, 0.08), (0.09, 0.0), (0.0, 0.0)], "gothic_stone")
        piece.pane(loop(0), -RECESS + 0.02, "gothic_glass")
        piece.box(
            (centre - 0.03, centre + 0.03), (bottom, spring + 0.5), (-RECESS + 0.02, -RECESS + 0.065), "gothic_stone"
        )
        piece.box((centre - half, centre + half), (2.35, 2.42), (-RECESS + 0.02, -RECESS + 0.055), "gothic_stone")
        piece.prism(
            [(0, bottom - 0.12), (0.12, bottom - 0.12), (0.12, bottom - 0.03), (0, bottom)],
            "Y",
            centre - half - 0.14,
            centre + half + 0.14,
            "gothic_stone",
        )
    return piece.build("kit_gothic", 5.25)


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


MODELS = {
    "kit_window": kit_window,
    "kit_window_arched": kit_window_arched,
    "kit_classical": kit_classical,
    "kit_stucco_balcony": kit_stucco_balcony,
    "kit_stucco_ground": kit_stucco_ground,
    "kit_mansion": kit_mansion,
    "kit_gothic": kit_gothic,
    "kit_glass": kit_glass,
    "kit_office": kit_office,
    "kit_door": kit_door,
    "kit_shopfront": kit_shopfront,
    "kit_cornice": kit_cornice,
    "kit_sign": kit_sign,
    "kit_dormer": kit_dormer,
}


def triangle_count(obj):
    return sum(len(p.vertices) - 2 for p in obj.data.polygons)


def main():
    reset()
    roots = [build() for build in MODELS.values()]
    roots += [shop_bay(name, door, display) for name, (door, display) in SHOP_BAYS.items()]
    for root in roots:
        tris = triangle_count(root)
        low = [min(v.co[i] for v in root.data.vertices) for i in range(3)]
        high = [max(v.co[i] for v in root.data.vertices) for i in range(3)]
        print(
            f"[facade_kit] {root.name} {tris} tris x {low[0]:.2f}..{high[0]:.2f} y {low[1]:.2f}..{high[1]:.2f} z {low[2]:.2f}..{high[2]:.2f}"
        )
        limit = LIMIT.get(root.name, SHOP_LIMIT if root.name.startswith("kit_shop_") else BAY_LIMIT)
        if tris > limit or high[0] > 0.3001 or low[0] < -RECESS - 0.0001 or high[1] > 2.0001 or low[1] < -2.0001:
            raise SystemExit(f"{root.name} breaks the facade kit contract")
    export("facade_kit", roots)


if __name__ == "__main__":
    main()
