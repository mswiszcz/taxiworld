"""Per-cab silhouette shaping, grille seals, crew-cab cutouts, authored interiors, and fascia additions."""

import math
import os
import sys

import bmesh
from mathutils import Matrix, Vector
from mathutils.bvhtree import BVHTree

_ART_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
if _ART_DIR not in sys.path:
    sys.path.insert(0, _ART_DIR)

from common import box, cylinder, profile, quad  # noqa: E402

from cabs.mesh_ops import _append_bm, extrude_contour  # noqa: E402
from cabs.specs import CabSpec  # noqa: E402


def _boxify_cruiser(bm):
    """Strip Charger spoiler and square Strand Cruiser's rear deck & 3-box greenhouse."""

    def smoothstep(e0, e1, t):
        u = min(max((t - e0) / (e1 - e0), 0.0), 1.0)
        return u * u * (3.0 - 2.0 * u)

    # Strip Sedan_02's stock Charger pedestal trunk spoiler & pedestals cleanly without cutting quarter fenders
    wing_faces = [
        f
        for f in bm.faces
        if f.calc_center_median().x < -2.06 and f.calc_center_median().z > 1.155
    ]
    if wing_faces:
        bmesh.ops.delete(bm, geom=wing_faces, context="FACES")

    for v in bm.verts:
        # Level rear trunk & quarter deck smoothly to match classic boxy 3-box sedan height
        rear_t = smoothstep(-1.72, -2.28, v.co.x) * smoothstep(0.88, 1.08, v.co.z)
        if rear_t > 0.0 and v.co.z > 1.04:
            v.co.z = v.co.z * (1.0 - 0.55 * rear_t) + 1.04 * (0.55 * rear_t)
        rear_corner = (
            smoothstep(-1.60, -2.32, v.co.x) * smoothstep(0.45, 0.88, abs(v.co.y)) * smoothstep(0.32, 0.98, v.co.z)
        )
        v.co.x -= 0.055 * rear_corner

        # Upright retro 3-box rear C-pillar & greenhouse shoulder
        roof_rear = smoothstep(-0.45, -1.35, v.co.x) * smoothstep(1.16, 1.56, v.co.z)
        v.co.x -= 0.12 * roof_rear
        v.co.z += 0.03 * roof_rear

        if abs(v.co.y) > 0.35 and v.co.x < 1.05:
            sign_y = 1.0 if v.co.y > 0 else -1.0
            shoulder_t = smoothstep(1.00, 1.58, v.co.z) * smoothstep(0.35, 0.72, abs(v.co.y))
            corner_t = smoothstep(1.45, 2.35, -v.co.x) * smoothstep(0.40, 0.80, v.co.z)
            v.co.y += sign_y * (0.065 * shoulder_t + 0.045 * corner_t)


def _boxify_ecar(bm):
    """Square up Shoreditch Volt's droopy hood, fastback rear, pinched corners & athletic haunches."""

    def smoothstep(e0, e1, t):
        u = min(max((t - e0) / (e1 - e0), 0.0), 1.0)
        return u * u * (3.0 - 2.0 * u)

    for v in bm.verts:
        front_t = smoothstep(0.85, 2.28, v.co.x)
        upper_f = smoothstep(0.52, 0.90, v.co.z)
        v.co.z += 0.115 * front_t * upper_f
        front_corner = (
            smoothstep(1.55, 2.40, v.co.x) * smoothstep(0.40, 0.90, abs(v.co.y)) * smoothstep(0.36, 0.94, v.co.z)
        )
        v.co.x += 0.085 * front_corner
        v.co.x += 0.045 * smoothstep(1.85, 2.45, v.co.x) * smoothstep(0.55, 0.92, v.co.z)

        rear_t = smoothstep(-1.10, -2.35, v.co.x)
        upper_r = smoothstep(0.66, 1.15, v.co.z)
        v.co.z += 0.095 * rear_t * upper_r
        fastback_t = smoothstep(-0.75, -2.10, v.co.x) * smoothstep(0.85, 1.46, v.co.z)
        v.co.z += 0.040 * fastback_t

        if abs(v.co.y) > 0.35:
            sign_y = 1.0 if v.co.y > 0 else -1.0
            corner_t = smoothstep(1.25, 2.35, abs(v.co.x)) * smoothstep(0.38, 0.86, v.co.z)
            shoulder_t = smoothstep(0.86, 1.46, v.co.z) * smoothstep(0.35, 0.72, abs(v.co.y))
            haunch_t = (
                smoothstep(0.85, 1.65, abs(v.co.x))
                * smoothstep(0.36, 0.72, v.co.z)
                * (1.0 - smoothstep(0.96, 1.18, v.co.z))
                * smoothstep(0.55, 0.88, abs(v.co.y))
            )
            v.co.y += sign_y * (0.090 * corner_t + 0.105 * shoulder_t + 0.045 * haunch_t)


def _unify_float_side_paint(bm, slot_names, body_bbox=None):
    """Promote Dawn Float's secondary mid-side grey panels onto `paint` so liveries span the full side."""
    if "paint" not in slot_names:
        return
    paint_idx = slot_names.index("paint")
    side_slots = {slot_names.index(s) for s in ("trim", "chrome") if s in slot_names}
    if not side_slots:
        return
    x_min = body_bbox[0] if body_bbox else min(v.co.x for v in bm.verts)
    x_max = body_bbox[1] if body_bbox else max(v.co.x for v in bm.verts)
    bm.normal_update()
    for f in bm.faces:
        if f.material_index not in side_slots:
            continue
        c = f.calc_center_median()
        n = f.normal
        min_area = 0.0004 if c.z < 1.06 else 0.005
        if (
            (x_min + 0.16) < c.x < (x_max - 0.16)
            and abs(c.y) > 0.82
            and 0.54 < c.z < 1.24
            and abs(n.y) > 0.55
            and c.y * n.y > 0
            and f.calc_area() > min_area
        ):
            f.material_index = paint_idx


def _seal_front_grille(bm, slot_names, spec: CabSpec):
    """Replace recessed bright/interior faces behind open front grilles with opaque matte black radiator backing."""
    if "tyre" not in slot_names:
        slot_names.append("tyre")
    tyre_idx = slot_names.index("tyre")
    paint_idx = slot_names.index("paint")
    int_idx = slot_names.index("interior")
    trim_idx = slot_names.index("trim") if "trim" in slot_names else -1
    x_max = max(v.co.x for v in bm.verts)
    bm.normal_update()
    if spec.stem == "SM_Vehicle_Land_Sedan_02":
        for f in bm.faces:
            c = f.calc_center_median()
            if (
                f.material_index in (paint_idx, int_idx)
                and (x_max - 0.27) < c.x < (x_max - 0.14)
                and abs(c.y) < 0.46
                and 0.58 < c.z < 0.82
                and f.normal.x > 0.75
            ):
                f.material_index = tyre_idx
        _append_bm(bm, box((0.022, 0.86, 0.19), (x_max - 0.175, 0.0, 0.695)), "tyre", slot_names)
    elif spec.stem == "SM_Vehicle_Land_PickupTruck":
        grille_xs = (
            [
                v.co.x
                for f in bm.faces
                if f.material_index == trim_idx
                and 0.80 < f.calc_center_median().z < 1.18
                and abs(f.calc_center_median().y) < 0.45
                and f.calc_center_median().x > x_max - 0.45
                for v in f.verts
            ]
            if trim_idx >= 0
            else []
        )
        slat_back_x = min(grille_xs) if grille_xs else (x_max - 0.18)
        back_x = max(x_max - 0.34, min(x_max - 0.17, slat_back_x - 0.06))
        _append_bm(bm, box((0.024, 0.94, 0.38), (back_x, 0.0, 0.99)), "tyre", slot_names)


