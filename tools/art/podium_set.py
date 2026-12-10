"""Chunky low-poly Westminster podium 3D kit (`client/public/models/podium_set.glb`).

Run:
  Blender --background --factory-startup --python-exit-code 1 --python tools/art/podium_set.py -- client/public/models

Exports 9 root nodes in Three.js-ready (+Y up, +Z toward camera) glTF space:
  - podium_deck           Stepped stone & slate terrace, threshold step, red carpet runner & gold rails
  - podium_plinth_1       #1 gold octagonal plinth (top at z = 1.05 m) + plaque_anchor empty
  - podium_plinth_2       #2 silver octagonal plinth (top at z = 0.65 m) + plaque_anchor empty
  - podium_plinth_3       #3 bronze octagonal plinth (top at z = 0.38 m) + tilted plaque_anchor empty
  - podium_stanchion_run  3-post brass stanchion run with catenary velvet ropes (placed at x = +-2.45, y = 0.14)
  - podium_truss_left     Left stage tower with 3D checker lantern, LED bar, spotlights & confetti cannon
  - podium_truss_right    Right stage tower (separate positive-determinant geometry, no negative scale)
  - podium_crown          Champion crown with integrated spires, velvet cap, jewels & child `crown_halo`
  - podium_car_pad        Grounded 16-sided turntable kerb ring with glowing inner collar
"""

import math
import os
import sys

import bmesh
import bpy
from mathutils import Matrix, Vector

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

from common import (  # noqa: E402
    Builder,
    bake_vertex_ao,
    box,
    chamfer,
    clear_materials,
    cylinder,
    export,
    material,
    place,
    reset_scene,
    triangles,
)

DECK_HEIGHT = 0.14


def podium_materials():
    """Sunlit London arcade palette with low metalness so surfaces never crush black."""
    return {
        "stone_cream": material("stone_cream", "#ECE0CA", roughness=0.72, metallic=0.04),
        "stone_sand": material("stone_sand", "#DFC69B", roughness=0.66, metallic=0.06),
        "slate_base": material("slate_base", "#5A6578", roughness=0.78, metallic=0.06),
        "slate_blue": material("slate_blue", "#466088", roughness=0.62, metallic=0.12),
        "carpet_red": material("carpet_red", "#D62828", roughness=0.86, metallic=0.02),
        "gold_bright": material("gold_bright", "#FFC82E", roughness=0.34, metallic=0.22),
        "silver_bright": material("silver_bright", "#B8CCE2", roughness=0.36, metallic=0.22),
        "bronze_bright": material("bronze_bright", "#E08942", roughness=0.38, metallic=0.20),
        "checker_dark": material("checker_dark", "#353C4B", roughness=0.62, metallic=0.05),
        "checker_yellow": material("checker_yellow", "#FFD12A", roughness=0.42, metallic=0.08),
        "led_gold": material("led_gold", "#FFE066", roughness=0.22, metallic=0.05, emission="#FFD12A", strength=1.6),
        "led_silver": material("led_silver", "#E0F2FE", roughness=0.22, metallic=0.05, emission="#BAE6FD", strength=1.5),
        "led_bronze": material("led_bronze", "#FED7AA", roughness=0.22, metallic=0.05, emission="#FB923C", strength=1.5),
    }


def offset_poly(pts, delta):
    """Outward parallel offset of a closed CCW 2D polygon using exact edge-normal intersection."""
    if abs(delta) < 1e-7:
        return list(pts)
    n = len(pts)
    normals = []
    for i in range(n):
        x0, y0 = pts[i]
        x1, y1 = pts[(i + 1) % n]
        dx, dy = x1 - x0, y1 - y0
        length = math.hypot(dx, dy)
        normals.append((dy / length, -dx / length))
    out = []
    for i in range(n):
        n0x, n0y = normals[(i - 1) % n]
        n1x, n1y = normals[i]
        px, py = pts[i]
        denom = n0x * n1y - n0y * n1x
        if abs(denom) > 1e-6:
            ox = delta * (n1y - n0y) / denom
            oy = delta * (n0x - n1x) / denom
        else:
            ox = delta * n1x
            oy = delta * n1y
        out.append((px + ox, py + oy))
    return out


def octagon_pts(radius):
    """CCW 8-gon rotated by pi/8 so flat faces align with +X/-X/+Y/-Y."""
    return [
        (radius * math.cos(math.pi / 8 + i * math.pi / 4), radius * math.sin(math.pi / 8 + i * math.pi / 4))
        for i in range(8)
    ]


