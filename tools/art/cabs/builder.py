"""Main cab builder orchestrating FBX assembly, door/steering extraction, metrics raycasting, and kit fitting."""

import math
import os
import sys

import bmesh
import bpy
from mathutils import Matrix, Vector
from mathutils.bvhtree import BVHTree

_ART_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
if _ART_DIR not in sys.path:
    sys.path.insert(0, _ART_DIR)

from car_parts import (  # noqa: E402
    CarMetrics,
    build_wheels_and_rims,
    exhaust_anchors,
    exhausts as kit_exhausts,
    front_bumpers as kit_front_bumpers,
    hoods as kit_hoods,
    mirrors as kit_mirrors,
    rear_bumpers as kit_rear_bumpers,
    roof_scoops as kit_roof_scoops,
    skirts as kit_skirts,
    spoilers as kit_spoilers,
)
from common import Builder, box, cylinder, effect_anchors, empty  # noqa: E402
from pack_traffic import import_car, pack_source, wheel_spots  # noqa: E402

from cabs.interior import build_cube_interior, strip_fbx_cabin  # noqa: E402
from cabs.mesh_ops import (  # noqa: E402
    _add_cabin_floor_seal,
    _add_taxi_sign,
    _assign_slots,
    _cull_body_cavities,
    _decimate_excess_trim_only,
    _decimate_interior_subset,
    _decimate_mesh_obj,
    _detect_paint_swatch,
    _ensure_closed_glass_header,
    _ensure_reverse_lamps,
    _merge_fbx_meshes,
    _strip_fbx_exhausts,
    _triangulate_clean,
    cab_materials,
    shared_atlas,
)
from cabs.modifiers import (  # noqa: E402
    _add_extras,
    _boxify_cruiser,
    _boxify_ecar,
    _seal_front_grille,
    _unify_float_side_paint,
)
from cabs.specs import CAB_SPECS, CabSpec  # noqa: E402
from cabs.toy_cabs import build_toy_cab  # noqa: E402
from cabs.tripo_cab import build_tripo_cab, tripo_source_path  # noqa: E402
from cabs.tuktuk import build_tuktuk_assembly  # noqa: E402


def _build_door(spec: CabSpec, parts, shift, scale_vec, atlas, paint_swatch, cabin_bounds, body_bbox):
    door_meshes = []
    if spec.door_prefix:
        for name, m in parts.items():
            if name.startswith(spec.stem + spec.door_prefix) or (spec.door_prefix in name and "_Door_" in name):
                door_meshes.append((m, "_Glass" in name))
    if not door_meshes:
        hw = body_bbox[2]
        return None, (0.58 if spec.extra == "cart_canopy" else -0.05, hw - 0.04, 0.0), None
    bm, glass = _merge_fbx_meshes(door_meshes)
    bmesh.ops.translate(bm, vec=shift, verts=list(bm.verts))
    if spec.stretch > 0 and spec.door_prefix == "_Door_RL":
        bmesh.ops.translate(bm, vec=(-spec.stretch / 2, 0, 0), verts=list(bm.verts))
    elif spec.stretch > 0 and spec.door_prefix == "_Door_L":
        bmesh.ops.translate(bm, vec=(spec.stretch / 2, 0, 0), verts=list(bm.verts))
    bmesh.ops.scale(bm, vec=scale_vec, verts=list(bm.verts))
    if spec.stem == "SM_Vehicle_Land_Sedan_EV":
        _boxify_ecar(bm)
    elif spec.extra == "promo_cruiser":
        _boxify_cruiser(bm)
    slot_names = _assign_slots(bm, glass, atlas, paint_swatch, cabin_bounds)
    if spec.stem == "SM_Vehicle_Land_Farm_Truck":
        _unify_float_side_paint(bm, slot_names, body_bbox)
    _triangulate_clean(bm)
    xs = [v.co.x for v in bm.verts]
    ys = [v.co.y for v in bm.verts]
    hinge_x = max(xs)
    hinge_y = max(ys)
    bmesh.ops.translate(bm, vec=(-hinge_x, -hinge_y, 0.0), verts=list(bm.verts))
    return bm, (hinge_x, hinge_y, 0.0), slot_names