def _strip_hatch_cavity(bm, slot_names, cx_min, cx_max, x_min, x_max, fender_hw, z_max):
    """Clear fragmented FBX interior & undercarriage trim on Soho Hopper and seal belly cleanly."""
    int_idx = slot_names.index("interior")
    trim_idx = slot_names.index("trim")
    glass_idx = slot_names.index("glass")
    glass_polys = [[v.index for v in f.verts] for f in bm.faces if f.material_index == glass_idx]
    bm.verts.index_update()
    glass_bvh = BVHTree.FromPolygons([v.co for v in bm.verts], glass_polys) if glass_polys else None
    old_int = [
        f
        for f in bm.faces
        if (
            f.material_index == int_idx
            and (cx_min - 0.55) <= f.calc_center_median().x <= (cx_max + 0.12)
            and abs(f.calc_center_median().y) < fender_hw * 0.78
            and f.calc_center_median().z > 0.36
        )
        or (
            f.material_index == trim_idx
            and (
                (
                    (cx_min + 0.08) <= f.calc_center_median().x <= (cx_max - 0.14)
                    and abs(f.calc_center_median().y) < fender_hw * 0.72
                    and 0.38 < f.calc_center_median().z < z_max - 0.14
                    and (glass_bvh is None or (glass_bvh.find_nearest(f.calc_center_median())[3] or 99.0) > 0.045)
                )
                or (f.calc_center_median().z < 0.38 and abs(f.calc_center_median().y) < fender_hw * 0.78)
                or (f.normal.z < -0.5 and f.calc_center_median().z < 0.46)
            )
        )
    ]
    if old_int:
        bmesh.ops.delete(bm, geom=old_int, context="FACES")
    paint_idx = slot_names.index("paint")
    for f in bm.faces:
        if f.material_index in (glass_idx, trim_idx):
            c = f.calc_center_median()
            if c.z > 1.56 and -0.48 < c.x < 0.34 and abs(c.y) < 0.52:
                f.material_index = paint_idx
    _append_bm(
        bm,
        box((x_max - x_min - 0.65, fender_hw * 1.38, 0.02), ((x_max + x_min - 0.05) / 2, 0.0, 0.35)),
        "trim",
        slot_names,
    )


