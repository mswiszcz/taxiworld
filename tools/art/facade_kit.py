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
  kit_shopfront       Victorian shopfront (4 x 4.2 m): pilasters with consoles, stall riser, transom lights, recessed
                      door; the fascia between the consoles stays empty for the shader's sign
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
    "shop_glare": ("#BDC3C7", 0.2),
    "door_paint": ("#3F4951", 0.45),
    "door_wood": ("#7A5B45", 0.7),
    "gold": ("#D6AD3B", 0.4),
    "step": ("#ABA39A", 0.9),
    "sign": ("#FFFFFF", 0.6),
    "wall": ("#B9A58E", 0.9),
    "gothic_stone": ("#F2E2B8", 0.8),
    "gothic_glass": ("#2A3A5C", 0.25),
    "lead": ("#6A6A65", 0.55),
}

LIMIT = {"kit_door": 300, "kit_sign": 20, "kit_cornice": 200}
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


def kit_shopfront():
    pier, sign_low, top = 0.22, 3.35, 4.02
    glass_l, glass_r, riser, transom = -BAY_HALF + pier + 0.06, 0.45, 0.6, 2.75
    door_l, door_r = 0.6, BAY_HALF - pier - 0.06
    piece = Piece()
    for side in (-1, 1):
        y = side * BAY_HALF
        piece.box(sorted((y, y - side * pier)), (0.0, sign_low), (0.0, 0.16), "shop_frame")
        piece.box(sorted((y, y - side * pier)), (sign_low, top), (0.0, 0.24), "shop_frame")
        piece.box(sorted((y, y - side * (pier + 0.04))), (sign_low - 0.12, sign_low), (0.0, 0.2), "shop_frame")
    piece.prism(
        [(0, top), (0.14, top), (0.26, top + 0.1), (0.26, 4.2), (0, 4.2)], "Y", -BAY_HALF, BAY_HALF, "shop_frame"
    )
    piece.box((glass_l - 0.06, glass_r + 0.06), (0.0, riser), (0.0, 0.1), "shop_frame")
    for left, right in ((glass_l + 0.08, -0.82), (-0.62, glass_r - 0.08)):
        piece.box((left, right), (0.12, riser - 0.12), (0.1, 0.12), "shop_frame")
    piece.box((glass_l - 0.06, glass_r + 0.06), (sign_low - 0.1, sign_low), (0.0, 0.1), "shop_frame")
    w = glass_r - glass_l
    b, t = riser, transom
    piece.pane([(glass_l, b), (glass_l + 0.1 * w, b), (glass_l + 0.36 * w, t), (glass_l, t)], 0.03, "shop_glass")
    piece.pane(
        [(glass_l + 0.1 * w, b), (glass_l + 0.24 * w, b), (glass_l + 0.5 * w, t), (glass_l + 0.36 * w, t)],
        0.03,
        "shop_glare",
    )
    piece.pane([(glass_l + 0.24 * w, b), (glass_r, b), (glass_r, t), (glass_l + 0.5 * w, t)], 0.03, "shop_glass")
    piece.pane([(glass_l, t), (door_r, t), (door_r, sign_low - 0.1), (glass_l, sign_low - 0.1)], 0.03, "shop_glass")
    piece.box((glass_l - 0.06, door_r + 0.06), (t - 0.05, t + 0.05), (0.03, 0.1), "shop_frame")
    for y in (glass_l + w / 3, glass_l + 2 * w / 3):
        piece.box((y - 0.035, y + 0.035), (b, sign_low - 0.1), (0.03, 0.09), "shop_frame")
    for y in (glass_l + w / 6 * k for k in range(1, 6)):
        piece.box((y - 0.02, y + 0.02), (t, sign_low - 0.1), (0.03, 0.07), "shop_frame")
    for y in ((glass_r - 0.03, door_l + 0.03), (door_r - 0.03, door_r + 0.06)):
        piece.box(y, (0.0, t), (0.0, 0.1), "shop_frame")
    piece.pane([(door_l, 0.0), (door_r, 0.0), (door_r, t), (door_l, t)], 0.03, "door_wood")
    gy0, gy1 = door_l + 0.14, door_r - 0.14
    piece.pane([(gy0, 1.15), (gy1, 1.15), (gy1, t - 0.2), (gy0, t - 0.2)], 0.04, "shop_glass")
    piece.box((gy0, gy1), (0.3, 0.95), (0.03, 0.06), "door_wood")
    piece.box((door_l + 0.06, door_l + 0.11), (1.0, 1.15), (0.03, 0.09), "gold")
    return piece.build("kit_shopfront", 4.2)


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


if __name__ == "__main__":
    main()