def circle_pts(radius, segments):
    return [
        (radius * math.cos(i * 2 * math.pi / segments), radius * math.sin(i * 2 * math.pi / segments))
        for i in range(segments)
    ]


def triangulate_clean(bm):
    """Enforce Blender 5.2 normal_update -> EAR_CLIP triangulation -> outward normals."""
    bm.normal_update()
    ngons = [f for f in bm.faces if len(f.verts) > 4]
    if ngons:
        bmesh.ops.triangulate(bm, faces=ngons, quad_method="FIXED", ngon_method="EAR_CLIP")
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    return bm


def add_lofted_stack(builder, base_pts, rings, mats, top_cap_mat=None, bottom_cap_mat=None, top_inlay=None):
    """Build a watertight stepped-ring stack where each band between rings is pure quads.

    `rings` is a list of `(z, offset_or_scale, mode, band_mat_key)`:
      - mode == 'offset': uses `offset_poly(base_pts, val)`
      - mode == 'scale': scales `base_pts` around origin by `val`
    `band_mat_key` colors the band rising from the previous ring to this ring.
    """
    bm = bmesh.new()
    mat_idx = {}

    def slot(key):
        if key not in mat_idx:
            m = mats[key]
            if m not in builder.mats:
                builder.mats.append(m)
            mat_idx[key] = builder.mats.index(m)
        return mat_idx[key]

    n = len(base_pts)
    vert_rings = []
    for z, val, mode, _ in rings:
        pts = offset_poly(base_pts, val) if mode == "offset" else [(x * val, y * val) for x, y in base_pts]
        vert_rings.append([bm.verts.new((x, y, z)) for x, y in pts])

    for r_i in range(len(rings) - 1):
        low = vert_rings[r_i]
        high = vert_rings[r_i + 1]
        band_mat = slot(rings[r_i + 1][3])
        if abs(rings[r_i + 1][0] - rings[r_i][0]) < 1e-6:
            # Horizontal shelf between co-elevated rings
            for i in range(n):
                j = (i + 1) % n
                f = bm.faces.new([low[i], low[j], high[j], high[i]])
                f.material_index = band_mat
        else:
            for i in range(n):
                j = (i + 1) % n
                f = bm.faces.new([low[i], low[j], high[j], high[i]])
                f.material_index = band_mat

    if bottom_cap_mat:
        f = bm.faces.new(list(reversed(vert_rings[0])))
        f.material_index = slot(bottom_cap_mat)

    if top_cap_mat:
        top_ring = vert_rings[-1]
        if top_inlay is not None:
            inlay_scale, inlay_mat = top_inlay
            top_z = rings[-1][0]
            inner_pts = [(x * inlay_scale, y * inlay_scale) for x, y in base_pts]
            inner_ring = [bm.verts.new((x, y, top_z)) for x, y in inner_pts]
            outer_idx = slot(top_cap_mat)
            inner_idx = slot(inlay_mat)
            for i in range(n):
                j = (i + 1) % n
                f = bm.faces.new([top_ring[i], top_ring[j], inner_ring[j], inner_ring[i]])
                f.material_index = outer_idx
            center_f = bm.faces.new(inner_ring)
            center_f.material_index = inner_idx
        else:
            f = bm.faces.new(top_ring)
            f.material_index = slot(top_cap_mat)

    triangulate_clean(bm)
    vmap = {v: builder.bm.verts.new(v.co) for v in bm.verts}
    for face in bm.faces:
        made = builder.bm.faces.new([vmap[v] for v in face.verts])
        made.material_index = face.material_index
    bm.free()


def add_ring_curb(builder, z0, z1, r_in, r_out, segments, mat, include_bottom=True):
    """Watertight annular ring (no overlapping flat planes)."""
    bm = bmesh.new()
    in_pts = circle_pts(r_in, segments)
    out_pts = circle_pts(r_out, segments)
    b_in = [bm.verts.new((x, y, z0)) for x, y in in_pts]
    b_out = [bm.verts.new((x, y, z0)) for x, y in out_pts]
    t_in = [bm.verts.new((x, y, z1)) for x, y in in_pts]
    t_out = [bm.verts.new((x, y, z1)) for x, y in out_pts]
    for i in range(segments):
        j = (i + 1) % segments
        bm.faces.new([b_out[i], b_out[j], t_out[j], t_out[i]])
        bm.faces.new([t_in[i], t_in[j], b_in[j], b_in[i]])
        bm.faces.new([t_out[i], t_out[j], t_in[j], t_in[i]])
        if include_bottom:
            bm.faces.new([b_in[i], b_in[j], b_out[j], b_out[i]])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    builder.add(bm, mat)


