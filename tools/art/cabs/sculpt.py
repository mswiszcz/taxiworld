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

    w_len = max(0.05, (p10 - p00).length)
    h_len = max(0.05, (p01 - p00).length)
    pts = []
    # Bottom-left (0, 0)
    if c_bl > 0.004:
        pts.append(_eval(min(0.4, c_bl / w_len), 0.0))
    else:
        pts.append(_eval(0.0, 0.0))
    # Bottom-right (1, 0)
    if c_br > 0.004:
        pts.append(_eval(1.0 - min(0.4, c_br / w_len), 0.0))
        pts.append(_eval(1.0, min(0.4, c_br / h_len)))
    else:
        pts.append(_eval(1.0, 0.0))
    # Top-right (1, 1)
    if c_tr > 0.004:
        pts.append(_eval(1.0, 1.0 - min(0.4, c_tr / h_len)))
        pts.append(_eval(1.0 - min(0.4, c_tr / w_len), 1.0))
    else:
        pts.append(_eval(1.0, 1.0))
    # Top-left (0, 1)
    if c_tl > 0.004:
        pts.append(_eval(min(0.4, c_tl / w_len), 1.0))
        pts.append(_eval(0.0, 1.0 - min(0.4, c_tl / h_len)))
    else:
        pts.append(_eval(0.0, 1.0))
    if c_bl > 0.004:
        pts.append(_eval(0.0, min(0.4, c_bl / h_len)))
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


