"""Parametric simple-cube cabin interior replacement for Synty FBX cab bodies."""

import bmesh
from mathutils.bvhtree import BVHTree

from common import box  # noqa: E402

from cabs.mesh_ops import _append_bm  # noqa: E402
from cabs.specs import CabSpec  # noqa: E402


def _glass_extents(bm, glass_idx, bbox):
    x_min, x_max, fender_hw, z_max = bbox
    g_verts = [v.co for f in bm.faces if f.material_index == glass_idx for v in f.verts] if glass_idx >= 0 else []
    if not g_verts:
        return x_min * 0.45, x_max * 0.40, 0.90, z_max - 0.12, fender_hw * 0.85, []
    return (
        min(v.x for v in g_verts),
        max(v.x for v in g_verts),
        min(v.z for v in g_verts),
        max(v.z for v in g_verts),
        max(abs(v.y) for v in g_verts),
        g_verts,
    )


def strip_fbx_cabin(bm, slot_names, cabin_bounds, bbox, spec: CabSpec):
    """Strip fragmented Synty FBX seats, dash, console, and hanging ceiling debris while keeping exterior/window frames."""
    x_min, x_max, fender_hw, z_max = bbox
    paint_idx = slot_names.index("paint")
    trim_idx = slot_names.index("trim")
    int_idx = slot_names.index("interior")
    glass_idx = slot_names.index("glass") if "glass" in slot_names else -1

    gx_min, gx_max, belt_z, roof_z, glass_hw, _ = _glass_extents(bm, glass_idx, bbox)
    glass_polys = [[v.index for v in f.verts] for f in bm.faces if f.material_index == glass_idx] if glass_idx >= 0 else []
    bm.verts.index_update()
    glass_bvh = BVHTree.FromPolygons([v.co for v in bm.verts], glass_polys) if glass_polys else None

    cockpit_x0 = -1.12 if spec.open_top else gx_min
    inner_y = min(fender_hw * 0.74, max(0.45, glass_hw - 0.03))
    ceil_cut = (belt_z + 0.14) if spec.open_top else (roof_z - 0.12)

    bm.normal_update()
    drop = []
    for f in bm.faces:
        c = f.calc_center_median()
        if f.material_index == int_idx:
            # Keep window/A-pillar perimeter gaskets that sit flush on the exterior glass edge
            if abs(c.y) > max(inner_y * 1.04, glass_hw - 0.02) and c.z >= belt_z - 0.02:
                f.material_index = trim_idx
                continue
            drop.append(f)
        elif f.material_index == trim_idx:
            in_inner_trim = (
                (cockpit_x0 + 0.08) <= c.x <= (gx_max - 0.14)
                and abs(c.y) < inner_y * 0.94
                and 0.34 < c.z < ceil_cut
                and (glass_bvh is None or (glass_bvh.find_nearest(c)[3] or 99.0) > 0.045)
            )
            is_suv_belly = spec.stem == "SM_Vehicle_Land_SUV" and (
                (c.z < 0.38 and abs(c.y) < fender_hw * 0.78)
                or (f.normal.z < -0.5 and c.z < 0.46)
            )
            if in_inner_trim or is_suv_belly:
                drop.append(f)

    if drop:
        bmesh.ops.delete(bm, geom=drop, context="FACES")

    if spec.stem == "SM_Vehicle_Land_SUV":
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

    if not spec.open_top:
        bm.normal_update()
        for f in bm.faces:
            if f.material_index != paint_idx:
                continue
            c = f.calc_center_median()
            n = f.normal
            if (
                (gx_min + 0.06) < c.x < (gx_max - 0.06)
                and abs(c.y) < fender_hw * 0.88
                and c.z > belt_z + 0.04
                and (n.z < -0.18 or (abs(c.y) < inner_y and n.y * c.y < -0.10))
            ):
                f.material_index = int_idx

    loose_v = [v for v in bm.verts if not v.link_faces]
    if loose_v:
        bmesh.ops.delete(bm, geom=loose_v, context="VERTS")


