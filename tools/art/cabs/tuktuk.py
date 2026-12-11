"""Pure-code blueprint builder for Brick Lane Tuk-Tuk (3-wheel enclosed-front auto-rickshaw)."""

import math
import os
import sys

import bmesh
import bpy
from mathutils import Matrix, Vector

_ART_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
if _ART_DIR not in sys.path:
    sys.path.insert(0, _ART_DIR)

from common import box, chamfer, cylinder, quad  # noqa: E402

from cabs.mesh_ops import _add_taxi_sign, _append_bm, _triangulate_clean, extrude_contour  # noqa: E402
from cabs.specs import CabSpec, load_parts_spec  # noqa: E402

_PARTS_SPEC_PATH = os.path.join(os.path.dirname(os.path.abspath(__file__)), "tuktuk_parts.json")


def _loft_closed_sections(sections, cap_front=True, cap_back=True):
    """Loft a smooth closed-ring polyhedral hull across ordered (x, [(y, z), ...]) stations."""
    bm = bmesh.new()
    rings = [[bm.verts.new((x, y, z)) for y, z in pts] for x, pts in sections]
    n_pts = len(sections[0][1])
    for i in range(len(rings) - 1):
        r0, r1 = rings[i], rings[i + 1]
        for j in range(n_pts):
            jn = (j + 1) % n_pts
            bm.faces.new([r0[j], r0[jn], r1[jn], r1[j]])
    if cap_front:
        bm.faces.new(rings[-1])
    if cap_back:
        bm.faces.new(list(reversed(rings[0])))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    return bm


def _add_angled_beam(bm, p0, p1, radius, mat_name, slot_names, segments=6):
    d = p1 - p0
    beam_bm = cylinder(radius, d.length, segments)
    if abs(d.y) > 1e-4 or abs(d.x) > 1e-4:
        quat = Vector((0.0, 0.0, 1.0)).rotation_difference(d.normalized())
        bmesh.ops.rotate(beam_bm, matrix=quat.to_matrix(), verts=list(beam_bm.verts))
    bmesh.ops.translate(beam_bm, vec=(p0 + p1) / 2.0, verts=list(beam_bm.verts))
    _append_bm(bm, beam_bm, mat_name, slot_names)


def _add_rect_strut(bm, p0, p1, width_y, depth_x, mat_name, slot_names, bevel=0.0):
    """Build a tapered/rectangular structural pillar or frame strut from p0 to p1."""
    d = p1 - p0
    strut = box((depth_x, width_y, d.length), (0.0, 0.0, 0.0), bevel=bevel)
    quat = Vector((0.0, 0.0, 1.0)).rotation_difference(d.normalized())
    bmesh.ops.rotate(strut, matrix=quat.to_matrix(), verts=list(strut.verts))
    bmesh.ops.translate(strut, vec=(p0 + p1) / 2.0, verts=list(strut.verts))
    _append_bm(bm, strut, mat_name, slot_names)


def _add_solid_quad(bm, corners, thickness, mat_name, slot_names, dir_vec=Vector((1.0, 0.0, 0.0))):
    """Build a thin two-sided solid pane from a 4-point quad to eliminate backface transparency glitches."""
    q_bm = quad(corners)
    bmesh.ops.solidify(q_bm, geom=list(q_bm.faces), thickness=thickness)
    bmesh.ops.translate(q_bm, vec=dir_vec.normalized() * (-thickness * 0.5), verts=list(q_bm.verts))
    bmesh.ops.recalc_face_normals(q_bm, faces=q_bm.faces)
    _append_bm(bm, q_bm, mat_name, slot_names)


