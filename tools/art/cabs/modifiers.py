"""Per-cab silhouette shaping, grille seals, crew-cab cutouts, authored interiors, and fascia additions."""

import os
import sys

import bmesh
from mathutils import Vector
from mathutils.bvhtree import BVHTree

_ART_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
if _ART_DIR not in sys.path:
    sys.path.insert(0, _ART_DIR)

from common import box, cylinder, profile, quad  # noqa: E402

from cabs.mesh_ops import _append_bm  # noqa: E402
from cabs.specs import CabSpec  # noqa: E402


def _boxify_cruiser(bm):
    """Lift and square up Strand Cruiser's hood, fenders, front nose corners, and greenhouse shoulders."""

    def smoothstep(e0, e1, t):
        u = min(max((t - e0) / (e1 - e0), 0.0), 1.0)
        return u * u * (3.0 - 2.0 * u)

    for v in bm.verts:
        front_t = smoothstep(0.90, 2.35, v.co.x)
        upper_f = smoothstep(0.55, 0.92, v.co.z)
        v.co.z += 0.07 * front_t * upper_f
        front_corner = (
            smoothstep(1.55, 2.38, v.co.x) * smoothstep(0.35, 0.88, abs(v.co.y)) * smoothstep(0.32, 0.95, v.co.z)
        )
        v.co.x += 0.16 * front_corner
        if abs(v.co.y) > 0.35:
            sign_y = 1.0 if v.co.y > 0 else -1.0
            shoulder_t = smoothstep(1.00, 1.58, v.co.z) * smoothstep(0.35, 0.72, abs(v.co.y))
            corner_t = smoothstep(1.45, 2.35, abs(v.co.x)) * smoothstep(0.40, 0.80, v.co.z)
            v.co.y += sign_y * (0.065 * shoulder_t + 0.045 * corner_t)


