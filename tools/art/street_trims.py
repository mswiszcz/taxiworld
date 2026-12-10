"""3D street trims laid over facade bays on street walls (see client/src/render/buildings/decor/streetTrims.ts).

Run: Blender --background --factory-startup --python tools/art/street_trims.py -- <out_dir>
Writes one GLB per trim into <out_dir>, each a flat-shaded low-poly mesh in the GDD arcade style (origin at
the bottom centre on the wall plane, Blender X out of the wall, Y along the wall, Z up; faces turned into the wall dropped):

  trim_portico.glb     Georgian door case: panelled door, fanlight, pilasters, entablature and hood on a stoop
  trim_modillions.glb  4 m run of cornice modillions
  trim_shop_cafe.glb   British racing green cafe bay with cream plaque fascia & 5-stripe sloped awning
  trim_shop_bakery.glb Heritage red bakery bay with central gold medallion crest, raised pediment & awning
  trim_shop_bistro.glb Mayfair navy bistro bay with twin gold rails, hanging pendant glow & awning
  trim_shop_pub.glb    Soho teal & walnut tavern/shopfront bay with pitched signboard crest & awning
"""

import math
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

from citykit import _object, export, material, reset  # noqa: E402
from common import bake_vertex_ao  # noqa: E402
import bmesh  # noqa: E402
from facade_kit import BAY_HALF, Piece, arch_cap  # noqa: E402

STOOP = 1.6
DOOR_HALF = 0.55
PIER = 0.88
CASE_TOP = 3.1
FANLIGHT = (0.47, 2.5)
MODILLION = {"count": 8, "half": 0.05, "low": 0.45, "high": 0.6, "out": 0.34}

SHOP_PALETTE = {
    "shop_red": ("#B8292F", 0.65),
    "shop_green": ("#1F6B48", 0.65),
    "shop_navy": ("#244A7C", 0.65),
    "shop_teal": ("#1E7A82", 0.65),
    "shop_cream": ("#F2EBD9", 0.72),
    "shop_dark": ("#232730", 0.78),
    "shop_wood": ("#4E3324", 0.72),
    "shop_stone": ("#ACA49B", 0.88),
    "shop_gold": ("#E2B43C", 0.42),
    "shop_glow": ("#F5CA6E", 0.25),
    "shop_warm": ("#D88E3C", 0.45),
    "shop_glint": ("#8BC6E8", 0.20),
    "shop_shade": ("#5E524B", 0.85),
    "shop_sign": ("#FFFFFF", 0.65),
}


class ShopPiece(Piece):
    """Piece builder using dedicated shopfront materials so facade_kit PALETTE stays untouched."""

    def __init__(self):
        super().__init__()
        self.uv_faces = []

    def slab(self, y, z, x, role, bottom=False, top=True):
        """Extruded wall-mounted slab omitting hidden -X backfaces (and optional top/bottom caps)."""
        y0, y1 = y
        z0, z1 = z
        x0, x1 = x
        self.face([(x1, y0, z0), (x1, y1, z0), (x1, y1, z1), (x1, y0, z1)], role, (1, 0, 0))
        self.face([(x0, y0, z0), (x1, y0, z0), (x1, y0, z1), (x0, y0, z1)], role, (0, -1, 0))
        self.face([(x0, y1, z0), (x0, y1, z1), (x1, y1, z1), (x1, y1, z0)], role, (0, 1, 0))
        if top:
            self.face([(x0, y0, z1), (x1, y0, z1), (x1, y1, z1), (x0, y1, z1)], role, (0, 0, 1))
        if bottom:
            self.face([(x0, y0, z0), (x0, y1, z0), (x1, y1, z0), (x1, y0, z0)], role, (0, 0, -1))

    def sign_pane(self, y0, y1, z0, z1, x, uv_v0, uv_v1):
        """Front-facing signboard quad mapped into the procedural fascia atlas."""
        face = self.face([(x, y0, z0), (x, y1, z0), (x, y1, z1), (x, y0, z1)], "shop_sign", (1, 0, 0))
        self.uv_faces.append((face, ((0.02, uv_v0), (0.98, uv_v0), (0.98, uv_v1), (0.02, uv_v1))))

    def finish(self, name):
        mesh = self.build_mesh(name)
        obj = bpy_object(name, mesh, [material(role, *SHOP_PALETTE[role]) for role in self.roles])
        return obj

    def build_mesh(self, name):
        uv_layer = self.bm.loops.layers.uv.verify()
        explicit = {face: coords for face, coords in self.uv_faces}
        for face in self.bm.faces:
            coords = explicit.get(face)
            if coords:
                for loop, uv in zip(face.loops, coords):
                    loop[uv_layer].uv = uv
            else:
                for loop in face.loops:
                    loop[uv_layer].uv = (0.5, 0.08)
        cull = [
            f
            for f in self.bm.faces
            if f.normal.x < -0.5 or (f.normal.z < -0.5 and f.calc_center_median().z < 0.001)
        ]
        bmesh.ops.delete(self.bm, geom=cull, context="FACES")
        bmesh.ops.remove_doubles(self.bm, verts=self.bm.verts, dist=0.0005)
        obj = _object(name, self.bm, None)
        bm = bmesh.new()
        bm.from_mesh(obj.data)
        bmesh.ops.triangulate(
            bm, faces=[f for f in bm.faces if len(f.verts) > 4], quad_method="FIXED", ngon_method="EAR_CLIP"
        )
        bm.to_mesh(obj.data)
        bm.free()
        return obj