def _extract_steering(parts, shift, scale_vec, target_seat_y, stretch=0.0):
    for name, m in parts.items():
        if name.endswith("_SteeringWheel"):
            bm = bmesh.new()
            bm.from_mesh(m)
            bmesh.ops.translate(bm, vec=shift, verts=list(bm.verts))
            if stretch > 0:
                bmesh.ops.translate(bm, vec=(stretch / 2, 0, 0), verts=list(bm.verts))
            bmesh.ops.scale(bm, vec=scale_vec, verts=list(bm.verts))
            xs = [v.co.x for v in bm.verts]
            ys = [v.co.y for v in bm.verts]
            zs = [v.co.z for v in bm.verts]
            cx = (min(xs) + max(xs)) / 2
            cy = (min(ys) + max(ys)) / 2
            cz = (min(zs) + max(zs)) / 2
            bmesh.ops.translate(bm, vec=(-cx, -cy, -cz), verts=list(bm.verts))
            mesh = bpy.data.meshes.new("steering_wheel")
            bm.to_mesh(mesh)
            bm.free()
            return mesh, (cx, target_seat_y, cz)
    return None, (0.3, target_seat_y, 0.95)


def _compute_metrics(spec: CabSpec, body_mesh, spots, fender_hw, sign_at, plate_pos):
    xs = [v.co.x for v in body_mesh.vertices]
    ys = [v.co.y for v in body_mesh.vertices]
    zs = [v.co.z for v in body_mesh.vertices]
    x_min, x_max = min(xs), max(xs)
    z_max = max(zs)
    half_width = max(abs(min(ys)), abs(max(ys)))
    length = x_max - x_min

    fl = spots["fl"][0]
    rl = spots["rl"][0]
    front_axle = fl.x
    rear_axle = rl.x
    wheel_radius = spots["fl"][1]
    tyre_width = min(0.34, max(0.22, spots["fl"][2]))
    actual_track = abs(spots["rr"][0].y) if spec.trike else abs(fl.y)

    bm_bvh = bmesh.new()
    bm_bvh.from_mesh(body_mesh)
    bvh = BVHTree.FromBMesh(bm_bvh)
    bm_bvh.free()

    def ray_z(x, y, z0=z_max + 0.5):
        hit = bvh.ray_cast((x, y, z0), (0.0, 0.0, -1.0), z0 + 1.0)[0]
        return hit.z if hit is not None else None

    def ray_x(x0, dx, z, y=0.0):
        hit = bvh.ray_cast((x0, y, z), (dx, 0.0, 0.0), length + 1.0)[0]
        return hit.x if hit is not None else None

    def ray_y_abs(x, side, z):
        hit = bvh.ray_cast((x, side * (half_width + 0.6), z), (0.0, -side, 0.0), half_width + 1.2)[0]
        return abs(hit.y) if hit is not None else None

    glass_idx = next((i for i, m in enumerate(body_mesh.materials) if m and m.name == "glass"), None)
    glass_xs, glass_zs = [], []
    if glass_idx is not None:
        for p in body_mesh.polygons:
            if p.material_index == glass_idx:
                for vi in p.vertices:
                    co = body_mesh.vertices[vi].co
                    glass_xs.append(co.x)
                    glass_zs.append(co.z)
    cabin_front = max(glass_xs) if glass_xs else front_axle - 0.25
    cabin_rear = min(glass_xs) if glass_xs else rear_axle - 0.1
    roof = max(glass_zs) if glass_zs else z_max
    belt = min(glass_zs) if glass_zs else roof - 0.45

    bottom = min((v.co.z for v in body_mesh.vertices if v.co.z > 0.12 and abs(v.co.x) < length * 0.35), default=0.26)
    screen_run = max(0.25, (cabin_front - front_axle) * 0.55)
    rear_run = max(0.15, (cabin_front - cabin_rear) * 0.18) if not spec.open_top else 0.0

    f_chin_zs = [v.co.z for v in body_mesh.vertices if v.co.x > front_axle + wheel_radius * 0.55 and abs(v.co.y) < fender_hw * 0.72 and v.co.z > 0.12]
    front_chin_z = max(0.14, min(f_chin_zs) if f_chin_zs else max(0.18, bottom - 0.02))
    fc_hits = [ray_x(x_max + 0.5, -1.0, front_chin_z + dz, y) for dz in (0.04, 0.08) for y in (-0.25, 0.0, 0.25)]
    fc_hits = [h for h in fc_hits if h is not None and h > front_axle]
    front_chin_x = max(fc_hits) if fc_hits else x_max - 0.04
    front_corner_x = front_chin_x - 0.14
    fc_y_hits = [ray_y_abs(front_corner_x + dx, s, front_chin_z + dz) for dx in (-0.04, 0.04) for dz in (0.07, 0.13, 0.19) for s in (1, -1)]
    fc_y_hits = [h for h in fc_y_hits if h is not None and h > fender_hw * 0.35]
    front_corner_hw = (sum(fc_y_hits) / len(fc_y_hits)) if fc_y_hits else fender_hw * 0.86

    r_val_zs = [v.co.z for v in body_mesh.vertices if v.co.x < rear_axle - wheel_radius * 0.55 and abs(v.co.y) < fender_hw * 0.72 and v.co.z > 0.12]
    rear_valance_z = max(0.15, min(r_val_zs) if r_val_zs else max(0.18, bottom - 0.02))
    rv_hits = [ray_x(x_min - 0.5, 1.0, rear_valance_z + dz, y) for dz in (0.04, 0.09) for y in (-0.25, 0.0, 0.25)]
    rv_hits = [h for h in rv_hits if h is not None and h < rear_axle]
    rear_valance_x = min(rv_hits) if rv_hits else x_min + 0.04
    rear_corner_x = rear_valance_x + 0.14
    rc_y_hits = [ray_y_abs(rear_corner_x + dx, s, rear_valance_z + dz) for dx in (-0.04, 0.04) for dz in (0.07, 0.13, 0.19) for s in (1, -1)]
    rc_y_hits = [h for h in rc_y_hits if h is not None and h > fender_hw * 0.35]
    rear_corner_hw = (sum(rc_y_hits) / len(rc_y_hits)) if rc_y_hits else fender_hw * 0.86

    sill_verts = [
        v.co
        for v in body_mesh.vertices
        if rear_axle + wheel_radius + 0.08 <= v.co.x <= front_axle - wheel_radius - 0.08 and 0.12 < v.co.z <= bottom + 0.22 and abs(v.co.y) > 0.40
    ]
    sill_z = max(0.14, min((c.z for c in sill_verts), default=bottom))
    sill_hw = max((abs(c.y) for c in sill_verts), default=fender_hw)

    fp_z, rp_z, rp_x = plate_pos
    fp_band = [v.co.x for v in body_mesh.vertices if v.co.x > front_axle and abs(v.co.y) < 0.24 and abs(v.co.z - fp_z) < 0.07]
    fp_hit = ray_x(x_max + 0.5, -1.0, fp_z, 0.0)
    front_plate_x = max([x_max - 0.06, *(fp_band or []), *([fp_hit] if fp_hit else [])]) + 0.015

    rp_band = [v.co.x for v in body_mesh.vertices if v.co.x < rear_axle and abs(v.co.y) < 0.24 and abs(v.co.z - rp_z) < 0.07]
    rp_hit = ray_x(x_min - 0.5, 1.0, rp_z, 0.0)
    rp_candidates = [x for x in [rp_x, rp_hit, *(rp_band or [])] if x is not None]
    rear_plate_x = (min(rp_candidates) if rp_candidates else x_min) - 0.012

    bonnet_start = cabin_front + 0.08
    bonnet_end = x_max - 0.14
    bon_cx = (bonnet_start + bonnet_end) / 2
    bon_span = max(0.32, bonnet_end - bonnet_start)
    z_mid = ray_z(bon_cx, 0.0, z_max + 0.5)
    z_back = ray_z(bon_cx - bon_span * 0.20, 0.0, z_max + 0.5)
    z_front = ray_z(bon_cx + bon_span * 0.20, 0.0, z_max + 0.5)
    hood_zs = [v.co.z for v in body_mesh.vertices if v.co.x > cabin_front + 0.12 and abs(v.co.y) < fender_hw * 0.55 and v.co.z > wheel_radius * 1.35]
    hood = z_mid if z_mid is not None else (max(hood_zs) if hood_zs else belt - 0.12)
    if z_back is not None and z_front is not None:
        bonnet_slope = max(0.0, min(0.35, math.atan2(z_back - z_front, bon_span * 0.40)))
    else:
        bonnet_slope = math.atan2(max(0.02, belt - hood), max(0.35, bonnet_end - bonnet_start))

    rear_trunk_zs = [v.co.z for v in body_mesh.vertices if x_min + 0.08 <= v.co.x <= x_min + 0.48 and abs(v.co.y) < fender_hw * 0.6 and v.co.z > wheel_radius * 1.4]
    deck = max(rear_trunk_zs) if rear_trunk_zs else belt
    if spec.stem == "SM_Vehicle_Land_Hatchback" or spec.extra == "hatch_interior":
        tail_edge = (x_min + 0.56, roof + 0.02)
    elif spec.stem == "SM_Vehicle_Land_SUV":
        tail_edge = (x_min + 0.22, roof + 0.02)
    elif spec.stem == "SM_Vehicle_Land_Van":
        tail_edge = (x_min + 0.14, roof + 0.02)
    else:
        tx = x_min + 0.22
        td_hits = [ray_z(tx, y, roof + 0.3) for y in (-fender_hw * 0.46, 0.0, fender_hw * 0.46)]
        td_hits = [h for h in td_hits if h is not None and h > wheel_radius * 1.2]
        tail_edge = (tx, max(td_hits) if td_hits else deck)
    post_hits = [ray_z(tail_edge[0], y, tail_edge[1] + 0.3) for y in (-fender_hw * 0.48, fender_hw * 0.48)]
    post_hits = [h for h in post_hits if h is not None and h > wheel_radius]
    spoiler_post_z = min(post_hits) if post_hits else tail_edge[1]

    sign_x_val = sign_at[0] if sign_at else (cabin_front + cabin_rear) / 2
    ahead = cabin_front - screen_run - 0.12
    scoop_x = min(ahead, max(sign_x_val + 0.36, (ahead + sign_x_val) / 2))
    rs_mid = ray_z(scoop_x, 0.0, z_max + 0.5)
    rs_f = ray_z(scoop_x + 0.14, 0.0, z_max + 0.5)
    rs_b = ray_z(scoop_x - 0.14, 0.0, z_max + 0.5)
    roof_scoop_z = rs_mid if rs_mid is not None else (sign_at[1] if sign_at else roof)
    roof_scoop_slope = math.atan2(rs_b - rs_f, 0.28) if (rs_f is not None and rs_b is not None) else 0.0

    mx, mz = cabin_front - 0.10, belt + 0.04
    m_hits = [ray_y_abs(mx + dx, s, mz + dz) for dx in (-0.06, 0.0, 0.06) for dz in (-0.04, 0.0) for s in (1, -1)]
    m_hits = [h for h in m_hits if h is not None and h > fender_hw * 0.45]
    mirror_mount_y = (sum(m_hits) / len(m_hits)) if m_hits else fender_hw * 0.92

    brake_idx = next((i for i, m in enumerate(body_mesh.materials) if m and m.name == "light_brake"), None)
    brake_pts = [body_mesh.polygons[pi].center for pi, p in enumerate(body_mesh.polygons) if p.material_index == brake_idx] if brake_idx is not None else []
    if brake_pts:
        tail_x = min(min(p.x for p in brake_pts) - 0.02, x_min + 0.14)
        tail_y = max(abs(p.y) for p in brake_pts)
        tail_z = sum(p.z for p in brake_pts) / len(brake_pts)
    else:
        tail_x, tail_y, tail_z = x_min + 0.04, fender_hw * 0.72, deck - 0.15

    return (
        CarMetrics(
            length=length,
            half_width=half_width,
            fender_half_width=fender_hw,
            wheel_radius=wheel_radius,
            tyre_width=tyre_width,
            track_override=actual_track,
            front_axle=front_axle,
            rear_axle=rear_axle,
            bottom=bottom,
            belt=belt,
            hood=hood,
            deck=deck,
            roof=roof,
            cabin_front=cabin_front,
            cabin_rear=cabin_rear,
            screen_run=screen_run,
            rear_run=rear_run,
            nose=0.36 if spec.trike else None,
            front_plate_z=fp_z,
            rear_plate_z=rp_z,
            front_plate_x=front_plate_x,
            rear_plate_x=rear_plate_x,
            spoiler_at=tail_edge,
            has_stock_spoiler=spec.has_stock_spoiler,
            has_stock_mirrors=(spec.procedural and bool(spec.stem)),
            electric=spec.electric,
            open_top=spec.open_top,
            disc_rims=spec.disc_rims,
            bonnet_slope=bonnet_slope,
            bonnet_start=bonnet_start,
            bonnet_end=bonnet_end,
            sign_at=sign_at,
            roof_top_z=sign_at[1] if sign_at else roof,
            exhaust_at=(min(x_min, rear_valance_x, rear_plate_x) + 0.045, -(rear_corner_hw * 0.54), rear_valance_z + 0.05),
            mirror_at=(mx, mz),
            front_chin_x=front_chin_x,
            front_chin_z=front_chin_z,
            front_corner_x=front_corner_x,
            front_corner_hw=front_corner_hw,
            rear_valance_x=rear_valance_x,
            rear_valance_z=rear_valance_z,
            rear_corner_x=rear_corner_x,
            rear_corner_hw=rear_corner_hw,
            sill_z=sill_z,
            sill_hw=sill_hw,
            roof_scoop_z=roof_scoop_z,
            roof_scoop_slope=roof_scoop_slope,
            spoiler_post_z=spoiler_post_z,
            mirror_mount_y=mirror_mount_y,
            band_z=spec.band_z,
        ),
        (tail_x, tail_y, tail_z),
    )