def _arch_pts(cx: float, cz: float, r: float, z_bot: float, segs: int = 6) -> list[tuple[float, float]]:
    """Return ordered (x, z) points from rear arch foot to front arch foot."""
    pts = []
    for k in range(segs + 1):
        ang = math.pi * (1.0 - k / segs)
        ax = cx + math.cos(ang) * r
        az = max(z_bot + 0.01, cz + math.sin(ang) * r)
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

    def _side_ring(self, side: int, x: float, z_low_override: float | None = None, z_top_override: float | None = None) -> list[Vector]:
        """6-point closed cross-section of one sculpted outer flank at station x (CW/CCW unified via loft)."""
        s = self.s
        y_in = self.inner_hw_at(x)
        zb = self.z_bot_at(x) if z_low_override is None else z_low_override
        zt = self.z_top_at(x) if z_top_override is None else z_top_override
        z_rock = min(zt - 0.05, zb + s.rocker_h)
        z_sh = max(z_rock + 0.03, zt - s.shoulder_drop)
        pts = [
            Vector((self.x_skew(x, zb), side * y_in, zb)),
            self.surf_pt(side, x, zb),
            self.surf_pt(side, x, z_rock),
            self.surf_pt(side, x, z_sh),
            self.surf_pt(side, x, zt),
            Vector((self.x_skew(x, zt), side * y_in, zt)),
        ]
        if side < 0:
            pts.reverse()
        return pts

    def _add_sculpted_flank_span(self, side: int, xs: list[float], mat="paint", z_low_override=None, z_top_override=None):
        """Loft a sculpted multi-station flank span between ordered x stations."""
        if len(xs) < 2:
            return
        rings = [self._side_ring(side, x, z_low_override=z_low_override, z_top_override=z_top_override) for x in xs]
        self.add(_loft_rings(rings, cap_start=True, cap_end=True), mat)

    def _add_sculpted_arch_zone(self, side: int, x0: float, x1: float, ax: float, arch_z: float, arch_r: float):
        """Build a 3D sculpted wheel-arch surround with exact surface tumblehome + recessed arched wheelhouse tub."""
        s = self.s
        y_in = self.inner_hw()
        arc = _arch_pts(ax, arch_z, arch_r, self.z_bot_at(ax), s.arch_segs)

        # Rear cheek before arch
        if arc[0][0] > x0 + 0.015:
            cheek_xs = [x0]
            if arc[0][0] - x0 > 0.25:
                cheek_xs.append((x0 + arc[0][0]) * 0.5)
            cheek_xs.append(arc[0][0])
            self._add_sculpted_flank_span(side, cheek_xs, mat="paint")

        # Sculpted continuous multi-ring fender arch + recessed dark wheelhouse drum + outer flare (zero internal caps!)
        fender_rings = []
        drum_rings = []
        flare_rings = []
        zb_a = self.z_bot_at(ax)
        in_r = arch_r - 0.008
        out_r = arch_r + 0.020
        f_out = 0.048 if s.arch_flare_style == "heavy_trim" else 0.036
        f_protrude = 0.024 if s.arch_flare_style == "heavy_trim" else 0.016

        for k, (axk, azk) in enumerate(arc):
            y_in_k = self.inner_hw_at(axk)
            ztk = max(azk + 0.075, self.z_top_at(axk))
            zsk = max(azk + 0.025, min(ztk - 0.025, ztk - s.shoulder_drop))
            rk = [
                Vector((self.x_skew(axk, azk), side * y_in_k, azk)),
                self.surf_pt(side, axk, azk),
                self.surf_pt(side, axk, zsk),
                self.surf_pt(side, axk, ztk),
                Vector((self.x_skew(axk, ztk), side * y_in_k, ztk)),
            ]
            if side < 0:
                rk.reverse()
            fender_rings.append(rk)

            ang = math.pi * (1.0 - k / s.arch_segs)
            ixk = ax + math.cos(ang) * in_r
            izk = max(zb_a + 0.01, arch_z + math.sin(ang) * in_r)
            oxk = ax + math.cos(ang) * out_r
            ozk = min(ztk - 0.035, max(zb_a + 0.02, arch_z + math.sin(ang) * out_r))
            y_drum_out = max(y_in_k + 0.03, self.y_outer(axk, izk) - 0.024)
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
                fxk = ax + math.cos(ang) * (arch_r + f_out)
                fzk = min(ztk - 0.048, max(zb_a + 0.015, arch_z + math.sin(ang) * (arch_r + f_out)))
                if fzk < izk + 0.018:
                    fzk = izk + 0.018
                y_in_f = self.y_outer(ixk, izk) - 0.014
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

        self.add(_loft_rings(fender_rings, cap_start=True, cap_end=True), "paint")
        self.add(_loft_rings(drum_rings, cap_start=True, cap_end=True), "trim")
        if flare_rings:
            self.add(_loft_rings(flare_rings, cap_start=True, cap_end=True), "trim")

        # Inner dark wheelhouse backing wall strictly under arch top
        zb_ax = self.z_bot_at(ax)
        wall_top = min(self.z_top_at(ax) - 0.04, arch_z + arch_r - 0.025)
        wall_h = max(0.24, wall_top - zb_ax)
        self.add_box((arch_r * 1.56, 0.04, wall_h), (ax, side * (y_in + 0.012), zb_ax + wall_h * 0.5), mat="trim")

        # Front cheek after arch
        if x1 > arc[-1][0] + 0.015:
            cheek_xs = [arc[-1][0]]
            if x1 - arc[-1][0] > 0.25:
                cheek_xs.append((arc[-1][0] + x1) * 0.5)
            cheek_xs.append(x1)
            self._add_sculpted_flank_span(side, cheek_xs, mat="paint")

    def build_lower_body(self):
        """Build the continuous 3D sculpted lower hull: center hood/floor/trunk loft + sculpted flanks."""
        s = self.s
        y_in = self.inner_hw()
        floor_z = s.bottom + 0.08
        arch_z = s.wheel_r + 0.02

        # 1. Center longitudinal hull loft with crowned centerline & seamless edge join to side flanks!
        def _center_ring(x: float, top_override: float | None = None, crown_override: float | None = None) -> list[Vector]:
            y_c = self.inner_hw_at(x)
            zb = self.z_bot_at(x)
            zt = self.z_top_at(x) if top_override is None else top_override
            zc = self.z_crown_at(x) if crown_override is None else crown_override
            zc = max(zt, zc)
            # 6-point crowned cross-section matching exact flank inner y_in_at(x) & x_skew!
            return [
                Vector((self.x_skew(x, zb), -y_c, zb)),
                Vector((self.x_skew(x, zb), y_c, zb)),
                Vector((self.x_skew(x, zt), y_c, zt)),
                Vector((self.x_skew(x, zc), y_c * 0.52, zc)),
                Vector((self.x_skew(x, zc), -y_c * 0.52, zc)),
                Vector((self.x_skew(x, zt), -y_c, zt)),
            ]

        # Build clean ordered longitudinal center hull segments
        front_mid = (s.hood_end_x + s.x_front) * 0.5
        front_brow = s.x_front - 0.14
        rear_brow = s.x_rear + 0.14

        if s.is_van:
            c_rings = [
                _center_ring(s.x_rear),
                _center_ring(rear_brow),
                _center_ring(rear_brow + 0.05, floor_z, floor_z),
                _center_ring(s.hood_end_x - 0.08, floor_z, floor_z),
                _center_ring(s.hood_end_x + 0.02),
                _center_ring(front_mid),
                _center_ring(front_brow),
                _center_ring(s.x_front),
            ]
        elif s.is_pickup or s.bed_x0 is not None:
            bx0 = s.bed_x0 if s.bed_x0 is not None else s.rear_deck_x
            c_rings = [
                _center_ring(s.x_rear),
                _center_ring(s.x_rear + 0.10, s.bed_floor_z, s.bed_floor_z),
                _center_ring(bx0, s.bed_floor_z, s.bed_floor_z),
                _center_ring(bx0 + 0.04, floor_z, floor_z),
                _center_ring(s.hood_end_x - 0.06, floor_z, floor_z),
                _center_ring(s.hood_end_x + 0.03),
                _center_ring(front_mid),
                _center_ring(front_brow),
                _center_ring(s.x_front),
            ]
        else:
            c_rings = [_center_ring(s.x_rear)]
            if s.rear_deck_x > s.x_rear + 0.16:
                c_rings.append(_center_ring(rear_brow))
                c_rings.append(_center_ring(s.rear_deck_x))
                c_rings.append(_center_ring(s.rear_deck_x + 0.04, floor_z, floor_z))
            else:
                c_rings.append(_center_ring(s.x_rear + 0.12))
                c_rings.append(_center_ring(s.x_rear + 0.16, floor_z, floor_z))
            c_rings.extend([
                _center_ring(s.hood_end_x - 0.06, floor_z, floor_z),
                _center_ring(s.hood_end_x + 0.03),
                _center_ring(front_mid),
                _center_ring(front_brow),
                _center_ring(s.x_front),
            ])
        self.add(_loft_rings(c_rings, cap_start=True, cap_end=True), "paint")

        # Underbody segmented chassis pan + opaque radiator bulkhead (blocks checkSeeThrough!)
        self.add_segmented_box(s.x_rear + 0.12, s.x_front - 0.12, 0.0, s.bottom + 0.025, y_in * 1.94, 0.05, mat="trim")
        nose_zt = self.z_top_at(s.x_front - 0.08)
        self.add_box(
            (0.08, self.hw_at(s.x_front - 0.10) * 1.62, max(0.28, nose_zt - s.bottom - 0.08)),
            (s.x_front - 0.14, 0.0, (s.bottom + nose_zt) * 0.5),
            mat="trim",
        )

        # 2. Sculpted outer flanks (+Y and -Y) with clean convex arch zones and +Y door bay cutout
        r_end = s.rear_x + s.arch_r
        f_start = s.front_x - s.arch_r
        has_door = s.door_x1 > s.door_x0 + 0.05
        if s.step_cut_belt_z is not None:
            rear_split_x = r_end + 0.02
            front_split_x = f_start - 0.02
        else:
            rear_split_x = max(r_end + 0.02, min(s.door_x0 if has_door else 0.0, (r_end + f_start) * 0.5))
            front_split_x = min(f_start - 0.02, max(s.door_x1 if has_door else 0.0, (r_end + f_start) * 0.5))

        for side in (1, -1):
            # Rear overhang + rear wheel arch zone
            self._add_sculpted_arch_zone(side, s.x_rear, rear_split_x, s.rear_x, arch_z, s.arch_r)
            # Front wheel arch zone + tapered front nose
            self._add_sculpted_arch_zone(side, front_split_x, s.x_front, s.front_x, arch_z, s.arch_r)

            # Mid-section between rear_split_x and front_split_x
            if s.step_cut_belt_z is not None:
                # Open golf-cart low cut-down rocker floor
                self._add_sculpted_flank_span(side, [rear_split_x, front_split_x], mat="paint", z_top_override=s.step_cut_belt_z)
            elif side == -1 or not has_door:
                mid_xs = sorted({rear_split_x, (rear_split_x + front_split_x) * 0.5, front_split_x})
                self._add_sculpted_flank_span(side, mid_xs, mat="paint")
            else:
                if s.door_x0 > rear_split_x + 0.015:
                    self._add_sculpted_flank_span(side, [rear_split_x, s.door_x0], mat="paint")
                # Under-door sill strip
                self._add_sculpted_flank_span(side, [s.door_x0, s.door_x1], mat="paint", z_top_override=s.bottom + 0.14)
                if front_split_x > s.door_x1 + 0.015:
                    self._add_sculpted_flank_span(side, [s.door_x1, front_split_x], mat="paint")

            # Crisp recessed lower rocker trim strip between arches
            rock_y = self.hw_at((r_end + f_start) * 0.5) - s.rocker_tuck * 0.4
            self.add_segmented_box(r_end - 0.01, f_start + 0.01, side * rock_y, s.bottom + 0.028, 0.04, 0.052, mat="trim")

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
            bed_w = y_in * 1.96
            bed_h = max(0.18, s.belt - s.bed_floor_z)
            self.add_box((0.06, bed_w, bed_h), (bx0, 0.0, s.bed_floor_z + bed_h * 0.5), mat="trim")
            self.add_box((bx0 - s.x_rear - 0.16, bed_w - 0.04, 0.03), ((s.x_rear + 0.10 + bx0) * 0.5, 0.0, s.bed_floor_z + 0.015), mat="trim")
            self.add_box((0.06, bed_w, 0.04), (s.x_rear + 0.10, 0.0, self.z_top_at(s.x_rear + 0.10) - 0.02), mat="trim")

    def add_wrap_bumper(self, is_front: bool, z_center: float, height: float = 0.115, protrude: float = 0.075, wrap_len: float = 0.30, mat: str | None = None, over_riders: bool = False):
        """Build a sculpted multi-segment curved wraparound bumper following the body's tapered plan curve!"""
        s = self.s
        bmat = mat or s.bumper_mat
        x_tip = s.x_front if is_front else s.x_rear
        sign = 1.0 if is_front else -1.0
        # 5 plan stations: -side wrap -> -corner -> center -> +corner -> +side wrap
        x_wrap = x_tip - sign * wrap_len
        x_mid_wrap = x_tip - sign * (wrap_len * 0.45)
        y_wrap = self.y_outer(x_wrap, z_center) + 0.018
        y_mid = self.y_outer(x_mid_wrap, z_center) + 0.022
        y_tip = self.y_outer(x_tip, z_center) + 0.015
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

    def _add_framed_window(self, p00: Vector, p10: Vector, p11: Vector, p01: Vector, inward_dir: Vector, c_bl=0.04, c_br=0.04, c_tr=0.05, c_tl=0.05, gasket_w=0.020):
        """Build a chamfered-corner recessed glass pane + dark trim rubber gasket frame on any 3D quad!"""
        # Outer gasket ring (inset slightly inside pillar edges)
        n_in = inward_dir.normalized()
        outer_poly = _chamfered_quad(p00, p10, p11, p01, c_bl, c_br, c_tr, c_tl)
        # Shrink slightly toward center for inner glass opening
        cen = sum(outer_poly, Vector((0, 0, 0))) / len(outer_poly)
        inner_poly = []
        for p in outer_poly:
            v = p - cen
            d = max(0.06, v.length)
            inner_poly.append(cen + v * max(0.65, (d - gasket_w) / d))

        # Glass pane recessed slightly inside gasket
        g_pts = [p + n_in * 0.010 for p in inner_poly]
        self.add(_solid_pane(g_pts, 0.022, n_in), "glass")

        # Closed topological gasket ring (no internal coplanar caps — half the triangles & seamless corners!)
        m = len(outer_poly)
        g_bm = bmesh.new()
        fo = [g_bm.verts.new(p) for p in outer_poly]
        fi = [g_bm.verts.new(p) for p in inner_poly]
        bo = [g_bm.verts.new(p + n_in * 0.026) for p in outer_poly]
        bi = [g_bm.verts.new(p + n_in * 0.026) for p in inner_poly]
        for i in range(m):
            j = (i + 1) % m
            g_bm.faces.new([fo[i], fo[j], fi[j], fi[i]])
            g_bm.faces.new([bo[j], bo[i], bi[i], bi[j]])
            g_bm.faces.new([fo[j], fo[i], bo[i], bo[j]])
            g_bm.faces.new([fi[i], fi[j], bi[j], bi[i]])
        bmesh.ops.recalc_face_normals(g_bm, faces=g_bm.faces)
        self.add(g_bm, "trim")

    def build_greenhouse(self):
        """Build continuous bevelled toy greenhouse dome, sculpted pillars, and chamfered-corner windows."""
        s = self.s
        g_top_z = s.glass_top_z if s.glass_top_z is not None else (s.roof - s.roof_crown - 0.015)
        belt_hw_f = self.y_outer(s.hood_end_x, self.z_top_at(s.hood_end_x))
        belt_hw_r = self.y_outer(s.rear_deck_x, self.z_top_at(s.rear_deck_x))
        belt_hw = min(belt_hw_f, belt_hw_r)
        roof_hw = s.cabin_hw
        pillar_t = 0.072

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

        # Thick sculpted A-pillars + top windshield brow header
        a_mat = s.canopy_posts_mat if s.open_side_canopy else "paint"
        for side in (1, -1):
            self.add_beam(
                (s.hood_end_x + 0.02, side * (belt_hw_f - 0.02), ws_b_z - 0.02),
                (s.ws_top_x + 0.02, side * (roof_hw - 0.015), g_top_z + 0.02 if s.open_top else s.roof - s.roof_crown * 0.55),
                pillar_t,
                0.085,
                mat=a_mat,
            )
        self.add_box(
            (0.095, roof_hw * 2.02, 0.068),
            (s.ws_top_x + 0.02, 0.0, g_top_z + 0.028 if s.open_top else s.roof - s.roof_crown * 0.55),
            mat=s.roof_mat,
        )

        if s.open_top:
            # Open-top cabrio: ZERO roof & ZERO glass behind driver_seat.x!
            # Sculpted beltline chrome/paint deck surround + chunky angled-trapezoid dark rollbar with diagonal rear braces!
            r_z = self.z_top_at(s.rear_deck_x)
            self.add_box((0.20, belt_hw_r * 1.92, 0.075), (s.rear_deck_x + 0.08, 0.0, r_z + 0.015), mat="paint")
            for side in (1, -1):
                self.add_beam(
                    (s.hood_end_x, side * (belt_hw_f - 0.01), ws_b_z),
                    (s.rear_deck_x + 0.04, side * (belt_hw_r - 0.01), r_z),
                    0.055,
                    0.055,
                    mat="paint",
                )
            # Chunky angled-trapezoid sports rollbar arch + rear diagonal buttresses (kept <= ws paint top + 0.05!)
            hoop_x = s.rear_deck_x + 0.22
            hoop_top = g_top_z + 0.042
            hoop_bot_y = roof_hw * 0.86
            hoop_top_y = roof_hw * 0.58
            for side in (1, -1):
                # Angled main arch legs
                self.add_beam(
                    (hoop_x, side * hoop_bot_y, r_z - 0.01),
                    (hoop_x - 0.04, side * hoop_top_y, hoop_top),
                    0.085,
                    0.095,
                    mat="trim",
                )
                # Diagonal rear racing buttress down onto rear deck
                self.add_beam(
                    (hoop_x - 0.04, side * (hoop_top_y - 0.02), hoop_top - 0.05),
                    (s.rear_deck_x - 0.14, side * (hoop_bot_y - 0.08), r_z - 0.01),
                    0.068,
                    0.072,
                    mat="trim",
                )
            # Thick crossbar supporting TAXI sign
            self.add_box((0.10, hoop_top_y * 2.08, 0.078), (hoop_x - 0.04, 0.0, hoop_top), mat="trim")
            return

        # 2. 6-station sculpted bevelled toy roof dome (soft curved front brow, rear crown, and side rails!)
        rx_out = s.roof_rear_x - 0.03
        rx_in = min(s.ws_top_x - 0.12, s.roof_rear_x + s.roof_rear_chamfer)
        fx_in = max(rx_in + 0.06, s.ws_top_x - s.roof_front_chamfer)
        fx_out = s.ws_top_x + 0.04

        def _roof_ring(x: float, inset_x_t: float) -> list[Vector]:
            # inset_x_t = 0 at outer brow/tail, 1 in flat center crown
            rw = roof_hw - (1.0 - inset_x_t) * 0.045
            cw = max(0.30, rw - s.roof_side_chamfer)
            z_e = g_top_z - 0.008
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

        # 3. Rear window + sculpted C/D pillars (always behind driver_seat.x on closed cabs!)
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
            # Rear barn door paint frame around the twin windows + center seam
            self.add_beam((s.rear_deck_x + 0.01, 0.0, r_b_z), (s.roof_rear_x, 0.0, g_top_z + 0.01), wy_in * 1.9, 0.085, mat="paint")
            self.add_box((0.02, 0.022, g_top_z - s.bottom - 0.18), (s.x_rear - 0.005, 0.0, (s.bottom + 0.16 + g_top_z) * 0.5), mat="trim")
            self.add_box((0.09, roof_hw * 1.98, 0.09), (s.rear_deck_x, 0.0, r_b_z + 0.04), mat="paint")
            self.add_box((0.09, roof_hw * 1.98, 0.075), (s.roof_rear_x, 0.0, g_top_z - 0.01), mat="paint")
            for side in (1, -1):
                self.add_beam((s.rear_deck_x + 0.01, side * (wy_out + 0.065), r_b_z), (s.roof_rear_x, side * (wy_out + 0.065), g_top_z), 0.14, 0.09, mat="paint")
        elif s.open_side_canopy:
            # Cart: slim framed rear upper transom glass bar behind seat reaching >= 0.74 half-width for cabin.test.ts!
            rw_hw = max(0.75, roof_hw - 0.03)
            self._add_framed_window(
                Vector((s.roof_rear_x + 0.02, rw_hw, g_top_z - 0.09)),
                Vector((s.roof_rear_x + 0.02, -rw_hw, g_top_z - 0.09)),
                Vector((s.roof_rear_x, -rw_hw, g_top_z)),
                Vector((s.roof_rear_x, rw_hw, g_top_z)),
                Vector((-1.0, 0.0, 0.0)),
                c_bl=0.02, c_br=0.02, c_tr=0.02, c_tl=0.02, gasket_w=0.014,
            )
        else:
            rw_bot_y = belt_hw_r - 0.065
            rw_top_y = max(0.74, roof_hw - 0.055)
            rw_norm = Vector((r_b_z - g_top_z, 0.0, s.roof_rear_x - s.rear_deck_x)).normalized()
            self._add_framed_window(
                Vector((s.rear_deck_x + 0.01, rw_bot_y, r_b_z + 0.01)),
                Vector((s.rear_deck_x + 0.01, -rw_bot_y, r_b_z + 0.01)),
                Vector((s.roof_rear_x, -rw_top_y, g_top_z)),
                Vector((s.roof_rear_x, rw_top_y, g_top_z)),
                -rw_norm,
                c_bl=0.06, c_br=0.06, c_tr=0.08, c_tl=0.08,
            )

        # Thick sculpted rear C/D pillars (with optional curved Hackney/EV transition!) + upper roof side rails
        p_mat = s.canopy_posts_mat if s.open_side_canopy else "paint"
        for side in (1, -1):
            if s.side_window_style in ("hackney", "ecar", "hatch", "fastback"):
                # 2-segment curved C-pillar sail flowing gracefully into the roof crown!
                c_mid_x = _lerp(s.rear_deck_x, s.roof_rear_x, 0.62)
                c_mid_z = _lerp(r_b_z, g_top_z, 0.66)
                c_mid_y = _lerp(belt_hw_r - 0.02, roof_hw - 0.015, 0.60)
                c_w = 0.14 if s.side_window_style in ("fastback", "hatch") else 0.105
                self.add_beam((s.rear_deck_x + 0.01, side * (belt_hw_r - 0.02), r_b_z - 0.02), (c_mid_x, side * c_mid_y, c_mid_z), 0.075, c_w, mat=p_mat)
                self.add_beam((c_mid_x, side * c_mid_y, c_mid_z), (s.roof_rear_x, side * (roof_hw - 0.015), g_top_z + 0.015), 0.075, c_w * 0.92, mat=p_mat)
            else:
                self.add_beam(
                    (s.rear_deck_x + 0.01, side * (belt_hw_r - 0.02), r_b_z - 0.02),
                    (s.roof_rear_x - 0.01, side * (roof_hw - 0.015), g_top_z + 0.015),
                    0.076,
                    0.10,
                    mat=p_mat,
                )
            self.add_beam(
                (s.ws_top_x, side * (roof_hw - 0.015), g_top_z + 0.01),
                (s.roof_rear_x, side * (roof_hw - 0.015), g_top_z + 0.01),
                0.068,
                0.068,
                mat=s.roof_mat,
            )

        if s.open_side_canopy:
            return

        # 4. Sculpted Side Windows (individually framed panes per bay with chamfered corners!)
        for side in (1, -1):
            y_bot = side * (belt_hw - 0.025)
            y_top = side * max(0.745, roof_hw - 0.025)
            z_b = s.belt
            z_t = g_top_z

            def _side_pane(bx0: float, bx1: float, tx0: float, tx1: float, c_bl=0.03, c_br=0.03, c_tr=0.04, c_tl=0.05, zb0_rise=0.0):
                if bx1 - bx0 < 0.08 or tx1 - tx0 < 0.05:
                    return
                p00 = Vector((bx0, y_bot, z_b + zb0_rise))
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
                y_in = side * (belt_hw - 0.07)
                y_ob = side * belt_hw
                y_ot = side * roof_hw
                p_secs = [
                    [Vector((px0, y_in, z_b - 0.01)), Vector((px0, y_ob, z_b - 0.01)), Vector((px0, y_ot, z_t + 0.01)), Vector((px0, y_in, z_t + 0.01))],
                    [Vector((px1, y_in, z_b - 0.01)), Vector((px1, y_ob, z_b - 0.01)), Vector((px1, y_ot, z_t + 0.01)), Vector((px1, y_in, z_t + 0.01))],
                ]
                if side < 0:
                    p_secs = [list(reversed(r)) for r in p_secs]
                self.add(_loft_rings(p_secs, cap_start=True, cap_end=True), "paint")
                # Front cab door window only
                if side == -1:
                    _side_pane(s.b_pillar_x + 0.04, s.hood_end_x - 0.04, s.b_pillar_x + 0.04, s.ws_top_x - 0.03)
                # B-pillar post
                self.add_beam((s.b_pillar_x, side * (belt_hw - 0.015), z_b - 0.01), (s.b_pillar_x, side * (roof_hw - 0.012), z_t + 0.012), 0.065, 0.08, mat="paint")
                continue

            # Determine bay boundaries from rear to front
            bays: list[tuple[float, float, float, float, float]] = []  # (bx0, bx1, tx0, tx1, corner_tl)
            front_bx = s.hood_end_x - 0.04
            front_tx = s.ws_top_x - 0.03
            rear_bx = s.rear_deck_x + 0.07
            rear_tx = s.roof_rear_x + 0.03

            if s.side_window_style == "cab_only":
                bays.append((rear_bx, front_bx, rear_tx, front_tx, 0.04))
            elif s.c_pillar_x is not None:
                # 3-window layout (cabbie, limo, cruiser, ecar)
                c_x = s.c_pillar_x
                b_x = s.b_pillar_x
                # Rear quarter window (rounded Hackney or boomerang EV!)
                q_tl = 0.14 if s.side_window_style in ("hackney", "ecar") else 0.06
                q_tx0 = max(rear_tx, c_x - 0.36) if s.side_window_style == "ecar" else rear_tx
                q_tx1 = min(c_x - 0.04, front_tx - 0.20)
                if c_x - 0.04 > rear_bx + 0.08:
                    bays.append((rear_bx, c_x - 0.04, min(q_tx0, q_tx1 - 0.08), q_tx1, q_tl))
                # Center rear-door window
                bays.append((c_x + 0.04, b_x - 0.04, max(rear_tx, c_x + 0.04), min(front_tx, b_x - 0.04), 0.04))
                # Front door window
                bays.append((b_x + 0.04, front_bx, max(rear_tx, b_x + 0.04), front_tx, 0.04))
            else:
                # 2-window layout (roadster, hatch, pickup)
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

            # Build B-pillar & optional C-pillar dividers
            if s.side_window_style != "cab_only":
                b_mat = "trim" if s.dark_b_pillar else "paint"
                self.add_beam((s.b_pillar_x, side * (belt_hw - 0.015), z_b - 0.01), (s.b_pillar_x, side * (roof_hw - 0.012), z_t + 0.012), 0.064, 0.075, mat=b_mat)
                if s.c_pillar_x is not None:
                    self.add_beam((s.c_pillar_x, side * (belt_hw - 0.015), z_b - 0.01), (s.c_pillar_x, side * (roof_hw - 0.012), z_t + 0.012), 0.064, 0.080, mat="paint")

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
                    # Painted door window surround
                    _d_add(_oriented_beam(Vector((bx0, belt_hw - 0.018, s.belt)), Vector((tx0, roof_hw - 0.014, g_top_z)), 0.048, 0.055), "paint")
                    _d_add(_oriented_beam(Vector((bx1, belt_hw - 0.018, s.belt)), Vector((tx1, roof_hw - 0.014, g_top_z)), 0.048, 0.055), "paint")
                    _d_add(box((tx1 - tx0 + 0.05, 0.048, 0.042), ((tx0 + tx1) * 0.5, roof_hw - 0.014, g_top_z + 0.01)), "paint")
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
