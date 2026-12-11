"""Pure-code Crafted Toy Low-Poly builder for Brick Lane Tuk-Tuk (3-wheel auto-rickshaw).

Calibrated directly to docs/gdd/reference/boards/cabs/tuktuk.png:
faceted tapered yellow front shield, chunky yellow front wheel mudguard, octagonal
glowing cyclops headlamp + amber corner indicators, charcoal (#353A42) curved faceted
soft-top canopy wrapping down the rear with a compact framed rear window, open side
passenger entry, and chunky matte-dark rear bumper.
"""

import math
import os
import sys

import bmesh
import bpy
from mathutils import Matrix, Vector

_ART_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
if _ART_DIR not in sys.path:
    sys.path.insert(0, _ART_DIR)

from common import box, cylinder, quad  # noqa: E402

from cabs.mesh_ops import _add_taxi_sign, _append_bm, _triangulate_clean, extrude_contour  # noqa: E402
from cabs.sculpt import _chamfered_quad, _loft_rings, _solid_pane  # noqa: E402
from cabs.specs import CabSpec  # noqa: E402


def _loft_closed_sections(sections, cap_front=True, cap_back=True):
    """Loft a watertight closed-ring polyhedral hull across ordered (x, [(y, z), ...]) stations."""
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
    beam_bm = cylinder(radius, max(0.02, d.length), segments)
    if abs(d.y) > 1e-4 or abs(d.x) > 1e-4:
        quat = Vector((0.0, 0.0, 1.0)).rotation_difference(d.normalized())
        bmesh.ops.rotate(beam_bm, matrix=quat.to_matrix(), verts=list(beam_bm.verts))
    bmesh.ops.translate(beam_bm, vec=(p0 + p1) / 2.0, verts=list(beam_bm.verts))
    _append_bm(bm, beam_bm, mat_name, slot_names)


def _add_rect_strut(bm, p0, p1, width_y, depth_x, mat_name, slot_names):
    d = p1 - p0
    strut = box((depth_x, width_y, max(0.02, d.length)), (0.0, 0.0, 0.0))
    quat = Vector((0.0, 0.0, 1.0)).rotation_difference(d.normalized())
    bmesh.ops.rotate(strut, matrix=quat.to_matrix(), verts=list(strut.verts))
    bmesh.ops.translate(strut, vec=(p0 + p1) / 2.0, verts=list(strut.verts))
    _append_bm(bm, strut, mat_name, slot_names)


def _add_framed_pane(bm, slot_names, p00, p10, p11, p01, inward_dir, c_bl=0.05, c_br=0.05, c_tr=0.05, c_tl=0.05, gasket_w=0.028):
    """Build a chamfered-corner solid glass pane + closed-ring dark rubber gasket (subdivided against slivers)."""
    n_in = inward_dir.normalized()
    outer_poly = _chamfered_quad(p00, p10, p11, p01, c_bl, c_br, c_tr, c_tl)
    cen = sum(outer_poly, Vector((0, 0, 0))) / len(outer_poly)
    inner_poly = []
    for p in outer_poly:
        v = p - cen
        d = max(0.06, v.length)
        inner_poly.append(cen + v * max(0.65, (d - gasket_w) / d))

    g_pts = [p + n_in * 0.008 for p in inner_poly]
    _append_bm(bm, _solid_pane(g_pts, 0.014, n_in), "glass", slot_names)

    # Subdivide long straight gasket spans so edge-to-width aspect stays clean (< 18:1)
    sub_outer: list[Vector] = []
    sub_inner: list[Vector] = []
    m0 = len(outer_poly)
    for i in range(m0):
        j = (i + 1) % m0
        po0, po1 = outer_poly[i], outer_poly[j]
        pi0, pi1 = inner_poly[i], inner_poly[j]
        n_seg = max(1, int(math.ceil((po1 - po0).length / 0.40)))
        for k in range(n_seg):
            t = k / n_seg
            sub_outer.append(po0.lerp(po1, t))
            sub_inner.append(pi0.lerp(pi1, t))

    m = len(sub_outer)
    g_bm = bmesh.new()
    fo = [g_bm.verts.new(p) for p in sub_outer]
    fi = [g_bm.verts.new(p) for p in sub_inner]
    bo = [g_bm.verts.new(p + n_in * 0.028) for p in sub_outer]
    bi = [g_bm.verts.new(p + n_in * 0.028) for p in sub_inner]
    for i in range(m):
        j = (i + 1) % m
        g_bm.faces.new([fo[i], fo[j], fi[j], fi[i]])
        g_bm.faces.new([bo[j], bo[i], bi[i], bi[j]])
        g_bm.faces.new([fo[j], fo[i], bo[i], bo[j]])
        g_bm.faces.new([fi[i], fi[j], bi[j], bi[i]])
    bmesh.ops.recalc_face_normals(g_bm, faces=g_bm.faces)
    _append_bm(bm, g_bm, "trim", slot_names)