def build_deck(mats):
    builder = Builder()
    # Concave T-shaped terraced deck (CCW in Blender XY; -Y faces Three.js +Z camera)
    # Apron spans x in [-3.75, +3.75] so outer stanchions at +-3.50 never block #2/#3 plaques
    deck_poly = [
        (4.15, 0.65),
        (-4.15, 0.65),
        (-4.25, 0.55),
        (-4.25, -2.65),
        (-4.15, -2.75),
        (-3.85, -2.75),
        (-3.75, -2.85),
        (-3.75, -5.45),
        (-3.65, -5.55),
        (3.65, -5.55),
        (3.75, -5.45),
        (3.75, -2.85),
        (3.85, -2.75),
        (4.15, -2.75),
        (4.25, -2.65),
        (4.25, 0.55),
    ]
    rings = [
        (-0.20, 0.12, "offset", None),
        (0.05, 0.10, "offset", "slate_base"),
        (0.05, -0.02, "offset", "slate_base"),
        (0.09, -0.02, "offset", "led_gold"),
        (0.09, 0.00, "offset", "stone_cream"),
        (0.125, 0.02, "offset", "stone_cream"),
        (DECK_HEIGHT, 0.00, "offset", "stone_sand"),
    ]
    add_lofted_stack(builder, deck_poly, rings, mats, top_cap_mat="stone_cream")

    # Stepped front threshold clearing the deck riser cleanly
    builder.add(box((7.36, 0.42, 0.24), (0.0, -5.73, -0.08), bevel=0.015), mats["slate_base"])
    builder.add(box((7.30, 0.40, 0.04), (0.0, -5.72, 0.06), bevel=0.012), mats["stone_sand"])

    # Integrated 3D red carpet runner & proud gold border rails leading cleanly to #1
    carpet_len = 3.55
    carpet_cy = -3.725
    builder.add(
        box((2.70, carpet_len, 0.032), (0.0, carpet_cy, DECK_HEIGHT + 0.012), bevel=0.012),
        mats["carpet_red"],
    )
    for side in (-1, 1):
        builder.add(
            box((0.18, carpet_len + 0.02, 0.042), (side * 1.43, carpet_cy, DECK_HEIGHT + 0.017), bevel=0.012),
            mats["gold_bright"],
        )

    return builder.object("podium_deck")