def bpy_object(name, obj, mats):
    for mat in mats:
        obj.data.materials.append(mat)
    return obj


def trim_portico():
    piece = Piece()
    piece.box((-1.05, 1.05), (-STOOP, -0.12), (0.0, 0.62), "step")
    piece.box((-0.95, 0.95), (-0.12, 0.0), (0.0, 0.34), "step")
    for side in (-1, 1):
        piece.box(sorted((side * DOOR_HALF, side * PIER)), (0.0, CASE_TOP), (0.0, 0.14), "frame")
    piece.pane([(-DOOR_HALF, 0.0), (DOOR_HALF, 0.0), (DOOR_HALF, 2.45), (-DOOR_HALF, 2.45)], 0.02, "door_paint")
    piece.pane([(-DOOR_HALF, 2.45), (DOOR_HALF, 2.45), (DOOR_HALF, CASE_TOP), (-DOOR_HALF, CASE_TOP)], 0.02, "frame")
    radius, spring = FANLIGHT
    piece.pane(arch_cap(radius, spring), 0.03, "glass")
    for k in range(1, 6):
        angle = math.pi * k / 6
        dy, dz = math.cos(angle), math.sin(angle)
        ny, nz = -dz * 0.012, dy * 0.012
        piece.face(
            [
                (0.035, ny, spring + nz),
                (0.035, dy * radius + ny, spring + dz * radius + nz),
                (0.035, dy * radius - ny, spring + dz * radius - nz),
                (0.035, -ny, spring - nz),
            ],
            "frame",
            (1, 0, 0),
        )
    piece.box((-0.03, 0.03), (1.1, 1.25), (0.02, 0.08), "gold")
    piece.box((-PIER - 0.1, PIER + 0.1), (CASE_TOP, CASE_TOP + 0.22), (0.0, 0.18), "frame")
    hood = [
        (0, CASE_TOP + 0.22),
        (0.2, CASE_TOP + 0.22),
        (0.28, CASE_TOP + 0.3),
        (0.28, CASE_TOP + 0.38),
        (0, CASE_TOP + 0.38),
    ]
    piece.prism(hood, "Y", -PIER - 0.2, PIER + 0.2, "frame")
    return piece.build("trim_portico")


def trim_modillions():
    piece = Piece()
    m = MODILLION
    step = 2 * BAY_HALF / m["count"]
    for k in range(m["count"]):
        y = -BAY_HALF + step * (k + 0.5)
        left, right, low, high, out = y - m["half"], y + m["half"], m["low"], m["high"], m["out"]
        piece.face([(out, left, low), (out, right, low), (out, right, high), (out, left, high)], "frame", (1, 0, 0))
        piece.face([(0.0, left, low), (out, left, low), (out, right, low), (0.0, right, low)], "frame", (0, 0, -1))
        for side, edge in ((-1, left), (1, right)):
            piece.face(
                [(0.0, edge, low), (out, edge, low), (out, edge, high), (0.0, edge, high)], "frame", (0, side, 0)
            )
    return piece.build("trim_modillions")