def _boxify_ecar(bm):
    """Square up Shoreditch Volt's droopy hood, fastback rear, pinched corners & sloped tumblehome."""

    def smoothstep(e0, e1, t):
        u = min(max((t - e0) / (e1 - e0), 0.0), 1.0)
        return u * u * (3.0 - 2.0 * u)

    for v in bm.verts:
        front_t = smoothstep(0.95, 2.35, v.co.x)
        upper_f = smoothstep(0.58, 0.90, v.co.z)
        v.co.z += 0.13 * front_t * upper_f
        front_corner = (
            smoothstep(1.65, 2.40, v.co.x) * smoothstep(0.45, 0.90, abs(v.co.y)) * smoothstep(0.38, 0.92, v.co.z)
        )
        v.co.x += 0.07 * front_corner

        rear_t = smoothstep(-1.10, -2.35, v.co.x)
        upper_r = smoothstep(0.68, 1.15, v.co.z)
        v.co.z += 0.08 * rear_t * upper_r
        fastback_t = smoothstep(-0.70, -2.10, v.co.x) * smoothstep(0.85, 1.48, v.co.z)
        v.co.z += 0.11 * fastback_t

        if abs(v.co.y) > 0.35:
            sign_y = 1.0 if v.co.y > 0 else -1.0
            corner_t = smoothstep(1.35, 2.35, abs(v.co.x)) * smoothstep(0.42, 0.80, v.co.z)
            shoulder_t = smoothstep(0.92, 1.48, v.co.z) * smoothstep(0.35, 0.72, abs(v.co.y))
            v.co.y += sign_y * (0.080 * corner_t + 0.095 * shoulder_t)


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

                ow = [bm.verts.new(interp_panel(ov_co, u, v)) for u, v in ((u0, vo0), (u1, vo0), (u1, vo1), (u0, vo1))]
                iw = [bm.verts.new(interp_panel(iv_co, u, v)) for u, v in ((u0, vi0), (u1, vi0), (u1, vi1), (u0, vi1))]
                out_dir = Vector((0.0, side, 0.0))
                in_dir = Vector((0.0, -side, 0.0))
                win_mid = sum((v.co for v in ow + iw), Vector()) / 8.0
                for k in range(4):
                    kn = (k + 1) % 4
                    make_face([ov[k], ov[kn], ow[kn], ow[k]], paint_idx, out_dir)
                    make_face([iv[k], iv[kn], iw[kn], iw[k]], inner_slot, in_dir)
                    make_face([ow[k], ow[kn], iw[kn], iw[k]], trim_idx, out_dir, point_toward=win_mid)

                gv = [bm.verts.new(ow[k].co.lerp(iw[k].co, 0.45)) for k in range(4)]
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

        _append_bm(bm, box((0.36, fender_hw * 1.32, 0.16), (win_cx, 0.0, 0.72), bevel=0.02), "interior", slot_names)
        _append_bm(bm, box((0.12, fender_hw * 1.30, 0.42), (bay_x0 + 0.08, 0.0, 0.98), bevel=0.02), "interior", slot_names)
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
    elif spec.extra == "tuktuk_canopy":
        front_x = x_max
        _append_bm(bm, box((0.72, 0.48, 0.66), (front_x - 0.28, 0, 0.56), bevel=0.08), "paint", slot_names)
        _append_bm(bm, box((0.52, 0.32, 0.24), (front_x - 0.12, 0, 0.34), bevel=0.05), "trim", slot_names)
        _append_bm(bm, cylinder(0.11, 0.08, 10, (front_x + 0.05, 0, 0.72), axis="X"), "chrome", slot_names)
        _append_bm(bm, cylinder(0.085, 0.09, 10, (front_x + 0.06, 0, 0.72), axis="X"), "light_head", slot_names)
        canopy_pts = [
            (x_min + 0.04, z_max - 0.14),
            (x_min + 0.14, z_max),
            (front_x - 0.54, z_max),
            (front_x - 0.46, z_max - 0.10),
        ]
        _append_bm(bm, profile(canopy_pts, fender_hw * 0.88, bevel=0.025), "canvas", slot_names)
        pole_top = z_max - 0.04
        for px, py in ((front_x - 0.48, fender_hw * 0.76), (front_x - 0.48, -fender_hw * 0.76)):
            _append_bm(bm, cylinder(0.024, pole_top - 0.85, 6, (px, py, (pole_top + 0.85) / 2)), "trim", slot_names)
        for px, py in ((x_min + 0.36, fender_hw * 0.86), (x_min + 0.36, -fender_hw * 0.86)):
            _append_bm(bm, cylinder(0.024, pole_top - 0.62, 6, (px, py, (pole_top + 0.62) / 2)), "trim", slot_names)
        ws = quad([(front_x - 0.25, -0.52, 0.90), (front_x - 0.25, 0.52, 0.90), (front_x - 0.50, 0.50, z_max - 0.06), (front_x - 0.50, -0.50, z_max - 0.06)])
        _append_bm(bm, ws, "glass", slot_names)
        for side in (1, -1):
            curtain = quad([(x_min + 0.22, side * (fender_hw * 0.80), z_max - 0.30), (-0.15, side * (fender_hw * 0.80), z_max - 0.30), (-0.15, side * (fender_hw * 0.78), z_max - 0.06), (x_min + 0.22, side * (fender_hw * 0.78), z_max - 0.06)])
            if side < 0:
                bmesh.ops.reverse_faces(curtain, faces=curtain.faces)
            _append_bm(bm, curtain, "glass", slot_names)
        _append_bm(bm, box((0.55, 0.96, 0.28), (-0.55, 0, 0.54), bevel=0.04), "interior", slot_names)
        _append_bm(bm, box((0.28, 0.88, 0.32), (front_x - 0.45, 0, 0.80), bevel=0.03), "interior", slot_names)
    elif spec.extra == "pickup_rollbar":
        cab_back = metrics_hints["cabin_rear"]
        hw = fender_hw * 0.80
        _append_bm(bm, cylinder(0.045, hw * 2, 8, (cab_back - 0.14, 0, z_max - 0.05), axis="Y"), "chrome", slot_names)
        for side in (1, -1):
            _append_bm(bm, cylinder(0.04, 0.58, 8, (cab_back - 0.14, side * hw, z_max - 0.34)), "chrome", slot_names)
    elif spec.extra == "hatch_interior":
        cx_min = metrics_hints["cx_min"]
        cx_max = metrics_hints["cx_max"]
        sx_pos = metrics_hints["seat_x"]
        sy_pos = metrics_hints["seat_y"]
        sz_pos = metrics_hints["seat_z"]
        floor_x0 = max(x_min + 0.24, cx_min + 0.10)
        floor_x1 = min(cx_max - 0.12, x_max - 0.65)
        _append_bm(
            bm,
            box((max(0.50, floor_x1 - floor_x0), fender_hw * 1.36, 0.06), ((floor_x1 + floor_x0) / 2, 0.0, 0.44)),
            "interior",
            slot_names,
        )
        _append_bm(bm, box((0.28, fender_hw * 1.40, 0.28), (cx_max - 0.14, 0.0, 0.98)), "interior", slot_names)
        _append_bm(bm, box((0.14, 0.36, 0.09), (cx_max - 0.16, sy_pos, 1.14)), "trim", slot_names)
        _append_bm(
            bm,
            box((max(0.28, cx_max - sx_pos + 0.16), 0.18, 0.22), ((cx_max + sx_pos) / 2 - 0.05, 0.0, 0.58)),
            "interior",
            slot_names,
        )
        for sy in (sy_pos, -sy_pos):
            _append_bm(bm, box((0.40, 0.38, 0.12), (sx_pos, sy, sz_pos - 0.06)), "interior", slot_names)
            _append_bm(
                bm,
                box((0.12, 0.36, 0.44), (sx_pos - 0.18, sy, sz_pos + 0.16), rot=("Y", -0.18)),
                "interior",
                slot_names,
            )
            _append_bm(bm, box((0.10, 0.20, 0.14), (sx_pos - 0.22, sy, sz_pos + 0.43)), "trim", slot_names)
        rear_x = max(floor_x0 + 0.32, sx_pos - 0.86)
        _append_bm(bm, box((0.40, fender_hw * 1.26, 0.13), (rear_x, 0.0, sz_pos - 0.04)), "interior", slot_names)
        _append_bm(
            bm,
            box((0.13, fender_hw * 1.24, 0.44), (rear_x - 0.18, 0.0, sz_pos + 0.18), rot=("Y", -0.16)),
            "interior",
            slot_names,
        )
        for hy in (-fender_hw * 0.38, fender_hw * 0.38):
            _append_bm(bm, box((0.10, 0.20, 0.14), (rear_x - 0.22, hy, sz_pos + 0.44)), "trim", slot_names)
        cargo_x0 = max(x_min + 0.28, cx_min + 0.14)
        cargo_x1 = rear_x - 0.24
        if cargo_x1 - cargo_x0 > 0.12:
            _append_bm(
                bm,
                box((cargo_x1 - cargo_x0, fender_hw * 1.28, 0.06), ((cargo_x1 + cargo_x0) / 2, 0.0, 0.96)),
                "trim",
                slot_names,
            )
        paint_idx = slot_names.index("paint")
        rxs = [
            v.co.x
            for f in bm.faces
            if f.material_index == paint_idx
            for v in f.verts
            if v.co.z > z_max - 0.09 and abs(v.co.y) < 0.42
        ]
        if rxs:
            hx0 = min(rxs) + 0.18
            hx1 = max(rxs) - 0.18
            if hx1 - hx0 > 0.25:
                _append_bm(
                    bm,
                    box((hx1 - hx0, fender_hw * 0.90, 0.03), ((hx1 + hx0) / 2, 0.0, z_max - 0.08)),
                    "trim",
                    slot_names,
                )
    elif spec.extra == "promo_cruiser":
        if "tyre" not in slot_names:
            slot_names.append("tyre")
        paint_idx = slot_names.index("paint")
        trim_idx = slot_names.index("trim")
        bm.normal_update()
        for f in bm.faces:
            c = f.calc_center_median()
            if (
                f.material_index == trim_idx
                and -0.25 < c.x < 1.15
                and 0.50 < c.z < 0.86
                and abs(c.y) > fender_hw * 0.86
                and abs(f.normal.y) > 0.82
            ):
                f.material_index = paint_idx
            elif f.material_index == trim_idx and c.x > x_max - 0.50 and c.z > 0.54:
                f.material_index = paint_idx
        for sname in ("light_head", "light_indicator"):
            if sname in slot_names:
                sidx = slot_names.index(sname)
                for f in bm.faces:
                    if f.material_index == sidx and f.calc_center_median().x > x_max - 0.55:
                        f.material_index = paint_idx
        bvh = BVHTree.FromBMesh(bm)
        hit = bvh.ray_cast((x_max + 0.5, 0.0, 0.75), (-1.0, 0.0, 0.0), 3.0)[0]
        nose_x = hit.x if hit is not None else (x_max - 0.08)
        _append_bm(bm, box((0.30, fender_hw * 1.94, 0.44), (nose_x - 0.14, 0.0, 0.72), bevel=0.018), "paint", slot_names)
        _append_bm(bm, box((0.03, 0.76, 0.27), (nose_x + 0.005, 0.0, 0.74)), "tyre", slot_names)
        for gz in (0.59, 0.89):
            _append_bm(bm, box((0.05, 0.86, 0.042), (nose_x + 0.018, 0.0, gz)), "chrome", slot_names)
        for gy in (-0.408, 0.408):
            _append_bm(bm, box((0.05, 0.045, 0.34), (nose_x + 0.018, gy, 0.74)), "chrome", slot_names)
        for sz_bar in (0.64, 0.705, 0.775, 0.84):
            _append_bm(bm, box((0.035, 0.77, 0.018), (nose_x + 0.025, 0.0, sz_bar)), "trim", slot_names)
        _append_bm(bm, box((0.036, 0.028, 0.27), (nose_x + 0.027, 0.0, 0.74)), "trim", slot_names)
        for side in (1, -1):
            _append_bm(bm, box((0.05, 0.44, 0.25), (nose_x - 0.005, side * 0.67, 0.74)), "trim", slot_names)
            _append_bm(bm, box((0.05, 0.30, 0.21), (nose_x + 0.015, side * 0.60, 0.74)), "light_head", slot_names)
            _append_bm(bm, box((0.14, 0.13, 0.21), (nose_x - 0.03, side * 0.82, 0.74)), "light_indicator", slot_names)
        _append_bm(
            bm,
            box((0.24, fender_hw * 1.98, 0.15), (nose_x - 0.02, 0.0, 0.41), bevel=0.025),
            "chrome",
            slot_names,
        )
        for side in (1, -1):
            _append_bm(
                bm,
                box((0.11, 0.11, 0.24), (nose_x + 0.07, side * 0.43, 0.45), bevel=0.015),
                "trim",
                slot_names,
            )