def build_plinth(rank, radius, height, trim_key, led_key, plaque_w, plaque_h, plaque_tilt_deg, mats):
    builder = Builder()
    base_pts = octagon_pts(radius)
    apothem = radius * math.cos(math.pi / 8)
    base_z = DECK_HEIGHT - 0.005

    if rank == 1:
        rings = [
            (base_z, 1.12, "scale", None),
            (0.24, 1.06, "scale", "slate_base"),
            (0.24, 1.01, "scale", "slate_base"),
            (0.29, 1.01, "scale", led_key),
            (0.29, 0.97, "scale", "stone_cream"),
            (0.89, 0.97, "scale", "stone_cream"),
            (0.89, 1.01, "scale", led_key),
            (0.94, 1.01, "scale", led_key),
            (0.94, 1.08, "scale", trim_key),
            (1.03, 1.08, "scale", trim_key),
            (height, 1.04, "scale", trim_key),
        ]
        pilaster_z0, pilaster_z1 = 0.29, 0.89
    elif rank == 2:
        rings = [
            (base_z, 1.10, "scale", None),
            (0.21, 1.05, "scale", "slate_base"),
            (0.21, 0.97, "scale", "slate_base"),
            (0.51, 0.97, "scale", "stone_cream"),
            (0.51, 1.01, "scale", led_key),
            (0.56, 1.01, "scale", led_key),
            (0.56, 1.07, "scale", trim_key),
            (0.63, 1.07, "scale", trim_key),
            (height, 1.03, "scale", trim_key),
        ]
        pilaster_z0, pilaster_z1 = 0.21, 0.51
    else:
        rings = [
            (base_z, 1.10, "scale", None),
            (0.19, 1.04, "scale", "slate_base"),
            (0.19, 0.97, "scale", "slate_base"),
            (0.27, 0.97, "scale", "stone_cream"),
            (0.27, 1.01, "scale", led_key),
            (0.31, 1.01, "scale", led_key),
            (0.31, 1.07, "scale", trim_key),
            (0.36, 1.07, "scale", trim_key),
            (height, 1.03, "scale", trim_key),
        ]
        pilaster_z0 = None

    add_lofted_stack(
        builder,
        base_pts,
        rings,
        mats,
        top_cap_mat=trim_key,
        top_inlay=(0.88, "stone_cream"),
    )

    if pilaster_z0 is not None:
        pilaster_h = pilaster_z1 - pilaster_z0
        pilaster_cz = (pilaster_z0 + pilaster_z1) / 2
        r_pil = radius * (0.94 if rank == 1 else 0.91)
        for angle in (math.pi / 4, 3 * math.pi / 4, 5 * math.pi / 4, 7 * math.pi / 4):
            px = math.cos(angle) * r_pil
            py = math.sin(angle) * r_pil
            builder.add(
                box((0.18, 0.11, pilaster_h), (px, py, pilaster_cz), bevel=0.015, rot=("Z", angle - math.pi / 2)),
                mats["stone_sand"],
            )

    # Chunky 3D plaque bezel + recessed slate backing on the flat -Y front face
    plaque_cz = 0.58 if rank == 1 else (0.395 if rank == 2 else 0.262)
    bezel_y = -apothem - (0.04 if rank != 3 else 0.085)
    tilt_rad = -math.radians(plaque_tilt_deg)
    # In Blender, rotating by -angle around X tilts the -Y face normal upward (+Z)
    rot_bezel = ("X", tilt_rad) if abs(tilt_rad) > 1e-4 else None
    bezel_depth = 0.09 if rank != 3 else 0.055
    bezel_pad = 0.08 if rank != 3 else 0.04
    bezel_frame = box((plaque_w + 0.10, bezel_depth, plaque_h + bezel_pad), (0.0, 0.0, 0.0), bevel=0.014)
    place(bezel_frame, (0.0, bezel_y, plaque_cz), rot_bezel)
    builder.add(bezel_frame, mats[trim_key])

    # Recessed dark backing protruding slightly proud of the bezel's front face (-Y)
    back_y = -(bezel_depth / 2.0) + 0.002
    back_inset = box((plaque_w + 0.02, 0.020, plaque_h + 0.02), (0.0, back_y, 0.0), bevel=0.005)
    place(back_inset, (0.0, bezel_y, plaque_cz), rot_bezel)
    builder.add(back_inset, mats["slate_blue"])

    root = builder.object(f"podium_plinth_{rank}")

    # `plaque_anchor` positioned 2.5 cm proud of the slate backing along its outward normal
    normal_offset = Vector((0.0, back_y - 0.035, 0.0))
    if abs(tilt_rad) > 1e-4:
        normal_offset.rotate(Matrix.Rotation(tilt_rad, 3, "X"))
    anchor = bpy.data.objects.new(f"plaque_anchor_{rank}", None)
    bpy.context.scene.collection.objects.link(anchor)
    anchor.parent = root
    anchor.location = (normal_offset.x, bezel_y + normal_offset.y, plaque_cz + normal_offset.z)
    # Blender glTF export_yup=True maps unrotated (0,0,0) to Three.js identity (+Z toward camera)
    anchor.rotation_euler = (tilt_rad, 0.0, 0.0)
    return root