def add_awning(piece, primary_role, stripe_count=5, y0=-1.90, y1=1.90, z_mount=2.62, out=1.04):
    """5-stripe chunky sloped 3D awning welded flush under the signboard fascia."""
    step = (y1 - y0) / stripe_count
    x0 = 0.20
    z_lip = z_mount - 0.38
    z_val = z_lip - 0.18
    for i in range(stripe_count):
        sa = y0 + i * step
        sb = sa + step
        role = primary_role if i % 2 == 0 else "shop_cream"
        # Top sloped canvas
        piece.face([(x0, sa, z_mount), (x0, sb, z_mount), (out, sb, z_lip), (out, sa, z_lip)], role, (0.4, 0, 1))
        # Front scalloped/chunky valance face
        piece.face([(out, sa, z_lip), (out, sb, z_lip), (out, sb, z_val), (out, sa, z_val)], role, (1, 0, 0))
    # Left & right endcaps
    piece.face([(x0, y0, z_mount), (out, y0, z_lip), (x0, y0, z_lip)], primary_role, (0, -1, 0))
    piece.face([(x0, y1, z_mount), (x0, y1, z_lip), (out, y1, z_lip)], primary_role, (0, 1, 0))
    # Dark underside closing the wedge
    piece.face([(x0, y0, z_lip), (out, y0, z_lip), (out, y1, z_lip), (x0, y1, z_lip)], "shop_shade", (0, 0, -1))


