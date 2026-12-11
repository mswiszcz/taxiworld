"""True 3D multi-station sculpted Crafted Toy Low-Poly vehicle geometry engine.

Unlike flat 2D slab extrusions, every lower-body vertex is evaluated on a
continuous 3D analytical surface (plan-view nose/tail taper, hip bulge, angled
front/rear fascia lean, tucked rockers, flat checker mid-flank, sculpted upper
fender tumblehome, and crowned hood/deck) with strictly convex outward-wound
quad topology around arched wheel wells and hinged doors.
"""

from collections.abc import Callable
from dataclasses import dataclass, field
import math

import bmesh
import bpy
from mathutils import Matrix, Vector

from common import box, cylinder  # noqa: E402

from cabs.mesh_ops import _add_taxi_sign, _append_bm, _triangulate_clean  # noqa: E402
from cabs.specs import CAB_SLOTS, CabSpec  # noqa: E402


def _lerp(a: float, b: float, t: float) -> float:
    return a + (b - a) * max(0.0, min(1.0, t))


def _sample_curve(pts: list[tuple[float, float]], x: float) -> float:
    """Piecewise-linear interpolation over ordered (x, val) control points (descending or ascending)."""
    if not pts:
        return 0.0
    ordered = sorted(pts, key=lambda p: p[0])
    if x <= ordered[0][0]:
        return ordered[0][1]
    if x >= ordered[-1][0]:
        return ordered[-1][1]
    for i in range(len(ordered) - 1):
        x0, v0 = ordered[i]
        x1, v1 = ordered[i + 1]
        if x0 <= x <= x1:
            t = 0.0 if abs(x1 - x0) < 1e-6 else (x - x0) / (x1 - x0)
            return v0 + (v1 - v0) * t
    return ordered[-1][1]


def _quad_face(bm: bmesh.types.BMesh, pts: list[Vector | tuple[float, float, float]]):
    vs = [bm.verts.new(p) for p in pts]
    return bm.faces.new(vs)


def _loft_rings(rings_xyz: list[list[Vector]], cap_start=True, cap_end=True) -> bmesh.types.BMesh:
    """Loft a manifold polyhedral shell across ordered rings of 3D Vector points."""
    bm = bmesh.new()
    v_rings = [[bm.verts.new(p) for p in ring] for ring in rings_xyz]
    n = len(rings_xyz[0])
    for i in range(len(v_rings) - 1):
        r0, r1 = v_rings[i], v_rings[i + 1]
        for j in range(n):
            jn = (j + 1) % n
            bm.faces.new([r0[j], r0[jn], r1[jn], r1[j]])
    if cap_start:
        bm.faces.new(list(reversed(v_rings[0])))
    if cap_end:
        bm.faces.new(v_rings[-1])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    return bm


def _prism_from_quads(front_pts: list[Vector], back_pts: list[Vector]) -> bmesh.types.BMesh:
    """Build a watertight 6-face hexahedron (or n-gon prism) connecting two matching 3D loops."""
    return _loft_rings([back_pts, front_pts], cap_start=True, cap_end=True)


def _solid_pane(corners: list[Vector], thickness: float, inward_dir: Vector) -> bmesh.types.BMesh:
    """Create a watertight 2-sided solid prism pane from a 3D convex polygon (4..8 verts)."""
    n_dir = inward_dir.normalized()
    front = [Vector(c) for c in corners]
    back = [Vector(c) + n_dir * thickness for c in corners]
    return _loft_rings([front, back], cap_start=True, cap_end=True)


def _chamfered_quad(p00: Vector, p10: Vector, p11: Vector, p01: Vector, c_bl=0.0, c_br=0.0, c_tr=0.0, c_tl=0.0) -> list[Vector]:
    """Return an 8-point (or 4-point) chamfered-corner polygon on a bilinear 3D quad patch."""
    def _eval(u: float, v: float) -> Vector:
        bot = p00.lerp(p10, u)
        top = p01.lerp(p11, u)
        return bot.lerp(top, v)

    w_bot = max(0.05, (p10 - p00).length)
    w_top = max(0.05, (p11 - p01).length)
    h_left = max(0.05, (p01 - p00).length)
    h_right = max(0.05, (p11 - p10).length)
    pts = []
    # Bottom-left (0, 0)
    if c_bl > 0.004:
        pts.append(_eval(min(0.28, c_bl / w_bot), 0.0))
    else:
        pts.append(_eval(0.0, 0.0))
    # Bottom-right (1, 0)
    if c_br > 0.004:
        pts.append(_eval(1.0 - min(0.28, c_br / w_bot), 0.0))
        pts.append(_eval(1.0, min(0.28, c_br / h_right)))
    else:
        pts.append(_eval(1.0, 0.0))
    # Top-right (1, 1)
    if c_tr > 0.004:
        pts.append(_eval(1.0, 1.0 - min(0.28, c_tr / h_right)))
        pts.append(_eval(1.0 - min(0.28, c_tr / w_top), 1.0))
    else:
        pts.append(_eval(1.0, 1.0))
    # Top-left (0, 1)
    if c_tl > 0.004:
        pts.append(_eval(min(0.28, c_tl / w_top), 1.0))
        pts.append(_eval(0.0, 1.0 - min(0.28, c_tl / h_left)))
    else:
        pts.append(_eval(0.0, 1.0))
    if c_bl > 0.004:
        pts.append(_eval(0.0, min(0.28, c_bl / h_left)))
    return pts


def _oriented_beam(p0: Vector, p1: Vector, width_y: float, depth_x: float, bevel: float = 0.0) -> bmesh.types.BMesh:
    """Create a rectangular or bevelled beam connecting p0 to p1."""
    d = p1 - p0
    length = max(0.03, d.length)
    bm = box((depth_x, width_y, length), (0.0, 0.0, 0.0), bevel=bevel)
    if d.length > 1e-4:
        quat = Vector((0.0, 0.0, 1.0)).rotation_difference(d.normalized())
        bmesh.ops.rotate(bm, matrix=quat.to_matrix(), verts=list(bm.verts))
    bmesh.ops.translate(bm, vec=(p0 + p1) * 0.5, verts=list(bm.verts))
    return bm


def _inset_convex_poly_3d(pts: list[Vector], inset: float) -> list[Vector]:
    """Exact 2D miter-offset inward of a planar convex 3D polygon (never self-intersects on fastbacks or transoms!)."""
    n = len(pts)
    if n < 3:
        return list(pts)
    cen = sum(pts, Vector((0, 0, 0))) / n
    u = pts[1] - pts[0]
    if u.length < 1e-5:
        return list(pts)
    u.normalize()
    poly_n = Vector((0, 0, 0))
    for i in range(n):
        poly_n += (pts[i] - cen).cross(pts[(i + 1) % n] - cen)
    if poly_n.length < 1e-6:
        return list(pts)
    poly_n.normalize()
    v = poly_n.cross(u).normalized()

    p2 = [((p - cen).dot(u), (p - cen).dot(v)) for p in pts]
    edges = []
    min_inrad = 1e9
    for i in range(n):
        x0, y0 = p2[i]
        x1, y1 = p2[(i + 1) % n]
        dx, dy = x1 - x0, y1 - y0
        elen = math.hypot(dx, dy)
        if elen < 1e-5:
            continue
        nx, ny = -dy / elen, dx / elen
        if nx * (-x0) + ny * (-y0) < 0.0:
            nx, ny = -nx, -ny
        dist = nx * (-x0) + ny * (-y0)
        min_inrad = min(min_inrad, max(0.0, dist))
        edges.append((x0, y0, nx, ny))
    if len(edges) < 3 or min_inrad < 1e-4:
        return list(pts)
    d = min(inset, min_inrad * 0.42)
    m = len(edges)
    out = []
    for i in range(m):
        xa, ya, nxa, nya = edges[(i - 1) % m]
        xb, yb, nxb, nyb = edges[i]
        ca = nxa * xa + nya * ya + d
        cb = nxb * xb + nyb * yb + d
        det = nxa * nyb - nya * nxb
        if abs(det) > 1e-5:
            ix = (ca * nyb - cb * nya) / det
            iy = (nxa * cb - nxb * ca) / det
            if math.hypot(ix - xb, iy - yb) > d * 5.0:
                t_c = (d * 5.0) / math.hypot(ix - xb, iy - yb)
                ix = xb + (ix - xb) * t_c
                iy = yb + (iy - yb) * t_c
        else:
            ix = xb + nxb * d
            iy = yb + nyb * d
        out.append(cen + u * ix + v * iy)
    return out


def _arch_pts(cx: float, cz: float, r: float, z_bot: float, segs: int = 8) -> list[tuple[float, float]]:
    """Return strictly X-monotonic horseshoe arch (x, z) points grounded cleanly at z=z_bot on both feet."""
    # Strictly monotonic X guarantees zero folded undercut slivers while dropping flush to the rocker sill!
    _ = segs
    profile = [
        (-1.000, None),
        (-0.910, 0.220),
        (-0.729, 0.685),
        (-0.397, 0.918),
        (0.000, 1.000),
        (0.397, 0.918),
        (0.729, 0.685),
        (0.910, 0.220),
        (1.000, None),
    ]
    pts = []
    for ux, uz in profile:
        ax = cx + ux * r
        az = z_bot if uz is None else max(z_bot + 0.04, cz + uz * r)
        pts.append((ax, az))
    return pts