def build_stanchion_run(mats):
    builder = Builder()
    y_rows = (-2.40, -3.90, -5.40)

    for py in y_rows:
        builder.add(cylinder(0.18, 0.032, 12, (0.0, py, 0.016), radius_top=0.16), mats["slate_base"])
        builder.add(cylinder(0.155, 0.06, 12, (0.0, py, 0.062), radius_top=0.075), mats["gold_bright"])
        builder.add(cylinder(0.046, 0.79, 10, (0.0, py, 0.485), radius_top=0.040), mats["gold_bright"])
        builder.add(cylinder(0.064, 0.06, 10, (0.0, py, 0.81), radius_top=0.064), mats["gold_bright"])
        builder.add(chamfer(cylinder(0.068, 0.11, 10, (0.0, py, 0.935), radius_top=0.028), 0.015), mats["gold_bright"])

    # Swept 7-segment catenary velvet ropes between posts
    segments = 7
    rope_r = 0.030
    rope_sides = 8
    for i in range(len(y_rows) - 1):
        ya, yb = y_rows[i], y_rows[i + 1]
        pts = []
        for k in range(segments + 1):
            u = k / segments
            y = ya + (yb - ya) * u
            z = 0.81 - 0.18 * (4 * u * (1 - u))
            pts.append(Vector((0.0, y, z)))

        bm = bmesh.new()
        rings = []
        for idx, p in enumerate(pts):
            if idx == 0:
                tang = (pts[1] - pts[0]).normalized()
            elif idx == len(pts) - 1:
                tang = (pts[-1] - pts[-2]).normalized()
            else:
                tang = (pts[idx + 1] - pts[idx - 1]).normalized()
            side_vec = Vector((1.0, 0.0, 0.0))
            up_vec = side_vec.cross(tang).normalized()
            ring = []
            for s in range(rope_sides):
                ang = s * 2 * math.pi / rope_sides
                off = side_vec * (math.cos(ang) * rope_r) + up_vec * (math.sin(ang) * rope_r)
                ring.append(bm.verts.new(p + off))
            rings.append(ring)

        for r_i in range(len(rings) - 1):
            r0, r1 = rings[r_i], rings[r_i + 1]
            for s in range(rope_sides):
                sn = (s + 1) % rope_sides
                bm.faces.new([r0[s], r0[sn], r1[sn], r1[s]])
        bm.faces.new(list(reversed(rings[0])))
        bm.faces.new(rings[-1])
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
        builder.add(bm, mats["carpet_red"])

        # Gold end ferrules clamped onto each post collar
        for end_y, dir_y in ((ya - 0.055, -1), (yb + 0.055, 1)):
            builder.add(
                cylinder(0.042, 0.06, 8, (0.0, end_y - dir_y * 0.02, 0.80), axis="Y", radius_top=0.042),
                mats["gold_bright"],
            )

    return builder.object("podium_stanchion_run")