def _add_arched_side_quarter(bm, slot_names, side, hw, x_back, x_front, z_floor, z_belt, wheel_x, arch_r, arch_z):
    """Build a sculpted rear quarter panel from convex radial quads (zero bridged arch triangles!)."""
    thickness = 0.052
    y_center = side * (hw - thickness / 2.0)
    arc_pts = []
    for k in range(9):
        ang = math.pi * (1.0 - k / 8.0)  # pi (rear of arch) -> 0 (front of arch)
        ax = wheel_x + math.cos(ang) * arch_r
        az = max(z_floor + 0.01, arch_z + math.sin(ang) * arch_r)
        arc_pts.append((ax, az))

    def _top_z(x):
        if x >= x_front - 0.14:
            t = max(0.0, min(1.0, (x_front - x) / 0.14))
            return 0.80 + t * 0.14
        return 0.94 + max(0.0, min(1.0, (x_front - 0.14 - x) / max(0.01, x_front - 0.14 - x_back))) * (z_belt - 0.94)

    # Rear cheek behind arch
    if arc_pts[0][0] > x_back + 0.01:
        p0 = [(x_back, z_floor), (arc_pts[0][0], z_floor), (arc_pts[0][0], _top_z(arc_pts[0][0])), (x_back, z_belt - 0.02)]
        q_bm = extrude_contour(p0, thickness, center=(0.0, y_center, 0.0), axis="Y", bevel=0.0)
        bmesh.ops.recalc_face_normals(q_bm, faces=q_bm.faces)
        _append_bm(bm, q_bm, "paint", slot_names)

    # Convex radial quads over wheel arch
    for k in range(len(arc_pts) - 1):
        ax0, az0 = arc_pts[k]
        ax1, az1 = arc_pts[k + 1]
        tz0 = max(az0 + 0.02, _top_z(ax0))
        tz1 = max(az1 + 0.02, _top_z(ax1))
        q_bm = extrude_contour([(ax0, az0), (ax1, az1), (ax1, tz1), (ax0, tz0)], thickness, center=(0.0, y_center, 0.0), axis="Y", bevel=0.0)
        bmesh.ops.recalc_face_normals(q_bm, faces=q_bm.faces)
        _append_bm(bm, q_bm, "paint", slot_names)

    # Front cheek ahead of arch
    if x_front > arc_pts[-1][0] + 0.01:
        p1 = [(arc_pts[-1][0], z_floor), (x_front, z_floor), (x_front, 0.80), (arc_pts[-1][0], _top_z(arc_pts[-1][0]))]
        q_bm = extrude_contour(p1, thickness, center=(0.0, y_center, 0.0), axis="Y", bevel=0.0)
        bmesh.ops.recalc_face_normals(q_bm, faces=q_bm.faces)
        _append_bm(bm, q_bm, "paint", slot_names)


def _add_arch_flare(bm, slot_names, side, hw, wheel_x, arch_r, arch_z):
    """Add smooth dark trim wheel-arch flare from convex quad segments."""
    r_out = arch_r + 0.042
    r_in = arch_r - 0.012
    outer_arc = []
    inner_arc = []
    for k in range(9):
        ang = math.pi * (1.0 - k / 8.0)
        ca, sa = math.cos(ang), math.sin(ang)
        outer_arc.append((wheel_x + ca * r_out, max(0.30, arch_z + sa * r_out)))
        inner_arc.append((wheel_x + ca * r_in, max(0.30, arch_z + sa * r_in)))
    for k in range(len(outer_arc) - 1):
        q_pts = [inner_arc[k], inner_arc[k + 1], outer_arc[k + 1], outer_arc[k]]
        f_bm = extrude_contour(q_pts, 0.044, center=(0.0, side * (hw - 0.004), 0.0), axis="Y", bevel=0.0)
        bmesh.ops.recalc_face_normals(f_bm, faces=f_bm.faces)
        _append_bm(bm, f_bm, "trim", slot_names)


def _add_handlebar_mesh(mats):
    """Build swept tubular chrome tuk-tuk handlebars with riser clamp, grips & hand levers."""
    bm = bmesh.new()
    bm.loops.layers.uv.new("UVMap")
    slot_names = ["chrome", "trim"]

    # Steering head clamp & center riser cap
    _append_bm(bm, cylinder(0.022, 0.12, 6, (0.0, 0.0, -0.04)), "trim", slot_names)
    _append_bm(bm, box((0.065, 0.13, 0.032), (0.0, 0.0, 0.016)), "trim", slot_names)
    # Center chrome crossbar
    _append_bm(bm, cylinder(0.016, 0.28, 6, (0.0, 0.0, 0.032), axis="Y"), "chrome", slot_names)
    for side in (1, -1):
        # Swept riser bend
        _add_angled_beam(
            bm,
            Vector((0.0, side * 0.13, 0.032)),
            Vector((-0.025, side * 0.20, 0.036)),
            0.016,
            "chrome",
            slot_names,
            segments=6,
        )
        # Rubber handgrip + chrome bar-end cap
        grip = cylinder(0.021, 0.14, 6, (0.0, 0.0, 0.0), axis="Y")
        bmesh.ops.rotate(grip, matrix=Matrix.Rotation(side * -0.28, 3, "Z"), verts=list(grip.verts))
        bmesh.ops.translate(grip, vec=(-0.048, side * 0.255, 0.032), verts=list(grip.verts))
        _append_bm(bm, grip, "trim", slot_names)

        # Forward brake / clutch lever
        lever = box((0.014, 0.10, 0.010), (0.0, 0.0, 0.0))
        bmesh.ops.rotate(lever, matrix=Matrix.Rotation(side * -0.45, 3, "Z"), verts=list(lever.verts))
        bmesh.ops.translate(lever, vec=(0.012, side * 0.235, 0.024), verts=list(lever.verts))
        _append_bm(bm, lever, "chrome", slot_names)

    mesh = bpy.data.meshes.new("steering_wheel")
    _triangulate_clean(bm)
    bm.to_mesh(mesh)
    bm.free()
    for s in slot_names:
        mesh.materials.append(mats[s])
    mesh.validate(verbose=False)
    return mesh