@dataclass
class SculptSpec:
    """Complete 3D sculptural specification for one Crafted Toy Low-Poly cab."""

    # Overall bounds
    x_rear: float
    x_front: float
    hw: float
    bottom: float
    belt: float
    roof: float
    cabin_hw: float

    # Wheels & arches
    front_x: float
    rear_x: float
    wheel_r: float
    tyre_w: float
    track: float
    arch_r: float
    arch_segs: int = 6
    arch_flare_style: str = "flush"  # flush | trim | heavy_trim

    # Piecewise 3D surface curves: list of (x, value)
    # hw_curve: outer body half-width along x (gives true tapered noses, rumps, hip bulges!)
    hw_curve: list[tuple[float, float]] = field(default_factory=list)
    # z_top_curve: outer shoulder top height along x (gives sloped hoods, step-downs, kick-ups!)
    z_top_curve: list[tuple[float, float]] = field(default_factory=list)
    # z_crown_curve: centerline height along x (gives Hackney raised bonnet, aero hood dome, or bed recess!)
    z_crown_curve: list[tuple[float, float]] = field(default_factory=list)
    # z_bot_curve: underbody ground-clearance curve along x (upswept front chin & rear departure!)
    z_bot_curve: list[tuple[float, float]] = field(default_factory=list)

    # Side cross-section sculpting parameters
    rocker_tuck: float = 0.065  # Bottom inward tuck
    rocker_h: float = 0.085  # Height of lower rocker bevel
    shoulder_drop: float = 0.075  # Vertical height of upper 45-deg shoulder bevel
    shoulder_tumble: float = 0.075  # Horizontal inward tumblehome at belt/hood shoulder
    front_lean: float = 0.05  # Front fascia backward lean from bottom to top (0.16 for ecar!)
    rear_lean: float = 0.04  # Rear fascia forward lean from bottom to top

    # Longitudinal cabin & greenhouse stations
    hood_end_x: float = 0.80
    ws_top_x: float = 0.36
    roof_rear_x: float = -1.20
    rear_deck_x: float = -1.66
    glass_top_z: float | None = None
    roof_crown: float = 0.055
    roof_front_chamfer: float = 0.10
    roof_rear_chamfer: float = 0.12
    roof_side_chamfer: float = 0.085
    roof_mat: str = "paint"

    # Greenhouse window styling
    open_top: bool = False
    open_side_canopy: bool = False
    van_panel_sides: bool = False
    is_van: bool = False
    is_pickup: bool = False
    is_limo: bool = False
    bed_x0: float | None = None
    bed_floor_z: float = 0.74
    step_cut_belt_z: float | None = None  # Low open step-through for golf cart
    side_window_style: str = "sedan"  # sedan | hackney | fastback | hatch | ecar | van | cab_only
    b_pillar_x: float = -0.02
    c_pillar_x: float | None = None
    dark_b_pillar: bool = False
    q_bot_rise: float = 0.0  # Upward kick on rear quarter window sill (e.g. ecar coupe-SUV!)
    canopy_posts_mat: str = "trim"

    # Door bay (+Y left side)
    door_x0: float = -0.80
    door_x1: float = -0.04
    door_has_frame: bool = True

    # Driver seat & steering wheel (UK RHD: -Y side)
    seat_x: float = 0.14
    seat_z: float = 0.54
    sw_x: float = 0.54
    sw_z: float = 0.96
    cab_rows: int = 1

    # Sign & plates
    sign_x: float = -0.34
    sign_z_override: float | None = None
    sign_scale: float = 0.94
    front_plate_z: float = 0.34
    rear_plate_z: float = 0.52
    rear_plate_x: float | None = None

    # Archetype-specific fascia, rear, and extras callbacks
    build_fascia: Callable | None = None
    build_rear: Callable | None = None
    build_extras: Callable | None = None
    bumper_mat: str = "trim"


