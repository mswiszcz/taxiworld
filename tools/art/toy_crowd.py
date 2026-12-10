"""Blocky arcade toy-hero modular pedestrians: source of truth for `client/public/models/ped_*.glb`.

Builds 16 original `bmesh` modular parts x 2 LODs (`near` and `_far` = 32 GLBs) from scratch,
matching the chunky faceted toy-hero style of `docs/gdd/reference/london-pickup.png` and
`docs/gdd/reference/sf-dropoff.png`:
  - `ped_body` (+ `_far`)
  - 5 tops (`ped_top_{tee,jacket,backpack,hoodie,tank}` + `_far`)
  - 4 bottoms (`ped_bottom_{jeans,shorts,skirt,cargos}` + `_far`)
  - 6 headwear/hair (`ped_head_{spiky,cap,bob,beanie,parted,bun}` + `_far`)

Run:
  Blender --background --factory-startup --python-exit-code 1 --python tools/art/toy_crowd.py -- [--out DIR] [--sheet PATH]
"""

import argparse
import json
import math
import os
import sys

import bmesh
import bpy
from mathutils import Euler, Matrix, Vector

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

import intake_core as core  # noqa: E402
from common import AO_ATTRIBUTE, BUDGETS, descendants, reset_scene, triangles  # noqa: E402
from contract import art_check, publish, staging  # noqa: E402
from intake import build_armature, select_only  # noqa: E402

