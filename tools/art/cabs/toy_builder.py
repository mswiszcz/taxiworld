"""Reusable Crafted Toy Low-Poly parametric vehicle geometry engine.

Builds flat-shaded, chunky, crisp-faceted player cab meshes in Blender
(+X forward, +Y left, +Z up, ground at z=0) ready for audit, kit fitting,
UV1 checker/decal unwrapping, and live Three.js gameplay.
"""

from collections.abc import Callable
from dataclasses import dataclass, field
import math

import bmesh
import bpy
from mathutils import Matrix, Vector

from common import box, cylinder  # noqa: E402

from cabs.mesh_ops import _add_taxi_sign, _append_bm, _triangulate_clean, extrude_contour  # noqa: E402
from cabs.specs import CAB_SLOTS, CabSpec  # noqa: E402


@dataclass
class BodyDims:
    """Metric specification for one Crafted Toy Low-Poly player cab."""

    # Overall proportions
    x_rear: float
    x_front: float
    hw: float
    bottom: float
    belt: float
    roof: float
    cabin_hw: float

    # Axles & wheels
    front_x: float
    rear_x: float
    wheel_r: float
    tyre_w: float
    track: float
    arch_r: float

    # Longitudinal cabin stations (from front to rear)
    hood_end_x: float  # Where windshield base meets hood cowl
    ws_top_x: float  # Where windshield top meets roof front
    roof_rear_x: float  # Where roof rear meets rear glass / C-pillar
    rear_deck_x: float  # Base of rear glass / start of trunk deck

    # Hood / trunk silhouette heights
    nose_z: float  # Front fascia / grille top
    hood_cowl_z: float  # Hood height at windshield base
    trunk_z: float  # Rear trunk / tailgate shoulder top

    # Door bay (+Y left side)
    door_x0: float
    door_x1: float
    door_has_frame: bool = True

    # Driver seat & steering wheel (UK RHD: -Y side)
    seat_x: float = -0.06
    seat_z: float = 0.50
    sw_x: float = 0.38
    sw_z: float = 0.90

    # Style flags & kit hints
    open_top: bool = False
    is_van: bool = False
    is_pickup: bool = False
    is_limo: bool = False
    has_hood_scoop: bool = False
    grille_style: str = "vertical"  # vertical | horizontal | twin | ev | none
    headlamp_style: str = "octa"  # octa | rect | quad | round | slim
    has_fog_lamps: bool = False
    taillamp_style: str = "vertical"  # vertical | wide | bar | round
    arch_flare_style: str = "flush"  # flush | trim
    rear_pillars: bool = True
    b_pillar_x: float = -0.14
    c_pillar_x: float | None = None
    extra_pillar_x: float | None = None
    dark_b_pillar: bool = False
    canopy_posts_mat: str = "trim"
    glass_top_z: float | None = None
    sign_x: float = -0.22
    sign_scale: float = 0.94
    front_plate_z: float = 0.36
    rear_plate_z: float = 0.50
    rear_plate_x: float | None = None
    cab_rows: int = 1
    bed_x0: float | None = None
    bed_floor_z: float = 0.72
    open_side_canopy: bool = False
    van_panel_sides: bool = False
    ev_cyan_accents: bool = False
    cabrio_roll_hoop: bool = False
    bumper_mat: str = "trim"
    roof_mat: str = "paint"
    arch_segments: int = 6
    side_window_inset: float = 0.04
    belt_step: float = 0.06
    bumper_pad: float = 0.08
    raised_bonnet_center: bool = False
    trunk_slope: float = 0.0
    step_cut_belt_z: float | None = None  # Low cut-down side step-through (e.g. golf cart)
    custom_extras: Callable | None = None
    notes: dict = field(default_factory=dict)


def _loft_closed_sections(sections, cap_front=True, cap_back=True):
    """Loft a closed-ring polyhedral hull across ordered (x, [(y, z), ...]) stations."""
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


def _solid_pane(corners, thickness, offset_dir):
    """Create a thin watertight 2-sided slab from 4 coplanar corners."""
    bm = bmesh.new()
    verts = [bm.verts.new(c) for c in corners]
    bm.faces.new(verts)
    bmesh.ops.solidify(bm, geom=list(bm.faces), thickness=thickness)
    bmesh.ops.translate(bm, vec=offset_dir.normalized() * (-thickness * 0.5), verts=list(bm.verts))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    return bm


def _arch_arc_points(cx, cz, radius, z_floor, segs=6):
    """Return ordered (x, z) arch points from rear foot to front foot."""
    pts = []
    for k in range(segs + 1):
        ang = math.pi * (1.0 - k / segs)
        ax = cx + math.cos(ang) * radius
        az = max(z_floor + 0.01, cz + math.sin(ang) * radius)
        pts.append((ax, az))
    return pts


def _pillar_box(p0, p1, width_y, depth_x):
    """Create an oriented rectangular pillar from p0 to p1."""
    d = p1 - p0
    length = max(0.04, d.length)
    bm = box((depth_x, width_y, length), (0.0, 0.0, 0.0))
    if d.length > 1e-4:
        quat = Vector((0.0, 0.0, 1.0)).rotation_difference(d.normalized())
        bmesh.ops.rotate(bm, matrix=quat.to_matrix(), verts=list(bm.verts))
    bmesh.ops.translate(bm, vec=(p0 + p1) * 0.5, verts=list(bm.verts))
    return bm