def _build_half_door_geom(bm, slot_names, side, y_local, x_front, x_back, handle_out_sign):
    """Populate contoured half-door geometry (shared cleanly between `door_l` and fixed right door)."""
    # Door spans x_back..x_front (hinge at x_front, meets rear quarter cleanly)
    pts = [
        (x_back, 0.40),
        (x_front, 0.40),
        (x_front, 0.80),
        (x_front * 0.65 + x_back * 0.35, 0.80),
        (x_back, 0.78),
    ]
    _append_bm(bm, extrude_contour(pts, 0.046, center=(0.0, y_local, 0.0), axis="Y"), "paint", slot_names)
    mid_x = (x_front + x_back) * 0.5
    span = abs(x_front - x_back)
    # Rounded trim waist pad along top sill
    _append_bm(bm, box((span * 0.88, 0.054, 0.032), (mid_x, y_local, 0.805)), "trim", slot_names)
    # Mid-height subtle horizontal rubbing molding & exterior latch pull handle
    _append_bm(bm, box((span * 0.92, 0.016, 0.028), (mid_x, y_local + handle_out_sign * 0.024, 0.56)), "trim", slot_names)
    _append_bm(bm, box((0.11, 0.024, 0.026), (x_back + 0.12, y_local + handle_out_sign * 0.026, 0.70)), "trim", slot_names)


def _build_tuktuk_door(hw):
    """Build hinged left passenger half-door (`door_l`) pivoted at front hinge (0.16, hw - 0.025, 0)."""
    hinge = (0.16, hw - 0.025, 0.0)
    bm = bmesh.new()
    bm.loops.layers.uv.new("UVMap")
    slot_names = ["paint", "trim"]
    # Local x: -0.595..0.0 -> world -0.435..0.16 (tight 5mm seam to rear quarter)
    _build_half_door_geom(bm, slot_names, 1, 0.0, -0.005, -0.595, 1.0)
    _triangulate_clean(bm)
    return bm, hinge, slot_names