def build_truss_tower(name, side, mats):
    """Build left (`side = -1`) or right (`side = 1`) tower with positive-determinant geometry."""
    builder = Builder()
    inward = -side

    # Grounded pedestal extending below z = 0
    builder.add(box((1.00, 1.00, 0.28), (0.0, 0.0, -0.06), bevel=0.02), mats["slate_base"])
    builder.add(box((0.90, 0.90, 0.34), (0.0, 0.0, 0.25), bevel=0.02), mats["stone_cream"])
    builder.add(box((0.96, 0.96, 0.06), (0.0, 0.0, 0.45), bevel=0.015), mats["stone_sand"])

    # 4 chamfered slate_blue corner uprights
    for ux in (-0.28, 0.28):
        for uy in (-0.28, 0.28):
            builder.add(box((0.09, 0.09, 4.47), (ux, uy, 2.715), bevel=0.015), mats["slate_blue"])

    # Outer tie-collars clearly outside the uprights (>= 3.5 cm step)
    for tz, mat_key in ((1.45, "stone_cream"), (2.55, "gold_bright"), (4.75, "stone_cream")):
        builder.add(box((0.72, 0.72, 0.09), (0.0, 0.0, tz), bevel=0.015), mats[mat_key])

    # 3D checkerboard taxi lantern box (bz = 2.65..3.75)
    builder.add(box((0.68, 0.68, 1.02), (0.0, 0.0, 3.20), bevel=0.015), mats["checker_dark"])
    for cz in (2.66, 3.74):
        builder.add(box((0.76, 0.76, 0.06), (0.0, 0.0, cz), bevel=0.012), mats["gold_bright"])

    # Raised 3D yellow & dark beveled tiles on all 4 lantern faces (2 cols x 3 rows)
    for face_idx in range(4):
        ang = face_idx * math.pi / 2
        for row in range(3):
            tz = 2.86 + row * 0.34
            for col in range(2):
                tu = -0.17 + col * 0.34
                tile_key = "checker_yellow" if (row + col) % 2 == 0 else "checker_dark"
                if tile_key == "checker_dark":
                    continue
                tile = box((0.27, 0.03, 0.27), (0.0, 0.0, 0.0), bevel=0.008)
                local_x = tu * math.cos(ang) - (-0.348) * math.sin(ang)
                local_y = tu * math.sin(ang) + (-0.348) * math.cos(ang)
                place(tile, (local_x, local_y, tz), ("Z", ang))
                builder.add(tile, mats[tile_key])

    # Vertical LED light bar recessed in a slate_blue channel on the front-inner corner
    led_x = inward * 0.31
    led_y = -0.31
    builder.add(box((0.12, 0.12, 1.94), (led_x, led_y, 1.53), bevel=0.012), mats["slate_blue"])
    builder.add(
        box((0.08, 0.08, 1.88), (led_x + inward * 0.035, led_y - 0.035, 1.53), bevel=0.008),
        mats["led_gold"],
    )

    # Cantilevered inward top light canopy + 2 spotlight cans
    builder.add(box((1.34, 0.54, 0.22), (inward * 0.46, 0.0, 5.02), bevel=0.02), mats["slate_blue"])
    builder.add(box((1.38, 0.58, 0.06), (inward * 0.46, 0.0, 5.15), bevel=0.012), mats["gold_bright"])
    for sy in (-0.16, 0.16):
        tilt = ("X", math.radians(22))
        can = cylinder(0.085, 0.22, 10, (0.0, 0.0, 0.0), axis="Y", radius_top=0.105)
        place(can, (inward * 0.85, sy - 0.14, 4.86), tilt)
        builder.add(can, mats["slate_base"])
        lens = cylinder(0.082, 0.03, 10, (0.0, -0.115, 0.0), axis="Y")
        place(lens, (inward * 0.85, sy - 0.14, 4.86), tilt)
        builder.add(lens, mats["led_gold"])

    # Angled chunky brass confetti cannon on side bracket
    cannon_rot = ("Z", -inward * 0.45)
    bracket = box((0.26, 0.14, 0.16), (inward * 0.45, -0.34, 3.55), bevel=0.012)
    builder.add(bracket, mats["slate_blue"])
    barrel = cylinder(0.11, 0.56, 10, (0.0, 0.0, 0.0), radius_top=0.145)
    place(barrel, (inward * 0.58, -0.42, 3.65), cannon_rot)
    builder.add(barrel, mats["gold_bright"])
    collar = cylinder(0.155, 0.08, 10, (0.0, 0.0, 0.24), radius_top=0.155)
    place(collar, (inward * 0.58, -0.42, 3.65), cannon_rot)
    builder.add(collar, mats["carpet_red"])

    return builder.object(name)