class ToyCabBuilder:
    """Assembles a flat-shaded Crafted Toy Low-Poly cab body, door, and steering wheel."""

    def __init__(self, name: str, spec: CabSpec, mats: dict, dims: BodyDims):
        self.name = name
        self.spec = spec
        self.mats = mats
        self.d = dims
        self.bm = bmesh.new()
        self.slot_names = [s for s in CAB_SLOTS if s in mats]
        if "plate" in mats and "plate" not in self.slot_names:
            self.slot_names.append("plate")

    def add(self, sub_bm, mat_name: str):
        if mat_name not in self.slot_names and mat_name in self.mats:
            self.slot_names.append(mat_name)
        _append_bm(self.bm, sub_bm, mat_name, self.slot_names)

    def add_box(self, size, center, mat="paint", rot=None, bevel=0.0):
        self.add(box(size, center, rot=rot, bevel=bevel), mat)

    def add_segmented_box(self, x0, x1, y, z, width_y, height_z, mat="trim", max_seg=0.80, bevel=0.0):
        """Split elongated trim bars cleanly so maxTrimEdge stays well under budget."""
        span = x1 - x0
        if span <= 0.01:
            return
        n = max(1, math.ceil(span / max_seg))
        dx = span / n
        for i in range(n):
            cx = x0 + (i + 0.5) * dx
            self.add_box((dx + 0.004, width_y, height_z), (cx, y, z), mat=mat, bevel=bevel)

    def add_cyl(self, radius, length, segs, center, mat="trim", axis="Z", rot=None):
        bm = cylinder(radius, length, segs, (0.0, 0.0, 0.0), axis=axis)
        if rot is not None:
            ax_name, angle = rot
            bmesh.ops.rotate(bm, matrix=Matrix.Rotation(angle, 3, ax_name), verts=list(bm.verts))
        bmesh.ops.translate(bm, vec=center, verts=list(bm.verts))
        self.add(bm, mat)

    def add_extruded(self, pts, depth, center, mat="paint", axis="Y", bevel=0.0):
        bm = extrude_contour(pts, depth, center=center, axis=axis, bevel=bevel)
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
        self.add(bm, mat)

    def add_pillar(self, p0, p1, width_y, depth_x, mat="paint"):
        self.add(_pillar_box(Vector(p0), Vector(p1), width_y, depth_x), mat)

    def _shoulder_z(self, x: float) -> float:
        """Continuous sculpted lower-body top height curve matching center hull loft & flanks."""
        d = self.d
        wing_nose_z = (d.nose_z - 0.08) if d.raised_bonnet_center else d.nose_z
        wing_cowl_z = (d.hood_cowl_z - 0.06) if d.raised_bonnet_center else d.hood_cowl_z
        trunk_rear_z = d.trunk_z - d.trunk_slope
        if x <= d.x_rear + 0.08:
            t = max(0.0, (x - d.x_rear) / 0.08)
            return (trunk_rear_z - 0.04) + t * 0.04
        if x <= d.rear_deck_x:
            t = (x - (d.x_rear + 0.08)) / max(0.01, d.rear_deck_x - (d.x_rear + 0.08))
            return trunk_rear_z + t * (d.belt - trunk_rear_z)
        if x <= d.hood_end_x:
            if d.hood_end_x > d.rear_deck_x and wing_cowl_z != d.belt:
                t = (x - d.rear_deck_x) / max(0.01, d.hood_end_x - d.rear_deck_x)
                return d.belt + t * (wing_cowl_z - d.belt) * 0.25
            return d.belt
        if x <= d.x_front - 0.08:
            t = (x - d.hood_end_x) / max(0.01, (d.x_front - 0.08) - d.hood_end_x)
            return wing_cowl_z + t * (wing_nose_z - wing_cowl_z)
        t = min(1.0, (x - (d.x_front - 0.08)) / 0.08)
        return wing_nose_z - t * 0.045

    def _add_convex_arch_panel(self, x0, x1, ax, arch_z, arch_r, y_cen, depth, mat="paint"):
        """Build a wheel-arch surround out of strictly convex radial quad slabs aligned to _shoulder_z."""
        d = self.d
        arc = _arch_arc_points(ax, arch_z, arch_r, d.bottom, d.arch_segments)
        if arc[0][0] > x0 + 0.01:
            p0 = [(x0, d.bottom), (arc[0][0], d.bottom), (arc[0][0], self._shoulder_z(arc[0][0])), (x0, self._shoulder_z(x0))]
            self.add_extruded(p0, depth, (0.0, y_cen, 0.0), mat=mat, axis="Y")
        for k in range(len(arc) - 1):
            ax0, az0 = arc[k]
            ax1, az1 = arc[k + 1]
            tz0 = max(az0 + 0.025, self._shoulder_z(ax0))
            tz1 = max(az1 + 0.025, self._shoulder_z(ax1))
            q_pts = [(ax0, az0), (ax1, az1), (ax1, tz1), (ax0, tz0)]
            self.add_extruded(q_pts, depth, (0.0, y_cen, 0.0), mat=mat, axis="Y")
        if x1 > arc[-1][0] + 0.01:
            p1 = [(arc[-1][0], d.bottom), (x1, d.bottom), (x1, self._shoulder_z(x1)), (arc[-1][0], self._shoulder_z(arc[-1][0]))]
            self.add_extruded(p1, depth, (0.0, y_cen, 0.0), mat=mat, axis="Y")

    def _add_convex_arch_flare(self, ax, arch_z, arch_r, max_top_z, y_cen, depth, flare_out, mat="trim"):
        """Build a clamped wheel-arch flare from convex quad segments (zero inverted/poking geometry!)."""
        d = self.d
        outer = _arch_arc_points(ax, arch_z, arch_r + flare_out, d.bottom, d.arch_segments)
        inner = _arch_arc_points(ax, arch_z, arch_r - 0.010, d.bottom, d.arch_segments)
        for k in range(len(outer) - 1):
            ix0, iz0 = inner[k]
            ix1, iz1 = inner[k + 1]
            ox0, oz0 = outer[k][0], min(max_top_z, outer[k][1])
            ox1, oz1 = outer[k + 1][0], min(max_top_z, outer[k + 1][1])
            iz0 = min(iz0, oz0 - 0.012)
            iz1 = min(iz1, oz1 - 0.012)
            self.add_extruded([(ix0, iz0), (ix1, iz1), (ox1, oz1), (ox0, oz0)], depth, (0.0, y_cen, 0.0), mat=mat, axis="Y")

    # ------------------------------------------------------------------
    # Standard construction blocks
    # ------------------------------------------------------------------
    def build_lower_body(self):
        """Build manifold sculpted lower hull, bevelled flanks, arched wheelhouses, and sills."""
        d = self.d
        inner_hw = max(0.32, d.track - d.tyre_w * 0.58)
        flank_depth = max(0.08, d.hw - inner_hw)
        wing_nose_z = (d.nose_z - 0.08) if d.raised_bonnet_center else d.nose_z
        wing_cowl_z = (d.hood_cowl_z - 0.06) if d.raised_bonnet_center else d.hood_cowl_z
        trunk_rear_z = d.trunk_z - d.trunk_slope
        nose_taper_y = 0.055
        floor_z = d.bottom + 0.08

        # 1. Center longitudinal hull loft matched to _shoulder_z + bevelled nose/tail corners
        if d.is_van:
            sections = [
                (d.x_rear, [(-(d.hw - nose_taper_y), d.bottom + 0.03), (d.hw - nose_taper_y, d.bottom + 0.03), (d.hw - nose_taper_y, trunk_rear_z - 0.04), (-(d.hw - nose_taper_y), trunk_rear_z - 0.04)]),
                (d.x_rear + 0.08, [(-inner_hw, d.bottom), (inner_hw, d.bottom), (inner_hw, trunk_rear_z), (-inner_hw, trunk_rear_z)]),
                (d.hood_end_x - 0.15, [(-inner_hw, d.bottom), (inner_hw, d.bottom), (inner_hw, floor_z), (-inner_hw, floor_z)]),
                (d.hood_end_x + 0.02, [(-inner_hw, d.bottom), (inner_hw, d.bottom), (inner_hw, wing_cowl_z), (-inner_hw, wing_cowl_z)]),
                (d.x_front - 0.08, [(-inner_hw, d.bottom + 0.02), (inner_hw, d.bottom + 0.02), (inner_hw, wing_nose_z), (-inner_hw, wing_nose_z)]),
                (d.x_front, [(-(d.hw - nose_taper_y), d.bottom + 0.03), (d.hw - nose_taper_y, d.bottom + 0.03), (d.hw - nose_taper_y, wing_nose_z - 0.045), (-(d.hw - nose_taper_y), wing_nose_z - 0.045)]),
            ]
        elif d.is_pickup or d.bed_x0 is not None:
            bx0 = d.bed_x0 if d.bed_x0 is not None else d.rear_deck_x
            sections = [
                (d.x_rear, [(-(d.hw - nose_taper_y), d.bottom + 0.03), (d.hw - nose_taper_y, d.bottom + 0.03), (d.hw - nose_taper_y, trunk_rear_z - 0.04), (-(d.hw - nose_taper_y), trunk_rear_z - 0.04)]),
                (d.x_rear + 0.08, [(-inner_hw, d.bottom + 0.02), (inner_hw, d.bottom + 0.02), (inner_hw, d.bed_floor_z), (-inner_hw, d.bed_floor_z)]),
                (bx0, [(-inner_hw, d.bottom), (inner_hw, d.bottom), (inner_hw, d.bed_floor_z), (-inner_hw, d.bed_floor_z)]),
                (bx0 + 0.04, [(-inner_hw, d.bottom), (inner_hw, d.bottom), (inner_hw, floor_z), (-inner_hw, floor_z)]),
                (d.hood_end_x - 0.05, [(-inner_hw, d.bottom), (inner_hw, d.bottom), (inner_hw, floor_z), (-inner_hw, floor_z)]),
                (d.hood_end_x + 0.04, [(-inner_hw, d.bottom), (inner_hw, d.bottom), (inner_hw, wing_cowl_z), (-inner_hw, wing_cowl_z)]),
                (d.x_front - 0.08, [(-inner_hw, d.bottom + 0.02), (inner_hw, d.bottom + 0.02), (inner_hw, wing_nose_z), (-inner_hw, wing_nose_z)]),
                (d.x_front, [(-(d.hw - nose_taper_y), d.bottom + 0.03), (d.hw - nose_taper_y, d.bottom + 0.03), (d.hw - nose_taper_y, wing_nose_z - 0.045), (-(d.hw - nose_taper_y), wing_nose_z - 0.045)]),
            ]
        else:
            sections = [
                (d.x_rear, [(-(d.hw - nose_taper_y), d.bottom + 0.03), (d.hw - nose_taper_y, d.bottom + 0.03), (d.hw - nose_taper_y, trunk_rear_z - 0.04), (-(d.hw - nose_taper_y), trunk_rear_z - 0.04)]),
                (d.x_rear + 0.08, [(-inner_hw, d.bottom + 0.02), (inner_hw, d.bottom + 0.02), (inner_hw, trunk_rear_z), (-inner_hw, trunk_rear_z)]),
            ]
            if d.rear_deck_x > d.x_rear + 0.10:
                sections.append((d.rear_deck_x, [(-inner_hw, d.bottom), (inner_hw, d.bottom), (inner_hw, d.belt), (-inner_hw, d.belt)]))
                sections.append((d.rear_deck_x + 0.04, [(-inner_hw, d.bottom), (inner_hw, d.bottom), (inner_hw, floor_z), (-inner_hw, floor_z)]))
            else:
                sections.append((d.x_rear + 0.12, [(-inner_hw, d.bottom), (inner_hw, d.bottom), (inner_hw, floor_z), (-inner_hw, floor_z)]))
            sections.extend([
                (d.hood_end_x - 0.05, [(-inner_hw, d.bottom), (inner_hw, d.bottom), (inner_hw, floor_z), (-inner_hw, floor_z)]),
                (d.hood_end_x + 0.04, [(-inner_hw, d.bottom), (inner_hw, d.bottom), (inner_hw, wing_cowl_z), (-inner_hw, wing_cowl_z)]),
                (d.x_front - 0.08, [(-inner_hw, d.bottom + 0.02), (inner_hw, d.bottom + 0.02), (inner_hw, wing_nose_z), (-inner_hw, wing_nose_z)]),
                (d.x_front, [(-(d.hw - nose_taper_y), d.bottom + 0.03), (d.hw - nose_taper_y, d.bottom + 0.03), (d.hw - nose_taper_y, wing_nose_z - 0.045), (-(d.hw - nose_taper_y), wing_nose_z - 0.045)]),
            ])
        self.add(_loft_closed_sections(sections), "paint")

        # Hackney/classic sculpted raised center bonnet smoothly blended to front brow
        if d.raised_bonnet_center:
            bon_hw = max(0.30, inner_hw * 0.72)
            bon_sections = [
                (d.hood_end_x - 0.02, [(-bon_hw - 0.10, wing_cowl_z - 0.02), (bon_hw + 0.10, wing_cowl_z - 0.02), (bon_hw - 0.02, d.hood_cowl_z + 0.045), (-(bon_hw - 0.02), d.hood_cowl_z + 0.045)]),
                (d.x_front - 0.08, [(-bon_hw - 0.08, wing_nose_z - 0.02), (bon_hw + 0.08, wing_nose_z - 0.02), (bon_hw - 0.04, d.nose_z + 0.035), (-(bon_hw - 0.04), d.nose_z + 0.035)]),
                (d.x_front + 0.005, [(-bon_hw - 0.04, wing_nose_z - 0.055), (bon_hw + 0.04, wing_nose_z - 0.055), (bon_hw - 0.06, d.nose_z - 0.015), (-(bon_hw - 0.06), d.nose_z - 0.015)]),
            ]
            self.add(_loft_closed_sections(bon_sections), "paint")

        # Continuous chamfered upper fender/waist shoulder cap along both sides (sculpts the silhouette!)
        sh_w = 0.042
        sh_xs = [d.x_rear + 0.08]
        if d.rear_deck_x > d.x_rear + 0.11:
            sh_xs.append(d.rear_deck_x)
        sh_xs.extend([d.hood_end_x + 0.04, d.x_front - 0.08])
        if d.step_cut_belt_z is None:
            for side in (1, -1):
                sh_sections = []
                for sx in sh_xs:
                    sz = self._shoulder_z(sx)
                    sh_sections.append((
                        sx,
                        [
                            (side * (d.hw - sh_w - 0.02), sz - 0.03),
                            (side * d.hw, sz - 0.03),
                            (side * (d.hw - sh_w), sz + 0.012),
                            (side * (d.hw - sh_w - 0.02), sz + 0.012),
                        ] if side > 0 else [
                            (side * d.hw, sz - 0.03),
                            (side * (d.hw - sh_w - 0.02), sz - 0.03),
                            (side * (d.hw - sh_w - 0.02), sz + 0.012),
                            (side * (d.hw - sh_w), sz + 0.012),
                        ],
                    ))
                self.add(_loft_closed_sections(sh_sections), "paint")

        # Side underbody chassis rails joining inner hull cleanly
        self.add_segmented_box(d.x_rear + 0.09, d.x_front - 0.09, 0.0, d.bottom + 0.025, inner_hw * 1.94, 0.05, mat="trim")

        # Arched octagonal wheelhouse drums + inner backing walls strictly UNDER outer flank top!
        arch_z = d.wheel_r + 0.02
        for side in (1, -1):
            for ax in (d.rear_x, d.front_x):
                max_wall_top = min(self._shoulder_z(ax) - 0.035, arch_z + d.arch_r - 0.025)
                # Backing wall shaped strictly below the arch top
                wall_h = max(0.24, max_wall_top - d.bottom)
                self.add_box(
                    (d.arch_r * 1.56, 0.04, wall_h),
                    (ax, side * (inner_hw + 0.012), d.bottom + wall_h * 0.5),
                    mat="trim",
                )
                # Arched dark wheelhouse drum extruded ONLY inside the flank (hw - 0.028)
                drum_depth = max(0.05, (d.hw - 0.028) - inner_hw)
                drum_y = side * (inner_hw + drum_depth * 0.5)
                self._add_convex_arch_flare(ax, arch_z, d.arch_r - 0.006, max_wall_top + 0.01, drum_y, drum_depth, flare_out=0.026, mat="trim")

        # Front radiator bulkhead sealing checkSeeThrough rays completely
        self.add_box(
            (0.08, d.hw * 1.68, max(0.28, wing_nose_z - d.bottom - 0.06)),
            (d.x_front - 0.10, 0.0, (d.bottom + wing_nose_z) * 0.5),
            mat="trim",
        )

        # 2. Outer sculpted flank walls (bevelled at x_rear + 0.08 .. x_front - 0.08, strictly convex)
        r_arch_end = d.rear_x + d.arch_r
        f_arch_start = d.front_x - d.arch_r
        rear_split_x = max(r_arch_end + 0.02, min(d.door_x0 if d.door_x1 > d.door_x0 + 0.05 else 0.0, (r_arch_end + f_arch_start) * 0.5))
        front_split_x = min(f_arch_start - 0.02, max(d.door_x1 if d.door_x1 > d.door_x0 + 0.05 else 0.0, (r_arch_end + f_arch_start) * 0.5))
        flank_x0 = d.x_rear + 0.08
        flank_x1 = d.x_front - 0.08

        for side in (1, -1):
            y_cen = side * (inner_hw + flank_depth * 0.5 - 0.005)
            # Rear arch panel (x_rear+0.08 .. rear_split_x)
            self._add_convex_arch_panel(flank_x0, rear_split_x, d.rear_x, arch_z, d.arch_r, y_cen, flank_depth + 0.01, mat="paint")
            # Front arch panel (front_split_x .. x_front-0.08)
            self._add_convex_arch_panel(front_split_x, flank_x1, d.front_x, arch_z, d.arch_r, y_cen, flank_depth + 0.01, mat="paint")

            # Tapered bevelled outer nose & tail flank tips connecting flank_x0/1 smoothly to x_rear/x_front
            outer_tip_y = d.hw - nose_taper_y
            front_tip_secs = [
                (flank_x1, [(side * inner_hw, d.bottom + 0.02), (side * d.hw, d.bottom + 0.02), (side * d.hw, wing_nose_z), (side * inner_hw, wing_nose_z)] if side > 0 else [(side * d.hw, d.bottom + 0.02), (side * inner_hw, d.bottom + 0.02), (side * inner_hw, wing_nose_z), (side * d.hw, wing_nose_z)]),
                (d.x_front, [(side * inner_hw, d.bottom + 0.03), (side * outer_tip_y, d.bottom + 0.03), (side * outer_tip_y, wing_nose_z - 0.045), (side * inner_hw, wing_nose_z - 0.045)] if side > 0 else [(side * outer_tip_y, d.bottom + 0.03), (side * inner_hw, d.bottom + 0.03), (side * inner_hw, wing_nose_z - 0.045), (side * outer_tip_y, wing_nose_z - 0.045)]),
            ]
            self.add(_loft_closed_sections(front_tip_secs), "paint")
            rear_tip_secs = [
                (d.x_rear, [(side * inner_hw, d.bottom + 0.03), (side * outer_tip_y, d.bottom + 0.03), (side * outer_tip_y, trunk_rear_z - 0.04), (side * inner_hw, trunk_rear_z - 0.04)] if side > 0 else [(side * outer_tip_y, d.bottom + 0.03), (side * inner_hw, d.bottom + 0.03), (side * inner_hw, trunk_rear_z - 0.04), (side * outer_tip_y, trunk_rear_z - 0.04)]),
                (flank_x0, [(side * inner_hw, d.bottom + 0.02), (side * d.hw, d.bottom + 0.02), (side * d.hw, trunk_rear_z), (side * inner_hw, trunk_rear_z)] if side > 0 else [(side * d.hw, d.bottom + 0.02), (side * inner_hw, d.bottom + 0.02), (side * inner_hw, trunk_rear_z), (side * d.hw, trunk_rear_z)]),
            ]
            self.add(_loft_closed_sections(rear_tip_secs), "paint")

            # Center flank panel(s)
            if d.step_cut_belt_z is not None:
                self.add_extruded(
                    [(rear_split_x, d.bottom), (front_split_x, d.bottom), (front_split_x, d.step_cut_belt_z), (rear_split_x, d.step_cut_belt_z)],
                    flank_depth + 0.01,
                    (0.0, y_cen, 0.0),
                    mat="paint",
                    axis="Y",
                )
            elif side == -1 or d.door_x1 <= d.door_x0 + 0.05:
                self.add_extruded(
                    [(rear_split_x, d.bottom), (front_split_x, d.bottom), (front_split_x, self._shoulder_z(front_split_x)), (rear_split_x, self._shoulder_z(rear_split_x))],
                    flank_depth + 0.01,
                    (0.0, y_cen, 0.0),
                    mat="paint",
                    axis="Y",
                )
            else:
                if d.door_x0 > rear_split_x + 0.01:
                    self.add_extruded(
                        [(rear_split_x, d.bottom), (d.door_x0, d.bottom), (d.door_x0, self._shoulder_z(d.door_x0)), (rear_split_x, self._shoulder_z(rear_split_x))],
                        flank_depth + 0.01,
                        (0.0, y_cen, 0.0),
                        mat="paint",
                        axis="Y",
                    )
                self.add_extruded(
                    [(d.door_x0, d.bottom), (d.door_x1, d.bottom), (d.door_x1, d.bottom + 0.14), (d.door_x0, d.bottom + 0.14)],
                    flank_depth + 0.01,
                    (0.0, y_cen, 0.0),
                    mat="paint",
                    axis="Y",
                )
                if front_split_x > d.door_x1 + 0.01:
                    self.add_extruded(
                        [(d.door_x1, d.bottom), (front_split_x, d.bottom), (front_split_x, self._shoulder_z(front_split_x)), (d.door_x1, self._shoulder_z(d.door_x1))],
                        flank_depth + 0.01,
                        (0.0, y_cen, 0.0),
                        mat="paint",
                        axis="Y",
                    )

            # Side rocker trim sill (or cyan EV rocker trim)
            rocker_x0 = d.rear_x + d.arch_r - 0.01
            rocker_x1 = d.front_x - d.arch_r + 0.01
            rocker_mat = "accent_cyan" if d.ev_cyan_accents else "trim"
            self.add_segmented_box(rocker_x0, rocker_x1, side * (d.hw - 0.006), d.bottom + 0.03, 0.036, 0.055, mat=rocker_mat)

            # Arch flare lip/trim clamped cleanly below shoulder height
            for ax in (d.rear_x, d.front_x):
                max_f_top = self._shoulder_z(ax) - 0.035
                if d.arch_flare_style == "trim":
                    self._add_convex_arch_flare(ax, arch_z, d.arch_r, max_f_top, side * (d.hw + 0.002), 0.036, flare_out=0.036, mat="trim")
                else:
                    # Flush painted arch: thin recessed inner trim lip only
                    self._add_convex_arch_flare(ax, arch_z, d.arch_r, max_f_top, side * (d.hw - 0.014), 0.022, flare_out=0.012, mat="trim")

            # Crisp chunky door handles on closed flank (no thick vertical black bar)
            if side == -1 and d.door_x1 > d.door_x0 + 0.05:
                self.add_box((0.12, 0.024, 0.026), (d.door_x0 + 0.14, side * (d.hw + 0.010), d.belt - 0.09), mat="trim")
                if not d.is_van and d.door_x0 > -0.25:
                    self.add_box((0.12, 0.024, 0.026), (d.door_x0 - 0.30, side * (d.hw + 0.010), d.belt - 0.09), mat="trim")

        # Open pickup/float cargo bed side walls & tailgate lip
        if d.is_pickup or d.bed_x0 is not None:
            bx0 = d.bed_x0 if d.bed_x0 is not None else d.rear_deck_x
            bed_w = inner_hw * 1.94
            bed_wall_h = max(0.18, d.belt - d.bed_floor_z)
            # Front cab bulkhead + dark bed liner floor + tailgate handle
            self.add_box((0.06, bed_w, bed_wall_h), (bx0, 0.0, d.bed_floor_z + bed_wall_h * 0.5), mat="trim")
            self.add_box((bx0 - d.x_rear - 0.12, bed_w - 0.04, 0.03), ((d.x_rear + 0.08 + bx0) * 0.5, 0.0, d.bed_floor_z + 0.015), mat="trim")
            self.add_box((0.05, bed_w, 0.045), (d.x_rear + 0.08, 0.0, d.trunk_z - 0.02), mat="trim")

        # Optional raised bonnet power dome / scoop (roadster!)
        if d.has_hood_scoop:
            sc_cx = (d.hood_end_x + d.x_front) * 0.5 + 0.06
            sc_z = (d.hood_cowl_z + d.nose_z) * 0.5 + 0.025
            self.add_box((0.54, 0.42, 0.075), (sc_cx, 0.0, sc_z), mat="paint", bevel=0.012)
            self.add_box((0.05, 0.34, 0.045), (sc_cx + 0.25, 0.0, sc_z + 0.01), mat="trim")

    def build_greenhouse(self):
        """Build thick toy A/B/C/D pillars, 4-station chamfered roof loft, window frames, and solid glass."""
        d = self.d
        g_top_z = d.glass_top_z if d.glass_top_z is not None else (d.roof - 0.060)
        belt_hw = d.hw - d.belt_step
        roof_hw = d.cabin_hw
        pillar_w = 0.068
        glass_t = 0.022
        win_inset = d.side_window_inset

        # 1. Front windshield (always present, open-top or closed)
        ws_bot_y = belt_hw - 0.04
        ws_top_y = roof_hw - 0.03
        ws_corners = [
            Vector((d.hood_end_x + 0.02, -ws_bot_y, d.belt - 0.01)),
            Vector((d.hood_end_x + 0.02, ws_bot_y, d.belt - 0.01)),
            Vector((d.ws_top_x, ws_top_y, g_top_z)),
            Vector((d.ws_top_x, -ws_top_y, g_top_z)),
        ]
        ws_norm = Vector((g_top_z - d.belt, 0.0, d.hood_end_x - d.ws_top_x)).normalized()
        self.add(_solid_pane(ws_corners, glass_t, -ws_norm), "glass")

        # Thick A-pillars framing the windshield + cowl/header bars
        for side in (1, -1):
            self.add_pillar(
                (d.hood_end_x + 0.03, side * (belt_hw - 0.015), d.belt - 0.02),
                (d.ws_top_x + 0.02, side * (roof_hw - 0.01), d.roof - 0.035 if not d.open_top else g_top_z + 0.02),
                pillar_w,
                0.082,
                mat="paint" if not d.open_side_canopy else d.canopy_posts_mat,
            )
        self.add_box(
            (0.095, roof_hw * 2.02, 0.065),
            (d.ws_top_x + 0.02, 0.0, g_top_z + 0.025 if d.open_top else d.roof - 0.035),
            mat=d.roof_mat,
        )

        if d.open_top:
            # Open-top cabrio: ZERO roof & ZERO glass behind driver_seat.x!
            self.add_box((0.18, roof_hw * 1.92, 0.08), (d.rear_deck_x + 0.08, 0.0, d.belt + 0.02), mat="paint", bevel=0.015)
            for side in (1, -1):
                self.add_box((0.14, 0.34, 0.12), (d.rear_deck_x + 0.05, side * (roof_hw * 0.52), d.belt + 0.06), mat="paint", bevel=0.02)
                self.add_pillar(
                    (d.hood_end_x + 0.01, side * (belt_hw + 0.01), d.belt),
                    (d.rear_deck_x + 0.04, side * (belt_hw + 0.01), d.belt),
                    0.05,
                    0.05,
                    mat="paint",
                )
            if d.cabrio_roll_hoop:
                # Roll hoop kept strictly <= ws_paint_top + 0.05 so trim passes containment audit!
                hoop_top = g_top_z + 0.04
                for side in (1, -1):
                    self.add_pillar(
                        (d.rear_deck_x + 0.12, side * (roof_hw * 0.72), d.belt + 0.04),
                        (d.rear_deck_x + 0.16, side * (roof_hw * 0.58), hoop_top),
                        0.065,
                        0.065,
                        mat="trim",
                    )
                self.add_box((0.08, roof_hw * 1.24, 0.06), (d.rear_deck_x + 0.16, 0.0, hoop_top), mat="trim")
            return

        # 2. 4-station chamfered toy roof dome loft (rounded front/rear/side crown)
        r_inset_y = 0.055
        roof_edge_z = g_top_z - 0.005
        roof_mid_z = d.roof
        rx0 = d.roof_rear_x - 0.03
        rx1 = d.roof_rear_x + 0.06
        fx0 = d.ws_top_x - 0.06
        fx1 = d.ws_top_x + 0.03
        if fx0 <= rx1 + 0.04:
            rx1 = (rx0 + fx1) * 0.45
            fx0 = (rx0 + fx1) * 0.55
        roof_sections = [
            (rx0, [(-roof_hw + 0.03, roof_edge_z), (roof_hw - 0.03, roof_edge_z), (roof_hw - r_inset_y - 0.02, roof_mid_z - 0.02), (-(roof_hw - r_inset_y - 0.02), roof_mid_z - 0.02)]),
            (rx1, [(-roof_hw, roof_edge_z), (roof_hw, roof_edge_z), (roof_hw - r_inset_y, roof_mid_z), (-(roof_hw - r_inset_y), roof_mid_z)]),
            (fx0, [(-roof_hw, roof_edge_z), (roof_hw, roof_edge_z), (roof_hw - r_inset_y, roof_mid_z), (-(roof_hw - r_inset_y), roof_mid_z)]),
            (fx1, [(-roof_hw + 0.03, roof_edge_z), (roof_hw - 0.03, roof_edge_z), (roof_hw - r_inset_y - 0.02, roof_mid_z - 0.02), (-(roof_hw - r_inset_y - 0.02), roof_mid_z - 0.02)]),
        ]
        self.add(_loft_closed_sections(roof_sections), d.roof_mat)

        # 3. Rear window glass + C/D pillars (always behind driver_seat.x on closed cabs!)
        if d.is_van:
            # Twin framed barn-door rear windows on van with crisp paint perimeter
            wy_in = 0.09
            wy_out = roof_hw - 0.15
            vz_bot = d.belt + 0.06
            vz_top = g_top_z - 0.05
            for side in (1, -1):
                y0, y1 = (side * wy_in, side * wy_out) if side > 0 else (side * wy_out, side * wy_in)
                rw_c = [
                    Vector((d.rear_deck_x + 0.01, y1, vz_bot)),
                    Vector((d.rear_deck_x + 0.01, y0, vz_bot)),
                    Vector((d.roof_rear_x, y0, vz_top)),
                    Vector((d.roof_rear_x, y1, vz_top)),
                ]
                self.add(_solid_pane(rw_c, glass_t, Vector((-1.0, 0.0, 0.0))), "glass")
            # Center door mullion + bottom sill + upper header frames
            self.add_pillar((d.rear_deck_x + 0.01, 0.0, d.belt), (d.roof_rear_x, 0.0, g_top_z + 0.01), wy_in * 1.9, 0.08, mat="paint")
            self.add_box((0.08, roof_hw * 1.96, 0.08), (d.rear_deck_x, 0.0, d.belt + 0.03), mat="paint")
            self.add_box((0.08, roof_hw * 1.96, 0.07), (d.roof_rear_x, 0.0, g_top_z - 0.015), mat="paint")
            for side in (1, -1):
                self.add_pillar((d.rear_deck_x + 0.01, side * (wy_out + 0.06), d.belt), (d.roof_rear_x, side * (wy_out + 0.06), g_top_z), 0.13, 0.085, mat="paint")
        elif d.open_side_canopy:
            # Cart: slim rear upper transom glass bar behind seat reaching >= 0.72 half-width for cabin.test.ts!
            rw_hw = max(0.74, roof_hw - 0.03)
            rw_c = [
                Vector((d.roof_rear_x + 0.02, rw_hw, g_top_z - 0.08)),
                Vector((d.roof_rear_x + 0.02, -rw_hw, g_top_z - 0.08)),
                Vector((d.roof_rear_x, -rw_hw, g_top_z)),
                Vector((d.roof_rear_x, rw_hw, g_top_z)),
            ]
            self.add(_solid_pane(rw_c, glass_t, Vector((-1.0, 0.0, 0.0))), "glass")
        else:
            rw_bot_y = belt_hw - 0.05
            rw_top_y = max(0.735, roof_hw - 0.04)
            rw_corners = [
                Vector((d.rear_deck_x + 0.02, rw_bot_y, d.belt)),
                Vector((d.rear_deck_x + 0.02, -rw_bot_y, d.belt)),
                Vector((d.roof_rear_x, -rw_top_y, g_top_z)),
                Vector((d.roof_rear_x, rw_top_y, g_top_z)),
            ]
            rw_norm = Vector((d.belt - g_top_z, 0.0, d.roof_rear_x - d.rear_deck_x)).normalized()
            self.add(_solid_pane(rw_corners, glass_t, -rw_norm), "glass")

        for side in (1, -1):
            p_mat = d.canopy_posts_mat if d.open_side_canopy else "paint"
            self.add_pillar(
                (d.rear_deck_x + 0.01, side * (belt_hw - 0.02), d.belt - 0.02),
                (d.roof_rear_x - 0.01, side * (roof_hw - 0.015), d.roof - 0.03),
                pillar_w + 0.012,
                0.095,
                mat=p_mat,
            )
            self.add_pillar(
                (d.ws_top_x, side * (roof_hw - 0.015), g_top_z + 0.01),
                (d.roof_rear_x, side * (roof_hw - 0.015), g_top_z + 0.01),
                0.06,
                0.06,
                mat=d.roof_mat,
            )

        if d.open_side_canopy:
            return

        # 4. Side window glass panes + dark perimeter trim frames
        for side in (1, -1):
            y_bot = side * (belt_hw - win_inset)
            y_top = side * (max(0.735, roof_hw - win_inset * 0.5))
            pane_x0 = d.rear_deck_x + 0.06
            pane_x1 = d.hood_end_x - 0.04
            top_x0 = d.roof_rear_x + 0.02
            top_x1 = d.ws_top_x - 0.02

            # Panel van: solid outward-wound yellow rear flank walls behind B-pillar!
            if d.van_panel_sides:
                panel_x0 = d.rear_deck_x + 0.02
                panel_x1 = d.b_pillar_x + 0.02
                y_in = side * (belt_hw - 0.06)
                y_out_b = side * belt_hw
                y_out_t = side * roof_hw
                panel_secs = [
                    (panel_x0, [(y_in, d.belt - 0.01), (y_out_b, d.belt - 0.01), (y_out_t, g_top_z + 0.01), (y_in, g_top_z + 0.01)] if side > 0 else [(y_out_b, d.belt - 0.01), (y_in, d.belt - 0.01), (y_in, g_top_z + 0.01), (y_out_t, g_top_z + 0.01)]),
                    (panel_x1, [(y_in, d.belt - 0.01), (y_out_b, d.belt - 0.01), (y_out_t, g_top_z + 0.01), (y_in, g_top_z + 0.01)] if side > 0 else [(y_out_b, d.belt - 0.01), (y_in, d.belt - 0.01), (y_in, g_top_z + 0.01), (y_out_t, g_top_z + 0.01)]),
                ]
                self.add(_loft_closed_sections(panel_secs), "paint")
                # Front cab door windows only (from b_pillar_x forward)
                pane_x0 = d.b_pillar_x + 0.03
                top_x0 = d.b_pillar_x + 0.03

            if side == 1 and d.door_x1 > d.door_x0 + 0.05:
                if d.door_x0 - pane_x0 > 0.14:
                    q_top_x1 = min(top_x1, d.door_x0 - 0.01)
                    if q_top_x1 > top_x0 + 0.06:
                        qc = [
                            Vector((pane_x0, y_bot, d.belt)),
                            Vector((d.door_x0 - 0.01, y_bot, d.belt)),
                            Vector((q_top_x1, y_top, g_top_z)),
                            Vector((top_x0, y_top, g_top_z)),
                        ]
                        self.add(_solid_pane(qc, glass_t, Vector((0.0, side, 0.0))), "glass")
                if pane_x1 - d.door_x1 > 0.16:
                    f_top_x0 = max(top_x0, d.door_x1 + 0.01)
                    if top_x1 > f_top_x0 + 0.06:
                        fc = [
                            Vector((d.door_x1 + 0.01, y_bot, d.belt)),
                            Vector((pane_x1, y_bot, d.belt)),
                            Vector((top_x1, y_top, g_top_z)),
                            Vector((f_top_x0, y_top, g_top_z)),
                        ]
                        self.add(_solid_pane(fc, glass_t, Vector((0.0, side, 0.0))), "glass")
            else:
                sc = [
                    Vector((pane_x0, y_bot, d.belt)),
                    Vector((pane_x1, y_bot, d.belt)),
                    Vector((top_x1, y_top, g_top_z)),
                    Vector((top_x0, y_top, g_top_z)),
                ]
                if side < 0:
                    sc.reverse()
                self.add(_solid_pane(sc, glass_t, Vector((0.0, side, 0.0))), "glass")

            # Crisp B/C pillars (paint-colored unless dark_b_pillar) + thin window sill trim gasket
            if not d.van_panel_sides:
                self.add_box((pane_x1 - pane_x0, 0.024, 0.022), ((pane_x0 + pane_x1) * 0.5, side * (belt_hw - 0.018), d.belt + 0.004), mat="trim")
            if d.rear_pillars:
                px_list = [d.b_pillar_x]
                if d.c_pillar_x is not None:
                    px_list.append(d.c_pillar_x)
                if d.extra_pillar_x is not None:
                    px_list.append(d.extra_pillar_x)
                for px in px_list:
                    p_mat = "trim" if (d.dark_b_pillar and px == d.b_pillar_x) else "paint"
                    self.add_pillar(
                        (px, side * (belt_hw - 0.018), d.belt - 0.01),
                        (px, side * (roof_hw - 0.012), g_top_z + 0.012),
                        0.056,
                        0.072,
                        mat=p_mat,
                    )

    def build_front_and_rear_details(self):
        """Build bevelled toy grille, headlamps, indicators, wrap bumpers, rear clusters, plates, and sign."""
        d = self.d
        xf = d.x_front
        xr = d.x_rear
        wing_nose_z = (d.nose_z - 0.08) if d.raised_bonnet_center else d.nose_z
        lamp_z = (d.bottom + wing_nose_z) * 0.54 + 0.04
        lamp_y = d.hw - 0.25

        # 1. Front bumper wrapped smoothly around chamfered corners
        bump_z = d.bottom + 0.065
        bump_x = xf + d.bumper_pad * 0.45
        b_mat = "accent_cyan" if d.ev_cyan_accents else d.bumper_mat
        self.add_box((0.12, (d.hw - 0.04) * 1.98, 0.11), (bump_x, 0.0, bump_z), mat=d.bumper_mat, bevel=0.018)
        for side in (1, -1):
            self.add_box((0.22, 0.07, 0.11), (xf - 0.07, side * (d.hw - 0.015), bump_z), mat=d.bumper_mat, bevel=0.014)
            if d.grille_style == "vertical":
                self.add_box((0.05, 0.075, 0.145), (bump_x + 0.045, side * 0.28, bump_z + 0.01), mat=d.bumper_mat)
        if d.ev_cyan_accents:
            self.add_box((0.03, d.hw * 1.32, 0.04), (bump_x + 0.052, 0.0, bump_z + 0.01), mat=b_mat)
        self.add_box((0.025, 0.46, 0.105), (bump_x + 0.058, 0.0, bump_z + 0.005), mat="plate")

        # 2. Front grille
        gw = 0.64 if d.grille_style != "vertical" else 0.42
        gh = max(0.22, d.nose_z - bump_z - 0.10) if d.grille_style == "vertical" else min(0.24, max(0.16, d.nose_z - bump_z - 0.14))
        gz = bump_z + 0.08 + gh * 0.5
        if d.grille_style != "none":
            self.add_box((0.045, gw + 0.06, gh + 0.05), (xf + 0.005, 0.0, gz), mat="chrome", bevel=0.018)
            self.add_box((0.048, gw, gh), (xf + 0.014, 0.0, gz), mat="trim", bevel=0.012)
            if d.grille_style == "vertical":
                for k in range(-3, 4):
                    self.add_box((0.025, 0.018, gh - 0.04), (xf + 0.035, k * (gw / 7.5), gz), mat="chrome")
            elif d.grille_style in ("horizontal", "twin"):
                for r in (-0.30, 0.0, 0.30):
                    self.add_box((0.025, gw - 0.04, 0.022), (xf + 0.035, 0.0, gz + r * gh), mat="chrome")
                if d.grille_style == "twin":
                    self.add_box((0.032, 0.055, gh + 0.02), (xf + 0.035, 0.0, gz), mat="paint")
            elif d.grille_style == "ev":
                self.add_box((0.035, gw + 0.06, gh + 0.04), (xf + 0.010, 0.0, gz), mat="paint")
                self.add_box((0.035, 0.18, 0.06), (xf + 0.024, 0.0, gz + 0.02), mat="accent_cyan")

        # 3. Headlamps & front indicators
        for side in (1, -1):
            hy = side * lamp_y
            if d.headlamp_style == "octa":
                self.add_cyl(0.115, 0.055, 8, (xf + 0.005, hy, lamp_z), mat="chrome", axis="X")
                self.add_cyl(0.095, 0.060, 8, (xf + 0.014, hy, lamp_z), mat="light_head", axis="X")
            elif d.headlamp_style == "quad":
                for qy in (-0.075, 0.075):
                    self.add_box((0.05, 0.12, 0.12), (xf + 0.008, hy + side * qy, lamp_z), mat="light_head")
            elif d.headlamp_style == "slim":
                self.add_box((0.055, 0.28, 0.08), (xf + 0.008, hy, lamp_z + 0.03), mat="light_head")
                self.add_box((0.045, 0.12, 0.10), (xf + 0.004, hy + side * 0.06, bump_z + 0.10), mat="trim")
            else:
                self.add_box((0.05, 0.24, 0.14), (xf + 0.006, hy, lamp_z), mat="chrome")
                self.add_box((0.055, 0.20, 0.11), (xf + 0.014, hy, lamp_z), mat="light_head")
            if d.headlamp_style != "slim":
                self.add_box((0.045, 0.12, 0.05), (xf + 0.008, hy, lamp_z - 0.12), mat="light_indicator")

        if d.has_fog_lamps:
            for side in (1, -1):
                self.add_cyl(0.078, 0.055, 8, (bump_x + 0.045, side * 0.29, bump_z + 0.125), mat="trim", axis="X")
                self.add_cyl(0.065, 0.06, 8, (bump_x + 0.052, side * 0.29, bump_z + 0.125), mat="light_head", axis="X")

        # 4. Rear bumper + recessed rear plate pocket + handle + 3D wrap tail clusters
        rbump_x = xr - d.bumper_pad * 0.45
        self.add_box((0.12, (d.hw - 0.04) * 1.98, 0.12), (rbump_x, 0.0, bump_z), mat=d.bumper_mat, bevel=0.018)
        for side in (1, -1):
            self.add_box((0.22, 0.07, 0.12), (xr + 0.07, side * (d.hw - 0.015), bump_z), mat=d.bumper_mat, bevel=0.014)
        if d.ev_cyan_accents:
            self.add_box((0.03, d.hw * 1.32, 0.035), (rbump_x - 0.052, 0.0, bump_z + 0.01), mat="accent_cyan")

        trunk_top_rear = d.trunk_z - d.trunk_slope
        if not d.is_van and not d.is_pickup:
            self.add_box((0.025, 0.34, 0.035), (xr - 0.006, 0.0, min(trunk_top_rear - 0.12, d.rear_plate_z + 0.11)), mat="trim")
            self.add_box((0.02, 0.50, 0.14), (xr - 0.002, 0.0, d.rear_plate_z), mat="trim")

        tl_z = (trunk_top_rear - 0.18) if (not d.is_van and not d.is_pickup) else (bump_z + 0.22)
        tl_y = d.hw - 0.20
        if d.taillamp_style == "bar":
            # Full-width EV lightbar connecting tail clusters
            self.add_box((0.045, (tl_y + 0.06) * 2.0, 0.075), (xr - 0.008, 0.0, tl_z + 0.03), mat="trim")
            self.add_box((0.050, (tl_y + 0.02) * 2.0, 0.035), (xr - 0.014, 0.0, tl_z + 0.03), mat="light_brake")
        for side in (1, -1):
            ty = side * tl_y
            if d.taillamp_style == "vertical":
                self.add_box((0.06, 0.14, 0.17), (xr + 0.005, ty, tl_z + 0.04), mat="light_brake")
                self.add_box((0.06, 0.14, 0.075), (xr + 0.005, ty, tl_z - 0.085), mat="light_indicator")
                self.add_box((0.06, 0.07, 0.06), (xr + 0.005, ty - side * 0.04, tl_z - 0.145), mat="light_reverse")
            elif d.taillamp_style == "bar":
                self.add_box((0.055, 0.22, 0.095), (xr + 0.002, ty, tl_z + 0.03), mat="light_brake")
                self.add_box((0.055, 0.09, 0.05), (xr + 0.002, ty - side * 0.06, tl_z - 0.04), mat="light_reverse")
                self.add_box((0.055, 0.09, 0.05), (xr + 0.002, ty + side * 0.06, tl_z - 0.04), mat="light_indicator")
            else:
                self.add_box((0.055, 0.24, 0.105), (xr + 0.004, ty, tl_z + 0.03), mat="light_brake")
                self.add_box((0.055, 0.12, 0.065), (xr + 0.004, ty - side * 0.05, tl_z - 0.055), mat="light_reverse")
                self.add_box((0.055, 0.10, 0.065), (xr + 0.004, ty + side * 0.06, tl_z - 0.055), mat="light_indicator")

        # 5. Illuminated yellow TAXI sign on roof (or cabrio roll-hoop)
        if d.open_top and d.cabrio_roll_hoop:
            sign_z = (d.glass_top_z if d.glass_top_z is not None else d.roof - 0.06) + 0.068
        elif d.open_top:
            sign_z = d.belt + 0.12
        else:
            sign_z = d.roof - 0.008
        _add_taxi_sign(self.bm, self.slot_names, d.sign_x, sign_z, d.sign_scale)

    def build_interior(self):
        """Build sealed interior cabin tub, seats, dashboard, meter, inner side walls, and headliner."""
        d = self.d
        cab_hw = max(0.46, min(d.hw - 0.14, d.cabin_hw - 0.05))
        x_front = min(d.hood_end_x - 0.04, d.sw_x + 0.26)
        x_back = max(d.rear_deck_x + 0.06, d.seat_x - (1.85 if d.is_limo else 1.15 if d.is_van else 0.92))
        if d.is_pickup:
            x_back = max((d.bed_x0 + 0.06) if d.bed_x0 is not None else d.rear_deck_x + 0.04, d.seat_x - 0.45)
        floor_z = d.bottom + 0.09
        cx = (x_front + x_back) * 0.5
        cab_len = max(0.75, x_front - x_back)

        self.add_box((cab_len, cab_hw * 1.88, 0.045), (cx, 0.0, floor_z), mat="interior")
        inner_wall_h = max(0.24, d.belt - floor_z - 0.06)
        inner_wall_z = (floor_z + d.belt - 0.04) * 0.5
        wall_y = d.track - d.tyre_w * 0.58 + 0.01
        self.add_box((cab_len - 0.08, 0.03, inner_wall_h), (cx, -wall_y, inner_wall_z), mat="interior")
        if d.door_x1 > d.door_x0 + 0.05:
            if d.door_x0 > x_back + 0.08:
                self.add_box((d.door_x0 - x_back - 0.04, 0.03, inner_wall_h), ((x_back + d.door_x0) * 0.5, wall_y, inner_wall_z), mat="interior")
            if x_front - d.door_x1 > 0.08:
                self.add_box((x_front - d.door_x1 - 0.04, 0.03, inner_wall_h), ((d.door_x1 + x_front) * 0.5, wall_y, inner_wall_z), mat="interior")
        else:
            self.add_box((cab_len - 0.08, 0.03, inner_wall_h), (cx, wall_y, inner_wall_z), mat="interior")

        dash_x = min(x_front - 0.10, d.sw_x + 0.16)
        dash_top = max(floor_z + 0.26, min(d.belt - 0.02, d.sw_z + 0.05))
        self.add_box((0.26, cab_hw * 1.82, dash_top - floor_z), (dash_x, 0.0, (floor_z + dash_top) * 0.5), mat="interior")
        seat_y = -(d.hw * 0.42)
        self.add_box((0.14, 0.30, 0.07), (dash_x - 0.02, seat_y, dash_top + 0.03), mat="trim")
        self.add_box((0.09, 0.12, 0.075), (dash_x - 0.03, 0.0, dash_top + 0.035), mat="trim")
        self.add_box((0.02, 0.08, 0.04), (dash_x - 0.075, 0.0, dash_top + 0.035), mat="light_indicator")

        con_x0 = d.seat_x - 0.18
        con_x1 = max(con_x0 + 0.18, dash_x - 0.06)
        con_top = min(d.belt - 0.14, d.seat_z + 0.04)
        self.add_box((con_x1 - con_x0, 0.17, max(0.10, con_top - floor_z)), ((con_x0 + con_x1) * 0.5, 0.0, (floor_z + con_top) * 0.5), mat="interior")

        seat_ceil = (d.belt + 0.01) if d.open_top else (d.roof - 0.26)
        back_h = min(0.42, max(0.28, seat_ceil - d.seat_z))
        hr_z = min((d.belt + 0.08) if d.open_top else (d.roof - 0.15), d.seat_z + back_h + 0.02)
        for sy in (seat_y, -seat_y):
            self.add_box((0.38, 0.36, 0.10), (d.seat_x, sy, d.seat_z - 0.05), mat="interior")
            self.add_box((0.10, 0.34, back_h), (d.seat_x - 0.16, sy, d.seat_z + back_h * 0.44), mat="interior", rot=("Y", -0.15))
            self.add_box((0.08, 0.18, 0.11), (d.seat_x - 0.19, sy, hr_z), mat="trim")

        if not d.is_pickup:
            bench_w = cab_hw * 1.66
            def _bench(rx):
                self.add_box((0.38, bench_w, 0.11), (rx, 0.0, d.seat_z - 0.05), mat="interior")
                self.add_box((0.11, bench_w - 0.02, back_h), (rx - 0.16, 0.0, d.seat_z + back_h * 0.44), mat="interior", rot=("Y", -0.14))
                for hy in (-min(0.42, bench_w * 0.28), min(0.42, bench_w * 0.28)):
                    self.add_box((0.08, 0.18, 0.11), (rx - 0.19, hy, hr_z), mat="trim")

            if d.is_limo:
                rx = max(x_back + 0.30, d.seat_x - 1.95)
                _bench(rx)
                lx0 = rx + 0.34
                lx1 = d.seat_x - 0.46
                if lx1 - lx0 > 0.35:
                    lcx = (lx0 + lx1) * 0.5
                    self.add_box((lx1 - lx0, 0.36, 0.11), (lcx, -cab_hw * 0.66, d.seat_z - 0.05), mat="interior")
                    self.add_box((lx1 - lx0, 0.11, back_h), (lcx, -cab_hw * 0.82, d.seat_z + back_h * 0.42), mat="interior")
            elif d.cab_rows >= 2:
                _bench(max(x_back + 0.30, d.seat_x - 0.85))
                _bench(max(x_back + 0.30, d.seat_x - 1.65))
            else:
                _bench(min(d.seat_x - 0.50, max(x_back + 0.26, d.seat_x - 0.82)))

        bulk_top = max(floor_z + 0.22, d.belt - 0.04)
        self.add_box((0.08, cab_hw * 1.76, bulk_top - floor_z), (x_back + 0.04, 0.0, (floor_z + bulk_top) * 0.5), mat="interior")

        if not d.open_top:
            hx0 = d.roof_rear_x + 0.10
            hx1 = d.ws_top_x - 0.10
            if hx1 - hx0 > 0.24:
                self.add_box((hx1 - hx0, min(cab_hw * 1.54, d.cabin_hw * 1.48), 0.024), ((hx0 + hx1) * 0.5, 0.0, d.roof - 0.048), mat="trim")

    def build_door_and_steering(self):
        """Construct the separate hinged +Y door_l object and UK RHD steering_wheel mesh."""
        d = self.d
        inner_hw = max(0.32, d.track - d.tyre_w * 0.58)
        flank_depth = max(0.08, d.hw - inner_hw)
        hinge_x = d.door_x1
        hinge_y = d.hw
        hinge = (hinge_x, hinge_y, 0.0)
        door_bm = bmesh.new()
        door_slots = ["paint", "trim", "chrome", "glass", "interior"]

        def _d_add(sub_bm, mat_name):
            _append_bm(door_bm, sub_bm, mat_name, door_slots)

        if d.door_x1 > d.door_x0 + 0.05:
            dw = d.door_x1 - d.door_x0
            dcx = (d.door_x0 + d.door_x1) * 0.5
            dy = inner_hw + flank_depth * 0.5 - 0.005
            lower_z0 = d.bottom + 0.14
            lower_z1 = d.belt
            _d_add(box((dw - 0.008, flank_depth, lower_z1 - lower_z0), (dcx, dy, (lower_z0 + lower_z1) * 0.5)), "paint")
            _d_add(box((dw - 0.06, 0.04, lower_z1 - lower_z0 - 0.08), (dcx, inner_hw + 0.02, (lower_z0 + lower_z1) * 0.5)), "interior")
            _d_add(box((0.12, 0.024, 0.026), (d.door_x0 + 0.13, d.hw + 0.010, d.belt - 0.09)), "trim")
            _d_add(box((dw - 0.02, 0.025, 0.045), (dcx, d.hw - 0.005, d.bottom + 0.165)), "trim")

            if d.door_has_frame and not d.open_top:
                g_top_z = d.glass_top_z if d.glass_top_z is not None else (d.roof - 0.060)
                belt_hw = d.hw - d.belt_step
                roof_hw = d.cabin_hw
                y_bot = belt_hw - d.side_window_inset
                y_top = max(0.735, roof_hw - d.side_window_inset * 0.5)
                top_x0 = max(d.roof_rear_x + 0.02, d.door_x0 + 0.01)
                top_x1 = min(d.ws_top_x - 0.02, d.door_x1 - 0.01)
                if top_x1 > top_x0 + 0.06:
                    gc = [
                        Vector((d.door_x0 + 0.01, y_bot, d.belt)),
                        Vector((d.door_x1 - 0.01, y_bot, d.belt)),
                        Vector((top_x1, y_top, g_top_z)),
                        Vector((top_x0, y_top, g_top_z)),
                    ]
                    _d_add(_solid_pane(gc, 0.022, Vector((0.0, 1.0, 0.0))), "glass")
                    _d_add(_pillar_box(Vector((d.door_x0 + 0.01, belt_hw - 0.02, d.belt)), Vector((top_x0, roof_hw - 0.01, g_top_z)), 0.045, 0.05), "paint")
                    _d_add(_pillar_box(Vector((d.door_x1 - 0.01, belt_hw - 0.02, d.belt)), Vector((top_x1, roof_hw - 0.01, g_top_z)), 0.045, 0.05), "paint")
                    _d_add(box((top_x1 - top_x0 + 0.04, 0.045, 0.04), ((top_x0 + top_x1) * 0.5, roof_hw - 0.01, g_top_z + 0.01)), "paint")
        else:
            _d_add(box((0.52, 0.032, 0.038), (hinge_x - 0.26, hinge_y, d.belt - 0.04), bevel=0.008), "trim")
            _d_add(cylinder(0.016, 0.22, 6, (hinge_x - 0.02, hinge_y, d.belt - 0.14)), "trim")

        bmesh.ops.translate(door_bm, vec=(-hinge_x, -hinge_y, 0.0), verts=list(door_bm.verts))
        _triangulate_clean(door_bm)
        bmesh.ops.recalc_face_normals(door_bm, faces=door_bm.faces)

        sw_bm = bmesh.new()
        r_ring = 0.155
        segs = 10
        tilt = Matrix.Rotation(-0.42, 3, "Y")
        for i in range(segs):
            a0 = 2 * math.pi * i / segs
            a1 = 2 * math.pi * ((i + 1) % segs) / segs
            p0 = Vector((0.0, math.cos(a0) * r_ring, math.sin(a0) * r_ring))
            p1 = Vector((0.0, math.cos(a1) * r_ring, math.sin(a1) * r_ring))
            _append_bm(sw_bm, _pillar_box(p0, p1, 0.026, 0.026), "trim", ["trim"])
        for ang in (0.0, 2.2, -2.2):
            _append_bm(sw_bm, _pillar_box(Vector((0.0, 0.0, 0.0)), Vector((0.0, math.cos(ang) * r_ring, math.sin(ang) * r_ring)), 0.022, 0.020), "trim", ["trim"])
        _append_bm(sw_bm, cylinder(0.038, 0.045, 8, (0.0, 0.0, 0.0), axis="X"), "trim", ["trim"])
        bmesh.ops.rotate(sw_bm, matrix=tilt, verts=list(sw_bm.verts))
        _triangulate_clean(sw_bm)
        bmesh.ops.recalc_face_normals(sw_bm, faces=sw_bm.faces)

        seat_y = -(d.hw * 0.42)
        return door_bm, door_slots, hinge, sw_bm, (d.sw_x, seat_y, d.sw_z), (d.seat_x, seat_y, d.seat_z)

    def finalize(self, root):
        """Run optional custom extras, triangulate, flat-shade, create Blender objects, and return assembly."""
        d = self.d
        if d.custom_extras is not None:
            d.custom_extras(self)
        door_bm, door_slots, hinge, sw_bm, sw_loc, driver_seat_pos = self.build_door_and_steering()

        _triangulate_clean(self.bm)
        bmesh.ops.recalc_face_normals(self.bm, faces=self.bm.faces)

        body_mesh = bpy.data.meshes.new("body")
        self.bm.to_mesh(body_mesh)
        self.bm.free()
        for s in self.slot_names:
            body_mesh.materials.append(self.mats[s])
        for poly in body_mesh.polygons:
            poly.use_smooth = False
        body_mesh.validate(verbose=False)
        body_obj = bpy.data.objects.new("body", body_mesh)
        bpy.context.scene.collection.objects.link(body_obj)
        body_obj.parent = root

        door_mesh = bpy.data.meshes.new("door_l")
        door_bm.to_mesh(door_mesh)
        door_bm.free()
        for s in door_slots:
            door_mesh.materials.append(self.mats[s])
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
            "fl": (Vector((d.front_x, d.track, d.wheel_r)), d.wheel_r, d.tyre_w, None),
            "fr": (Vector((d.front_x, -d.track, d.wheel_r)), d.wheel_r, d.tyre_w, None),
            "rl": (Vector((d.rear_x, d.track, d.wheel_r)), d.wheel_r, d.tyre_w, None),
            "rr": (Vector((d.rear_x, -d.track, d.wheel_r)), d.wheel_r, d.tyre_w, None),
        }
        if d.open_top and d.cabrio_roll_hoop:
            sign_z = (d.glass_top_z if d.glass_top_z is not None else d.roof - 0.06) + 0.068
        elif d.open_top:
            sign_z = d.belt + 0.12
        else:
            sign_z = d.roof - 0.008
        return (
            body_obj,
            door_obj,
            sw_obj,
            placed_spots,
            d.hw,
            (d.sign_x, sign_z),
            (d.front_plate_z, d.rear_plate_z, d.rear_plate_x),
            driver_seat_pos,
        )