def build_cube_interior(bm, slot_names, spec: CabSpec, bbox, cabin_bounds, sw_loc, seat_pos):
    """Build a crisp, sealed vehicle interior made strictly out of simple cubes (`box(...)`)."""
    x_min, x_max, fender_hw, z_max = bbox
    glass_idx = slot_names.index("glass") if "glass" in slot_names else -1
    gx_min, gx_max, belt_z, roof_z, glass_hw, g_verts = _glass_extents(bm, glass_idx, bbox)
    sx, sy, sz = seat_pos

    cab_hw = max(0.46, min(fender_hw - 0.13, glass_hw - 0.04))
    x_front = min(gx_max - (0.06 if spec.open_top else 0.08), sw_loc[0] + 0.34)
    if spec.open_top:
        x_back = -1.06
    elif spec.stem in ("SM_Vehicle_Land_PickupTruck", "SM_Vehicle_Land_Farm_Truck"):
        x_back = gx_min + 0.08
    elif spec.stem in ("SM_Vehicle_Land_SUV", "SM_Vehicle_Land_Van"):
        x_back = gx_min + 0.14
    else:
        x_back = max(gx_min + 0.18, x_min + 0.45)
    if x_front - x_back < 0.70:
        x_back = x_front - 0.70

    low_body = min(
        (v.co.z for v in bm.verts if x_back <= v.co.x <= x_front and abs(v.co.y) < cab_hw and v.co.z > 0.14),
        default=0.28,
    )
    floor_z = max(0.28, low_body + 0.06, min(sz - 0.22, belt_z - 0.50))
    floor_z = min(floor_z, sz - 0.12)

    cab_len = x_front - x_back
    cab_cx = (x_back + x_front) / 2.0

    # 1. Floor pan cube
    _append_bm(bm, box((cab_len, cab_hw * 1.90, 0.05), (cab_cx, 0.0, floor_z)), "interior", slot_names)

    # 2. Cabin perimeter seal cubes (open-top kick panels + rear bulkhead where no parcel shelf seals the trunk)
    is_limo = spec.stretch >= 1.2
    is_van = spec.stem == "SM_Vehicle_Land_Van"
    is_truck = spec.stem in ("SM_Vehicle_Land_PickupTruck", "SM_Vehicle_Land_Farm_Truck")

    if spec.open_top:
        fw_top = max(floor_z + 0.22, belt_z - 0.06)
        _append_bm(
            bm,
            box((0.08, cab_hw * 1.80, fw_top - floor_z), (x_front - 0.04, 0.0, (floor_z + fw_top) / 2.0)),
            "interior",
            slot_names,
        )
        kick_top = max(floor_z + 0.16, min(belt_z - 0.08, floor_z + 0.32))
        for side in (1, -1):
            _append_bm(
                bm,
                box((max(0.20, cab_len - 0.06), 0.04, kick_top - floor_z), (cab_cx, side * cab_hw * 0.94, (floor_z + kick_top) / 2.0)),
                "interior",
                slot_names,
            )

    # 3. Full-height dashboard/firewall cube + gauge binnacle + center console tunnel cubes
    dash_x = min(x_front - 0.14, sw_loc[0] + 0.14)
    dash_bot = floor_z
    dash_top = max(dash_bot + 0.24, min(belt_z - 0.03, sw_loc[2] + 0.06))
    _append_bm(
        bm,
        box((0.28, cab_hw * 1.82, dash_top - dash_bot), (dash_x, 0.0, (dash_bot + dash_top) / 2.0)),
        "interior",
        slot_names,
    )
    _append_bm(bm, box((0.14, 0.34, 0.07), (dash_x - 0.02, sy, dash_top + 0.03)), "trim", slot_names)

    con_x0 = sx - 0.22
    con_x1 = max(con_x0 + 0.18, dash_x - 0.06)
    con_top = max(floor_z + 0.12, min(belt_z - 0.14, sz + 0.05))
    _append_bm(
        bm,
        box((con_x1 - con_x0, 0.18, con_top - floor_z), ((con_x0 + con_x1) / 2.0, 0.0, (floor_z + con_top) / 2.0)),
        "interior",
        slot_names,
    )

    # 4. Pair of front simple-cube seats (cushion + tilted backrest + headrest)
    seat_ceil = (belt_z + 0.02) if spec.open_top else (roof_z - 0.24)
    back_h = min(0.44, max(0.28, seat_ceil - sz))
    hr_ceil = (belt_z + 0.10) if spec.open_top else (roof_z - 0.14)
    hr_z = min(hr_ceil, sz + back_h + 0.05)
    seat_y_off = min(abs(sy), max(0.22, cab_hw - 0.24))
    for side_y in (-seat_y_off, seat_y_off):
        _append_bm(bm, box((0.40, 0.38, 0.11), (sx, side_y, sz - 0.055)), "interior", slot_names)
        _append_bm(
            bm,
            box((0.11, 0.36, back_h), (sx - 0.18, side_y, sz + back_h * 0.44), rot=("Y", -0.16)),
            "interior",
            slot_names,
        )
        _append_bm(bm, box((0.09, 0.20, 0.11), (sx - 0.22, side_y, hr_z)), "trim", slot_names)

    # 5. Rear seating cubes (tailored to stretch limo, multi-row van, or standard 4/5-seat cabin)
    rear_back_h = min(0.44, max(0.28, seat_ceil - sz))
    rear_hr_z = min(hr_ceil, sz + rear_back_h + 0.05)
    bench_w = cab_hw * 1.68

    def _add_bench(rx, width, bz):
        _append_bm(bm, box((0.40, width, 0.12), (rx, 0.0, bz - 0.05)), "interior", slot_names)
        _append_bm(
            bm,
            box((0.12, max(0.30, width - 0.02), rear_back_h), (rx - 0.18, 0.0, bz + rear_back_h * 0.44), rot=("Y", -0.14)),
            "interior",
            slot_names,
        )
        hr_off = min(0.42, width * 0.28)
        for hy in (-hr_off, hr_off):
            _append_bm(bm, box((0.09, 0.20, 0.11), (rx - 0.22, hy, rear_hr_z)), "trim", slot_names)

    if is_limo:
        rear_x = max(x_back + 0.34, sx - 2.25)
        _add_bench(rear_x, bench_w, sz)
        # Side VIP lounge bench facing across the rear saloon
        lounge_x0 = rear_x + 0.36
        lounge_x1 = sx - 0.56
        if lounge_x1 - lounge_x0 > 0.35:
            l_len = lounge_x1 - lounge_x0
            l_cx = (lounge_x0 + lounge_x1) / 2.0
            ly = -cab_hw * 0.68
            _append_bm(bm, box((l_len, 0.38, 0.12), (l_cx, ly, sz - 0.05)), "interior", slot_names)
            _append_bm(bm, box((l_len, 0.12, rear_back_h), (l_cx, ly - 0.16, sz + rear_back_h * 0.42)), "interior", slot_names)
        # Slim privacy divider behind front seats
        div_x = sx - 0.38
        div_top = max(floor_z + 0.24, belt_z - 0.06)
        _append_bm(
            bm,
            box((0.08, cab_hw * 1.66, div_top - floor_z), (div_x, 0.0, (floor_z + div_top) / 2.0)),
            "interior",
            slot_names,
        )
        _append_bm(bm, box((0.10, cab_hw * 1.66, 0.03), (div_x, 0.0, div_top + 0.01)), "trim", slot_names)
    elif is_van:
        row1_x = max(x_back + 0.32, sx - 1.05)
        row2_x = max(x_back + 0.32, sx - 2.05)
        _add_bench(row1_x, bench_w, sz)
        if row1_x - row2_x > 0.55:
            _add_bench(row2_x, bench_w, sz)
        rear_x = min(row1_x, row2_x)
    else:
        rear_x = min(sx - 0.54, max(x_back + 0.24, sx - 0.86))
        _add_bench(rear_x, bench_w, sz)

    has_shelf = False
    if not spec.open_top and not is_truck and not is_van:
        shelf_len = (rear_x - 0.24) - (x_back + 0.04)
        if shelf_len > 0.14:
            shelf_z = max(sz + 0.12, min(belt_z - 0.04, sz + rear_back_h - 0.06))
            _append_bm(
                bm,
                box((shelf_len, cab_hw * 1.64, 0.04), ((x_back + 0.04 + rear_x - 0.24) / 2.0, 0.0, shelf_z)),
                "trim",
                slot_names,
            )
            has_shelf = True
    if not has_shelf:
        rear_top = max(floor_z + 0.22, min(belt_z - 0.05, roof_z - 0.16))
        _append_bm(
            bm,
            box((0.08, cab_hw * 1.78, rear_top - floor_z), (x_back + 0.04, 0.0, (floor_z + rear_top) / 2.0)),
            "interior",
            slot_names,
        )

    # 6. Flat dark headliner cube under enclosed roofs
    if not spec.open_top:
        top_g = [v for v in g_verts if v.z > roof_z - 0.10]
        if top_g:
            hx0 = min(v.x for v in top_g) + 0.16
            hx1 = max(v.x for v in top_g) - 0.16
            roof_hw = max(abs(v.y) for v in top_g)
            if hx1 - hx0 > 0.25:
                _append_bm(
                    bm,
                    box((hx1 - hx0, min(cab_hw * 1.38, roof_hw * 1.36), 0.025), ((hx0 + hx1) / 2.0, 0.0, roof_z - 0.065)),
                    "trim",
                    slot_names,
                )
