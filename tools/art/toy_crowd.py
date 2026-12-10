"""Blocky arcade toy-hero modular pedestrians: source of truth for `client/public/models/ped_*.glb`.

Builds 16 original sculpted `bmesh` modular parts x 2 LODs (`near` and `_far` = 32 GLBs) from scratch,
matching the chunky faceted toy-hero style of `docs/gdd/reference/london-pickup.png`,
`docs/gdd/reference/sf-dropoff.png`, and our Nano Banana orthographic turnaround sheets:
  - `ped_body` (+ `_far`)
  - 5 tops (`ped_top_{tee,jacket,backpack,hoodie,tank}` + `_far`)
  - 4 bottoms (`ped_bottom_{jeans,shorts,skirt,cargos}` + `_far`)
  - 6 headwear/hair (`ped_head_{spiky,cap,bob,beanie,parted,bun}` + `_far`)

Run:
  Blender --background --factory-startup --python-exit-code 1 --python tools/art/toy_crowd.py -- [--out DIR] [--sheet PATH] [--closeup PATH]
"""

import argparse
import json
import math
import os
import sys

import bmesh
import bpy
import numpy as np
from mathutils import Euler, Matrix, Vector

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

import intake_core as core  # noqa: E402
from common import AO_ATTRIBUTE, BUDGETS, descendants, reset_scene  # noqa: E402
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
X_FWD = Vector((1.0, 0.0, 0.0))

ZONES = ("skin", "hair", "top", "bottom", "detail")

# Srgb hex colours baked cleanly into linear vertex colours (`COLOR_0`).
WHITE_HEX = "#FFFFFF"
DARK_INK = "#141820"
MOUTH_DARK = "#4A1E24"
SMILE_WHITE = "#F8FAFC"
TEE_WHITE = "#F2F5FA"
SOLE_WHITE = "#F6F8FC"
BELT_DARK = "#242933"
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
SHADE_FRAME = "#222732"
SHADE_GLINT = "#7C9AC7"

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

CLOSEUP_OUTFITS = PREVIEW_OUTFITS[:6]


def parse():
    argv = sys.argv[sys.argv.index("--") + 1 :] if "--" in sys.argv else []
    p = argparse.ArgumentParser(prog="toy_crowd")
    p.add_argument("--out", default=os.path.join(REPO, "client", "public"), help="Public root containing models/")
    p.add_argument("--sheet", help="Optional PNG path for 8-combo full-body EEVEE diagnostic sheet")
    p.add_argument("--closeup", help="Optional PNG path for 6-portrait face/headwear close-up EEVEE sheet")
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

    def add_shaded_loft(
        self,
        rings,
        weights_per_ring,
        shades_per_ring,
        zone,
        color_hex=WHITE_HEX,
        cap_start=True,
        cap_end=True,
    ):
        """Loft a closed tube with per-ring bone weights and smooth faceted panel shading."""
        n = len(rings[0])
        v_rings = []
        for pts, w in zip(rings, weights_per_ring):
            cw = clamp_weights(w)
            vr = [self.bm.verts.new(tuple(p)) for p in pts]
            for _ in vr:
                self.vert_weights.append(cw)
            v_rings.append(vr)
        for i in range(len(v_rings) - 1):
            a, b = v_rings[i], v_rings[i + 1]
            span_shade = 0.5 * (shades_per_ring[i] + shades_per_ring[i + 1])
            rgba = hex_rgba(color_hex, span_shade)
            for j in range(n):
                nj = (j + 1) % n
                self.bm.faces.new((a[j], a[nj], b[nj], b[j]))
                self.face_zone.append(zone)
                self.face_col.append(rgba)
        if cap_start and len(v_rings[0]) >= 3:
            self.bm.faces.new(list(reversed(v_rings[0])))
            self.face_zone.append(zone)
            self.face_col.append(hex_rgba(color_hex, shades_per_ring[0]))
        if cap_end and len(v_rings[-1]) >= 3:
            self.bm.faces.new(list(v_rings[-1]))
            self.face_zone.append(zone)
            self.face_col.append(hex_rgba(color_hex, shades_per_ring[-1]))

    def add_ring_loft(self, rings, weights_per_ring, zone, color_hex=WHITE_HEX, shade=1.0, cap_start=True, cap_end=True):
        self.add_shaded_loft(
            rings,
            weights_per_ring,
            [shade] * len(rings),
            zone,
            color_hex,
            cap_start=cap_start,
            cap_end=cap_end,
        )

    def add_wedge_spike(
        self,
        base_center,
        rx,
        ry,
        height,
        lean_x,
        lean_y,
        weights,
        zone,
        color_hex=WHITE_HEX,
        shade=1.0,
        yaw=0.0,
    ):
        """Add a crisp 4-sided tapered low-poly pyramid spike (6 tris) for stylized hair tufts."""
        cx, cy, cz = base_center
        mat = Matrix.Rotation(yaw, 4, "Z")
        base_local = [
            Vector((rx, 0.0, 0.0)),
            Vector((0.0, ry, 0.0)),
            Vector((-rx, 0.0, 0.0)),
            Vector((0.0, -ry, 0.0)),
        ]
        bverts = []
        cw = clamp_weights(weights)
        for bp in base_local:
            wp = Vector((cx, cy, cz)) + (mat @ bp)
            bverts.append(self.bm.verts.new(tuple(wp)))
            self.vert_weights.append(cw)
        tip = Vector((cx + lean_x, cy + lean_y, cz + height))
        vtip = self.bm.verts.new(tuple(tip))
        self.vert_weights.append(cw)
        rgba = hex_rgba(color_hex, shade)
        rgba_base = hex_rgba(color_hex, shade * 0.90)
        for i in range(4):
            ni = (i + 1) % 4
            self.bm.faces.new((bverts[i], bverts[ni], vtip))
            self.face_zone.append(zone)
            self.face_col.append(rgba)
        self.bm.faces.new((bverts[3], bverts[2], bverts[1], bverts[0]))
        self.face_zone.append(zone)
        self.face_col.append(rgba_base)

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
        cw = clamp_weights(weights) if not callable(weights) else None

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

        self.bm.verts.index_update()
        self.bm.faces.index_update()
        col_attr = mesh.color_attributes.new("Col", "BYTE_COLOR", "CORNER")
        uv_layer = mesh.uv_layers.new(name="UVMap")
        vert_w = [
            {bname: v[layer] for bname, layer in w_layers.items() if v[layer] > 1e-4} for v in self.bm.verts
        ]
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