def _add_arched_rear_quarter(bm, slot_names, side, hw, x_back, x_front, z_floor, z_belt, wheel_x, arch_r, arch_z):
    """Build ONE continuous manifold rear quarter flank with full-depth wheel arch (zero abutting non-manifold seams)."""
    thickness = 0.075
    y_in = side * (hw - thickness)
    y_out = side * hw
    y_sh = side * (hw - 0.045)
    segs = 8
    arc_pts = []
    for k in range(segs + 1):
        ang = math.pi * (1.0 - k / segs)
        ax = wheel_x + math.cos(ang) * arch_r
        az = z_floor if k in (0, segs) else max(z_floor + 0.01, arch_z + math.sin(ang) * arch_r)
        arc_pts.append((ax, az))

    def _side_ring(x, zb, zt):
        zsh = max(zb + 0.04, zt - 0.05)
        pts = [
            Vector((x, y_in, zb)),
            Vector((x, y_out, zb)),
            Vector((x, y_out, zsh)),
            Vector((x, y_sh, zt)),
            Vector((x, y_in, zt)),
        ]
        if side < 0:
            pts.reverse()
        return pts

    # Single continuous watertight loft from x_back -> arch -> x_front (no internal abutting caps!)
    stations = []
    if arc_pts[0][0] > x_back + 0.015:
        stations.append((x_back, z_floor))
    stations.extend(arc_pts)
    if x_front > arc_pts[-1][0] + 0.015:
        stations.append((x_front, z_floor))
    flank_rings = [_side_ring(sx, sz, z_belt) for sx, sz in stations]
    _append_bm(bm, _loft_rings(flank_rings, cap_start=True, cap_end=True), "paint", slot_names)

    # Recessed dark wheelhouse drum cleanly tucked 2.6cm inside outer skin
    in_r = arch_r - 0.010
    out_r = arch_r + 0.018
    drum_rings = []
    for k in range(segs + 1):
        ang = math.pi * (1.0 - k / segs)
        ix, iz = wheel_x + math.cos(ang) * in_r, (z_floor if k in (0, segs) else max(z_floor + 0.01, arch_z + math.sin(ang) * in_r))
        ox, oz = wheel_x + math.cos(ang) * out_r, min(z_belt - 0.04, max(z_floor + 0.02, arch_z + math.sin(ang) * out_r))
        dr = [
            Vector((ix, y_in + side * 0.004, iz)),
            Vector((ix, side * (hw - 0.026), iz)),
            Vector((ox, side * (hw - 0.026), oz)),
            Vector((ox, y_in + side * 0.004, oz)),
        ]
        if side < 0:
            dr.reverse()
        drum_rings.append(dr)
    _append_bm(bm, _loft_rings(drum_rings, cap_start=True, cap_end=True), "trim", slot_names)