REPO = os.path.abspath(os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", ".."))

# Shared 18-bone toy-hero skeleton (+X forward, +Y left, +Z up, feet on z = 0.0).
# Arms run along `crowd_anims.CANON` upper_arm->hand direction so `armFits` is near-identity.
SHOULDER_Z = 1.215
SHOULDER_Y = 0.215
ARM_DIR = Vector((0.0, 0.298, -0.426)).normalized()
UPPER_ARM_LEN = 0.215
FOREARM_LEN = 0.205
HAND_LEN = 0.110

ELBOW_L = Vector((0.0, SHOULDER_Y, SHOULDER_Z)) + ARM_DIR * UPPER_ARM_LEN
WRIST_L = ELBOW_L + ARM_DIR * FOREARM_LEN
TIP_L = WRIST_L + ARM_DIR * HAND_LEN

TOY_CANON = core.Landmarks(
    height=1.74,
    floor=0.0,
    cx=0.0,
    cy=0.0,
    crotch=0.7278,  # hips = 0.7278 + 0.03 * 1.74 = 0.780 m
    leg_x=0.0,
    hip_y=0.115,
    toe_x=0.14,
    neck_bottom=1.26,
    neck_top=1.32,
    shoulder=SHOULDER_Z,
    shoulder_y=SHOULDER_Y,
    tip_l=(TIP_L.x, TIP_L.y, TIP_L.z),
    tip_r=(TIP_L.x, -TIP_L.y, TIP_L.z),
)
TOY_BONES = core.skeleton(TOY_CANON)
ARM_RIGHT = ARM_DIR.cross(Vector((1.0, 0.0, 0.0))).normalized()

ZONES = ("skin", "hair", "top", "bottom", "detail")

# Srgb hex colours baked cleanly into linear vertex colours (`COLOR_0`).
WHITE_HEX = "#FFFFFF"
DARK_INK = "#161A22"
BROW_DARK = "#242731"
SMILE_WHITE = "#F8FAFC"
TEE_WHITE = "#F2F5FA"
SOLE_WHITE = "#F6F8FC"
PACK_BODY = "#343D4E"
PACK_STRAP = "#252B38"
PACK_POCKET = "#475266"
PACK_CLIP = "#E8B93B"
SHOE_RED = "#E53935"
SHOE_BLUE = "#2563EB"
SHOE_TEAL = "#14B8A6"
BOOT_TAN = "#9A6332"
BOOT_SOLE = "#272B33"
CAP_PATCH = "#F4F6FA"

AO_DISTANCE = 0.55
AO_SAMPLES = 32
AO_STRENGTH = 0.65
AO_FLOOR = 0.58

PREVIEW_OUTFITS = (
    ("ped_top_backpack", "ped_bottom_jeans", "ped_head_spiky", "#F06449", "#2D4B82", "#3B9AE8", "#6B4226", "#F4C29F"),
    ("ped_top_jacket", "ped_bottom_cargos", "ped_head_cap", "#3B9AE8", "#4B5548", "#E53935", "#3A2618", "#D99B72"),
    ("ped_top_hoodie", "ped_bottom_shorts", "ped_head_beanie", "#34B872", "#B9A27C", "#F5B800", "#1E1D23", "#8D5524"),
    ("ped_top_tee", "ped_bottom_skirt", "ped_head_bob", "#F06292", "#2D3E66", "#14B8A6", "#8C4A27", "#F2C6A0"),
    ("ped_top_tank", "ped_bottom_jeans", "ped_head_bun", "#F5C73B", "#3F6FB5", "#F06292", "#1B1B20", "#C68642"),
    ("ped_top_backpack", "ped_bottom_shorts", "ped_head_parted", "#1FB8B0", "#2B2D33", "#2563EB", "#262220", "#E8B490"),
    ("ped_top_jacket", "ped_bottom_skirt", "ped_head_cap", "#9B6CE8", "#8A2F3A", "#F97316", "#D9A441", "#F5CFAF"),
    ("ped_top_hoodie", "ped_bottom_cargos", "ped_head_spiky", "#E03E42", "#556B2F", "#8B5CF6", "#5E3C24", "#6B4423"),
)


def parse():
    argv = sys.argv[sys.argv.index("--") + 1 :] if "--" in sys.argv else []
    p = argparse.ArgumentParser(prog="toy_crowd")
    p.add_argument("--out", default=os.path.join(REPO, "client", "public"), help="Public root containing models/")
    p.add_argument("--sheet", help="Optional PNG path for 8-combo EEVEE diagnostic contact sheet")
    return p.parse_args(argv)


def srgb_to_linear(c):
    return c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4


def hex_rgba(hex_code, shade=1.0):
    h = hex_code.lstrip("#")
    r, g, b = (int(h[i : i + 2], 16) / 255.0 for i in (0, 2, 4))
    return (
        min(1.0, srgb_to_linear(r) * shade),
        min(1.0, srgb_to_linear(g) * shade),
        min(1.0, srgb_to_linear(b) * shade),
        1.0,
    )


def clamp_weights(shares):
    pairs = sorted(((k, float(v)) for k, v in shares.items() if v > 1e-4), key=lambda kv: -kv[1])[:2]
    total = sum(v for _, v in pairs) or 1.0
    return {k: v / total for k, v in pairs}


class MeshBuilder:
    """Clean faceted `bmesh` builder carrying per-face zone material, linear color, and per-vertex bone weights."""

    def __init__(self, name):
        self.name = name
        self.bm = bmesh.new()
        self.face_zone = []
        self.face_col = []
        self.vert_weights = []

    def add_ring_loft(self, rings, weights_per_ring, zone, color_hex=WHITE_HEX, shade=1.0, cap_start=True, cap_end=True):
        """Loft a tube through `rings` (each a list of Vector/3-tuples of equal length) with clean quad strips."""
        n = len(rings[0])
        rgba = hex_rgba(color_hex, shade)
        v_rings = []
        for pts, w in zip(rings, weights_per_ring):
            cw = clamp_weights(w)
            vr = [self.bm.verts.new(tuple(p)) for p in pts]
            for _ in vr:
                self.vert_weights.append(cw)
            v_rings.append(vr)
        for i in range(len(v_rings) - 1):
            a, b = v_rings[i], v_rings[i + 1]
            for j in range(n):
                nj = (j + 1) % n
                f = self.bm.faces.new((a[j], a[nj], b[nj], b[j]))
                self.face_zone.append(zone)
                self.face_col.append(rgba)
        if cap_start and len(v_rings[0]) >= 3:
            f = self.bm.faces.new(list(reversed(v_rings[0])))
            self.face_zone.append(zone)
            self.face_col.append(rgba)
        if cap_end and len(v_rings[-1]) >= 3:
            f = self.bm.faces.new(list(v_rings[-1]))
            self.face_zone.append(zone)
            self.face_col.append(rgba)

    def add_box(
        self,
        size,
        center,
        weights,
        zone,
        color_hex=WHITE_HEX,
        shade=1.0,
        bevel=0.0,
        rot=None,
        taper_x=(1.0, 1.0),
        taper_y=(1.0, 1.0),
    ):
        """Add an oriented, optionally tapered and chamfered low-poly block."""
        sx, sy, sz = size
        cx, cy, cz = center
        hx, hy, hz = sx * 0.5, sy * 0.5, sz * 0.5
        tx0, tx1 = taper_x
        ty0, ty1 = taper_y
        local_pts = [
            (-hx * tx0, -hy * ty0, -hz),
            (hx * tx0, -hy * ty0, -hz),
            (hx * tx0, hy * ty0, -hz),
            (-hx * tx0, hy * ty0, -hz),
            (-hx * tx1, -hy * ty1, hz),
            (hx * tx1, -hy * ty1, hz),
            (hx * tx1, hy * ty1, hz),
            (-hx * tx1, hy * ty1, hz),
        ]
        mat = Euler(rot, "XYZ").to_matrix().to_4x4() if rot else Matrix.Identity(4)
        mat.translation = Vector((cx, cy, cz))

        temp = bmesh.new()
        verts = [temp.verts.new(mat @ Vector(p)) for p in local_pts]
        faces_idx = (
            (0, 3, 2, 1),
            (4, 5, 6, 7),
            (0, 1, 5, 4),
            (1, 2, 6, 5),
            (2, 3, 7, 6),
            (3, 0, 4, 7),
        )
        for idxs in faces_idx:
            temp.faces.new([verts[i] for i in idxs])
        if bevel > 0.0:
            bmesh.ops.bevel(
                temp,
                geom=list(temp.edges),
                offset=min(bevel, min(sx, sy, sz) * 0.32),
                segments=1,
                affect="EDGES",
            )
        bmesh.ops.recalc_face_normals(temp, faces=list(temp.faces))
        rgba = hex_rgba(color_hex, shade)
        cw = clamp_weights(weights) if callable(weights) is False else None

        v_map = {}
        for v in temp.verts:
            nv = self.bm.verts.new(v.co)
            v_map[v] = nv
            self.vert_weights.append(clamp_weights(weights(v.co)) if callable(weights) else cw)
        for f in temp.faces:
            self.bm.faces.new([v_map[v] for v in f.verts])
            self.face_zone.append(zone)
            self.face_col.append(rgba)
        temp.free()

    def build_mesh(self, obj_name):
        self.bm.verts.index_update()
        self.bm.faces.index_update()
        # Preserve each face's authored zone/color across ear-clip triangulation cleanly via custom layers.
        z_layer = self.bm.faces.layers.int.new("zone_id")
        r_layer = self.bm.faces.layers.float.new("col_r")
        g_layer = self.bm.faces.layers.float.new("col_g")
        b_layer = self.bm.faces.layers.float.new("col_b")
        w_layers = {b.name: self.bm.verts.layers.float.new(f"w_{b.name}") for b in TOY_BONES if b.name != "root"}
        for idx, v in enumerate(self.bm.verts):
            for bname, share in self.vert_weights[idx].items():
                if bname in w_layers:
                    v[w_layers[bname]] = share
        for f, zname, rgba in zip(self.bm.faces, self.face_zone, self.face_col):
            f[z_layer] = ZONES.index(zname)
            f[r_layer], f[g_layer], f[b_layer] = rgba[0], rgba[1], rgba[2]

        self.bm.normal_update()
        ngons = [f for f in self.bm.faces if len(f.verts) > 3]
        if ngons:
            bmesh.ops.triangulate(self.bm, faces=ngons, ngon_method="EAR_CLIP")
        bmesh.ops.recalc_face_normals(self.bm, faces=list(self.bm.faces))
        self.bm.faces.index_update()

        mesh = bpy.data.meshes.new(obj_name)
        self.bm.to_mesh(mesh)
        for zname in ZONES:
            mat = bpy.data.materials.get(zname) or bpy.data.materials.new(zname)
            mesh.materials.append(mat)

        # Read back custom layers into material indices, `Col`, and unit UVs.
        self.bm.verts.index_update()
        self.bm.faces.index_update()
        col_attr = mesh.color_attributes.new("Col", "BYTE_COLOR", "CORNER")
        uv_layer = mesh.uv_layers.new(name="UVMap")
        vert_w = [
            {bname: v[layer] for bname, layer in w_layers.items() if v[layer] > 1e-4} for v in self.bm.verts
        ]
        # Normalized [0, 1] planar UVs satisfy `intake_core.quantized`.
        xs = [v.co.x for v in self.bm.verts] or [0.0]
        zs = [v.co.z for v in self.bm.verts] or [0.0]
        x0, xspan = min(xs), max(1e-4, max(xs) - min(xs))
        z0, zspan = min(zs), max(1e-4, max(zs) - min(zs))
        for p, bf in zip(mesh.polygons, self.bm.faces):
            p.use_smooth = False
            p.material_index = bf[z_layer]
            rgba = (bf[r_layer], bf[g_layer], bf[b_layer], 1.0)
            for li in p.loop_indices:
                col_attr.data[li].color = rgba
                vco = mesh.vertices[mesh.loops[li].vertex_index].co
                uv_layer.data[li].uv = (
                    max(0.0, min(1.0, (vco.x - x0) / xspan)),
                    max(0.0, min(1.0, (vco.z - z0) / zspan)),
                )
        mesh.color_attributes.active_color = col_attr
        self.bm.free()

        obj = bpy.data.objects.new(obj_name, mesh)
        bpy.context.scene.collection.objects.link(obj)
        groups = {b.name: obj.vertex_groups.new(name=b.name) for b in TOY_BONES if b.name != "root"}
        for vi, shares in enumerate(vert_w):
            for bname, share in clamp_weights(shares).items():
                if bname in groups:
                    groups[bname].add([vi], share, "REPLACE")
        return obj


def chamfer_ring(center, rx, ry, axis_x=Vector((1, 0, 0)), axis_y=Vector((0, 1, 0)), sides=6, oct_ratio=0.72):
    """Return a clean 4- or 8-point faceted low-poly cross-section ring."""
    c = Vector(center)
    dx, dy = Vector(axis_x) * rx, Vector(axis_y) * ry
    if sides <= 4:
        return [c + dx + dy, c - dx + dy, c - dx - dy, c + dx - dy]
    k = oct_ratio
    return [
        c + dx * 1.0 + dy * k,
        c + dx * k + dy * 1.0,
        c - dx * k + dy * 1.0,
        c - dx * 1.0 + dy * k,
        c - dx * 1.0 - dy * k,
        c - dx * k - dy * 1.0,
        c + dx * k - dy * 1.0,
        c + dx * 1.0 - dy * k,
    ]


def torso_weights(co):
    z = co.z
    if z < 0.87:
        return {"hips": 1.0}
    if z < 0.94:
        t = (z - 0.87) / 0.07
        return {"hips": 1.0 - t, "spine": t}
    if z < 1.05:
        return {"spine": 1.0}
    if z < 1.13:
        t = (z - 1.05) / 0.08
        return {"spine": 1.0 - t, "chest": t}
    return {"chest": 1.0}


def build_body(detail):
    mb = MeshBuilder("ped_body")
    near = detail == "near"
    ring_fn = lambda c, rx, ry, ax=Vector((1, 0, 0)), ay=Vector((0, 1, 0)): chamfer_ring(
        c, rx, ry, ax, ay, sides=4
    )

    # 1. Blocky bevelled head (z = 1.335 .. 1.650): slightly wider temples, square jaw.
    head_w = {"head": 1.0}
    head_bevel = 0.015 if near else 0.0
    mb.add_box(
        (0.258, 0.278, 0.315),
        (0.005, 0.0, 1.492),
        head_w,
        "skin",
        bevel=head_bevel,
        taper_x=(0.93, 1.0),
        taper_y=(0.88, 1.0),
    )
    if near:
        # Blocky ears & small chunky nose (unbeveled clean faceted blocks to keep tri budget lean).
        for side in (1, -1):
            mb.add_box((0.052, 0.034, 0.090), (-0.005, side * 0.146, 1.485), head_w, "skin", shade=0.92)
        mb.add_box((0.038, 0.042, 0.052), (0.132, 0.0, 1.470), head_w, "skin", shade=0.95)

    # Eyes, brows, and wide cheerful toy-hero grin (`detail`).
    eye_h = 0.044 if near else 0.048
    for side in (1, -1):
        mb.add_box((0.020, 0.042, eye_h), (0.128, side * 0.056, 1.505), head_w, "detail", DARK_INK)
        if near:
            mb.add_box((0.018, 0.054, 0.018), (0.129, side * 0.056, 1.548), head_w, "detail", BROW_DARK)
    mb.add_box((0.018, 0.116, 0.036), (0.126, 0.0, 1.396), head_w, "detail", SMILE_WHITE)

    # 2. Thick blocky neck + wide upper-chest/shoulder skin bridge (`z = 1.15 .. 1.355`) for sleeveless tanks.
    mb.add_box((0.120, 0.128, 0.105), (0.0, 0.0, 1.300), {"neck": 0.65, "head": 0.35}, "skin", shade=0.90)
    mb.add_box((0.165, 0.340, 0.120), (0.0, 0.0, 1.210), {"chest": 0.85, "neck": 0.15}, "skin", shade=0.94)

    # 3. Left & right blocky toy-hero arms (`upper_arm -> forearm -> chunky fist` + thumb block).
    x_fwd = Vector((1.0, 0.0, 0.0))
    for side_name, sign in (("l", 1.0), ("r", -1.0)):
        u_bone, f_bone, h_bone = f"upper_arm_{side_name}", f"forearm_{side_name}", f"hand_{side_name}"
        sh = Vector((0.0, sign * (SHOULDER_Y - 0.036), SHOULDER_Z))
        ax_side = Vector((0.0, sign * ARM_DIR.y, ARM_DIR.z)).normalized()
        ax_perp = ax_side.cross(x_fwd).normalized() if sign > 0 else x_fwd.cross(ax_side).normalized()
        el = Vector((0.0, sign * ELBOW_L.y, ELBOW_L.z))
        wr = Vector((0.0, sign * WRIST_L.y, WRIST_L.z))
        palm_mid = wr + ax_side * 0.052
        knuckle = wr + ax_side * HAND_LEN

        if near:
            rings = [
                ring_fn(sh, 0.044, 0.046, x_fwd, ax_perp),
                ring_fn(el, 0.042, 0.042, x_fwd, ax_perp),
                ring_fn(el.lerp(wr, 0.60), 0.048, 0.048, x_fwd, ax_perp),
                ring_fn(wr, 0.042, 0.042, x_fwd, ax_perp),
                ring_fn(palm_mid, 0.054, 0.046, x_fwd, ax_perp),
                ring_fn(knuckle, 0.048, 0.040, x_fwd, ax_perp),
            ]
            w_list = [
                {"chest": 0.25, u_bone: 0.75},
                {u_bone: 0.5, f_bone: 0.5},
                {f_bone: 1.0},
                {f_bone: 0.5, h_bone: 0.5},
                {h_bone: 1.0},
                {h_bone: 1.0},
            ]
        else:
            rings = [
                ring_fn(sh, 0.044, 0.045, x_fwd, ax_perp),
                ring_fn(el, 0.042, 0.042, x_fwd, ax_perp),
                ring_fn(wr, 0.042, 0.042, x_fwd, ax_perp),
                ring_fn(knuckle, 0.048, 0.040, x_fwd, ax_perp),
            ]
            w_list = [
                {"chest": 0.25, u_bone: 0.75},
                {u_bone: 0.5, f_bone: 0.5},
                {f_bone: 0.5, h_bone: 0.5},
                {h_bone: 1.0},
            ]
        mb.add_ring_loft(rings, w_list, "skin")

        if near:
            thumb_at = palm_mid + x_fwd * 0.045 - ax_perp * 0.022 + ax_side * 0.010
            mb.add_box((0.036, 0.032, 0.048), thumb_at, {h_bone: 1.0}, "skin", shade=0.93)

    return mb.build_mesh("figure")


def add_torso_shell(mb, near, z0=0.765, z1=1.265, bottom_rx=0.118, bottom_ry=0.184, top_rx=0.130, top_ry=0.214, zone="top", color_hex=WHITE_HEX, shade=1.0):
    ring_fn = lambda c, rx, ry: chamfer_ring(c, rx, ry, sides=8 if near else 4)
    zs = (z0, 0.90, 1.07, z1) if near else (z0, 1.02, z1)
    rings, ws = [], []
    for z in zs:
        t = (z - z0) / (z1 - z0)
        rx = bottom_rx + (top_rx - bottom_rx) * t
        ry = bottom_ry + (top_ry - bottom_ry) * t
        rings.append(ring_fn((0.0, 0.0, z), rx, ry))
        ws.append(torso_weights(Vector((0.0, 0.0, z))))
    mb.add_ring_loft(rings, ws, zone, color_hex, shade)


def add_sleeve(mb, near, side_name, sign, end_t=0.42, cuffed=True, rx=0.058, ry=0.058, zone="top", color_hex=WHITE_HEX, shade=1.0):
    ring_fn = lambda c, r_x, r_y, ax, ay: chamfer_ring(c, r_x, r_y, ax, ay, sides=4)
    u_bone, f_bone = f"upper_arm_{side_name}", f"forearm_{side_name}"
    x_fwd = Vector((1.0, 0.0, 0.0))
    sh = Vector((0.0, sign * (SHOULDER_Y - 0.034), SHOULDER_Z + 0.008))
    ax_side = Vector((0.0, sign * ARM_DIR.y, ARM_DIR.z)).normalized()
    ax_perp = ax_side.cross(x_fwd).normalized() if sign > 0 else x_fwd.cross(ax_side).normalized()
    el = Vector((0.0, sign * ELBOW_L.y, ELBOW_L.z))
    wr = Vector((0.0, sign * WRIST_L.y, WRIST_L.z))
    arm_total = (wr - sh).length
    stop_pt = sh + ax_side * (arm_total * end_t)

    if end_t <= 0.55:
        mid = sh.lerp(stop_pt, 0.55)
        rings = [
            ring_fn(sh, rx * 1.04, ry * 1.04, x_fwd, ax_perp),
            ring_fn(mid, rx, ry, x_fwd, ax_perp),
            ring_fn(stop_pt, rx * (1.08 if cuffed else 0.96), ry * (1.08 if cuffed else 0.96), x_fwd, ax_perp),
        ]
        ws = [{"chest": 0.45, u_bone: 0.55}, {u_bone: 1.0}, {u_bone: 0.85, f_bone: 0.15}]
    else:
        mid_f = el.lerp(wr, 0.60)
        rings = [
            ring_fn(sh, rx * 1.05, ry * 1.05, x_fwd, ax_perp),
            ring_fn(el, rx * 1.00, ry * 1.00, x_fwd, ax_perp),
            ring_fn(mid_f, rx * 1.04, ry * 1.04, x_fwd, ax_perp),
            ring_fn(stop_pt, rx * 0.96, ry * 0.96, x_fwd, ax_perp),
        ]
        ws = [{"chest": 0.45, u_bone: 0.55}, {u_bone: 0.5, f_bone: 0.5}, {f_bone: 1.0}, {f_bone: 1.0}]
    mb.add_ring_loft(rings, ws, zone, color_hex, shade)
    if near and cuffed:
        cuff_a = stop_pt - ax_side * 0.025
        cuff_b = stop_pt + ax_side * 0.012
        mb.add_ring_loft(
            [ring_fn(cuff_a, rx * 1.15, ry * 1.15, x_fwd, ax_perp), ring_fn(cuff_b, rx * 1.15, ry * 1.15, x_fwd, ax_perp)],
            [ws[-1], ws[-1]],
            zone,
            color_hex,
            shade * 0.88,
        )


def build_top(variant, detail):
    mb = MeshBuilder(variant)
    near = detail == "near"

    if variant == "ped_top_tee":
        add_torso_shell(mb, near, zone="top")
        for side_name, sign in (("l", 1.0), ("r", -1.0)):
            add_sleeve(mb, near, side_name, sign, end_t=0.40, cuffed=True, rx=0.056, ry=0.058)
        mb.add_box((0.058, 0.140, 0.045), (0.088, 0.0, 1.248), {"chest": 1.0}, "detail", TEE_WHITE)
        mb.add_box((0.155, 0.175, 0.026), (-0.010, 0.0, 1.272), {"chest": 1.0}, "top", shade=0.90)

    elif variant == "ped_top_jacket":
        add_torso_shell(mb, near, z0=0.770, z1=1.258, bottom_rx=0.114, bottom_ry=0.168, top_rx=0.122, top_ry=0.184, zone="detail", color_hex=TEE_WHITE)
        for sign in (1.0, -1.0):
            mb.add_box(
                (0.268, 0.148, 0.505),
                (-0.004, sign * 0.132, 1.018),
                torso_weights,
                "top",
                taper_x=(0.94, 1.02),
            )
            if near:
                mb.add_box((0.026, 0.092, 0.075), (0.125, sign * 0.128, 0.90), {"spine": 1.0}, "top", shade=0.86)
        mb.add_box((0.265, 0.375, 0.068), (-0.008, 0.0, 0.798), {"hips": 1.0}, "top", shade=0.86)
        mb.add_box((0.210, 0.255, 0.068), (-0.028, 0.0, 1.275), {"chest": 1.0}, "top", shade=0.88)
        for side_name, sign in (("l", 1.0), ("r", -1.0)):
            add_sleeve(mb, near, side_name, sign, end_t=0.94, cuffed=True, rx=0.064, ry=0.064)

    elif variant == "ped_top_backpack":
        add_torso_shell(mb, near, zone="top")
        for side_name, sign in (("l", 1.0), ("r", -1.0)):
            add_sleeve(mb, near, side_name, sign, end_t=0.40, cuffed=True, rx=0.056, ry=0.058)
        if near:
            mb.add_box((0.065, 0.125, 0.055), (0.095, 0.0, 1.244), {"chest": 1.0}, "detail", TEE_WHITE)
            for sign in (1.0, -1.0):
                mb.add_box((0.088, 0.080, 0.038), (0.078, sign * 0.072, 1.268), {"chest": 1.0}, "top", shade=0.90, rot=(0.0, 0.15, sign * 0.28))
        pack_w = lambda co: {"chest": 1.0} if co.z >= 1.04 else {"chest": 0.5, "spine": 0.5}
        mb.add_box((0.155, 0.265, 0.385), (-0.195, 0.0, 1.045), pack_w, "detail", PACK_BODY, bevel=0.014 if near else 0.0, taper_y=(1.0, 0.90))
        if near:
            mb.add_box((0.048, 0.195, 0.165), (-0.282, 0.0, 0.955), {"chest": 0.4, "spine": 0.6}, "detail", PACK_POCKET)
            for sign in (1.0, -1.0):
                mb.add_box((0.080, 0.042, 0.125), (-0.195, sign * 0.145, 0.955), {"chest": 0.4, "spine": 0.6}, "detail", PACK_STRAP)
            mb.add_box((0.032, 0.085, 0.044), (-0.190, 0.0, 1.258), {"chest": 1.0}, "detail", PACK_STRAP)
            mb.add_box((0.052, 0.030, 0.024), (-0.285, 0.0, 1.045), {"chest": 0.6, "spine": 0.4}, "detail", PACK_CLIP)
            for sign in (1.0, -1.0):
                mb.add_box((0.036, 0.044, 0.370), (0.122, sign * 0.118, 1.068), torso_weights, "detail", PACK_STRAP, rot=(sign * -0.07, 0.0, 0.0))
                mb.add_box((0.230, 0.044, 0.036), (-0.015, sign * 0.110, 1.268), {"chest": 1.0}, "detail", PACK_STRAP)
                mb.add_box((0.215, 0.032, 0.030), (-0.035, sign * 0.175, 0.880), {"hips": 0.3, "spine": 0.7}, "detail", PACK_STRAP)
        else:
            for sign in (1.0, -1.0):
                mb.add_box((0.036, 0.044, 0.370), (0.122, sign * 0.118, 1.068), torso_weights, "detail", PACK_STRAP)

    elif variant == "ped_top_hoodie":
        add_torso_shell(mb, near, z0=0.765, z1=1.270, bottom_rx=0.126, bottom_ry=0.192, top_rx=0.136, top_ry=0.216, zone="top")
        for side_name, sign in (("l", 1.0), ("r", -1.0)):
            add_sleeve(mb, near, side_name, sign, end_t=0.94, cuffed=True, rx=0.066, ry=0.066)
        mb.add_box((0.180, 0.250, 0.105), (-0.085, 0.0, 1.285), {"chest": 1.0}, "top", shade=0.88, bevel=0.014 if near else 0.0)
        mb.add_box((0.050, 0.245, 0.140), (0.124, 0.0, 0.895), {"hips": 0.4, "spine": 0.6}, "top", shade=0.88)
        if near:
            for sign in (1.0, -1.0):
                mb.add_box((0.016, 0.016, 0.135), (0.132, sign * 0.042, 1.155), {"chest": 1.0}, "detail", TEE_WHITE)

    elif variant == "ped_top_tank":
        add_torso_shell(mb, near, z0=0.765, z1=1.258, bottom_rx=0.118, bottom_ry=0.182, top_rx=0.126, top_ry=0.198, zone="top")
        if near:
            mb.add_box((0.030, 0.145, 0.026), (0.106, 0.0, 1.242), {"chest": 1.0}, "detail", TEE_WHITE)
            for sign in (1.0, -1.0):
                mb.add_box((0.155, 0.044, 0.034), (0.0, sign * 0.145, 1.262), {"chest": 1.0}, "top", shade=0.92)
    else:
        raise ValueError(f"Unknown top variant: {variant}")

    return mb.build_mesh("figure")


def add_oversized_sneaker(mb, near, side_name, sign, upper_hex, sole_hex=SOLE_WHITE, sock_hex=None, height=0.125):
    ring_fn = lambda c, rx, ry: chamfer_ring(c, rx, ry, sides=4)
    leg_y = sign * 0.115
    f_bone = f"foot_{side_name}"
    s_bone = f"shin_{side_name}"
    sole_h = 0.044
    mb.add_box((0.268, 0.144, sole_h), (0.045, leg_y, sole_h * 0.5), {f_bone: 1.0}, "detail", sole_hex, bevel=0.008 if near else 0.0)
    upper_h = height - sole_h
    mb.add_box(
        (0.252, 0.136, upper_h),
        (0.040, leg_y, sole_h + upper_h * 0.5),
        {f_bone: 0.85, s_bone: 0.15},
        "detail",
        upper_hex,
        bevel=0.010 if near else 0.0,
        taper_x=(1.0, 0.88),
        taper_y=(1.0, 0.90),
    )
    if near:
        mb.add_box((0.062, 0.122, upper_h * 0.50), (0.145, leg_y, sole_h + upper_h * 0.25), {f_bone: 1.0}, "detail", sole_hex)
        mb.add_box((0.042, 0.084, 0.034), (0.075, leg_y, height + 0.010), {f_bone: 0.7, s_bone: 0.3}, "detail", sole_hex)
    if sock_hex:
        mb.add_ring_loft(
            [ring_fn((0.0, leg_y, 0.11), 0.056, 0.056), ring_fn((0.0, leg_y, 0.22), 0.058, 0.058)],
            [{f_bone: 0.4, s_bone: 0.6}, {s_bone: 1.0}],
            "detail",
            sock_hex,
        )


def build_bottom(variant, detail):
    mb = MeshBuilder(variant)
    near = detail == "near"
    ring_fn = lambda c, rx, ry: chamfer_ring(c, rx, ry, sides=4)

    # Pelvis / trouser waistband block (kept flush with skirt/waist).
    pelvis_w = 0.305 if variant == "ped_bottom_skirt" else 0.340
    pelvis_d = 0.190 if variant == "ped_bottom_skirt" else 0.205
    mb.add_box((pelvis_d, pelvis_w, 0.130), (0.0, 0.0, 0.728), {"hips": 1.0}, "bottom", shade=0.92)

    if variant in ("ped_bottom_jeans", "ped_bottom_cargos"):
        rx = 0.082 if variant == "ped_bottom_cargos" else 0.074
        ry = 0.082 if variant == "ped_bottom_cargos" else 0.074
        for side_name, sign in (("l", 1.0), ("r", -1.0)):
            leg_y = sign * 0.115
            t_bone, s_bone, f_bone = f"thigh_{side_name}", f"shin_{side_name}", f"foot_{side_name}"
            if near:
                rings = [
                    ring_fn((0.0, leg_y, 0.715), rx * 1.04, ry * 1.04),
                    ring_fn((0.0, leg_y, 0.440), rx, ry),
                    ring_fn((0.0, leg_y, 0.210), rx * 0.94, ry * 0.94),
                    ring_fn((0.0, leg_y, 0.125), rx * 0.92, ry * 0.92),
                ]
                ws = [{"hips": 0.3, t_bone: 0.7}, {t_bone: 0.5, s_bone: 0.5}, {s_bone: 1.0}, {s_bone: 0.8, f_bone: 0.2}]
            else:
                rings = [
                    ring_fn((0.0, leg_y, 0.715), rx * 1.04, ry * 1.04),
                    ring_fn((0.0, leg_y, 0.440), rx, ry),
                    ring_fn((0.0, leg_y, 0.125), rx * 0.92, ry * 0.92),
                ]
                ws = [{"hips": 0.3, t_bone: 0.7}, {t_bone: 0.5, s_bone: 0.5}, {s_bone: 0.8, f_bone: 0.2}]
            mb.add_ring_loft(rings, ws, "bottom")

            if variant == "ped_bottom_jeans":
                if near:
                    mb.add_box((rx * 2.25, ry * 2.25, 0.070), (0.0, leg_y, 0.165), {s_bone: 0.85, f_bone: 0.15}, "bottom", shade=0.88)
                add_oversized_sneaker(mb, near, side_name, sign, SHOE_RED, SOLE_WHITE, height=0.125)
            else:
                if near:
                    mb.add_box((0.105, 0.032, 0.150), (0.0, sign * (0.115 + ry + 0.010), 0.565), {t_bone: 1.0}, "bottom", shade=0.88)
                add_oversized_sneaker(mb, near, side_name, sign, BOOT_TAN, BOOT_SOLE, height=0.175)

    elif variant == "ped_bottom_shorts":
        for side_name, sign in (("l", 1.0), ("r", -1.0)):
            leg_y = sign * 0.115
            t_bone, s_bone, f_bone = f"thigh_{side_name}", f"shin_{side_name}", f"foot_{side_name}"
            mb.add_ring_loft(
                [ring_fn((0.0, leg_y, 0.72), 0.080, 0.080), ring_fn((0.0, leg_y, 0.43), 0.078, 0.078)],
                [{"hips": 0.3, t_bone: 0.7}, {t_bone: 0.65, s_bone: 0.35}],
                "bottom",
            )
            if near:
                mb.add_box((0.095, 0.028, 0.118), (0.0, sign * 0.198, 0.545), {t_bone: 1.0}, "bottom", shade=0.88)
            mb.add_ring_loft(
                [ring_fn((0.0, leg_y, 0.48), 0.058, 0.058), ring_fn((0.0, leg_y, 0.21), 0.054, 0.054)],
                [{t_bone: 0.4, s_bone: 0.6}, {s_bone: 1.0}],
                "skin",
            )
            add_oversized_sneaker(mb, near, side_name, sign, SHOE_BLUE, SOLE_WHITE, sock_hex=TEE_WHITE, height=0.125)

    elif variant == "ped_bottom_skirt":
        segs = 12 if near else 8
        z_levels = (0.765, 0.61, 0.45)
        skirt_rings, skirt_ws = [], []
        for z in z_levels:
            t = (0.765 - z) / 0.315
            rx = 0.122 + 0.075 * t
            ry = 0.188 + 0.095 * t
            ring, rw = [], []
            for k in range(segs):
                ang = (2.0 * math.pi * k) / segs
                pleat = 1.0 + (0.070 * t if near and k % 2 == 1 else 0.0)
                pt = Vector((math.cos(ang) * rx * pleat, math.sin(ang) * ry * pleat, z))
                ring.append(pt)
                if z > 0.70 or abs(pt.y) < 0.04:
                    rw.append({"hips": 1.0})
                elif pt.y > 0.0:
                    w_leg = 0.35 * t * min(1.0, pt.y / 0.15)
                    rw.append({"hips": 1.0 - w_leg, "thigh_l": w_leg})
                else:
                    w_leg = 0.35 * t * min(1.0, -pt.y / 0.15)
                    rw.append({"hips": 1.0 - w_leg, "thigh_r": w_leg})
            skirt_rings.append(ring)
            skirt_ws.append(rw)
        rgba = hex_rgba(WHITE_HEX, 1.0)
        vr_all = []
        for pts, rws in zip(skirt_rings, skirt_ws):
            vr = [mb.bm.verts.new(tuple(p)) for p in pts]
            for w in rws:
                mb.vert_weights.append(clamp_weights(w))
            vr_all.append(vr)
        for i in range(len(vr_all) - 1):
            a, b = vr_all[i], vr_all[i + 1]
            for j in range(segs):
                nj = (j + 1) % segs
                mb.bm.faces.new((a[nj], a[j], b[j], b[nj]))
                mb.face_zone.append("bottom")
                mb.face_col.append(rgba)
        mb.bm.faces.new(list(vr_all[0]))
        mb.face_zone.append("bottom")
        mb.face_col.append(rgba)
        mb.bm.faces.new(list(reversed(vr_all[-1])))
        mb.face_zone.append("bottom")
        mb.face_col.append(hex_rgba(WHITE_HEX, 0.85))

        for side_name, sign in (("l", 1.0), ("r", -1.0)):
            leg_y = sign * 0.115
            t_bone, s_bone, f_bone = f"thigh_{side_name}", f"shin_{side_name}", f"foot_{side_name}"
            mb.add_ring_loft(
                [
                    ring_fn((0.0, leg_y, 0.56), 0.060, 0.060),
                    ring_fn((0.0, leg_y, 0.44), 0.056, 0.056),
                    ring_fn((0.0, leg_y, 0.12), 0.054, 0.054),
                ],
                [{t_bone: 1.0}, {t_bone: 0.5, s_bone: 0.5}, {s_bone: 0.8, f_bone: 0.2}],
                "skin",
            )
            add_oversized_sneaker(mb, near, side_name, sign, SHOE_TEAL, SOLE_WHITE, height=0.118)
    else:
        raise ValueError(f"Unknown bottom variant: {variant}")

    return mb.build_mesh("figure")


def add_sunglasses(mb, near):
    head_w = {"head": 1.0}
    for sign in (1.0, -1.0):
        mb.add_box((0.020, 0.100, 0.064), (0.136, sign * 0.064, 1.508), head_w, "detail", DARK_INK)
        if near:
            mb.add_box((0.148, 0.018, 0.020), (0.064, sign * 0.140, 1.515), head_w, "detail", "#262B36")
    mb.add_box((0.020, 0.052, 0.020), (0.136, 0.0, 1.522), head_w, "detail", "#262B36")


def build_headwear(variant, detail):
    mb = MeshBuilder(variant)
    near = detail == "near"
    hw = {"head": 1.0}
    bev = 0.012 if near else 0.0

    if variant == "ped_head_spiky":
        mb.add_box((0.268, 0.296, 0.092), (-0.008, 0.0, 1.622), hw, "hair", bevel=bev)
        mb.add_box((0.165, 0.294, 0.155), (-0.068, 0.0, 1.545), hw, "hair", shade=0.92)
        if near:
            # Clean temple sideburns framing the forehead/sunglasses.
            for sign in (1.0, -1.0):
                mb.add_box((0.080, 0.032, 0.078), (0.055, sign * 0.144, 1.560), hw, "hair", shade=0.94)
            # Swept angled blocky hair spikes (`z <= 1.742`).
            mb.add_box((0.185, 0.165, 0.082), (0.048, -0.020, 1.688), hw, "hair", rot=(0.0, -0.32, 0.0), taper_x=(1.0, 0.55), taper_y=(1.0, 0.65))
            mb.add_box((0.125, 0.110, 0.072), (0.075, 0.045, 1.705), hw, "hair", shade=0.95, rot=(0.12, -0.45, 0.0), taper_x=(1.0, 0.45), taper_y=(1.0, 0.55))
        else:
            mb.add_box((0.195, 0.195, 0.082), (0.045, 0.0, 1.688), hw, "hair", rot=(0.0, -0.30, 0.0), taper_x=(1.0, 0.60), taper_y=(1.0, 0.70))
        add_sunglasses(mb, near)

    elif variant == "ped_head_cap":
        mb.add_box((0.205, 0.295, 0.095), (-0.042, 0.0, 1.540), hw, "hair", shade=0.94)
        mb.add_box((0.285, 0.305, 0.130), (0.002, 0.0, 1.635), hw, "top", bevel=bev, taper_x=(1.0, 0.90), taper_y=(1.0, 0.90))
        mb.add_box((0.125, 0.265, 0.026), (0.192, 0.0, 1.576), hw, "top", shade=0.92, rot=(0.0, 0.08, 0.0))
        if near:
            mb.add_box((0.022, 0.116, 0.064), (0.138, 0.0, 1.626), hw, "detail", CAP_PATCH)
            mb.add_box((0.042, 0.042, 0.020), (0.0, 0.0, 1.708), hw, "top", shade=0.88)

    elif variant == "ped_head_bob":
        mb.add_box((0.285, 0.310, 0.105), (-0.005, 0.0, 1.632), hw, "hair", bevel=bev)
        mb.add_box((0.165, 0.315, 0.255), (-0.075, 0.0, 1.480), hw, "hair", shade=0.92, taper_y=(1.08, 0.96))
        for sign in (1.0, -1.0):
            mb.add_box((0.145, 0.055, 0.235), (0.035, sign * 0.148, 1.495), hw, "hair", shade=0.96, rot=(sign * -0.10, 0.0, 0.0))
            if near:
                mb.add_box((0.082, 0.092, 0.060), (0.102, sign * 0.085, 1.595), hw, "hair", shade=0.96, rot=(sign * 0.18, 0.22, 0.0))

    elif variant == "ped_head_beanie":
        mb.add_box((0.235, 0.296, 0.095), (-0.028, 0.0, 1.542), hw, "hair")
        mb.add_box((0.295, 0.315, 0.068), (0.0, 0.0, 1.608), hw, "top", shade=0.88, bevel=bev)
        mb.add_box((0.265, 0.285, 0.105), (-0.006, 0.0, 1.682), hw, "top", shade=1.0, bevel=bev, taper_x=(1.0, 0.78), taper_y=(1.0, 0.78))

    elif variant == "ped_head_parted":
        mb.add_box((0.275, 0.296, 0.090), (-0.004, 0.0, 1.622), hw, "hair", bevel=bev)
        mb.add_box((0.170, 0.294, 0.155), (-0.068, 0.0, 1.545), hw, "hair", shade=0.92)
        mb.add_box((0.255, 0.185, 0.060), (0.022, 0.052, 1.678), hw, "hair")
        add_sunglasses(mb, near)

    elif variant == "ped_head_bun":
        mb.add_box((0.275, 0.298, 0.098), (-0.006, 0.0, 1.620), hw, "hair", bevel=bev)
        mb.add_box((0.165, 0.294, 0.145), (-0.072, 0.0, 1.540), hw, "hair", shade=0.92)
        mb.add_box((0.124, 0.142, 0.034), (-0.045, 0.0, 1.672), hw, "top")
        mb.add_box((0.118, 0.118, 0.082), (-0.048, 0.0, 1.702), hw, "hair", shade=0.95, bevel=bev)
        if near:
            for sign in (1.0, -1.0):
                mb.add_box((0.062, 0.040, 0.105), (0.088, sign * 0.128, 1.535), hw, "hair")
    else:
        raise ValueError(f"Unknown headwear variant: {variant}")

    return mb.build_mesh("figure")


BUILDERS = {
    "ped_body": build_body,
    **{k: (lambda d, v=k: build_top(v, d)) for k in ("ped_top_tee", "ped_top_jacket", "ped_top_backpack", "ped_top_hoodie", "ped_top_tank")},
    **{k: (lambda d, v=k: build_bottom(v, d)) for k in ("ped_bottom_jeans", "ped_bottom_shorts", "ped_bottom_skirt", "ped_bottom_cargos")},
    **{k: (lambda d, v=k: build_headwear(v, d)) for k in ("ped_head_spiky", "ped_head_cap", "ped_head_bob", "ped_head_beanie", "ped_head_parted", "ped_head_bun")},
}


def rig_object(name, mesh_obj, bones):
    root = bpy.data.objects.new(name, None)
    bpy.context.scene.collection.objects.link(root)
    rig = build_armature(bones, root)
    rig.name = rig.data.name = "rig"
    mesh_obj.parent = rig
    modifier = mesh_obj.modifiers.new("rig", "ARMATURE")
    modifier.object = rig
    return root, rig, modifier


def bake_part_ao(target_objs, occluder_objs):
    """Bake Cycles vertex AO onto `target_objs` occluded by `occluder_objs` + ground plane."""
    scene = bpy.context.scene
    scene.render.engine = "CYCLES"
    scene.cycles.device = "CPU"
    scene.cycles.samples = AO_SAMPLES
    scene.cycles.use_denoising = False
    if scene.world is None:
        scene.world = bpy.data.worlds.new("ao_world")
    scene.world.light_settings.distance = AO_DISTANCE

    everything = [o for o in scene.objects if o.type == "MESH"]

    # Build ground plane under z = 0 for grounded shoe/hem shadows.
    plane_bm = bmesh.new()
    bmesh.ops.create_cube(plane_bm, size=1.0)
    bmesh.ops.scale(plane_bm, vec=(12.0, 12.0, 0.2), verts=plane_bm.verts)
    bmesh.ops.translate(plane_bm, vec=(0.0, 0.0, -0.1), verts=plane_bm.verts)
    plane_mesh = bpy.data.meshes.new("ao_ground")
    plane_bm.to_mesh(plane_mesh)
    plane_bm.free()
    plane_obj = bpy.data.objects.new("ao_ground", plane_mesh)
    bpy.context.scene.collection.objects.link(plane_obj)

    visible = set(target_objs) | set(occluder_objs)
    for obj in everything:
        obj.hide_render = obj not in visible
    plane_obj.hide_render = False

    for obj in target_objs:
        mesh = obj.data
        ao_bake = mesh.color_attributes.new("ao_bake", "FLOAT_COLOR", "POINT")
        mesh.color_attributes.active_color = ao_bake
        select_only(obj)
        bpy.ops.object.bake(type="AO", target="VERTEX_COLORS", use_clear=True)
        values = [0.0] * (len(ao_bake.data) * 4)
        ao_bake.data.foreach_get("color", values)
        ao_attr = mesh.attributes.new(AO_ATTRIBUTE, "FLOAT", "POINT")
        ao_attr.data.foreach_set("value", [max(AO_FLOOR, 1.0 - AO_STRENGTH * (1.0 - min(1.0, values[i]))) for i in range(0, len(values), 4)])
        mesh.color_attributes.remove(ao_bake)
        mesh.color_attributes.active_color = mesh.color_attributes["Col"]

    bpy.data.objects.remove(plane_obj, do_unlink=True)
    for obj in everything:
        obj.hide_render = False


def export_part(root, output, models_dir, scratch_dir, family):
    staged = os.path.join(scratch_dir, f"{output}.glb")
    select_only(*descendants(root))
    bpy.ops.export_scene.gltf(
        filepath=staged,
        export_format="GLB",
        use_selection=True,
        export_apply=False,
        export_yup=True,
        export_texcoords=True,
        export_normals=False,
        export_materials="EXPORT",
        export_image_format="NONE",
        export_skins=True,
        export_morph=False,
        export_animations=False,
        export_extras=False,
        export_cameras=False,
        export_lights=False,
        export_vertex_color="ACTIVE",
        export_attributes=True,
    )
    with open(staged, "rb") as file:
        packed = core.quantized(file.read())
    with open(staged, "wb") as file:
        file.write(packed)
    problems = art_check(staged, family)
    if problems:
        sys.exit("\n".join(problems) + f"\n{output}.glb rejected by art_check")
    return staged, os.path.join(models_dir, f"{output}.glb")


def render_combo_sheet(sheet_path):
    """Render an 8-outfit EEVEE contact sheet (`2x4`) using our newly built GLBs/meshes tinted by `PREVIEW_OUTFITS`."""
    reset_scene()
    scene = bpy.context.scene
    scene.render.engine = "BLENDER_EEVEE"
    scene.view_settings.view_transform = "Standard"
    scene.render.resolution_x = 1920
    scene.render.resolution_y = 1080
    scene.render.image_settings.file_format = "PNG"

    world = bpy.data.worlds.new("sheet_world")
    world.use_nodes = True
    world.node_tree.nodes["Background"].inputs[0].default_value = (0.86, 0.89, 0.94, 1.0)
    world.node_tree.nodes["Background"].inputs[1].default_value = 0.85
    scene.world = world

    sun = bpy.data.objects.new("sun", bpy.data.lights.new("sun", "SUN"))
    sun.data.energy = 2.6
    sun.rotation_euler = (math.radians(38), math.radians(15), math.radians(35))
    scene.collection.objects.link(sun)

    def make_zone_mat(mat_name, hex_code):
        mat = bpy.data.materials.new(mat_name)
        mat.use_nodes = True
        nt = mat.node_tree
        nt.nodes.clear()
        out = nt.nodes.new("ShaderNodeOutputMaterial")
        bsdf = nt.nodes.new("ShaderNodeBsdfPrincipled")
        bsdf.inputs["Roughness"].default_value = 0.78
        attr = nt.nodes.new("ShaderNodeVertexColor")
        attr.layer_name = "Col"
        mix = nt.nodes.new("ShaderNodeMix")
        mix.data_type = "RGBA"
        mix.blend_type = "MULTIPLY"
        mix.inputs[0].default_value = 1.0
        mix.inputs[7].default_value = hex_rgba(hex_code)
        nt.links.new(attr.outputs["Color"], mix.inputs[6])
        nt.links.new(mix.outputs[2], bsdf.inputs["Base Color"])
        nt.links.new(bsdf.outputs["BSDF"], out.inputs["Surface"])
        return mat

    # Two rows of 4 outfits rendered cleanly front/3-4/side/back angles.
    angles = (0.0, -0.55, 0.55, -1.35, 0.35, -0.45, 0.45, 3.14)
    for idx, (top, bottom, head, top_hex, bot_hex, hw_hex, hair_hex, skin_hex) in enumerate(PREVIEW_OUTFITS):
        row, col = idx // 4, idx % 4
        loc_y = (col - 1.5) * 1.35
        loc_z = (1 - row) * 2.00 + 0.05
        yaw = angles[idx]
        parent = bpy.data.objects.new(f"combo_{idx}", None)
        parent.location = (0.0, loc_y, loc_z)
        parent.rotation_euler = (0.0, 0.0, yaw)
        scene.collection.objects.link(parent)
        for part in ("ped_body", top, bottom, head):
            obj = BUILDERS[part]("near")
            obj.name = f"combo_{idx}_{part}"
            obj.parent = parent
            for mi, mat in enumerate(list(obj.data.materials)):
                zname = mat.name.split(".")[0]
                if zname == "skin":
                    obj.data.materials[mi] = make_zone_mat(f"{idx}_{part}_skin", skin_hex)
                elif zname == "hair":
                    obj.data.materials[mi] = make_zone_mat(f"{idx}_{part}_hair", hair_hex)
                elif zname == "top":
                    hex_use = hw_hex if part == head else top_hex
                    obj.data.materials[mi] = make_zone_mat(f"{idx}_{part}_top", hex_use)
                elif zname == "bottom":
                    obj.data.materials[mi] = make_zone_mat(f"{idx}_{part}_bot", bot_hex)
                else:
                    obj.data.materials[mi] = make_zone_mat(f"{idx}_{part}_detail", WHITE_HEX)

    cam = bpy.data.objects.new("cam", bpy.data.cameras.new("cam"))
    cam.data.type = "ORTHO"
    cam.data.ortho_scale = 7.4
    cam.location = (6.0, 0.0, 1.88)
    cam.rotation_euler = (math.pi / 2, 0.0, math.pi / 2)
    scene.collection.objects.link(cam)
    scene.camera = cam
    os.makedirs(os.path.dirname(os.path.abspath(sheet_path)), exist_ok=True)
    scene.render.filepath = sheet_path
    bpy.ops.render.render(write_still=True)


def main():
    args = parse()
    with open(BUDGETS) as file:
        budgets = json.load(file)
    models = os.path.join(args.out, "models")
    scratch = staging(models)
    moves = []

    for detail in ("near", "far"):
        family = "crowd figure" if detail == "near" else "crowd figure far"
        budget = budgets["families"][family]["trisPerRoot"]
        reset_scene()
        # Build all 16 parts in one scene so Cycles AO can occlude parts cleanly with ped_body + representative mates.
        built = {}
        for part, builder in BUILDERS.items():
            mesh_obj = builder(detail)
            built[part] = mesh_obj
        body_obj = built["ped_body"]
        rep_top = built["ped_top_tee"]
        rep_bot = built["ped_bottom_jeans"]

        bake_part_ao([body_obj], [body_obj, rep_top, rep_bot])
        for part, obj in built.items():
            if part.startswith("ped_top_"):
                bake_part_ao([obj], [obj, body_obj, rep_bot])
            elif part.startswith("ped_bottom_"):
                bake_part_ao([obj], [obj, body_obj, rep_top])
            elif part.startswith("ped_head_"):
                bake_part_ao([obj], [obj, body_obj])

        for part, obj in built.items():
            out_name = part if detail == "near" else f"{part}_far"
            tris = len(obj.data.polygons)
            if tris > budget:
                sys.exit(f"toy_crowd: {out_name}.glb has {tris} tris > {family} budget {budget}")
            obj.name = obj.data.name = "figure"
            root, rig, rig_mod = rig_object(out_name, obj, TOY_BONES)
            moves.append(export_part(root, out_name, models, scratch, family))
            obj.modifiers.remove(rig_mod)
            obj.parent = None
            arm_data = rig.data
            bpy.data.objects.remove(rig, do_unlink=True)
            bpy.data.objects.remove(root, do_unlink=True)
            bpy.data.armatures.remove(arm_data)
            obj.name = obj.data.name = out_name
            print(f"toy_crowd: {out_name}.glb {tris} tris")

    publish(moves, scratch)
    for _, path in moves:
        print(f"toy_crowd: wrote {path} ({os.path.getsize(path)} bytes)")

    if args.sheet:
        render_combo_sheet(args.sheet)
        print(f"toy_crowd: wrote sheet {args.sheet}")


if __name__ == "__main__":
    main()