def chamfer_ring(center, rx, ry, axis_x=X_FWD, axis_y=Vector((0, 1, 0)), sides=8, oct_ratio=0.72):
    """Return a clean 4-, 6-, or 8-point faceted low-poly cross-section ring (CCW outward around axis_x x axis_y)."""
    c = Vector(center)
    dx, dy = Vector(axis_x) * rx, Vector(axis_y) * ry
    if sides <= 4:
        return [c + dx + dy, c - dx + dy, c - dx - dy, c + dx - dy]
    if sides == 6:
        k = 0.62
        return [
            c + dx * 1.0,
            c + dx * k + dy * 1.0,
            c - dx * k + dy * 1.0,
            c - dx * 1.0,
            c - dx * k - dy * 1.0,
            c + dx * k - dy * 1.0,
        ]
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
    ring_fn = (
        lambda c, rx, ry, ax=X_FWD, ay=Vector((0, 1, 0)): chamfer_ring(c, rx, ry, ax, ay, sides=6 if near else 4)
    )

    # 1. Sculpted 5-ring faceted toy-hero head (z = 1.335 .. 1.652): tapered chin -> cheekbones -> domed crown.
    head_w = {"head": 1.0}
    if near:
        head_rings = [
            chamfer_ring((0.014, 0.0, 1.335), 0.106, 0.094, sides=8, oct_ratio=0.68),
            chamfer_ring((0.010, 0.0, 1.402), 0.122, 0.122, sides=8, oct_ratio=0.72),
            chamfer_ring((0.004, 0.0, 1.500), 0.128, 0.138, sides=8, oct_ratio=0.72),
            chamfer_ring((0.002, 0.0, 1.595), 0.125, 0.134, sides=8, oct_ratio=0.72),
            chamfer_ring((-0.002, 0.0, 1.652), 0.100, 0.108, sides=8, oct_ratio=0.66),
        ]
        mb.add_shaded_loft(head_rings, [head_w] * 5, (0.88, 0.95, 1.00, 1.02, 1.04), "skin")
        # Angled chamfered ears + sculpted nose wedge.
        for side in (1, -1):
            mb.add_box(
                (0.048, 0.030, 0.086),
                (-0.008, side * 0.144, 1.488),
                head_w,
                "skin",
                shade=0.92,
                rot=(0.0, 0.0, side * -0.18),
            )
        mb.add_box(
            (0.036, 0.036, 0.050),
            (0.132, 0.0, 1.468),
            head_w,
            "skin",
            shade=0.95,
            taper_x=(1.0, 0.70),
            taper_y=(1.0, 0.72),
        )
    else:
        mb.add_box((0.250, 0.270, 0.312), (0.004, 0.0, 1.492), head_w, "skin", taper_x=(0.90, 1.0), taper_y=(0.86, 1.0))

    # Expressive eyes with crisp catchlights, upbeat slightly-arched brows, and warm confident smile.
    eye_h = 0.044 if near else 0.048
    for side in (1, -1):
        mb.add_box((0.018, 0.038, eye_h), (0.128, side * 0.054, 1.505), head_w, "detail", DARK_INK)
        if near:
            mb.add_box((0.010, 0.014, 0.014), (0.136, side * 0.054 + 0.008, 1.518), head_w, "detail", WHITE_HEX)
            mb.add_box(
                (0.018, 0.050, 0.016),
                (0.128, side * 0.056, 1.550),
                head_w,
                "hair",
                shade=0.95,
                rot=(side * 0.07, 0.0, 0.0),
            )
    # Clean warm toy-hero smile (single tapered bar so zero hairline Z-fighting).
    mb.add_box((0.018, 0.094, 0.024), (0.122, 0.0, 1.398), head_w, "detail", MOUTH_DARK, taper_y=(0.74, 1.0))

    # 2. Slimmer hero neck + tucked shoulder bridge (`z = 1.15 .. 1.35`, never pokes through tops).
    mb.add_box((0.096, 0.102, 0.110), (0.0, 0.0, 1.300), {"neck": 0.65, "head": 0.35}, "skin", shade=0.90)
    mb.add_box(
        (0.122, 0.236, 0.088),
        (0.0, 0.0, 1.192),
        {"chest": 0.85, "neck": 0.15},
        "skin",
        shade=0.94,
        taper_x=(1.0, 0.80),
        taper_y=(1.0, 0.80),
    )

    # 3. 6-sided sculpted arms + cuffed mitten fists with angled thumb wedge (5 rings -> slim tri budget).
    for side_name, sign in (("l", 1.0), ("r", -1.0)):
        u_bone, f_bone, h_bone = f"upper_arm_{side_name}", f"forearm_{side_name}", f"hand_{side_name}"
        sh = Vector((0.0, sign * (SHOULDER_Y - 0.034), SHOULDER_Z))
        ax_side = Vector((0.0, sign * ARM_DIR.y, ARM_DIR.z)).normalized()
        ax_perp = ax_side.cross(X_FWD).normalized() if sign > 0 else X_FWD.cross(ax_side).normalized()
        el = Vector((0.0, sign * ELBOW_L.y, ELBOW_L.z))
        wr = Vector((0.0, sign * WRIST_L.y, WRIST_L.z))
        palm_mid = wr + ax_side * 0.052
        knuckle = wr + ax_side * HAND_LEN

        if near:
            rings = [
                ring_fn(sh, 0.044, 0.046, X_FWD, ax_perp),
                ring_fn(el, 0.039, 0.040, X_FWD, ax_perp),
                ring_fn(el.lerp(wr, 0.56), 0.046, 0.047, X_FWD, ax_perp),
                ring_fn(wr, 0.038, 0.039, X_FWD, ax_perp),
                ring_fn(knuckle, 0.048, 0.038, X_FWD, ax_perp),
            ]
            w_list = [
                {"chest": 0.25, u_bone: 0.75},
                {u_bone: 0.5, f_bone: 0.5},
                {f_bone: 1.0},
                {f_bone: 0.5, h_bone: 0.5},
                {h_bone: 1.0},
            ]
            shades = (0.98, 0.96, 1.02, 0.94, 0.96)
            mb.add_shaded_loft(rings, w_list, shades, "skin")
            thumb_at = palm_mid + X_FWD * 0.044 - ax_perp * 0.022 + ax_side * 0.008
            mb.add_box(
                (0.034, 0.030, 0.046),
                thumb_at,
                {h_bone: 1.0},
                "skin",
                shade=0.95,
                taper_x=(1.0, 0.72),
            )
        else:
            rings = [
                ring_fn(sh, 0.044, 0.045, X_FWD, ax_perp),
                ring_fn(el, 0.040, 0.040, X_FWD, ax_perp),
                ring_fn(wr, 0.040, 0.040, X_FWD, ax_perp),
                ring_fn(knuckle, 0.046, 0.038, X_FWD, ax_perp),
            ]
            w_list = [
                {"chest": 0.25, u_bone: 0.75},
                {u_bone: 0.5, f_bone: 0.5},
                {f_bone: 0.5, h_bone: 0.5},
                {h_bone: 1.0},
            ]
            mb.add_ring_loft(rings, w_list, "skin")

    return mb.build_mesh("figure")