def _add_handlebar_mesh(mats):
    """Build chunky toy tuk-tuk handlebars with dark grips & riser."""
    bm = bmesh.new()
    bm.loops.layers.uv.new("UVMap")
    slot_names = ["chrome", "trim"]

    _append_bm(bm, cylinder(0.024, 0.12, 6, (0.0, 0.0, -0.04)), "trim", slot_names)
    _append_bm(bm, box((0.068, 0.14, 0.036), (0.0, 0.0, 0.018)), "trim", slot_names)
    _append_bm(bm, cylinder(0.018, 0.30, 6, (0.0, 0.0, 0.034), axis="Y"), "chrome", slot_names)
    for side in (1, -1):
        _add_angled_beam(bm, Vector((0.0, side * 0.14, 0.034)), Vector((-0.026, side * 0.21, 0.038)), 0.018, "chrome", slot_names, segments=6)
        grip = cylinder(0.023, 0.14, 6, (0.0, 0.0, 0.0), axis="Y")
        bmesh.ops.rotate(grip, matrix=Matrix.Rotation(side * -0.26, 3, "Z"), verts=list(grip.verts))
        bmesh.ops.translate(grip, vec=(-0.050, side * 0.26, 0.034), verts=list(grip.verts))
        _append_bm(bm, grip, "trim", slot_names)

    mesh = bpy.data.meshes.new("steering_wheel")
    _triangulate_clean(bm)
    bm.to_mesh(mesh)
    bm.free()
    for s in slot_names:
        mesh.materials.append(mats[s])
    for poly in mesh.polygons:
        poly.use_smooth = False
    mesh.validate(verbose=False)
    return mesh


def _build_tuktuk_door(hw):
    """Build low yellow stepped entry flap (`door_l`) on +Y side so upper cabin stays wide-open like tuktuk.png!"""
    hinge = (0.14, hw - 0.035, 0.0)
    bm = bmesh.new()
    bm.loops.layers.uv.new("UVMap")
    slot_names = ["paint", "trim"]
    # Compact stepped low yellow side flap matching tuktuk.png open entry profile!
    _append_bm(bm, box((0.44, 0.068, 0.24), (-0.23, 0.0, 0.48)), "paint", slot_names)
    _append_bm(bm, box((0.40, 0.074, 0.028), (-0.23, 0.0, 0.605)), "trim", slot_names)
    _triangulate_clean(bm)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    return bm, hinge, slot_names


