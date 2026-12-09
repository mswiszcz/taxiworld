"""Modular persona kit from the Poly Pro Universe pack: writes `client/public/models/` persona GLBs.

Run: Blender --background --factory-startup --python-exit-code 1 --python tools/art/pack_persona.py -- [--pack DIR] [--out DIR] [--renders DIR]
The pack is read from `3dmodels/package/src` of the main checkout (it is gitignored, so worktrees have none).

Each of the 40 `SK_Char_*` meshes in `Characters.fbx` is posed onto `crowd_anims.CANON` once, converted from 36 pack
bones to the 18-bone rig (`pack_crowd.MERGED`), scaled to the canonical male (1.75 m) or female (1.68 m) skeleton,
and split at canonical neck (`Z_NECK`), waist (`Z_WAIST`), and ankle (`Z_ANKLE`) planes with tucked plugs so arbitrary
top × bottom × shoes mixes join without gaps. Unpaired outfits are refitted to the opposite body's canonical seam
rings. Head attachments (hair, beards, hats, glasses) and the 3 extracted uniform hats bind 100% to `head`.

Materials use `pack_crowd`'s graded `pack_characters` atlas (`RAMP`, `NEUTRAL = 0.8`): `skin` and `tint` faces map to
the grey ramp for runtime tinting; `detail` faces stay on swatch-centred pack UVs. Does not rewrite `pack_characters-*.ktx2`.
"""

import argparse
import json
import math
import os
import subprocess
import sys

import bmesh
import bpy
import numpy as np
from mathutils import Matrix, Vector

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

import intake_core as core  # noqa: E402
from common import BUDGETS, reset_scene  # noqa: E402
from contract import art_check, publish, staging  # noqa: E402
from intake import build_armature, export_glb, select_only  # noqa: E402
from pack_crowd import (  # noqa: E402
    ATLAS,
    CHARACTERS,
    GRADE,
    NEUTRAL,
    RAMP,
    SAMPLE_REACH,
    SKIN_DISTANCE,
    TO_CONTRACT,
    apply_modifiers,
    centred_on_swatches,
    check_ramp_area,
    face_colour,
    graded,
    imported,
    joints,
    load_atlas,
    lower_arms,
    merged_weights,
    ramp_block,
    ramp_levels,
    skeleton,
    wrapped_uvs,
)