def add_torso_shell(
    mb,
    near,
    z0=0.765,
    z1=1.270,
    hem_rx=0.112,
    hem_ry=0.160,
    chest_rx=0.132,
    chest_ry=0.208,
    collar_rx=0.092,
    collar_ry=0.118,
    zone="top",
    color_hex=WHITE_HEX,
    shade=1.0,
):
    """4-ring V-tapered athletic torso with sloped shoulders and subtle top-to-bottom panel shading."""
    if near:
        specs = (
            (z0, hem_rx, hem_ry, 0.88 * shade),
            (0.96, chest_rx * 0.95, chest_ry * 0.92, 0.96 * shade),
            (1.15, chest_rx, chest_ry, 1.02 * shade),
            (z1, collar_rx, collar_ry, 1.04 * shade),
        )
        sides = 8
    else:
        specs = (
            (z0, hem_rx, hem_ry, 0.90 * shade),
            (1.08, chest_rx, chest_ry, 1.00 * shade),
            (z1, collar_rx, collar_ry, 1.04 * shade),
        )
        sides = 4
    rings = [chamfer_ring((0.0, 0.0, z), rx, ry, sides=sides) for z, rx, ry, _ in specs]
    ws = [torso_weights(Vector((0.0, 0.0, z))) for z, _, _, _ in specs]
    shades = [s for _, _, _, s in specs]
    mb.add_shaded_loft(rings, ws, shades, zone, color_hex)