def build_shopfront(name, primary_role, variant, accent_role="shop_cream", door_role=None):
    piece = ShopPiece()
    door_mat = door_role or primary_role

    # 1. Flush ground plinth skirt reaching -STOOP below storey origin + compact ground sill + opaque dark backing
    piece.slab((-1.98, 1.98), (-STOOP, 0.04), (0.0, 0.06), "shop_stone")
    piece.slab((-1.98, 1.98), (0.0, 0.06), (0.06, 0.14), "shop_stone", bottom=False, top=True)
    piece.pane([(-1.96, 0.04), (1.96, 0.04), (1.96, 3.16), (-1.96, 3.16)], 0.015, "shop_dark")

    # 2. Outer pilasters & divider pier between doorway & wide shop window (6 tris each)
    for y0, y1 in ((-1.96, -1.72), (-0.76, -0.56), (1.72, 1.96)):
        piece.slab((y0, y1), (0.04, 2.62), (0.015, 0.16), primary_role, bottom=False, top=False)

    # 3. Extruded fascia board + chamfered top stone cornice hood
    piece.slab((-1.98, 1.98), (2.62, 3.16), (0.015, 0.22), primary_role, bottom=True, top=False)
    hood = [(0.015, 3.16), (0.28, 3.16), (0.34, 3.24), (0.34, 3.36), (0.015, 3.36)]
    piece.prism(hood, "Y", -2.04, 2.04, "shop_stone")

    # 4. Left recessed entrance door (-1.72 .. -0.76) with threshold step & glazed top
    piece.slab((-1.74, -0.74), (0.04, 0.14), (0.015, 0.34), "shop_stone")
    piece.pane([(-1.68, 0.14), (-0.80, 0.14), (-0.80, 1.24), (-1.68, 1.24)], 0.05, door_mat)
    piece.pane([(-1.66, 1.28), (-0.82, 1.28), (-0.82, 2.48), (-1.66, 2.48)], 0.045, "shop_glow")
    piece.pane([(-1.50, 1.28), (-1.18, 1.28), (-0.88, 2.48), (-1.20, 2.48)], 0.055, "shop_glint")
    piece.slab((-1.70, -0.78), (1.22, 1.32), (0.045, 0.11), primary_role, bottom=True, top=True)
    piece.slab((-0.94, -0.84), (1.02, 1.20), (0.05, 0.13), "shop_gold", bottom=True, top=True)

    # 5. Right wide shopfront window (-0.56 .. +1.72) with kickplate, projecting stone sill, mullions & warm glow
    piece.slab((-0.56, 1.72), (0.04, 0.56), (0.015, 0.14), primary_role, bottom=False, top=False)
    piece.slab((-0.58, 1.74), (0.56, 0.65), (0.015, 0.22), "shop_stone", bottom=True, top=True)
    # Warm backlit interior display glass + lower amber counter band + top glow + sky glint
    piece.pane([(-0.56, 0.65), (1.72, 0.65), (1.72, 1.24), (-0.56, 1.24)], 0.035, "shop_warm")
    piece.pane([(-0.56, 1.24), (1.72, 1.24), (1.72, 2.62), (-0.56, 2.62)], 0.035, "shop_glow")
    piece.pane([(0.12, 0.65), (0.76, 0.65), (1.36, 2.62), (0.72, 2.62)], 0.045, "shop_glint")
    # Bold chunky transom & single central mullion
    piece.slab((-0.56, 1.72), (1.92, 2.02), (0.045, 0.11), primary_role, bottom=True, top=True)
    piece.slab((0.52, 0.64), (0.65, 2.62), (0.045, 0.11), primary_role, bottom=False, top=False)

    # 6. Distinct 3D fascia signage relief + UV-mapped crisp arcade signboard per shop archetype
    if variant == "cafe":
        # Cream plaque frame + full-width CAFE sign face
        piece.slab((-1.66, 1.66), (2.70, 3.08), (0.22, 0.255), accent_role, bottom=True, top=True)
        piece.sign_pane(-1.60, 1.60, 2.72, 3.06, 0.26, 0.805, 0.995)
    elif variant == "bakery":
        # Stepped cornice pediment + gold backing plaque + BAKERY sign face
        piece.slab((-0.56, 0.56), (3.16, 3.48), (0.015, 0.32), primary_role, bottom=False, top=True)
        piece.slab((-1.66, 1.66), (2.70, 3.08), (0.22, 0.255), "shop_gold", bottom=True, top=True)
        piece.sign_pane(-1.60, 1.60, 2.72, 3.06, 0.26, 0.610, 0.800)
    elif variant == "bistro":
        # Twin bright gold horizontal fascia rails + centered BISTRO sign face
        piece.slab((-1.82, 1.82), (2.68, 2.73), (0.22, 0.25), "shop_gold", bottom=False, top=True)
        piece.slab((-1.82, 1.82), (3.05, 3.10), (0.22, 0.25), "shop_gold", bottom=True, top=False)
        piece.sign_pane(-1.54, 1.54, 2.75, 3.03, 0.23, 0.415, 0.605)
    else:  # "pub"
        # Pitched mini-pediment crest + walnut plaque frame + THE CROWN sign face + gold keystone
        piece.prism([(0.015, 3.16), (0.34, 3.16), (0.26, 3.48), (0.015, 3.48)], "Y", -0.82, 0.82, primary_role)
        piece.slab((-1.60, 1.60), (2.70, 3.08), (0.22, 0.255), "shop_wood", bottom=False, top=False)
        piece.sign_pane(-1.52, 1.52, 2.72, 3.06, 0.26, 0.220, 0.410)
        piece.slab((-0.18, 0.18), (3.20, 3.36), (0.30, 0.35), "shop_gold", bottom=False, top=False)

    # 7. Integrated 5-stripe sloped 3D awning welded directly below the fascia
    add_awning(piece, primary_role)

    obj = piece.finish(name)
    bake_vertex_ao([obj], distance=0.85, samples=32, strength=0.65)
    return obj


def main():
    builders = (
        trim_portico,
        trim_modillions,
        lambda: build_shopfront("trim_shop_cafe", "shop_green", "cafe"),
        lambda: build_shopfront("trim_shop_bakery", "shop_red", "bakery"),
        lambda: build_shopfront("trim_shop_bistro", "shop_navy", "bistro"),
        lambda: build_shopfront("trim_shop_pub", "shop_teal", "pub", door_role="shop_wood"),
    )
    for build in builders:
        reset()
        root = build()
        export(root.name, [root], keep_uvs=root.name.startswith("trim_shop_"))


main()