def build_tuktuk_assembly(spec: CabSpec, mats: dict, root):
    """Build Crafted Toy Low-Poly Brick Lane Tuk-Tuk matching docs/gdd/reference/boards/cabs/tuktuk.png."""
    hw = 0.75
    front_axle = 1.20
    rear_axle = -0.94
    wheel_r = 0.30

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

    # 1. Clean segmented dark chassis pan + painted yellow floor step rails
    _append_bm(bm, box((1.16, 1.38, 0.08), (-0.90, 0.0, 0.28)), "trim", slot_names)
    _append_bm(bm, box((1.06, 1.34, 0.08), (0.20, 0.0, 0.28)), "trim", slot_names)
    _append_bm(bm, box((0.26, 0.96, 0.08), (0.76, 0.0, 0.30)), "trim", slot_names)
    for side in (1, -1):
        _append_bm(bm, box((0.76, 0.22, 0.34), (rear_axle, side * 0.56, 0.48)), "trim", slot_names)
        # Yellow side entry rocker sill bridging rear quarter to front cowl
        _append_bm(bm, box((1.14, 0.11, 0.11), (0.04, side * (hw - 0.055), 0.365)), "paint", slot_names)

    # 2. Sculpted faceted tapered yellow front nose shield (tuktuk.png Hero 3/4 Front!)
    def cowl_ring(y_bot, y_mid, y_sh, y_top, z_bot, z_mid, z_sh, z_top):
        return [
            (-y_bot, z_bot),
            (y_bot, z_bot),
            (y_mid, z_mid),
            (y_sh, z_sh),
            (y_top, z_top),
            (-y_top, z_top),
            (-y_sh, z_sh),
            (-y_mid, z_mid),
        ]

    cowl_sections = [
        (0.56, cowl_ring(0.68, 0.74, 0.70, 0.56, 0.31, 0.58, 0.92, 1.00)),
        (0.80, cowl_ring(0.62, 0.72, 0.67, 0.54, 0.34, 0.62, 0.94, 1.01)),
        (1.00, cowl_ring(0.46, 0.66, 0.62, 0.50, 0.58, 0.74, 0.95, 1.01)),
        (1.18, cowl_ring(0.36, 0.56, 0.53, 0.42, 0.64, 0.77, 0.93, 0.98)),
        (1.34, cowl_ring(0.24, 0.42, 0.39, 0.30, 0.64, 0.75, 0.89, 0.94)),
        (1.42, cowl_ring(0.16, 0.26, 0.23, 0.16, 0.64, 0.74, 0.84, 0.88)),
    ]
    _append_bm(bm, _loft_closed_sections(cowl_sections), "paint", slot_names)

    # Chunky faceted yellow curved front wheel mudguard JUTTING FORWARD over the exposed 3rd front wheel!
    # Lofted cleanly as quad cross-section rings (zero concave N-gon crescent needle slivers!)
    mg_rings = []
    mg_hw = 0.145
    for k in range(7):
        ang = math.pi * 0.85 - (math.pi * 0.68) * (k / 6.0)
        ca, sa = math.cos(ang), math.sin(ang)
        ox, oz = front_axle + ca * 0.39, wheel_r + sa * 0.39
        ix, iz = front_axle + ca * 0.335, wheel_r + sa * 0.335
        mg_rings.append([
            Vector((ix, -mg_hw, iz)),
            Vector((ix, mg_hw, iz)),
            Vector((ox, mg_hw, oz)),
            Vector((ox, -mg_hw, oz)),
        ])
    _append_bm(bm, _loft_rings(mg_rings, cap_start=True, cap_end=True), "paint", slot_names)
    # Recessed dark front plate plinth on lower nose shield so front plate & bumper kits anchor flush!
    _append_bm(bm, box((0.06, 0.30, 0.090), (1.44, 0.0, 0.64)), "trim", slot_names)

    # Dark telescopic front fork legs (clean, tucked behind mudguard)
    for side in (1, -1):
        _add_angled_beam(bm, Vector((front_axle, side * 0.115, wheel_r)), Vector((1.06, side * 0.115, 0.70)), 0.024, "trim", slot_names, segments=6)

    # Prominent chunky glowing OCTAGONAL cyclops headlamp sitting cleanly above the jutting mudguard!
    _append_bm(bm, cylinder(0.142, 0.10, 8, (1.39, 0.0, 0.80), axis="X"), "paint", slot_names)
    _append_bm(bm, cylinder(0.128, 0.050, 8, (1.435, 0.0, 0.80), axis="X"), "chrome", slot_names)
    _append_bm(bm, cylinder(0.108, 0.055, 8, (1.445, 0.0, 0.80), axis="X"), "light_head", slot_names)

    # Crisp rectangular amber corner turn indicators sweeping backward along the tapered upper nose cheeks
    for side in (1, -1):
        yaw = side * 0.42
        bezel = box((0.055, 0.115, 0.068), (0.0, 0.0, 0.0))
        lens = box((0.048, 0.092, 0.050), (0.015, 0.0, 0.0))
        for pbm, pmat in ((bezel, "trim"), (lens, "light_indicator")):
            bmesh.ops.rotate(pbm, matrix=Matrix.Rotation(yaw, 3, "Z"), verts=list(pbm.verts))
            bmesh.ops.translate(pbm, vec=(1.25, side * 0.46, 0.82), verts=list(pbm.verts))
            _append_bm(bm, pbm, pmat, slot_names)

    # 3. Chunky raked windshield with chamfered corners, yellow cowl frame, dark rubber gasket & wing mirrors
    ws_bot_x, ws_bot_z = 0.96, 1.00
    ws_top_x, ws_top_z = 0.72, 1.66
    _append_bm(bm, box((0.14, 1.24, 0.075), (ws_bot_x - 0.04, 0.0, ws_bot_z + 0.01)), "paint", slot_names)
    _append_bm(bm, box((0.14, 1.14, 0.065), (ws_top_x + 0.02, 0.0, ws_top_z + 0.02)), "paint", slot_names)
    for side in (1, -1):
        _add_rect_strut(bm, Vector((ws_bot_x - 0.02, side * 0.61, ws_bot_z)), Vector((ws_top_x + 0.01, side * 0.56, ws_top_z + 0.01)), 0.072, 0.085, "paint", slot_names)
        # Compact matte-dark wing mirrors on lower A-pillars (matching tuktuk.png!)
        _add_angled_beam(bm, Vector((0.88, side * 0.62, 1.14)), Vector((0.88, side * 0.73, 1.16)), 0.014, "trim", slot_names, segments=5)
        _append_bm(bm, box((0.058, 0.092, 0.085), (0.87, side * 0.75, 1.17)), "trim", slot_names)

    ws_norm = Vector((ws_top_z - ws_bot_z, 0.0, ws_bot_x - ws_top_x)).normalized()
    _add_framed_pane(
        bm,
        slot_names,
        Vector((ws_bot_x, -0.56, ws_bot_z + 0.03)),
        Vector((ws_bot_x, 0.56, ws_bot_z + 0.03)),
        Vector((ws_top_x + 0.02, 0.53, ws_top_z - 0.01)),
        Vector((ws_top_x + 0.02, -0.53, ws_top_z - 0.01)),
        -ws_norm,
        c_bl=0.06, c_br=0.06, c_tr=0.07, c_tl=0.07, gasket_w=0.026,
    )

    # 4. Rear yellow passenger tub, sculpted wheel arches, open entry & stepped mid-pod
    for side in (1, -1):
        _add_arched_rear_quarter(bm, slot_names, side, hw, -1.48, -0.42, 0.30, 0.96, rear_axle, 0.36, 0.30)
        # Smooth sculpted driver front cheek fairing tapering cleanly from cowl down to step-in (strictly convex 5-gon!)
        cheek_pts = [(0.14, 0.36), (0.60, 0.36), (0.60, 0.98), (0.30, 0.76), (0.14, 0.68)]
        _append_bm(bm, extrude_contour(cheek_pts, 0.072, center=(0.0, side * (hw - 0.036), 0.0), axis="Y"), "paint", slot_names)

    # Matching fixed low yellow mid-body step box on right (-Y) side (mirrors hinged door_l on +Y side!)
    _append_bm(bm, box((0.46, 0.068, 0.24), (-0.10, -(hw - 0.035), 0.48)), "paint", slot_names)
    _append_bm(bm, box((0.42, 0.074, 0.028), (-0.10, -(hw - 0.035), 0.605)), "trim", slot_names)

    # 5. Clean yellow lower rear bulkhead, vertical corner tail-lamps & chunky matte-dark rear bumper!
    rear_sections = [
        (-1.49, [(-0.56, 0.32), (0.56, 0.32), (0.67, 0.46), (0.66, 0.95), (-0.66, 0.95), (-0.67, 0.46)]),
        (-1.38, [(-0.66, 0.32), (0.66, 0.32), (0.74, 0.46), (0.72, 0.96), (-0.72, 0.96), (-0.74, 0.46)]),
        (-1.26, [(-0.68, 0.32), (0.68, 0.32), (0.75, 0.46), (0.72, 0.96), (-0.72, 0.96), (-0.75, 0.46)]),
    ]
    _append_bm(bm, _loft_closed_sections(rear_sections), "paint", slot_names)

    # Chunky matte-dark wraparound rear bumper (clean toy style, matching tuktuk.png Rear!)
    _append_bm(bm, box((0.11, 1.38, 0.125), (-1.51, 0.0, 0.365)), "trim", slot_names)
    for side in (1, -1):
        _append_bm(bm, box((0.24, 0.085, 0.12), (-1.42, side * (hw - 0.02), 0.365)), "trim", slot_names)
        # Chunky vertical corner tail-lamps (red brake + amber indicator + crisp reverse!)
        _append_bm(bm, box((0.065, 0.145, 0.24), (-1.47, side * 0.56, 0.72)), "trim", slot_names)
        _append_bm(bm, box((0.055, 0.115, 0.115), (-1.488, side * 0.56, 0.775)), "light_brake", slot_names)
        _append_bm(bm, box((0.055, 0.115, 0.065), (-1.488, side * 0.56, 0.68)), "light_indicator", slot_names)
        _append_bm(bm, box((0.055, 0.075, 0.052), (-1.488, side * 0.56, 0.625)), "light_reverse", slot_names)

    # 6. ICONIC CHARCOAL (#353A42) curved faceted soft-top canopy wrapping seamlessly down the rear!
    def canopy_ring(y_eave, z_eave, z_crown):
        return [
            (-y_eave + 0.03, z_eave),
            (y_eave - 0.03, z_eave),
            (y_eave, z_eave + 0.05),
            (y_eave * 0.72, z_crown - 0.022),
            (y_eave * 0.28, z_crown),
            (-y_eave * 0.28, z_crown),
            (-y_eave * 0.72, z_crown - 0.022),
            (-y_eave, z_eave + 0.05),
        ]

    canopy_sections = [
        (-1.47, canopy_ring(0.62, 1.64, 1.80)),
        (-1.26, canopy_ring(0.64, 1.66, 1.85)),
        (-0.62, canopy_ring(0.65, 1.67, 1.87)),
        (0.18, canopy_ring(0.64, 1.67, 1.86)),
        (0.60, canopy_ring(0.61, 1.66, 1.82)),
        (0.76, canopy_ring(0.57, 1.66, 1.78)),
    ]
    _append_bm(bm, _loft_closed_sections(canopy_sections), "canvas", slot_names)

    # Charcoal canopy wraparound rear side sails & back wall enclosing the rear down to z = 0.95!
    # Built cleanly around the compact chamfered rear window opening (y in [-0.36, 0.36], z in [1.22, 1.62])!
    for side in (1, -1):
        # Curved faceted charcoal side-quarter sail tapering forward gently near the roofline!
        sail_r0 = [
            Vector((-1.47, side * 0.62, 0.95)),
            Vector((-1.47, side * 0.71, 0.95)),
            Vector((-1.44, side * 0.64, 1.66)),
            Vector((-1.44, side * 0.56, 1.66)),
        ]
        sail_r1 = [
            Vector((-0.94, side * 0.64, 0.95)),
            Vector((-0.94, side * 0.72, 0.95)),
            Vector((-0.78, side * 0.65, 1.67)),
            Vector((-0.78, side * 0.58, 1.67)),
        ]
        if side < 0:
            sail_r0.reverse()
            sail_r1.reverse()
        _append_bm(bm, _loft_rings([sail_r0, sail_r1], cap_start=True, cap_end=True), "canvas", slot_names)
        # Rear wall charcoal side jamb flanking compact rear window
        _add_rect_strut(bm, Vector((-1.47, side * 0.51, 0.96)), Vector((-1.43, side * 0.49, 1.65)), 0.28, 0.085, "canvas", slot_names)

    # Charcoal rear wall panel below & above the compact chamfered rear window
    _append_bm(bm, box((0.085, 1.24, 0.27), (-1.46, 0.0, 1.09)), "canvas", slot_names)
    _append_bm(bm, box((0.085, 1.18, 0.09), (-1.43, 0.0, 1.64)), "canvas", slot_names)

    # Compact chamfered-corner rear window inset into the charcoal rear wall (z top = 1.615, inside ROOF_BAND of ws 1.65!)
    _add_framed_pane(
        bm,
        slot_names,
        Vector((-1.455, 0.37, 1.23)),
        Vector((-1.455, -0.37, 1.23)),
        Vector((-1.430, -0.35, 1.615)),
        Vector((-1.430, 0.35, 1.615)),
        Vector((1.0, 0.0, 0.0)),
        c_bl=0.05, c_br=0.05, c_tr=0.05, c_tl=0.05, gasket_w=0.022,
    )

    # Glowing TAXI lantern perched right at the front peak of the charcoal canopy (matching tuktuk.png!)
    sign_x = 0.52
    sign_z = 1.825
    _add_taxi_sign(bm, slot_names, sign_x, sign_z, 0.84)

    # 7. Grounded dark interior: dash + meter, driver saddle, rear passenger bench
    _append_bm(bm, box((0.28, 0.92, 0.24), (0.80, 0.0, 0.88), rot=("Y", -0.20)), "trim", slot_names)
    _append_bm(bm, box((0.14, 0.26, 0.10), (0.77, 0.0, 1.02)), "trim", slot_names)
    _append_bm(bm, box((0.09, 0.12, 0.08), (0.76, 0.28, 1.01)), "trim", slot_names)
    _append_bm(bm, box((0.018, 0.08, 0.04), (0.715, 0.28, 1.015)), "light_indicator", slot_names)
    _add_angled_beam(bm, Vector((0.74, 0.0, 0.98)), Vector((0.86, 0.0, 0.52)), 0.024, "trim", slot_names, segments=6)

    # Driver seat (centered at y = 0.0, x = 0.36)
    driver_seat_pos = (0.36, 0.0, 0.56)
    _append_bm(bm, box((0.32, 0.38, 0.22), (0.34, 0.0, 0.42)), "trim", slot_names)
    _append_bm(bm, box((0.40, 0.44, 0.11), (0.36, 0.0, 0.55)), "interior", slot_names)
    _append_bm(bm, box((0.12, 0.42, 0.42), (0.18, 0.0, 0.74), rot=("Y", -0.15)), "interior", slot_names)
    _append_bm(bm, box((0.08, 0.20, 0.11), (0.14, 0.0, 0.98)), "trim", slot_names)

    # Rear passenger bench atop engine plinth
    _append_bm(bm, box((0.48, 1.24, 0.24), (-0.98, 0.0, 0.44)), "trim", slot_names)
    _append_bm(bm, box((0.46, 1.26, 0.14), (-0.96, 0.0, 0.58)), "interior", slot_names)
    _append_bm(bm, box((0.14, 1.24, 0.44), (-1.22, 0.0, 0.82), rot=("Y", -0.14)), "interior", slot_names)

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
    sw_obj = bpy.data.objects.new("steering_wheel", sw_mesh)
    bpy.context.scene.collection.objects.link(sw_obj)
    sw_obj.location = (0.72, 0.0, 1.04)
    sw_obj.parent = root

    placed_spots = {
        "fl": (Vector((front_axle, 0.0, wheel_r)), wheel_r, 0.21, None),
        "rl": (Vector((rear_axle, 0.61, wheel_r)), wheel_r, 0.23, None),
        "rr": (Vector((rear_axle, -0.61, wheel_r)), wheel_r, 0.23, None),
    }
    return (
        body_obj,
        door_obj,
        sw_obj,
        placed_spots,
        hw,
        (sign_x, sign_z),
        (0.64, 0.56, -1.49),
        driver_seat_pos,
    )