def _add_extras(bm, slot_names, spec: CabSpec, bbox, metrics_hints):
    x_min, x_max, fender_hw, z_max = bbox
    if spec.extra == "float_crewcab":
        bay_x0, bay_x1 = metrics_hints["bay_x0"], metrics_hints["bay_x1"]
        win_cx = (bay_x0 + bay_x1) / 2
        paint_idx = slot_names.index("paint")
        trim_idx = slot_names.index("trim")
        int_idx = slot_names.index("interior")
        glass_idx = slot_names.index("glass")
        uv = bm.loops.layers.uv.active or bm.loops.layers.uv.new("UVMap")
        bm.normal_update()

        def quad_corners(faces):
            vs = list({v for f in faces for v in f.verts})
            vs.sort(key=lambda v: v.co.z)
            bot = sorted(vs[:2], key=lambda v: v.co.x)
            top = sorted(vs[2:], key=lambda v: v.co.x)
            return bot[0], bot[1], top[1], top[0]

        def make_face(verts, slot_idx, want_dir, point_toward=None):
            try:
                nf = bm.faces.new(verts)
            except ValueError:
                return
            nf.material_index = slot_idx
            nf.normal_update()
            if point_toward is not None:
                if nf.normal.dot(point_toward - nf.calc_center_median()) < 0:
                    nf.normal_flip()
            elif nf.normal.dot(want_dir) < 0:
                nf.normal_flip()
            for lp in nf.loops:
                lp[uv].uv = (0.0, 0.0)

        for side in (1, -1):
            bay_faces = [
                f
                for f in bm.faces
                if (
                    abs(f.calc_center_median().x - win_cx) < 0.22
                    and 1.30 < f.calc_center_median().z < 1.68
                    and f.calc_center_median().y * side > 0.55
                    and abs(f.normal.y) > 0.70
                    and (max(v.co.x for v in f.verts) - min(v.co.x for v in f.verts)) > 0.35
                )
            ]
            outer_fs = [f for f in bay_faces if f.material_index == paint_idx and f.normal.y * side > 0]
            inner_fs = [
                f for f in bay_faces if f.material_index in (trim_idx, int_idx) and f.normal.y * side < 0
            ]
            if outer_fs:
                ov = quad_corners(outer_fs)
                ov_co = [v.co.copy() for v in ov]
                if inner_fs:
                    iv = quad_corners(inner_fs)
                    inner_slot = inner_fs[0].material_index
                    iv_co = [v.co.copy() for v in iv]
                else:
                    iv_co = [p - Vector((0.0, side * 0.055, 0.0)) for p in ov_co]
                    iv = [bm.verts.new(p) for p in iv_co]
                    inner_slot = int_idx

                def interp_panel(pts, u, v):
                    bot_p = pts[0].lerp(pts[1], u)
                    top_p = pts[3].lerp(pts[2], u)
                    return bot_p.lerp(top_p, v)

                z_o0, z_o1 = (ov_co[0].z + ov_co[1].z) / 2, (ov_co[2].z + ov_co[3].z) / 2
                z_i0, z_i1 = (iv_co[0].z + iv_co[1].z) / 2, (iv_co[2].z + iv_co[3].z) / 2
                wz0, wz1 = 1.258, 1.665
                u0, u1 = 0.08, 0.92
                vo0 = min(max((wz0 - z_o0) / max(0.05, z_o1 - z_o0), 0.05), 0.35)
                vo1 = min(max((wz1 - z_o0) / max(0.05, z_o1 - z_o0), 0.65), 0.92)
                vi0 = min(max((wz0 - z_i0) / max(0.05, z_i1 - z_i0), 0.05), 0.35)
                vi1 = min(max((wz1 - z_i0) / max(0.05, z_i1 - z_i0), 0.65), 0.95)

                bmesh.ops.delete(bm, geom=outer_fs + inner_fs, context="FACES_ONLY")
                stray_ledge = [
                    f
                    for f in bm.faces
                    if f.is_valid
                    and f.material_index == int_idx
                    and abs(f.calc_center_median().x - win_cx) < 0.22
                    and 1.28 < f.calc_center_median().z < 1.65
                    and f.calc_center_median().y * side > 0.62
                    and (max(v.co.x for v in f.verts) - min(v.co.x for v in f.verts)) > 0.35
                ]
                if stray_ledge:
                    bmesh.ops.delete(bm, geom=stray_ledge, context="FACES_ONLY")

                def window_loop(ua, ub, va, vb, du=0.055, dv=0.095):
                    return (
                        (ua + du, va),
                        (ub - du, va),
                        (ub, va + dv),
                        (ub, vb - dv),
                        (ub - du, vb),
                        (ua + du, vb),
                        (ua, vb - dv),
                        (ua, va + dv),
                    )

                ow = [bm.verts.new(interp_panel(ov_co, u, v)) for u, v in window_loop(u0, u1, vo0, vo1)]
                iw = [bm.verts.new(interp_panel(iv_co, u, v)) for u, v in window_loop(u0, u1, vi0, vi1)]
                out_dir = Vector((0.0, side, 0.0))
                in_dir = Vector((0.0, -side, 0.0))
                win_mid = sum((v.co for v in ow + iw), Vector()) / len(ow + iw)
                for k in range(4):
                    kn = (k + 1) % 4
                    e0, e1, e2 = 2 * k, 2 * k + 1, (2 * k + 2) % 8
                    make_face([ov[k], ov[kn], ow[e1], ow[e0]], paint_idx, out_dir)
                    make_face([ov[kn], ow[e2], ow[e1]], paint_idx, out_dir)
                    make_face([iv[k], iv[kn], iw[e1], iw[e0]], inner_slot, in_dir)
                    make_face([iv[kn], iw[e2], iw[e1]], inner_slot, in_dir)
                for k in range(8):
                    kn = (k + 1) % 8
                    make_face([ow[k], ow[kn], iw[kn], iw[k]], trim_idx, out_dir, point_toward=win_mid)

                gv = [bm.verts.new(ow[k].co.lerp(iw[k].co, 0.45)) for k in range(8)]
                make_face(gv, glass_idx, out_dir)

            bvh = BVHTree.FromBMesh(bm)
            hit = bvh.ray_cast((win_cx, side * 2.5, 1.1305), (0.0, -side, 0.0), 3.0)[0]
            y_mid = abs(hit.y) if hit is not None else fender_hw * 0.95
            _append_bm(
                bm,
                box((0.142, 0.024, 0.029), (bay_x0 + 0.14, side * (y_mid + 0.010), 1.1305)),
                "trim",
                slot_names,
            )

        stray_int = [
            f
            for f in bm.faces
            if f.material_index == int_idx
            and -0.36 < f.calc_center_median().x < 0.22
            and 1.26 < f.calc_center_median().z < 1.64
            and abs(f.calc_center_median().y) < fender_hw * 0.88
        ]
        if stray_int:
            bmesh.ops.delete(bm, geom=stray_int, context="FACES_ONLY")
        bm.normal_update()
        for f in bm.faces:
            if f.material_index == trim_idx:
                c = f.calc_center_median()
                if -2.62 < c.x < -0.95 and abs(c.y) < 0.79 and 0.71 < c.z < 0.94 and f.normal.z > -0.30:
                    f.material_index = paint_idx
    elif spec.extra == "cart_canopy":
        front_x = x_max
        # Strip raw airport-cart roof beacon pole above z=1.38 before mounting clean 4-post canopy
        pole_faces = [f for f in bm.faces if f.calc_center_median().z > 1.38]
        if pole_faces:
            bmesh.ops.delete(bm, geom=pole_faces, context="FACES")

        # Canopy roof with cream top shell & dark trim perimeter skirt (z=1.84..1.95)
        roof_back, roof_front = x_min + 0.24, front_x - 0.60
        roof_z0, roof_z1 = 1.84, 1.94
        canopy_pts = [
            (roof_back, roof_z0 + 0.01),
            (roof_back + 0.08, roof_z1),
            (roof_front - 0.08, roof_z1),
            (roof_front, roof_z0 + 0.01),
        ]
        _append_bm(bm, profile(canopy_pts, fender_hw * 0.88, bevel=0.02), "canvas", slot_names)
        _append_bm(
            bm,
            box((roof_front - roof_back - 0.04, fender_hw * 1.72, 0.036), ((roof_back + roof_front) / 2, 0, roof_z0 + 0.01)),
            "trim",
            slot_names,
        )

        # Solid front & rear tubular support posts anchored into cowl and rear deck + tilted windshield frame
        ws_bot_x, ws_bot_z = front_x - 0.44, 0.86
        ws_top_x, ws_top_z = roof_front - 0.04, roof_z0 + 0.01
        post_y = fender_hw * 0.76
        for side in (1, -1):
            p0 = Vector((ws_bot_x, side * post_y, ws_bot_z))
            p1 = Vector((ws_top_x, side * post_y, ws_top_z))
            d = p1 - p0
            post = cylinder(0.024, d.length, 6)
            bmesh.ops.rotate(post, matrix=Matrix.Rotation(math.atan2(d.x, d.z), 3, "Y"), verts=list(post.verts))
            bmesh.ops.translate(post, vec=(p0 + p1) / 2, verts=list(post.verts))
            _append_bm(bm, post, "trim", slot_names)

            rear_x = roof_back + 0.06
            _append_bm(bm, cylinder(0.024, roof_z0 - 0.74, 6, (rear_x, side * post_y, (roof_z0 + 0.74) / 2)), "trim", slot_names)
            _append_bm(bm, cylinder(0.020, roof_z0 - 0.82, 6, (-0.18, side * (fender_hw * 0.82), (roof_z0 + 0.82) / 2)), "trim", slot_names)

        # Framed windshield cross-rails + recessed glass pane
        _append_bm(bm, box((0.045, post_y * 2 + 0.03, 0.045), (ws_bot_x, 0, ws_bot_z + 0.015)), "trim", slot_names)
        _append_bm(bm, box((0.045, post_y * 2 + 0.03, 0.045), (ws_top_x, 0, ws_top_z - 0.01)), "trim", slot_names)
        gy = post_y - 0.015
        ws = quad(
            [
                (ws_bot_x, -gy, ws_bot_z + 0.02),
                (ws_bot_x, gy, ws_bot_z + 0.02),
                (ws_top_x, gy, ws_top_z - 0.015),
                (ws_top_x, -gy, ws_top_z - 0.015),
            ]
        )
        _append_bm(bm, ws, "glass", slot_names)
        # Framed rear weather-screen window between rear canopy posts so open shuttle has a proper roof envelope
        rear_x = roof_back + 0.06
        _append_bm(bm, box((0.04, post_y * 2 + 0.03, 0.04), (rear_x, 0, 1.18)), "trim", slot_names)
        _append_bm(bm, box((0.04, post_y * 2 + 0.03, 0.04), (rear_x, 0, ws_top_z - 0.01)), "trim", slot_names)
        rw = quad(
            [
                (rear_x, gy, 1.19),
                (rear_x, -gy, 1.19),
                (rear_x, -gy, ws_top_z - 0.015),
                (rear_x, gy, ws_top_z - 0.015),
            ]
        )
        _append_bm(bm, rw, "glass", slot_names)
        _append_bm(bm, box((0.55, 0.96, 0.24), (-0.55, 0, 0.56), bevel=0.03), "interior", slot_names)
    elif spec.extra == "pickup_rollbar":
        trim_idx = slot_names.index("trim")
        crumpled_tubs = [
            f
            for f in bm.faces
            if f.material_index == trim_idx
            and -2.18 < f.calc_center_median().x < -1.14
            and f.calc_center_median().z > 0.78
            and any(0.58 < abs(v.co.y) < 0.79 and 0.73 < v.co.z < 1.06 for v in f.verts)
        ]
        if crumpled_tubs:
            bmesh.ops.delete(bm, geom=crumpled_tubs, context="FACES_ONLY")
        cab_back = metrics_hints["cabin_rear"]
        rx = cab_back - 0.10
        hw = fender_hw * 0.79
        z_top = z_max - 0.05
        z_rail = 1.30
        _append_bm(bm, cylinder(0.044, hw * 2, 4, (rx, 0, z_top), axis="Y"), "chrome", slot_names)
        for side in (1, -1):
            _append_bm(bm, cylinder(0.04, z_top - z_rail, 4, (rx, side * hw, (z_top + z_rail) / 2)), "chrome", slot_names)
            p0 = Vector((rx, side * hw, z_top - 0.04))
            p1 = Vector((rx - 0.58, side * hw, z_rail + 0.02))
            d = p0 - p1
            brace = cylinder(0.036, d.length, 4)
            bmesh.ops.rotate(brace, matrix=Matrix.Rotation(math.atan2(d.x, d.z), 3, "Y"), verts=list(brace.verts))
            bmesh.ops.translate(brace, vec=(p0 + p1) / 2, verts=list(brace.verts))
            _append_bm(bm, brace, "chrome", slot_names)
            _append_bm(bm, box((0.98, 0.21, 0.26), (-1.66, side * 0.705, 0.87)), "trim", slot_names)
    elif spec.extra == "hatch_interior":
        light_slots = {
            slot_names.index(n)
            for n in ("light_brake", "light_indicator", "light_reverse", "paint")
            if n in slot_names
        }
        trim_idx = slot_names.index("trim") if "trim" in slot_names else -1
        if trim_idx >= 0:
            if light_slots:
                for f in bm.faces:
                    if f.material_index in light_slots:
                        c = f.calc_center_median()
                        if c.x < -1.84 and 0.960 < c.z < 1.185 and 0.605 < abs(c.y) < 0.875:
                            f.material_index = trim_idx
            arch_drop = [
                f
                for f in bm.faces
                if f.material_index == trim_idx
                and (c := f.calc_center_median()) is not None
                and 0.26 < c.z < 0.88
                and abs(c.y) > 0.80
                and (0.82 < c.x < 1.84 or -1.88 < c.x < -0.92)
            ]
            if arch_drop:
                bmesh.ops.delete(bm, geom=arch_drop, context="FACES")
                loose_v = [v for v in bm.verts if not v.link_faces]
                if loose_v:
                    bmesh.ops.delete(bm, geom=loose_v, context="VERTS")

        bvh = BVHTree.FromBMesh(bm)
        for side in (-1.0, 1.0):
            hit, _, _, _ = bvh.ray_cast(Vector((x_min - 0.5, side * 0.745, 1.072)), Vector((1.0, 0.0, 0.0)), 1.5)
            lx = (hit.x if hit is not None else -1.94) - 0.014
            cy = side * 0.745
            _append_bm(bm, box((0.036, 0.275, 0.235), (lx + 0.008, cy, 1.072)), "trim", slot_names)
            _append_bm(bm, box((0.034, 0.230, 0.066), (lx - 0.004, cy, 1.138)), "light_indicator", slot_names)
            _append_bm(bm, box((0.034, 0.230, 0.096), (lx - 0.004, cy, 1.030)), "light_brake", slot_names)
            _append_bm(bm, box((0.034, 0.090, 0.044), (lx - 0.009, cy, 1.012)), "light_reverse", slot_names)

            for ax in (1.330, -1.403):
                az, r_in, r_out = 0.360, 0.415, 0.545
                thetas = [math.pi - (math.pi * i / 6.0) for i in range(7)]
                outer = [(ax + r_out * math.cos(t), az + r_out * math.sin(t)) for t in thetas]
                inner = [(ax + r_in * math.cos(t), az + r_in * math.sin(t)) for t in reversed(thetas)]
                outer[0] = (ax - r_out, 0.30)
                outer[-1] = (ax + r_out, 0.30)
                inner[0] = (ax + r_in, 0.30)
                inner[-1] = (ax - r_in, 0.30)
                _append_bm(
                    bm,
                    extrude_contour(outer + inner, 0.135, center=(0.0, side * 0.90, 0.0), axis="Y"),
                    "trim",
                    slot_names,
                )

            _append_bm(bm, box((1.88, 0.12, 0.13), (-0.03, side * 0.905, 0.365)), "trim", slot_names)

        _append_bm(bm, box((3.56, 1.32, 0.14), (-0.03, 0.0, 0.38)), "trim", slot_names)
        for ax in (1.330, -1.403):
            _append_bm(bm, box((0.96, 1.40, 0.56), (ax, 0.0, 0.60)), "trim", slot_names)
        bmesh.ops.dissolve_limit(
            bm,
            angle_limit=math.radians(2.0),
            use_dissolve_boundaries=False,
            verts=list(bm.verts),
            edges=list(bm.edges),
            delimit={"MATERIAL", "UV", "SEAM"},
        )
    elif spec.extra == "promo_cruiser":
        if "tyre" not in slot_names:
            slot_names.append("tyre")
        paint_idx = slot_names.index("paint")
        trim_idx = slot_names.index("trim")
        int_idx = slot_names.index("interior")

        bm.normal_update()
        for f in bm.faces:
            c = f.calc_center_median()
            if (
                f.material_index == paint_idx
                and -1.05 < c.x < 0.72
                and abs(c.y) < fender_hw * 0.90
                and c.z > 1.18
                and (f.normal.z < -0.15 or f.normal.y * c.y < -0.05)
            ):
                f.material_index = int_idx
            elif (
                f.material_index == trim_idx
                and -0.25 < c.x < 1.15
                and 0.50 < c.z < 0.86
                and abs(c.y) > fender_hw * 0.86
                and abs(f.normal.y) > 0.82
            ):
                f.material_index = paint_idx
            elif f.material_index == trim_idx and c.x > x_max - 0.50 and c.z > 0.54:
                f.material_index = paint_idx
            elif f.material_index == trim_idx and c.x < x_min + 0.55 and c.z < 0.62:
                f.material_index = paint_idx
        for sname in ("light_head", "light_indicator"):
            if sname in slot_names:
                sidx = slot_names.index(sname)
                for f in bm.faces:
                    if f.material_index == sidx and f.calc_center_median().x > x_max - 0.55:
                        f.material_index = paint_idx
        for sname in ("light_brake", "light_indicator", "light_reverse"):
            if sname in slot_names:
                sidx = slot_names.index(sname)
                for f in bm.faces:
                    if f.material_index == sidx and f.calc_center_median().x < x_min + 0.65:
                        f.material_index = paint_idx

        # Measure front-door/A-pillar fender width, delete warped Charger front clip, and replace with crisp boxy nose
        cowl_ys = [abs(v.co.y) for v in bm.verts if 0.88 <= v.co.x <= 1.06 and 0.50 <= v.co.z <= 1.02]
        fw = min(1.00, max(cowl_ys)) if cowl_ys else min(fender_hw, 0.985)
        nose_x, cowl_x = 2.36, 0.90
        arch_x, arch_r, arch_z = 1.542, 0.455, 0.397

        glass_idx = slot_names.index("glass") if "glass" in slot_names else -1
        old_front = [
            f
            for f in bm.faces
            if f.material_index != glass_idx
            and (
                (f.calc_center_median().x > 1.06 and f.calc_center_median().z < 1.14)
                or (
                    f.material_index == paint_idx
                    and 0.72 < f.calc_center_median().z < 1.17
                    and max(v.co.x for v in f.verts) > 1.08
                )
            )
        ]
        if old_front:
            bmesh.ops.delete(bm, geom=old_front, context="FACES")
            loose_v = [v for v in bm.verts if not v.link_faces]
            if loose_v:
                bmesh.ops.delete(bm, geom=loose_v, context="VERTS")

        bvh = BVHTree.FromBMesh(bm)

        # Twin flat boxy front fenders + 9-pt semicircular front wheel-arch cutouts & dark arch flares
        arc_pts = []
        flare_out, flare_in = [], []
        for k in range(9):
            ang = math.pi * (1.0 - k / 8.0)
            ca, sa = math.cos(ang), math.sin(ang)
            arc_pts.append((arch_x + ca * arch_r, max(0.35, arch_z + sa * arch_r)))
            flare_out.append((arch_x + ca * (arch_r + 0.042), max(0.34, arch_z + sa * (arch_r + 0.042))))
        for k in range(8, -1, -1):
            ang = math.pi * (1.0 - k / 8.0)
            ca, sa = math.cos(ang), math.sin(ang)
            flare_in.append((arch_x + ca * (arch_r - 0.008), max(0.34, arch_z + sa * (arch_r - 0.008))))

        fender_pts = [
            (cowl_x, 0.34),
            *arc_pts,
            (nose_x, 0.42),
            (nose_x, 0.960),
            (cowl_x, 1.074),
        ]
        for side in (1, -1):
            _append_bm(bm, extrude_contour(fender_pts, 0.10, center=(0.0, side * (fw - 0.05), 0.0), axis="Y"), "paint", slot_names)
            _append_bm(bm, extrude_contour(flare_out + flare_in, 0.042, center=(0.0, side * (fw - 0.006), 0.0), axis="Y"), "trim", slot_names)

        # Dark wheel-well inner tubs / firewall + lower front valance
        _append_bm(bm, box((1.22, (fw - 0.16) * 2.0, 0.56), (1.56, 0.0, 0.64)), "trim", slot_names)
        _append_bm(bm, box((nose_x - 1.98, (fw - 0.01) * 2.0, 0.525), ((nose_x + 1.98) / 2.0, 0.0, 0.6925)), "paint", slot_names)

        # Clean single-piece 3-station 8-pt chamfered-crown lofted hood matching door beltline & windshield cowl
        hood_bm = bmesh.new()
        hood_stations = [
            (cowl_x, fw, fw - 0.085, 0.43, 0.86, 1.074, 1.132, 1.148),
            (2.26, fw, fw - 0.085, 0.43, 0.86, 0.968, 0.996, 1.014),
            (nose_x, fw, fw - 0.085, 0.43, 0.86, 0.960, 0.976, 0.986),
        ]
        rings = [
            [
                hood_bm.verts.new((sx, -y_out, z_bot)),
                hood_bm.verts.new((sx, y_out, z_bot)),
                hood_bm.verts.new((sx, y_out, z_side)),
                hood_bm.verts.new((sx, y_deck, z_deck)),
                hood_bm.verts.new((sx, y_crown, z_crown)),
                hood_bm.verts.new((sx, -y_crown, z_crown)),
                hood_bm.verts.new((sx, -y_deck, z_deck)),
                hood_bm.verts.new((sx, -y_out, z_side)),
            ]
            for sx, y_out, y_deck, y_crown, z_bot, z_side, z_deck, z_crown in hood_stations
        ]
        for i in range(len(rings) - 1):
            r0, r1 = rings[i], rings[i + 1]
            for j in range(8):
                jn = (j + 1) % 8
                hood_bm.faces.new([r0[j], r0[jn], r1[jn], r1[j]])
        hood_bm.faces.new(rings[-1])
        hood_bm.faces.new(list(reversed(rings[0])))
        bmesh.ops.recalc_face_normals(hood_bm, faces=hood_bm.faces)
        _append_bm(bm, hood_bm, "paint", slot_names)

        # Curved dark wiper-cowl filler strip hugging the windshield base below the wipers
        cowl_bm = bmesh.new()
        cowl_curve = [(-0.80, 0.88), (-0.62, 1.01), (-0.35, 1.09), (0.0, 1.12), (0.35, 1.09), (0.62, 1.01), (0.80, 0.88)]
        cowl_rings = [
            [
                cowl_bm.verts.new((x_ws - 0.10, cy_ws, 1.095)),
                cowl_bm.verts.new((x_ws + 0.012, cy_ws, 1.095)),
                cowl_bm.verts.new((x_ws + 0.012, cy_ws, 1.154)),
                cowl_bm.verts.new((x_ws - 0.10, cy_ws, 1.154)),
            ]
            for cy_ws, x_ws in cowl_curve
        ]
        for i in range(len(cowl_rings) - 1):
            r0, r1 = cowl_rings[i], cowl_rings[i + 1]
            for j in range(4):
                jn = (j + 1) % 4
                cowl_bm.faces.new([r0[j], r0[jn], r1[jn], r1[j]])
        cowl_bm.faces.new(cowl_rings[-1])
        cowl_bm.faces.new(list(reversed(cowl_rings[0])))
        bmesh.ops.recalc_face_normals(cowl_bm, faces=cowl_bm.faces)
        _append_bm(bm, cowl_bm, "trim", slot_names)

        # Classic chrome-framed slatted center grille mounted flush on flat nose plane (x = nose_x)
        _append_bm(bm, box((0.03, 0.76, 0.27), (nose_x + 0.005, 0.0, 0.74)), "tyre", slot_names)
        for gz in (0.59, 0.89):
            _append_bm(bm, box((0.05, 0.86, 0.042), (nose_x + 0.018, 0.0, gz)), "chrome", slot_names)
        for gy in (-0.408, 0.408):
            _append_bm(bm, box((0.05, 0.045, 0.34), (nose_x + 0.018, gy, 0.74)), "chrome", slot_names)
        for sz_bar in (0.64, 0.705, 0.775, 0.84):
            _append_bm(bm, box((0.035, 0.77, 0.018), (nose_x + 0.025, 0.0, sz_bar)), "trim", slot_names)
        _append_bm(bm, box((0.036, 0.028, 0.27), (nose_x + 0.027, 0.0, 0.74)), "trim", slot_names)

        # Layered chrome-framed retro headlight buckets & wrap-around amber turn corners
        for side in (1, -1):
            _append_bm(bm, box((0.06, 0.50, 0.25), (nose_x - 0.005, side * 0.69, 0.74)), "trim", slot_names)
            for hz in (0.615, 0.865):
                _append_bm(bm, box((0.048, 0.52, 0.022), (nose_x + 0.016, side * 0.69, hz)), "chrome", slot_names)
            _append_bm(bm, box((0.048, 0.022, 0.27), (nose_x + 0.016, side * 0.44, 0.74)), "chrome", slot_names)
            _append_bm(bm, box((0.045, 0.020, 0.23), (nose_x + 0.018, side * 0.78, 0.74)), "chrome", slot_names)
            _append_bm(bm, box((0.042, 0.30, 0.20), (nose_x + 0.014, side * 0.61, 0.74)), "light_head", slot_names)
            _append_bm(bm, box((0.15, 0.14, 0.20), (nose_x - 0.03, side * (fw - 0.06), 0.74)), "light_indicator", slot_names)
            for cz in (0.635, 0.845):
                _append_bm(bm, box((0.16, 0.15, 0.024), (nose_x - 0.03, side * (fw - 0.06), cz)), "trim", slot_names)

        # Chunky chrome front bumper + dark front plate backing pad + wrap-around returns + bumperettes
        _append_bm(
            bm,
            box((0.24, fw * 2.04, 0.15), (nose_x - 0.02, 0.0, 0.41), bevel=0.025),
            "chrome",
            slot_names,
        )
        _append_bm(bm, box((0.02, 0.50, 0.18), (nose_x + 0.105, 0.0, 0.41)), "trim", slot_names)
        for side in (1, -1):
            _append_bm(
                bm,
                box((0.36, 0.06, 0.14), (nose_x - 0.18, side * (fw + 0.005), 0.41)),
                "chrome",
                slot_names,
            )
            _append_bm(
                bm,
                box((0.11, 0.11, 0.24), (nose_x + 0.07, side * 0.43, 0.45)),
                "trim",
                slot_names,
            )

        # Promo back-shot matching rear fascia: raycast across rear width so tail face sits cleanly proud of curved quarters
        r_hits = [
            bvh.ray_cast((x_min - 0.5, ry, 0.74), (1.0, 0.0, 0.0), 3.0)[0]
            for ry in (-0.68, -0.35, 0.0, 0.35, 0.68)
        ]
        r_xs = [h.x for h in r_hits if h is not None]
        tail_x = min(r_xs) - 0.015 if r_xs else (x_min + 0.04)
        # Full squared rear tail fascia & flat trunk cap spanning seamlessly into side quarters
        _append_bm(bm, box((0.38, fender_hw * 1.84, 0.52), (tail_x + 0.18, 0.0, 0.755), bevel=0.022), "paint", slot_names)
        _append_bm(bm, box((0.52, fender_hw * 1.82, 0.05), (tail_x + 0.28, 0.0, 1.015)), "paint", slot_names)
        # Small dark slatted center panel between tail lights + slim chrome trunk badge
        _append_bm(bm, box((0.03, 0.54, 0.22), (tail_x - 0.005, 0.0, 0.75)), "tyre", slot_names)
        for rz in (0.685, 0.75, 0.815):
            _append_bm(bm, box((0.032, 0.52, 0.018), (tail_x - 0.016, 0.0, rz)), "trim", slot_names)
        _append_bm(bm, box((0.032, 0.026, 0.22), (tail_x - 0.017, 0.0, 0.75)), "trim", slot_names)
        _append_bm(bm, box((0.025, 0.12, 0.025), (tail_x - 0.014, 0.0, 0.92)), "chrome", slot_names)
        for side in (1, -1):
            _append_bm(bm, box((0.05, 0.52, 0.25), (tail_x + 0.004, side * 0.61, 0.75)), "trim", slot_names)
            _append_bm(bm, box((0.12, 0.15, 0.21), (tail_x + 0.025, side * 0.77, 0.75)), "light_brake", slot_names)
            _append_bm(bm, box((0.05, 0.17, 0.21), (tail_x - 0.016, side * 0.61, 0.75)), "light_indicator", slot_names)
            _append_bm(bm, box((0.05, 0.15, 0.21), (tail_x - 0.016, side * 0.45, 0.75)), "light_brake", slot_names)
            _append_bm(bm, box((0.045, 0.12, 0.040), (tail_x - 0.016, side * 0.45, 0.635)), "light_reverse", slot_names)
        _append_bm(
            bm,
            box((0.24, fender_hw * 1.98, 0.15), (tail_x + 0.01, 0.0, 0.41), bevel=0.025),
            "chrome",
            slot_names,
        )
        _append_bm(bm, box((0.02, 0.50, 0.18), (tail_x - 0.105, 0.0, 0.41)), "trim", slot_names)
        _append_bm(bm, box((0.24, fender_hw * 1.72, 0.10), (tail_x + 0.15, 0.0, 0.30)), "trim", slot_names)
        for side in (1, -1):
            _append_bm(
                bm,
                box((0.30, 0.06, 0.14), (tail_x + 0.14, side * (fender_hw * 0.96), 0.41)),
                "chrome",
                slot_names,
            )
            _append_bm(
                bm,
                box((0.11, 0.11, 0.24), (tail_x - 0.08, side * 0.43, 0.45)),
                "trim",
                slot_names,
            )
    elif spec.extra == "ecar_cladding":
        bvh = BVHTree.FromBMesh(bm)

        def _loft_strip(stations, slot_name):
            sbm = bmesh.new()
            s_rings = [
                [
                    sbm.verts.new((x0, sy, z0)),
                    sbm.verts.new((x1, sy, z0)),
                    sbm.verts.new((x1, sy, z1)),
                    sbm.verts.new((x0, sy, z1)),
                ]
                for sy, x0, x1, z0, z1 in stations
            ]
            for i in range(len(s_rings) - 1):
                r0, r1 = s_rings[i], s_rings[i + 1]
                for j in range(4):
                    jn = (j + 1) % 4
                    sbm.faces.new([r0[j], r0[jn], r1[jn], r1[j]])
            sbm.faces.new(s_rings[-1])
            sbm.faces.new(list(reversed(s_rings[0])))
            bmesh.ops.recalc_face_normals(sbm, faces=sbm.faces)
            _append_bm(bm, sbm, slot_name, slot_names)

        # 1. Lower EV battery-pack rocker skirts + 2. Slim wheel-arch flare lips
        for side in (1, -1):
            sill_hits = [
                bvh.ray_cast((sx, side * (fender_hw + 0.6), sz), (0.0, -side, 0.0), fender_hw + 1.0)[0]
                for sx in (-0.85, -0.35, 0.15, 0.65, 1.05)
                for sz in (0.28, 0.34)
            ]
            sill_ys = [abs(h.y) for h in sill_hits if h is not None and abs(h.y) > fender_hw * 0.60]
            sill_y = (sum(sill_ys) / len(sill_ys)) if sill_ys else fender_hw * 0.94
            _append_bm(
                bm,
                box((2.10, 0.065, 0.085), (0.10, side * (sill_y - 0.020), 0.255), bevel=0.014),
                "trim",
                slot_names,
            )

            for ax in (1.666, -1.477):
                arch_hits = [
                    bvh.ray_cast((ax, side * (fender_hw + 0.6), 0.78), (0.0, -side, 0.0), fender_hw + 1.0)[0],
                    bvh.ray_cast((ax - 0.30, side * (fender_hw + 0.6), 0.62), (0.0, -side, 0.0), fender_hw + 1.0)[0],
                    bvh.ray_cast((ax + 0.30, side * (fender_hw + 0.6), 0.62), (0.0, -side, 0.0), fender_hw + 1.0)[0],
                ]
                arch_ys = [abs(h.y) for h in arch_hits if h is not None and abs(h.y) > fender_hw * 0.60]
                arch_y = (sum(arch_ys) / len(arch_ys)) if arch_ys else fender_hw * 0.95
                r_in, r_out, az = 0.405, 0.452, 0.385
                flare_out, flare_in = [], []
                for k in range(9):
                    ang = math.pi * (1.0 - k / 8.0)
                    ca, sa = math.cos(ang), math.sin(ang)
                    flare_out.append((ax + ca * r_out, max(0.24, az + sa * r_out)))
                for k in range(8, -1, -1):
                    ang = math.pi * (1.0 - k / 8.0)
                    ca, sa = math.cos(ang), math.sin(ang)
                    flare_in.append((ax + ca * r_in, max(0.24, az + sa * r_in)))
                _append_bm(
                    bm,
                    extrude_contour(flare_out + flare_in, 0.040, center=(0.0, side * (arch_y - 0.008), 0.0), axis="Y"),
                    "trim",
                    slot_names,
                )

        # 3. Contoured EV front chin splitter + lower intake grille hugging exact nose curvature
        chin_ys = (-0.76, -0.56, -0.34, 0.0, 0.34, 0.56, 0.76)
        chin_stations = []
        for fy in chin_ys:
            h = bvh.ray_cast((x_max + 0.5, fy, 0.29), (-1.0, 0.0, 0.0), 2.0)[0]
            hx = h.x if h is not None else (x_max - 0.06 - 0.16 * (abs(fy) ** 2))
            taper = 0.015 if abs(fy) > 0.70 else 0.0
            chin_stations.append((fy, hx - 0.15, hx + 0.018, 0.195 + taper, 0.265 - taper))
        _loft_strip(chin_stations, "trim")

        grille_ys = (-0.54, -0.34, 0.0, 0.34, 0.54)
        grille_stations = []
        chrome_stations = []
        for fy in grille_ys:
            h = bvh.ray_cast((x_max + 0.5, fy, 0.36), (-1.0, 0.0, 0.0), 2.0)[0]
            hx = h.x if h is not None else (x_max - 0.06 - 0.14 * (abs(fy) ** 2))
            grille_stations.append((fy, hx - 0.07, hx + 0.012, 0.315, 0.410))
            if abs(fy) <= 0.46:
                chrome_stations.append((fy, hx - 0.03, hx + 0.018, 0.354, 0.372))
        _loft_strip(grille_stations, "trim")
        _loft_strip(chrome_stations, "chrome")

        # 4. Contoured lower rear diffuser valance hugging exact tail curvature
        tail_ys = (-0.74, -0.54, -0.32, 0.0, 0.32, 0.54, 0.74)
        rear_stations = []
        for ry in tail_ys:
            h = bvh.ray_cast((x_min - 0.5, ry, 0.30), (1.0, 0.0, 0.0), 2.0)[0]
            hx = h.x if h is not None else (x_min + 0.06 + 0.16 * (abs(ry) ** 2))
            taper = 0.018 if abs(ry) > 0.68 else 0.0
            rear_stations.append((ry, hx - 0.018, hx + 0.15, 0.205 + taper, 0.315 - taper))
        _loft_strip(rear_stations, "trim")
    elif spec.extra == "limo_front":
        if "tyre" not in slot_names:
            slot_names.append("tyre")
        paint_idx = slot_names.index("paint")
        glass_idx = slot_names.index("glass") if "glass" in slot_names else -1

        cowl_ys = [abs(v.co.y) for v in bm.verts if 1.60 <= v.co.x <= 1.78 and 0.45 <= v.co.z <= 0.96]
        fw = min(0.985, max(cowl_ys)) if cowl_ys else min(fender_hw, 0.979)
        nose_x, cowl_x = 3.16, 1.63
        arch_x, arch_r, arch_z = 2.306, 0.445, 0.389

        old_front = [
            f
            for f in bm.faces
            if f.material_index != glass_idx
            and (
                (f.calc_center_median().x > 1.80 and f.calc_center_median().z < 1.055)
                or (
                    f.material_index == paint_idx
                    and 0.66 < f.calc_center_median().z < 1.085
                    and max(v.co.x for v in f.verts) > 1.82
                )
            )
        ]
        if old_front:
            bmesh.ops.delete(bm, geom=old_front, context="FACES")
            loose_v = [v for v in bm.verts if not v.link_faces]
            if loose_v:
                bmesh.ops.delete(bm, geom=loose_v, context="VERTS")

        # Twin stately long front fenders + slim dark wheel-arch flare lips
        arc_pts, flare_out, flare_in = [], [], []
        for k in range(9):
            ang = math.pi * (1.0 - k / 8.0)
            ca, sa = math.cos(ang), math.sin(ang)
            arc_pts.append((arch_x + ca * arch_r, max(0.32, arch_z + sa * arch_r)))
            flare_out.append((arch_x + ca * (arch_r + 0.036), max(0.31, arch_z + sa * (arch_r + 0.036))))
        for k in range(8, -1, -1):
            ang = math.pi * (1.0 - k / 8.0)
            ca, sa = math.cos(ang), math.sin(ang)
            flare_in.append((arch_x + ca * (arch_r - 0.008), max(0.31, arch_z + sa * (arch_r - 0.008))))

        fender_pts = [
            (cowl_x, 0.29),
            *arc_pts,
            (nose_x, 0.25),
            (nose_x, 0.910),
            (cowl_x, 0.994),
        ]
        for side in (1, -1):
            _append_bm(bm, extrude_contour(fender_pts, 0.10, center=(0.0, side * (fw - 0.05), 0.0), axis="Y"), "paint", slot_names)
            _append_bm(bm, extrude_contour(flare_out + flare_in, 0.036, center=(0.0, side * (fw - 0.004), 0.0), axis="Y"), "trim", slot_names)

        # Dark wheel-well inner tubs / firewall + flat formal nose backing block
        _append_bm(bm, box((1.24, (fw - 0.16) * 2.0, 0.52), (2.30, 0.0, 0.58)), "trim", slot_names)
        _append_bm(bm, box((nose_x - 2.74, (fw - 0.01) * 2.0, 0.52), ((nose_x + 2.74) / 2.0, 0.0, 0.65)), "paint", slot_names)

        # Single-piece 3-station 8-pt sculpted luxury hood with raised cathedral center crest
        hood_bm = bmesh.new()
        hood_stations = [
            (cowl_x, fw, fw - 0.085, 0.34, 0.80, 0.994, 1.048, 1.063),
            (3.06, fw, fw - 0.085, 0.34, 0.80, 0.915, 0.946, 0.974),
            (nose_x, fw, fw - 0.085, 0.34, 0.80, 0.910, 0.928, 0.960),
        ]
        rings = [
            [
                hood_bm.verts.new((sx, -y_out, z_bot)),
                hood_bm.verts.new((sx, y_out, z_bot)),
                hood_bm.verts.new((sx, y_out, z_side)),
                hood_bm.verts.new((sx, y_deck, z_deck)),
                hood_bm.verts.new((sx, y_crown, z_crown)),
                hood_bm.verts.new((sx, -y_crown, z_crown)),
                hood_bm.verts.new((sx, -y_deck, z_deck)),
                hood_bm.verts.new((sx, -y_out, z_side)),
            ]
            for sx, y_out, y_deck, y_crown, z_bot, z_side, z_deck, z_crown in hood_stations
        ]
        for i in range(len(rings) - 1):
            r0, r1 = rings[i], rings[i + 1]
            for j in range(8):
                jn = (j + 1) % 8
                hood_bm.faces.new([r0[j], r0[jn], r1[jn], r1[j]])
        hood_bm.faces.new(rings[-1])
        hood_bm.faces.new(list(reversed(rings[0])))
        bmesh.ops.recalc_face_normals(hood_bm, faces=hood_bm.faces)
        _append_bm(bm, hood_bm, "paint", slot_names)

        # Curved dark wiper-cowl filler strip hugging stretched windshield base below wipers
        cowl_bm = bmesh.new()
        cowl_curve = [(-0.79, 1.61), (-0.62, 1.75), (-0.34, 1.83), (0.0, 1.86), (0.34, 1.83), (0.62, 1.75), (0.79, 1.61)]
        cowl_rings = [
            [
                cowl_bm.verts.new((x_ws - 0.10, cy_ws, 1.015)),
                cowl_bm.verts.new((x_ws + 0.012, cy_ws, 1.015)),
                cowl_bm.verts.new((x_ws + 0.012, cy_ws, 1.068)),
                cowl_bm.verts.new((x_ws - 0.10, cy_ws, 1.068)),
            ]
            for cy_ws, x_ws in cowl_curve
        ]
        for i in range(len(cowl_rings) - 1):
            r0, r1 = cowl_rings[i], cowl_rings[i + 1]
            for j in range(4):
                jn = (j + 1) % 4
                cowl_bm.faces.new([r0[j], r0[jn], r1[jn], r1[j]])
        cowl_bm.faces.new(cowl_rings[-1])
        cowl_bm.faces.new(list(reversed(cowl_rings[0])))
        bmesh.ops.recalc_face_normals(cowl_bm, faces=cowl_bm.faces)
        _append_bm(bm, cowl_bm, "trim", slot_names)

        # Tall Rolls-Royce Pantheon chrome waterfall grille + hood ornament
        _append_bm(bm, box((0.035, 0.60, 0.45), (nose_x + 0.015, 0.0, 0.705)), "tyre", slot_names)
        _append_bm(bm, box((0.075, 0.72, 0.055), (nose_x + 0.025, 0.0, 0.945), bevel=0.010), "chrome", slot_names)
        _append_bm(bm, box((0.068, 0.56, 0.024), (nose_x + 0.024, 0.0, 0.978)), "chrome", slot_names)
        _append_bm(bm, box((0.068, 0.70, 0.036), (nose_x + 0.022, 0.0, 0.465)), "chrome", slot_names)
        for side in (1, -1):
            _append_bm(bm, box((0.068, 0.048, 0.50), (nose_x + 0.022, side * 0.325, 0.705)), "chrome", slot_names)
        for gy in (-0.24, -0.16, -0.08, 0.0, 0.08, 0.16, 0.24):
            _append_bm(bm, box((0.032, 0.018, 0.45), (nose_x + 0.036, gy, 0.705)), "chrome", slot_names)
        _append_bm(bm, box((0.044, 0.044, 0.020), (nose_x + 0.018, 0.0, 0.996)), "chrome", slot_names)
        _append_bm(bm, box((0.032, 0.016, 0.056), (nose_x + 0.024, 0.0, 1.028), rot=("Y", 0.22)), "chrome", slot_names)

        # Sleek wide luxury executive LED headlamps + wrap-around corner indicators
        for side in (1, -1):
            _append_bm(bm, box((0.060, 0.52, 0.175), (nose_x - 0.002, side * 0.66, 0.78)), "trim", slot_names)
            _append_bm(bm, box((0.044, 0.42, 0.125), (nose_x + 0.012, side * 0.64, 0.78)), "light_head", slot_names)
            for hz in (0.695, 0.865):
                _append_bm(bm, box((0.048, 0.52, 0.020), (nose_x + 0.016, side * 0.66, hz)), "chrome", slot_names)
            _append_bm(bm, box((0.045, 0.020, 0.18), (nose_x + 0.016, side * 0.415, 0.78)), "chrome", slot_names)
            _append_bm(bm, box((0.14, 0.12, 0.125), (nose_x - 0.035, side * (fw - 0.048), 0.78)), "light_indicator", slot_names)
            for cz in (0.71, 0.85):
                _append_bm(bm, box((0.15, 0.13, 0.020), (nose_x - 0.035, side * (fw - 0.048), cz)), "trim", slot_names)

        # Integrated body-colored luxury lower bumper apron + full-width chrome blade + corner DRLs + plate pad
        _append_bm(bm, box((0.18, fw * 1.98, 0.20), (nose_x - 0.02, 0.0, 0.35), bevel=0.022), "paint", slot_names)
        _append_bm(bm, box((0.035, 1.66, 0.095), (nose_x + 0.058, 0.0, 0.295)), "tyre", slot_names)
        _append_bm(bm, box((0.038, fw * 1.96, 0.026), (nose_x + 0.068, 0.0, 0.418)), "chrome", slot_names)
        for side in (1, -1):
            _append_bm(bm, box((0.30, 0.032, 0.026), (nose_x - 0.10, side * (fw + 0.004), 0.418)), "chrome", slot_names)
            _append_bm(bm, box((0.032, 0.22, 0.072), (nose_x + 0.056, side * 0.70, 0.295)), "chrome", slot_names)
            _append_bm(bm, box((0.036, 0.18, 0.050), (nose_x + 0.062, side * 0.70, 0.295)), "light_head", slot_names)
        _append_bm(bm, box((0.022, 0.48, 0.14), (nose_x + 0.074, 0.0, 0.35)), "trim", slot_names)