def build_cab(name: str):
    spec = CAB_SPECS[name]
    mats = cab_materials(spec)
    if spec.procedural:
        root = empty(name)
        tripo_mirrors_mesh = None
        if tripo_source_path(name) is not None:
            body_obj, _, tripo_mirrors_mesh, placed_spots, fender_hw, sign_at, plate_pos, driver_seat_pos = (
                build_tripo_cab(name, spec, mats, root)
            )
        elif name == "tuktuk":
            body_obj, _, _, placed_spots, fender_hw, sign_at, plate_pos, driver_seat_pos = build_tuktuk_assembly(
                spec, mats, root
            )
        else:
            body_obj, _, _, placed_spots, fender_hw, sign_at, plate_pos, driver_seat_pos = build_toy_cab(
                name, spec, mats, root
            )
        empty("driver_seat", root, driver_seat_pos)
        empty("authored_interior", root)
        m, tail_pt = _compute_metrics(spec, body_obj.data, placed_spots, fender_hw, sign_at, plate_pos)
        build_wheels_and_rims(root, m, mats)
        kit_front_bumpers(root, m, mats)
        kit_rear_bumpers(root, m, mats)
        kit_skirts(root, m, mats)
        kit_hoods(root, m, mats)
        kit_spoilers(root, m, mats)
        kit_mirrors(root, m, mats)
        if tripo_mirrors_mesh is not None:
            old_m0 = bpy.data.objects.get("mirrors_0")
            if old_m0 is not None:
                bpy.data.objects.remove(old_m0, do_unlink=True)
            m0_obj = bpy.data.objects.new("mirrors_0", tripo_mirrors_mesh)
            bpy.context.scene.collection.objects.link(m0_obj)
            m0_obj.parent = root
        kit_roof_scoops(root, m, mats)
        kit_exhausts(root, m, mats)
        anchors = {
            **exhaust_anchors(m),
            "tail_l": (tail_pt[0], tail_pt[1], tail_pt[2]),
            "tail_r": (tail_pt[0], -tail_pt[1], tail_pt[2]),
            "wheel_rl": (m.rear_axle, m.track, 0),
            "wheel_rr": (m.rear_axle, -m.track, 0),
        }
        effect_anchors(root, anchors)
        return root, m

    atlas = shared_atlas()
    fbx_path = os.path.join(pack_source(), "FBX", "Individual Assets", "Vehicle", "Land", f"{spec.stem}.fbx")
    parts = import_car(fbx_path)
    spots = wheel_spots(parts)

    plate_meshes = [m for k, m in parts.items() if "NumberPlate" in k]
    exclude_substrings = ("_Wheel_", "_SteeringWheel", "NumberPlate")
    body_inputs = []
    for pname, mesh in parts.items():
        if any(sub in pname for sub in exclude_substrings):
            continue
        if spec.door_prefix and (pname.startswith(spec.stem + spec.door_prefix) or (spec.door_prefix in pname and "_Door_" in pname)):
            continue
        body_inputs.append((mesh, True))

    bm, glass_layer = _merge_fbx_meshes(
        body_inputs,
        is_limo=(spec.stretch > 0),
        stretch=spec.stretch,
        stretch_cut_x=spec.stretch_cut_x,
        stretch_tilt_z=spec.stretch_tilt_z,
        strip_fbx_sign=spec.strip_fbx_sign,
    )

    ground = min(c.z - r for c, r, _, _ in spots.values())
    xs = [v.co.x for v in bm.verts]
    ys = [v.co.y for v in bm.verts]
    if "fl" in spots and "fr" in spots:
        center_y = (spots["fl"][0].y + spots["fr"][0].y) / 2.0
    else:
        center_y = (min(ys) + max(ys)) / 2.0
    shift = Vector((-(min(xs) + max(xs)) / 2, -center_y, -ground))
    sx, sy, sz = spec.scale
    scale_vec = Vector((sx, sy, sz))

    bmesh.ops.translate(bm, vec=shift, verts=list(bm.verts))
    bmesh.ops.scale(bm, vec=scale_vec, verts=list(bm.verts))
    if spec.stem == "SM_Vehicle_Land_Sedan_EV":
        _boxify_ecar(bm)
    elif spec.extra == "promo_cruiser":
        _boxify_cruiser(bm)

    placed_spots = {}
    for corner, (cen, rad, w, _) in spots.items():
        c2 = Vector((cen.x + shift.x, cen.y + shift.y, cen.z + shift.z))
        if spec.stretch > 0:
            c2.x += (spec.stretch / 2) if c2.x >= spec.stretch_cut_x else (-spec.stretch / 2)
        c2 = Vector((c2.x * sx, c2.y * sy, c2.z * sz))
        r_scaled = rad * ((sx + sz) / 2)
        c2.z = r_scaled
        placed_spots[corner] = (c2, r_scaled, w * sy, spots[corner][3])

    if spec.trike:
        fl_c, fl_r, fl_w, fl_m = placed_spots["fl"]
        placed_spots = {
            "fl": (Vector((fl_c.x, 0.0, fl_r)), fl_r, fl_w, fl_m),
            "rl": placed_spots["rl"],
            "rr": placed_spots["rr"],
        }

    xs2 = [v.co.x for v in bm.verts]
    ys2 = [v.co.y for v in bm.verts]
    zs2 = [v.co.z for v in bm.verts]
    x_min, x_max = min(xs2), max(xs2)
    y_max = max(abs(min(ys2)), abs(max(ys2)))
    fender_ys = [abs(v.co.y) for v in bm.verts if 0.35 <= v.co.z <= 1.05]
    fender_hw = max(fender_ys) if fender_ys else y_max
    z_max = max(zs2)

    g_xs = [v.co.x for f in bm.faces if f[glass_layer] for v in f.verts]
    g_zs = [v.co.z for f in bm.faces if f[glass_layer] for v in f.verts]
    if spec.open_top:
        cx_min = -1.15
        cx_max = max(g_xs) - 0.05 if g_xs else 0.75
        cz_min = 0.25
        cz_max = min(g_zs) + 0.06 if g_zs else 1.10
    elif g_xs:
        cx_min = min(g_xs) + 0.05
        cx_max = max(g_xs) - 0.05
        cz_min = max(0.32, min(g_zs) - 0.55)
        cz_max = max(cz_min + 0.25, max(g_zs) - 0.26)
    else:
        cx_min, cx_max, cz_min, cz_max = x_min * 0.5, x_max * 0.45, 0.32, z_max - 0.26
    cabin_bounds = (cx_min, cx_max, y_max * 0.72, cz_min, cz_max)

    paint_swatch = _detect_paint_swatch(bm, glass_layer, atlas)
    slot_names = _assign_slots(bm, glass_layer, atlas, paint_swatch, cabin_bounds)
    if spec.stem == "SM_Vehicle_Land_Farm_Truck":
        _unify_float_side_paint(bm, slot_names, (x_min, x_max, fender_hw, z_max))
    elif spec.stem == "SM_Vehicle_Land_PickupTruck":
        brake_idx = slot_names.index("light_brake")
        trim_idx = slot_names.index("trim")
        for f in bm.faces:
            c = f.calc_center_median()
            if f.material_index == brake_idx and c.z > 1.50 and abs(c.y) < 0.30:
                f.material_index = trim_idx
    _strip_fbx_exhausts(bm, slot_names, spec)

    closed_door_bm, door_hinge, _ = _build_door(
        spec, parts, shift, scale_vec, atlas, paint_swatch, cabin_bounds, (x_min, x_max, fender_hw, z_max)
    )
    door_occ_mesh = None
    closed_doors = []
    if closed_door_bm is not None:
        bmesh.ops.translate(closed_door_bm, vec=door_hinge, verts=list(closed_door_bm.verts))
        door_occ_mesh = bpy.data.meshes.new("_tmp_occ_door")
        closed_door_bm.to_mesh(door_occ_mesh)
        closed_door_bm.free()
        closed_doors = [(door_occ_mesh, [Matrix.Identity(4)])]

    wheel_occ_meshes = []
    if not spec.trike:
        dummy_wheels = [(cylinder(r, w, 12, axis="Y"), [Matrix.Translation(c)]) for c, r, w, _ in placed_spots.values()]
        for wbm, mats_list in dummy_wheels:
            wm = bpy.data.meshes.new("_tmp_occ_w")
            wbm.to_mesh(wm)
            wbm.free()
            wheel_occ_meshes.append((wm, mats_list))
    cabin_faces = _cull_body_cavities(
        bm,
        glass_layer,
        slot_names,
        wheel_occ_meshes,
        closed_doors,
        cabin_bounds,
        spots["fl"][1] * ((sx + sz) / 2),
        name,
    )
    for wm, _ in wheel_occ_meshes:
        bpy.data.meshes.remove(wm)
    if door_occ_mesh is not None:
        bpy.data.meshes.remove(door_occ_mesh)

    seat_y = -(fender_hw * 0.44) if not spec.trike else -0.22
    sw_mesh, sw_loc = _extract_steering(parts, shift, scale_vec, seat_y, spec.stretch)
    seat_x = sw_loc[0] - 0.40 if spec.extra == "float_crewcab" else sw_loc[0] - 0.44
    seat_z = max(0.72, sw_loc[2] - 0.12) if spec.open_top else max(0.48, sw_loc[2] - 0.30)

    if spec.open_top:
        g_idx = slot_names.index("glass")
        bad_glass = [f for f in bm.faces if f.material_index == g_idx and f.calc_center_median().x < -0.1]
        if bad_glass:
            bmesh.ops.delete(bm, geom=bad_glass, context="FACES")
    else:
        _ensure_closed_glass_header(bm, slot_names.index("glass"), seat_x)

    if spec.extra != "cart_canopy":
        strip_fbx_cabin(bm, slot_names, cabin_bounds, (x_min, x_max, fender_hw, z_max), spec)
        _decimate_excess_trim_only(bm, mats, slot_names, spec.body_tris, name, fender_hw)
        build_cube_interior(
            bm,
            slot_names,
            spec,
            (x_min, x_max, fender_hw, z_max),
            cabin_bounds,
            sw_loc,
            (seat_x, seat_y, seat_z),
        )
    else:
        _decimate_interior_subset(bm, cabin_faces, mats, slot_names, 220)
        _decimate_excess_trim_only(bm, mats, slot_names, spec.body_tris, name, fender_hw)
        _add_cabin_floor_seal(bm, slot_names, cabin_bounds, fender_hw, spots["fl"][1] * ((sx + sz) / 2), spec)

    bay_center_z = 1.40
    bay_cut_mid = spec.stretch_cut_x + ((bay_center_z / sz) - 1.0) * spec.stretch_tilt_z
    metrics_hints = {
        "cabin_rear": min(g_xs) if g_xs else x_min * 0.4,
        "deck": max((v.co.z for v in bm.verts if v.co.x < -0.8 and v.co.z > 0.5), default=1.0),
        "bay_x0": (bay_cut_mid - spec.stretch / 2 + shift.x) * sx,
        "bay_x1": (bay_cut_mid + spec.stretch / 2 + shift.x) * sx,
        "cx_min": cx_min,
        "cx_max": cx_max,
        "seat_x": seat_x,
        "seat_y": seat_y,
        "seat_z": seat_z,
    }
    _add_extras(bm, slot_names, spec, (x_min, x_max, fender_hw, z_max), metrics_hints)
    if spec.stem in ("SM_Vehicle_Land_Sedan_02", "SM_Vehicle_Land_PickupTruck") and spec.extra not in ("promo_cruiser", "limo_front"):
        _seal_front_grille(bm, slot_names, spec)
    _ensure_reverse_lamps(bm, slot_names)
    _triangulate_clean(bm)

    if spec.open_top:
        sign_x = -1.90
        deck_zs = [v.co.z for v in bm.verts if -2.08 <= v.co.x <= -1.72 and abs(v.co.y) < 0.36 and v.co.z > 0.85]
        sign_z = (max(deck_zs) - 0.015) if deck_zs else (z_max - 0.24)
        _add_taxi_sign(bm, slot_names, sign_x, sign_z, 0.84)
        sign_at = (sign_x, sign_z)
    elif spec.stem == "SM_Vehicle_Land_Hatchback":
        paint_idx = slot_names.index("paint")
        sign_x = -0.82
        hatch_roof_zs = [
            v.co.z
            for f in bm.faces
            if f.material_index == paint_idx
            for v in f.verts
            if -1.08 <= v.co.x <= -0.56 and abs(v.co.y) < 0.34 and v.co.z > 1.50
        ]
        sign_z = max(hatch_roof_zs) if hatch_roof_zs else z_max - 0.14
        _add_taxi_sign(bm, slot_names, sign_x, sign_z, 0.96)
        sign_at = (sign_x, sign_z)
    else:
        roof_zs = [v.co.z for v in bm.verts if v.co.z > z_max - 0.18 and abs(v.co.y) < fender_hw * 0.34]
        roof_xs = [v.co.x for v in bm.verts if v.co.z > z_max - 0.18 and abs(v.co.y) < fender_hw * 0.34]
        sign_x = (min(roof_xs) + max(roof_xs)) / 2 if roof_xs else -0.2
        sign_z = max(roof_zs) if roof_zs else z_max
        sign_scale = 0.86 if (spec.trike or spec.extra == "cart_canopy") else 0.96
        _add_taxi_sign(bm, slot_names, sign_x, sign_z, sign_scale)
        sign_at = (sign_x, sign_z)

    if spec.extra == "cart_canopy":
        fp_z, rp_z, rp_x = 0.40, 0.58, None
    else:
        fp_z, rp_z, rp_x = (0.41 if spec.extra == "promo_cruiser" else 0.55), 0.65, None
    for pm in plate_meshes:
        pxs = [v.co.x + shift.x for v in pm.vertices]
        pzs = [(v.co.z + shift.z) * sz for v in pm.vertices]
        if not pxs:
            continue
        avg_x = sum(pxs) / len(pxs)
        avg_z = sum(pzs) / len(pzs)
        if avg_x > 0:
            fp_z = avg_z
        else:
            rp_z = avg_z
            rp_x = (min(pxs) - (spec.stretch / 2 if spec.stretch > 0 else 0)) * sx
    if spec.extra == "promo_cruiser":
        fp_z, rp_z, rp_x = 0.41, 0.41, None
    elif spec.extra == "limo_front":
        fp_z = 0.35

    root = empty(name)
    body_mesh = bpy.data.meshes.new("body")
    bm.to_mesh(body_mesh)
    bm.free()
    if "glass" in body_mesh.attributes:
        body_mesh.attributes.remove(body_mesh.attributes["glass"])
    for s in slot_names:
        body_mesh.materials.append(mats[s])
    body_mesh.validate(verbose=False)
    body_obj = bpy.data.objects.new("body", body_mesh)
    bpy.context.scene.collection.objects.link(body_obj)
    body_obj.parent = root

    door_bm, hinge, door_slots = _build_door(
        spec, parts, shift, scale_vec, atlas, paint_swatch, cabin_bounds, (x_min, x_max, fender_hw, z_max)
    )
    if door_bm is not None:
        door_mesh = bpy.data.meshes.new("door_l")
        door_bm.to_mesh(door_mesh)
        door_bm.free()
        if "glass" in door_mesh.attributes:
            door_mesh.attributes.remove(door_mesh.attributes["glass"])
        for s in door_slots:
            door_mesh.materials.append(mats[s])
        door_mesh.validate(verbose=False)
        door_obj = bpy.data.objects.new("door_l", door_mesh)
        bpy.context.scene.collection.objects.link(door_obj)
        door_obj.location = hinge
        door_obj.parent = root
    else:
        db = Builder()
        db.add(box((0.56, 0.032, 0.038), (-0.28, 0.0, 0.72), bevel=0.01), mats["trim"])
        db.add(cylinder(0.018, 0.24, 6, (-0.02, 0.0, 0.61)), mats["trim"])
        db.add(box((0.10, 0.024, 0.024), (-0.48, 0.018, 0.72)), mats["chrome"])
        db.object("door_l", root, hinge)

    if sw_mesh is not None:
        sw_mesh.materials.clear()
        sw_mesh.materials.append(mats["trim"])
        sw_obj = bpy.data.objects.new("steering_wheel", sw_mesh)
        bpy.context.scene.collection.objects.link(sw_obj)
        sw_obj.location = sw_loc
        sw_obj.parent = root
        _decimate_mesh_obj(sw_obj, 96)
    else:
        empty("steering_wheel", root, sw_loc)

    empty("driver_seat", root, (seat_x, seat_y, seat_z))
    empty("authored_interior", root)

    m, tail_pt = _compute_metrics(spec, body_obj.data, placed_spots, fender_hw, sign_at, (fp_z, rp_z, rp_x))
    build_wheels_and_rims(root, m, mats)
    kit_front_bumpers(root, m, mats)
    kit_rear_bumpers(root, m, mats)
    kit_skirts(root, m, mats)
    kit_hoods(root, m, mats)
    kit_spoilers(root, m, mats)
    kit_mirrors(root, m, mats)
    kit_roof_scoops(root, m, mats)
    kit_exhausts(root, m, mats)
    anchors = {
        **exhaust_anchors(m),
        "tail_l": (tail_pt[0], tail_pt[1], tail_pt[2]),
        "tail_r": (tail_pt[0], -tail_pt[1], tail_pt[2]),
        "wheel_rl": (m.rear_axle, m.track, 0),
        "wheel_rr": (m.rear_axle, -m.track, 0),
    }
    effect_anchors(root, anchors)

    for mesh in parts.values():
        bpy.data.meshes.remove(mesh)
    return root, m
