"""Taxiworld London landmarks: stylised low-poly hero props exported as GLBs.

Blender --background --factory-startup --python tools/art/landmarks.py -- <out_dir> [--only a,b] [--turntables <dir>]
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

REPO = os.path.abspath(os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", ".."))
ATLAS_PNG = os.path.join(REPO, "tools", "art", "source", "landmarks_atlas.png")

ATLAS_SIZE = 2048
ATLAS_PAD = 12
ATLAS_RECTS = {
    "poster_taxi_man": (0, 0, 512, 768),
    "poster_taxi_odyssey": (512, 0, 512, 768),
    "poster_space_taxi": (1024, 0, 512, 768),
    "poster_corgi_royale": (1536, 0, 512, 768),
    "poster_jurassic_cab": (0, 768, 512, 768),
    "poster_iron_cabbie": (512, 768, 512, 768),
    "poster_thames_heist": (1024, 768, 512, 768),
    "poster_night_shift": (1536, 768, 512, 768),
    "bigben_clock": (0, 1536, 512, 512),
    "georgian_clock": (512, 1536, 512, 512),
    "union_flag": (1024, 1536, 512, 512),
    "chinatown_plaque": (1536, 1536, 512, 512),
}

PALETTE = {
    "cream": "#F1DDB0",
    "sand": "#D9B77E",
    "portland": "#ECE6D6",
    "slate": "#3E4A5C",
    "gold": "#E8B84A",
    "bronze": "#7E6744",
    "dark_bronze": "#5E4F3D",
    "verdigris": "#4A6155",
    "dark_verdigris": "#36483F",
    "prussian_blue": "#1D3E7A",
    "glass_lancet": "#3B4A66",
    "glass_arched": "#3B4A66",
    "glass_sash": "#3B4A66",
    "white": "#F5F7FA",
    "light_glass": "#BFE6FF",
    "eye_glass": "#4E9BC8",
    "lm_water": "#2E9BB3",
    "imax_glass": "#396B96",
    "ink": "#262A36",
    "lead": "#8C9AA0",
    "granite": "#CFC6B4",
    "pale_granite": "#DCD3C0",
    "pink_granite": "#C9A78A",
    "glyph": "#9E7C62",
    "marble": "#F2EFE9",
    "statue": "#5B6170",
    "deck": "#9AA3AE",
    "flag": "#E2231A",
    "navy_flag": "#16336B",
    "chinese_red": "#C81E1E",
    "jade_tile": "#2D7A5E",
    "steel_dark": "#454F5E",
    "brushed_alu": "#98A4B3",
    "concrete": "#B5B1A7",
    "dark_granite": "#545C68",
    "roof_felt": "#2B313C",
    "lobby_warm": "#D9C39A",
    "poster_cyan": "#29A8DF",
    "poster_purple": "#6A3EC8",
    "poster_orange": "#F07B28",
}


def mat(key, roughness=0.8):
    return material(key, PALETTE[key], 0.4 if key == "gold" else roughness)


def atlas_mat(glow=False):
    name = "lm_atlas_glow" if glow else "lm_atlas"
    return material(
        name,
        "#FFFFFF",
        0.45 if glow else 0.78,
        emission="#FFFFFF" if glow else None,
        strength=1.0 if glow else 0.0,
    )


def black_glass_mat():
    m = material("lm_black_glass", "#05080E", 0.14)
    if m and m.node_tree:
        bsdf = m.node_tree.nodes.get("Principled BSDF")
        if bsdf:
            if "Metallic" in bsdf.inputs:
                bsdf.inputs["Metallic"].default_value = 0.35
            if "Alpha" in bsdf.inputs:
                bsdf.inputs["Alpha"].default_value = 0.56
    return m


def atlas_uv_rect(tile, inset=0.0):
    x, y, w, h = ATLAS_RECTS[tile]
    pad_x = ATLAS_PAD + inset * (w - 2 * ATLAS_PAD)
    pad_y = ATLAS_PAD + inset * (h - 2 * ATLAS_PAD)
    u0 = (x + pad_x) / ATLAS_SIZE
    u1 = (x + w - pad_x) / ATLAS_SIZE
    # glTF v = 0 is top of PNG; Blender v = 1 - v_gltf
    v1 = 1.0 - (y + pad_y) / ATLAS_SIZE
    v0 = 1.0 - (y + h - pad_y) / ATLAS_SIZE
    return u0, v0, u1, v1


def attach_atlas_preview_image():
    """Hook landmarks_atlas.png into lm_atlas / lm_atlas_glow ONLY for Blender Eevee turntable previews."""
    if not os.path.isfile(ATLAS_PNG):
        return
    img = bpy.data.images.load(ATLAS_PNG, check_existing=True)
    for name in ("lm_atlas", "lm_atlas_glow"):
        m = bpy.data.materials.get(name)
        if not m or not m.node_tree:
            continue
        nt = m.node_tree
        bsdf = nt.nodes.get("Principled BSDF")
        if not bsdf:
            continue
        uv_node = nt.nodes.new("ShaderNodeUVMap")
        uv_node.uv_map = "UVMap"
        tex = nt.nodes.new("ShaderNodeTexImage")
        tex.image = img
        nt.links.new(uv_node.outputs["UV"], tex.inputs["Vector"])
        nt.links.new(tex.outputs["Color"], bsdf.inputs["Base Color"])
        if name == "lm_atlas_glow":
            nt.links.new(tex.outputs["Color"], bsdf.inputs["Emission Color"])
    glass_m = bpy.data.materials.get("lm_black_glass")
    if glass_m and glass_m.node_tree:
        if hasattr(glass_m, "surface_render_method"):
            glass_m.surface_render_method = "BLENDED"
        elif hasattr(glass_m, "blend_method"):
            glass_m.blend_method = "BLEND"
        bsdf = glass_m.node_tree.nodes.get("Principled BSDF")
        if bsdf and "Alpha" in bsdf.inputs:
            bsdf.inputs["Alpha"].default_value = 0.56


def _assign_linear_uv(bm, u_range, v_range, u_fn, v_fn):
    uv_layer = bm.loops.layers.uv.verify()
    u0, u1 = u_range
    v0, v1 = v_range
    for face in bm.faces:
        for lp in face.loops:
            tu = u_fn(lp.vert.co)
            tv = v_fn(lp.vert.co)
            lp[uv_layer].uv = (u0 + tu * (u1 - u0), v0 + tv * (v1 - v0))


def uv_panel(name, width, height, tile, glow=False, at=(0, 0, 0), depth=0.08, uv_inset=0.02):
    """Boxy textured panel facing +X, bottom center of panel at `at`, depth centered around x=at[0]."""
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1.0)
    bmesh.ops.translate(bm, vec=(0, 0, 0.5), verts=bm.verts)
    bmesh.ops.scale(bm, vec=(depth, width, height), verts=bm.verts)
    u0, v0, u1, v1 = atlas_uv_rect(tile, inset=uv_inset)
    hw = width * 0.5
    uv_layer = bm.loops.layers.uv.verify()
    for face in bm.faces:
        b = 0.04
        for lp in face.loops:
            co = lp.vert.co
            if abs(face.normal.x) > 0.7:
                tu = max(0.0, min(1.0, (co.y + hw) / width))
                if face.normal.x < 0:
                    tu = 1.0 - tu
                tv = max(0.0, min(1.0, co.z / height))
                lp[uv_layer].uv = (u0 + tu * (u1 - u0), v0 + tv * (v1 - v0))
            else:
                # Edge border clamps cleanly to inner margin
                su = b if co.y < 0 else (1.0 - b)
                sv = b if co.z < height * 0.5 else (1.0 - b)
                lp[uv_layer].uv = (u0 + su * (u1 - u0), v0 + sv * (v1 - v0))
    bmesh.ops.translate(bm, vec=Vector(at), verts=bm.verts)
    return from_bmesh(name, bm, atlas_mat(glow))


def basin_water_ring(name, r_inner, r_outer, z, segs, phase=0.0):
    """Upward-facing 2-band annular fountain water surface encoding shore distance in UV.x."""
    bm = bmesh.new()
    uv_layer = bm.loops.layers.uv.verify()
    r_mid = (r_inner + r_outer) * 0.5
    rings = [
        ([bm.verts.new((r * math.cos(phase + k * TAU / segs), r * math.sin(phase + k * TAU / segs), z)) for k in range(segs)], shore)
        for r, shore in ((r_inner, 0.04), (r_mid, 0.28), (r_outer, 0.02))
    ]
    for (v0, s0), (v1, s1) in zip(rings, rings[1:]):
        for k in range(segs):
            kn = (k + 1) % segs
            face = bm.faces.new((v0[k], v1[k], v1[kn], v0[kn]))
            for lp, shore in zip(face.loops, (s0, s1, s1, s0)):
                lp[uv_layer].uv = (shore, 0.5)
    bm.normal_update()
    for face in bm.faces:
        if face.normal.z < 0:
            face.normal_flip()
    return from_bmesh(name, bm, mat("lm_water", 0.15))


def uv_disc(name, radius, tile, glow=False, segments=24, at=(0, 0, 0), depth=0.08, uv_inset=0.02):
    """Thin circular textured medallion facing +X, center at `at`."""
    bm = bmesh.new()
    bmesh.ops.create_cone(bm, cap_ends=True, segments=segments, radius1=radius, radius2=radius, depth=depth)
    bmesh.ops.rotate(bm, verts=bm.verts, cent=(0, 0, 0), matrix=Matrix.Rotation(math.pi / 2, 3, "Y"))
    u0, v0, u1, v1 = atlas_uv_rect(tile, inset=uv_inset)
    _assign_linear_uv(
        bm,
        (u0, u1),
        (v0, v1),
        lambda c: max(0.0, min(1.0, 0.5 + c.y / (2 * radius))),
        lambda c: max(0.0, min(1.0, 0.5 + c.z / (2 * radius))),
    )
    bmesh.ops.translate(bm, vec=Vector(at), verts=bm.verts)
    return from_bmesh(name, bm, atlas_mat(glow))


def basin_water_ring(name, r_inner, r_outer, z, segs, phase=0.0):
    """Upward-facing 2-band annular fountain water surface encoding shore distance in UV.x."""
    bm = bmesh.new()
    uv_layer = bm.loops.layers.uv.verify()
    r_mid = (r_inner + r_outer) * 0.5
    rings = [
        ([bm.verts.new((r * math.cos(phase + k * TAU / segs), r * math.sin(phase + k * TAU / segs), z)) for k in range(segs)], shore)
        for r, shore in ((r_inner, 0.04), (r_mid, 0.28), (r_outer, 0.02))
    ]
    for (v0, s0), (v1, s1) in zip(rings, rings[1:]):
        for k in range(segs):
            kn = (k + 1) % segs
            face = bm.faces.new((v0[k], v1[k], v1[kn], v0[kn]))
            for lp, shore in zip(face.loops, (s0, s1, s1, s0)):
                lp[uv_layer].uv = (shore, 0.5)
    bm.normal_update()
    for face in bm.faces:
        if face.normal.z < 0:
            face.normal_flip()
    return from_bmesh(name, bm, mat("lm_water", 0.15))


def uv_triangle(name, half, bottom, top, tile, glow=False, at=(0, 0, 0), depth=0.08):
    """Thin pediment triangle facing +X extruded [+0..depth] from `at`."""
    pts = [(-half, bottom), (half, bottom), (0, top)]
    bm = bmesh.new()
    back = [bm.verts.new((0, u, v)) for u, v in pts]
    front = [bm.verts.new((depth, u, v)) for u, v in pts]
    f_face = bm.faces.new(front)
    bm.faces.new(back)
    for i in range(3):
        j = (i + 1) % 3
        bm.faces.new((back[i], back[j], front[j], front[i]))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    if f_face.normal.x < 0:
        bmesh.ops.reverse_faces(bm, faces=bm.faces)
    u0, v0, u1, v1 = atlas_uv_rect(tile, inset=0.03)
    h = max(1e-4, top - bottom)
    _assign_linear_uv(
        bm,
        (u0, u1),
        (v0, v1),
        lambda c: max(0.0, min(1.0, (c.y + half) / (2 * half))),
        lambda c: max(0.0, min(1.0, (c.z - bottom) / h)),
    )
    bmesh.ops.translate(bm, vec=Vector(at), verts=bm.verts)
    return from_bmesh(name, bm, atlas_mat(glow))


def basin_water_ring(name, r_inner, r_outer, z, segs, phase=0.0):
    """Upward-facing 2-band annular fountain water surface encoding shore distance in UV.x."""
    bm = bmesh.new()
    uv_layer = bm.loops.layers.uv.verify()
    r_mid = (r_inner + r_outer) * 0.5
    rings = [
        ([bm.verts.new((r * math.cos(phase + k * TAU / segs), r * math.sin(phase + k * TAU / segs), z)) for k in range(segs)], shore)
        for r, shore in ((r_inner, 0.04), (r_mid, 0.28), (r_outer, 0.02))
    ]
    for (v0, s0), (v1, s1) in zip(rings, rings[1:]):
        for k in range(segs):
            kn = (k + 1) % segs
            face = bm.faces.new((v0[k], v1[k], v1[kn], v0[kn]))
            for lp, shore in zip(face.loops, (s0, s1, s1, s0)):
                lp[uv_layer].uv = (shore, 0.5)
    bm.normal_update()
    for face in bm.faces:
        if face.normal.z < 0:
            face.normal_flip()
    return from_bmesh(name, bm, mat("lm_water", 0.15))


def uv_arch(name, width, height, tile, glow=False, steps=2, at=(0, 0, 0), depth=0.08):
    """Pointed Gothic arch panel extruded [+0..depth] from `at`, UV-mapped linearly onto `tile`."""
    pts = arch(width, height, steps=steps)
    bm = bmesh.new()
    back = [bm.verts.new((0, u, v)) for u, v in pts]
    front = [bm.verts.new((depth, u, v)) for u, v in pts]
    f_face = bm.faces.new(front)
    bm.faces.new(back)
    n = len(pts)
    for i in range(n):
        j = (i + 1) % n
        bm.faces.new((back[i], back[j], front[j], front[i]))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    if f_face.normal.x < 0:
        bmesh.ops.reverse_faces(bm, faces=bm.faces)
    u0, v0, u1, v1 = atlas_uv_rect(tile, inset=0.02)
    hw = width * 0.5
    _assign_linear_uv(
        bm,
        (u0, u1),
        (v0, v1),
        lambda c: max(0.0, min(1.0, (c.y + hw) / width)),
        lambda c: max(0.0, min(1.0, c.z / height)),
    )
    bmesh.ops.translate(bm, vec=Vector(at), verts=bm.verts)
    return from_bmesh(name, bm, atlas_mat(glow))


def basin_water_ring(name, r_inner, r_outer, z, segs, phase=0.0):
    """Upward-facing 2-band annular fountain water surface encoding shore distance in UV.x."""
    bm = bmesh.new()
    uv_layer = bm.loops.layers.uv.verify()
    r_mid = (r_inner + r_outer) * 0.5
    rings = [
        ([bm.verts.new((r * math.cos(phase + k * TAU / segs), r * math.sin(phase + k * TAU / segs), z)) for k in range(segs)], shore)
        for r, shore in ((r_inner, 0.04), (r_mid, 0.28), (r_outer, 0.02))
    ]
    for (v0, s0), (v1, s1) in zip(rings, rings[1:]):
        for k in range(segs):
            kn = (k + 1) % segs
            face = bm.faces.new((v0[k], v1[k], v1[kn], v0[kn]))
            for lp, shore in zip(face.loops, (s0, s1, s1, s0)):
                lp[uv_layer].uv = (shore, 0.5)
    bm.normal_update()
    for face in bm.faces:
        if face.normal.z < 0:
            face.normal_flip()
    return from_bmesh(name, bm, mat("lm_water", 0.15))


def uv_waving_flag(name, length, height, tile, at=(0, 0, 0), segs=6, amp=0.35, thickness=0.08):
    """Double-sided gently waving flag extending +Y from `at`, with thick front/back faces (zero coplanar hit)."""
    bm = bmesh.new()
    rows = []
    for k in range(segs + 1):
        t = k / segs
        x = amp * math.sin(t * math.pi * 2.2) * t
        y = t * length
        drop = -0.18 * (t * t)
        rows.append((
            bm.verts.new((x + thickness * 0.5, y, drop)),
            bm.verts.new((x + thickness * 0.5, y, height + drop)),
            bm.verts.new((x - thickness * 0.5, y, drop)),
            bm.verts.new((x - thickness * 0.5, y, height + drop)),
        ))
    u0, v0, u1, v1 = atlas_uv_rect(tile, inset=0.02)
    uv_layer = bm.loops.layers.uv.verify()
    for k in range(segs):
        a0, a1, a2, a3 = rows[k]
        b0, b1, b2, b3 = rows[k + 1]
        t0, t1 = k / segs, (k + 1) / segs
        ua = u0 + t0 * (u1 - u0)
        ub = u0 + t1 * (u1 - u0)
        # +X side
        f_pos = bm.faces.new((a0, b0, b1, a1))
        for lp, uv in zip(f_pos.loops, ((ua, v0), (ub, v0), (ub, v1), (ua, v1))):
            lp[uv_layer].uv = uv
        # -X side (reversed U so flag isn't mirrored backwards)
        uam = u1 - t0 * (u1 - u0)
        ubm = u1 - t1 * (u1 - u0)
        f_neg = bm.faces.new((b2, a2, a3, b3))
        for lp, uv in zip(f_neg.loops, ((ubm, v0), (uam, v0), (uam, v1), (ubm, v1))):
            lp[uv_layer].uv = uv
        # Top & bottom cloth edges
        for f_edge in (bm.faces.new((a1, b1, b3, a3)), bm.faces.new((a2, b2, b0, a0))):
            for lp in f_edge.loops:
                lp[uv_layer].uv = (u0 + 0.05 * (u1 - u0), v1 - 0.05 * (v1 - v0))
    for end_verts in ((rows[0][0], rows[0][1], rows[0][3], rows[0][2]), (rows[-1][2], rows[-1][3], rows[-1][1], rows[-1][0])):
        f_end = bm.faces.new(end_verts)
        for lp in f_end.loops:
            lp[uv_layer].uv = (u0 + 0.05 * (u1 - u0), (v0 + v1) * 0.5)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bmesh.ops.translate(bm, vec=Vector(at), verts=bm.verts)
    return from_bmesh(name, bm, atlas_mat(False))


def uv_cylinder_wrap(name, radius, z0, z1, tiles, segs_per_tile=3, glow=True, uv_inset=0.015):
    """Open outward-facing cylindrical drum wrapped 360 deg with `tiles` (no caps)."""
    bm = bmesh.new()
    uv_layer = bm.loops.layers.uv.verify()
    n_tiles = len(tiles)
    total_segs = n_tiles * segs_per_tile
    bot_ring = []
    top_ring = []
    for k in range(total_segs):
        a = k * TAU / total_segs
        cx, cy = radius * math.cos(a), radius * math.sin(a)
        bot_ring.append(bm.verts.new((cx, cy, z0)))
        top_ring.append(bm.verts.new((cx, cy, z1)))
    for t_idx, tile in enumerate(tiles):
        u0, v0, u1, v1 = atlas_uv_rect(tile, inset=uv_inset)
        for s in range(segs_per_tile):
            k0 = t_idx * segs_per_tile + s
            k1 = (k0 + 1) % total_segs
            f0 = s / segs_per_tile
            f1 = (s + 1) / segs_per_tile
            ua = u0 + f0 * (u1 - u0)
            ub = u0 + f1 * (u1 - u0)
            face = bm.faces.new((bot_ring[k0], bot_ring[k1], top_ring[k1], top_ring[k0]))
            for lp, uv in zip(face.loops, ((ua, v0), (ub, v0), (ub, v1), (ua, v1))):
                lp[uv_layer].uv = uv
    bm.normal_update()
    # Explicitly guarantee outward radial normals (since drum is uncapped)
    for face in bm.faces:
        mid = sum((v.co for v in face.verts), Vector((0, 0, 0))) / len(face.verts)
        if face.normal.x * mid.x + face.normal.y * mid.y < 0:
            face.normal_flip()
    return from_bmesh(name, bm, atlas_mat(glow))


def basin_water_ring(name, r_inner, r_outer, z, segs, phase=0.0):
    """Upward-facing 2-band annular fountain water surface encoding shore distance in UV.x."""
    bm = bmesh.new()
    uv_layer = bm.loops.layers.uv.verify()
    r_mid = (r_inner + r_outer) * 0.5
    rings = [
        ([bm.verts.new((r * math.cos(phase + k * TAU / segs), r * math.sin(phase + k * TAU / segs), z)) for k in range(segs)], shore)
        for r, shore in ((r_inner, 0.04), (r_mid, 0.28), (r_outer, 0.02))
    ]
    for (v0, s0), (v1, s1) in zip(rings, rings[1:]):
        for k in range(segs):
            kn = (k + 1) % segs
            face = bm.faces.new((v0[k], v1[k], v1[kn], v0[kn]))
            for lp, shore in zip(face.loops, (s0, s1, s1, s0)):
                lp[uv_layer].uv = (shore, 0.5)
    bm.normal_update()
    for face in bm.faces:
        if face.normal.z < 0:
            face.normal_flip()
    return from_bmesh(name, bm, mat("lm_water", 0.15))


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


def loft_rings(name, rings, mat_, cap_start=True, cap_end=True):
    """Build a closed faceted low-poly mesh from ordered equal-length vertex rings."""
    bm = bmesh.new()
    bm_rings = [[bm.verts.new(p) for p in ring] for ring in rings]
    segs = len(bm_rings[0])
    for lo, hi in zip(bm_rings, bm_rings[1:]):
        for i in range(segs):
            j = (i + 1) % segs
            bm.faces.new((lo[i], lo[j], hi[j], hi[i]))
    if cap_start and len(bm_rings[0]) >= 3:
        bm.faces.new(list(reversed(bm_rings[0])))
    if cap_end and len(bm_rings[-1]) >= 3:
        bm.faces.new(bm_rings[-1])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    return from_bmesh(name, bm, mat_)


def loft_spine(name, spine, mat_, segs=10, cap_start=True, cap_end=True):
    """Loft shaped elliptical sections along a 3D spine with parallel-transported frames.

    Each entry in `spine` is `(pos, rx, rz_top)` or `(pos, rx, rz_top, rz_bot, flat_bot, notch)`.
    """
    pts = [Vector(s[0]) for s in spine]
    n = len(pts)
    t0 = (pts[1] - pts[0]).normalized()
    ref = Vector((0.0, 0.0, 1.0)) if abs(t0.z) < 0.92 else Vector((-1.0, 0.0, 0.0))
    right = t0.cross(ref).normalized()
    up = right.cross(t0).normalized()
    if up.z < -0.5:
        right = -right
        up = -up
    rings = []
    for k, item in enumerate(spine):
        p = Vector(item[0])
        rx = item[1]
        rz_top = item[2]
        rz_bot = item[3] if len(item) > 3 else rz_top
        flat_bot = item[4] if len(item) > 4 else 0.0
        notch = item[5] if len(item) > 5 else 1.0
        if k == 0:
            fwd = (pts[1] - pts[0]).normalized()
        elif k == n - 1:
            fwd = (pts[-1] - pts[-2]).normalized()
        else:
            fwd = (pts[k + 1] - pts[k - 1]).normalized()
        r_ortho = right - fwd * right.dot(fwd)
        if r_ortho.length > 1e-6:
            right = r_ortho.normalized()
        up = right.cross(fwd).normalized()
        ring = []
        for i in range(segs):
            a = i * TAU / segs
            ca, sa = math.cos(a), math.sin(a)
            mod = notch if i % 2 else 1.0
            du = rx * mod * ca
            dv = (rz_top if sa >= 0 else rz_bot) * mod * sa
            if flat_bot > 0.0 and dv < -rz_bot * (1.0 - flat_bot):
                dv = -rz_bot * (1.0 - flat_bot)
            ring.append(p + right * du + up * dv)
        rings.append(ring)
    return loft_rings(name, rings, mat_, cap_start=cap_start, cap_end=cap_end)


def sculpted_wing(name, origin, side, span, sweep, rise, chord, mat_):
    """Broad, curved, swept-back faceted feathered angel wing reading clearly from all angles."""
    ox, oy, oz = origin
    sections = (
        (0.00, 0.00, 0.00, chord * 0.45, 0.14),
        (0.28, -sweep * 0.25, rise * 0.36, chord * 0.85, 0.18),
        (0.60, -sweep * 0.60, rise * 0.72, chord * 0.92, 0.15),
        (0.86, -sweep * 0.90, rise * 0.94, chord * 0.64, 0.11),
        (1.00, -sweep * 1.08, rise * 1.04, chord * 0.26, 0.06),
    )
    rings = []
    for t, dx, dz, ch, th in sections:
        x = ox + dx
        y = oy + side * (span * t)
        z = oz + dz
        # Leading feather edge angled forward/up, trailing feathers stepping down/back
        rings.append([
            (x + ch * 0.45, y + side * th * 0.4, z + ch * 0.22),
            (x + ch * 0.15, y - side * th * 0.8, z + ch * 0.30),
            (x - ch * 0.42, y - side * th * 0.9, z - ch * 0.05),
            (x - ch * 0.55, y - side * th * 0.2, z - ch * 0.36),
            (x + ch * 0.02, y + side * th * 0.9, z - ch * 0.12),
        ])
    return loft_rings(name, rings, mat_)


def pyramid(name, half, bottom, top, mat_, at=(0, 0)):
    return lathe(name, [(half * math.sqrt(2), bottom), (0, top)], mat_, 4, (at[0], at[1], 0), math.pi / 4)


def torus_ring(name, major_r, minor_r, mat_, major_seg=20, minor_seg=6, at=(0, 0, 0), axis="X"):
    """Closed torus ring centred at `at`, normal along `axis`."""
    bm = bmesh.new()
    rings = []
    for i in range(major_seg):
        a = i * TAU / major_seg
        cx, cy = major_r * math.cos(a), major_r * math.sin(a)
        rx, ry = math.cos(a), math.sin(a)
        ring = []
        for j in range(minor_seg):
            b = j * TAU / minor_seg
            dr = minor_r * math.cos(b)
            dz = minor_r * math.sin(b)
            ring.append(bm.verts.new((cx + dr * rx, cy + dr * ry, dz)))
        rings.append(ring)
    for i in range(major_seg):
        lo, hi = rings[i], rings[(i + 1) % major_seg]
        for j in range(minor_seg):
            jn = (j + 1) % minor_seg
            bm.faces.new((lo[j], hi[j], hi[jn], lo[jn]))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    if axis == "X":
        bm.transform(R(math.pi / 2, "Y"))
    elif axis == "Y":
        bm.transform(R(-math.pi / 2, "X"))
    bm.transform(T(*at))
    return from_bmesh(name, bm, mat_)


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


def column(x, y, z0, z1, stone, accent, radius=0.8, segments=12, notch=0.96):
    return [
        box("col_plinth", (radius * 2.5, radius * 2.5, 0.42), (x, y, z0), stone),
        lathe(
            "col_shaft",
            [(radius * 1.18, z0 + 0.42), (radius, z0 + 0.9), (radius * 0.88, z1 - 0.9)],
            stone,
            segments,
            (x, y, 0),
            notch=notch,
        ),
        lathe("col_capital", [(radius * 0.9, z1 - 0.95), (radius * 1.4, z1 - 0.28), (0, z1 - 0.28)], accent, segments, (x, y, 0)),
        box("col_abacus", (radius * 2.7, radius * 2.7, 0.32), (x, y, z1 - 0.30), stone),
    ]


def portico(ys, half, stone, accent):
    """Steps, fluted columns at X -1 with returns at X -5, entablature to z 14, and sculpted pediment to z 18."""
    for i in range(3):
        box("step", (10.2 - i * 1.2, 2 * half + 2 - i * 0.6, 0.54), (-2.1 - i * 0.4, 0, i * 0.5), accent if i == 0 else stone)
    for y in ys:
        column(-1, y, 1.52, 12.72, stone, accent)
    for y in (ys[0], ys[-1]):
        column(-5, y, 1.52, 12.72, stone, accent)
    # Strictly staggered X/Z planes (>= 0.14m separation, zero coplanar z-fighting)
    box("entablature", (7.2, 2 * half, 1.10), (-3.2, 0, 12.68), stone)
    box("frieze", (7.48, 2 * half + 0.24, 0.42), (-3.2, 0, 13.15), accent)
    box("cornice", (7.90, 2 * half + 0.72, 0.45), (-3.2, 0, 13.57), accent)
    slab("pediment", triangle(half + 0.3, 14.04, 18.0), 7.25, stone, (-6.85, 0, 0))
    slab("tympanum", triangle(half - 1.5, 14.32, 16.95), 0.14, accent, (0.44, 0, 0))
    # Crisp geometric 3D pediment motif (central shield medallion + flanking laurel bars)
    cylinder("tympanum_boss", 0.72, 0.16, (0.58, 0, 15.25), stone, segments=10, axis="X")
    cylinder("tympanum_core", 0.42, 0.14, (0.72, 0, 15.25), accent, segments=10, axis="X")
    for s in (-1, 1):
        beam("tympanum_wing", (0.62, s * 0.95, 15.10), (0.62, s * min(4.2, half * 0.42), 14.70), (0.34, 0.14), stone, up=(1, 0, 0))
        beam("raking", (0.64, s * (half + 0.42), 14.00), (0.64, 0, 18.25), (0.56, 0.44), accent, up=(1, 0, 0))


def lion(x0, z0, body, mane):
    """Sculpted faceted Landseer-style reclining Trafalgar lion facing +X on plinth z=z0."""
    torso_spine = (
        ((x0 + 0.35, 0.0, z0 + 0.72), 0.78, 0.68, 0.58, 0.25, 1.0),
        ((x0 + 1.05, 0.0, z0 + 1.02), 1.24, 1.08, 0.92, 0.20, 1.0),
        ((x0 + 1.95, 0.0, z0 + 0.96), 1.08, 0.96, 0.85, 0.25, 1.0),
        ((x0 + 2.95, 0.0, z0 + 0.94), 0.92, 0.88, 0.80, 0.28, 1.0),
        ((x0 + 3.90, 0.0, z0 + 1.24), 1.14, 1.12, 0.95, 0.15, 1.0),
        ((x0 + 4.72, 0.0, z0 + 1.68), 1.22, 1.26, 1.05, 0.10, 1.0),
        ((x0 + 5.18, 0.0, z0 + 2.28), 0.92, 0.96, 0.88, 0.0, 1.0),
        ((x0 + 5.55, 0.0, z0 + 2.72), 0.68, 0.72, 0.68, 0.0, 1.0),
    )
    mane_spine = (
        ((x0 + 3.50, 0.0, z0 + 1.36), 1.18, 1.06, 0.78, 0.15, 0.88),
        ((x0 + 4.22, 0.0, z0 + 1.72), 1.38, 1.28, 0.96, 0.08, 0.86),
        ((x0 + 4.78, 0.0, z0 + 2.22), 1.42, 1.38, 1.12, 0.0, 0.85),
        ((x0 + 5.20, 0.0, z0 + 2.78), 1.30, 1.34, 1.12, 0.0, 0.86),
        ((x0 + 5.44, 0.0, z0 + 3.22), 1.04, 1.08, 0.94, 0.0, 0.90),
        ((x0 + 5.62, 0.0, z0 + 3.54), 0.74, 0.72, 0.64, 0.0, 0.94),
    )
    head_spine = (
        ((x0 + 5.25, 0.0, z0 + 2.86), 0.68, 0.76, 0.68, 0.0, 1.0),
        ((x0 + 5.74, 0.0, z0 + 2.94), 0.74, 0.76, 0.68, 0.0, 1.0),
        ((x0 + 6.32, 0.0, z0 + 2.76), 0.62, 0.58, 0.52, 0.0, 1.0),
        ((x0 + 6.90, 0.0, z0 + 2.52), 0.50, 0.40, 0.36, 0.05, 1.0),
        ((x0 + 7.26, 0.0, z0 + 2.40), 0.36, 0.28, 0.24, 0.12, 1.0),
    )
    parts = [
        loft_spine("lion_torso", torso_spine, body, segs=10),
        loft_spine("lion_mane", mane_spine, mane, segs=12),
        loft_spine("lion_head", head_spine, body, segs=10),
        # Lower jaw & dark nose tip
        loft_spine(
            "lion_jaw",
            (
                ((x0 + 6.10, 0.0, z0 + 2.26), 0.46, 0.26, 0.22, 0.0, 1.0),
                ((x0 + 6.72, 0.0, z0 + 2.18), 0.38, 0.20, 0.18, 0.0, 1.0),
                ((x0 + 7.14, 0.0, z0 + 2.15), 0.28, 0.15, 0.14, 0.0, 1.0),
            ),
            body,
            segs=8,
        ),
        sphere("lion_nose", 0.22, (x0 + 7.26, 0, z0 + 2.54), mane, subdivisions=1, squash=0.72),
        # Tail wrapping from rump over left flank onto plinth
        loft_spine(
            "lion_tail",
            (
                ((x0 + 0.42, -0.35, z0 + 1.05), 0.18, 0.18),
                ((x0 + 0.15, -0.88, z0 + 0.68), 0.16, 0.16),
                ((x0 + 0.22, -1.32, z0 + 0.28), 0.15, 0.15),
                ((x0 + 0.95, -1.52, z0 + 0.06), 0.14, 0.14),
                ((x0 + 1.95, -1.56, z0 + 0.06), 0.14, 0.14),
                ((x0 + 2.55, -1.48, z0 + 0.10), 0.24, 0.20),
                ((x0 + 2.88, -1.44, z0 + 0.08), 0.08, 0.08),
            ),
            body,
            segs=8,
        ),
    ]
    for s in (-1, 1):
        parts += [
            # Alert feline ears peeking from mane
            loft_spine(
                "lion_ear",
                (
                    ((x0 + 5.65, s * 0.62, z0 + 3.45), 0.22, 0.20),
                    ((x0 + 5.56, s * 0.72, z0 + 3.74), 0.16, 0.14),
                    ((x0 + 5.52, s * 0.74, z0 + 3.92), 0.05, 0.05),
                ),
                mane,
                segs=6,
            ),
            # Cheek ruff locks framing face cleanly from behind jawline
            loft_spine(
                "lion_cheek_mane",
                (
                    ((x0 + 5.28, s * 0.82, z0 + 2.75), 0.36, 0.42),
                    ((x0 + 5.65, s * 0.72, z0 + 2.38), 0.32, 0.36),
                    ((x0 + 5.45, s * 0.64, z0 + 1.82), 0.26, 0.26),
                ),
                mane,
                segs=8,
            ),
            # Continuous sculpted foreleg + forearm + paw resting cleanly at z0 - 0.09
            loft_spine(
                "lion_foreleg",
                (
                    ((x0 + 4.35, s * 0.64, z0 + 1.55), 0.50, 0.54),
                    ((x0 + 4.82, s * 0.84, z0 + 0.82), 0.40, 0.42),
                    ((x0 + 5.35, s * 0.86, z0 + 0.22), 0.36, 0.32, 0.34, 0.28, 1.0),
                    ((x0 + 6.18, s * 0.86, z0 + 0.14), 0.34, 0.28, 0.32, 0.28, 1.0),
                    ((x0 + 6.82, s * 0.86, z0 + 0.12), 0.48, 0.32, 0.30, 0.32, 1.0),
                    ((x0 + 7.22, s * 0.86, z0 + 0.04), 0.44, 0.22, 0.22, 0.32, 1.0),
                ),
                body,
                segs=8,
            ),
            # Crouching muscular hind haunch, thigh, and hind paw tucked along flank
            loft_spine(
                "lion_hindleg",
                (
                    ((x0 + 0.98, s * 0.92, z0 + 1.04), 0.56, 0.66),
                    ((x0 + 1.52, s * 1.18, z0 + 0.56), 0.46, 0.52),
                    ((x0 + 2.25, s * 1.24, z0 + 0.16), 0.38, 0.30, 0.32, 0.28, 1.0),
                    ((x0 + 2.90, s * 1.22, z0 + 0.08), 0.40, 0.26, 0.26, 0.32, 1.0),
                ),
                body,
                segs=8,
            ),
        ]
    return parts


def sphinx(x0, z0, body, head):
    """Sculpted faceted Victorian bronze Embankment sphinx facing +X on plinth z=z0."""
    torso_spine = (
        ((x0 + 0.25, 0.0, z0 + 0.52), 0.54, 0.50, 0.46, 0.22, 1.0),
        ((x0 + 0.85, 0.0, z0 + 0.74), 0.82, 0.76, 0.68, 0.20, 1.0),
        ((x0 + 1.65, 0.0, z0 + 0.66), 0.68, 0.62, 0.58, 0.25, 1.0),
        ((x0 + 2.45, 0.0, z0 + 0.68), 0.64, 0.62, 0.58, 0.25, 1.0),
        ((x0 + 3.18, 0.0, z0 + 0.96), 0.76, 0.82, 0.74, 0.12, 1.0),
        ((x0 + 3.55, 0.0, z0 + 1.48), 0.58, 0.64, 0.58, 0.0, 1.0),
        ((x0 + 3.68, 0.0, z0 + 1.98), 0.46, 0.48, 0.44, 0.0, 1.0),
    )
    # Iconic flared Egyptian nemes headdress (narrow brow -> wide cheek wings -> tapered back)
    nemes_spine = (
        ((x0 + 3.06, 0.0, z0 + 1.62), 0.46, 0.48, 0.44, 0.15, 1.0),
        ((x0 + 3.35, 0.0, z0 + 2.15), 0.88, 0.66, 0.54, 0.25, 1.0),
        ((x0 + 3.65, 0.0, z0 + 2.40), 1.02, 0.56, 0.48, 0.30, 1.0),
        ((x0 + 3.92, 0.0, z0 + 2.50), 0.72, 0.42, 0.38, 0.25, 1.0),
        ((x0 + 4.10, 0.0, z0 + 2.48), 0.44, 0.32, 0.30, 0.20, 1.0),
    )
    face_spine = (
        ((x0 + 3.62, 0.0, z0 + 2.08), 0.44, 0.46),
        ((x0 + 3.92, 0.0, z0 + 2.16), 0.40, 0.44),
        ((x0 + 4.18, 0.0, z0 + 2.14), 0.30, 0.36),
        ((x0 + 4.30, 0.0, z0 + 2.10), 0.18, 0.22),
    )
    parts = [
        loft_spine("sphinx_torso", torso_spine, body, segs=10),
        loft_spine("sphinx_nemes", nemes_spine, head, segs=8),
        loft_spine("sphinx_face", face_spine, body, segs=8),
        # Brow band + uraeus cobra crest + tapered royal pharaoh beard
        box("sphinx_uraeus", (0.24, 0.16, 0.32), (x0 + 4.14, 0, z0 + 2.42), head, taper=0.65),
        loft_spine(
            "sphinx_beard",
            (
                ((x0 + 4.14, 0.0, z0 + 1.88), 0.14, 0.14),
                ((x0 + 4.24, 0.0, z0 + 1.66), 0.11, 0.11),
                ((x0 + 4.30, 0.0, z0 + 1.44), 0.13, 0.13),
            ),
            head,
            segs=6,
        ),
        loft_spine(
            "sphinx_tail",
            (
                ((x0 + 0.30, -0.25, z0 + 0.72), 0.12, 0.12),
                ((x0 + 0.12, -0.62, z0 + 0.45), 0.11, 0.11),
                ((x0 + 0.24, -0.88, z0 + 0.04), 0.10, 0.10),
                ((x0 + 1.15, -0.96, z0 + 0.01), 0.10, 0.10),
                ((x0 + 1.80, -0.92, z0 + 0.02), 0.14, 0.12),
            ),
            body,
            segs=6,
        ),
    ]
    for s in (-1, 1):
        parts += [
            # Tapered pleated nemes front lappets tucked flush against shoulders & chest
            loft_spine(
                "sphinx_lappet",
                (
                    ((x0 + 3.55, s * 0.58, z0 + 2.24), 0.24, 0.26),
                    ((x0 + 3.66, s * 0.48, z0 + 1.68), 0.20, 0.22),
                    ((x0 + 3.68, s * 0.40, z0 + 1.15), 0.14, 0.16),
                ),
                head,
                segs=6,
            ),
            # Extended lioness forelegs + paws
            loft_spine(
                "sphinx_foreleg",
                (
                    ((x0 + 3.20, s * 0.52, z0 + 0.92), 0.32, 0.36),
                    ((x0 + 3.55, s * 0.50, z0 + 0.26), 0.26, 0.26, 0.28, 0.28, 1.0),
                    ((x0 + 4.30, s * 0.48, z0 + 0.08), 0.24, 0.22, 0.24, 0.28, 1.0),
                    ((x0 + 4.88, s * 0.48, z0 + 0.04), 0.32, 0.20, 0.20, 0.30, 1.0),
                ),
                body,
                segs=8,
            ),
            # Tucked hind haunches
            loft_spine(
                "sphinx_hindleg",
                (
                    ((x0 + 0.85, s * 0.72, z0 + 0.70), 0.38, 0.46),
                    ((x0 + 1.35, s * 0.84, z0 + 0.26), 0.32, 0.36),
                    ((x0 + 1.95, s * 0.84, z0 + 0.06), 0.24, 0.20, 0.22, 0.30, 1.0),
                ),
                body,
                segs=6,
            ),
        ]
    return parts


def chamfered(half, cut):
    corner = [(half, -half + cut), (half, half - cut), (half - cut, half), (-half + cut, half)]
    return corner + [(-x, -y) for x, y in corner]


def elizabeth_tower():
    sand, cream, slate, gold, glass, ink = (mat(k) for k in ("sand", "cream", "slate", "gold", "glass_lancet", "ink"))
    blue = mat("prussian_blue", 0.55)
    face = material("clock_face", "#FFF6DC", 0.6, emission="#FFE9A8", strength=1.5)

    # Stepped base & 5-bay Perpendicular Gothic shaft (strict >= 0.12m separation everywhere)
    box("plinth_foot", (16.0, 16.0, 1.0), (0, 0, 0), cream)
    box("plinth", (15.2, 15.2, 2.0), (0, 0, 0.85), sand)
    box("shaft", (13.4, 13.4, 48.2), (0, 0, 2.65), sand)
    for z in (3.15, 10.2, 17.5, 24.8, 32.8, 40.8, 48.2):
        box("course", (14.9, 14.9, 0.55), (0, 0, z), cream)
    for sx in (-1, 1):
        for sy in (-1, 1):
            box("buttress_lower", (1.35, 1.35, 15.0), (sx * 6.55, sy * 6.55, 2.9), sand)
            box("buttress_cap", (1.42, 1.42, 0.85), (sx * 6.55, sy * 6.55, 17.85), cream, taper=0.72)
            box("buttress", (1.15, 1.15, 32.6), (sx * 6.55, sy * 6.55, 18.6), sand)

    def shaft_side(_):
        parts = [box("rib", (0.48, 0.50, 47.4), (6.74, y, 3.35), cream) for y in (-5.4, -3.2, -1.1, 1.1, 3.2, 5.4)]
        for y in (-4.3, -2.15, 0.0, 2.15, 4.3):
            parts.append(slab("base_lancet", arch(1.1, 4.2), 0.18, glass, (6.68, y, 3.95)))
        for z, h in ((11.2, 5.4), (18.4, 5.8), (25.7, 6.2), (33.7, 6.4), (41.6, 5.8)):
            for y in (-2.15, 0.0, 2.15):
                parts.append(slab("window", arch(1.05, h), 0.18, glass, (6.68, y, z)))
            for y in (-4.3, 4.3):
                parts.append(slab("blind_panel", arch(0.95, h - 0.6), 0.14, cream, (6.68, y, z + 0.3)))
        return parts

    around(shaft_side)

    # Corbelled transition & ornate Gothic clock stage (z = 50.6..64.75)
    box("corbel", (15.4, 15.4, 1.55), (0, 0, 50.6), cream, taper=1.04)
    box("clock_stage", (16.2, 16.2, 12.1), (0, 0, 51.85), sand)
    box("clock_cornice", (17.2, 17.2, 1.1), (0, 0, 63.65), cream)

    def clock_side(_):
        parts = [
            box("frieze_backing", (0.40, 10.4, 1.00), (8.08, 0, 52.32), ink),
            box("frieze_trim", (0.44, 10.6, 0.24), (8.20, 0, 52.08), gold),
            box("frieze_top", (0.44, 10.6, 0.22), (8.20, 0, 53.30), gold),
            box("surround_outer", (0.22, 10.4, 10.0), (8.21, 0, 53.50), gold),
            uv_panel("clock_dial_sq", 9.6, 9.6, "bigben_clock", glow=True, at=(8.44, 0, 53.70), depth=0.12),
            *place(
                [lathe("bezel_outer", [(4.35, 0), (4.35, 0.24), (4.68, 0.24), (4.68, 0)], gold, 24, caps=False)],
                T(8.46, 0, 58.50) @ R(math.pi / 2, "Y"),
            ),
            cylinder("boss", 0.36, 0.50, (8.52, 0, 58.50), gold, segments=10, axis="X"),
        ]
        for y in (-4.4, -2.6, -0.9, 0.9, 2.6, 4.4):
            parts.append(cylinder("frieze_stud", 0.34, 0.16, (8.28, y, 52.82), gold, segments=4, axis="X"))
        # Prussian-blue spade hour hand & slender minute hand clearly proud ahead of dial
        for length, angle, width, x in ((2.15, math.radians(305), 0.42, 8.70), (3.15, math.radians(60), 0.28, 8.86)):
            tip = (x, length * math.sin(angle), 58.50 + length * math.cos(angle))
            tail = (x, -0.55 * math.sin(angle), 58.50 - 0.55 * math.cos(angle))
            parts.append(beam("hand", tail, tip, (width, 0.12), blue, up=(1, 0, 0)))
        return parts

    around(clock_side)

    for sx in (-1, 1):
        for sy in (-1, 1):
            at = (sx * 8.1, sy * 8.1, 0)
            lathe("turret", [(0.95, 52.2), (0.95, 68.3)], sand, 8, at, phase=math.pi / 8)
            lathe("turret_band", [(1.12, 63.85), (1.12, 64.65)], cream, 8, at, phase=math.pi / 8)
            lathe("turret_cap", [(1.12, 68.1), (0, 72.4)], gold, 8, at, phase=math.pi / 8)

    # Belfry parapet & recessed pointed Gothic arcade (recessed overlap so no horizontal cap coplanarity)
    polygon_prism("belfry", chamfered(7.7, 1.5), 64.55, 8.65, sand)
    polygon_prism("belfry_parapet", chamfered(8.35, 1.6), 64.80, 1.10, cream)

    def belfry_side(_):
        parts = []
        for y in (-3.6, 0.0, 3.6):
            parts.append(slab("belfry_frame", arch(2.9, 6.2), 0.26, gold, (7.68, y, 65.95)))
            parts.append(slab("belfry_opening", arch(1.9, 5.2), 0.18, ink, (7.92, y, 66.25)))
            parts.append(beam("belfry_mullion", (8.26, y, 66.25), (8.26, y, 71.2), (0.32, 0.25), sand, up=(1, 0, 0)))
        for y in (-2.45, 2.45):
            parts.append(box("lucarne_lo", (1.6, 1.7, 2.1), (5.95, y, 74.6), cream))
            parts.append(slab("lucarne_lo_glass", rect(0.95, 1.4), 0.14, ink, (6.73, y, 74.9)))
            parts.append(slab("lucarne_lo_gable", triangle(1.0, 0, 1.3), 1.75, gold, (5.15, y, 76.7)))
        parts.append(box("lucarne_hi", (1.5, 1.8, 2.0), (4.1, 0, 81.2), cream))
        parts.append(slab("lucarne_hi_glass", rect(1.0, 1.3), 0.14, ink, (4.83, 0, 81.5)))
        parts.append(slab("lucarne_hi_gable", triangle(1.05, 0, 1.25), 1.65, gold, (3.35, 0, 83.2)))
        for y in (-3.2, 3.2):
            parts.append(lathe("spikelet", [(0.34, 73.9), (0, 77.2)], gold, 4, (7.6, y, 0)))
        return parts

    around(belfry_side)
    polygon_prism("belfry_band", chamfered(8.15, 1.6), 73.0, 0.90, gold)

    s2 = math.sqrt(2)
    roof_profile = [
        (7.25 * s2, 73.55),
        (5.9 * s2, 77.5),
        (4.85 * s2, 81.2),
        (3.45 * s2, 84.5),
        (2.15 * s2, 87.6),
        (1.25 * s2, 89.6),
    ]
    lathe("roof", roof_profile, slate, 4, phase=math.pi / 4)
    for sx in (-1, 1):
        for sy in (-1, 1):
            pts = [(sx * (r / s2 + 0.18), sy * (r / s2 + 0.18), z) for r, z in roof_profile]
            for a, b in zip(pts, pts[1:]):
                strut("roof_hip", a, b, 0.22, gold, segments=6)
    for sx in (-1, 1):
        for sy in (-1, 1):
            lathe("pinnacle", [(0.62, 73.95), (0.62, 78.2)], cream, 8, (sx * 6.8, sy * 6.8, 0))
            lathe("pinnacle_cap", [(0.78, 78.0), (0, 82.8)], gold, 8, (sx * 6.8, sy * 6.8, 0))

    box("lantern_base", (2.8, 2.8, 0.65), (0, 0, 89.3), gold)
    cylinder("ayrton_glow", 0.78, 2.35, (0, 0, 89.85), face, segments=8)
    for sx in (-1, 1):
        for sy in (-1, 1):
            beam("lantern_post", (sx * 1.15, sy * 1.15, 89.85), (sx * 1.15, sy * 1.15, 92.25), (0.28, 0.28), gold)
    box("lantern_cap", (2.7, 2.7, 0.45), (0, 0, 92.1), gold)
    lathe("spire", [(1.2, 92.45), (0.55, 94.2), (0, 95.6)], gold, 8)
    sphere("spire_orb", 0.42, (0, 0, 95.35), gold)
    beam("finial", (0, 0, 95.5), (0, 0, 96.4), (0.2, 0.2), gold)


def london_eye():
    white, deck = mat("white", 0.45), mat("deck")
    glass = mat("eye_glass", 0.18)
    radius, inner, nodes = 60.0, 56.0, 32

    def rim(r, k, x, n):
        a = k * TAU / n
        return (x, r * math.sin(a), r * math.cos(a))

    wheel = []
    for x in (-1.45, 1.45):
        wheel.append(torus_ring("rim", radius, 0.92, white, major_seg=48, minor_seg=6, at=(x, 0, 0), axis="X"))
    wheel.append(torus_ring("rim_inner", inner, 0.68, white, major_seg=32, minor_seg=6, at=(0, 0, 0), axis="X"))
    for k in range(nodes):
        node = rim(inner, k, 0, nodes)
        next_node = rim(inner, (k + 1) % nodes, 0, nodes)
        for sx in (-1, 1):
            wheel.append(strut("rim_brace", (sx * 0.22, node[1], node[2]), rim(radius, k, sx * 1.45, nodes), 0.42, white, segments=6))
            wheel.append(strut("rim_diag", (sx * 0.16, next_node[1], next_node[2]), rim(radius - 0.85, k, sx * 1.15, nodes), 0.22, white, segments=7))
        hx = 4.1 if k % 2 else -4.1
        wheel.append(strut("spoke_fwd", rim(7.5, (k + 2) % nodes, hx, nodes), (0.28, node[1], node[2]), 0.26, white, segments=6))
        wheel.append(strut("spoke_back", rim(7.5, (k - 2) % nodes, -hx, nodes), (-0.28, node[1], node[2]), 0.24, white, segments=6))
    wheel += place(
        [
            lathe("hub", [(4.4, -5.2), (6.5, -3.5), (6.5, 3.5), (4.4, 5.2)], white, 14),
            lathe("hub_flange", [(8.5, -4.7), (8.5, -3.7)], white, 16),
            lathe("hub_flange", [(8.5, 3.7), (8.5, 4.7)], white, 16),
        ],
        R(math.pi / 2, "Y"),
    )
    wheel_obj = join("eye_wheel", wheel)
    wheel_obj.location = (0, 0, 69)

    frame = place(
        [lathe("axle", [(1.7, -9.8), (1.7, 3.2), (0.95, 4.0)], white, 12), box("spindle", (3.6, 5.2, 5.2), (-9.6, 0, -2.6), white)],
        T(0, 0, 69) @ R(math.pi / 2, "Y"),
    )
    legs = {}
    for s in (-1, 1):
        top, foot = Vector((-9.5, s * 2.2, 68.5)), Vector((-24, s * 18, 1.2))
        legs[s] = (foot, top)
        frame.append(strut("leg", foot, top, 1.55, white, top_radius=0.95, segments=8))
        frame.append(box("footing", (4.2, 4.2, 1.6), (-24, s * 18, 0), deck))
    for t in (0.3, 0.62):
        a = legs[-1][0].lerp(legs[-1][1], t)
        b = legs[1][0].lerp(legs[1][1], t)
        frame.append(beam("leg_tie", a, b, (0.85, 0.85), white))
    frame.append(beam("leg_x_a", legs[-1][0].lerp(legs[-1][1], 0.3), legs[1][0].lerp(legs[1][1], 0.62), (0.65, 0.65), white))
    frame.append(beam("leg_x_b", legs[1][0].lerp(legs[1][1], 0.3), legs[-1][0].lerp(legs[-1][1], 0.62), (0.65, 0.65), white))

    for s in (-1, 1):
        frame.append(box("anchor_block", (7.5, 5.0, 3.6), (-44.5, s * 13.5, 0), deck, taper=0.82))
        for k, dy in enumerate((-1.4, 0.0, 1.4)):
            top_pt = Vector((-10.0, s * (1.8 + k * 0.45), 68.2))
            bot_pt = Vector((-43.5, s * (13.5 + dy), 3.0))
            frame.append(beam(f"backstay_{s}_{k}", top_pt, bot_pt, (0.55, 0.55), white))

    # Boarding pier with strictly staggered heights (no platform vs platform_apron cap coplanarity)
    frame += [
        box("platform", (13, 30, 1.0), (2.2, 0, 0), deck),
        box("platform_apron", (4.5, 22, 0.72), (9.5, 0, 0.14), deck, taper=0.92),
        box("platform_edge", (0.35, 30, 0.95), (8.35, 0, 0.92), white),
        box("platform_canopy", (5.5, 22, 0.45), (5.5, 0, 3.80), white),
        box("platform_glass", (3.8, 18, 2.95), (5.0, 0, 0.92), glass),
    ]
    for y in (-10, 0, 10):
        frame.append(box("canopy_post", (0.45, 0.45, 2.95), (7.8, y, 0.92), white))
    join("eye_frame", frame)

    capsule = place(
        [
            lathe("pod_glass", [(1.25, -3.1), (1.82, -1.7), (1.92, 0), (1.82, 1.7), (1.25, 3.1)], glass, 12),
            lathe("pod_end", [(1.32, 2.95), (0.85, 3.65), (0, 4.05)], white, 12),
            lathe("pod_end", [(0, -4.05), (0.85, -3.65), (1.32, -2.95)], white, 12),
        ],
        R(math.pi / 2, "Y"),
    )
    capsule += [
        torus_ring("pod_ring_pos", 2.08, 0.24, white, 16, 6, at=(2.65, 0, 0), axis="X"),
        torus_ring("pod_ring_neg", 2.08, 0.24, white, 16, 6, at=(-2.65, 0, 0), axis="X"),
        torus_ring("pod_rib_mid", 1.98, 0.14, white, 16, 5, at=(0, 0, 0), axis="X"),
        box("pod_keel", (6.04, 1.6, 0.45), (0, 0, -2.15), white),
        strut("pod_yoke_pos", (2.65, 0, -2.08), (1.45, 0, -2.5), 0.20, white, segments=7),
        strut("pod_yoke_neg", (-2.65, 0, -2.08), (-1.45, 0, -2.5), 0.20, white, segments=7),
    ]
    join("eye_capsule", capsule)


def nelsons_column():
    granite, pale = mat("granite"), mat("pale_granite")
    bronze, dark = mat("bronze", 0.52), mat("dark_bronze", 0.58)
    for size, z in ((29, 0), (27, 0.4), (25, 0.8)):
        box("step", (size, size, 0.55), (0, 0, z), granite)
    box("pedestal_base", (10.8, 10.8, 1.85), (0, 0, 1.05), granite)
    box("pedestal", (9.0, 9.0, 8.4), (0, 0, 2.6), pale)
    box("pedestal_cornice", (10.4, 10.4, 1.35), (0, 0, 10.75), granite)

    # 4 cardinal bronze battle relief plaques (molded dark bronze frame + geometric 3D medallion & relief bars)
    def relief_side(_):
        parts = [
            box("relief_frame", (0.28, 6.4, 3.25), (4.60, 0, 7.15), dark),
            box("relief_tablet", (0.20, 5.7, 2.55), (4.78, 0, 7.50), bronze),
            cylinder("relief_medallion", 0.85, 0.14, (4.94, 0, 8.78), dark, segments=12, axis="X"),
            cylinder("relief_boss", 0.45, 0.14, (5.06, 0, 8.78), bronze, segments=10, axis="X"),
        ]
        for z in (7.85, 8.45, 9.05, 9.55):
            parts.append(box("relief_bar", (0.12, 4.8, 0.18), (4.92, 0, z), dark))
        return parts

    around(relief_side)

    def lion_corner(_):
        parts = [
            box("lion_plinth", (8.2, 4.4, 2.45), (10.2, 0, 0.92), granite),
            box("lion_plinth_cap", (8.5, 4.7, 0.45), (10.2, 0, 3.15), pale),
        ]
        return parts + lion(7.0, 3.60, dark, bronze)

    around(lion_corner, phase=math.pi / 4)

    box("column_plinth", (5.2, 5.2, 1.05), (0, 0, 11.9), pale)
    lathe("column_base", [(2.2, 12.85), (2.2, 13.4), (1.82, 14.05), (0, 14.05)], pale, 16)
    lathe("column_shaft", [(1.72, 13.95), (1.46, 45.25)], pale, 32, notch=0.95)
    lathe("capital", [(1.42, 45.05), (1.68, 45.8), (2.45, 47.45), (0, 47.45)], bronze, 16)
    for k in range(8):
        a = k * TAU / 8 + math.pi / 8
        c, s = math.cos(a), math.sin(a)
        strut(f"acanthus_lo_{k}", (1.72 * c, 1.72 * s, 45.25), (2.32 * c, 2.32 * s, 46.25), 0.26, dark, top_radius=0.18, segments=6)
        strut(f"acanthus_hi_{k}", (1.88 * c, 1.88 * s, 46.15), (2.56 * c, 2.56 * s, 47.20), 0.28, bronze, top_radius=0.20, segments=6)
    for sx in (-1, 1):
        for sy in (-1, 1):
            box("volute", (0.95, 0.95, 0.95), (sx * 1.95, sy * 1.95, 46.30), bronze, rotate_z=math.pi / 4)
    box("abacus", (4.7, 4.7, 0.78), (0, 0, 47.35), bronze)

    lathe("statue_drum", [(1.15, 48.05), (1.15, 49.45)], pale, 12)
    statue_parts = [
        lathe("statue_rope", [(0.65, 49.40), (0.55, 50.25), (0, 50.25)], pale, 8, (-0.35, -0.55, 0)),
        box("legs", (0.72, 0.95, 1.15), (0, 0, 49.25), pale, taper=0.9),
        box("coat", (1.15, 1.25, 1.45), (0, 0, 50.20), pale, taper=0.78),
        box("cloak", (0.65, 1.25, 1.35), (-0.42, 0, 49.70), pale, taper=0.8),
        box("head", (0.58, 0.58, 0.55), (0, 0, 51.55), pale),
        box("hat", (0.65, 1.55, 0.38), (0, 0, 51.92), pale, taper=0.5),
        beam("sword", (0.22, 0.72, 51.05), (0.48, 0.88, 49.45), (0.2, 0.2), pale),
    ]
    place(statue_parts, R(math.pi / 2, "Z"))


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

    lathe(
        "finial",
        [(0.44, 4.98), (0.3, 5.45), (0.48, 5.78), (0.24, 6.08), (0, 6.08)],
        dark_bronze,
        8,
    )

    for k in range(12):
        a = k * TAU / 12 + math.pi / 12
        water_tube(f"upper_jet_{k}", parabolic_pts(a, 1.75, 5.05, 2.48, 2.76, 0.55, steps=10), 0.06, 0.10, spray, segs=8)
    water_disc("upper_splash_ring", 2.65, 2.82, spray, segs=24, r_inner=2.25)

    for k in range(12):
        a = k * TAU / 12
        water_tube(f"lower_jet_{k}", parabolic_pts(a, 3.05, 2.9, 3.9, 0.28, 0.45, steps=10), 0.055, 0.095, spray, segs=8)

    plume_pts = [(0.0, 0.0, 5.95 + (8.25 - 5.95) * (i / 8)) for i in range(9)]
    water_tube("plume", plume_pts, 0.28, 0.14, spray, segs=12)
    for k in range(8):
        a = k * TAU / 8 + math.pi / 8
        water_tube(f"crown_jet_{k}", parabolic_pts(a, 0.14, 6.12, 1.25, 5.02, 1.28, steps=10), 0.06, 0.11, spray, segs=8)
    water_disc("top_splash_ring", 1.42, 5.08, spray, segs=20, r_inner=1.05)


def abbey_west_front():
    stone, sand, slate = mat("portland"), mat("pale_granite"), mat("slate")
    glass, lead, gold = mat("glass_lancet"), mat("ink"), mat("gold")
    for s in (-1, 1):
        cy = s * 11
        box("tower", (10, 10, 58), (-5, cy, 0), stone)
        for z in (20, 32, 44):
            box("band", (10.5, 10.5, 0.65), (-5, cy, z), sand)
        box("parapet", (10.8, 10.8, 1.65), (-5, cy, 57.5), sand)
        for dx in (-1, 1):
            for dy in (-1, 1):
                px, py = -5 + dx * 4.9, cy + dy * 4.9
                # Non-overlapping stepped buttress tiers inside bounds [-12.0..0.95, +-16.95]
                box("buttress_lo", (2.00, 2.00, 20.1), (px, py, 0.0), stone)
                box("buttress_lo_cap", (2.04, 2.04, 0.9), (px, py, 20.1), sand, taper=0.7)
                box("buttress_mid", (1.80, 1.80, 13.8), (px, py, 20.5), stone)
                box("buttress_mid_cap", (1.90, 1.90, 0.8), (px, py, 34.1), sand, taper=0.7)
                box("buttress", (1.56, 1.56, 23.6), (px, py, 34.5), stone)
                lathe("pinnacle", [(0.85, 59.0), (0.85, 63.2)], stone, 8, (px, py, 0))
                lathe("pinnacle_cap", [(1.05, 63.05), (0, 67.4)], slate, 8, (px, py, 0))
                lathe("pinnacle_tip", [(0.24, 67.0), (0, 68)], gold, 4, (px, py, 0))

        def tower_side(_, cy=cy):
            parts = [
                slab("belfry_frame", arch(6.2, 12.6, 2), 0.16, sand, (-0.04, cy, 45.0)),
                slab("louvre_dark", arch(5.0, 11.2, 2), 0.14, lead, (0.14, cy, 45.6)),
                beam("belfry_mullion", (0.46, cy, 45.6), (0.46, cy, 56.5), (0.28, 0.24), stone, up=(1, 0, 0)),
                slab("belfry_pediment", triangle(3.1, 0, 1.6), 0.28, sand, (0.30, cy, 56.85)),
            ]
            for y in (-1.25, 1.25):
                parts.append(beam("belfry_submullion", (0.44, cy + y, 45.6), (0.44, cy + y, 54.8), (0.20, 0.18), sand, up=(1, 0, 0)))
            parts.append(slab("lancet_frame", arch(2.6, 9.2), 0.16, sand, (-0.04, cy, 33.4)))
            parts.append(slab("lancet", arch(1.8, 8.2), 0.14, glass, (0.13, cy, 33.7)))
            parts.append(slab("hawksmoor_gable", triangle(1.6, 0, 1.1), 0.16, sand, (0.18, cy, 42.45)))
            parts += [slab("lancet", arch(1.4, 6.4), 0.20, glass, (-0.04, cy + y, 21.8)) for y in (-1.65, 1.65)]
            parts += [slab("lancet_lo", arch(1.2, 6.5), 0.20, glass, (-0.04, cy + y, 4.0)) for y in (-1.65, 1.65)]
            # Hawksmoor west clock oculus disc cleanly proud of lancet (0.27)
            parts.append(uv_disc("tower_oculus", 1.15, "georgian_clock", glow=False, segments=16, at=(0.30, cy, 37.8), depth=0.12))
            for y in (-3.3, -1.1, 1.1, 3.3):
                parts.append(box("merlon", (0.9, 1.15, 0.95), (-0.45, cy + y, 59.05), sand))
            return parts

        around(tower_side, center=(-5, cy))

    # Central nave bay, gable & pitched lead roof (inside bounds [-12.0, -16.95]..[0.95, 16.95])
    box("nave", (11.9, 12, 24.18), (-6.05, 0, 0.0), stone)
    slab("gable", triangle(6.2, 24.20, 32.6), 1.17, stone, (-1.15, 0, 0))
    slab("roof", triangle(6.4, 24.55, 32.0), 10.65, slate, (-11.75, 0, 0))
    for s in (-1, 1):
        beam("coping", (0.36, s * 6.4, 24.45), (0.36, s * 0.28, 32.45), (0.48, 0.48), sand, up=(1, 0, 0))
    box("gable_apex", (0.66, 0.72, 0.72), (0.38, 0, 32.15), sand)
    lathe("gable_cross", [(0.32, 32.8), (0.32, 34.4)], gold, 4, phase=math.pi / 4)
    box("gable_cross_arm", (0.32, 1.4, 0.36), (0, 0, 33.4), gold)
    for z in (8.55, 11.05, 23.95):
        box("nave_band", (0.48, 12.2, 0.46), (0.02, 0, z), sand)

    # Sculpted martyr-statue Gothic niche gallery above the West Door (3D sandstone figures in pointed niches)
    for y in (-4.8, -3.6, -2.4, -1.2, 1.2, 2.4, 3.6, 4.8):
        slab("martyr_niche", arch(0.85, 1.75, 1), 0.16, lead, (-0.02, y, 9.10))
        box("martyr_figure", (0.16, 0.36, 1.15), (0.12, y, 9.16), sand, taper=0.72)
        sphere("martyr_head", 0.15, (0.20, y, 10.42), sand, subdivisions=1)
    for y in (-5.4, -4.2, -3.0, -1.8, -0.6, 0.6, 1.8, 3.0, 4.2, 5.4):
        beam("martyr_pier", (0.16, y, 9.02), (0.16, y, 10.95), (0.20, 0.18), sand, up=(1, 0, 0))
    box("martyr_divider", (0.34, 0.42, 1.95), (0.04, 0, 9.08), sand)

    # Monumental 5-light stained-glass Great West Window behind proud 3D Perpendicular mullions
    slab("window_frame", arch(8.8, 13.0, 2), 0.18, sand, (-0.02, 0, 11.5))
    slab("west_window", arch(7.5, 11.8, 2), 0.16, glass, (0.16, 0, 11.95))
    for y in (-2.4, -1.2, 0.0, 1.2, 2.4):
        drop = 2.6 if abs(y) > 2 else (1.1 if abs(y) > 0.5 else 0.35)
        beam("mullion", (0.48, y, 11.95), (0.48, y, 11.95 + 11.8 - drop), (0.14, 0.14), sand, up=(1, 0, 0))
    for z in (14.6, 17.5, 20.2):
        beam("transom", (0.36, -3.5, z), (0.36, 3.5, z), (0.14, 0.14), sand, up=(1, 0, 0))

    # Deeply recessed triple-order West Door + proud gablet hood (all x <= 0.85)
    slab("door_outer", arch(6.4, 8.6, 2), 0.22, sand, (-0.02, 0, 0.0))
    slab("door_mid", arch(5.1, 7.7, 2), 0.22, stone, (0.16, 0, 0.0))
    slab("door", arch(3.8, 6.8, 2), 0.22, lead, (0.34, 0, 0.0))
    slab("door_hood", triangle(3.4, 0, 3.1), 0.24, sand, (0.58, 0, 5.95))


def gallery_portico():
    stone, accent, lead, glass, gold = mat("portland"), mat("pale_granite"), mat("lead", 0.6), mat("glass_sash"), mat("gold")
    arched_glass = mat("glass_arched")
    portico([-13 + k * 26 / 7 for k in range(8)], 14, stone, accent)
    # Rooftop acroterion crest atop central pediment
    box("ped_crest_base", (0.8, 1.8, 0.7), (0.2, 0, 18.0), accent)
    sphere("ped_crest_orb", 0.45, (0.2, 0, 18.95), gold, subdivisions=1)

    # Flanking wing facades cleanly stepped behind portico (zero step x=-8.0 or cupola_base coplanarity)
    box("facade", (4.2, 44, 15.1), (-8.3, 0, 0.12), stone)
    box("facade_cornice", (4.6, 45.2, 0.65), (-8.3, 0, 15.12), accent)
    box("balustrade", (2.0, 44, 0.9), (-7.2, 0, 15.72), stone)
    for y in (-21.4, -18.5, -14.8, 14.8, 18.5, 21.4):
        box("pilaster", (0.65, 0.9, 14.9), (-5.75, y, 0.16), accent)
        lathe("roof_urn", [(0.25, 16.58), (0.42, 17.15), (0.22, 17.8), (0, 18.1)], accent, 6, (-6.2, y, 0))
    for s in (-1, 1):
        for y in (16.4, 19.6):
            for z in (3.0, 9.0):
                slab("window", rect(1.4, 3.2), 0.18, glass, (-6.18, s * y, z))
                box("window_cap", (0.35, 2.0, 0.35), (-5.98, s * y, z + 3.3), accent)
    for y in (-4.5, 0, 4.5):
        slab("door", rect(2.0, 4.6), 0.18, glass, (-6.18, y, 1.5))
        box("door_cap", (0.35, 2.6, 0.4), (-5.98, y, 6.3), accent)
        slab("window", rect(1.5, 3.0), 0.18, glass, (-6.18, y, 8.0))

    # Central dome block, drum, lead dome & lantern
    box("dome_block", (14, 16, 15.6), (-15.4, 0, 0.25), stone)
    box("dome_block_cornice", (14.4, 16.4, 0.6), (-15.4, 0, 15.50), accent)
    cx = -16
    lathe("drum_base", [(6.45, 16.05), (6.45, 16.85)], accent, 16, (cx, 0, 0), math.pi / 16)
    lathe("drum", [(6.0, 16.8), (6.0, 21.7)], stone, 16, (cx, 0, 0), math.pi / 16)
    lathe("drum_cornice", [(6.5, 21.6), (6.5, 22.25)], accent, 16, (cx, 0, 0), math.pi / 16)
    around(lambda _: [box("drum_pilaster", (0.5, 0.7, 5.1), (cx + 6.0, 0, 16.70), accent)], 8, (cx, 0))
    around(lambda _: [slab("drum_window", round_arch(1.5, 3.2), 0.2, arched_glass, (cx + 5.85, 0, 17.6))], 8, (cx, 0), math.pi / 8)
    profile = [(6.0, 22.2), (5.65, 24.6), (4.65, 26.8), (3.1, 28.6), (1.5, 29.7), (1.3, 30.0)]
    lathe("dome", profile, lead, 16, (cx, 0, 0), math.pi / 16)

    def rib(_):
        pts = [(cx + r * math.cos(math.pi / 16) + 0.16, 0, z) for r, z in profile]
        return [strut("dome_rib", a, b, 0.22, accent, segments=6) for a, b in zip(pts, pts[1:])]

    around(rib, 8, (cx, 0))
    lathe("lantern", [(1.3, 29.9), (1.3, 31.4), (1.6, 31.6), (1.6, 31.9), (0.6, 32.4), (0, 32.6)], stone, 8, (cx, 0, 0))
    around(lambda _: [slab("lantern_light", round_arch(0.6, 1.1, 1), 0.14, arched_glass, (cx + 1.18, 0, 30.1))], 4, (cx, 0), math.pi / 8)
    sphere("lantern_ball", 0.32, (cx, 0, 32.72), gold)

    for sy in (-1, 1):
        py = sy * 18.2
        px = -10.5
        box("cupola_base", (7.2, 7.2, 16.0), (px, py, 0.25), stone)
        box("cupola_base_cap", (7.9, 7.9, 0.6), (px, py, 15.85), accent)
        lathe("cupola_drum", [(2.8, 16.35), (2.8, 19.65)], stone, 8, (px, py, 0), math.pi / 8)
        lathe("cupola_cornice", [(3.15, 19.55), (3.15, 20.1)], accent, 8, (px, py, 0), math.pi / 8)
        around(lambda _, px=px, py=py: [slab("cupola_win", round_arch(0.9, 2.1), 0.16, arched_glass, (px + 2.55, py, 16.8))], 8, (px, py), math.pi / 8)
        lathe("cupola_dome", [(2.85, 20.0), (2.5, 21.6), (1.6, 22.8), (0.55, 23.5), (0.4, 24.4), (0, 24.8)], lead, 8, (px, py, 0), math.pi / 8)
        sphere("cupola_ball", 0.25, (px, py, 24.95), gold)


def st_martin_steeple():
    stone, accent, slate, gold = (mat(k) for k in ("portland", "sand", "slate", "gold"))
    glass, ink, bronze = mat("glass_arched"), mat("ink"), mat("bronze", 0.5)
    portico([-10 + k * 4 for k in range(6)], 11, stone, accent)

    # Unified Georgian pitched-roof nave spanning X = -49.1 .. -8.3
    box("nave", (40.8, 22.0, 15.35), (-28.7, 0, -1.5), stone)
    box("nave_cornice", (41.0, 23.0, 0.65), (-28.7, 0, 13.75), accent)
    slab("roof", triangle(11.3, 14.42, 18.45), 40.4, slate, (-48.9, 0, 0))
    # Roof parapet balustrade trim with Georgian urns
    for s in (-1, 1):
        box("nave_parapet", (40.2, 0.7, 0.75), (-28.7, s * 10.65, 14.32), stone)
        for x in (-10.0, -19.0, -28.0, -37.0, -46.0):
            lathe("nave_urn", [(0.22, 15.05), (0.36, 15.5), (0.18, 16.0), (0, 16.25)], accent, 6, (x, s * 10.65, 0))
    for s in (-1, 1):
        for x in (-10.0, -14.5, -19.0, -23.5, -28.0, -32.5, -37.0, -41.5, -46.0):
            place([box("nave_pilaster", (0.40, 0.8, 14.8), (11.12, -s * (x + 2.25), -0.8), accent)], R(s * math.pi / 2))
            for z, h in ((2.2, 4.4), (8.0, 4.6)):
                place([
                    slab("nave_gibbs_frame", round_arch(2.2, h + 0.5), 0.14, accent, (10.96, -s * x, z - 0.15)),
                    slab("nave_window", round_arch(1.55, h), 0.14, glass, (11.12, -s * x, z)),
                    box("nave_keystone", (0.22, 0.45, 0.6), (11.30, -s * x, z + h - 0.15), accent),
                ], R(s * math.pi / 2))

    # Classical tower stage (z = 13.9..34.0) with painted Georgian navy/gold clock dials
    tx = -9
    box("tower", (7.2, 7.2, 20.1), (tx, 0, 13.85), stone)
    box("tower_band", (7.8, 7.8, 0.65), (tx, 0, 26), accent)
    box("tower_cornice", (8.2, 8.2, 1.05), (tx, 0, 33), accent)

    def tower_side(_):
        return [
            slab("tower_frame", round_arch(2.7, 6.2), 0.16, accent, (tx + 3.55, 0, 18.4)),
            slab("tower_window", round_arch(1.85, 5.2), 0.16, glass, (tx + 3.70, 0, 18.8)),
            box("tower_keystone", (0.28, 0.5, 0.65), (tx + 3.82, 0, 24.1), accent),
            uv_disc("clock_face", 1.75, "georgian_clock", glow=False, segments=20, at=(tx + 3.74, 0, 29.8), depth=0.14),
            cylinder("clock_boss", 0.18, 0.24, (tx + 3.78, 0, 29.8), gold, segments=8, axis="X"),
            beam("hand", (tx + 3.92, 0, 29.6), (tx + 3.92, 0.2, 31.05), (0.16, 0.1), gold, up=(1, 0, 0)),
            beam("hand", (tx + 4.02, -0.1, 29.8), (tx + 4.02, -0.95, 29.4), (0.2, 0.1), gold, up=(1, 0, 0)),
        ]

    around(tower_side, center=(tx, 0))
    for sx in (-1, 1):
        for sy in (-1, 1):
            lathe("urn", [(0.25, 34.0), (0.48, 34.55), (0.3, 35.3), (0, 35.6)], stone, 6, (tx + sx * 3.5, sy * 3.5, 0))

    lathe("tier1_core", [(2.25, 33.9), (2.25, 40.0)], ink, 8, (tx, 0, 0), math.pi / 8)
    lathe("bell_1", [(0.8, 35.8), (0.48, 37.8), (0, 38.2)], bronze, 8, (tx, 0, 0))
    around(lambda _: [box("tier1_pier", (0.75, 0.75, 6.1), (tx + 2.85, 0, 33.95), stone)], 8, (tx, 0), math.pi / 8)
    lathe("tier1_cornice", [(3.45, 39.9), (3.45, 40.65)], accent, 8, (tx, 0, 0), math.pi / 8)

    lathe("tier2_core", [(1.65, 40.55), (1.65, 44.5)], ink, 8, (tx, 0, 0), math.pi / 8)
    lathe("bell_2", [(0.58, 41.8), (0.35, 43.3), (0, 43.6)], bronze, 8, (tx, 0, 0))
    around(lambda _: [box("tier2_pier", (0.58, 0.58, 3.95), (tx + 2.15, 0, 40.6), stone)], 8, (tx, 0), math.pi / 8)
    lathe("tier2_cornice", [(2.68, 44.4), (2.68, 45.05)], accent, 8, (tx, 0, 0), math.pi / 8)

    lathe("tier3", [(1.72, 44.95), (1.72, 47.4), (1.9, 47.65)], stone, 8, (tx, 0, 0), math.pi / 8)
    around(lambda _: [cylinder("tier3_oculus", 0.36, 0.16, (tx + 1.62, 0, 46.2), ink, segments=8, axis="X")], 8, (tx, 0))

    lathe("spire", [(1.38, 47.55), (0.22, 57.2), (0, 57.5)], stone, 8, (tx, 0, 0), math.pi / 8)
    lathe("spire_band", [(1.32, 49.4), (1.32, 49.8)], gold, 8, (tx, 0, 0), math.pi / 8)
    sphere("spire_ball", 0.32, (tx, 0, 57.45), gold)
    beam("vane", (tx, 0, 57.6), (tx, 0, 58.2), (0.12, 0.12), gold)


def cleopatras_needle():
    granite, pink = mat("granite"), mat("pink_granite")
    bronze, dark = mat("verdigris", 0.52), mat("dark_verdigris", 0.58)
    box("step", (6.2, 6.2, 0.65), (0, 0, 0), granite)
    box("step", (5.6, 5.6, 0.65), (0, 0, 0.55), granite)
    box("die", (4.6, 4.6, 2.5), (0, 0, 1.15), granite)
    box("cap", (5.0, 5.0, 0.45), (0, 0, 3.6), granite)

    # Tapered 4-sided Aswan pink granite obelisk shaft (clean geometric silhouette)
    box("shaft", (2.4, 2.4, 18.12), (0, 0, 3.90), pink, taper=0.667)
    pyramid("pyramidion", 0.8, 21.95, 25.0, pink)

    for sx in (-1, 1):
        for sy in (-1, 1):
            box("claw_foot", (0.75, 0.75, 0.55), (sx * 1.28, sy * 1.28, 4.05), bronze, rotate_z=math.pi / 4, taper=0.75)
            beam("claw_wing", (sx * 1.35, sy * 1.35, 4.25), (sx * 1.05, sy * 1.05, 5.25), (0.42, 0.32), dark)

    def face(_):
        return [
            box("plaque_frame", (0.16, 2.8, 1.55), (2.32, 0, 1.62), dark),
            box("plaque_tablet", (0.14, 2.4, 1.24), (2.46, 0, 1.78), bronze),
            cylinder("plaque_sun", 0.22, 0.12, (2.58, 0, 2.68), dark, segments=8, axis="X"),
            box("plaque_wings", (0.10, 1.35, 0.14), (2.56, 0, 2.62), dark),
            box("plaque_bar_hi", (0.10, 1.9, 0.12), (2.56, 0, 2.26), dark),
            box("plaque_bar_lo", (0.10, 1.9, 0.12), (2.56, 0, 1.98), dark),
        ]

    around(face)
    for s in (-1, 1):
        box("sphinx_plinth", (2.8, 5.8, 1.85), (0, s * 7, 0), granite)
        box("sphinx_plinth_cap", (3.1, 6.1, 0.35), (0, s * 7, 1.82), granite)
        place(sphinx(-2.4, 0, bronze, dark), T(0, s * 7, 2.18) @ R(-s * math.pi / 2))


def victoria_tower():
    sand, cream, glass, gold, slate, ink = (mat(k) for k in ("sand", "cream", "glass_lancet", "gold", "slate", "ink"))
    white = mat("white", 0.5)
    # Staggered thicknesses across plinth/body/band/transom/rib/Sovereign's Entrance (zero coplanar planes)
    box("plinth", (20.8, 20.8, 1.5), (0, 0, 0), cream)
    box("body", (20, 20, 86.9), (0, 0, 1.35), sand)
    for z in (18, 42, 66):
        box("band", (21.0, 21.0, 0.7), (0, 0, z), cream)
    for z in (30.5, 54.5, 78.5):
        box("transom", (20.5, 20.5, 0.5), (0, 0, z), cream)
    box("parapet", (21.2, 21.2, 2.2), (0, 0, 88.1), cream)
    box("roof_iron", (17.2, 17.2, 8.5), (0, 0, 89.6), slate, taper=0.28)

    def side(i):
        parts = [box("rib", (0.50, 0.58, 66.2), (10.08, y, 18.7), cream) for y in (-7.5, -2.5, 2.5, 7.5)]
        for z in (19.5, 43.5, 67.5):
            parts += [slab("window", arch(2.6, 20.0), 0.14, glass, (9.95, y, z)) for y in (-5, 0, 5)]
        parts += [
            box("parapet_frieze_trim", (0.34, 16.4, 0.24), (10.14, 0, 85.45), cream),
            box("parapet_frieze_band", (0.36, 16.0, 1.15), (10.04, 0, 85.68), gold),
        ]
        for y in (-6.5, -4.0, -1.5, 1.5, 4.0, 6.5):
            parts.append(cylinder("parapet_boss", 0.36, 0.18, (10.20, y, 86.25), cream, segments=4, axis="X"))
        if i == 2:
            parts += [
                slab("sov_frame_outer", arch(12.8, 17.0, 2), 0.48, cream, (10.00, 0, 0.0)),
                slab("sov_frame_inner", arch(10.6, 15.2, 2), 0.22, sand, (10.42, 0, 0.0)),
                slab("sov_recess", arch(8.6, 13.6, 2), 0.22, ink, (10.58, 0, 0.0)),
                slab("sov_gable", triangle(6.4, 0, 5.2), 0.48, cream, (10.42, 0, 14.2)),
            ]
        else:
            parts += [slab("window", arch(3.0, 9.0), 0.14, glass, (9.95, y, 5)) for y in (-4.5, 4.5)]
        parts += [box("merlon", (1.0, 1.4, 1.0), (10.0, y, 90.25), cream) for y in (-6, -2, 2, 6)]
        for y in (-4, 4):
            parts.append(lathe("pinnacle", [(0.55, 89.95), (0.55, 92.6)], sand, 6, (10.1, y, 0)))
            parts.append(lathe("pinnacle_cap", [(0.72, 92.45), (0, 95.8)], gold, 6, (10.1, y, 0)))
        return parts

    around(side)
    for sx in (-1, 1):
        for sy in (-1, 1):
            at = (sx * 9.9, sy * 9.9, 0)
            lathe("turret", [(1.75, 0.12), (1.75, 92.5)], sand, 8, at, math.pi / 8)
            for z in (30, 60, 88):
                lathe("turret_band", [(2.05, z), (2.05, z + 0.9)], cream, 8, at, math.pi / 8)
            lathe("turret_crown", [(2.0, 92.45), (1.85, 94.2), (1.2, 96.4), (0.45, 98.2), (0, 99.5)], gold, 8, at, math.pi / 8)
    lathe("flagpole", [(0.28, 90), (0.18, 111.5), (0, 111.8)], white, 6)
    sphere("pole_ball", 0.34, (0, 0, 111.9), gold)
    uv_waving_flag("union_flag", 7.6, 4.4, "union_flag", at=(0.0, 0.25, 106.5))


def palace_spire():
    """Soaring 64m Central Tower spire of the Palace of Westminster."""
    sand, cream, slate, gold, glass = (mat(k) for k in ("sand", "cream", "slate", "gold", "glass_lancet"))
    phase = math.pi / 8
    apothem = 6.2 * math.cos(phase)
    lathe("base", [(6.2, 1.35), (6.2, 22.0)], sand, 8, phase=phase)
    lathe("plinth", [(6.55, 0.0), (6.55, 1.6)], cream, 8, phase=phase)
    lathe("mid_band", [(6.68, 11.2), (6.68, 12.0)], cream, 8, phase=phase)
    lathe("cornice", [(6.65, 21.3), (6.65, 22.5)], cream, 8, phase=phase)

    def face(_):
        return [
            slab("window_frame", arch(3.6, 15.0, 2), 0.16, cream, (apothem - 0.04, 0, 4.2)),
            slab("window", arch(1.15, 12.6), 0.18, glass, (apothem + 0.12, -0.85, 5.0)),
            slab("window", arch(1.15, 12.6), 0.18, glass, (apothem + 0.12, 0.85, 5.0)),
        ]

    around(face, 8)

    def pinnacle(_):
        at = (7.4, 0, 0)
        return [
            lathe("pinnacle", [(0.62, 0.12), (0.62, 24.5)], sand, 6, at),
            lathe("pinnacle_cap", [(0.78, 24.4), (0, 29.2)], cream, 6, at),
            lathe("pinnacle_tip", [(0.22, 28.8), (0, 30.2)], gold, 4, at),
            beam("flyer_lo", (7.1, 0, 12.0), (5.8, 0, 15.8), (0.45, 0.55), cream),
            beam("flyer_hi", (7.1, 0, 19.5), (5.6, 0, 23.0), (0.45, 0.55), cream),
        ]

    around(pinnacle, 8, phase=phase)

    lathe("spire", [(5.6, 22.35), (0.35, 60.5)], slate, 8, phase=phase)

    def rib(_):
        return [strut("spire_rib", (5.78, 0, 22.45), (0.50, 0, 60.4), 0.24, sand, top_radius=0.14, segments=6)]

    around(rib, 8, phase=phase)
    lathe("spire_crown_ring", [(1.15, 55.2), (1.15, 55.7)], gold, 8, phase=phase)

    def lucarne(_):
        return [
            box("lucarne_lo", (1.6, 1.5, 2.5), (4.15, 0, 26.5), sand),
            slab("lucarne_lo_gable", triangle(0.85, 0, 1.3), 1.65, cream, (3.3, 0, 29.0)),
            slab("lucarne_lo_glass", arch(0.85, 1.8), 0.16, glass, (4.92, 0, 26.8)),
            box("lucarne_hi", (1.3, 1.2, 2.0), (2.7, 0, 37.5), sand),
            slab("lucarne_hi_gable", triangle(0.7, 0, 1.05), 1.35, cream, (2.0, 0, 39.5)),
            slab("lucarne_hi_glass", arch(0.7, 1.4), 0.16, glass, (3.32, 0, 37.7)),
        ]

    around(lucarne, 4)
    lathe("finial", [(0.5, 60.1), (0.5, 61.2), (0.2, 62.2), (0.4, 62.9), (0, 64.0)], gold, 6)


def palace_pinnacle():
    sand, cream, gold = mat("sand"), mat("cream"), mat("gold")
    lathe("plinth", [(0.82, 0), (0.82, 0.45)], cream, 8, phase=math.pi / 8)
    box("shaft", (1.15, 1.15, 2.85), (0, 0, 0.40), sand)
    box("band", (1.35, 1.35, 0.36), (0, 0, 3.15), cream)
    around(lambda _: [slab("gablet", triangle(0.55, 0, 0.75), 0.18, cream, (0.58, 0, 3.55))])
    pyramid("cap", 0.58, 3.40, 4.75, sand)
    pyramid("tip", 0.16, 4.55, 5.25, gold)


def palace_turret():
    """Slender octagonal Gothic riverside turret for Palace of Westminster."""
    sand, cream, slate, glass, gold = (mat(k) for k in ("sand", "cream", "slate", "glass_lancet", "gold"))
    phase = math.pi / 8
    lathe("plinth", [(1.9, 0), (1.9, 0.85)], cream, 8, phase=phase)
    lathe("shaft", [(1.65, 0.75), (1.65, 7.65)], sand, 8, phase=phase)
    around(lambda _: [slab("slit", arch(0.55, 3.4), 0.14, glass, (1.48, 0, 2.4))], 8)
    lathe("cornice", [(2.05, 7.5), (2.05, 8.2)], cream, 8, phase=phase)
    around(lambda _: [box("merlon", (0.4, 0.65, 0.55), (1.75, 0, 8.2), cream)], 8, phase=phase)
    lathe("spire", [(1.55, 8.05), (0.18, 12.3)], slate, 8, phase=phase)
    lathe("spire_ring", [(1.1, 9.65), (1.1, 9.9)], gold, 8, phase=phase)
    lathe("finial", [(0.25, 12.1), (0.12, 12.7), (0, 13.1)], gold, 6)


def victoria_memorial():
    """25m white Carrara marble Victoria Memorial with fountain water, sculpture wings, & Winged Victory."""
    marble, granite, bronze, gold = (mat(k) for k in ("marble", "granite", "dark_bronze", "gold"))
    lathe("basin_outer", [(8.2, 0), (8.2, 0.55), (7.6, 0.65), (7.6, 0.95), (7.2, 0.95), (7.2, 0.52), (0, 0.52)], granite, 24)
    basin_water_ring("basin_water", 6.28, 7.25, 0.68, 24)
    around(lambda _: [
        box("basin_pier", (0.95, 0.95, 1.35), (7.95, 0, 0.12), granite),
        sphere("basin_pier_orb", 0.32, (7.95, 0, 1.55), bronze, subdivisions=1),
    ], 4, phase=math.pi / 4)
    lathe("plinth_steps", [(6.4, 0.68), (6.4, 1.45), (5.5, 1.55), (5.5, 2.25), (4.6, 2.35), (4.6, 3.25)], marble, 16)

    def sculpted_figure(tag, cx, z_base, gown_mat, skin_mat, seated=False):
        if seated:
            body_spine = (
                ((cx + 0.35, 0.0, z_base + 0.14), 0.56, 0.44),
                ((cx + 0.25, 0.0, z_base + 0.56), 0.52, 0.46),
                ((cx + 0.02, 0.0, z_base + 0.88), 0.44, 0.42),
                ((cx - 0.04, 0.0, z_base + 1.24), 0.26, 0.26),
                ((cx - 0.05, 0.0, z_base + 1.56), 0.34, 0.30),
                ((cx - 0.04, 0.0, z_base + 1.88), 0.16, 0.16),
                ((cx - 0.01, 0.0, z_base + 2.08), 0.22, 0.24),
                ((cx + 0.00, 0.0, z_base + 2.34), 0.14, 0.16),
            )
            parts = [loft_spine(f"{tag}_body", body_spine, gown_mat, segs=10)]
            for s in (-1, 1):
                parts.append(
                    loft_spine(
                        f"{tag}_arm",
                        (
                            ((cx - 0.04, s * 0.34, z_base + 1.68), 0.11, 0.11),
                            ((cx + 0.08, s * 0.42, z_base + 1.38), 0.10, 0.10),
                            ((cx + 0.28, s * 0.30, z_base + 1.22), 0.09, 0.09),
                        ),
                        gown_mat,
                        segs=6,
                    )
                )
            parts.append(sphere(f"{tag}_orb", 0.12, (cx + 0.32, 0.32, z_base + 1.34), skin_mat, subdivisions=1))
            parts.append(beam(f"{tag}_sceptre", (cx + 0.26, -0.32, z_base + 1.15), (cx + 0.36, -0.34, z_base + 1.95), (0.07, 0.07), skin_mat))
            parts.append(lathe(f"{tag}_crown", [(0.16, z_base + 2.34), (0.20, z_base + 2.52), (0.0, z_base + 2.58)], skin_mat, 8, (cx, 0, 0)))
            return parts
        body_spine = (
            ((cx, 0.0, z_base - 0.08), 0.56, 0.48),
            ((cx, 0.0, z_base + 0.52), 0.44, 0.38),
            ((cx, 0.0, z_base + 1.10), 0.26, 0.24),
            ((cx + 0.02, 0.0, z_base + 1.52), 0.34, 0.28),
            ((cx + 0.03, 0.0, z_base + 1.82), 0.14, 0.14),
            ((cx + 0.05, 0.0, z_base + 2.04), 0.20, 0.22),
            ((cx + 0.04, 0.0, z_base + 2.28), 0.12, 0.14),
        )
        parts = [loft_spine(f"{tag}_body", body_spine, gown_mat, segs=10)]
        for s in (-1, 1):
            parts.append(
                loft_spine(
                    f"{tag}_arm",
                    (
                        ((cx + 0.02, s * 0.34, z_base + 1.56), 0.10, 0.10),
                        ((cx + 0.12, s * 0.40, z_base + 1.24), 0.09, 0.09),
                        ((cx + 0.22, s * 0.26, z_base + 1.04), 0.08, 0.08),
                    ),
                    gown_mat,
                    segs=6,
                )
            )
        return parts

    def wing(i):
        parts = [
            box("wing_plinth", (3.1, 2.3, 1.75), (4.3, 0, 3.05), marble),
            box("wing_step", (3.3, 2.5, 0.35), (4.3, 0, 4.65), granite),
            box("statue_base", (1.9, 1.75, 0.55), (4.65, 0, 4.95), bronze),
        ]
        if i == 0:
            parts += sculpted_figure("queen", 4.65, 5.42, marble, gold, seated=True)
            parts.append(box("throne_back", (0.7, 2.2, 3.2), (3.4, 0, 4.85), marble))
            parts.append(slab("throne_frame", arch(1.6, 2.35, 2), 0.14, gold, (3.76, 0, 5.35)))
            parts.append(slab("throne_panel", arch(1.2, 1.95, 2), 0.12, marble, (3.88, 0, 5.50)))
            parts.append(slab("throne_gable", triangle(1.2, 0, 1.1), 0.75, gold, (3.05, 0, 8.05)))
        else:
            parts += sculpted_figure(f"allegory_{i}", 4.75, 5.42, bronze, bronze, seated=False)
        for s in (-1, 1):
            att_spine = (
                ((4.48, s * 0.76, 4.88), 0.28, 0.26),
                ((4.48, s * 0.76, 5.42), 0.24, 0.22),
                ((4.50, s * 0.76, 5.88), 0.18, 0.16),
                ((4.50, s * 0.76, 6.20), 0.22, 0.20),
                ((4.50, s * 0.76, 6.40), 0.10, 0.10),
                ((4.52, s * 0.76, 6.58), 0.15, 0.16),
                ((4.52, s * 0.76, 6.72), 0.06, 0.06),
            )
            parts.append(loft_spine(f"attendant_{i}_{s}", att_spine, bronze, segs=8))
        return parts

    around(wing)

    # Corner diagonal pilasters (phase = pi/4 clears all 4 cardinal sculpture wings with zero grazing!)
    lathe("pylon_lo", [(3.5, 3.15), (3.25, 10.65)], marble, 8, phase=math.pi / 8)
    around(lambda _: [box("pylon_pilaster", (0.45, 0.55, 7.2), (3.32, 0, 3.4), granite)], 4, phase=math.pi / 4)
    lathe("frieze", [(3.72, 10.6), (3.72, 11.55)], bronze, 8, phase=math.pi / 8)
    lathe("pylon_hi", [(2.8, 11.5), (2.3, 18.2)], marble, 8, phase=math.pi / 8)
    around(lambda _: [
        box("pylon_rib", (0.35, 0.45, 6.4), (2.52, 0, 11.7), granite),
    ], 4, phase=math.pi / 4)
    around(lambda _: [
        slab("pylon_niche_frame", arch(2.2, 4.6, 2), 0.16, gold, (2.48, 0, 12.2)),
        slab("pylon_niche_panel", arch(1.7, 4.0, 2), 0.14, granite, (2.60, 0, 12.45)),
        box("pylon_niche_crest", (0.14, 0.75, 0.35), (2.76, 0, 14.3), gold),
    ], 4)
    lathe("crown_cornice", [(2.78, 18.15), (2.78, 19.25), (1.75, 20.1)], gold, 8, phase=math.pi / 8)

    sphere("victory_orb", 0.95, (0, 0, 20.6), gold, subdivisions=2)
    loft_spine(
        "victory_body",
        (
            ((0.0, 0.0, 21.30), 0.58, 0.50),
            ((0.0, 0.0, 21.95), 0.44, 0.38),
            ((0.0, 0.0, 22.55), 0.25, 0.24),
            ((0.03, 0.0, 23.15), 0.36, 0.28),
            ((0.04, 0.0, 23.48), 0.14, 0.14),
            ((0.08, 0.0, 23.76), 0.20, 0.22),
            ((0.06, 0.0, 24.02), 0.06, 0.06),
        ),
        gold,
        segs=10,
    )
    loft_spine(
        "victory_right_arm",
        (
            ((0.04, 0.34, 23.18), 0.10, 0.10),
            ((0.28, 0.48, 23.58), 0.09, 0.09),
            ((0.46, 0.45, 24.05), 0.08, 0.08),
        ),
        gold,
        segs=6,
    )
    loft_spine(
        "victory_left_arm",
        (
            ((0.04, -0.34, 23.18), 0.10, 0.10),
            ((0.26, -0.44, 23.02), 0.09, 0.09),
            ((0.46, -0.32, 23.22), 0.08, 0.08),
        ),
        gold,
        segs=6,
    )
    torus_ring("victory_wreath", 0.24, 0.06, gold, major_seg=12, minor_seg=5, at=(0.56, -0.32, 23.38), axis="X")
    loft_spine(
        "victory_palm",
        (
            ((0.46, 0.45, 24.00), 0.06, 0.06),
            ((0.58, 0.48, 24.55), 0.10, 0.05),
            ((0.74, 0.44, 25.05), 0.08, 0.04),
            ((0.88, 0.38, 25.35), 0.02, 0.02),
        ),
        gold,
        segs=6,
    )
    for s in (-1, 1):
        sculpted_wing("victory_wing", (-0.12, s * 0.22, 23.12), s, 1.85, 0.95, 2.05, 0.65, gold)


def bfi_imax():
    """Waterloo BFI IMAX glass drum: brushed aluminium exoskeleton, smoked glass over wrap-around posters, & finished granite/concrete colonnade."""
    black_glass = black_glass_mat()
    alu, steel = mat("brushed_alu", 0.42), mat("steel_dark", 0.50)
    concrete, granite, dgranite = mat("concrete", 0.82), mat("granite", 0.78), mat("dark_granite", 0.76)
    felt, lobby, deck = mat("roof_felt", 0.90), mat("lobby_warm", 0.75), mat("deck", 0.80)
    red = mat("flag", 0.55)
    marquee = material("imax_marquee", "#FFE89A", 0.45, emission="#FFD25A", strength=1.25)
    downlight = material("imax_downlight", "#FFF3D1", 0.35, emission="#FFE6A8", strength=1.15)
    posters = (
        "poster_taxi_man",
        "poster_corgi_royale",
        "poster_taxi_odyssey",
        "poster_jurassic_cab",
        "poster_space_taxi",
        "poster_iron_cabbie",
        "poster_taxi_man",
        "poster_thames_heist",
        "poster_taxi_odyssey",
        "poster_night_shift",
        "poster_space_taxi",
        "poster_iron_cabbie",
    )

    # 1. Stepped dressed-granite podium terrace & finished colonnade arcade (skirted -0.45m below grade)
    lathe("plinth_lower", [(21.75, -0.45), (21.75, 0.34), (20.45, 0.34)], dgranite, 24)
    lathe("plinth_upper", [(20.65, 0.30), (20.65, 0.58), (0.0, 0.58)], dgranite, 24)
    lathe("plinth_coping", [(20.75, 0.56), (20.75, 0.66), (20.28, 0.66)], granite, 24)

    for k in range(24):
        if k in (0, 12):
            continue
        place([
            box("col_base", (0.98, 0.98, 0.36), (19.65, 0, 0.58), dgranite, taper=0.88),
            box("col_collar_lo", (0.84, 0.84, 0.22), (19.65, 0, 0.94), steel),
            cylinder("arcade_col", 0.36, 3.38, (19.65, 0, 1.16), concrete, segments=6),
            box("col_collar_hi", (1.02, 0.86, 0.28), (19.45, 0, 4.48), steel),
        ], R(k * TAU / 24, "Z"))

    lathe("soffit_ring", [(16.55, 4.74), (20.14, 4.74), (20.14, 5.18)], concrete, 24)
    lathe("soffit_fascia", [(20.26, 4.82), (20.26, 5.26), (20.12, 5.26)], alu, 24)
    lathe("soffit_trim", [(20.18, 4.68), (20.18, 4.82), (19.90, 4.82)], steel, 24)
    around(lambda _: [box("arcade_light", (0.42, 0.42, 0.06), (18.45, 0, 4.69), downlight)], 24)

    # 2. Recessed glazed lobby foyer with granite bulkhead, lit interior, gunmetal mullions, & street-level poster lightboxes
    lathe("foyer_bulkhead", [(17.02, 0.56), (17.02, 1.24), (15.40, 1.24)], dgranite, 24)
    lathe("foyer_sill", [(17.16, 1.22), (17.16, 1.32), (16.82, 1.32)], granite, 24)
    lathe("foyer_interior", [(15.65, 1.24), (15.65, 4.76)], lobby, 24)
    lathe("foyer_cove", [(16.45, 4.38), (16.45, 4.72)], downlight, 24, caps=False)
    lathe("foyer_counter", [(16.12, 1.26), (16.12, 2.28), (15.65, 2.28)], steel, 24)
    lathe("foyer_counter_glow", [(16.22, 2.10), (16.22, 2.24)], marquee, 24, caps=False)
    around(lambda _: [box("foyer_pilaster", (0.28, 0.55, 3.30), (15.86, 0, 1.30), downlight)], 12, phase=TAU / 24)

    lathe("foyer_glass", [(16.95, 1.30), (16.95, 4.76)], black_glass, 24, caps=False)
    around(lambda _: [box("foyer_mullion", (0.16, 0.14, 3.46), (17.02, 0, 1.30), steel)], 24)
    lathe("foyer_transom", [(16.96, 3.55), (17.08, 3.55), (17.08, 3.69), (16.96, 3.69)], steel, 24)
    lathe("foyer_head", [(16.96, 4.66), (17.10, 4.66), (17.10, 4.78)], steel, 24)

    foyer_bays = (2, 5, 8, 14, 17, 20)
    foyer_posters = (
        "poster_taxi_man",
        "poster_corgi_royale",
        "poster_jurassic_cab",
        "poster_space_taxi",
        "poster_iron_cabbie",
        "poster_night_shift",
    )
    for k, tile in zip(foyer_bays, foyer_posters):
        place([
            box("foyer_box_frame", (0.18, 1.48, 2.13), (17.22, 0, 1.39), steel),
            uv_panel("foyer_poster", 1.30, 1.95, tile, glow=True, at=(17.34, 0, 1.48), depth=0.06, uv_inset=0.01),
        ], R((k + 0.5) * TAU / 24, "Z"))

    for sx in (-1, 1):
        rot = R(0 if sx > 0 else math.pi, "Z")
        place([
            box("entry_step", (4.0, 8.6, 0.34), (19.65, 0, 0.36), dgranite),
            box("vestibule", (2.8, 8.2, 3.52), (18.05, 0, 0.71), black_glass),
            box("vestibule_frame", (3.1, 8.5, 0.24), (18.05, 0, 4.18), steel),
            box("door_bar", (0.10, 5.2, 0.10), (19.56, 0, 1.72), alu),
            box("canopy_soffit", (4.2, 10.2, 0.18), (19.65, 0, 4.30), steel),
            box("canopy_roof", (4.4, 10.6, 0.30), (19.70, 0, 4.46), alu),
            box("canopy_fascia", (0.24, 10.4, 0.46), (21.86, 0, 4.36), red),
            box("canopy_sign", (0.16, 5.6, 0.30), (22.02, 0, 4.44), marquee),
            beam("canopy_tie_l", (19.6, -4.4, 7.2), (21.5, -4.4, 4.74), (0.16, 0.16), alu),
            beam("canopy_tie_r", (19.6, 4.4, 7.2), (21.5, 4.4, 4.74), (0.16, 0.16), alu),
            *(box("door_mullion", (0.14, 0.14, 3.52), (19.48, y, 0.71), steel) for y in (-2.4, 0.0, 2.4)),
            *(box("canopy_light", (0.40, 0.40, 0.06), (20.4, y, 4.24), downlight) for y in (-3.2, 0.0, 3.2)),
        ], rot)

    # 3. Inner auditorium + 360-deg wrap-around backlit posters behind black glass curtain wall
    lathe("inner_auditorium", [(17.6, 4.9), (17.6, 21.5)], felt, 24)
    uv_cylinder_wrap("poster_drum", 18.80, 5.30, 21.20, posters, segs_per_tile=2, glow=True, uv_inset=0.008)
    lathe("glass_drum", [(19.35, 5.20), (19.35, 21.55)], black_glass, 24, caps=False)

    # 4. Brushed-aluminium & gunmetal steel structural exoskeleton mullions, transoms, cross-bracing, & catwalk (r >= 19.44)
    around(lambda _: [
        box("mullion", (0.34, 0.24, 16.4), (19.62, 0, 5.20), alu),
        box("mullion_trim", (0.12, 0.14, 16.4), (19.82, 0, 5.20), steel),
    ], 24)
    for z in (5.32, 10.65, 16.0, 21.26):
        lathe("transom_ring", [(19.44, z), (19.72, z), (19.72, z + 0.24), (19.44, z + 0.24)], alu, 24)

    r_brace = 19.72
    for k in (0, 6, 12, 18):
        a0, a1 = k * TAU / 24, (k + 1) * TAU / 24
        p0, p1 = (r_brace * math.cos(a0), r_brace * math.sin(a0)), (r_brace * math.cos(a1), r_brace * math.sin(a1))
        for z0, z1 in ((5.55, 10.4), (16.2, 21.1)):
            strut("x_brace_a", (*p0, z0), (*p1, z1), 0.09, alu, segments=4)
            strut("x_brace_b", (*p1, z0), (*p0, z1), 0.09, alu, segments=4)

    lathe("catwalk_deck", [(19.70, 8.40), (20.42, 8.40), (20.42, 8.68), (19.70, 8.68)], steel, 24)
    lathe("catwalk_rail", [(20.36, 9.52), (20.46, 9.52), (20.46, 9.64), (20.36, 9.64)], alu, 24)
    around(lambda _: [box("catwalk_post", (0.12, 0.12, 0.90), (20.40, 0, 8.66), alu)], 24)

    # 5. Ribbed brushed-aluminium roof overhang with textured membrane deck & acoustic plant crown
    around(lambda _: [beam("roof_rafter", (17.5, 0, 21.35), (21.65, 0, 22.15), (0.28, 0.34), alu)], 24)
    lathe("roof_soffit", [(21.75, 21.8), (21.75, 22.35), (17.5, 22.35)], steel, 24)
    lathe(
        "roof_fascia",
        [(21.95, 22.35), (21.45, 23.55), (20.75, 23.55), (20.75, 22.90), (17.5, 22.90), (17.5, 22.35)],
        alu,
        24,
        closed=True,
        caps=False,
    )
    lathe("roof_fascia_trim", [(21.86, 22.30), (22.02, 22.30), (22.02, 22.48), (21.86, 22.48)], steel, 24)
    lathe("roof_deck", [(20.78, 22.7), (20.78, 23.15), (0, 23.15)], felt, 24)
    lathe("plant_drum", [(13.35, 23.0), (13.35, 26.02)], felt, 24)
    lathe("plant_glass", [(13.68, 23.10), (13.68, 26.10)], black_glass, 24, caps=False)
    around(lambda _: [box("plant_louvre", (0.24, 0.30, 2.3), (13.88, 0, 23.65), alu)], 24)
    lathe("plant_halo", [(14.08, 25.85), (14.08, 26.20)], marquee, 24, caps=False)
    lathe("plant_cap", [(14.22, 26.20), (13.65, 26.85), (0, 26.85)], alu, 24)
    around(lambda _: [box("roof_unit", (2.6, 2.2, 1.3), (6.5, 0, 26.80), deck)], 4, phase=math.pi / 4)


def eros_fountain():
    """Piccadilly Circus Shaftesbury Memorial Fountain (Eros) with bronze plaques & scalloped tazza."""
    granite, bronze, dark = mat("granite"), mat("verdigris", 0.45), mat("dark_verdigris", 0.55)
    for r, z0, z1 in ((4.6, 0.0, 0.45), (4.1, 0.45, 0.9), (3.6, 0.9, 1.35), (3.1, 1.35, 1.8)):
        lathe("step", [(r, z0), (r, z1 + 0.08)], granite, 8, phase=math.pi / 8)
    lathe("basin", [(2.3, 1.78), (2.7, 2.75), (2.35, 2.88), (2.1, 2.55), (0, 2.55)], dark, 8, phase=math.pi / 8)
    basin_water_ring("basin_water", 1.18, 2.24, 2.72, 8, phase=math.pi / 8)
    around(lambda _: [
        beam("basin_scroll", (2.25, 0, 1.85), (2.75, 0, 2.68), (0.34, 0.38), bronze),
        sphere("basin_boss", 0.22, (2.62, 0, 2.85), bronze, subdivisions=1),
        box("basin_tablet", (0.14, 1.15, 0.56), (2.36, 0, 2.02), dark),
        cylinder("basin_medallion", 0.22, 0.10, (2.46, 0, 2.30), bronze, segments=10, axis="X"),
    ], 8, phase=math.pi / 8)
    lathe("stem", [(1.32, 2.65), (0.82, 3.85), (1.18, 4.6), (0.68, 5.45)], bronze, 16, notch=0.9)
    lathe("upper_bowl", [(0.75, 5.42), (1.82, 6.0), (1.98, 6.38), (1.25, 6.48), (0.55, 7.18)], bronze, 16, notch=0.92)
    loft_spine(
        "eros_stand_leg",
        (
            ((0.0, 0.0, 7.08), 0.15, 0.15),
            ((0.04, 0.0, 7.55), 0.14, 0.14),
            ((0.06, 0.0, 7.98), 0.16, 0.16),
        ),
        bronze,
        segs=8,
    )
    loft_spine(
        "eros_back_leg",
        (
            ((0.05, 0.0, 7.92), 0.14, 0.14),
            ((-0.34, 0.0, 7.72), 0.12, 0.12),
            ((-0.72, 0.0, 7.46), 0.09, 0.09),
        ),
        bronze,
        segs=6,
    )
    loft_spine(
        "eros_body",
        (
            ((0.06, 0.0, 7.90), 0.19, 0.16),
            ((0.10, 0.0, 8.22), 0.18, 0.15),
            ((0.15, 0.0, 8.58), 0.24, 0.18),
            ((0.16, 0.0, 8.76), 0.10, 0.10),
            ((0.18, 0.0, 8.98), 0.15, 0.17),
            ((0.16, 0.0, 9.18), 0.05, 0.05),
        ),
        bronze,
        segs=8,
    )
    for s in (-1, 1):
        sculpted_wing("eros_wing", (-0.02, s * 0.15, 8.50), s, 0.92, 0.56, 1.05, 0.38, bronze)
    loft_spine(
        "eros_bow_arm",
        (
            ((0.16, 0.0, 8.56), 0.09, 0.09),
            ((0.55, 0.0, 8.68), 0.08, 0.08),
            ((0.96, 0.0, 8.78), 0.07, 0.07),
        ),
        bronze,
        segs=6,
    )
    loft_spine(
        "eros_bow",
        (
            ((0.86, 0.0, 8.15), 0.04, 0.04),
            ((0.98, 0.0, 8.48), 0.05, 0.05),
            ((1.00, 0.0, 8.78), 0.06, 0.06),
            ((0.98, 0.0, 9.08), 0.05, 0.05),
            ((0.86, 0.0, 9.40), 0.04, 0.04),
        ),
        dark,
        segs=6,
    )


def chinatown_gate():
    """Ornate red-and-gold Chinese Paifang ceremonial arch spanning the street.

    Inner clear span |Y| >= 4.2m (8.4m clear width) and arch clearance Z >= 5.0m.
    """
    red, jade, gold, granite = mat("chinese_red", 0.55), mat("jade_tile", 0.5), mat("gold"), mat("granite")
    lantern = material("lantern_red", "#FF4229", 0.4, emission="#FF5E3A", strength=1.3)
    for sy in (-1, 1):
        for py, r in ((4.55, 0.34), (5.35, 0.28)):
            box("col_base", (1.35, 0.72, 0.60), (0, sy * py, 0), granite)
            box("col_drum", (0.95, 0.72, 0.45), (0, sy * py, 0.50), granite, taper=0.82)
            cylinder("col_shaft", r, 6.0, (0, sy * py, 0.85), red, segments=10)
            cylinder("col_collar", r * 1.25, 0.36, (0, sy * py, 6.22), gold, segments=10)
        box("lion_plinth", (0.85, 0.72, 0.7), (1.28, sy * 4.55, 0.08), granite)
        loft_spine(
            "foo_lion_body",
            (
                ((1.06, sy * 4.55, 0.82), 0.22, 0.22),
                ((1.24, sy * 4.55, 1.00), 0.26, 0.26),
                ((1.38, sy * 4.55, 1.24), 0.22, 0.22),
                ((1.44, sy * 4.55, 1.44), 0.20, 0.20),
            ),
            gold,
            segs=8,
        )
        sphere("foo_lion_head", 0.20, (1.48, sy * 4.55, 1.48), gold, subdivisions=1)
        box("foo_lion_muzzle", (0.20, 0.22, 0.16), (1.64, sy * 4.55, 1.42), gold, taper=0.8)
        box("side_beam", (0.98, 1.4, 0.55), (0, sy * 4.95, 5.95), red)
        box("side_banner", (0.16, 0.65, 2.2), (0, sy * 4.95, 3.56), red)
        box("side_banner_trim", (0.28, 0.78, 0.22), (0, sy * 4.95, 3.36), gold)
        box("side_roof", (2.2, 2.4, 0.65), (0, sy * 5.15, 6.55), jade, taper=0.72)
        box("side_ridge", (0.35, 2.3, 0.26), (0, sy * 5.15, 7.12), gold)
        for sx in (-1, 1):
            beam("side_horn", (sx * 0.9, sy * 6.0, 6.8), (sx * 1.25, sy * 6.35, 7.25), (0.22, 0.22), gold)

    # Strictly staggered crossbeams, coffered jade/gold frieze frames, & glowing imperial plaque on both faces
    box("lintel_lo", (0.82, 9.6, 0.66), (0, 0, 5.60), red)
    box("lintel_hi", (0.90, 10.2, 0.62), (0, 0, 6.65), red)
    for sx in (-1, 1):
        rot = R(0 if sx > 0 else math.pi, "Z")
        place([
            box("beam_frame_hi_l", (0.12, 2.0, 0.44), (0.48, -2.85, 6.74), jade),
            box("beam_frame_hi_r", (0.12, 2.0, 0.44), (0.48, 2.85, 6.74), jade),
            box("beam_trim_hi_l", (0.10, 1.7, 0.22), (0.56, -2.85, 6.85), gold),
            box("beam_trim_hi_r", (0.10, 1.7, 0.22), (0.56, 2.85, 6.85), gold),
            box("beam_frame_lo_l", (0.12, 2.2, 0.46), (0.43, -3.00, 5.70), jade),
            box("beam_frame_lo_r", (0.12, 2.2, 0.46), (0.43, 3.00, 5.70), jade),
            box("beam_trim_lo_l", (0.10, 1.85, 0.22), (0.51, -3.00, 5.82), gold),
            box("beam_trim_lo_r", (0.10, 1.85, 0.22), (0.51, 3.00, 5.82), gold),
            uv_panel("plaque_art", 3.0, 0.88, "chinatown_plaque", glow=True, at=(0.64, 0, 6.12), depth=0.12),
        ], rot)
    for y in (-3.6, -2.4, 2.4, 3.6):
        box("dougong", (1.16, 0.38, 0.42), (0, y, 6.26), gold)
    box("plaque", (1.10, 3.45, 1.04), (0, 0, 6.04), gold)

    # Multi-tiered jade roofs clearly overlapped vertically so zero coplanar seam
    box("mid_roof_lo", (2.6, 10.6, 0.72), (0, 0, 7.42), jade, taper=0.75)
    box("mid_roof_ridge", (0.4, 10.4, 0.30), (0, 0, 8.08), gold)
    box("top_neck", (1.1, 5.4, 0.92), (0, 0, 7.82), red)
    for y in (-2.0, -1.0, 0.0, 1.0, 2.0):
        box("top_dougong", (1.35, 0.34, 0.32), (0, y, 8.70), gold)
    box("top_roof", (2.7, 6.6, 0.90), (0, 0, 8.95), jade, taper=0.65)
    box("top_ridge", (0.42, 6.4, 0.34), (0, 0, 9.65), gold)
    for sy in (-1, 1):
        box("ridge_finial", (0.45, 0.55, 0.65), (0, sy * 3.1, 9.85), gold, taper=0.5)
        for sx in (-1, 1):
            beam("top_horn", (sx * 0.9, sy * 2.9, 9.2), (sx * 1.35, sy * 3.4, 9.8), (0.22, 0.22), gold)

    for y in (-3.0, -1.5, 0.0, 1.5, 3.0):
        beam("lantern_cord", (0, y, 5.65), (0, y, 5.42), (0.06, 0.06), gold)
        sphere("lantern", 0.26, (0, y, 5.22), lantern, subdivisions=1, squash=1.15)


def horse_guards_cupola():
    """Palladian central Horse Guards arch pavilion + iconic clock turret cupola.

    Clear drive-through tunnel |Y| <= 3.8m (7.6m wide), height Z = 0..5.6m along X.
    """
    stone, accent, slate, lead, gold, ink = (mat(k) for k in ("portland", "pale_granite", "slate", "lead", "gold", "ink"))
    glass = mat("glass_arched")
    for sy in (-1, 1):
        box("pier_block", (12.0, 5.2, 18.2), (0, sy * 6.4, 1.0), stone)
        box("pier_plinth", (12.2, 5.5, 1.25), (0, sy * 6.4, 0), accent)
        for sx in (-1, 1):
            for z in range(2, 18, 2):
                box("quoin", (0.55, 0.65, 1.0), (sx * 5.9, sy * 8.9, z), accent)
            rot = R(0 if sx > 0 else math.pi, "Z")
            place([
                # Pedestrian arch above plinth step or proudly outside pier face (zero X=6.20 coplanarity!)
                slab("ped_arch", round_arch(2.2, 4.2), 0.22, ink, (6.16, sy * 6.4 * sx, 0.14)),
                slab("pier_win_lo", round_arch(1.6, 3.2), 0.20, glass, (5.98, sy * 6.4 * sx, 7.2)),
                slab("pier_win_hi", round_arch(1.5, 2.8), 0.20, glass, (5.98, sy * 6.4 * sx, 13.0)),
            ], rot)
    for z in (6.4, 12.2):
        box("pavilion_band", (12.6, 18.2, 0.35), (0, 0, z), accent)
    box("tunnel_ceiling", (11.7, 7.8, 0.45), (0, 0, 5.55), ink)
    box("center_upper", (12.0, 7.6, 13.3), (0, 0, 5.9), stone)
    box("pavilion_cornice", (12.4, 18.4, 0.72), (0, 0, 18.9), accent)
    box("pavilion_roof", (11.6, 17.6, 2.25), (0, 0, 19.45), slate, taper=0.82)
    for sx in (-1, 1):
        rot = R(0 if sx > 0 else math.pi, "Z")
        ox_k = sx * 6.28
        for sy in (-1, 1):
            box("arch_jamb", (0.35, 0.55, 4.40), (ox_k, sy * 3.85, 1.25), accent)
        box("arch_lintel", (0.35, 8.2, 0.65), (ox_k, 0, 5.65), accent)
        box("arch_keystone", (0.45, 0.9, 1.15), (ox_k, 0, 5.45), accent, taper=0.8)
        place([
            slab("center_win", round_arch(1.9, 3.6), 0.20, glass, (5.98, 0, 7.6)),
            slab("center_win_l", rect(0.85, 2.2), 0.16, glass, (5.98, -1.65, 7.6)),
            slab("center_win_r", rect(0.85, 2.2), 0.16, glass, (5.98, 1.65, 7.6)),
            slab("center_win_hi", round_arch(1.5, 2.6), 0.20, glass, (5.98, 0, 13.4)),
            slab("pediment", triangle(5.8, 19.55, 22.3), 0.72, stone, (5.65, 0, 0)),
            slab("ped_tympanum", triangle(4.6, 19.85, 21.8), 0.14, accent, (6.32, 0, 0)),
            cylinder("ped_crest", 0.48, 0.14, (6.46, 0, 20.65), gold, segments=10, axis="X"),
        ], rot)
        for sy in (-1, 1):
            beam("ped_raking", (sx * 6.46, sy * 5.9, 19.55), (sx * 6.46, 0, 22.45), (0.38, 0.32), accent, up=(1, 0, 0))
    box("clock_base", (5.6, 5.6, 4.7), (0, 0, 20.3), stone)
    box("clock_cornice", (6.1, 6.1, 0.6), (0, 0, 24.8), accent)
    around(lambda _: [box("clock_baluster", (0.28, 0.28, 0.75), (2.75, y, 25.32), accent) for y in (-2.4, -1.2, 0, 1.2, 2.4)])
    around(lambda _: [
        uv_disc("clock_face", 1.32, "georgian_clock", glow=False, segments=16, at=(2.84, 0, 22.8), depth=0.12),
        cylinder("clock_boss", 0.14, 0.18, (2.88, 0, 22.8), gold, segments=8, axis="X"),
        beam("hand", (3.02, 0, 22.7), (3.02, 0.15, 23.65), (0.14, 0.08), gold, up=(1, 0, 0)),
        beam("hand", (3.12, -0.05, 22.8), (3.12, -0.65, 22.5), (0.16, 0.08), gold, up=(1, 0, 0)),
    ], 2)
    lathe("cupola_core", [(1.45, 25.3), (1.45, 28.4)], ink, 8, phase=math.pi / 8)
    around(lambda _: [box("cupola_col", (0.45, 0.45, 3.2), (2.05, 0, 25.3), stone)], 8, phase=math.pi / 8)
    lathe("cupola_cornice", [(2.35, 28.25), (2.35, 28.85)], accent, 8, phase=math.pi / 8)
    lathe("cupola_dome", [(2.15, 28.8), (1.8, 30.2), (0.85, 31.3), (0.25, 32.1), (0, 32.5)], lead, 8, phase=math.pi / 8)
    lathe("cupola_vane", [(0.14, 32.4), (0, 33.6)], gold, 6)


MODELS = [
    (elizabeth_tower, (165, 70, 48)),
    (london_eye, (230, 70, 64)),
    (nelsons_column, (95, 35, 24)),
    (fountain, (19, 8.5, 4.2)),
    (abbey_west_front, (125, 50, 32)),
    (gallery_portico, (80, 30, 12)),
    (st_martin_steeple, (105, 42, 24)),
    (cleopatras_needle, (50, 18, 11)),
    (victoria_tower, (190, 80, 52)),
    (palace_spire, (115, 46, 30)),
    (palace_pinnacle, (11, 5, 2.4)),
    (palace_turret, (26, 11, 6.5)),
    (victoria_memorial, (52, 20, 12)),
    (bfi_imax, (82, 32, 13)),
    (eros_fountain, (22, 9, 4.8)),
    (chinatown_gate, (26, 10, 5.2)),
    (horse_guards_cupola, (56, 22, 14)),
]


def ensure_uvs():
    for obj in bpy.context.scene.objects:
        if obj.type != "MESH":
            continue
        if not obj.data.uv_layers:
            obj.data.uv_layers.new(name="UVMap")
        else:
            obj.data.uv_layers[0].name = "UVMap"


def finish(name):
    ensure_uvs()
    if name == "london_eye":
        return
    join(name, [o for o in bpy.context.scene.objects if o.type == "MESH"])


def eye_preview():
    capsule = bpy.data.objects["eye_capsule"]
    for k in range(32):
        a = k * TAU / 32
        copy = capsule.copy()
        copy.location = (0, 62.2 * math.sin(a), 69 + 62.2 * math.cos(a))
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
        export(name, keep_uvs=True)
        print(f"[landmarks] {name}: {triangles()} tris")
        if name == "london_eye":
            pod = triangles([bpy.data.objects["eye_capsule"]])
            print(f"[landmarks] london_eye with 32 capsules: {triangles() + 31 * pod} tris")
        if shots:
            attach_atlas_preview_image()
            if name == "london_eye":
                eye_preview()
            base = os.path.join(shots, f"lm-{name}")
            bpy.context.scene.view_settings.view_transform = "Standard"
            turntable(base, distance, height, target, frames=4, resolution=480)
            contact_sheet([f"{base}_{i}.png" for i in range(4)], f"{base}.png")


if __name__ == "__main__":
    main()