def build_tuktuk_assembly(spec: CabSpec, mats: dict, root):
    """Build a sculpted 3-wheel pure-code auto-rickshaw from measured `tuktuk_parts.json`."""
    specs_list = load_parts_spec(_PARTS_SPEC_PATH)
    by_name = {p.name: p for p in specs_list}

    chassis_spec = by_name["chassis_pan"]
    hw = chassis_spec.width_cm / 200.0 + 0.03  # 0.73m fender half-width
    front_axle = 1.14
    rear_axle = -0.96
    wheel_r = 0.28

    bm = bmesh.new()
    bm.loops.layers.uv.new("UVMap")
    slot_names = [
        "paint",
        "trim",
        "chrome",
        "glass",
        "interior",
        "light_head",
        "light_brake",
        "light_reverse",
        "light_indicator",
        "canvas",
        "sign",
        "sign_text",
    ]

    # 1. Segmented chassis floorpan (stops clear of front wheel arch; <1.5m per span so no trim edge spikes)
    _append_bm(bm, box((1.22, 1.36, 0.08), (-0.90, 0.0, 0.30)), "trim", slot_names)
    _append_bm(bm, box((1.04, 1.28, 0.08), (0.22, 0.0, 0.30)), "trim", slot_names)
    _append_bm(bm, box((0.20, 0.94, 0.08), (0.76, 0.0, 0.31)), "trim", slot_names)
    # Footwell rubber floor tread slats
    for fx in (-0.34, -0.18, -0.02):
        _append_bm(bm, box((0.08, 1.10, 0.014), (fx, 0.0, 0.345)), "trim", slot_names)
    # Rear wheel-well inner tubs
    for side in (1, -1):
        _append_bm(bm, box((0.76, 0.25, 0.32), (rear_axle, side * 0.59, 0.48), bevel=0.02), "trim", slot_names)

    # 2. Smooth 8-station 10-point rounded lofted front cowling + integrated leg shield & arch
    def cowl_ring(y_bot, y_low, y_mid, y_sh, y_top, z_bot, z_low, z_waist, z_sh, z_top):
        return [
            (-y_bot, z_bot),
            (y_bot, z_bot),
            (y_low, z_low),
            (y_mid, z_waist),
            (y_sh, z_sh),
            (y_top, z_top),
            (-y_top, z_top),
            (-y_sh, z_sh),
            (-y_mid, z_waist),
            (-y_low, z_low),
        ]

    cowl_sections = [
        (0.64, cowl_ring(0.64, 0.70, 0.72, 0.66, 0.44, 0.33, 0.48, 0.78, 0.96, 1.03)),
        (0.80, cowl_ring(0.56, 0.67, 0.70, 0.63, 0.42, 0.36, 0.52, 0.80, 0.97, 1.03)),
        (0.96, cowl_ring(0.38, 0.60, 0.65, 0.59, 0.40, 0.58, 0.68, 0.83, 0.98, 1.02)),
        (1.14, cowl_ring(0.32, 0.53, 0.59, 0.53, 0.36, 0.63, 0.71, 0.84, 0.97, 1.01)),
        (1.32, cowl_ring(0.28, 0.46, 0.51, 0.45, 0.30, 0.58, 0.67, 0.82, 0.94, 0.98)),
        (1.48, cowl_ring(0.22, 0.36, 0.40, 0.34, 0.22, 0.45, 0.54, 0.76, 0.88, 0.93)),
        (1.57, cowl_ring(0.16, 0.24, 0.26, 0.21, 0.13, 0.43, 0.50, 0.71, 0.82, 0.87)),
        (1.61, cowl_ring(0.10, 0.16, 0.18, 0.14, 0.08, 0.47, 0.54, 0.68, 0.77, 0.81)),
    ]
    _append_bm(bm, _loft_closed_sections(cowl_sections), "paint", slot_names)

    # Sculpted 9-segment arched front mudguard + trailing mudflap + raked chrome telescopic fork legs
    mg_outer = []
    mg_inner = []
    for k in range(9):
        ang = math.pi * 0.96 - (math.pi * 0.92) * (k / 8.0)
        ca, sa = math.cos(ang), math.sin(ang)
        mg_outer.append((front_axle + ca * 0.352, wheel_r + sa * 0.352))
    for k in range(8, -1, -1):
        ang = math.pi * 0.96 - (math.pi * 0.92) * (k / 8.0)
        ca, sa = math.cos(ang), math.sin(ang)
        mg_inner.append((front_axle + ca * 0.312, wheel_r + sa * 0.312))
    _append_bm(bm, extrude_contour(mg_outer + mg_inner, 0.24, center=(0.0, 0.0, 0.0), axis="Y"), "paint", slot_names)
    _append_bm(bm, box((0.03, 0.21, 0.08), (front_axle - 0.33, 0.0, 0.28), rot=("Y", 0.22)), "trim", slot_names)

    # Raked chrome telescopic forks + triple-tree crown bridge + axle hub caps
    _append_bm(bm, box((0.07, 0.27, 0.04), (1.07, 0.0, 0.66)), "chrome", slot_names)
    for side in (1, -1):
        _add_angled_beam(
            bm,
            Vector((front_axle, side * 0.118, wheel_r)),
            Vector((1.05, side * 0.118, 0.70)),
            0.022,
            "chrome",
            slot_names,
            segments=6,
        )
        _append_bm(bm, cylinder(0.036, 0.035, 6, (front_axle, side * 0.118, wheel_r), axis="Y"), "chrome", slot_names)

    # Wrap-around curved tubular chrome front crash-guard + vertical bumperettes + nose struts
    _add_angled_beam(bm, Vector((1.64, -0.22, 0.39)), Vector((1.64, 0.22, 0.39)), 0.024, "chrome", slot_names, segments=6)
    for side in (1, -1):
        p_front = Vector((1.635, side * 0.21, 0.39))
        p_corner = Vector((1.56, side * 0.34, 0.395))
        p_side = Vector((1.43, side * 0.42, 0.41))
        _add_angled_beam(bm, p_front, p_corner, 0.023, "chrome", slot_names, segments=6)
        _add_angled_beam(bm, p_corner, p_side, 0.022, "chrome", slot_names, segments=6)
        # Mounting struts & rubber-tipped vertical bumperettes
        _add_angled_beam(bm, Vector((1.56, side * 0.14, 0.39)), Vector((1.48, side * 0.14, 0.44)), 0.018, "trim", slot_names, segments=6)
        _append_bm(bm, box((0.055, 0.045, 0.105), (1.64, side * 0.17, 0.405)), "trim", slot_names)

    # Classic cyclops headlamp nacelle proud of nose cone (paint housing, chrome bezel, arched brow peak, lens)
    _append_bm(bm, cylinder(0.125, 0.12, 12, (1.575, 0.0, 0.73), axis="X"), "paint", slot_names)
    _append_bm(bm, cylinder(0.116, 0.055, 12, (1.62, 0.0, 0.73), axis="X"), "chrome", slot_names)
    _append_bm(bm, cylinder(0.094, 0.058, 12, (1.63, 0.0, 0.73), axis="X"), "light_head", slot_names)
    # Iconic chrome headlamp eyebrow peak
    visor = cylinder(0.118, 0.075, 10, (1.635, 0.0, 0.74), axis="X")
    bmesh.ops.delete(visor, geom=[f for f in visor.faces if f.calc_center_median().z < 0.74], context="FACES")
    _append_bm(bm, visor, "chrome", slot_names)

    # Flush angled amber turn indicators proud on tapered nose cheeks
    for side in (1, -1):
        yaw = side * -0.52
        bezel = box((0.055, 0.095, 0.056), (0.0, 0.0, 0.0))
        lens = box((0.046, 0.076, 0.042), (0.014, 0.0, 0.0))
        for pbm, pmat in ((bezel, "trim"), (lens, "light_indicator")):
            bmesh.ops.rotate(pbm, matrix=Matrix.Rotation(yaw, 3, "Z"), verts=list(pbm.verts))
            bmesh.ops.translate(pbm, vec=(1.43, side * 0.42, 0.74), verts=list(pbm.verts))
            _append_bm(bm, pbm, pmat, slot_names)

    # Recessed dark horn grille pocket + 3 horizontal chrome louver bars proud of nose slope
    _append_bm(bm, box((0.045, 0.28, 0.15), (1.60, 0.0, 0.54)), "trim", slot_names)
    for gz in (0.495, 0.54, 0.585):
        _append_bm(bm, box((0.028, 0.25, 0.016), (1.618, 0.0, gz)), "chrome", slot_names)

    # 3. Seamless tapered raked windshield cab, sun-visor, double-sided glass & wing mirrors
    ws_bot_x, ws_bot_z = 0.97, 1.00
    ws_top_x, ws_top_z = 0.74, 1.71
    _append_bm(bm, box((0.14, 1.24, 0.08), (ws_bot_x - 0.05, 0.0, ws_bot_z + 0.01), bevel=0.012), "paint", slot_names)
    _append_bm(bm, box((0.18, 1.18, 0.09), (ws_top_x + 0.02, 0.0, ws_top_z + 0.02), bevel=0.012), "paint", slot_names)
    # Forward projecting sun-visor brow tucked neatly under canvas canopy peak
    _append_bm(bm, box((0.11, 1.08, 0.032), (ws_top_x + 0.07, 0.0, ws_top_z + 0.025), rot=("Y", 0.16)), "paint", slot_names)

    for side in (1, -1):
        # Tapered rectangular paint A-pillar + inner dark trim gasket rail
        _add_rect_strut(
            bm,
            Vector((ws_bot_x - 0.03, side * 0.61, ws_bot_z)),
            Vector((ws_top_x + 0.01, side * 0.56, ws_top_z)),
            0.068,
            0.082,
            "paint",
            slot_names,
        )
        _add_rect_strut(
            bm,
            Vector((ws_bot_x - 0.01, side * 0.55, ws_bot_z + 0.02)),
            Vector((ws_top_x + 0.02, side * 0.51, ws_top_z - 0.02)),
            0.032,
            0.040,
            "trim",
            slot_names,
        )
        # Stock lower A-pillar wing mirrors
        stalk_base = Vector((0.89, side * 0.62, 1.14))
        stalk_tip = Vector((0.89, side * 0.75, 1.17))
        _add_angled_beam(bm, stalk_base, stalk_tip, 0.012, "trim", slot_names, segments=5)
        _append_bm(bm, box((0.065, 0.105, 0.068), (0.87, side * 0.77, 1.18), bevel=0.012), "paint", slot_names)
        _append_bm(bm, box((0.010, 0.085, 0.050), (0.835, side * 0.77, 1.18)), "chrome", slot_names)

    _append_bm(bm, box((0.042, 1.10, 0.038), (ws_bot_x - 0.01, 0.0, ws_bot_z + 0.04)), "trim", slot_names)
    _append_bm(bm, box((0.042, 1.02, 0.038), (ws_top_x + 0.02, 0.0, ws_top_z - 0.02)), "trim", slot_names)

    # Solid double-sided windshield glass pane framed cleanly by gasket
    _add_solid_quad(
        bm,
        [
            (ws_bot_x - 0.01, -0.54, ws_bot_z + 0.035),
            (ws_bot_x - 0.01, 0.54, ws_bot_z + 0.035),
            (ws_top_x + 0.02, 0.50, ws_top_z - 0.015),
            (ws_top_x + 0.02, -0.50, ws_top_z - 0.015),
        ],
        0.012,
        "glass",
        slot_names,
        Vector((ws_top_z - ws_bot_z, 0.0, ws_bot_x - ws_top_x)),
    )
    # Single center windshield wiper (pivot boss + arm + blade flush on outer pane)
    _append_bm(bm, cylinder(0.016, 0.03, 6, (0.96, 0.0, 1.04), axis="X"), "trim", slot_names)
    _add_angled_beam(bm, Vector((0.965, 0.0, 1.04)), Vector((0.88, 0.13, 1.32)), 0.009, "trim", slot_names, segments=4)
    _add_angled_beam(bm, Vector((0.905, 0.05, 1.24)), Vector((0.86, 0.19, 1.39)), 0.011, "trim", slot_names, segments=4)

    # 4. Rear passenger tub, 11-pt wheel-arch fenders, symmetric right door, B-pillars & rear C-pillars
    for side in (1, -1):
        _add_arched_side_quarter(bm, slot_names, side, hw, -1.51, -0.44, 0.30, 0.96, rear_axle, 0.34, 0.28)
        _add_arch_flare(bm, slot_names, side, hw + 0.008, rear_axle, 0.34, 0.28)

        # Continuous side entry rocker sill bridging -0.45 to +0.64 cleanly
        _append_bm(bm, box((1.12, 0.085, 0.12), (0.10, side * 0.69, 0.36)), "paint", slot_names)
        _append_bm(bm, box((1.06, 0.022, 0.026), (0.10, side * 0.728, 0.35)), "trim", slot_names)

        # Smooth front driver side cheek flowing cleanly from cowl shoulder to B-pillar waist
        cheek_pts = [(0.16, 0.36), (0.68, 0.36), (0.68, 0.99), (0.56, 0.92), (0.36, 0.83), (0.16, 0.80)]
        _append_bm(
            bm,
            extrude_contour(cheek_pts, 0.056, center=(0.0, side * 0.695, 0.0), axis="Y"),
            "paint",
            slot_names,
        )

        # Tubular B-pillar canopy support following cabin tumblehome
        _add_angled_beam(
            bm,
            Vector((0.17, side * 0.67, 0.80)),
            Vector((0.17, side * 0.60, 1.72)),
            0.026,
            "trim",
            slot_names,
            segments=6,
        )

        # Slender, inward-tapered & forward-raked rear C-pillar
        _add_rect_strut(
            bm,
            Vector((-1.46, side * 0.66, 0.96)),
            Vector((-1.41, side * 0.59, 1.72)),
            0.095,
            0.115,
            "paint",
            slot_names,
        )
        # Soft-top canvas rear corner gusset filling neatly between C-pillar & rear window gasket
        _add_rect_strut(
            bm,
            Vector((-1.47, side * 0.54, 1.00)),
            Vector((-1.42, side * 0.51, 1.70)),
            0.145,
            0.080,
            "canvas",
            slot_names,
        )

    # Fixed right-side (-Y) passenger half-door matching hinged `door_l` silhouette & handle
    _build_half_door_geom(bm, slot_names, -1, -hw + 0.025, 0.155, -0.435, -1.0)

    # 5. Sculpted rear engine bustle bulkhead, louver vents, tri-lamp clusters, tilted glass & rear bumper
    rear_sections = [
        (-1.53, [(-0.46, 0.34), (0.46, 0.34), (0.56, 0.52), (0.52, 0.96), (-0.52, 0.96), (-0.56, 0.52)]),
        (-1.46, [(-0.62, 0.34), (0.62, 0.34), (0.71, 0.52), (0.69, 0.98), (-0.69, 0.98), (-0.71, 0.52)]),
        (-1.28, [(-0.66, 0.34), (0.66, 0.34), (0.71, 0.52), (0.70, 0.98), (-0.70, 0.98), (-0.71, 0.52)]),
    ]
    _append_bm(bm, _loft_closed_sections(rear_sections), "paint", slot_names)

    # Canvas header above rear window & slim paint sill below rear window
    _append_bm(bm, box((0.12, 1.14, 0.08), (-1.42, 0.0, 1.695), rot=("Y", 0.08)), "canvas", slot_names)
    _append_bm(bm, box((0.12, 1.12, 0.06), (-1.46, 0.0, 0.99)), "paint", slot_names)

    # Recessed dark rear engine louver pocket + 4 crisp louver slats
    _append_bm(bm, box((0.03, 0.68, 0.17), (-1.525, 0.0, 0.49)), "trim", slot_names)
    for vz in (0.435, 0.47, 0.505, 0.54):
        _append_bm(bm, box((0.025, 0.62, 0.014), (-1.535, 0.0, vz)), "chrome", slot_names)

    # Curved tubular rear bumper bar + rubber bumperettes
    _add_angled_beam(bm, Vector((-1.545, -0.44, 0.36)), Vector((-1.545, 0.44, 0.36)), 0.022, "chrome", slot_names, segments=6)
    for side in (1, -1):
        _add_angled_beam(bm, Vector((-1.54, side * 0.43, 0.36)), Vector((-1.47, side * 0.64, 0.38)), 0.020, "chrome", slot_names, segments=6)
        _append_bm(bm, box((0.055, 0.05, 0.095), (-1.548, side * 0.28, 0.365)), "trim", slot_names)

    # Tilted framed rear window glass + inner gasket
    rw_bot_x, rw_bot_z = -1.465, 1.03
    rw_top_x, rw_top_z = -1.415, 1.665
    _append_bm(bm, box((0.048, 0.94, 0.038), (rw_bot_x, 0.0, rw_bot_z)), "trim", slot_names)
    _append_bm(bm, box((0.048, 0.90, 0.038), (rw_top_x, 0.0, rw_top_z)), "trim", slot_names)
    for side in (1, -1):
        _add_rect_strut(
            bm,
            Vector((rw_bot_x, side * 0.45, rw_bot_z)),
            Vector((rw_top_x, side * 0.43, rw_top_z)),
            0.038,
            0.046,
            "trim",
            slot_names,
        )
        # Vertical tri-lamp cluster housing + lenses seated flush in rear corners
        _append_bm(bm, box((0.055, 0.13, 0.29), (-1.49, side * 0.56, 0.77)), "trim", slot_names)
        _append_bm(bm, box((0.045, 0.095, 0.095), (-1.505, side * 0.56, 0.855)), "light_brake", slot_names)
        _append_bm(bm, box((0.045, 0.095, 0.065), (-1.505, side * 0.56, 0.77)), "light_indicator", slot_names)
        _append_bm(bm, box((0.045, 0.095, 0.065), (-1.505, side * 0.56, 0.695)), "light_reverse", slot_names)

    _add_solid_quad(
        bm,
        [
            (rw_bot_x, 0.44, rw_bot_z + 0.01),
            (rw_bot_x, -0.44, rw_bot_z + 0.01),
            (rw_top_x, -0.42, rw_top_z - 0.01),
            (rw_top_x, 0.42, rw_top_z - 0.01),
        ],
        0.012,
        "glass",
        slot_names,
        Vector((-(rw_top_z - rw_bot_z), 0.0, rw_top_x - rw_bot_x)),
    )

    # 6. 3D-domed, tumblehome-tapered canvas soft-top canopy loft + segmented gutter + bow ribs + TAXI sign
    def canopy_ring(y_eave, z_eave, z_crown):
        return [
            (-y_eave + 0.03, z_eave),
            (y_eave - 0.03, z_eave),
            (y_eave, z_eave + 0.035),
            (y_eave * 0.68, z_crown - 0.032),
            (y_eave * 0.24, z_crown),
            (-y_eave * 0.24, z_crown),
            (-y_eave * 0.68, z_crown - 0.032),
            (-y_eave, z_eave + 0.035),
        ]

    canopy_sections = [
        (-1.49, canopy_ring(0.60, 1.71, 1.81)),
        (-1.32, canopy_ring(0.62, 1.72, 1.86)),
        (-0.80, canopy_ring(0.635, 1.73, 1.89)),
        (-0.10, canopy_ring(0.64, 1.73, 1.895)),
        (0.46, canopy_ring(0.63, 1.73, 1.885)),
        (0.72, canopy_ring(0.60, 1.72, 1.845)),
        (0.83, canopy_ring(0.57, 1.725, 1.79)),
    ]
    _append_bm(bm, _loft_closed_sections(canopy_sections), "canvas", slot_names)

    # Segmented trim drip-gutter rail around canopy eaves (each segment < 1.2m so zero trim edge spikes)
    for side in (1, -1):
        _append_bm(bm, box((1.16, 0.032, 0.028), (-0.89, side * 0.615, 1.725)), "trim", slot_names)
        _append_bm(bm, box((1.06, 0.032, 0.028), (0.20, side * 0.615, 1.725)), "trim", slot_names)
    _append_bm(bm, box((0.034, 1.18, 0.028), (-1.47, 0.0, 1.715)), "trim", slot_names)

    # Transverse arched canvas roof bow ribs conforming flush along the canopy dome
    for rx in (-1.04, -0.58, 0.30):
        _append_bm(bm, box((0.042, 0.52, 0.020), (rx, 0.0, 1.882)), "trim", slot_names)
        for side in (1, -1):
            _append_bm(
                bm,
                box((0.042, 0.36, 0.020), (rx, side * 0.40, 1.820), rot=("X", -side * 0.26)),
                "trim",
                slot_names,
            )

    sign_x = -0.22
    sign_z = 1.895
    _add_taxi_sign(bm, slot_names, sign_x, sign_z, 0.84)

    # 7. Grounded interior: dashboard + meter + speedo, driver saddle on pedestal, non-clipping safety rail, rear bench on plinth
    # Dashboard console & steering column neck
    _append_bm(bm, box((0.28, 0.84, 0.24), (0.82, 0.0, 0.90), rot=("Y", -0.20), bevel=0.015), "trim", slot_names)
    _append_bm(bm, box((0.15, 0.28, 0.11), (0.79, 0.0, 1.05)), "trim", slot_names)
    _append_bm(bm, cylinder(0.042, 0.025, 8, (0.73, 0.0, 1.06), axis="X"), "chrome", slot_names)
    # Iconic compact taxi fare meter on left side of dash
    _append_bm(bm, box((0.10, 0.13, 0.085), (0.78, 0.28, 1.04)), "trim", slot_names)
    _append_bm(bm, box((0.015, 0.09, 0.042), (0.732, 0.28, 1.045)), "light_indicator", slot_names)
    # Lower steering shaft running cleanly from dash into floor tunnel
    _add_angled_beam(bm, Vector((0.76, 0.0, 1.00)), Vector((0.88, 0.0, 0.56)), 0.024, "trim", slot_names, segments=6)

    # Grounded driver seat pedestal + saddle cushion + raked backrest + headrest
    driver_seat_pos = (0.36, 0.0, 0.56)
    _append_bm(bm, box((0.30, 0.34, 0.21), (0.35, 0.0, 0.42)), "trim", slot_names)
    _append_bm(bm, box((0.40, 0.42, 0.11), (0.36, 0.0, 0.54), bevel=0.020), "interior", slot_names)
    _append_bm(bm, box((0.11, 0.40, 0.38), (0.19, 0.0, 0.72), rot=("Y", -0.16), bevel=0.018), "interior", slot_names)
    _append_bm(bm, box((0.07, 0.20, 0.11), (0.14, 0.0, 0.95), bevel=0.012), "trim", slot_names)

    # Non-clipping passenger safety grab rail set cleanly at x = 0.02 behind driver seat, grounded by twin stanchions
    _append_bm(bm, cylinder(0.017, 0.66, 6, (0.02, 0.0, 0.85), axis="Y"), "trim", slot_names)
    for side in (1, -1):
        _append_bm(bm, cylinder(0.018, 0.53, 6, (0.02, side * 0.33, 0.59)), "trim", slot_names)
        _add_angled_beam(bm, Vector((0.02, side * 0.33, 0.85)), Vector((0.17, side * 0.64, 0.85)), 0.015, "chrome", slot_names, segments=6)
        # Overhead chrome passenger grab-handle rails
        _append_bm(bm, cylinder(0.013, 0.96, 6, (-0.50, side * 0.52, 1.65), axis="X"), "chrome", slot_names)
        for sx in (-0.94, -0.06):
            _append_bm(bm, cylinder(0.012, 0.09, 6, (sx, side * 0.52, 1.69)), "trim", slot_names)

    # Grounded 3-passenger rear bench atop enclosed engine/storage plinth + padded wheel-well armrests
    _append_bm(bm, box((0.48, 1.18, 0.23), (-0.97, 0.0, 0.44)), "trim", slot_names)
    _append_bm(bm, box((0.46, 1.22, 0.15), (-0.95, 0.0, 0.57), bevel=0.020), "interior", slot_names)
    _append_bm(bm, box((0.14, 1.20, 0.44), (-1.20, 0.0, 0.82), rot=("Y", -0.14), bevel=0.020), "interior", slot_names)
    _append_bm(bm, box((0.08, 1.12, 0.10), (-1.25, 0.0, 1.04), bevel=0.012), "trim", slot_names)
    for side in (1, -1):
        _append_bm(bm, box((0.44, 0.10, 0.075), (-0.88, side * 0.59, 0.67)), "trim", slot_names)

    _triangulate_clean(bm)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)

    body_mesh = bpy.data.meshes.new("body")
    bm.to_mesh(body_mesh)
    bm.free()
    for s in slot_names:
        body_mesh.materials.append(mats[s])
    for poly in body_mesh.polygons:
        poly.use_smooth = False
    body_mesh.validate(verbose=False)
    body_obj = bpy.data.objects.new("body", body_mesh)
    bpy.context.scene.collection.objects.link(body_obj)
    body_obj.parent = root

    door_bm, hinge, door_slots = _build_tuktuk_door(hw)
    door_mesh = bpy.data.meshes.new("door_l")
    door_bm.to_mesh(door_mesh)
    door_bm.free()
    for s in door_slots:
        door_mesh.materials.append(mats[s])
    for poly in door_mesh.polygons:
        poly.use_smooth = False
    door_mesh.validate(verbose=False)
    door_obj = bpy.data.objects.new("door_l", door_mesh)
    bpy.context.scene.collection.objects.link(door_obj)
    door_obj.location = hinge
    door_obj.parent = root

    sw_mesh = _add_handlebar_mesh(mats)
    for poly in sw_mesh.polygons:
        poly.use_smooth = False
    sw_obj = bpy.data.objects.new("steering_wheel", sw_mesh)
    bpy.context.scene.collection.objects.link(sw_obj)
    sw_obj.location = (0.74, 0.0, 1.06)
    sw_obj.parent = root

    placed_spots = {
        "fl": (Vector((front_axle, 0.0, wheel_r)), wheel_r, 0.20, None),
        "rl": (Vector((rear_axle, 0.60, wheel_r)), wheel_r, 0.22, None),
        "rr": (Vector((rear_axle, -0.60, wheel_r)), wheel_r, 0.22, None),
    }
    return (
        body_obj,
        door_obj,
        sw_obj,
        placed_spots,
        hw,
        (sign_x, sign_z),
        (0.42, 0.56, -1.52),
        driver_seat_pos,
    )