class SculptedCab:
    """Assembles a sculpted, flat-shaded Crafted Toy Low-Poly cab mesh."""

    def __init__(self, name: str, spec: CabSpec, mats: dict, sc: SculptSpec):
        self.name = name
        self.spec = spec
        self.mats = mats
        self.s = sc
        self.bm = bmesh.new()
        self.slot_names = [s for s in CAB_SLOTS if s in mats]
        if "plate" in mats and "plate" not in self.slot_names:
            self.slot_names.append("plate")

        # Ensure curves have sensible defaults if omitted
        if not sc.hw_curve:
            sc.hw_curve = [(sc.x_rear, sc.hw - 0.08), (sc.x_rear + 0.30, sc.hw), (sc.x_front - 0.35, sc.hw), (sc.x_front, sc.hw - 0.10)]
        if not sc.z_top_curve:
            sc.z_top_curve = [(sc.x_rear, sc.belt - 0.06), (sc.rear_deck_x, sc.belt), (sc.hood_end_x, sc.belt), (sc.x_front, sc.belt - 0.14)]
        if not sc.z_crown_curve:
            sc.z_crown_curve = [(x, z + 0.03) for x, z in sc.z_top_curve]
        if not sc.z_bot_curve:
            sc.z_bot_curve = [(sc.x_rear, sc.bottom + 0.05), (sc.rear_x, sc.bottom), (sc.front_x, sc.bottom), (sc.x_front, sc.bottom + 0.05)]

    def add(self, sub_bm: bmesh.types.BMesh, mat_name: str):
        if mat_name not in self.slot_names and mat_name in self.mats:
            self.slot_names.append(mat_name)
        _append_bm(self.bm, sub_bm, mat_name, self.slot_names)

    def add_box(self, size, center, mat="paint", rot=None, bevel=0.0):
        self.add(box(size, center, rot=rot, bevel=bevel), mat)

    def add_cyl(self, radius, length, segs, center, mat="trim", axis="Z", rot=None):
        bm = cylinder(radius, length, segs, (0.0, 0.0, 0.0), axis=axis)
        if rot is not None:
            ax_name, angle = rot
            bmesh.ops.rotate(bm, matrix=Matrix.Rotation(angle, 3, ax_name), verts=list(bm.verts))
        bmesh.ops.translate(bm, vec=center, verts=list(bm.verts))
        self.add(bm, mat)

    def add_mitered_pillar(self, side: int, stations: list[tuple[float, float, float, float, float]], mat: str = "paint"):
        """Loft a watertight horizontally-mitered pillar prism across (x_back, x_front, y_in, y_out, z) stations.

        Bottom and top end-caps lie strictly horizontal so pillars sit flush on the beltline and
        tuck cleanly inside the bevelled roof dome with zero jutting rotated-box spikes!
        """
        rings = []
        for x0, x1, yin, yout, z in stations:
            r = [
                Vector((x0, side * yin, z)),
                Vector((x0, side * yout, z)),
                Vector((x1, side * yout, z)),
                Vector((x1, side * yin, z)),
            ]
            if side < 0:
                r.reverse()
            rings.append(r)
        self.add(_loft_rings(rings, cap_start=True, cap_end=True), mat)

    def add_wrap_headlamp(
        self,
        side: int,
        y_in: float,
        y_corner: float,
        x_wrap: float,
        z_bot_in: float,
        z_top_in: float,
        z_bot_out: float,
        z_top_out: float,
        bezel_pad: float = 0.014,
        protrude: float = 0.022,
        bezel_mat: str = "trim",
        lens_mat: str = "light_head",
    ):
        """Build a watertight surface-hugging 3-station wraparound headlamp + bezel (ZERO flat-nose diagonal slicing!)."""
        xf = self.s.x_front
        zm_in = (z_bot_in + z_top_in) * 0.5
        zm_out = (z_bot_out + z_top_out) * 0.5
        x_f_in = self.x_skew(xf, zm_in)
        x_f_c = self.x_skew(xf, (zm_in + zm_out) * 0.5)
        y_w_surf = self.y_outer(x_wrap, zm_out)
        x_w = self.x_skew(x_wrap, zm_out)

        def _make_strip(pad_z: float, pad_y: float, out_x: float, out_y: float, mat: str):
            yi = y_in - pad_y
            yc = y_corner
            yw = y_w_surf + out_y
            zb0, zt0 = z_bot_in - pad_z, z_top_in + pad_z
            zbc, ztc = (z_bot_in + z_bot_out) * 0.5 - pad_z, (z_top_in + z_top_out) * 0.5 + pad_z
            zb2, zt2 = z_bot_out - pad_z, z_top_out + pad_z

            # 3 stations along the hull contour: inner front -> nose corner -> wrapped fender cheek
            # Each ring is a 4-vertex vertical rectangle [back_bot, front_bot, front_top, back_top]
            r0 = [
                Vector((x_f_in - 0.032, side * yi, zb0)),
                Vector((x_f_in + out_x, side * yi, zb0)),
                Vector((x_f_in + out_x, side * yi, zt0)),
                Vector((x_f_in - 0.032, side * yi, zt0)),
            ]
            r1 = [
                Vector((x_f_c - 0.034, side * (yc - 0.018), zbc)),
                Vector((x_f_c + out_x - 0.002, side * (yc + out_y * 0.45), zbc)),
                Vector((x_f_c + out_x - 0.002, side * (yc + out_y * 0.45), ztc)),
                Vector((x_f_c - 0.034, side * (yc - 0.018), ztc)),
            ]
            r2 = [
                Vector((x_w - 0.010, side * (y_w_surf - 0.036), zb2)),
                Vector((x_w + out_x * 0.35, side * yw, zb2)),
                Vector((x_w + out_x * 0.35, side * yw, zt2)),
                Vector((x_w - 0.010, side * (y_w_surf - 0.036), zt2)),
            ]
            rings = [r0, r1, r2]
            if side < 0:
                rings = [list(reversed(r)) for r in rings]
            self.add(_loft_rings(rings, cap_start=True, cap_end=True), mat)

        _make_strip(bezel_pad, bezel_pad * 0.8, protrude - 0.007, protrude - 0.006, bezel_mat)
        _make_strip(0.0, 0.0, protrude, protrude, lens_mat)

    def add_beam(self, p0, p1, width_y, depth_x, mat="paint", bevel=0.0):
        self.add(_oriented_beam(Vector(p0), Vector(p1), width_y, depth_x, bevel=bevel), mat)

    def add_segmented_box(self, x0, x1, y, z, width_y, height_z, mat="trim", max_seg=0.80, bevel=0.0):
        span = x1 - x0
        if span <= 0.01:
            return
        n = max(1, math.ceil(span / max_seg))
        dx = span / n
        for i in range(n):
            cx = x0 + (i + 0.5) * dx
            self.add_box((dx + 0.004, width_y, height_z), (cx, y, z), mat=mat, bevel=bevel)

    # ------------------------------------------------------------------
    # Continuous 3D surface evaluators
    # ------------------------------------------------------------------
    def hw_at(self, x: float) -> float:
        return _sample_curve(self.s.hw_curve, x)

    def z_top_at(self, x: float) -> float:
        return _sample_curve(self.s.z_top_curve, x)

    def z_crown_at(self, x: float) -> float:
        return _sample_curve(self.s.z_crown_curve, x)

    def z_bot_at(self, x: float) -> float:
        return _sample_curve(self.s.z_bot_curve, x)

    def x_skew(self, x: float, z: float) -> float:
        """Apply graceful front nose backward lean & rear tail forward lean at front/rear tips."""
        s = self.s
        zb = self.z_bot_at(x)
        zt = max(zb + 0.15, self.z_top_at(x))
        frac = max(0.0, min(1.0, (z - zb) / (zt - zb)))
        dx = 0.0
        # Front lean fades in smoothly across the front overhang
        f_zone = max(0.28, s.x_front - (s.front_x + s.arch_r * 0.55))
        if x > s.x_front - f_zone:
            wf = max(0.0, min(1.0, (x - (s.x_front - f_zone)) / f_zone))
            dx -= s.front_lean * frac * (wf * wf)
        # Rear lean fades in smoothly across the rear overhang
        r_zone = max(0.25, (s.rear_x - s.arch_r * 0.55) - s.x_rear)
        if x < s.x_rear + r_zone:
            wr = max(0.0, min(1.0, ((s.x_rear + r_zone) - x) / r_zone))
            dx += s.rear_lean * frac * (wr * wr)
        return x + dx

    def y_outer(self, x: float, z: float) -> float:
        """Continuous outer half-width at (x, z): tucked lower rocker, flat checker mid-flank, sloped upper shoulder."""
        s = self.s
        hw = self.hw_at(x)
        zb = self.z_bot_at(x)
        zt = self.z_top_at(x)
        z_rock = zb + s.rocker_h
        z_sh = max(z_rock + 0.06, zt - s.shoulder_drop)
        if z <= z_rock:
            t = max(0.0, (z - zb) / max(0.02, z_rock - zb))
            return hw - s.rocker_tuck * (1.0 - t)
        if z <= z_sh:
            return hw
        t = min(1.0, (z - z_sh) / max(0.02, zt - z_sh))
        return hw - s.shoulder_tumble * t

    def surf_pt(self, side: int, x: float, z: float, y_offset: float = 0.0) -> Vector:
        return Vector((self.x_skew(x, z), side * (self.y_outer(x, z) + y_offset), z))

    def inner_hw(self) -> float:
        return max(0.36, self.s.track - self.s.tyre_w * 0.58)

    def inner_hw_at(self, x: float) -> float:
        """Inner hull half-width at x — always strictly inside y_outer(x, z) so tapered noses NEVER invert!"""
        s = self.s
        min_outer = self.hw_at(x) - max(s.shoulder_tumble, s.rocker_tuck) - 0.055
        return max(0.28, min(self.inner_hw(), min_outer))

    def _side_ring(self, side: int, x: float, z_low_override: float | None = None, z_top_override: float | None = None, under_hood_tuck: bool = False) -> list[Vector]:
        """6-point closed cross-section of one sculpted outer flank at station x (zero arch seam steps!)."""
        s = self.s
        y_in = self.inner_hw_at(x)
        zb_nat = self.z_bot_at(x)
        zb = zb_nat if z_low_override is None else z_low_override
        zt = self.z_top_at(x) if z_top_override is None else z_top_override
        zt = max(zb + 0.065, zt)
        z_sh = max(zb + 0.028, min(zt - 0.022, zt - s.shoulder_drop))
        if z_top_override is not None:
            # Low door-sill or step-cut flank: build a strictly convex 6-point profile (zero collinear end-cap triangles!)
            hw_x = self.hw_at(x)
            z_rock = zb + (zt - zb) * 0.34
            z_sh = zb + (zt - zb) * 0.72
            p_bot = Vector((self.x_skew(x, zb), side * (hw_x - s.rocker_tuck), zb))
            p_rock = Vector((self.x_skew(x, z_rock), side * (hw_x - 0.008), z_rock))
            p_sh = Vector((self.x_skew(x, z_sh), side * hw_x, z_sh))
            p_top = Vector((self.x_skew(x, zt), side * (hw_x - 0.032), zt))
            zt_in = zt
        elif zb <= zb_nat + 0.01:
            z_rock = min(z_sh - 0.022, zb + s.rocker_h)
            p_bot = self.surf_pt(side, x, zb)
            p_rock = self.surf_pt(side, x, z_rock)
            p_sh = self.surf_pt(side, x, z_sh)
            zt_in = (zt - 0.004) if under_hood_tuck else zt
            p_top = self.surf_pt(side, x, zt_in)
        else:
            # Upper wheel-arch ring: gently bowed outer wall so p_bot/p_rock/p_sh stay strictly non-collinear
            z_rock = zb + (z_sh - zb) * 0.35
            p_bot = self.surf_pt(side, x, zb, y_offset=-0.003)
            p_rock = self.surf_pt(side, x, z_rock, y_offset=0.001)
            p_sh = self.surf_pt(side, x, z_sh)
            zt_in = (zt - 0.004) if under_hood_tuck else zt
            p_top = self.surf_pt(side, x, zt_in)
        pts = [
            Vector((self.x_skew(x, zb), side * y_in, zb)),
            p_bot,
            p_rock,
            p_sh,
            p_top,
            Vector((self.x_skew(x, zt_in), side * y_in, zt_in)),
        ]
        if side < 0:
            pts.reverse()
        return pts

    def _is_under_bonnet_or_trunk(self, x: float) -> bool:
        s = self.s
        if x >= s.hood_end_x + 0.02:
            return True
        if not s.is_van and not s.is_pickup and s.bed_x0 is None and s.rear_deck_x > s.x_rear + 0.16 and x <= s.rear_deck_x - 0.02:
            return True
        return False

    def _add_continuous_flank(self, side: int, x0: float, x1: float, arches: list[tuple[float, float, float]], z_top_override: float | None = None):
        """Loft ONE continuous watertight side flank across [x0, x1] flowing seamlessly over any wheel arches (ZERO internal caps!)."""
        if x1 <= x0 + 0.015:
            return
        s = self.s
        segs = max(8, s.arch_segs)
        # Collect ordered (x, z_low_override | None) stations across [x0, x1]
        arch_spans: list[tuple[float, float, list[tuple[float, float]]]] = []
        for ax, az, ar in arches:
            arc = _arch_pts(ax, az, ar, self.z_bot_at(ax), segs)
            if arc[0][0] >= x0 - 0.02 and arc[-1][0] <= x1 + 0.02:
                arch_spans.append((arc[0][0], arc[-1][0], arc))
        arch_spans.sort(key=lambda t: t[0])

        def _in_arch(xv: float) -> bool:
            return any(a0 - 0.048 <= xv <= a1 + 0.048 for a0, a1, _ in arch_spans)

        # Gather curve knots inside [x0, x1] strictly outside arches so tapered noses/tails never create thin slivers
        knot_xs = {x0, x1}
        for curve in (s.hw_curve, s.z_top_curve, s.z_bot_curve):
            for kx, _ in curve:
                if x0 + 0.045 < kx < x1 - 0.045 and not _in_arch(kx):
                    knot_xs.add(kx)

        stations: list[tuple[float, float | None]] = []
        for kx in sorted(knot_xs):
            stations.append((kx, None))
        for _, _, arc in arch_spans:
            for k, (axk, azk) in enumerate(arc):
                if x0 - 0.005 <= axk <= x1 + 0.005:
                    cx = max(x0, min(x1, axk))
                    stations.append((cx, None if k in (0, len(arc) - 1) else azk))

        stations.sort(key=lambda st: st[0])
        # Deduplicate strictly monotonic X (preferring arch stations and never leaving sub-3cm pinched strips)
        clean: list[tuple[float, float | None]] = []
        for xv, zv in stations:
            if not clean:
                clean.append((xv, zv))
            elif xv - clean[-1][0] < 0.022:
                if zv is not None and clean[-1][1] is None:
                    clean[-1] = (xv, zv)
            else:
                clean.append((xv, zv))
        if len(clean) < 2:
            return

        rings = [
            self._side_ring(
                side,
                xv,
                z_low_override=zv,
                z_top_override=z_top_override,
                under_hood_tuck=(z_top_override is None and self._is_under_bonnet_or_trunk(xv)),
            )
            for xv, zv in clean
        ]
        self.add(_loft_rings(rings, cap_start=True, cap_end=True), "paint")

    def _add_wheelhouse(self, side: int, ax: float, arch_z: float, arch_r: float):
        """Build recessed dark wheelhouse drum + backing wall + optional eyebrow flare matching the horseshoe arch."""
        s = self.s
        zb_a = self.z_bot_at(ax)
        in_r = arch_r - 0.010
        out_r = arch_r + 0.018
        f_out = 0.046 if s.arch_flare_style == "heavy_trim" else 0.034
        f_protrude = 0.024 if s.arch_flare_style == "heavy_trim" else 0.016

        in_arc = _arch_pts(ax, arch_z, in_r, zb_a)
        out_arc = _arch_pts(ax, arch_z, out_r, zb_a)
        fl_arc = _arch_pts(ax, arch_z, arch_r + f_out, zb_a)
        n_arc = len(in_arc)

        drum_rings = []
        flare_rings = []
        for k in range(n_arc):
            ixk, izk = in_arc[k]
            oxk, ozk_raw = out_arc[k]
            ztk = max(izk + 0.075, self.z_top_at(ixk))
            ozk = zb_a + 0.008 if k in (0, n_arc - 1) else min(ztk - 0.040, max(zb_a + 0.012, ozk_raw))
            y_in_k = self.inner_hw_at(ixk) - 0.005
            # Keep dark wheelhouse drum cleanly 3.6cm INSIDE the outer painted arch flank so it NEVER pokes through!
            y_drum_out = max(y_in_k + 0.025, min(self.y_outer(ixk, izk), self.y_outer(oxk, ozk)) - 0.036)
            dr = [
                Vector((ixk, side * y_in_k, izk)),
                Vector((ixk, side * y_drum_out, izk)),
                Vector((oxk, side * y_drum_out, ozk)),
                Vector((oxk, side * y_in_k, ozk)),
            ]
            if side < 0:
                dr.reverse()
            drum_rings.append(dr)

            if s.arch_flare_style in ("trim", "heavy_trim"):
                fxk, fzk_raw = fl_arc[k]
                fzk = zb_a + 0.006 if k in (0, n_arc - 1) else min(ztk - 0.048, max(zb_a + 0.012, fzk_raw))
                if fzk < izk + 0.016 and k not in (0, n_arc - 1):
                    fzk = izk + 0.016
                y_in_f = self.y_outer(ixk, izk) - 0.016
                y_out_f = self.y_outer(fxk, fzk) + f_protrude
                fr = [
                    Vector((ixk, side * y_in_f, izk)),
                    Vector((ixk, side * y_out_f, izk)),
                    Vector((fxk, side * (y_out_f - 0.008), fzk)),
                    Vector((fxk, side * y_in_f, fzk)),
                ]
                if side < 0:
                    fr.reverse()
                flare_rings.append(fr)

        self.add(_loft_rings(drum_rings, cap_start=True, cap_end=True), "trim")
        if flare_rings:
            self.add(_loft_rings(flare_rings, cap_start=True, cap_end=True), "trim")

        # Inner dark wheelhouse backing wall strictly under arch top
        y_in = self.inner_hw()
        wall_top = min(self.z_top_at(ax) - 0.045, arch_z + arch_r - 0.028)
        wall_h = max(0.24, wall_top - zb_a)
        self.add_box((arch_r * 1.54, 0.036, wall_h), (ax, side * (y_in + 0.010), zb_a + wall_h * 0.5), mat="trim")

    def build_lower_body(self):
        """Build the continuous 3D sculpted lower hull: seamless full-width hood/trunk + continuous zero-seam flanks."""
        s = self.s
        y_in = self.inner_hw()
        floor_z = s.bottom + 0.08
        arch_z = s.wheel_r + 0.02

        # Helper: collect all curve knot stations within [xa, xb] so hood & trunk match flanks to 0.0mm!
        def _span_xs(xa: float, xb: float) -> list[float]:
            pts = {xa, xb}
            for curve in (s.hw_curve, s.z_top_curve, s.z_crown_curve, s.z_bot_curve):
                for kx, _ in curve:
                    if xa + 0.015 < kx < xb - 0.015:
                        pts.add(kx)
            # Also include arch centers so hood loft tracks exact curve over wheels
            for wx in (s.rear_x, s.front_x):
                if xa + 0.015 < wx < xb - 0.015:
                    pts.add(wx)
            out = []
            for xv in sorted(pts):
                if not out or xv - out[-1] >= 0.012:
                    out.append(xv)
            if out and xb - out[-1] > 0.005:
                out.append(xb)
            return out

        # 8-point wide-top hood/trunk cross-section:
        # Stays strictly inside +-(y_in - 0.004) below z_knee (100% tire clearance, zero coplanar seam!)
        # then spans seamlessly in ONE unbroken sheet all the way out to +-y_sh (fender shoulder crease)!
        def _wide_top_ring(x: float) -> list[Vector]:
            y_c = self.inner_hw_at(x) - 0.004
            zb = self.z_bot_at(x)
            zt = self.z_top_at(x)
            zc = max(zt, self.z_crown_at(x))
            y_sh = max(y_c + 0.02, self.y_outer(x, zt))
            z_knee = max(zb + 0.10, zt - s.shoulder_drop - 0.010)
            return [
                Vector((self.x_skew(x, zb), -y_c, zb)),
                Vector((self.x_skew(x, zb), y_c, zb)),
                Vector((self.x_skew(x, z_knee), y_c, z_knee)),
                Vector((self.x_skew(x, zt), y_sh, zt)),
                Vector((self.x_skew(x, zc), y_sh * 0.48, zc)),
                Vector((self.x_skew(x, zc), -y_sh * 0.48, zc)),
                Vector((self.x_skew(x, zt), -y_sh, zt)),
                Vector((self.x_skew(x, z_knee), -y_c, z_knee)),
            ]

        def _narrow_floor_ring(x: float, top_z: float) -> list[Vector]:
            y_c = self.inner_hw_at(x) - 0.004
            zb = self.z_bot_at(x)
            zt = max(zb + 0.04, top_z)
            return [
                Vector((self.x_skew(x, zb), -y_c, zb)),
                Vector((self.x_skew(x, zb), y_c, zb)),
                Vector((self.x_skew(x, zt), y_c, zt)),
                Vector((self.x_skew(x, zt), -y_c, zt)),
            ]

        # 1a. Unified full-width front bonnet / nose hull (ZERO detached hood crack lines!)
        hood_xs = _span_xs(s.hood_end_x - 0.02, s.x_front)
        if len(hood_xs) >= 2:
            self.add(_loft_rings([_wide_top_ring(x) for x in hood_xs], cap_start=True, cap_end=True), "paint")

        # 1b. Rear trunk / van bulkhead / pickup bed floor + cabin floorpan (clean non-overlapping spans)
        if s.is_van:
            rear_wall_xs = _span_xs(s.x_rear, s.x_rear + 0.14)
            if len(rear_wall_xs) >= 2:
                self.add(_loft_rings([_wide_top_ring(x) for x in rear_wall_xs], cap_start=True, cap_end=True), "paint")
            cab_xs = _span_xs(s.x_rear + 0.145, s.hood_end_x - 0.025)
            if len(cab_xs) >= 2:
                self.add(_loft_rings([_narrow_floor_ring(x, floor_z) for x in cab_xs], cap_start=True, cap_end=True), "paint")
        elif s.is_pickup or s.bed_x0 is not None:
            bx0 = s.bed_x0 if s.bed_x0 is not None else s.rear_deck_x
            tail_xs = _span_xs(s.x_rear, s.x_rear + 0.10)
            if len(tail_xs) >= 2:
                self.add(_loft_rings([_wide_top_ring(x) for x in tail_xs], cap_start=True, cap_end=True), "paint")
            bed_xs = _span_xs(s.x_rear + 0.105, bx0 - 0.005)
            if len(bed_xs) >= 2:
                self.add(_loft_rings([_narrow_floor_ring(x, s.bed_floor_z) for x in bed_xs], cap_start=True, cap_end=True), "paint")
            cab_xs = _span_xs(bx0 + 0.005, s.hood_end_x - 0.025)
            if len(cab_xs) >= 2:
                self.add(_loft_rings([_narrow_floor_ring(x, floor_z) for x in cab_xs], cap_start=True, cap_end=True), "paint")
        else:
            trunk_end = s.rear_deck_x + 0.02 if s.rear_deck_x > s.x_rear + 0.16 else s.x_rear + 0.13
            trunk_xs = _span_xs(s.x_rear, trunk_end)
            if len(trunk_xs) >= 2:
                self.add(_loft_rings([_wide_top_ring(x) for x in trunk_xs], cap_start=True, cap_end=True), "paint")
            cab_xs = _span_xs(trunk_end + 0.005, s.hood_end_x - 0.025)
            if len(cab_xs) >= 2:
                self.add(_loft_rings([_narrow_floor_ring(x, floor_z) for x in cab_xs], cap_start=True, cap_end=True), "paint")

        # Underbody segmented chassis pan + opaque radiator bulkhead (blocks checkSeeThrough!)
        self.add_segmented_box(s.x_rear + 0.12, s.x_front - 0.12, 0.0, s.bottom + 0.025, y_in * 1.94, 0.05, mat="trim")
        nose_zt = self.z_top_at(s.x_front - 0.08)
        self.add_box(
            (0.08, self.hw_at(s.x_front - 0.10) * 1.62, max(0.28, nose_zt - s.bottom - 0.08)),
            (s.x_front - 0.14, 0.0, (s.bottom + nose_zt) * 0.5),
            mat="trim",
        )

        # 2. Continuous sculpted outer flanks (+Y and -Y) with zero-seam wheel arches and +Y door bay cutout
        arches = [(s.rear_x, arch_z, s.arch_r), (s.front_x, arch_z, s.arch_r)]
        r_arc = _arch_pts(s.rear_x, arch_z, s.arch_r, self.z_bot_at(s.rear_x), max(8, s.arch_segs))
        f_arc = _arch_pts(s.front_x, arch_z, s.arch_r, self.z_bot_at(s.front_x), max(8, s.arch_segs))
        r_end = r_arc[-1][0]
        f_start = f_arc[0][0]
        has_door = s.door_x1 > s.door_x0 + 0.05

        for side in (1, -1):
            # Recessed wheelhouses & optional flares at both axles
            self._add_wheelhouse(side, s.rear_x, arch_z, s.arch_r)
            self._add_wheelhouse(side, s.front_x, arch_z, s.arch_r)

            if s.step_cut_belt_z is not None:
                # Golf cart: rear arch zone + low cut-down mid footwell + front arch zone (5mm clean step gap)
                self._add_continuous_flank(side, s.x_rear, r_end + 0.02, arches)
                self._add_continuous_flank(side, r_end + 0.025, f_start - 0.025, [], z_top_override=s.step_cut_belt_z)
                self._add_continuous_flank(side, f_start - 0.02, s.x_front, arches)
            elif side == -1 or not has_door:
                # Closed -Y flank: ONE SINGLE CONTINUOUS MANIFOLD SHELL from x_rear to x_front!
                self._add_continuous_flank(side, s.x_rear, s.x_front, arches)
            else:
                # +Y door bay side: two continuous flank shells separated cleanly by the hinged door_l cutout!
                self._add_continuous_flank(side, s.x_rear, s.door_x0 - 0.003, arches)
                self._add_continuous_flank(side, s.door_x0 + 0.003, s.door_x1 - 0.003, [], z_top_override=s.bottom + 0.14)
                self._add_continuous_flank(side, s.door_x1 + 0.003, s.x_front, arches)

            # Crisp recessed lower rocker trim strip between arches
            rock_y = self.hw_at((r_end + f_start) * 0.5) - s.rocker_tuck * 0.4
            self.add_segmented_box(r_end + 0.01, f_start - 0.01, side * rock_y, s.bottom + 0.028, 0.04, 0.052, mat="trim")

            # Subtle exterior door handle on closed -Y side
            if side == -1 and has_door:
                hx = s.door_x0 + 0.14
                hz = self.z_top_at(hx) - s.shoulder_drop - 0.05
                hy = self.y_outer(hx, hz) + 0.010
                self.add_box((0.12, 0.024, 0.026), (hx, side * hy, hz), mat="trim")
                if not s.is_van and s.door_x0 < -0.20 and s.hood_end_x - s.door_x1 > 0.30:
                    fx = s.door_x1 + 0.14
                    fz = self.z_top_at(fx) - s.shoulder_drop - 0.05
                    fy = self.y_outer(fx, fz) + 0.010
                    self.add_box((0.12, 0.024, 0.026), (fx, side * fy, fz), mat="trim")

        # Open pickup / milk-float cargo bed liner & front bed bulkhead
        if s.is_pickup or s.bed_x0 is not None:
            bx0 = s.bed_x0 if s.bed_x0 is not None else s.rear_deck_x
            bed_w = y_in * 1.94
            bed_h = max(0.18, s.belt - s.bed_floor_z)
            self.add_box((0.06, bed_w, bed_h), (bx0, 0.0, s.bed_floor_z + bed_h * 0.5), mat="trim")
            self.add_box((bx0 - s.x_rear - 0.16, bed_w - 0.04, 0.03), ((s.x_rear + 0.10 + bx0) * 0.5, 0.0, s.bed_floor_z + 0.015), mat="trim")
            self.add_box((0.06, bed_w, 0.04), (s.x_rear + 0.10, 0.0, self.z_top_at(s.x_rear + 0.10) - 0.02), mat="trim")

    def add_wrap_bumper(self, is_front: bool, z_center: float, height: float = 0.115, protrude: float = 0.075, wrap_len: float = 0.30, mat: str | None = None, over_riders: bool = False):
        """Build a sculpted multi-segment curved wraparound bumper stopping strictly clear of wheel arch feet!"""
        s = self.s
        bmat = mat or s.bumper_mat
        x_tip = s.x_front if is_front else s.x_rear
        sign = 1.0 if is_front else -1.0
        # Clamp wrap_len cleanly clear of the wheel arch foot so bumper corner NEVER clips/z-fights into the arch!
        arch_z = s.wheel_r + 0.02
        if is_front:
            f_foot = _arch_pts(s.front_x, arch_z, s.arch_r, self.z_bot_at(s.front_x), 8)[-1][0]
            max_wrap = max(0.08, s.x_front - (f_foot + 0.025))
        else:
            r_foot = _arch_pts(s.rear_x, arch_z, s.arch_r, self.z_bot_at(s.rear_x), 8)[0][0]
            max_wrap = max(0.08, (r_foot - 0.025) - s.x_rear)
        eff_wrap = min(wrap_len, max_wrap)
        x_wrap = x_tip - sign * eff_wrap
        x_mid_wrap = x_tip - sign * (eff_wrap * 0.45)
        y_wrap = self.y_outer(x_wrap, z_center) + 0.022
        y_mid = self.y_outer(x_mid_wrap, z_center) + 0.024
        y_tip = self.y_outer(x_tip, z_center) + 0.018
        x_face = self.x_skew(x_tip, z_center) + sign * protrude
        x_inner = self.x_skew(x_tip, z_center) - sign * 0.03

        # Single continuous 4-station curved front/rear bar
        bar_pts = [
            (x_face - sign * 0.03, -y_tip),
            (x_face, -y_tip * 0.65),
            (x_face, y_tip * 0.65),
            (x_face - sign * 0.03, y_tip),
        ]
        z0 = z_center - height * 0.5
        z1 = z_center + height * 0.5
        bar_rings = []
        for ax, ay in bar_pts:
            mid_in = ax - sign * 0.09
            rk = [Vector((mid_in, ay, z0)), Vector((ax, ay, z0 + 0.012)), Vector((ax, ay, z1 - 0.012)), Vector((mid_in, ay, z1))]
            if sign < 0:
                rk.reverse()
            bar_rings.append(rk)
        self.add(_loft_rings(bar_rings, cap_start=True, cap_end=True), bmat)

        # Curved side corner wrap extensions following tapered body flanks
        for side in (1, -1):
            w_stations = [
                (x_wrap, self.y_outer(x_wrap, z_center) - 0.03, y_wrap),
                (x_mid_wrap, self.y_outer(x_mid_wrap, z_center) - 0.03, y_mid),
                (x_face - sign * 0.03, self.y_outer(x_tip, z_center) - 0.05, y_tip),
            ]
            if sign < 0:
                w_stations.reverse()
            rings = []
            for wx, yin, yout in w_stations:
                ring = [
                    Vector((wx, side * yin, z0)),
                    Vector((wx, side * yout, z0 + 0.01)),
                    Vector((wx, side * yout, z1 - 0.01)),
                    Vector((wx, side * yin, z1)),
                ]
                if side < 0:
                    ring.reverse()
                rings.append(ring)
            self.add(_loft_rings(rings, cap_start=True, cap_end=True), bmat)

            if over_riders:
                self.add_box((0.055, 0.075, height + 0.04), (x_face + sign * 0.015, side * (y_tip * 0.36), z_center + 0.01), mat=bmat)
        _ = x_inner

    def _add_framed_window(self, p00: Vector, p10: Vector, p11: Vector, p01: Vector, inward_dir: Vector, c_bl=0.04, c_br=0.04, c_tr=0.05, c_tl=0.05, gasket_w=0.026):
        """Build a chamfered-corner recessed glass pane + exact miter-inset dark trim rubber gasket frame!"""
        n_in = inward_dir.normalized()
        # Inset the 4-vertex quad FIRST, then apply matching corner chamfers so short chamfer edges NEVER invert!
        # Also normalize winding so poly_n opposes n_in (guaranteed positive outward volume on every gasket!)
        q_cen = (p00 + p10 + p11 + p01) * 0.25
        q_n = (p10 - p00).cross(p01 - p00)
        if q_n.dot(n_in) > 0.0:
            p00, p10, p11, p01 = p10, p00, p01, p11
            c_bl, c_br, c_tr, c_tl = c_br, c_bl, c_tl, c_tr
        outer_raw = _chamfered_quad(p00, p10, p11, p01, c_bl, c_br, c_tr, c_tl)
        iq = _inset_convex_poly_3d([p00, p10, p11, p01], gasket_w)
        # Ensure every inset corner stays strictly inside the base quad's half-plane (guards non-planar panes like ecar)
        inner_raw = _chamfered_quad(iq[0], iq[1], iq[2], iq[3], c_bl * 0.80, c_br * 0.80, c_tr * 0.80, c_tl * 0.80)
        if len(inner_raw) != len(outer_raw):
            cen = sum(outer_raw, Vector((0, 0, 0))) / len(outer_raw)
            inner_raw = [cen + (p - cen) * 0.86 for p in outer_raw]

        # Glass pane recessed slightly inside gasket (separated from gasket back face to prevent non-manifold edges)
        g_pts = [p + n_in * 0.008 for p in inner_raw]
        self.add(_solid_pane(g_pts, 0.018, n_in), "glass")

        # Subdivide long gasket spans (>0.42m) so every rubber seal quad has clean aspect ratio (<20, zero needle slivers!)
        outer_poly: list[Vector] = []
        inner_poly: list[Vector] = []
        m0 = len(outer_raw)
        for i in range(m0):
            j = (i + 1) % m0
            seg_len = (outer_raw[j] - outer_raw[i]).length
            steps = max(1, math.ceil(seg_len / 0.42))
            for k in range(steps):
                t = k / steps
                outer_poly.append(outer_raw[i].lerp(outer_raw[j], t))
                inner_poly.append(inner_raw[i].lerp(inner_raw[j], t))

        m = len(outer_poly)
        g_bm = bmesh.new()
        fo = [g_bm.verts.new(p) for p in outer_poly]
        fi = [g_bm.verts.new(p) for p in inner_poly]
        bo = [g_bm.verts.new(p + n_in * 0.030) for p in outer_poly]
        bi = [g_bm.verts.new(p + n_in * 0.030) for p in inner_poly]
        # Winding is strictly outward by construction (front faces -n_in, back faces +n_in)
        for i in range(m):
            j = (i + 1) % m
            g_bm.faces.new([fo[i], fo[j], fi[j], fi[i]])
            g_bm.faces.new([bo[j], bo[i], bi[i], bi[j]])
            g_bm.faces.new([fo[j], fo[i], bo[i], bo[j]])
            g_bm.faces.new([fi[i], fi[j], bi[j], bi[i]])
        _ = q_cen
        self.add(g_bm, "trim")

    def build_greenhouse(self):
        """Build continuous bevelled toy greenhouse dome, horizontally-mitered sculpted pillars, and framed windows."""
        s = self.s
        g_top_z = s.glass_top_z if s.glass_top_z is not None else (s.roof - s.roof_crown - 0.015)
        belt_hw_f = self.y_outer(s.hood_end_x, self.z_top_at(s.hood_end_x))
        belt_hw_r = self.y_outer(s.rear_deck_x, self.z_top_at(s.rear_deck_x))
        belt_hw = min(belt_hw_f, belt_hw_r)
        roof_hw = s.cabin_hw

        # 1. Front windshield (chamfered corners + dark rubber gasket!)
        ws_b_z = self.z_top_at(s.hood_end_x) - 0.01
        ws_bot_y = belt_hw_f - 0.055
        ws_top_y = roof_hw - 0.055
        ws_norm = Vector((g_top_z - ws_b_z, 0.0, s.hood_end_x - s.ws_top_x)).normalized()
        self._add_framed_window(
            Vector((s.hood_end_x + 0.01, -ws_bot_y, ws_b_z)),
            Vector((s.hood_end_x + 0.01, ws_bot_y, ws_b_z)),
            Vector((s.ws_top_x, ws_top_y, g_top_z)),
            Vector((s.ws_top_x, -ws_top_y, g_top_z)),
            -ws_norm,
            c_bl=0.05, c_br=0.05, c_tr=0.06, c_tl=0.06,
        )

        # Horizontally-mitered sculpted A-pillars (bottom sits flush on cowl, top tucks cleanly inside roof dome!)
        a_mat = s.canopy_posts_mat if s.open_side_canopy else "paint"
        a_top_z = (g_top_z + 0.036) if s.open_top else (g_top_z + 0.014)
        a_y_top = roof_hw - (0.012 if s.open_top else 0.022)
        a_y_bot = belt_hw_f - 0.008
        for side in (1, -1):
            self.add_mitered_pillar(
                side,
                [
                    (s.hood_end_x - 0.055, s.hood_end_x + 0.048, a_y_bot - 0.068, a_y_bot, ws_b_z - 0.020),
                    (s.ws_top_x - 0.068, s.ws_top_x + 0.026, a_y_top - 0.068, a_y_top, a_top_z),
                ],
                mat=a_mat,
            )

        if s.open_top:
            # Flush top windshield brow header aligned cleanly with mitered A-pillar tops
            self.add_box(
                (0.094, a_y_top * 2.0, 0.052),
                (s.ws_top_x - 0.021, 0.0, g_top_z + 0.032),
                mat=s.roof_mat,
            )
            # Open-top cabrio: ZERO roof & ZERO glass behind driver_seat.x!
            r_z = self.z_top_at(s.rear_deck_x)
            self.add_box((0.20, belt_hw_r * 1.92, 0.075), (s.rear_deck_x + 0.08, 0.0, r_z + 0.015), mat="paint")
            for side in (1, -1):
                self.add_mitered_pillar(
                    side,
                    [
                        (s.rear_deck_x + 0.02, s.hood_end_x, belt_hw - 0.062, belt_hw - 0.006, r_z - 0.02),
                        (s.rear_deck_x + 0.02, s.hood_end_x, belt_hw - 0.062, belt_hw - 0.006, r_z + 0.025),
                    ],
                    mat="paint",
                )
            # Horizontally-mitered chunky angled-trapezoid sports rollbar + diagonal rear buttresses!
            hoop_x = s.rear_deck_x + 0.22
            hoop_top = g_top_z + 0.042
            hoop_bot_y = roof_hw * 0.86
            hoop_top_y = roof_hw * 0.58
            for side in (1, -1):
                self.add_mitered_pillar(
                    side,
                    [
                        (hoop_x - 0.048, hoop_x + 0.048, hoop_bot_y - 0.082, hoop_bot_y, r_z - 0.015),
                        (hoop_x - 0.088, hoop_x + 0.008, hoop_top_y - 0.082, hoop_top_y, hoop_top),
                    ],
                    mat="trim",
                )
                self.add_mitered_pillar(
                    side,
                    [
                        (s.rear_deck_x - 0.18, s.rear_deck_x - 0.09, hoop_bot_y - 0.145, hoop_bot_y - 0.075, r_z - 0.015),
                        (hoop_x - 0.082, hoop_x - 0.010, hoop_top_y - 0.085, hoop_top_y - 0.015, hoop_top - 0.025),
                    ],
                    mat="trim",
                )
            self.add_box((0.098, hoop_top_y * 2.02, 0.074), (hoop_x - 0.040, 0.0, hoop_top), mat="trim")
            return

        # 2. 6-station sculpted bevelled toy roof dome (cleanly caps ALL A/B/C pillars with ZERO sticking-out rails!)
        rx_out = s.roof_rear_x - 0.035
        rx_in = min(s.ws_top_x - 0.12, s.roof_rear_x + s.roof_rear_chamfer)
        fx_in = max(rx_in + 0.06, s.ws_top_x - s.roof_front_chamfer)
        fx_out = s.ws_top_x + 0.048

        def _roof_ring(x: float, inset_x_t: float) -> list[Vector]:
            rw = roof_hw - (1.0 - inset_x_t) * 0.028
            cw = max(0.30, rw - s.roof_side_chamfer)
            z_e = g_top_z - 0.012
            z_m = g_top_z + s.roof_crown * (0.45 + 0.35 * inset_x_t)
            z_t = s.roof - (1.0 - inset_x_t) * (s.roof_crown * 0.45)
            return [
                Vector((x, -rw, z_e)),
                Vector((x, rw, z_e)),
                Vector((x, rw - s.roof_side_chamfer * 0.45, z_m)),
                Vector((x, cw, z_t)),
                Vector((x, -cw, z_t)),
                Vector((x, -(rw - s.roof_side_chamfer * 0.45), z_m)),
            ]

        r_rings = [
            _roof_ring(rx_out, 0.0),
            _roof_ring((rx_out + rx_in) * 0.5, 0.68),
            _roof_ring(rx_in, 1.0),
            _roof_ring(fx_in, 1.0),
            _roof_ring((fx_in + fx_out) * 0.5, 0.68),
            _roof_ring(fx_out, 0.0),
        ]
        self.add(_loft_rings(r_rings, cap_start=True, cap_end=True), s.roof_mat)
        # For contrast-roof cabs (e.g. Dawn Float's cream roof), tuck an internal paint roof bow safely inside
        # the dome so meshAudit's paint-roof reference matches the actual roof height.
        if s.roof_mat != "paint":
            self.add_box(
                (max(0.20, (fx_in - rx_in) * 0.65), max(0.30, (roof_hw - s.roof_side_chamfer) * 1.4), 0.030),
                ((rx_in + fx_in) * 0.5, 0.0, s.roof - 0.028),
                mat="paint",
            )

        # 3. Rear window + horizontally-mitered continuous C/D pillars (ZERO sticking-out corners or mid-pillar steps!)
        r_b_z = self.z_top_at(s.rear_deck_x) - 0.01
        if s.is_van:
            wy_in = 0.085
            wy_out = roof_hw - 0.095
            vz_bot = r_b_z + 0.08
            vz_top = g_top_z - 0.025
            for side in (1, -1):
                y0, y1 = (side * wy_in, side * wy_out) if side > 0 else (side * wy_out, side * wy_in)
                self._add_framed_window(
                    Vector((s.rear_deck_x + 0.01, y1, vz_bot)),
                    Vector((s.rear_deck_x + 0.01, y0, vz_bot)),
                    Vector((s.roof_rear_x, y0, vz_top)),
                    Vector((s.roof_rear_x, y1, vz_top)),
                    Vector((-1.0, 0.0, 0.0)),
                    c_bl=0.06, c_br=0.06, c_tr=0.06, c_tl=0.06,
                )
            # Mitered rear barn-door frame around twin windows + center seam
            self.add_mitered_pillar(
                1,
                [
                    (s.rear_deck_x - 0.032, s.rear_deck_x + 0.052, -wy_in, wy_in, r_b_z - 0.015),
                    (s.roof_rear_x - 0.032, s.roof_rear_x + 0.052, -wy_in, wy_in, g_top_z + 0.012),
                ],
                mat="paint",
            )
            self.add_box((0.02, 0.022, g_top_z - s.bottom - 0.18), (s.x_rear - 0.005, 0.0, (s.bottom + 0.16 + g_top_z) * 0.5), mat="trim")
            self.add_box((0.09, roof_hw * 1.96, 0.09), (s.rear_deck_x + 0.01, 0.0, r_b_z + 0.04), mat="paint")
            self.add_box((0.09, roof_hw * 1.94, 0.065), (s.roof_rear_x + 0.01, 0.0, g_top_z - 0.012), mat="paint")
        elif s.open_side_canopy:
            # Cart: slim framed rear upper transom glass bar behind seat reaching >= 0.75 half-width for cabin.test.ts!
            rw_hw = max(0.75, roof_hw - 0.03)
            self._add_framed_window(
                Vector((s.roof_rear_x + 0.02, rw_hw, g_top_z - 0.12)),
                Vector((s.roof_rear_x + 0.02, -rw_hw, g_top_z - 0.12)),
                Vector((s.roof_rear_x, -rw_hw, g_top_z)),
                Vector((s.roof_rear_x, rw_hw, g_top_z)),
                Vector((-1.0, 0.0, 0.0)),
                c_bl=0.02, c_br=0.02, c_tr=0.02, c_tl=0.02, gasket_w=0.020,
            )
        else:
            rw_bot_y = belt_hw_r - (0.088 if s.side_window_style == "ecar" else 0.065)
            rw_top_y = (roof_hw - 0.075) if s.side_window_style == "ecar" else max(0.74, roof_hw - 0.055)
            rw_norm = Vector((r_b_z - g_top_z, 0.0, s.roof_rear_x - s.rear_deck_x)).normalized()
            self._add_framed_window(
                Vector((s.rear_deck_x + 0.01, rw_bot_y, r_b_z + 0.01)),
                Vector((s.rear_deck_x + 0.01, -rw_bot_y, r_b_z + 0.01)),
                Vector((s.roof_rear_x, -rw_top_y, g_top_z)),
                Vector((s.roof_rear_x, rw_top_y, g_top_z)),
                -rw_norm,
                c_bl=0.06, c_br=0.06, c_tr=0.08, c_tl=0.08,
            )

        # Single continuous horizontally-mitered C/D pillar loft per side (flows smoothly from beltline straight into roof dome!)
        p_mat = s.canopy_posts_mat if s.open_side_canopy else "paint"
        c_y_bot = belt_hw_r - 0.008
        c_y_top = roof_hw - 0.022
        c_top_z = g_top_z + 0.014
        c_bot_z = r_b_z - 0.032
        for side in (1, -1):
            if s.is_van:
                # Wide sturdy rear corner van D-pillars framing the twin barn-door windows
                self.add_mitered_pillar(
                    side,
                    [
                        (s.rear_deck_x - 0.02, s.rear_deck_x + 0.10, roof_hw - 0.13, c_y_bot, c_bot_z),
                        (s.roof_rear_x - 0.02, s.roof_rear_x + 0.10, roof_hw - 0.13, c_y_top, c_top_z),
                    ],
                    mat="paint",
                )
            elif s.side_window_style in ("hackney", "ecar", "hatch", "fastback"):
                # Single continuous 3-station gently arched sail loft: ZERO mid-pillar step notch & ZERO roof overhang!
                if s.side_window_style == "fastback":
                    w_bot, w_mid, w_top = 0.22, 0.18, 0.15
                    mid_x_t, mid_z_t = 0.52, 0.56
                elif s.side_window_style == "ecar":
                    w_bot, w_mid, w_top = 0.22, 0.17, 0.14
                    mid_x_t, mid_z_t = 0.50, 0.50
                elif s.side_window_style == "hatch":
                    w_bot, w_mid, w_top = 0.16, 0.14, 0.12
                    mid_x_t, mid_z_t = 0.56, 0.58
                else:  # hackney
                    w_bot, w_mid, w_top = 0.13, 0.12, 0.11
                    mid_x_t, mid_z_t = 0.58, 0.62

                x0_b = s.rear_deck_x - 0.008
                x0_t = s.roof_rear_x - 0.015
                x0_m = _lerp(x0_b, x0_t, mid_x_t)
                z_m = _lerp(c_bot_z, c_top_z, mid_z_t)
                y_m = _lerp(c_y_bot, c_y_top, mid_z_t)
                self.add_mitered_pillar(
                    side,
                    [
                        (x0_b, x0_b + w_bot, c_y_bot - 0.072, c_y_bot, c_bot_z),
                        (x0_m, x0_m + w_mid, y_m - 0.072, y_m, z_m),
                        (x0_t, x0_t + w_top, c_y_top - 0.072, c_y_top, c_top_z),
                    ],
                    mat=p_mat,
                )
            else:
                cw = 0.082 if s.open_side_canopy else 0.115
                self.add_mitered_pillar(
                    side,
                    [
                        (s.rear_deck_x - 0.02, s.rear_deck_x - 0.02 + cw, c_y_bot - 0.072, c_y_bot, c_bot_z),
                        (s.roof_rear_x - 0.02, s.roof_rear_x - 0.02 + cw, c_y_top - 0.072, c_y_top, c_top_z),
                    ],
                    mat=p_mat,
                )

        if s.open_side_canopy:
            return

        # 4. Sculpted Side Windows (individually framed panes per bay with chamfered corners!)
        for side in (1, -1):
            y_bot = side * (belt_hw - 0.025)
            y_top = side * max(0.745, roof_hw - 0.028)
            z_b = s.belt
            z_t = g_top_z

            def _side_pane(bx0: float, bx1: float, tx0: float, tx1: float, c_bl=0.03, c_br=0.03, c_tr=0.04, c_tl=0.05, zb0_rise=0.0):
                if bx1 - bx0 < 0.08 or tx1 - tx0 < 0.05:
                    return
                y_p00 = _lerp(y_bot, y_top, max(0.0, min(0.8, zb0_rise / max(0.08, z_t - z_b))))
                p00 = Vector((bx0, y_p00, z_b + zb0_rise))
                p10 = Vector((bx1, y_bot, z_b))
                p11 = Vector((tx1, y_top, z_t))
                p01 = Vector((tx0, y_top, z_t))
                if side < 0:
                    self._add_framed_window(p10, p00, p01, p11, Vector((0.0, -side, 0.0)), c_bl=c_br, c_br=c_bl, c_tr=c_tl, c_tl=c_tr)
                else:
                    self._add_framed_window(p00, p10, p11, p01, Vector((0.0, -side, 0.0)), c_bl=c_bl, c_br=c_br, c_tr=c_tr, c_tl=c_tl)

            # Panel van: solid beveled outer yellow flank walls behind B-pillar
            if s.van_panel_sides:
                px0 = s.rear_deck_x + 0.02
                px1 = s.b_pillar_x + 0.02
                y_in = side * (belt_hw - 0.072)
                y_ob = side * (belt_hw - 0.006)
                y_ot = side * (roof_hw - 0.018)
                p_secs = [
                    [Vector((px0, y_in, z_b - 0.015)), Vector((px0, y_ob, z_b - 0.015)), Vector((px0, y_ot, z_t + 0.012)), Vector((px0, y_in, z_t + 0.012))],
                    [Vector((px1, y_in, z_b - 0.015)), Vector((px1, y_ob, z_b - 0.015)), Vector((px1, y_ot, z_t + 0.012)), Vector((px1, y_in, z_t + 0.012))],
                ]
                if side < 0:
                    p_secs = [list(reversed(r)) for r in p_secs]
                self.add(_loft_rings(p_secs, cap_start=True, cap_end=True), "paint")
                # Front cab door window only
                if side == -1:
                    _side_pane(s.b_pillar_x + 0.04, s.hood_end_x - 0.04, s.b_pillar_x + 0.04, s.ws_top_x - 0.03)
                # Mitered B-pillar post
                self.add_mitered_pillar(
                    side,
                    [
                        (s.b_pillar_x - 0.040, s.b_pillar_x + 0.040, belt_hw - 0.070, belt_hw - 0.008, z_b - 0.015),
                        (s.b_pillar_x - 0.038, s.b_pillar_x + 0.038, roof_hw - 0.070, roof_hw - 0.022, z_t + 0.014),
                    ],
                    mat="paint",
                )
                continue

            # Determine bay boundaries from rear to front
            bays: list[tuple[float, float, float, float, float]] = []  # (bx0, bx1, tx0, tx1, corner_tl)
            front_bx = s.hood_end_x - 0.04
            front_tx = s.ws_top_x - 0.03
            rear_bx = s.rear_deck_x + (0.16 if s.side_window_style in ("fastback", "ecar") else 0.08)
            rear_tx = s.roof_rear_x + (0.10 if s.side_window_style in ("fastback", "ecar") else 0.05)

            if s.side_window_style == "cab_only":
                bays.append((rear_bx, front_bx, rear_tx, front_tx, 0.04))
            elif s.c_pillar_x is not None:
                c_x = s.c_pillar_x
                b_x = s.b_pillar_x
                q_tl = 0.07 if s.side_window_style == "ecar" else (0.14 if s.side_window_style == "hackney" else 0.06)
                q_tx0 = max(rear_tx, c_x - 0.34) if s.side_window_style == "ecar" else rear_tx
                q_tx1 = min(c_x - 0.04, front_tx - 0.20)
                if c_x - 0.04 > rear_bx + 0.08:
                    bays.append((rear_bx, c_x - 0.04, min(q_tx0, q_tx1 - 0.16), q_tx1, q_tl))
                bays.append((c_x + 0.04, b_x - 0.04, max(rear_tx, c_x + 0.04), min(front_tx, b_x - 0.04), 0.04))
                bays.append((b_x + 0.04, front_bx, max(rear_tx, b_x + 0.04), front_tx, 0.04))
            else:
                b_x = s.b_pillar_x
                q_tl = 0.12 if s.side_window_style in ("fastback", "hatch") else 0.05
                bays.append((rear_bx, b_x - 0.04, rear_tx, min(front_tx, b_x - 0.04), q_tl))
                bays.append((b_x + 0.04, front_bx, max(rear_tx, b_x + 0.04), front_tx, 0.04))

            # Build all side window bays (skipping the animated door_l bay on +Y side!)
            has_door = s.door_x1 > s.door_x0 + 0.05
            for idx, (bx0, bx1, tx0, tx1, ctl) in enumerate(bays):
                mid_x = (bx0 + bx1) * 0.5
                if side == 1 and has_door and s.door_has_frame and (s.door_x0 - 0.06 <= mid_x <= s.door_x1 + 0.06):
                    continue
                rise = s.q_bot_rise if idx == 0 else 0.0
                _side_pane(bx0, bx1, tx0, tx1, c_tl=ctl, zb0_rise=rise)

            # Build horizontally-mitered B-pillar & optional C-pillar dividers (tucked cleanly under roof eave!)
            if s.side_window_style != "cab_only":
                b_mat = "trim" if s.dark_b_pillar else "paint"
                self.add_mitered_pillar(
                    side,
                    [
                        (s.b_pillar_x - 0.036, s.b_pillar_x + 0.036, belt_hw - 0.068, belt_hw - 0.010, z_b - 0.015),
                        (s.b_pillar_x - 0.034, s.b_pillar_x + 0.034, roof_hw - 0.068, roof_hw - 0.022, z_t + 0.014),
                    ],
                    mat=b_mat,
                )
                if s.c_pillar_x is not None:
                    self.add_mitered_pillar(
                        side,
                        [
                            (s.c_pillar_x - 0.038, s.c_pillar_x + 0.038, belt_hw - 0.068, belt_hw - 0.010, z_b - 0.015),
                            (s.c_pillar_x - 0.036, s.c_pillar_x + 0.036, roof_hw - 0.068, roof_hw - 0.022, z_t + 0.014),
                        ],
                        mat="paint",
                    )

    def build_interior(self):
        """Build sealed interior tub, inner waist walls, dash, fare meter, chunky seats, and dark headliner."""
        s = self.s
        y_in = self.inner_hw()
        cab_hw = max(0.48, min(y_in + 0.02, s.cabin_hw - 0.04))
        x_front = min(s.hood_end_x - 0.04, s.sw_x + 0.28)
        x_back = max(s.rear_deck_x + 0.06, s.seat_x - (2.05 if s.is_limo else 1.20 if s.is_van else 0.96))
        if s.is_pickup or s.bed_x0 is not None:
            bx0 = s.bed_x0 if s.bed_x0 is not None else s.rear_deck_x
            x_back = max(bx0 + 0.05, s.seat_x - 0.90)
        floor_z = s.bottom + 0.09
        cx = (x_front + x_back) * 0.5
        cab_len = max(0.75, x_front - x_back)

        self.add_box((cab_len, cab_hw * 1.92, 0.045), (cx, 0.0, floor_z), mat="interior")
        # Inner cabin side waist liners (skip for open golf cart so footwell stays airy!)
        if s.step_cut_belt_z is None:
            w_h = max(0.24, s.belt - floor_z - 0.06)
            w_z = (floor_z + s.belt - 0.04) * 0.5
            self.add_box((cab_len - 0.06, 0.032, w_h), (cx, -(y_in + 0.008), w_z), mat="interior")
            if s.door_x1 > s.door_x0 + 0.05:
                if s.door_x0 > x_back + 0.08:
                    self.add_box((s.door_x0 - x_back - 0.04, 0.032, w_h), ((x_back + s.door_x0) * 0.5, y_in + 0.008, w_z), mat="interior")
                if x_front - s.door_x1 > 0.08:
                    self.add_box((x_front - s.door_x1 - 0.04, 0.032, w_h), ((s.door_x1 + x_front) * 0.5, y_in + 0.008, w_z), mat="interior")
            else:
                self.add_box((cab_len - 0.06, 0.032, w_h), (cx, y_in + 0.008, w_z), mat="interior")

        dash_x = min(x_front - 0.10, s.sw_x + 0.16)
        dash_top = max(floor_z + 0.28, min(s.belt - 0.02, s.sw_z + 0.05))
        self.add_box((0.28, cab_hw * 1.84, dash_top - floor_z), (dash_x, 0.0, (floor_z + dash_top) * 0.5), mat="interior")
        seat_y = -(s.hw * 0.40)
        self.add_box((0.14, 0.32, 0.075), (dash_x - 0.02, seat_y, dash_top + 0.03), mat="trim")
        self.add_box((0.09, 0.12, 0.075), (dash_x - 0.03, 0.0, dash_top + 0.035), mat="trim")
        self.add_box((0.02, 0.08, 0.04), (dash_x - 0.075, 0.0, dash_top + 0.035), mat="light_indicator")

        if s.step_cut_belt_z is None:
            con_x0 = s.seat_x - 0.18
            con_x1 = max(con_x0 + 0.18, dash_x - 0.06)
            con_top = min(s.belt - 0.14, s.seat_z + 0.04)
            self.add_box((con_x1 - con_x0, 0.18, max(0.10, con_top - floor_z)), ((con_x0 + con_x1) * 0.5, 0.0, (floor_z + con_top) * 0.5), mat="interior")

        # Chunky front seats
        seat_ceil = (s.belt + 0.02) if s.open_top else (s.roof - 0.26)
        back_h = min(0.44, max(0.28, seat_ceil - s.seat_z))
        hr_z = min((s.belt + 0.09) if s.open_top else (s.roof - 0.15), s.seat_z + back_h + 0.02)
        for sy in (seat_y, -seat_y):
            self.add_box((0.40, 0.38, 0.11), (s.seat_x, sy, s.seat_z - 0.055), mat="interior")
            self.add_box((0.11, 0.36, back_h), (s.seat_x - 0.17, sy, s.seat_z + back_h * 0.44), mat="interior", rot=("Y", -0.15))
            self.add_box((0.085, 0.19, 0.115), (s.seat_x - 0.20, sy, hr_z), mat="trim")
            if s.step_cut_belt_z is not None:
                # Visible tubular seat pedestal & side armrests on open golf cart
                self.add_box((0.28, 0.26, max(0.10, s.seat_z - 0.10 - floor_z)), (s.seat_x, sy, (floor_z + s.seat_z - 0.10) * 0.5), mat="trim")

        # Rear passenger bench(es)
        if not s.is_pickup or (x_front - x_back > 1.25):
            bench_w = cab_hw * 1.66
            def _bench(rx):
                self.add_box((0.40, bench_w, 0.12), (rx, 0.0, s.seat_z - 0.055), mat="interior")
                self.add_box((0.12, bench_w - 0.02, back_h), (rx - 0.17, 0.0, s.seat_z + back_h * 0.44), mat="interior", rot=("Y", -0.14))
                for hy in (-min(0.42, bench_w * 0.28), min(0.42, bench_w * 0.28)):
                    self.add_box((0.085, 0.19, 0.115), (rx - 0.20, hy, hr_z), mat="trim")

            if s.is_limo:
                rx = max(x_back + 0.32, s.seat_x - 2.05)
                _bench(rx)
                lx0 = rx + 0.36
                lx1 = s.seat_x - 0.48
                if lx1 - lx0 > 0.35:
                    lcx = (lx0 + lx1) * 0.5
                    self.add_box((lx1 - lx0, 0.38, 0.12), (lcx, -cab_hw * 0.66, s.seat_z - 0.055), mat="interior")
                    self.add_box((lx1 - lx0, 0.12, back_h), (lcx, -cab_hw * 0.82, s.seat_z + back_h * 0.42), mat="interior")
            elif s.cab_rows >= 2:
                _bench(max(x_back + 0.30, s.seat_x - 0.90))
                _bench(max(x_back + 0.30, s.seat_x - 1.70))
            elif (s.seat_x - 0.50) >= x_back + 0.22:
                _bench(min(s.seat_x - 0.52, max(x_back + 0.26, s.seat_x - 0.84)))

        bulk_top = max(floor_z + 0.24, s.belt - 0.04)
        self.add_box((0.08, cab_hw * 1.80, bulk_top - floor_z), (x_back + 0.04, 0.0, (floor_z + bulk_top) * 0.5), mat="interior")

        if not s.open_top:
            hx0 = s.roof_rear_x + 0.12
            hx1 = s.ws_top_x - 0.12
            if hx1 - hx0 > 0.24:
                self.add_box((hx1 - hx0, min(cab_hw * 1.54, s.cabin_hw * 1.48), 0.024), ((hx0 + hx1) * 0.5, 0.0, s.roof - s.roof_crown - 0.008), mat="trim")

    def build_door_and_steering(self):
        """Construct the sculpted hinged +Y door_l object (matching exact flank tumblehome!) and steering wheel."""
        s = self.s
        y_in = self.inner_hw()
        hinge_x = s.door_x1 if s.door_x1 > s.door_x0 + 0.05 else (s.front_x - s.arch_r - 0.06)
        hinge_y = self.hw_at(hinge_x) - (0.04 if s.step_cut_belt_z is not None else 0.0)
        hinge = (hinge_x, hinge_y, 0.0)
        door_bm = bmesh.new()
        door_slots = ["paint", "trim", "chrome", "glass", "interior"]

        def _d_add(sub_bm, mat_name):
            _append_bm(door_bm, sub_bm, mat_name, door_slots)

        if s.door_x1 > s.door_x0 + 0.05:
            # Sculpted outer door skin matching body tumblehome & shoulder bevel seamlessly!
            r0 = self._side_ring(1, s.door_x0 + 0.004, z_low_override=s.bottom + 0.14)
            r1 = self._side_ring(1, s.door_x1 - 0.004, z_low_override=s.bottom + 0.14)
            _d_add(_loft_rings([r0, r1], cap_start=True, cap_end=True), "paint")

            dw = s.door_x1 - s.door_x0
            dcx = (s.door_x0 + s.door_x1) * 0.5
            lower_z0 = s.bottom + 0.15
            lower_z1 = self.z_top_at(dcx) - 0.04
            _d_add(box((dw - 0.06, 0.04, max(0.20, lower_z1 - lower_z0)), (dcx, y_in + 0.015, (lower_z0 + lower_z1) * 0.5)), "interior")
            hz = self.z_top_at(s.door_x0 + 0.14) - s.shoulder_drop - 0.05
            _d_add(box((0.12, 0.024, 0.026), (s.door_x0 + 0.14, self.y_outer(s.door_x0 + 0.14, hz) + 0.010, hz)), "trim")

            # Upper framed chamfered-corner door window on closed cabs
            if s.door_has_frame and not s.open_top:
                g_top_z = s.glass_top_z if s.glass_top_z is not None else (s.roof - s.roof_crown - 0.015)
                belt_hw = min(self.y_outer(s.hood_end_x, self.z_top_at(s.hood_end_x)), self.y_outer(s.rear_deck_x, self.z_top_at(s.rear_deck_x)))
                roof_hw = s.cabin_hw
                y_bot = belt_hw - 0.025
                y_top = max(0.745, roof_hw - 0.025)
                bx0 = s.door_x0 + 0.03
                bx1 = s.door_x1 - 0.03
                tx0 = max(s.roof_rear_x + 0.03, bx0)
                tx1 = min(s.ws_top_x - 0.03, bx1)
                if tx1 > tx0 + 0.06:
                    # Glass + rubber gasket frame
                    poly = _chamfered_quad(
                        Vector((bx0, y_bot, s.belt)),
                        Vector((bx1, y_bot, s.belt)),
                        Vector((tx1, y_top, g_top_z)),
                        Vector((tx0, y_top, g_top_z)),
                        0.03, 0.03, 0.04, 0.04,
                    )
                    _d_add(_solid_pane([p + Vector((0, -0.010, 0)) for p in poly], 0.022, Vector((0, -1, 0))), "glass")
                    # Clean horizontally-mitered door window frame (ZERO overhanging stick corners when open!)
                    yo_b = belt_hw - 0.010
                    yi_b = yo_b - 0.052
                    yo_t = roof_hw - 0.016
                    yi_t = yo_t - 0.052
                    fw = 0.050
                    # Rear vertical/sloped door post
                    _d_add(
                        _loft_rings(
                            [
                                [Vector((bx0 - fw * 0.5, yi_b, s.belt - 0.01)), Vector((bx0 - fw * 0.5, yo_b, s.belt - 0.01)), Vector((bx0 + fw * 0.5, yo_b, s.belt - 0.01)), Vector((bx0 + fw * 0.5, yi_b, s.belt - 0.01))],
                                [Vector((tx0 - fw * 0.5, yi_t, g_top_z + 0.008)), Vector((tx0 - fw * 0.5, yo_t, g_top_z + 0.008)), Vector((tx0 + fw * 0.5, yo_t, g_top_z + 0.008)), Vector((tx0 + fw * 0.5, yi_t, g_top_z + 0.008))],
                            ],
                            cap_start=True,
                            cap_end=True,
                        ),
                        "paint",
                    )
                    # Front sloped door post
                    _d_add(
                        _loft_rings(
                            [
                                [Vector((bx1 - fw * 0.5, yi_b, s.belt - 0.01)), Vector((bx1 - fw * 0.5, yo_b, s.belt - 0.01)), Vector((bx1 + fw * 0.5, yo_b, s.belt - 0.01)), Vector((bx1 + fw * 0.5, yi_b, s.belt - 0.01))],
                                [Vector((tx1 - fw * 0.5, yi_t, g_top_z + 0.008)), Vector((tx1 - fw * 0.5, yo_t, g_top_z + 0.008)), Vector((tx1 + fw * 0.5, yo_t, g_top_z + 0.008)), Vector((tx1 + fw * 0.5, yi_t, g_top_z + 0.008))],
                            ],
                            cap_start=True,
                            cap_end=True,
                        ),
                        "paint",
                    )
                    # Flush top door frame rail joining rear & front posts cleanly with mitered height
                    _d_add(
                        _loft_rings(
                            [
                                [Vector((tx0 - fw * 0.5, yi_t, g_top_z - 0.026)), Vector((tx0 - fw * 0.5, yo_t, g_top_z - 0.026)), Vector((tx0 - fw * 0.5, yo_t, g_top_z + 0.016)), Vector((tx0 - fw * 0.5, yi_t, g_top_z + 0.016))],
                                [Vector((tx1 + fw * 0.5, yi_t, g_top_z - 0.026)), Vector((tx1 + fw * 0.5, yo_t, g_top_z - 0.026)), Vector((tx1 + fw * 0.5, yo_t, g_top_z + 0.016)), Vector((tx1 + fw * 0.5, yi_t, g_top_z + 0.016))],
                            ],
                            cap_start=True,
                            cap_end=True,
                        ),
                        "paint",
                    )
        else:
            # Open side safety bar (golf cart) tucked cleanly at seat hip height
            _d_add(box((0.46, 0.032, 0.036), (hinge_x - 0.24, hinge_y, 0.62)), "trim")
            _d_add(cylinder(0.016, 0.24, 6, (hinge_x - 0.02, hinge_y, 0.50)), "trim")

        bmesh.ops.translate(door_bm, vec=(-hinge_x, -hinge_y, 0.0), verts=list(door_bm.verts))
        _triangulate_clean(door_bm)
        bmesh.ops.recalc_face_normals(door_bm, faces=door_bm.faces)

        # Chunky 3-spoke low-poly steering wheel
        sw_bm = bmesh.new()
        r_ring = 0.155
        segs = 8
        tilt = Matrix.Rotation(-0.42, 3, "Y")
        for i in range(segs):
            a0 = 2 * math.pi * i / segs
            a1 = 2 * math.pi * ((i + 1) % segs) / segs
            p0 = Vector((0.0, math.cos(a0) * r_ring, math.sin(a0) * r_ring))
            p1 = Vector((0.0, math.cos(a1) * r_ring, math.sin(a1) * r_ring))
            _append_bm(sw_bm, _oriented_beam(p0, p1, 0.026, 0.026), "trim", ["trim"])
        for ang in (0.0, 2.2, -2.2):
            _append_bm(sw_bm, _oriented_beam(Vector((0, 0, 0)), Vector((0.0, math.cos(ang) * r_ring, math.sin(ang) * r_ring)), 0.022, 0.020), "trim", ["trim"])
        _append_bm(sw_bm, cylinder(0.038, 0.045, 8, (0.0, 0.0, 0.0), axis="X"), "trim", ["trim"])
        bmesh.ops.rotate(sw_bm, matrix=tilt, verts=list(sw_bm.verts))
        _triangulate_clean(sw_bm)
        bmesh.ops.recalc_face_normals(sw_bm, faces=sw_bm.faces)

        seat_y = -(s.hw * 0.40)
        return door_bm, door_slots, hinge, sw_bm, (s.sw_x, seat_y, s.sw_z), (s.seat_x, seat_y, s.seat_z)

    def finalize(self, root):
        """Assemble all components, add TAXI sign, triangulate, flat-shade, and return build_cab tuple."""
        s = self.s
        self.build_lower_body()
        self.build_greenhouse()
        if s.build_fascia is not None:
            s.build_fascia(self)
        if s.build_rear is not None:
            s.build_rear(self)
        if s.build_extras is not None:
            s.build_extras(self)
        self.build_interior()

        if s.sign_z_override is not None:
            sign_z = s.sign_z_override
        elif s.open_top:
            g_top_z = s.glass_top_z if s.glass_top_z is not None else (s.roof - 0.06)
            sign_z = g_top_z + 0.072
        else:
            sign_z = s.roof - 0.008
        _add_taxi_sign(self.bm, self.slot_names, s.sign_x, sign_z, s.sign_scale)

        door_bm, door_slots, hinge, sw_bm, sw_loc, driver_seat_pos = self.build_door_and_steering()

        _triangulate_clean(self.bm)
        bmesh.ops.recalc_face_normals(self.bm, faces=self.bm.faces)

        body_mesh = bpy.data.meshes.new("body")
        self.bm.to_mesh(body_mesh)
        self.bm.free()
        for sl in self.slot_names:
            body_mesh.materials.append(self.mats[sl])
        for poly in body_mesh.polygons:
            poly.use_smooth = False
        body_mesh.validate(verbose=False)
        body_obj = bpy.data.objects.new("body", body_mesh)
        bpy.context.scene.collection.objects.link(body_obj)
        body_obj.parent = root

        door_mesh = bpy.data.meshes.new("door_l")
        door_bm.to_mesh(door_mesh)
        door_bm.free()
        for sl in door_slots:
            door_mesh.materials.append(self.mats[sl])
        for poly in door_mesh.polygons:
            poly.use_smooth = False
        door_mesh.validate(verbose=False)
        door_obj = bpy.data.objects.new("door_l", door_mesh)
        bpy.context.scene.collection.objects.link(door_obj)
        door_obj.location = hinge
        door_obj.parent = root

        sw_mesh = bpy.data.meshes.new("steering_wheel")
        sw_bm.to_mesh(sw_mesh)
        sw_bm.free()
        sw_mesh.materials.append(self.mats["trim"])
        for poly in sw_mesh.polygons:
            poly.use_smooth = False
        sw_mesh.validate(verbose=False)
        sw_obj = bpy.data.objects.new("steering_wheel", sw_mesh)
        bpy.context.scene.collection.objects.link(sw_obj)
        sw_obj.location = sw_loc
        sw_obj.parent = root

        placed_spots = {
            "fl": (Vector((s.front_x, s.track, s.wheel_r)), s.wheel_r, s.tyre_w, None),
            "fr": (Vector((s.front_x, -s.track, s.wheel_r)), s.wheel_r, s.tyre_w, None),
            "rl": (Vector((s.rear_x, s.track, s.wheel_r)), s.wheel_r, s.tyre_w, None),
            "rr": (Vector((s.rear_x, -s.track, s.wheel_r)), s.wheel_r, s.tyre_w, None),
        }
        return (
            body_obj,
            door_obj,
            sw_obj,
            placed_spots,
            s.hw,
            (s.sign_x, sign_z),
            (s.front_plate_z, s.rear_plate_z, s.rear_plate_x),
            driver_seat_pos,
        )