def add_sleeve(mb, near, side_name, sign, end_t=0.42, cuffed=True, rx=0.060, ry=0.060, zone="top", color_hex=WHITE_HEX, shade=1.0):
    ring_fn = lambda c, r_x, r_y, ax, ay: chamfer_ring(c, r_x, r_y, ax, ay, sides=6 if near else 4)
    u_bone, f_bone = f"upper_arm_{side_name}", f"forearm_{side_name}"
    sh = Vector((0.0, sign * (SHOULDER_Y - 0.032), SHOULDER_Z + 0.008))
    ax_side = Vector((0.0, sign * ARM_DIR.y, ARM_DIR.z)).normalized()
    ax_perp = ax_side.cross(X_FWD).normalized() if sign > 0 else X_FWD.cross(ax_side).normalized()
    el = Vector((0.0, sign * ELBOW_L.y, ELBOW_L.z))
    wr = Vector((0.0, sign * WRIST_L.y, WRIST_L.z))
    arm_total = (wr - sh).length
    stop_pt = sh + ax_side * (arm_total * end_t)

    if end_t <= 0.55:
        mid = sh.lerp(stop_pt, 0.55)
        rings = [
            ring_fn(sh, rx * 1.06, ry * 1.06, X_FWD, ax_perp),
            ring_fn(mid, rx, ry, X_FWD, ax_perp),
            ring_fn(stop_pt, rx * (1.08 if cuffed else 0.96), ry * (1.08 if cuffed else 0.96), X_FWD, ax_perp),
        ]
        ws = [{"chest": 0.45, u_bone: 0.55}, {u_bone: 1.0}, {u_bone: 0.85, f_bone: 0.15}]
        shades = (1.03 * shade, 1.00 * shade, 0.94 * shade)
    else:
        mid_f = el.lerp(wr, 0.58)
        rings = [
            ring_fn(sh, rx * 1.06, ry * 1.06, X_FWD, ax_perp),
            ring_fn(el, rx * 1.00, ry * 1.00, X_FWD, ax_perp),
            ring_fn(mid_f, rx * 1.05, ry * 1.05, X_FWD, ax_perp),
            ring_fn(stop_pt, rx * 0.96, ry * 0.96, X_FWD, ax_perp),
        ]
        ws = [{"chest": 0.45, u_bone: 0.55}, {u_bone: 0.5, f_bone: 0.5}, {f_bone: 1.0}, {f_bone: 1.0}]
        shades = (1.03 * shade, 0.98 * shade, 1.00 * shade, 0.92 * shade)
    mb.add_shaded_loft(rings, ws, shades, zone, color_hex)
    if near and cuffed:
        cuff_a = stop_pt - ax_side * 0.025
        cuff_b = stop_pt + ax_side * 0.012
        mb.add_ring_loft(
            [ring_fn(cuff_a, rx * 1.15, ry * 1.15, X_FWD, ax_perp), ring_fn(cuff_b, rx * 1.15, ry * 1.15, X_FWD, ax_perp)],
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
            add_sleeve(mb, near, side_name, sign, end_t=0.40, cuffed=True, rx=0.058, ry=0.058)
        # Undershirt V-neck peek & crisp ribbed collar rim.
        mb.add_box((0.048, 0.132, 0.044), (0.092, 0.0, 1.248), {"chest": 1.0}, "detail", TEE_WHITE)
        mb.add_box((0.145, 0.165, 0.026), (-0.010, 0.0, 1.272), {"chest": 1.0}, "top", shade=0.90)

    elif variant == "ped_top_jacket":
        # Recessed inner white tee tucked cleanly 22 mm behind open front jacket panels.
        add_torso_shell(
            mb,
            near,
            z0=0.778,
            z1=1.256,
            hem_rx=0.100,
            hem_ry=0.134,
            chest_rx=0.108,
            chest_ry=0.148,
            collar_rx=0.082,
            collar_ry=0.100,
            zone="detail",
            color_hex=TEE_WHITE,
        )
        # Left & right contoured bomber panels proud of inner tee (`+0.138` front, `-0.128` back -> 0 Z-fighting).
        for sign in (1.0, -1.0):
            mb.add_box(
                (0.266, 0.152, 0.492),
                (0.005, sign * 0.130, 1.020),
                torso_weights,
                "top",
                taper_x=(0.90, 1.02),
                taper_y=(0.88, 1.02),
            )
            if near:
                mb.add_box((0.022, 0.084, 0.068), (0.132, sign * 0.124, 0.905), {"spine": 1.0}, "top", shade=0.84)
        mb.add_box((0.260, 0.354, 0.056), (0.002, 0.0, 0.794), {"hips": 1.0}, "top", shade=0.84)
        mb.add_box((0.205, 0.240, 0.060), (-0.018, 0.0, 1.274), {"chest": 1.0}, "top", shade=0.88)
        for side_name, sign in (("l", 1.0), ("r", -1.0)):
            add_sleeve(mb, near, side_name, sign, end_t=0.94, cuffed=True, rx=0.064, ry=0.064)

    elif variant == "ped_top_backpack":
        add_torso_shell(mb, near, zone="top")
        for side_name, sign in (("l", 1.0), ("r", -1.0)):
            add_sleeve(mb, near, side_name, sign, end_t=0.40, cuffed=True, rx=0.058, ry=0.058)
        if near:
            mb.add_box((0.048, 0.120, 0.048), (0.098, 0.0, 1.246), {"chest": 1.0}, "detail", TEE_WHITE)
            mb.add_box((0.145, 0.170, 0.026), (-0.010, 0.0, 1.272), {"chest": 1.0}, "top", shade=0.90)
        # Sculpted tapered 3D backpack + pouch + gold clasp + chest harness straps.
        pack_w = lambda co: {"chest": 1.0} if co.z >= 1.04 else {"chest": 0.5, "spine": 0.5}
        mb.add_box(
            (0.155, 0.260, 0.382),
            (-0.195, 0.0, 1.045),
            pack_w,
            "detail",
            PACK_BODY,
            taper_x=(1.0, 0.76),
            taper_y=(1.0, 0.85),
        )
        if near:
            mb.add_box(
                (0.048, 0.190, 0.160),
                (-0.280, 0.0, 0.952),
                {"chest": 0.4, "spine": 0.6},
                "detail",
                PACK_POCKET,
                taper_x=(1.0, 0.84),
            )
            for sign in (1.0, -1.0):
                mb.add_box(
                    (0.034, 0.042, 0.365),
                    (0.122, sign * 0.114, 1.068),
                    torso_weights,
                    "detail",
                    PACK_STRAP,
                    rot=(sign * -0.09, 0.08, 0.0),
                )
                mb.add_box((0.215, 0.042, 0.034), (-0.015, sign * 0.104, 1.274), {"chest": 1.0}, "detail", PACK_STRAP)
            mb.add_box((0.030, 0.082, 0.042), (-0.188, 0.0, 1.255), {"chest": 1.0}, "detail", PACK_STRAP)
            mb.add_box((0.048, 0.028, 0.022), (-0.282, 0.0, 1.042), {"chest": 0.6, "spine": 0.4}, "detail", PACK_CLIP)
        else:
            for sign in (1.0, -1.0):
                mb.add_box((0.034, 0.042, 0.365), (0.118, sign * 0.114, 1.068), torso_weights, "detail", PACK_STRAP)

    elif variant == "ped_top_hoodie":
        add_torso_shell(
            mb,
            near,
            z0=0.765,
            z1=1.270,
            hem_rx=0.118,
            hem_ry=0.172,
            chest_rx=0.138,
            chest_ry=0.214,
            collar_rx=0.098,
            collar_ry=0.124,
            zone="top",
        )
        for side_name, sign in (("l", 1.0), ("r", -1.0)):
            add_sleeve(mb, near, side_name, sign, end_t=0.94, cuffed=True, rx=0.066, ry=0.066)
        # Sculpted plump resting back hood drape, ribbed hem, trapezoidal kangaroo pocket, and drawstrings.
        mb.add_box(
            (0.170, 0.250, 0.112),
            (-0.096, 0.0, 1.290),
            {"chest": 1.0},
            "top",
            shade=0.90,
            taper_x=(0.86, 1.0),
            taper_y=(1.0, 0.82),
        )
        mb.add_box((0.046, 0.230, 0.135), (0.124, 0.0, 0.895), {"hips": 0.4, "spine": 0.6}, "top", shade=0.88, taper_y=(1.0, 0.82))
        if near:
            mb.add_box((0.232, 0.340, 0.048), (0.0, 0.0, 0.788), {"hips": 1.0}, "top", shade=0.84)
            for sign in (1.0, -1.0):
                mb.add_box((0.016, 0.016, 0.132), (0.136, sign * 0.040, 1.155), {"chest": 1.0}, "detail", TEE_WHITE)

    elif variant == "ped_top_tank":
        add_torso_shell(
            mb,
            near,
            z0=0.765,
            z1=1.258,
            hem_rx=0.112,
            hem_ry=0.160,
            chest_rx=0.126,
            chest_ry=0.194,
            collar_rx=0.092,
            collar_ry=0.122,
            zone="top",
        )
        if near:
            mb.add_box((0.028, 0.138, 0.024), (0.104, 0.0, 1.244), {"chest": 1.0}, "detail", TEE_WHITE)
            for sign in (1.0, -1.0):
                mb.add_box((0.150, 0.044, 0.032), (0.0, sign * 0.142, 1.262), {"chest": 1.0}, "top", shade=0.94)
    else:
        raise ValueError(f"Unknown top variant: {variant}")

    return mb.build_mesh("figure")


def add_sculpted_sneaker(mb, near, side_name, sign, upper_hex, sole_hex=SOLE_WHITE, sock_hex=None, height=0.142):
    """Watertight sloped arcade sneaker/boot sitting flat at z = 0.000 (zero arch gap)."""
    leg_y = sign * 0.115
    f_bone = f"foot_{side_name}"
    s_bone = f"shin_{side_name}"
    sole_h = 0.042
    ring_fn = lambda c, rx, ry: chamfer_ring(c, rx, ry, sides=6 if near else 4)

    # Thick chamfered 8-sided rubber midsole at z = 0.000..0.042 (cleanly wraps heel & toe corners).
    if near:
        sole_ring = lambda z: chamfer_ring((0.046, leg_y, z), 0.142, 0.075, sides=8, oct_ratio=0.80)
        mb.add_ring_loft(
            [sole_ring(0.0), sole_ring(sole_h)],
            [{f_bone: 1.0}, {f_bone: 1.0}],
            "detail",
            sole_hex,
        )
        # Heel collar (`z = 0.036..height`) + flat-seated sloped forefoot vamp (`z = 0.036..0.094`, 0 arch gap).
        mb.add_box(
            (0.115, 0.128, height - 0.036),
            (-0.022, leg_y, 0.036 + (height - 0.036) * 0.5),
            {f_bone: 0.65, s_bone: 0.35},
            "detail",
            upper_hex,
            shade=0.96,
            taper_x=(1.0, 0.88),
        )
        mb.add_box(
            (0.158, 0.126, 0.056),
            (0.084, leg_y, 0.064),
            {f_bone: 1.0},
            "detail",
            upper_hex,
            shade=1.02,
            taper_x=(1.0, 0.84),
            taper_y=(1.0, 0.86),
        )
        # Flush white rubber toe cap + angled lace tongue.
        mb.add_box((0.054, 0.110, 0.034), (0.146, leg_y, sole_h + 0.014), {f_bone: 1.0}, "detail", sole_hex, taper_x=(1.0, 0.86))
        mb.add_box((0.040, 0.076, 0.038), (0.054, leg_y, height - 0.012), {f_bone: 0.7, s_bone: 0.3}, "detail", sole_hex, rot=(0.0, -0.26, 0.0))
    else:
        mb.add_box((0.270, 0.142, sole_h), (0.046, leg_y, sole_h * 0.5), {f_bone: 1.0}, "detail", sole_hex)
        upper_h = height - sole_h
        mb.add_box(
            (0.250, 0.134, upper_h),
            (0.040, leg_y, sole_h + upper_h * 0.5),
            {f_bone: 0.85, s_bone: 0.15},
            "detail",
            upper_hex,
            taper_x=(1.0, 0.85),
            taper_y=(1.0, 0.88),
        )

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
    ring_fn = lambda c, rx, ry: chamfer_ring(c, rx, ry, sides=6 if near else 4)

    # Tucked waist/pelvis core + dark belt & gold buckle (on trousers/shorts/cargos).
    pelvis_w = 0.285 if variant == "ped_bottom_skirt" else 0.312
    pelvis_d = 0.195 if variant == "ped_bottom_skirt" else 0.205
    mb.add_box((pelvis_d, pelvis_w, 0.125), (0.0, 0.0, 0.728), {"hips": 1.0}, "bottom", shade=0.92)
    if near and variant != "ped_bottom_skirt":
        mb.add_box((0.212, 0.318, 0.032), (0.0, 0.0, 0.774), {"hips": 1.0}, "detail", BELT_DARK)
        mb.add_box((0.020, 0.056, 0.036), (0.106, 0.0, 0.774), {"hips": 1.0}, "detail", PACK_CLIP)

    if variant in ("ped_bottom_jeans", "ped_bottom_cargos"):
        top_r = 0.086 if variant == "ped_bottom_cargos" else 0.080
        low_r = 0.072 if variant == "ped_bottom_cargos" else 0.066
        for side_name, sign in (("l", 1.0), ("r", -1.0)):
            leg_y = sign * 0.115
            t_bone, s_bone, f_bone = f"thigh_{side_name}", f"shin_{side_name}", f"foot_{side_name}"
            if near:
                rings = [
                    ring_fn((0.0, leg_y, 0.715), top_r, top_r),
                    ring_fn((0.0, leg_y, 0.440), top_r * 0.92, top_r * 0.92),
                    ring_fn((0.0, leg_y, 0.210), low_r, low_r),
                    ring_fn((0.0, leg_y, 0.125), low_r * 0.96, low_r * 0.96),
                ]
                ws = [{"hips": 0.3, t_bone: 0.7}, {t_bone: 0.5, s_bone: 0.5}, {s_bone: 1.0}, {s_bone: 0.8, f_bone: 0.2}]
                mb.add_shaded_loft(rings, ws, (0.94, 1.00, 0.98, 0.92), "bottom")
            else:
                rings = [
                    ring_fn((0.0, leg_y, 0.715), top_r, top_r),
                    ring_fn((0.0, leg_y, 0.440), top_r * 0.92, top_r * 0.92),
                    ring_fn((0.0, leg_y, 0.125), low_r, low_r),
                ]
                ws = [{"hips": 0.3, t_bone: 0.7}, {t_bone: 0.5, s_bone: 0.5}, {s_bone: 0.8, f_bone: 0.2}]
                mb.add_ring_loft(rings, ws, "bottom")

            if variant == "ped_bottom_jeans":
                if near:
                    # Clean 6-sided flipped denim ankle cuff matching `london-pickup.png`.
                    cuff_w = {s_bone: 0.85, f_bone: 0.15}
                    mb.add_ring_loft(
                        [ring_fn((0.0, leg_y, 0.138), low_r * 1.12, low_r * 1.12), ring_fn((0.0, leg_y, 0.198), low_r * 1.14, low_r * 1.14)],
                        [cuff_w, cuff_w],
                        "bottom",
                        shade=1.08,
                    )
                add_sculpted_sneaker(mb, near, side_name, sign, SHOE_RED, SOLE_WHITE, height=0.138)
            else:
                if near:
                    mb.add_box((0.105, 0.032, 0.148), (0.0, sign * (0.115 + top_r + 0.008), 0.565), {t_bone: 1.0}, "bottom", shade=0.88)
                add_sculpted_sneaker(mb, near, side_name, sign, BOOT_TAN, BOOT_SOLE, height=0.180)

    elif variant == "ped_bottom_shorts":
        for side_name, sign in (("l", 1.0), ("r", -1.0)):
            leg_y = sign * 0.115
            t_bone, s_bone, f_bone = f"thigh_{side_name}", f"shin_{side_name}", f"foot_{side_name}"
            mb.add_shaded_loft(
                [ring_fn((0.0, leg_y, 0.72), 0.084, 0.084), ring_fn((0.0, leg_y, 0.43), 0.078, 0.078)],
                [{"hips": 0.3, t_bone: 0.7}, {t_bone: 0.65, s_bone: 0.35}],
                (0.95, 1.02),
                "bottom",
            )
            if near:
                mb.add_box((0.092, 0.026, 0.115), (0.0, sign * 0.198, 0.545), {t_bone: 1.0}, "bottom", shade=0.88)
            mb.add_shaded_loft(
                [ring_fn((0.0, leg_y, 0.48), 0.056, 0.056), ring_fn((0.0, leg_y, 0.21), 0.050, 0.050)],
                [{t_bone: 0.4, s_bone: 0.6}, {s_bone: 1.0}],
                (0.95, 1.00),
                "skin",
            )
            add_sculpted_sneaker(mb, near, side_name, sign, SHOE_BLUE, SOLE_WHITE, sock_hex=TEE_WHITE, height=0.138)

    elif variant == "ped_bottom_skirt":
        segs = 12 if near else 8
        z_levels = (0.765, 0.61, 0.45)
        skirt_rings, skirt_ws = [], []
        for z in z_levels:
            t = (0.765 - z) / 0.315
            rx = 0.116 + 0.072 * t
            ry = 0.168 + 0.095 * t
            ring, rw = [], []
            for k in range(segs):
                ang = (2.0 * math.pi * k) / segs
                pleat = 1.0 + (0.072 * t if near and k % 2 == 1 else 0.0)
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
                pleat_shade = 1.03 if (not near or j % 2 == 0) else 0.87
                mb.bm.faces.new((a[nj], a[j], b[j], b[nj]))
                mb.face_zone.append("bottom")
                mb.face_col.append(hex_rgba(WHITE_HEX, pleat_shade))
        mb.bm.faces.new(list(vr_all[0]))
        mb.face_zone.append("bottom")
        mb.face_col.append(hex_rgba(WHITE_HEX, 0.95))
        mb.bm.faces.new(list(reversed(vr_all[-1])))
        mb.face_zone.append("bottom")
        mb.face_col.append(hex_rgba(WHITE_HEX, 0.85))

        for side_name, sign in (("l", 1.0), ("r", -1.0)):
            leg_y = sign * 0.115
            t_bone, s_bone, f_bone = f"thigh_{side_name}", f"shin_{side_name}", f"foot_{side_name}"
            mb.add_shaded_loft(
                [
                    ring_fn((0.0, leg_y, 0.56), 0.056, 0.056),
                    ring_fn((0.0, leg_y, 0.44), 0.052, 0.052),
                    ring_fn((0.0, leg_y, 0.12), 0.048, 0.048),
                ],
                [{t_bone: 1.0}, {t_bone: 0.5, s_bone: 0.5}, {s_bone: 0.8, f_bone: 0.2}],
                (0.92, 0.98, 1.00),
                "skin",
            )
            add_sculpted_sneaker(mb, near, side_name, sign, SHOE_TEAL, SOLE_WHITE, height=0.132)
    else:
        raise ValueError(f"Unknown bottom variant: {variant}")

    return mb.build_mesh("figure")


def add_sunglasses(mb, near):
    head_w = {"head": 1.0}
    for sign in (1.0, -1.0):
        # Slanted Wayfarer lens + subtle bright diagonal sky glint.
        mb.add_box((0.020, 0.098, 0.062), (0.134, sign * 0.064, 1.508), head_w, "detail", DARK_INK, rot=(0.0, 0.05, 0.0))
        if near:
            mb.add_box((0.010, 0.032, 0.044), (0.140, sign * 0.072, 1.512), head_w, "detail", SHADE_GLINT, rot=(0.45, 0.05, 0.0))
            mb.add_box((0.146, 0.016, 0.018), (0.062, sign * 0.140, 1.515), head_w, "detail", SHADE_FRAME)
    mb.add_box((0.018, 0.052, 0.018), (0.134, 0.0, 1.522), head_w, "detail", SHADE_FRAME)


def build_headwear(variant, detail):
    mb = MeshBuilder(variant)
    near = detail == "near"
    hw = {"head": 1.0}
    bev = 0.010 if near else 0.0

    if variant == "ped_head_spiky":
        # Fitted back/temple cap + 4 dynamic angled swept wedge spikes + Wayfarers.
        mb.add_box((0.254, 0.282, 0.082), (-0.010, 0.0, 1.622), hw, "hair", shade=0.96)
        mb.add_box((0.155, 0.282, 0.148), (-0.070, 0.0, 1.545), hw, "hair", shade=0.90)
        if near:
            for sign in (1.0, -1.0):
                mb.add_box((0.076, 0.024, 0.095), (0.042, sign * 0.138, 1.564), hw, "hair", shade=0.94)
            # 4 crisp wedge spikes fanning forward & up (`z <= 1.742`).
            mb.add_wedge_spike((0.025, 0.000, 1.650), 0.085, 0.090, 0.092, 0.045, 0.000, hw, "hair", shade=1.06)
            mb.add_wedge_spike((-0.025, 0.055, 1.645), 0.068, 0.062, 0.084, 0.032, 0.015, hw, "hair", shade=1.02)
            mb.add_wedge_spike((-0.025, -0.055, 1.645), 0.068, 0.062, 0.084, 0.032, -0.015, hw, "hair", shade=1.02)
            mb.add_wedge_spike((-0.065, 0.000, 1.640), 0.065, 0.075, 0.075, -0.015, 0.000, hw, "hair", shade=0.96)
        else:
            mb.add_wedge_spike((0.010, 0.0, 1.650), 0.105, 0.110, 0.090, 0.045, 0.0, hw, "hair", shade=1.04)
        add_sunglasses(mb, near)

    elif variant == "ped_head_cap":
        # Tucked temple/back hair + 3-ring lofted domed cap crown + crisp badge + visor peak.
        mb.add_box((0.180, 0.282, 0.088), (-0.050, 0.0, 1.542), hw, "hair", shade=0.92)
        if near:
            for sign in (1.0, -1.0):
                mb.add_box((0.042, 0.022, 0.058), (-0.012, sign * 0.136, 1.542), hw, "hair", shade=0.95)
            cap_rings = (
                chamfer_ring((0.002, 0.0, 1.572), 0.142, 0.148, sides=8),
                chamfer_ring((0.000, 0.0, 1.645), 0.134, 0.140, sides=8),
                chamfer_ring((-0.002, 0.0, 1.702), 0.096, 0.100, sides=8),
                chamfer_ring((-0.002, 0.0, 1.722), 0.034, 0.036, sides=8),
            )
            mb.add_shaded_loft(cap_rings, [hw] * 4, (0.94, 0.99, 1.04, 1.06), "top")
            mb.add_box((0.018, 0.058, 0.038), (0.136, 0.0, 1.622), hw, "detail", CAP_PATCH, rot=(0.0, -0.10, 0.0))
            mb.add_box((0.034, 0.034, 0.016), (-0.002, 0.0, 1.728), hw, "top", shade=0.88)
        else:
            mb.add_box((0.280, 0.296, 0.132), (0.002, 0.0, 1.635), hw, "top", taper_x=(1.0, 0.86), taper_y=(1.0, 0.86))
        mb.add_box((0.125, 0.245, 0.022), (0.192, 0.0, 1.576), hw, "top", shade=0.92, rot=(0.0, 0.10, 0.0), taper_y=(1.0, 0.78))

    elif variant == "ped_head_bob":
        # Sculpted flared A-line bob wrapping temples/cheeks + parted brow bangs.
        if near:
            bob_rings = (
                chamfer_ring((-0.025, 0.0, 1.320), 0.125, 0.168, sides=8),
                chamfer_ring((-0.022, 0.0, 1.480), 0.118, 0.156, sides=8),
                chamfer_ring((-0.008, 0.0, 1.610), 0.138, 0.152, sides=8),
                chamfer_ring((-0.005, 0.0, 1.688), 0.106, 0.114, sides=8),
            )
            mb.add_shaded_loft(bob_rings, [hw] * 4, (0.90, 0.96, 1.02, 1.05), "hair")
            for sign in (1.0, -1.0):
                mb.add_box((0.128, 0.048, 0.215), (0.038, sign * 0.144, 1.490), hw, "hair", shade=0.98, rot=(sign * -0.10, 0.0, 0.0), taper_x=(1.0, 0.85))
                mb.add_box((0.075, 0.088, 0.054), (0.098, sign * 0.080, 1.594), hw, "hair", shade=0.98, rot=(sign * 0.18, 0.22, 0.0))
        else:
            mb.add_box((0.280, 0.305, 0.100), (-0.005, 0.0, 1.632), hw, "hair")
            mb.add_box((0.165, 0.310, 0.245), (-0.075, 0.0, 1.480), hw, "hair", shade=0.92, taper_y=(1.08, 0.96))

    elif variant == "ped_head_beanie":
        # Lofted domed ribbed knit beanie rising cleanly out of cozy folded cuff + bangs & side tufts.
        mb.add_box((0.178, 0.282, 0.084), (-0.050, 0.0, 1.540), hw, "hair", shade=0.92)
        if near:
            for sign in (1.0, -1.0):
                mb.add_wedge_spike((0.065, sign * 0.072, 1.580), 0.032, 0.048, -0.042, 0.025, sign * 0.010, hw, "hair", shade=0.96)
            beanie_rings = (
                chamfer_ring((0.0, 0.0, 1.576), 0.156, 0.164, sides=8),
                chamfer_ring((0.0, 0.0, 1.622), 0.155, 0.163, sides=8),
                chamfer_ring((0.0, 0.0, 1.628), 0.144, 0.152, sides=8),
                chamfer_ring((-0.004, 0.0, 1.685), 0.126, 0.134, sides=8),
                chamfer_ring((-0.006, 0.0, 1.732), 0.068, 0.072, sides=8),
            )
            mb.add_shaded_loft(beanie_rings, [hw] * 5, (0.85, 0.88, 0.96, 1.01, 1.06), "top")
        else:
            mb.add_box((0.290, 0.308, 0.066), (0.0, 0.0, 1.608), hw, "top", shade=0.88)
            mb.add_box((0.255, 0.275, 0.100), (-0.006, 0.0, 1.682), hw, "top", taper_x=(1.0, 0.72), taper_y=(1.0, 0.72))

    elif variant == "ped_head_parted":
        # Layered sculpted side-part crest + tapered nape + Wayfarers.
        mb.add_box((0.264, 0.286, 0.084), (-0.004, 0.0, 1.622), hw, "hair")
        mb.add_box((0.160, 0.284, 0.148), (-0.070, 0.0, 1.545), hw, "hair", shade=0.90)
        mb.add_box((0.242, 0.175, 0.056), (0.020, 0.052, 1.674), hw, "hair", shade=1.04, taper_x=(1.0, 0.84), taper_y=(1.0, 0.84))
        add_sunglasses(mb, near)

    elif variant == "ped_head_bun":
        # Domed hairline + octagonal top-bun + bright contrasting faceted hair band + cheek locks.
        mb.add_box((0.264, 0.288, 0.090), (-0.006, 0.0, 1.620), hw, "hair", shade=0.96)
        mb.add_box((0.155, 0.284, 0.140), (-0.072, 0.0, 1.540), hw, "hair", shade=0.90)
        if near:
            mb.add_ring_loft(
                (chamfer_ring((-0.045, 0.0, 1.656), 0.068, 0.074, sides=8), chamfer_ring((-0.045, 0.0, 1.682), 0.064, 0.070, sides=8)),
                [hw, hw],
                "top",
                shade=1.02,
            )
            mb.add_shaded_loft(
                (chamfer_ring((-0.048, 0.0, 1.676), 0.060, 0.064, sides=8), chamfer_ring((-0.048, 0.0, 1.720), 0.068, 0.072, sides=8), chamfer_ring((-0.048, 0.0, 1.744), 0.042, 0.044, sides=8)),
                [hw] * 3,
                (0.95, 1.03, 1.06),
                "hair",
            )
            for sign in (1.0, -1.0):
                mb.add_wedge_spike((0.088, sign * 0.126, 1.590), 0.030, 0.022, -0.095, -0.008, 0.0, hw, "hair", shade=0.98)
        else:
            mb.add_box((0.120, 0.136, 0.030), (-0.045, 0.0, 1.670), hw, "top")
            mb.add_box((0.114, 0.114, 0.080), (-0.048, 0.0, 1.702), hw, "hair", shade=1.02)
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
        ao_attr.data.foreach_set(
            "value",
            [max(AO_FLOOR, 1.0 - AO_STRENGTH * (1.0 - min(1.0, values[i]))) for i in range(0, len(values), 4)],
        )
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


def setup_studio_scene(width=1920, height=1080):
    reset_scene()
    scene = bpy.context.scene
    scene.render.engine = "BLENDER_EEVEE"
    scene.view_settings.view_transform = "Standard"
    scene.render.resolution_x = width
    scene.render.resolution_y = height
    scene.render.image_settings.file_format = "PNG"

    world = bpy.data.worlds.new("sheet_world")
    world.use_nodes = True
    world.node_tree.nodes["Background"].inputs[0].default_value = (0.84, 0.88, 0.94, 1.0)
    world.node_tree.nodes["Background"].inputs[1].default_value = 0.72
    scene.world = world

    key = bpy.data.objects.new("key_sun", bpy.data.lights.new("key_sun", "SUN"))
    key.data.energy = 2.8
    key.data.color = (1.0, 0.94, 0.85)
    key.rotation_euler = (math.radians(42), math.radians(16), math.radians(42))
    scene.collection.objects.link(key)

    rim = bpy.data.objects.new("rim_sun", bpy.data.lights.new("rim_sun", "SUN"))
    rim.data.energy = 0.9
    rim.data.color = (0.72, 0.86, 1.0)
    rim.rotation_euler = (math.radians(-30), math.radians(10), math.radians(-140))
    scene.collection.objects.link(rim)
    return scene


def spawn_combo(scene, idx, outfit, location, yaw):
    top, bottom, head, top_hex, bot_hex, hw_hex, hair_hex, skin_hex = outfit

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

    parent = bpy.data.objects.new(f"combo_{idx}", None)
    parent.location = location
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


def render_combo_sheet(sheet_path):
    scene = setup_studio_scene(1920, 1080)
    angles = (0.0, -0.48, 0.48, -1.45, 0.35, -0.45, 0.45, 3.14)
    for idx, outfit in enumerate(PREVIEW_OUTFITS):
        row, col = idx // 4, idx % 4
        spawn_combo(scene, idx, outfit, (0.0, (col - 1.5) * 1.35, (1 - row) * 2.00 + 0.05), angles[idx])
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


def render_closeup_sheet(closeup_path):
    """Render tight 2x3 portrait (top half) & footwear (bottom half) sheet without overlap."""
    def render_half(row_outfits, cam_z, ortho_scale, yaws, png_out):
        scene = setup_studio_scene(1920, 540)
        for col, outfit in enumerate(row_outfits):
            spawn_combo(scene, col, outfit, (0.0, (col - 1.0) * 0.96, 0.0), yaws[col])
        cam = bpy.data.objects.new("cam", bpy.data.cameras.new("cam"))
        cam.data.type = "ORTHO"
        cam.data.ortho_scale = ortho_scale
        cam.location = (4.5, 0.0, cam_z)
        cam.rotation_euler = (math.pi / 2, 0.0, math.pi / 2)
        scene.collection.objects.link(cam)
        scene.camera = cam
        scene.render.filepath = png_out
        bpy.ops.render.render(write_still=True)

    import tempfile

    with tempfile.TemporaryDirectory() as tmp:
        top_png = os.path.join(tmp, "top.png")
        bot_png = os.path.join(tmp, "bot.png")
        render_half(CLOSEUP_OUTFITS[:3], 1.46, 2.35, (-0.38, 0.38, -0.52), top_png)
        render_half(CLOSEUP_OUTFITS[3:], 0.20, 2.55, (0.55, -0.60, 0.90), bot_png)

        def load_arr(p):
            im = bpy.data.images.load(p)
            w, h = im.size
            arr = np.flipud(np.asarray(im.pixels[:], dtype=np.float32).reshape(h, w, 4))
            bpy.data.images.remove(im)
            return arr

        sheet = np.concatenate([load_arr(top_png), load_arr(bot_png)], axis=0)
        os.makedirs(os.path.dirname(os.path.abspath(closeup_path)), exist_ok=True)
        out_img = bpy.data.images.new("_closeup_sheet", width=1920, height=1080, alpha=True)
        out_img.pixels.foreach_set(np.flipud(sheet).ravel())
        out_img.filepath_raw = closeup_path
        out_img.file_format = "PNG"
        out_img.save()
        bpy.data.images.remove(out_img)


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
        built = {part: builder(detail) for part, builder in BUILDERS.items()}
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
    if args.closeup:
        render_closeup_sheet(args.closeup)
        print(f"toy_crowd: wrote closeup {args.closeup}")


if __name__ == "__main__":
    main()