REPO = os.path.abspath(os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", ".."))
GIT_COMMON = ["git", "-C", REPO, "rev-parse", "--path-format=absolute", "--git-common-dir"]
CHECKOUT = os.path.dirname(subprocess.run(GIT_COMMON, capture_output=True, text=True, check=True).stdout.strip())
PACK = os.path.join(CHECKOUT, "3dmodels", "package", "src")

# Canonical pre-scale cut planes in the posed Characters.fbx Z axis.
Z_NECK = 1.482
Z_NECK_BODY = 1.500
Z_WAIST = 0.940
Z_ANKLE = 0.080
WAIST_ISLAND_MID_Z = 0.960
BOOT_TOP_Z = {"Farmer_Male": 0.33, "Farmer_Female": 0.33, "Casual_Skirt_Female_01": 0.34}
SOCK_TOP_Z = {"SchoolStudent_Female": 0.20}

CLUSTER_RADIUS = 0.16
DETAIL_DISTANCE = 0.14
SKIN_BONES_LIMIT = 4
TINY_DIAG = 0.03
TINY_VERTS = 30
RENDER_WIDTH = 1400

# Source pairs: (piece_id, male_mesh_or_None, female_mesh_or_None)
TOPS = [
    ("top_casual", "Casual_Male_01", "Casual_Female"),
    ("top_casual_02", "Casual_Male_02", None),
    ("top_casual_03", "Casual_Male_03", None),
    ("top_jacket", "Casual_Jacket_Male", "Casual_Jacket_Female"),
    ("top_old", "Old_Male", "Old_Female"),
    ("top_gym", "Gym_Male", "Gym_Female"),
    ("top_skirt_01", None, "Casual_Skirt_Female_01"),
    ("top_skirt_02", None, "Casual_Skirt_Female_02"),
    ("top_boss", "Boss_Male", "Boss_Female"),
    ("top_professional_01", "Professional_Male_01", "Professional_Female_01"),
    ("top_professional_02", "Professional_Male_02", "Professional_Female_02"),
    ("top_school", "SchoolStudent_Male", "SchoolStudent_Female"),
    ("top_shop_01", "ShopAssistant_Male_01", "ShopAssistant_Female_01"),
    ("top_shop_02", "ShopAssistant_Male_02", "ShopAssistant_Female_02"),
    ("top_courier", "CourierBoy_Male", None),
    ("top_labour", "Labour_Male", "Labour_Female"),
    ("top_farmer", "Farmer_Male", "Farmer_Female"),
    ("top_doctor", "Doctor_Male", "Doctor_Female"),
    ("top_police", "Police_Male", "Police_Female"),
    ("top_security", "Security_Male", None),
    ("top_pilot", "Pilot_Male", None),
    ("top_firefighter", "Firefighter_Male", None),
    ("top_prisoner", "Prisoner_Male", "Prisoner_Female"),
    ("top_swimwear", "Swimwear_Male", "Swimwear_Female"),
]

# Deduplicated bottoms: visually/structurally distinct trousers, shorts, and skirts.
BOTTOMS = [
    ("bottom_casual", "Casual_Male_02", "Casual_Female"),
    ("bottom_jacket", "Casual_Jacket_Male", "Casual_Jacket_Female"),
    ("bottom_cargo", "Casual_Male_03", None),
    ("bottom_slacks", "Old_Male", "Old_Female"),
    ("bottom_suit", "Boss_Male", "Boss_Female"),
    ("bottom_office", "Professional_Male_01", None),
    ("bottom_apron", "ShopAssistant_Male_02", "ShopAssistant_Female_02"),
    ("bottom_scrubs", "Doctor_Male", "Doctor_Female"),
    ("bottom_overalls", "Farmer_Male", "Farmer_Female"),
    ("bottom_labour", "Labour_Male", "Labour_Female"),
    ("bottom_police", "Police_Male", "Police_Female"),
    ("bottom_firefighter", "Firefighter_Male", None),
    ("bottom_pilot", "Pilot_Male", None),
    ("bottom_security", "Security_Male", None),
    ("bottom_shorts", "Casual_Male_01", None),
    ("bottom_gym", "Gym_Male", "Gym_Female"),
    ("bottom_swimwear", "Swimwear_Male", "Swimwear_Female"),
    ("bottom_skirt_denim", None, "Casual_Skirt_Female_01"),
    ("bottom_skirt_flare", None, "Casual_Skirt_Female_02"),
    ("bottom_skirt_pencil", None, "Professional_Female_01"),
    ("bottom_skirt_long", None, "Professional_Female_02"),
    ("bottom_skirt_pleated", None, "SchoolStudent_Female"),
]

# Deduplicated shoes: distinct shoe silhouettes and colours.
SHOES = [
    ("shoes_sneakers", "Casual_Male_02", "Gym_Female"),
    ("shoes_white_sneakers", "Doctor_Male", "Casual_Female"),
    ("shoes_hightops", "Casual_Male_03", None),
    ("shoes_casual", "Casual_Male_01", "Casual_Jacket_Female"),
    ("shoes_trainers", "Gym_Male", "Doctor_Female"),
    ("shoes_skate", "Casual_Jacket_Male", "Casual_Skirt_Female_02"),
    ("shoes_dress", "Boss_Male", "Police_Female"),
    ("shoes_work_boots", "Labour_Male", "Labour_Female"),
    ("shoes_wellies", "Farmer_Male", "Farmer_Female"),
    ("shoes_fire_boots", "Firefighter_Male", None),
    ("shoes_tall_boots", None, "Casual_Skirt_Female_01"),
    ("shoes_ankle_boots", None, "Professional_Female_02"),
    ("shoes_flats", None, "ShopAssistant_Female_01"),
    ("shoes_teal_flats", None, "Old_Female"),
    ("shoes_heels", None, "Professional_Female_01"),
    ("shoes_barefoot", "Swimwear_Male", "Swimwear_Female"),
]

HAIRS = [(f"hair_m_{i:02d}", f"SK_Char_Attachment_Hair_Male_{i:02d}.fbx") for i in range(1, 13)] + [
    (f"hair_f_{i:02d}", f"SK_Char_Attachment_Hair_Female_{i:02d}.fbx") for i in range(1, 11)
]
BEARDS = [(f"beard_{i:02d}", f"SK_Char_Attachment_Beard_{i:02d}.fbx") for i in range(1, 7)]
STANDALONE_HATS = [
    ("hat_courier", "SK_Char_Attachment_Hat_CourierBoy_Male.fbx"),
    ("hat_sun", "SK_Char_Attachment_Hat_Female.fbx"),
    ("hat_hardhat", "SK_Char_Attachment_Hat_Labour_Male.fbx"),
    ("hat_cap_01", "SK_Char_Attachment_Hat_Male_01.fbx"),
    ("hat_cap_02", "SK_Char_Attachment_Hat_Male_02.fbx"),
]
EXTRACTED_HATS = [
    ("hat_firefighter", "Firefighter_Male"),
    ("hat_pilot", "Pilot_Male"),
    ("hat_police", "Police_Male"),
]
GLASSES = [(f"glasses_{i:02d}", f"SK_Char_Attachment_Glasses_{i:02d}.fbx") for i in range(1, 6)]

PREVIEW_COLOURS = {
    "skin": "#d9a47c",
    "hair": "#6b4423",
    "beard": "#3b2a1e",
    "top": "#3f88c5",
    "bottom": "#2c3e50",
}


def parse():
    argv = sys.argv[sys.argv.index("--") + 1 :] if "--" in sys.argv else []
    parser = argparse.ArgumentParser(prog="pack_persona")
    parser.add_argument("--pack", default=PACK, help="the pack's src directory")
    parser.add_argument("--out", default=os.path.join(REPO, "client", "public"), help="public root: models/ and textures/")
    parser.add_argument("--renders", help="directory for verification contact sheets")
    return parser.parse_args(argv)


def fail(message):
    sys.exit(f"pack_persona: {message}")


def ensure_materials(*names):
    return [bpy.data.materials.get(name) or bpy.data.materials.new(name) for name in names]


def limit_weights(obj, count=SKIN_BONES_LIMIT):
    select_only(obj)
    bpy.ops.object.vertex_group_limit_total(group_select_mode="ALL", limit=count)
    bpy.ops.object.vertex_group_normalize_all(lock_active=False)


def connected_components(bm):
    """Vertex lists for each connected mesh component."""
    bm.verts.ensure_lookup_table()
    visited = set()
    components = []
    for vert in bm.verts:
        if vert.index in visited:
            continue
        stack = [vert]
        comp = []
        visited.add(vert.index)
        while stack:
            cur = stack.pop()
            comp.append(cur)
            for edge in cur.link_edges:
                other = edge.other_vert(cur)
                if other.index not in visited:
                    visited.add(other.index)
                    stack.append(other)
        components.append(comp)
    return components


def island_stats(comp):
    xs = [v.co.x for v in comp]
    ys = [v.co.y for v in comp]
    zs = [v.co.z for v in comp]
    diag = math.sqrt((max(xs) - min(xs)) ** 2 + (max(ys) - min(ys)) ** 2 + (max(zs) - min(zs)) ** 2)
    return min(zs), max(zs), float(np.median(zs)), diag


def delete_components(bm, components_to_drop):
    verts = {v for comp in components_to_drop for v in comp}
    if verts:
        bmesh.ops.delete(bm, geom=list(verts), context="VERTS")


def clean_mesh_islands(obj, keep_waist_mode=None, keep_headgear_only=False):
    """Filters disconnected islands before bisecting: drops tiny stray pins, separates built-in headgear, and routes
    waist accessories cleanly to top or bottom."""
    bm = bmesh.new()
    bm.from_mesh(obj.data)
    comps = connected_components(bm)
    main = max(comps, key=len)
    drop = []
    for comp in comps:
        if comp is main:
            continue
        zmin, zmax, zmed, diag = island_stats(comp)
        is_head_island = zmax > Z_NECK
        is_face_or_ear = is_head_island and len(comp) <= 20 and zmax < 1.70
        if keep_headgear_only:
            if not (is_head_island and not is_face_or_ear):
                drop.append(comp)
            continue
        if is_head_island and not is_face_or_ear:
            drop.append(comp)
            continue
        if not is_head_island and diag < TINY_DIAG and len(comp) < TINY_VERTS:
            drop.append(comp)
            continue
        if keep_waist_mode and zmin <= 1.05 and zmax >= 0.80 and len(comp) < 400:
            belongs_bottom = zmed < WAIST_ISLAND_MID_Z
            if (keep_waist_mode == "top" and belongs_bottom) or (keep_waist_mode == "bottom" and not belongs_bottom):
                drop.append(comp)
    if keep_headgear_only:
        drop.append(main)
    delete_components(bm, drop)
    bm.to_mesh(obj.data)
    bm.free()
    obj.data.update()


ARM_BONES = ("upper_arm_l", "forearm_l", "hand_l", "upper_arm_r", "forearm_r", "hand_r")


def arm_vertex_indices(obj):
    """Returns indices of vertices predominantly weighted to arm/hand bones so waist cuts ignore them."""
    arm_groups = {obj.vertex_groups[name].index for name in ARM_BONES if name in obj.vertex_groups}
    return {
        v.index
        for v in obj.data.vertices
        if sum(g.weight for g in v.groups if g.group in arm_groups) > 0.25
    }


def bisect_z(bm, z, keep="above", exclude_verts=None):
    if exclude_verts:
        verts = [v for v in bm.verts if v not in exclude_verts]
        edges = [e for e in bm.edges if e.verts[0] not in exclude_verts and e.verts[1] not in exclude_verts]
        faces = [f for f in bm.faces if all(v not in exclude_verts for v in f.verts)]
        geom = verts + edges + faces
    else:
        geom = list(bm.verts) + list(bm.edges) + list(bm.faces)
    bmesh.ops.bisect_plane(
        bm,
        geom=geom,
        plane_co=(0.0, 0.0, z),
        plane_no=(0.0, 0.0, 1.0),
        clear_inner=(keep == "above"),
        clear_outer=(keep == "below"),
    )


def ring_center(verts):
    if not verts:
        return Vector((0.0, 0.0, 0.0))
    return sum((v.co for v in verts), Vector((0.0, 0.0, 0.0))) / len(verts)


def add_plug_at_z(bm, z, dz, radial_inset, split_lr=False, exclude_verts=None):
    """Extrudes open boundary loops sitting on plane `z` by `dz` and shrinks radially toward loop centre."""
    bm.verts.ensure_lookup_table()
    bm.edges.ensure_lookup_table()
    ring_edges = [
        e
        for e in bm.edges
        if len(e.link_faces) == 1
        and abs(e.verts[0].co.z - z) < 2e-3
        and abs(e.verts[1].co.z - z) < 2e-3
        and not (exclude_verts and (e.verts[0] in exclude_verts or e.verts[1] in exclude_verts))
    ]
    if not ring_edges:
        return
    # Split left/right legs if requested (in raw FBX space, legs sit at x < 0 vs x > 0).
    groups = (
        [
            [e for e in ring_edges if (e.verts[0].co.x + e.verts[1].co.x) >= 0],
            [e for e in ring_edges if (e.verts[0].co.x + e.verts[1].co.x) < 0],
        ]
        if split_lr
        else [ring_edges]
    )
    for edges in groups:
        if not edges:
            continue
        res = bmesh.ops.extrude_edge_only(bm, edges=edges)
        new_verts = [g for g in res["geom"] if isinstance(g, bmesh.types.BMVert)]
        center = ring_center(new_verts)
        for v in new_verts:
            offset = Vector((v.co.x - center.x, v.co.y - center.y, 0.0))
            length = offset.length
            if length > 1e-5:
                scale = max(0.25, (length - radial_inset) / length)
                v.co.x = center.x + offset.x * scale
                v.co.y = center.y + offset.y * scale
            v.co.z += dz


def canonical_rings(obj):
    """Returns boundary `(center_xy, mean_radius)` at neck, waist, ankle from a canonical character mesh."""
    arm_idx = arm_vertex_indices(obj)
    rings = {}
    for label, z, split_lr in (("neck", Z_NECK, False), ("waist", Z_WAIST, False), ("ankle", Z_ANKLE, True)):
        bm = bmesh.new()
        bm.from_mesh(obj.data)
        bm.verts.ensure_lookup_table()
        arm_verts = {bm.verts[i] for i in arm_idx} if label == "waist" else None
        bisect_z(bm, z, keep="above", exclude_verts=arm_verts)
        verts = [
            v
            for v in bm.verts
            if abs(v.co.z - z) < 2e-3 and not (arm_verts and v in arm_verts)
        ]
        if split_lr:
            for side, sign in (("l", 1), ("r", -1)):
                sv = [v for v in verts if (v.co.x >= 0 if sign > 0 else v.co.x < 0)]
                c = ring_center(sv)
                r = float(np.mean([math.hypot(v.co.x - c.x, v.co.y - c.y) for v in sv])) if sv else 0.05
                rings[f"{label}_{side}"] = (Vector((c.x, c.y)), r)
        else:
            c = ring_center(verts)
            r = float(np.mean([math.hypot(v.co.x - c.x, v.co.y - c.y) for v in verts])) if verts else 0.1
            rings[label] = (Vector((c.x, c.y)), r)
        bm.free()
    return rings


def conform_seams(obj, target_rings, zone_specs):
    """Softly conforms vertices near canonical cut heights onto target body's canonical ring radii."""
    arm_idx = arm_vertex_indices(obj)
    bm = bmesh.new()
    bm.from_mesh(obj.data)
    bm.verts.ensure_lookup_table()
    arm_verts = {bm.verts[i] for i in arm_idx}
    for z, band, ring_key, split_lr in zone_specs:
        near = [
            v
            for v in bm.verts
            if abs(v.co.z - z) <= band and (ring_key != "waist" or v not in arm_verts)
        ]
        if not near:
            continue
        sub_groups = (
            [(f"{ring_key}_l", [v for v in near if v.co.x >= 0]), (f"{ring_key}_r", [v for v in near if v.co.x < 0])]
            if split_lr
            else [(ring_key, near)]
        )
        for key, verts in sub_groups:
            if not verts:
                continue
            _, target_r = target_rings[key]
            ring_verts = [v for v in verts if abs(v.co.z - z) < 3e-3] or verts
            cur_c = ring_center(ring_verts)
            cur_r = float(np.mean([math.hypot(v.co.x - cur_c.x, v.co.y - cur_c.y) for v in ring_verts]))
            if cur_r < 1e-4:
                continue
            ratio = max(0.88, min(1.12, target_r / cur_r))
            for v in verts:
                t = max(0.0, 1.0 - abs(v.co.z - z) / band)
                dx = v.co.x - cur_c.x
                dy = v.co.y - cur_c.y
                nx = cur_c.x + dx * ratio
                ny = cur_c.y + dy * ratio
                v.co.x = v.co.x * (1.0 - t) + nx * t
                v.co.y = v.co.y * (1.0 - t) + ny * t
    bm.to_mesh(obj.data)
    bm.free()
    obj.data.update()


def assign_ramp_uv(uv, polygon, atlas, luminance_value, reference_luma):
    luma_weights = np.array([0.2126, 0.7152, 0.0722])
    grey = min(RAMP["high"], max(RAMP["low"], NEUTRAL * luminance_value / max(1e-3, reference_luma)))
    level = round((grey - RAMP["low"]) / (RAMP["high"] - RAMP["low"]) * (ramp_levels() - 1))
    bx, by = ramp_block(level)
    centre = Vector(((bx + RAMP["block"] / 2) / atlas.shape[1], (by + RAMP["block"] / 2) / atlas.shape[0]))
    for loop in polygon.loop_indices:
        uv[loop].uv = centre


def neutral_ramp_uv(uv, polygon, atlas):
    level = round((NEUTRAL - RAMP["low"]) / (RAMP["high"] - RAMP["low"]) * (ramp_levels() - 1))
    bx, by = ramp_block(level)
    centre = Vector(((bx + RAMP["block"] / 2) / atlas.shape[1], (by + RAMP["block"] / 2) / atlas.shape[0]))
    for loop in polygon.loop_indices:
        uv[loop].uv = centre


def hand_and_thigh_colours(obj, atlas):
    """Samples median skin colour from hands, shirt colour from chest, and trouser/foot colours from legs."""
    uv = obj.data.uv_layers.active.data
    names = {g.index: g.name for g in obj.vertex_groups}
    hand_cols, thigh_cols, foot_cols, shirt_cols = [], [], [], []
    for p in obj.data.polygons:
        shares = {}
        for vi in p.vertices:
            for g in obj.data.vertices[vi].groups:
                shares[names[g.group]] = shares.get(names[g.group], 0.0) + g.weight
        bone = max(shares, key=shares.get) if shares else ""
        pts = [uv[l].uv for l in p.loop_indices]
        col = face_colour(atlas, pts)
        cz = sum(obj.data.vertices[vi].co.z for vi in p.vertices) / len(p.vertices)
        if bone.startswith("hand"):
            hand_cols.append(col)
        elif bone.startswith("thigh"):
            thigh_cols.append(col)
        elif bone.startswith("foot"):
            foot_cols.append(col)
        if 1.10 <= cz <= 1.35:
            shirt_cols.append(col)
    skin = np.median(hand_cols, axis=0) if hand_cols else np.array([0.96, 0.77, 0.66])
    thigh = np.median(thigh_cols, axis=0) if thigh_cols else skin
    foot = np.median(foot_cols, axis=0) if foot_cols else thigh
    non_skin_shirt = [c for c in shirt_cols if np.linalg.norm(c - skin) >= SKIN_DISTANCE]
    shirt = np.median(non_skin_shirt, axis=0) if non_skin_shirt else skin
    return skin, thigh, foot, shirt


def dominant_cloth_cluster(faces_info):
    """Finds the largest colour cluster among non-skin faces, returning its median RGB."""
    if not faces_info:
        return np.array([0.5, 0.5, 0.5])
    # Quantize to 0.08 buckets to seed clusters cleanly, weighted by polygon area.
    buckets = {}
    for _, col, area, _ in faces_info:
        key = tuple(int(round(float(c) / 0.08)) for c in col)
        entry = buckets.setdefault(key, [0.0, []])
        entry[0] += area
        entry[1].append(col)
    seed = np.median(max(buckets.values(), key=lambda e: e[0])[1], axis=0)
    members = [col for _, col, _, _ in faces_info if np.linalg.norm(col - seed) <= CLUSTER_RADIUS]
    return np.median(members, axis=0) if members else seed


def drop_unused_materials(obj):
    used = {p.material_index for p in obj.data.polygons}
    for idx in range(len(obj.data.materials) - 1, -1, -1):
        if idx not in used:
            obj.data.materials.pop(index=idx)


def zone_body(obj, atlas, skin_col):
    """Zones body_base_*: `skin` (grey ramp) and `detail` (eyes, brows, mouth)."""
    uv = obj.data.uv_layers.active.data
    mats = ensure_materials("skin", "detail")
    obj.data.materials.clear()
    for mat in mats:
        obj.data.materials.append(mat)
    luma_w = np.array([0.2126, 0.7152, 0.0722])
    ref_luma = float(skin_col @ luma_w)
    for p in obj.data.polygons:
        pts = [uv[l].uv for l in p.loop_indices]
        col = face_colour(atlas, pts)
        cz = sum(obj.data.vertices[vi].co.z for vi in p.vertices) / len(p.vertices)
        dist = float(np.linalg.norm(col - skin_col))
        if dist < 0.25:
            p.material_index = 0
            assign_ramp_uv(uv, p, atlas, float(col @ luma_w), ref_luma)
        elif cz < 1.55:
            p.material_index = 0
            neutral_ramp_uv(uv, p, atlas)
        else:
            p.material_index = 1
    drop_unused_materials(obj)


def zone_garment(obj, atlas, skin_col, source_name, kind, boot_col=None, thigh_col=None, shirt_col=None):
    """Zones `top_*` or `bottom_*` into `skin`, `tint` (dominant cloth), and `detail`."""
    uv = obj.data.uv_layers.active.data
    mats = ensure_materials("tint", "skin", "detail")
    obj.data.materials.clear()
    for mat in mats:
        obj.data.materials.append(mat)
    luma_w = np.array([0.2126, 0.7152, 0.0722])
    skin_luma = float(skin_col @ luma_w)
    boot_top = BOOT_TOP_Z.get(source_name, 0.0) if kind == "bottom" else 0.0
    sock_top = SOCK_TOP_Z.get(source_name, 0.0) if kind == "bottom" else 0.0
    hem_bleed = (
        kind == "bottom"
        and shirt_col is not None
        and thigh_col is not None
        and np.linalg.norm(shirt_col - thigh_col) > 0.14
        and np.linalg.norm(shirt_col - skin_col) >= SKIN_DISTANCE
    )

    face_rows = []
    non_skin = []
    for p in obj.data.polygons:
        pts = [uv[l].uv for l in p.loop_indices]
        col = face_colour(atlas, pts)
        cz = sum(obj.data.vertices[vi].co.z for vi in p.vertices) / len(p.vertices)
        is_skin = np.linalg.norm(col - skin_col) < SKIN_DISTANCE
        # Convert tall-boot shins or school socks on bottoms back to trouser tint or bare skin.
        if boot_top and cz <= boot_top and boot_col is not None and np.linalg.norm(col - boot_col) < 0.12:
            if "Skirt" in source_name:
                p.material_index = 1  # skin
                neutral_ramp_uv(uv, p, atlas)
                face_rows.append((p, "done", col))
            else:
                p.material_index = 0  # tint
                neutral_ramp_uv(uv, p, atlas)
                face_rows.append((p, "done", col))
            continue
        if sock_top and cz <= sock_top and not is_skin and np.linalg.norm(col - np.array([0.81, 0.80, 0.80])) < 0.12:
            p.material_index = 1  # skin
            neutral_ramp_uv(uv, p, atlas)
            face_rows.append((p, "done", col))
            continue
        # Convert shirt-hem overlap at the top of bottoms (z >= 0.88) to bottom `tint`.
        if (
            hem_bleed
            and cz >= 0.88
            and not is_skin
            and np.linalg.norm(col - shirt_col) < 0.14
            and np.linalg.norm(col - shirt_col) < np.linalg.norm(col - thigh_col)
        ):
            p.material_index = 0  # tint
            neutral_ramp_uv(uv, p, atlas)
            face_rows.append((p, "done", col))
            continue
        if is_skin:
            p.material_index = 1
            assign_ramp_uv(uv, p, atlas, float(col @ luma_w), skin_luma)
            face_rows.append((p, "done", col))
        else:
            row = (p, col, max(1e-5, p.area), cz)
            non_skin.append(row)
            face_rows.append((p, "cloth", col))

    dom_col = dominant_cloth_cluster(non_skin)
    dom_luma = float(dom_col @ luma_w)
    tint_count = 0
    for p, tag, col in face_rows:
        if tag == "done":
            continue
        if np.linalg.norm(col - dom_col) <= DETAIL_DISTANCE:
            p.material_index = 0
            assign_ramp_uv(uv, p, atlas, float(col @ luma_w), dom_luma)
            tint_count += 1
        else:
            p.material_index = 2
    if tint_count == 0 and non_skin:
        for p, _, col in non_skin:
            p.material_index = 0
            assign_ramp_uv(uv, p, atlas, float(col @ luma_w), dom_luma)
    drop_unused_materials(obj)


def zone_shoes(obj, atlas, skin_col, thigh_col, boot_col):
    """Zones `shoes_*` into `detail` and `skin`, neutralising stray trouser-cuff faces."""
    uv = obj.data.uv_layers.active.data
    mats = ensure_materials("detail", "skin")
    obj.data.materials.clear()
    for mat in mats:
        obj.data.materials.append(mat)
    luma_w = np.array([0.2126, 0.7152, 0.0722])
    skin_luma = float(skin_col @ luma_w)

    # Pick a shoe-upper swatch UV from faces below z=0.05 so stray trouser cuffs don't tint shoes.
    shoe_uv = None
    best_dist = 1e9
    for p in obj.data.polygons:
        cz = sum(obj.data.vertices[vi].co.z for vi in p.vertices) / len(p.vertices)
        if cz < 0.05:
            pts = [uv[l].uv for l in p.loop_indices]
            col = face_colour(atlas, pts)
            d = float(np.linalg.norm(col - boot_col))
            if d < best_dist:
                best_dist = d
                shoe_uv = sum((Vector(pt) for pt in pts), Vector((0, 0))) / len(pts)

    for p in obj.data.polygons:
        pts = [uv[l].uv for l in p.loop_indices]
        col = face_colour(atlas, pts)
        cz = sum(obj.data.vertices[vi].co.z for vi in p.vertices) / len(p.vertices)
        if np.linalg.norm(col - skin_col) < SKIN_DISTANCE:
            p.material_index = 1
            assign_ramp_uv(uv, p, atlas, float(col @ luma_w), skin_luma)
        else:
            p.material_index = 0
            if (
                shoe_uv is not None
                and 0.052 < cz <= Z_ANKLE + 0.005
                and np.linalg.norm(thigh_col - boot_col) > 0.14
                and np.linalg.norm(col - thigh_col) < 0.12
            ):
                for loop in p.loop_indices:
                    uv[loop].uv = shoe_uv
    drop_unused_materials(obj)


def zone_tint_all(obj, atlas):
    """Zones every face of a hair or beard mesh to `tint` on the grey ramp."""
    uv = obj.data.uv_layers.active.data
    mats = ensure_materials("tint")
    obj.data.materials.clear()
    obj.data.materials.append(mats[0])
    luma_w = np.array([0.2126, 0.7152, 0.0722])
    cols = [face_colour(atlas, [uv[l].uv for l in p.loop_indices]) for p in obj.data.polygons]
    ref_luma = float(np.median(cols, axis=0) @ luma_w) if cols else 0.5
    for p, col in zip(obj.data.polygons, cols):
        p.material_index = 0
        assign_ramp_uv(uv, p, atlas, float(col @ luma_w), ref_luma)


def zone_detail_all(obj):
    mats = ensure_materials("detail")
    obj.data.materials.clear()
    obj.data.materials.append(mats[0])
    for p in obj.data.polygons:
        p.material_index = 0


def build_body_piece(src_obj, skin_col, atlas, grade, scale, bones, name):
    mesh_copy = src_obj.data.copy()
    obj = bpy.data.objects.new("body", mesh_copy)
    bpy.context.scene.collection.objects.link(obj)
    clean_mesh_islands(obj, keep_waist_mode=None)

    bm = bmesh.new()
    bm.from_mesh(obj.data)
    bisect_z(bm, Z_NECK_BODY, keep="above")
    add_plug_at_z(bm, Z_NECK_BODY, dz=-0.045, radial_inset=0.008, split_lr=False)
    bm.to_mesh(obj.data)
    bm.free()
    obj.data.update()

    zone_body(obj, atlas, skin_col)
    centred_on_swatches(obj, grade)
    wrapped_uvs(obj)

    placed = Matrix.Scale(scale, 4) @ TO_CONTRACT
    obj.data.transform(placed)
    return export_piece(name, "body", obj, bones, "character body")


def build_top_piece(src_obj, skin_col, atlas, grade, scale, bones, name, target_rings=None):
    mesh_copy = src_obj.data.copy()
    obj = bpy.data.objects.new("piece", mesh_copy)
    bpy.context.scene.collection.objects.link(obj)
    clean_mesh_islands(obj, keep_waist_mode="top")

    arm_idx = arm_vertex_indices(obj)
    bm = bmesh.new()
    bm.from_mesh(obj.data)
    bm.verts.ensure_lookup_table()
    arm_verts = {bm.verts[i] for i in arm_idx}
    bisect_z(bm, Z_NECK, keep="below")
    bisect_z(bm, Z_WAIST, keep="above", exclude_verts=arm_verts)
    bm.to_mesh(obj.data)
    bm.free()
    obj.data.update()

    if target_rings:
        conform_seams(obj, target_rings, ((Z_NECK, 0.03, "neck", False), (Z_WAIST, 0.04, "waist", False)))

    arm_idx = arm_vertex_indices(obj)
    bm = bmesh.new()
    bm.from_mesh(obj.data)
    bm.verts.ensure_lookup_table()
    arm_verts = {bm.verts[i] for i in arm_idx}
    add_plug_at_z(bm, Z_NECK, dz=-0.005, radial_inset=0.008, split_lr=False)
    add_plug_at_z(bm, Z_WAIST, dz=+0.005, radial_inset=0.012, split_lr=False, exclude_verts=arm_verts)
    bm.to_mesh(obj.data)
    bm.free()
    obj.data.update()

    zone_garment(obj, atlas, skin_col, src_obj.name.removeprefix("SK_Char_"), "top")
    centred_on_swatches(obj, grade)
    wrapped_uvs(obj)

    placed = Matrix.Scale(scale, 4) @ TO_CONTRACT
    obj.data.transform(placed)
    return export_piece(name, "piece", obj, bones, "character top")


def build_bottom_piece(src_obj, skin_col, thigh_col, boot_col, shirt_col, atlas, grade, scale, bones, name, target_rings=None):
    source_name = src_obj.name.removeprefix("SK_Char_")
    mesh_copy = src_obj.data.copy()
    obj = bpy.data.objects.new("piece", mesh_copy)
    bpy.context.scene.collection.objects.link(obj)
    clean_mesh_islands(obj, keep_waist_mode="bottom")

    arm_idx = arm_vertex_indices(obj)
    bm = bmesh.new()
    bm.from_mesh(obj.data)
    bm.verts.ensure_lookup_table()
    arm_bm_verts = [bm.verts[i] for i in arm_idx]
    if arm_bm_verts:
        bmesh.ops.delete(bm, geom=arm_bm_verts, context="VERTS")
    bisect_z(bm, Z_WAIST, keep="below")
    bisect_z(bm, Z_ANKLE, keep="above")
    # Narrow the flared boot cuff on Casual_Skirt_Female_01 so bare shins fit heels/sneakers cleanly.
    if source_name == "Casual_Skirt_Female_01":
        shin_verts = [v for v in bm.verts if 0.06 <= v.co.z <= 0.34]
        for side_verts in ([v for v in shin_verts if v.co.x >= 0], [v for v in shin_verts if v.co.x < 0]):
            if not side_verts:
                continue
            cx = float(np.mean([v.co.x for v in side_verts]))
            cy = float(np.mean([v.co.y for v in side_verts]))
            for v in side_verts:
                v.co.x = cx + (v.co.x - cx) * 0.78
                v.co.y = cy + (v.co.y - cy) * 0.78
    bm.to_mesh(obj.data)
    bm.free()
    obj.data.update()

    if target_rings:
        conform_seams(obj, target_rings, ((Z_WAIST, 0.04, "waist", False), (Z_ANKLE, 0.03, "ankle", True)))

    bm = bmesh.new()
    bm.from_mesh(obj.data)
    add_plug_at_z(bm, Z_WAIST, dz=+0.020, radial_inset=0.018, split_lr=False)
    add_plug_at_z(bm, Z_ANKLE, dz=-0.015, radial_inset=0.006, split_lr=True)
    bm.to_mesh(obj.data)
    bm.free()
    obj.data.update()

    zone_garment(
        obj,
        atlas,
        skin_col,
        source_name,
        "bottom",
        boot_col=boot_col,
        thigh_col=thigh_col,
        shirt_col=shirt_col,
    )
    centred_on_swatches(obj, grade)
    wrapped_uvs(obj)

    placed = Matrix.Scale(scale, 4) @ TO_CONTRACT
    obj.data.transform(placed)
    return export_piece(name, "piece", obj, bones, "character bottom")


def build_shoes_piece(src_obj, skin_col, thigh_col, boot_col, atlas, grade, scale, bones, name, target_rings=None):
    source_name = src_obj.name.removeprefix("SK_Char_")
    boot_top = BOOT_TOP_Z.get(source_name, 0.0)
    mesh_copy = src_obj.data.copy()
    obj = bpy.data.objects.new("piece", mesh_copy)
    bpy.context.scene.collection.objects.link(obj)
    clean_mesh_islands(obj, keep_waist_mode=None)

    bm = bmesh.new()
    bm.from_mesh(obj.data)
    if boot_top > 0.0:
        # Keep tall boot cuffs up to `boot_top` (faces matching boot colour), cut all else at Z_ANKLE.
        bisect_z(bm, boot_top, keep="below")
        uv = bm.loops.layers.uv.active
        drop_faces = []
        for f in bm.faces:
            cz = sum(v.co.z for v in f.verts) / len(f.verts)
            if cz > Z_ANKLE:
                pts = [l[uv].uv for l in f.loops]
                col = face_colour(atlas, pts)
                if np.linalg.norm(col - boot_col) > 0.14:
                    drop_faces.append(f)
        if drop_faces:
            bmesh.ops.delete(bm, geom=drop_faces, context="FACES")
        # Expand tall boot cuff outward slightly so it sleeves cleanly over any bottom shin.
        cuff_verts = [v for v in bm.verts if v.co.z > Z_ANKLE]
        for side_verts in ([v for v in cuff_verts if v.co.x >= 0], [v for v in cuff_verts if v.co.x < 0]):
            if not side_verts:
                continue
            cx = float(np.mean([v.co.x for v in side_verts]))
            cy = float(np.mean([v.co.y for v in side_verts]))
            for v in side_verts:
                dx, dy = v.co.x - cx, v.co.y - cy
                d = math.hypot(dx, dy)
                if d > 1e-4:
                    v.co.x += dx / d * 0.008
                    v.co.y += dy / d * 0.008
    else:
        bisect_z(bm, Z_ANKLE, keep="below")
        add_plug_at_z(bm, Z_ANKLE, dz=-0.004, radial_inset=0.005, split_lr=True)
    bm.to_mesh(obj.data)
    bm.free()
    obj.data.update()

    if target_rings:
        conform_seams(obj, target_rings, ((Z_ANKLE, 0.03, "ankle", True),))

    zone_shoes(obj, atlas, skin_col, thigh_col, boot_col)
    centred_on_swatches(obj, grade)
    wrapped_uvs(obj)

    placed = Matrix.Scale(scale, 4) @ TO_CONTRACT
    obj.data.transform(placed)
    return export_piece(name, "piece", obj, bones, "character shoes")


def build_extracted_hat(src_obj, scale, bones, name):
    mesh_copy = src_obj.data.copy()
    obj = bpy.data.objects.new("piece", mesh_copy)
    bpy.context.scene.collection.objects.link(obj)
    clean_mesh_islands(obj, keep_headgear_only=True)
    obj.vertex_groups.clear()
    group = obj.vertex_groups.new(name="head")
    group.add([v.index for v in obj.data.vertices], 1.0, "REPLACE")
    zone_detail_all(obj)
    wrapped_uvs(obj)
    placed = Matrix.Scale(scale, 4) @ TO_CONTRACT
    obj.data.transform(placed)
    return export_piece(name, "piece", obj, bones, "character hat")


def build_attachment(fbx_path, head_offset, atlas, grade, scale, bones, name, family, is_tint):
    objs = [o for o in imported(fbx_path) if o.type == "MESH"]
    if not objs:
        fail(f"{fbx_path} has no mesh")
    for o in objs:
        o.location = o.location + head_offset
        apply_modifiers(o)
    if len(objs) > 1:
        select_only(*objs, active=objs[0])
        bpy.ops.object.join()
    obj = objs[0]
    select_only(obj)
    bpy.ops.object.parent_clear(type="CLEAR_KEEP_TRANSFORM")
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    obj.vertex_groups.clear()
    group = obj.vertex_groups.new(name="head")
    group.add([v.index for v in obj.data.vertices], 1.0, "REPLACE")
    if is_tint:
        zone_tint_all(obj, atlas)
    else:
        zone_detail_all(obj)
    centred_on_swatches(obj, grade)
    wrapped_uvs(obj)
    placed = Matrix.Scale(scale, 4) @ TO_CONTRACT
    obj.data.transform(placed)
    return export_piece(name, "piece", obj, bones, family)


def export_piece(name, mesh_name, obj, bones, family):
    root = bpy.data.objects.new(name, None)
    bpy.context.scene.collection.objects.link(root)
    rig = build_armature(bones, root)
    obj.name = obj.data.name = mesh_name
    obj.parent = rig
    modifier = obj.modifiers.new("rig", "ARMATURE")
    modifier.object = rig
    tris = sum(len(p.vertices) - 2 for p in obj.data.polygons)
    return root, rig, obj, family, tris


def write_glb(root, rig, obj, output, models, scratch, family):
    staged = os.path.join(scratch, f"{output}.glb")
    export_glb(root, staged)
    with open(staged, "rb") as file:
        packed = core.quantized(file.read())
    with open(staged, "wb") as file:
        file.write(packed)
    problems = art_check(staged, family)
    # Clean up Blender objects after exporting so the scene stays fast.
    mesh_data = obj.data
    arm_data = rig.data
    bpy.data.objects.remove(obj, do_unlink=True)
    bpy.data.objects.remove(rig, do_unlink=True)
    bpy.data.objects.remove(root, do_unlink=True)
    bpy.data.meshes.remove(mesh_data)
    bpy.data.armatures.remove(arm_data)
    if problems:
        fail("\n".join(problems) + f"\n{output}.glb failed art:check")
    return staged, os.path.join(models, f"{output}.glb")


def relax_hands(rig):
    """Curls open T-pose fingers gently toward the palm and tucks thumbs so relaxed hands avoid reading like flat paddles."""
    curls = (
        ("fingerleft.01", 32),
        ("fingerright.01", 32),
        ("fingerleft.02", 38),
        ("fingerright.02", 38),
        ("thumb.01", 28),
        ("thumb.02", 22),
    )
    for side in ("L", "R"):
        for bone_name, degrees in curls:
            pb = rig.pose.bones.get(f"{bone_name}.{side}")
            if pb:
                pb.rotation_mode = "XYZ"
                pb.rotation_euler.x += math.radians(degrees)
    bpy.context.view_layer.update()


def load_canonical_source(pack):
    """Imports Characters.fbx once, applies the lowered-arm pose to all 40 meshes, merges to 18 bones, and returns
    `(meshes_by_short_name, head_offset, scales, bones, rings, colours)`."""
    reset_scene()
    objects = imported(os.path.join(pack, CHARACTERS, "Characters.fbx"))
    rig = next(obj for obj in objects if obj.type == "ARMATURE")
    head_offset = (rig.matrix_world @ rig.data.bones["head"].head_local).copy()

    select_only(rig)
    bpy.ops.object.mode_set(mode="POSE")
    lower_arms(rig)
    relax_hands(rig)
    bpy.ops.object.mode_set(mode="OBJECT")
    heads, tips = joints(rig)

    atlas = load_atlas(pack)
    check_ramp_area(atlas)

    meshes = {}
    colours = {}
    for obj in list(objects):
        if obj.type != "MESH" or not obj.name.startswith("SK_Char_"):
            if obj is not rig:
                bpy.data.objects.remove(obj, do_unlink=True)
            continue
        short = obj.name.removeprefix("SK_Char_")
        apply_modifiers(obj)
        select_only(obj)
        bpy.ops.object.parent_clear(type="CLEAR_KEEP_TRANSFORM")
        bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
        merged_weights(obj)
        limit_weights(obj)
        colours[short] = hand_and_thigh_colours(obj, atlas)
        meshes[short] = obj

    bpy.data.objects.remove(rig, do_unlink=True)

    male_max_z = max(v.co.z for v in meshes["Casual_Male_01"].data.vertices)
    female_max_z = max(v.co.z for v in meshes["Casual_Female"].data.vertices)
    scales = {"male": core.MALE_HEIGHT / male_max_z, "female": core.FEMALE_HEIGHT / female_max_z}

    bones = {}
    for body, height in (("male", core.MALE_HEIGHT), ("female", core.FEMALE_HEIGHT)):
        placed = Matrix.Scale(scales[body], 4) @ TO_CONTRACT
        bh = {k: placed @ v for k, v in heads.items()}
        bt = {k: placed @ v for k, v in tips.items()}
        bones[body] = skeleton(bh, bt, height)

    rings = {
        "male": canonical_rings(meshes["Casual_Male_01"]),
        "female": canonical_rings(meshes["Casual_Female"]),
    }
    return atlas, meshes, head_offset, scales, bones, rings, colours


def render_contact_sheets(models, scratch, atlas_path, renders_dir):
    """Imports built GLBs into clean renders to verify zoning, cross-mix seams (standing/seated), and hat×hair."""
    os.makedirs(renders_dir, exist_ok=True)

    def make_preview_mat(name, hex_col=None):
        existing = bpy.data.materials.get(name)
        if existing:
            return existing
        image = bpy.data.images.load(atlas_path, check_existing=True)
        mat = bpy.data.materials.new(name)
        mat.use_nodes = True
        tree = mat.node_tree
        tex_node = tree.nodes.new("ShaderNodeTexImage")
        tex_node.image = image
        bsdf = tree.nodes["Principled BSDF"]
        bsdf.inputs["Roughness"].default_value = 0.85
        if hex_col:
            mix = tree.nodes.new("ShaderNodeMix")
            mix.data_type = "RGBA"
            mix.blend_type = "MULTIPLY"
            mix.inputs[0].default_value = 1.0
            rgb = [int(hex_col[k : k + 2], 16) / 255 / NEUTRAL for k in (1, 3, 5)]
            lin = [((c / 12.92) if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4) for c in rgb]
            mix.inputs[7].default_value = (*lin, 1.0)
            tree.links.new(tex_node.outputs["Color"], mix.inputs[6])
            tree.links.new(mix.outputs[2], bsdf.inputs["Base Color"])
        else:
            tree.links.new(tex_node.outputs["Color"], bsdf.inputs["Base Color"])
        return mat

    def load_glb(path):
        before = set(bpy.data.objects)
        bpy.ops.import_scene.gltf(filepath=path)
        fresh = [o for o in bpy.data.objects if o not in before]
        arm = next((o for o in fresh if o.type == "ARMATURE"), None)
        meshes = [o for o in fresh if o.type == "MESH"]
        return arm, meshes, fresh

    def apply_mats(meshes, slot_kind):
        for m in meshes:
            for i, mat in enumerate(list(m.data.materials)):
                base = mat.name.split(".")[0]
                if base == "detail":
                    m.data.materials[i] = make_preview_mat(f"p_{slot_kind}_detail", None)
                elif base == "skin":
                    m.data.materials[i] = make_preview_mat("p_skin", PREVIEW_COLOURS["skin"])
                else:
                    m.data.materials[i] = make_preview_mat(f"p_{slot_kind}", PREVIEW_COLOURS.get(slot_kind, "#cccccc"))

    def pose_seated(arm):
        # Aim legs & arms in armature space (+X forward, +Y left, +Z up) matching pose.ts.
        select_only(arm)
        bpy.ops.object.mode_set(mode="POSE")
        targets = (
            ("thigh_l", Vector((1.0, 0.1, 0.05))),
            ("thigh_r", Vector((1.0, -0.1, 0.05))),
            ("shin_l", Vector((0.35, 0.0, -1.0))),
            ("shin_r", Vector((0.35, 0.0, -1.0))),
            ("upper_arm_l", Vector((0.45, -0.1, -0.85))),
            ("upper_arm_r", Vector((0.45, 0.1, -0.85))),
            ("forearm_l", Vector((0.9, -0.25, 0.35))),
            ("forearm_r", Vector((0.9, 0.25, 0.35))),
        )
        for bname, wanted in targets:
            pb = arm.pose.bones.get(bname)
            if not pb:
                continue
            cur = (pb.tail - pb.head).normalized()
            turn = cur.rotation_difference(wanted.normalized()).to_matrix().to_4x4()
            pivot = pb.head.copy()
            pb.matrix = Matrix.Translation(pivot) @ turn @ Matrix.Translation(-pivot) @ pb.matrix
            bpy.context.view_layer.update()
        bpy.ops.object.mode_set(mode="OBJECT")

    def setup_scene():
        reset_scene()
        scene = bpy.context.scene
        scene.render.engine = "BLENDER_EEVEE"
        scene.view_settings.view_transform = "Standard"
        scene.world = bpy.data.worlds.new("w")
        scene.world.use_nodes = True
        scene.world.node_tree.nodes["Background"].inputs["Color"].default_value = (0.72, 0.75, 0.80, 1.0)
        scene.world.node_tree.nodes["Background"].inputs["Strength"].default_value = 0.8
        light = bpy.data.objects.new("sun", bpy.data.lights.new("sun", "SUN"))
        light.data.energy = 2.5
        light.rotation_euler = (math.radians(45), 0, math.radians(30))
        scene.collection.objects.link(light)
        return scene

    def place_figure(body_path, pieces, offset_x, offset_y, yaw=0.0, seated=False):
        arm, bmeshes, _ = load_glb(body_path)
        apply_mats(bmeshes, "skin")
        root = arm.parent or arm
        root.location = (offset_x, offset_y, 0.0)
        root.rotation_euler = (0.0, 0.0, yaw)
        if seated:
            pose_seated(arm)
        for slot_kind, ppath in pieces:
            parm, pmeshes, pfresh = load_glb(ppath)
            apply_mats(pmeshes, slot_kind)
            for pm in pmeshes:
                pm.parent = arm
                for mod in pm.modifiers:
                    if mod.type == "ARMATURE":
                        mod.object = arm
            for o in pfresh:
                if o not in pmeshes:
                    bpy.data.objects.remove(o, do_unlink=True)

    def render_ortho(scene, out_path, center_x, center_z, scale, width=1600, height=900):
        cam_data = bpy.data.cameras.new("cam")
        cam_data.type = "ORTHO"
        cam_data.ortho_scale = scale
        cam = bpy.data.objects.new("cam", cam_data)
        cam.location = (center_x, -6.0, center_z)
        cam.rotation_euler = (math.radians(90), 0.0, 0.0)
        scene.collection.objects.link(cam)
        scene.camera = cam
        scene.render.resolution_x = width
        scene.render.resolution_y = height
        scene.render.filepath = out_path
        bpy.ops.render.render(write_still=True)

    def glb(stem):
        return os.path.join(models, f"{stem}.glb")

    # 1. Cross-mix contact sheet: 8 diverse combinations (standing front, 3/4, and seated)
    mixes = [
        ("male", "top_swimwear", "bottom_suit", "shoes_dress", "hair_m_01", None, False),
        ("male", "top_doctor", "bottom_shorts", "shoes_sneakers", "hair_m_05", None, False),
        ("male", "top_firefighter", "bottom_gym", "shoes_hightops", None, "hat_firefighter", False),
        ("male", "top_jacket", "bottom_overalls", "shoes_wellies", "hair_m_08", None, False),
        ("female", "top_skirt_01", "bottom_labour", "shoes_work_boots", "hair_f_05", None, False),
        ("female", "top_boss", "bottom_skirt_pleated", "shoes_tall_boots", "hair_f_07", None, False),
        ("female", "top_police", "bottom_skirt_denim", "shoes_heels", "hair_f_02", None, False),
        ("male", "top_pilot", "bottom_swimwear", "shoes_barefoot", "hair_m_03", "hat_pilot", True),
    ]
    scene = setup_scene()
    for i, (body, top, bot, sho, hair, hat, seated) in enumerate(mixes):
        suf = "_f" if body == "female" else ""
        pieces = [("top", glb(top + suf)), ("bottom", glb(bot + suf)), ("shoes", glb(sho + suf))]
        if hair:
            pieces.append(("hair", glb(hair + suf)))
        if hat:
            pieces.append(("hat", glb(hat + suf)))
        x = (i - 3.5) * 0.95
        yaw = math.radians(-90 + (22 if i % 2 else -18))
        place_figure(glb(f"body_base_{body}"), pieces, x, 0.0, yaw=yaw, seated=seated)
    render_ortho(scene, os.path.join(renders_dir, "cross_mix.png"), 0.0, 0.90, 8.2, 1800, 700)

    # 2. Hair × Hat clearance matrix (4 bulky hairs × 8 hats)
    scene = setup_scene()
    test_hairs = ["hair_m_02", "hair_m_12", "hair_f_04", "hair_f_07"]
    test_hats = [h for h, _ in STANDALONE_HATS] + [h for h, _ in EXTRACTED_HATS]
    for r, hair in enumerate(test_hairs):
        for c, hat in enumerate(test_hats):
            x = (c - (len(test_hats) - 1) / 2) * 0.60
            z_off = (1.5 - r) * 0.65
            # Shift root Z by z_off - 1.50 so heads tile in a 4×8 grid.
            arm, bmeshes, _ = load_glb(glb("body_base_male"))
            apply_mats(bmeshes, "skin")
            root = arm.parent or arm
            root.location = (x, 0.0, z_off - 1.55)
            root.rotation_euler = (0.0, 0.0, math.radians(-90 + 25))
            for sk, pp in (("hair", glb(hair)), ("hat", glb(hat))):
                _, pmeshes, pfresh = load_glb(pp)
                apply_mats(pmeshes, sk)
                for pm in pmeshes:
                    pm.parent = arm
                    for mod in pm.modifiers:
                        if mod.type == "ARMATURE":
                            mod.object = arm
                for o in pfresh:
                    if o not in pmeshes:
                        bpy.data.objects.remove(o, do_unlink=True)
    render_ortho(scene, os.path.join(renders_dir, "hair_hat_matrix.png"), 0.0, 0.10, 5.2, 1800, 1000)

    # 3. Sample of tops/bottoms/shoes on male body to inspect zoning
    scene = setup_scene()
    sample_outfits = [
        ("top_casual", "bottom_casual", "shoes_sneakers"),
        ("top_boss", "bottom_suit", "shoes_dress"),
        ("top_doctor", "bottom_scrubs", "shoes_white_sneakers"),
        ("top_police", "bottom_police", "shoes_dress"),
        ("top_firefighter", "bottom_firefighter", "shoes_fire_boots"),
        ("top_farmer", "bottom_overalls", "shoes_wellies"),
        ("top_labour", "bottom_labour", "shoes_work_boots"),
        ("top_shop_02", "bottom_apron", "shoes_skate"),
    ]
    for i, (top, bot, sho) in enumerate(sample_outfits):
        x = (i - 3.5) * 0.95
        place_figure(
            glb("body_base_male"),
            [("top", glb(top)), ("bottom", glb(bot)), ("shoes", glb(sho)), ("hair", glb("hair_m_01"))],
            x,
            0.0,
            yaw=math.radians(-90 + 18),
        )
    render_ortho(scene, os.path.join(renders_dir, "catalog_sample.png"), 0.0, 0.90, 8.2, 1800, 700)


def main():
    args = parse()
    with open(BUDGETS) as file:
        json.load(file)
    models = os.path.join(args.out, "models")
    scratch = staging(models)

    atlas, meshes, head_offset, scales, bones, rings, colours = load_canonical_source(args.pack)
    grade = graded(atlas)
    atlas_path = os.path.join(scratch, "pack_characters_preview.png")
    # Save temporary PNG only when rendering contact sheets.
    if args.renders:
        height, width, _ = grade.shape
        image = bpy.data.images.new("graded", width, height, alpha=False)
        image.pixels.foreach_set(np.concatenate([grade, np.ones((height, width, 1), np.float32)], axis=2).ravel())
        image.filepath_raw = atlas_path
        image.file_format = "PNG"
        image.save()

    moves = []
    stats = []

    def emit(built):
        root, rig, obj, family, tris = built
        stats.append((root.name, family, tris))
        moves.append(write_glb(root, rig, obj, root.name, models, scratch, family))

    # 1. Base bodies (from bare-neck Swimwear meshes so no collar ridge appears)
    for body, src_name in (("male", "Swimwear_Male"), ("female", "Swimwear_Female")):
        skin_col = colours[src_name][0]
        emit(build_body_piece(meshes[src_name], skin_col, atlas, grade, scales[body], bones[body], f"body_base_{body}"))

    # 2. Tops, Bottoms, Shoes (native + opposite-body fit where unpaired)
    for piece_id, m_src, f_src in TOPS:
        for body, src_name, target_rings in (
            ("male", m_src or f_src, rings["male"] if not m_src else None),
            ("female", f_src or m_src, rings["female"] if not f_src else None),
        ):
            out = f"{piece_id}_f" if body == "female" else piece_id
            skin_col = colours[src_name][0]
            emit(build_top_piece(meshes[src_name], skin_col, atlas, grade, scales[body], bones[body], out, target_rings))

    for piece_id, m_src, f_src in BOTTOMS:
        for body, src_name, target_rings in (
            ("male", m_src or f_src, rings["male"] if not m_src else None),
            ("female", f_src or m_src, rings["female"] if not f_src else None),
        ):
            out = f"{piece_id}_f" if body == "female" else piece_id
            skin_col, thigh_col, foot_col, shirt_col = colours[src_name]
            emit(
                build_bottom_piece(
                    meshes[src_name],
                    skin_col,
                    thigh_col,
                    foot_col,
                    shirt_col,
                    atlas,
                    grade,
                    scales[body],
                    bones[body],
                    out,
                    target_rings,
                )
            )

    for piece_id, m_src, f_src in SHOES:
        for body, src_name, target_rings in (
            ("male", m_src or f_src, rings["male"] if not m_src else None),
            ("female", f_src or m_src, rings["female"] if not f_src else None),
        ):
            out = f"{piece_id}_f" if body == "female" else piece_id
            skin_col, thigh_col, foot_col, _ = colours[src_name]
            emit(
                build_shoes_piece(
                    meshes[src_name],
                    skin_col,
                    thigh_col,
                    foot_col,
                    atlas,
                    grade,
                    scales[body],
                    bones[body],
                    out,
                    target_rings,
                )
            )

    # 3. Extracted uniform hats
    for piece_id, src_name in EXTRACTED_HATS:
        for body in ("male", "female"):
            out = f"{piece_id}_f" if body == "female" else piece_id
            emit(build_extracted_hat(meshes[src_name], scales[body], bones[body], out))

    # 4. Standalone attachments
    for piece_id, fbx in HAIRS:
        path = os.path.join(args.pack, CHARACTERS, fbx)
        for body in ("male", "female"):
            out = f"{piece_id}_f" if body == "female" else piece_id
            emit(build_attachment(path, head_offset, atlas, grade, scales[body], bones[body], out, "character hair", True))

    for piece_id, fbx in BEARDS:
        path = os.path.join(args.pack, CHARACTERS, fbx)
        emit(
            build_attachment(
                path, head_offset, atlas, grade, scales["male"], bones["male"], piece_id, "character beard", True
            )
        )

    for piece_id, fbx in STANDALONE_HATS:
        path = os.path.join(args.pack, CHARACTERS, fbx)
        for body in ("male", "female"):
            out = f"{piece_id}_f" if body == "female" else piece_id
            emit(
                build_attachment(path, head_offset, atlas, grade, scales[body], bones[body], out, "character hat", False)
            )

    for piece_id, fbx in GLASSES:
        path = os.path.join(args.pack, CHARACTERS, fbx)
        for body in ("male", "female"):
            out = f"{piece_id}_f" if body == "female" else piece_id
            emit(
                build_attachment(
                    path, head_offset, atlas, grade, scales[body], bones[body], out, "character glasses", False
                )
            )

    if args.renders:
        render_contact_sheets(scratch, scratch, atlas_path, args.renders)
        os.remove(atlas_path)

    publish(moves, scratch)
    total_bytes = sum(os.path.getsize(path) for _, path in moves)
    by_family = {}
    for _, fam, tris in stats:
        by_family.setdefault(fam, []).append(tris)
    for fam, counts in sorted(by_family.items()):
        print(f"pack_persona: {fam}: {len(counts)} files, max {max(counts)} tris")
    print(f"pack_persona: wrote {len(moves)} GLBs ({total_bytes} bytes total)")


if __name__ == "__main__":
    main()