def build_crown(mats):
    builder = Builder()
    bm = bmesh.new()
    sides = 10
    r_bot = 0.24
    r_top = 0.30
    z_bot = -0.14
    z_mid = 0.04
    z_tip = 0.28

    ring_bot = [
        bm.verts.new((r_bot * math.cos(i * 2 * math.pi / sides), r_bot * math.sin(i * 2 * math.pi / sides), z_bot))
        for i in range(sides)
    ]
    ring_top = [
        bm.verts.new((r_top * math.cos(i * 2 * math.pi / sides), r_top * math.sin(i * 2 * math.pi / sides), z_mid))
        for i in range(sides)
    ]
    # Inner bevelled rim so crown is a thick manifold wall with no double shell
    r_in_bot = 0.18
    r_in_top = 0.23
    in_bot = [
        bm.verts.new(
            (r_in_bot * math.cos(i * 2 * math.pi / sides), r_in_bot * math.sin(i * 2 * math.pi / sides), z_bot)
        )
        for i in range(sides)
    ]
    in_top = [
        bm.verts.new(
            (r_in_top * math.cos(i * 2 * math.pi / sides), r_in_top * math.sin(i * 2 * math.pi / sides), z_mid)
        )
        for i in range(sides)
    ]

    for i in range(sides):
        j = (i + 1) % sides
        bm.faces.new([ring_bot[i], ring_bot[j], ring_top[j], ring_top[i]])
        bm.faces.new([in_top[i], in_top[j], in_bot[j], in_bot[i]])
        bm.faces.new([in_bot[i], in_bot[j], ring_bot[j], ring_bot[i]])

    # 5 integrated triangular spires rising cleanly from alternating edge pairs
    spire_tips = []
    for k in range(5):
        a = k * 2
        b = (a + 1) % sides
        c = (a + 2) % sides
        mid_ang = (a + 1) * 2 * math.pi / sides
        r_tip = 0.33
        tip_v = bm.verts.new((r_tip * math.cos(mid_ang), r_tip * math.sin(mid_ang), z_tip))
        spire_tips.append((tip_v.co.copy(), mid_ang))
        # Outer faces & inner faces forming solid 3D triangular spires
        bm.faces.new([ring_top[a], ring_top[b], tip_v])
        bm.faces.new([ring_top[b], ring_top[c], tip_v])
        bm.faces.new([in_top[b], in_top[a], tip_v])
        bm.faces.new([in_top[c], in_top[b], tip_v])
        # Bridge seam at top of valley vertices
        bm.faces.new([ring_top[a], tip_v, in_top[a]])
        bm.faces.new([in_top[c], tip_v, ring_top[c]])

    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    builder.add(bm, mats["gold_bright"])

    # Inner velvet cushion sitting cleanly inside the gold wall (2 cm clearance)
    builder.add(
        chamfer(cylinder(0.20, 0.14, 10, (0.0, 0.0, -0.02), radius_top=0.18), 0.02),
        mats["carpet_red"],
    )

    # Tip & band jewels
    for tip_co, mid_ang in spire_tips:
        gem = bmesh.new()
        bmesh.ops.create_icosphere(gem, subdivisions=1, radius=0.044)
        place(gem, tip_co + Vector((0.0, 0.0, 0.032)))
        builder.add(gem, mats["led_gold"])

        band_gem = box((0.045, 0.045, 0.045), (0.0, 0.0, 0.0), bevel=0.008)
        r_gem = 0.275
        place(band_gem, (r_gem * math.cos(mid_ang), r_gem * math.sin(mid_ang), -0.05), ("Z", mid_ang))
        builder.add(band_gem, mats["led_gold"])

    crown_root = builder.object("podium_crown")

    # Separate child halo mesh for counter-spin animation in Three.js
    halo_builder = Builder()
    add_ring_curb(halo_builder, -0.015, 0.015, 0.42, 0.48, 24, mats["led_gold"], include_bottom=True)
    halo_obj = halo_builder.object("crown_halo", parent=crown_root, loc=(0.0, 0.0, -0.02))
    halo_obj.rotation_euler = (math.radians(-20), 0.0, 0.0)

    # Ensure overall lowest point is <= -0.18 so bake_vertex_ao omits ground plane under floating crown
    lowest_z = min(v.co.z for v in crown_root.data.vertices)
    if lowest_z > -0.18:
        crown_root.data.transform(Matrix.Translation((0.0, 0.0, -0.18 - lowest_z)))

    return crown_root


def build_car_pad(mats):
    builder = Builder()
    # Grounded slate skirt extending to z = -0.10, upper stone rim to +0.055, glowing collar +0.055..+0.072
    add_ring_curb(builder, -0.10, 0.025, 1.68, 2.04, 16, mats["slate_base"], include_bottom=False)
    add_ring_curb(builder, 0.025, 0.055, 1.66, 1.98, 16, mats["stone_cream"], include_bottom=True)
    add_ring_curb(builder, 0.055, 0.072, 1.64, 1.78, 16, mats["led_gold"], include_bottom=False)
    return builder.object("podium_car_pad")


def main():
    reset_scene()
    clear_materials()
    mats = podium_materials()

    roots = [
        build_deck(mats),
        build_plinth(1, 1.12, 1.05, "gold_bright", "led_gold", 1.58, 0.68, 0.0, mats),
        build_plinth(2, 1.04, 0.65, "silver_bright", "led_silver", 1.34, 0.39, 0.0, mats),
        build_plinth(3, 1.04, 0.38, "bronze_bright", "led_bronze", 1.34, 0.19, 20.0, mats),
        build_stanchion_run(mats),
        build_truss_tower("podium_truss_left", -1, mats),
        build_truss_tower("podium_truss_right", 1, mats),
        build_crown(mats),
        build_car_pad(mats),
    ]

    for root in roots:
        zs = [
            (obj.matrix_world @ Vector(c))[2]
            for obj in [root, *root.children_recursive]
            if obj.type == "MESH"
            for c in obj.bound_box
        ]
        print(f"[podium_set] {root.name}: {triangles(root)} tris, z=[{min(zs):.3f}, {max(zs):.3f}]")

    bake_vertex_ao(roots, distance=0.9, samples=48, strength=0.75)
    export(roots, "podium_set.glb")


if __name__ == "__main__":
    main()
