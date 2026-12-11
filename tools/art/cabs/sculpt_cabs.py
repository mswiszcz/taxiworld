"""Dedicated archetype-sculpted Crafted Toy Low-Poly player cab blueprints (v2).

Each cab defines its own 3D multi-station hull curves (plan taper, nose/tail lean,
fender tumblehome, hood crown), sculpted bevelled greenhouse, and archetype-specific
front/rear fascias directly calibrated to docs/gdd/reference/boards/cabs/*.png.
"""

from mathutils import Vector

from cabs.sculpt import SculptSpec, SculptedCab, _loft_rings
from cabs.specs import CabSpec


# ======================================================================
# 1. HACKNEY CLASSIC — cabbie
# ======================================================================
def _fascia_cabbie(c: SculptedCab):
    s = c.s
    xf = s.x_front
    c.add_wrap_bumper(is_front=True, z_center=0.31, height=0.15, protrude=0.092, wrap_len=0.36, over_riders=True)
    # Recessed license plinth for builder.py's UV-mapped front plate
    c.add_box((0.025, 0.48, 0.11), (c.x_skew(xf, 0.31) + 0.095, 0.0, 0.31), mat="trim")

    # Iconic arched-top chamfered Hackney vertical chrome radiator grille
    gx = c.x_skew(xf, 0.68) + 0.012
    gw = 0.45
    z0, z1, z_arch = 0.42, 0.85, 0.93
    # Chamfered pediment surround (6-point arched top!)
    def _grille_ring(x, inset=0.0):
        hw = gw * 0.5 + 0.044 - inset
        return [
            Vector((x, -hw, z0 + inset)),
            Vector((x, hw, z0 + inset)),
            Vector((x, hw, z1 - inset * 0.5)),
            Vector((x, hw * 0.62, z_arch - inset)),
            Vector((x, -hw * 0.62, z_arch - inset)),
            Vector((x, -hw, z1 - inset * 0.5)),
        ]
    c.add(_loft_rings([_grille_ring(gx - 0.03), _grille_ring(gx + 0.030)], cap_start=True, cap_end=True), "chrome")
    c.add(_loft_rings([_grille_ring(gx + 0.005, 0.038), _grille_ring(gx + 0.038, 0.038)], cap_start=True, cap_end=True), "trim")
    # 7 crisp vertical chrome grille bars
    for k in range(-3, 4):
        by = k * 0.058
        bh = (z_arch - z0 - 0.09) if abs(k) <= 2 else (z1 - z0 - 0.04)
        c.add_box((0.022, 0.018, bh), (gx + 0.046, by, z0 + 0.04 + bh * 0.5), mat="chrome")

    # Twin sculpted protruding octagonal headlamp pods on lower wing shoulders + amber turn blocks
    for side in (1, -1):
        hy = side * 0.66
        hx = c.x_skew(xf, 0.73) - 0.012
        # Painted pod fairing blended into front fender shoulder
        c.add_cyl(0.152, 0.14, 8, (hx - 0.035, hy, 0.73), mat="paint", axis="X")
        c.add_cyl(0.130, 0.046, 8, (hx + 0.034, hy, 0.73), mat="chrome", axis="X")
        c.add_cyl(0.112, 0.048, 8, (hx + 0.044, hy, 0.73), mat="light_head", axis="X")
        # Rectangular amber turn signal cleanly tucked under headlamp pod
        c.add_box((0.048, 0.14, 0.060), (c.x_skew(xf, 0.53) + 0.006, hy, 0.53), mat="light_indicator")


def _rear_cabbie(c: SculptedCab):
    s = c.s
    xr = s.x_rear
    c.add_wrap_bumper(is_front=False, z_center=0.31, height=0.15, protrude=0.092, wrap_len=0.36, over_riders=False)
    # Recessed license pocket + sculpted boot handle bar
    rx_p = c.x_skew(xr, 0.52)
    c.add_box((0.025, 0.56, 0.155), (rx_p - 0.004, 0.0, 0.52), mat="trim")
    c.add_box((0.042, 0.42, 0.045), (c.x_skew(xr, 0.68) - 0.012, 0.0, 0.68), mat="trim")
    # Tall chunky 3D wraparound vertical corner tail-lamps
    for side in (1, -1):
        ty = side * 0.73
        tx = c.x_skew(xr, 0.69) + 0.01
        c.add_box((0.090, 0.17, 0.185), (tx, ty, 0.71), mat="light_brake")
        c.add_box((0.086, 0.165, 0.080), (tx, ty, 0.58), mat="light_indicator")
        c.add_box((0.084, 0.082, 0.060), (tx, ty - side * 0.04, 0.51), mat="light_reverse")


def _spec_cabbie() -> SculptSpec:
    return SculptSpec(
        x_rear=-2.31,
        x_front=2.26,
        hw=0.97,
        bottom=0.23,
        belt=1.10,
        roof=1.75,
        cabin_hw=0.81,
        front_x=1.51,
        rear_x=-1.36,
        wheel_r=0.39,
        tyre_w=0.25,
        track=0.83,
        arch_r=0.45,
        arch_segs=8,
        arch_flare_style="flush",
        hw_curve=[
            (-2.31, 0.85),
            (-2.04, 0.94),
            (-1.60, 0.97),
            (1.65, 0.97),
            (2.04, 0.93),
            (2.26, 0.84),
        ],
        z_top_curve=[
            (-2.31, 0.91),
            (-2.08, 0.98),
            (-1.58, 1.09),
            (0.86, 1.10),
            (1.16, 1.03),
            (1.56, 1.01),
            (2.08, 0.97),
            (2.26, 0.91),
        ],
        z_crown_curve=[
            (-2.31, 0.94),
            (-2.08, 1.02),
            (-1.58, 1.12),
            (0.86, 1.13),
            (1.12, 1.13),
            (1.56, 1.10),
            (2.08, 1.05),
            (2.26, 0.99),
        ],
        z_bot_curve=[
            (-2.31, 0.27),
            (-1.90, 0.23),
            (1.90, 0.23),
            (2.26, 0.27),
        ],
        rocker_tuck=0.07,
        rocker_h=0.09,
        shoulder_drop=0.065,
        shoulder_tumble=0.080,
        front_lean=0.040,
        rear_lean=0.025,
        hood_end_x=0.86,
        ws_top_x=0.40,
        roof_rear_x=-1.22,
        rear_deck_x=-1.60,
        roof_crown=0.082,
        roof_front_chamfer=0.15,
        roof_rear_chamfer=0.20,
        roof_side_chamfer=0.10,
        side_window_style="hackney",
        b_pillar_x=-0.02,
        c_pillar_x=-0.82,
        door_x0=-0.78,
        door_x1=-0.06,
        door_has_frame=True,
        seat_x=0.18,
        seat_z=0.55,
        sw_x=0.58,
        sw_z=0.98,
        sign_x=-0.34,
        sign_scale=0.94,
        front_plate_z=0.32,
        rear_plate_z=0.52,
        build_fascia=_fascia_cabbie,
        build_rear=_rear_cabbie,
    )


# ======================================================================
# 2. SHOREDITCH VOLT — ecar
# ======================================================================
def _fascia_ecar(c: SculptedCab):
    s = c.s
    xf = s.x_front
    # Clean smooth yellow sealed EV nose — dark recessed trapezoidal lower intake ONLY at the bottom!
    chin_x = c.x_skew(xf, 0.31) + 0.008
    c.add_box((0.08, 0.96, 0.135), (chin_x - 0.015, 0.0, 0.325), mat="trim")
    # Glowing cyan U-shaped aero chin blade tightly framing the lower intake mouth
    c.add_box((0.055, 1.06, 0.036), (chin_x + 0.024, 0.0, 0.255), mat="accent_cyan")
    for side in (1, -1):
        c.add_beam(
            (chin_x + 0.016, side * 0.51, 0.255),
            (chin_x - 0.008, side * 0.58, 0.375),
            0.032,
            0.040,
            mat="accent_cyan",
        )
        # Sleek flush dark vertical air-curtain slots sitting cleanly on the flat lower front cheeks
        ax = c.x_skew(xf, 0.44)
        ay = side * 0.62
        c.add_box((0.034, 0.095, 0.165), (ax + 0.004, ay, 0.44), mat="trim")

        # Sharp sculpted wraparound glowing white LED headlights (matching ecar.png FRONT & HERO 3/4!)
        c.add_wrap_headlamp(
            side=side,
            y_in=0.40,
            y_corner=0.69,
            x_wrap=xf - 0.11,
            z_bot_in=0.642,
            z_top_in=0.704,
            z_bot_out=0.632,
            z_top_out=0.722,
            bezel_pad=0.012,
            protrude=0.022,
        )

        # Cyan EV side rocker accent blade along lower sill
        c.add_segmented_box(s.rear_x + s.arch_r + 0.02, s.front_x - s.arch_r - 0.02, side * (s.hw - 0.02), s.bottom + 0.055, 0.045, 0.052, mat="accent_cyan")

    # Hairline dark horizontal nose seam + glowing cyan central EV shield badge (sealed nose!)
    bx = c.x_skew(xf, 0.66) + 0.004
    c.add_box((0.022, 0.78, 0.016), (bx, 0.0, 0.672), mat="trim")
    c.add_box((0.032, 0.165, 0.072), (bx + 0.012, 0.0, 0.658), mat="accent_cyan")


def _rear_ecar(c: SculptedCab):
    s = c.s
    xr = s.x_rear
    # Sculpted dark rear aero diffuser valance with cyan corner accents
    c.add_wrap_bumper(is_front=False, z_center=0.31, height=0.14, protrude=0.048, wrap_len=0.36, mat="trim")
    for side in (1, -1):
        rx_c = c.x_skew(xr, 0.36) - 0.03
        c.add_box((0.055, 0.24, 0.036), (rx_c, side * 0.64, 0.385), mat="accent_cyan")
    # Recessed license plate cavity
    c.add_box((0.025, 0.50, 0.13), (c.x_skew(xr, 0.50) - 0.004, 0.0, 0.50), mat="trim")

    # Signature full-width recessed dark rear fascia housing a continuous glowing red C-hook LED lightbar!
    lx = c.x_skew(xr, 0.80) - 0.005
    ly_max = c.y_outer(xr, 0.80) - 0.01
    c.add_box((0.055, ly_max * 2.02, 0.16), (lx + 0.01, 0.0, 0.80), mat="trim")
    # Continuous bottom glowing red LED bar
    c.add_box((0.058, ly_max * 1.94, 0.036), (lx - 0.010, 0.0, 0.755), mat="light_brake")
    for side in (1, -1):
        # Upper outer red C-hook LED wings + crisp white reverse & amber indicator accents
        c.add_box((0.060, 0.26, 0.034), (lx - 0.010, side * (ly_max - 0.14), 0.845), mat="light_brake")
        c.add_box((0.060, 0.045, 0.125), (lx - 0.010, side * (ly_max - 0.025), 0.80), mat="light_brake")
        c.add_box((0.058, 0.11, 0.035), (lx - 0.010, side * (ly_max - 0.14), 0.80), mat="light_reverse")
        c.add_box((0.058, 0.07, 0.035), (lx - 0.010, side * (ly_max - 0.24), 0.80), mat="light_indicator")


def _spec_ecar() -> SculptSpec:
    return SculptSpec(
        x_rear=-2.14,
        x_front=2.22,
        hw=0.96,
        bottom=0.22,
        belt=1.00,
        roof=1.56,
        cabin_hw=0.78,
        front_x=1.38,
        rear_x=-1.32,
        wheel_r=0.38,
        tyre_w=0.26,
        track=0.83,
        arch_r=0.44,
        arch_segs=8,
        arch_flare_style="trim",
        hw_curve=[
            (-2.14, 0.82),
            (-1.82, 0.92),
            (-1.32, 0.97),
            (0.0, 0.95),
            (1.38, 0.97),
            (1.90, 0.90),
            (2.12, 0.82),
            (2.22, 0.70),
        ],
        z_top_curve=[
            (-2.14, 0.93),
            (-1.80, 1.02),
            (-0.40, 1.00),
            (0.74, 0.98),
            (1.38, 0.95),
            (1.92, 0.88),
            (2.22, 0.81),
        ],
        z_crown_curve=[
            (-2.14, 0.95),
            (-1.80, 1.04),
            (-0.40, 1.01),
            (0.74, 1.01),
            (1.38, 0.98),
            (1.92, 0.92),
            (2.22, 0.84),
        ],
        z_bot_curve=[
            (-2.14, 0.28),
            (-1.74, 0.22),
            (1.80, 0.22),
            (2.22, 0.25),
        ],
        rocker_tuck=0.070,
        rocker_h=0.090,
        shoulder_drop=0.062,
        shoulder_tumble=0.085,
        front_lean=0.10,
        rear_lean=0.11,
        hood_end_x=0.74,
        ws_top_x=0.16,
        roof_rear_x=-0.70,
        rear_deck_x=-1.82,
        roof_crown=0.072,
        roof_front_chamfer=0.15,
        roof_rear_chamfer=0.22,
        roof_side_chamfer=0.10,
        side_window_style="ecar",
        b_pillar_x=-0.04,
        c_pillar_x=-0.78,
        dark_b_pillar=True,
        q_bot_rise=0.11,
        door_x0=-0.78,
        door_x1=-0.08,
        door_has_frame=True,
        seat_x=0.14,
        seat_z=0.51,
        sw_x=0.52,
        sw_z=0.90,
        sign_x=-0.28,
        sign_scale=0.90,
        front_plate_z=0.33,
        rear_plate_z=0.50,
        build_fascia=_fascia_ecar,
        build_rear=_rear_ecar,
    )


# ======================================================================
# 3. SOHO HOPPER — hatch
# ======================================================================
def _fascia_hatch(c: SculptedCab):
    s = c.s
    xf = s.x_front
    # Chunky full-height molded dark rally lower bumper wrapping into heavy black arches!
    c.add_wrap_bumper(is_front=True, z_center=0.35, height=0.21, protrude=0.076, wrap_len=0.38, mat="trim")
    bx = c.x_skew(xf, 0.35) + 0.072

    # Recessed dark horizontal-slat rally grille between big square headlamp pockets
    gx = c.x_skew(xf, 0.64) + 0.008
    c.add_box((0.05, 0.82, 0.24), (gx, 0.0, 0.63), mat="trim")
    for rz in (0.56, 0.63, 0.70):
        c.add_box((0.022, 0.74, 0.022), (gx + 0.025, 0.0, rz), mat="chrome")

    for side in (1, -1):
        # Bold square-recessed glowing rally headlamps + lower amber indicators (matching hatch.png!)
        hy = side * 0.64
        hx = c.x_skew(xf, 0.66) - 0.004
        c.add_box((0.06, 0.27, 0.22), (hx, hy, 0.66), mat="trim")
        c.add_box((0.062, 0.215, 0.17), (hx + 0.015, hy, 0.66), mat="light_head")
        c.add_box((0.05, 0.17, 0.056), (c.x_skew(xf, 0.50) + 0.01, hy, 0.50), mat="light_indicator")

        # Iconic twin oversized round rally fog lamps mounted onto upper bumper bar!
        c.add_cyl(0.118, 0.075, 8, (bx + 0.032, side * 0.32, 0.47), mat="trim", axis="X")
        c.add_cyl(0.098, 0.080, 8, (bx + 0.042, side * 0.32, 0.47), mat="light_head", axis="X")


def _rear_hatch(c: SculptedCab):
    s = c.s
    xr = s.x_rear
    c.add_wrap_bumper(is_front=False, z_center=0.35, height=0.22, protrude=0.082, wrap_len=0.38, mat="trim")
    c.add_box((0.025, 0.50, 0.14), (c.x_skew(xr, 0.54) - 0.004, 0.0, 0.54), mat="trim")
    c.add_box((0.035, 0.36, 0.042), (c.x_skew(xr, 0.69) - 0.010, 0.0, 0.69), mat="trim")
    for side in (1, -1):
        tx = c.x_skew(xr, 0.68) + 0.008
        ty = side * 0.69
        c.add_box((0.08, 0.16, 0.18), (tx, ty, 0.70), mat="light_brake")
        c.add_box((0.078, 0.155, 0.072), (tx, ty, 0.575), mat="light_indicator")
        c.add_box((0.076, 0.075, 0.058), (tx, ty - side * 0.04, 0.51), mat="light_reverse")


def _spec_hatch() -> SculptSpec:
    return SculptSpec(
        x_rear=-1.88,
        x_front=1.98,
        hw=0.94,
        bottom=0.22,
        belt=0.98,
        roof=1.60,
        cabin_hw=0.78,
        front_x=1.24,
        rear_x=-1.20,
        wheel_r=0.38,
        tyre_w=0.25,
        track=0.82,
        arch_r=0.44,
        arch_segs=8,
        arch_flare_style="heavy_trim",
        hw_curve=[
            (-1.88, 0.84),
            (-1.60, 0.93),
            (-1.20, 0.95),
            (1.24, 0.95),
            (1.66, 0.92),
            (1.98, 0.83),
        ],
        z_top_curve=[
            (-1.88, 0.92),
            (-1.72, 0.98),
            (0.68, 0.98),
            (1.24, 0.96),
            (1.70, 0.91),
            (1.98, 0.86),
        ],
        z_crown_curve=[
            (-1.88, 0.94),
            (-1.72, 1.00),
            (0.68, 1.00),
            (1.24, 0.99),
            (1.70, 0.94),
            (1.98, 0.89),
        ],
        z_bot_curve=[
            (-1.88, 0.26),
            (-1.55, 0.22),
            (1.60, 0.22),
            (1.98, 0.26),
        ],
        rocker_tuck=0.065,
        rocker_h=0.09,
        shoulder_drop=0.060,
        shoulder_tumble=0.080,
        front_lean=0.06,
        rear_lean=0.07,
        hood_end_x=0.68,
        ws_top_x=0.22,
        roof_rear_x=-1.40,
        rear_deck_x=-1.80,
        roof_crown=0.062,
        roof_front_chamfer=0.12,
        roof_rear_chamfer=0.14,
        roof_side_chamfer=0.09,
        side_window_style="hatch",
        b_pillar_x=-0.38,
        door_x0=-0.34,
        door_x1=0.58,
        door_has_frame=True,
        seat_x=0.10,
        seat_z=0.51,
        sw_x=0.50,
        sw_z=0.90,
        sign_x=-0.36,
        sign_scale=0.92,
        front_plate_z=0.34,
        rear_plate_z=0.54,
        build_fascia=_fascia_hatch,
        build_rear=_rear_hatch,
    )


# ======================================================================
# 4. THAMES ROADSTER — roadster
# ======================================================================
def _fascia_roadster(c: SculptedCab):
    s = c.s
    xf = s.x_front
    c.add_wrap_bumper(is_front=True, z_center=0.32, height=0.125, protrude=0.082, wrap_len=0.36, over_riders=True)

    # Full-width recessed dark muscle front fascia housing quad square headlamps + chrome surround grille!
    gx = c.x_skew(xf, 0.60)
    c.add_box((0.06, 1.58, 0.21), (gx - 0.005, 0.0, 0.60), mat="trim")
    c.add_box((0.04, 0.72, 0.17), (gx + 0.015, 0.0, 0.60), mat="chrome")
    c.add_box((0.045, 0.66, 0.13), (gx + 0.022, 0.0, 0.60), mat="trim")
    c.add_box((0.025, 0.64, 0.020), (gx + 0.040, 0.0, 0.60), mat="chrome")

    for side in (1, -1):
        # Twin pairs of chunky glowing quad headlamps tucked cleanly inside the recessed mask
        for qy in (0.48, 0.66):
            c.add_box((0.05, 0.150, 0.135), (gx + 0.024, side * qy, 0.60), mat="light_head")
        # Sleek lower amber indicators tucked under bumper
        c.add_box((0.048, 0.17, 0.048), (c.x_skew(xf, 0.24) + 0.045, side * 0.56, 0.24), mat="light_indicator")


def _rear_roadster(c: SculptedCab):
    s = c.s
    xr = s.x_rear
    c.add_wrap_bumper(is_front=False, z_center=0.32, height=0.13, protrude=0.082, wrap_len=0.36, mat="trim")
    c.add_box((0.025, 0.50, 0.13), (c.x_skew(xr, 0.49) - 0.004, 0.0, 0.49), mat="trim")
    # Classic wide horizontal muscle tail-lamp bezels + twin chrome exhaust tips
    tx = c.x_skew(xr, 0.69) + 0.005
    for side in (1, -1):
        ty = side * 0.62
        c.add_box((0.06, 0.44, 0.145), (tx, ty, 0.69), mat="trim")
        c.add_box((0.065, 0.26, 0.110), (tx - 0.010, ty + side * 0.05, 0.69), mat="light_brake")
        c.add_box((0.065, 0.11, 0.110), (tx - 0.010, ty - side * 0.12, 0.69), mat="light_reverse")
        c.add_box((0.065, 0.07, 0.045), (tx - 0.010, ty + side * 0.14, 0.65), mat="light_indicator")
        c.add_cyl(0.036, 0.14, 8, (xr - 0.04, side * 0.54, 0.22), mat="chrome", axis="X")


def _extras_roadster(c: SculptedCab):
    # Sculpted tapered forward-facing muscle bonnet power scoop!
    s = c.s
    sc_rings = [
        [Vector((0.88, -0.27, 0.94)), Vector((0.88, 0.27, 0.94)), Vector((0.88, 0.21, 0.98)), Vector((0.88, -0.21, 0.98))],
        [Vector((1.46, -0.25, 0.91)), Vector((1.46, 0.25, 0.91)), Vector((1.46, 0.19, 1.02)), Vector((1.46, -0.19, 1.02))],
    ]
    c.add(_loft_rings(sc_rings, cap_start=True, cap_end=True), "paint")
    c.add_box((0.04, 0.35, 0.072), (1.465, 0.0, 0.975), mat="trim")


def _spec_roadster() -> SculptSpec:
    return SculptSpec(
        x_rear=-2.18,
        x_front=2.22,
        hw=0.98,
        bottom=0.20,
        belt=0.93,
        roof=1.41,
        cabin_hw=0.77,
        front_x=1.42,
        rear_x=-1.36,
        wheel_r=0.38,
        tyre_w=0.26,
        track=0.85,
        arch_r=0.44,
        arch_segs=8,
        arch_flare_style="flush",
        hw_curve=[
            (-2.18, 0.87),
            (-1.82, 0.96),
            (-1.36, 1.00),
            (-0.45, 0.95),
            (0.65, 0.95),
            (1.42, 0.98),
            (1.90, 0.93),
            (2.22, 0.85),
        ],
        z_top_curve=[
            (-2.18, 0.89),
            (-1.58, 0.96),
            (-1.26, 0.96),
            (-0.55, 0.94),
            (0.64, 0.94),
            (1.42, 0.92),
            (1.92, 0.88),
            (2.22, 0.82),
        ],
        z_crown_curve=[
            (-2.18, 0.91),
            (-1.58, 0.98),
            (-1.26, 0.98),
            (-0.55, 0.96),
            (0.64, 0.97),
            (1.42, 0.96),
            (1.92, 0.92),
            (2.22, 0.85),
        ],
        z_bot_curve=[
            (-2.18, 0.25),
            (-1.80, 0.20),
            (1.80, 0.20),
            (2.22, 0.25),
        ],
        rocker_tuck=0.070,
        rocker_h=0.085,
        shoulder_drop=0.060,
        shoulder_tumble=0.085,
        front_lean=0.08,
        rear_lean=0.07,
        hood_end_x=0.64,
        ws_top_x=0.12,
        roof_rear_x=-0.82,
        rear_deck_x=-1.58,
        roof_crown=0.058,
        roof_front_chamfer=0.12,
        roof_rear_chamfer=0.18,
        roof_side_chamfer=0.095,
        side_window_style="fastback",
        b_pillar_x=-0.46,
        dark_b_pillar=True,
        door_x0=-0.42,
        door_x1=0.56,
        door_has_frame=True,
        seat_x=0.00,
        seat_z=0.45,
        sw_x=0.38,
        sw_z=0.83,
        sign_x=-0.34,
        sign_scale=0.88,
        front_plate_z=0.31,
        rear_plate_z=0.48,
        build_fascia=_fascia_roadster,
        build_rear=_rear_roadster,
        build_extras=_extras_roadster,
    )


# ======================================================================
# 5. STRAND CRUISER — cruiser
# ======================================================================
def _fascia_cruiser(c: SculptedCab):
    s = c.s
    xf = s.x_front
    c.add_wrap_bumper(is_front=True, z_center=0.33, height=0.145, protrude=0.082, wrap_len=0.38, mat="trim")

    # Classic 80s boxy wide chrome-bezelled 4-slat horizontal grille
    gx = c.x_skew(xf, 0.66) + 0.008
    c.add_box((0.048, 0.86, 0.27), (gx, 0.0, 0.66), mat="chrome")
    c.add_box((0.052, 0.78, 0.22), (gx + 0.010, 0.0, 0.66), mat="trim")
    for rz in (0.59, 0.635, 0.68, 0.725):
        c.add_box((0.022, 0.74, 0.016), (gx + 0.032, 0.0, rz), mat="chrome")

    for side in (1, -1):
        # Chunky rectangular glowing headlamps in silver bezels + amber lower turn lamps
        hy = side * 0.66
        hx = c.x_skew(xf, 0.69) + 0.002
        c.add_box((0.052, 0.30, 0.195), (hx, hy, 0.69), mat="chrome")
        c.add_box((0.056, 0.25, 0.145), (hx + 0.014, hy, 0.69), mat="light_head")
        c.add_box((0.048, 0.18, 0.058), (c.x_skew(xf, 0.52) + 0.008, hy, 0.52), mat="light_indicator")


def _rear_cruiser(c: SculptedCab):
    s = c.s
    xr = s.x_rear
    c.add_wrap_bumper(is_front=False, z_center=0.33, height=0.15, protrude=0.080, wrap_len=0.38, mat="trim")
    c.add_box((0.025, 0.52, 0.14), (c.x_skew(xr, 0.56) - 0.004, 0.0, 0.56), mat="trim")
    # Wide rectangular 80s multi-zone tail-lamps (red upper + amber/red lower!)
    tx = c.x_skew(xr, 0.66) + 0.006
    for side in (1, -1):
        ty = side * 0.66
        c.add_box((0.065, 0.42, 0.195), (tx, ty, 0.66), mat="trim")
        c.add_box((0.070, 0.38, 0.092), (tx - 0.010, ty, 0.705), mat="light_brake")
        c.add_box((0.070, 0.20, 0.072), (tx - 0.010, ty + side * 0.09, 0.61), mat="light_indicator")
        c.add_box((0.070, 0.14, 0.072), (tx - 0.010, ty - side * 0.10, 0.61), mat="light_reverse")


def _spec_cruiser() -> SculptSpec:
    return SculptSpec(
        x_rear=-2.26,
        x_front=2.24,
        hw=0.96,
        bottom=0.22,
        belt=1.02,
        roof=1.62,
        cabin_hw=0.79,
        front_x=1.46,
        rear_x=-1.36,
        wheel_r=0.39,
        tyre_w=0.25,
        track=0.83,
        arch_r=0.45,
        arch_segs=8,
        arch_flare_style="flush",
        hw_curve=[
            (-2.26, 0.87),
            (-1.98, 0.94),
            (-1.40, 0.96),
            (1.48, 0.96),
            (1.98, 0.93),
            (2.24, 0.86),
        ],
        z_top_curve=[
            (-2.26, 0.95),
            (-1.70, 1.00),
            (-1.42, 1.02),
            (0.76, 1.02),
            (1.48, 0.98),
            (2.02, 0.95),
            (2.24, 0.92),
        ],
        z_crown_curve=[
            (-2.26, 0.97),
            (-1.70, 1.02),
            (-1.42, 1.04),
            (0.76, 1.05),
            (1.48, 1.02),
            (2.02, 0.98),
            (2.24, 0.95),
        ],
        z_bot_curve=[
            (-2.26, 0.26),
            (-1.86, 0.22),
            (1.86, 0.22),
            (2.24, 0.26),
        ],
        rocker_tuck=0.065,
        rocker_h=0.085,
        shoulder_drop=0.062,
        shoulder_tumble=0.080,
        front_lean=0.045,
        rear_lean=0.040,
        hood_end_x=0.76,
        ws_top_x=0.28,
        roof_rear_x=-1.04,
        rear_deck_x=-1.46,
        roof_crown=0.062,
        roof_front_chamfer=0.12,
        roof_rear_chamfer=0.14,
        roof_side_chamfer=0.09,
        side_window_style="sedan",
        b_pillar_x=-0.26,
        door_x0=-0.88,
        door_x1=-0.28,
        door_has_frame=True,
        seat_x=0.12,
        seat_z=0.52,
        sw_x=0.52,
        sw_z=0.92,
        sign_x=-0.34,
        sign_scale=0.92,
        front_plate_z=0.33,
        rear_plate_z=0.56,
        build_fascia=_fascia_cruiser,
        build_rear=_rear_cruiser,
    )


# ======================================================================
# 6. CHELSEA CABRIO — cabrio
# ======================================================================
def _fascia_cabrio(c: SculptedCab):
    s = c.s
    xf = s.x_front
    c.add_wrap_bumper(is_front=True, z_center=0.32, height=0.13, protrude=0.082, wrap_len=0.36, mat="trim", over_riders=True)

    # Sporty trapezoidal dark-slatted front grille in crisp silver bezel
    gx = c.x_skew(xf, 0.56) + 0.008
    def _trap_ring(x, inset=0.0):
        wb = 0.44 - inset
        wt = 0.37 - inset
        zb = 0.45 + inset
        zt = 0.67 - inset
        return [
            Vector((x, -wb, zb)),
            Vector((x, wb, zb)),
            Vector((x, wt, zt)),
            Vector((x, -wt, zt)),
        ]
    c.add(_loft_rings([_trap_ring(gx - 0.025), _trap_ring(gx + 0.024)], cap_start=True, cap_end=True), "chrome")
    c.add(_loft_rings([_trap_ring(gx + 0.002, 0.028), _trap_ring(gx + 0.032, 0.028)], cap_start=True, cap_end=True), "trim")
    for rz in (0.50, 0.545, 0.59, 0.63):
        c.add_box((0.022, 0.68, 0.014), (gx + 0.036, 0.0, rz), mat="chrome")

    for side in (1, -1):
        # Sculpted wraparound glowing headlamps hugging the nose & front corner (matching cabrio.png!)
        c.add_wrap_headlamp(
            side=side,
            y_in=0.47,
            y_corner=0.75,
            x_wrap=xf - 0.10,
            z_bot_in=0.562,
            z_top_in=0.668,
            z_bot_out=0.556,
            z_top_out=0.682,
            bezel_pad=0.015,
            protrude=0.024,
        )
        # Crisp flat amber indicator sitting cleanly under the headlamp on the flat nose face
        c.add_box((0.044, 0.17, 0.050), (c.x_skew(xf, 0.47) + 0.008, side * 0.61, 0.47), mat="light_indicator")


def _rear_cabrio(c: SculptedCab):
    s = c.s
    xr = s.x_rear
    c.add_wrap_bumper(is_front=False, z_center=0.32, height=0.14, protrude=0.078, wrap_len=0.36, mat="trim")
    c.add_box((0.025, 0.50, 0.13), (c.x_skew(xr, 0.52) - 0.004, 0.0, 0.52), mat="trim")
    tx = c.x_skew(xr, 0.67) + 0.006
    for side in (1, -1):
        ty = side * 0.64
        c.add_box((0.065, 0.36, 0.145), (tx, ty, 0.67), mat="trim")
        c.add_box((0.070, 0.22, 0.065), (tx - 0.010, ty + side * 0.05, 0.70), mat="light_brake")
        c.add_box((0.070, 0.22, 0.052), (tx - 0.010, ty + side * 0.05, 0.635), mat="light_indicator")
        c.add_box((0.070, 0.10, 0.112), (tx - 0.010, ty - side * 0.10, 0.67), mat="light_reverse")
        # Twin rectangular chrome exhaust tips tucked cleanly under rear bumper
        c.add_box((0.12, 0.095, 0.058), (xr - 0.03, side * 0.52, 0.22), mat="chrome")


def _spec_cabrio() -> SculptSpec:
    return SculptSpec(
        x_rear=-2.14,
        x_front=2.22,
        hw=0.96,
        bottom=0.21,
        belt=0.95,
        roof=1.46,
        cabin_hw=0.79,
        front_x=1.42,
        rear_x=-1.34,
        wheel_r=0.38,
        tyre_w=0.26,
        track=0.84,
        arch_r=0.44,
        arch_segs=8,
        arch_flare_style="flush",
        hw_curve=[
            (-2.14, 0.85),
            (-1.80, 0.94),
            (-1.34, 0.97),
            (0.0, 0.95),
            (1.42, 0.97),
            (1.90, 0.92),
            (2.10, 0.87),
            (2.22, 0.77),
        ],
        z_top_curve=[
            (-2.14, 0.90),
            (-1.50, 0.96),
            (0.68, 0.95),
            (1.42, 0.92),
            (1.92, 0.86),
            (2.22, 0.80),
        ],
        z_crown_curve=[
            (-2.14, 0.92),
            (-1.50, 0.98),
            (0.68, 0.98),
            (1.42, 0.96),
            (1.92, 0.90),
            (2.22, 0.83),
        ],
        z_bot_curve=[
            (-2.14, 0.25),
            (-1.76, 0.21),
            (1.80, 0.21),
            (2.22, 0.25),
        ],
        rocker_tuck=0.070,
        rocker_h=0.085,
        shoulder_drop=0.060,
        shoulder_tumble=0.082,
        front_lean=0.075,
        rear_lean=0.055,
        hood_end_x=0.68,
        ws_top_x=0.14,
        roof_rear_x=-1.10,
        rear_deck_x=-1.34,
        glass_top_z=1.40,
        open_top=True,
        door_x0=-0.46,
        door_x1=0.54,
        door_has_frame=False,
        seat_x=0.04,
        seat_z=0.515,
        sw_x=0.44,
        sw_z=0.87,
        sign_x=-1.16,
        sign_z_override=1.472,
        sign_scale=0.88,
        front_plate_z=0.32,
        rear_plate_z=0.52,
        build_fascia=_fascia_cabrio,
        build_rear=_rear_cabrio,
    )


# ======================================================================
# 7. MAYFAIR STRETCH — limo
# ======================================================================
def _fascia_limo(c: SculptedCab):
    s = c.s
    xf = s.x_front
    # Stately warm champagne/gold wraparound luxury bumper + twin over-riders!
    c.add_wrap_bumper(is_front=True, z_center=0.33, height=0.145, protrude=0.090, wrap_len=0.40, mat="gold_trim", over_riders=True)

    # Monumental Rolls-style pediment-topped Pantheon vertical-slat radiator grille!
    gx = c.x_skew(xf, 0.72) + 0.015
    gw = 0.56
    z0, z1, z_peak = 0.44, 0.94, 1.03
    def _pantheon_ring(x, inset=0.0):
        hw = gw * 0.5 + 0.045 - inset
        return [
            Vector((x, -hw, z0 + inset)),
            Vector((x, hw, z0 + inset)),
            Vector((x, hw, z1 - inset * 0.5)),
            Vector((x, 0.0, z_peak - inset)),
            Vector((x, -hw, z1 - inset * 0.5)),
        ]
    c.add(_loft_rings([_pantheon_ring(gx - 0.03), _pantheon_ring(gx + 0.042)], cap_start=True, cap_end=True), "gold_trim")
    c.add(_loft_rings([_pantheon_ring(gx + 0.010, 0.044), _pantheon_ring(gx + 0.050, 0.044)], cap_start=True, cap_end=True), "trim")
    # 9 fine stately vertical champagne/chrome slats
    for k in range(-4, 5):
        by = k * 0.058
        bh = (z1 - z0 - 0.06) + max(0.0, (1.0 - abs(k) / 4.5) * 0.045)
        c.add_box((0.022, 0.016, bh), (gx + 0.056, by, z0 + 0.042 + bh * 0.5), mat="gold_trim")

    # Iconic miniature sculpted hood ornament standing atop the pediment peak!
    c.add_box((0.032, 0.038, 0.042), (gx + 0.015, 0.0, z_peak + 0.018), mat="gold_trim")
    c.add_box((0.048, 0.024, 0.068), (gx + 0.012, 0.0, z_peak + 0.068), mat="gold_trim", rot=("Y", 0.22))

    # Wide horizontal luxury quad-lamp clusters in champagne/silver housings + sleek lower amber indicators
    for side in (1, -1):
        hy = side * 0.65
        hx = c.x_skew(xf, 0.72) + 0.005
        c.add_box((0.06, 0.36, 0.20), (hx, hy, 0.72), mat="gold_trim")
        c.add_box((0.064, 0.32, 0.16), (hx + 0.010, hy, 0.72), mat="trim")
        for dy in (-0.075, 0.075):
            c.add_box((0.055, 0.135, 0.135), (hx + 0.022, hy + dy, 0.72), mat="light_head")
        c.add_box((0.048, 0.20, 0.052), (c.x_skew(xf, 0.54) + 0.010, hy, 0.54), mat="light_indicator")


def _rear_limo(c: SculptedCab):
    s = c.s
    xr = s.x_rear
    c.add_wrap_bumper(is_front=False, z_center=0.33, height=0.145, protrude=0.088, wrap_len=0.40, mat="gold_trim", over_riders=True)
    c.add_box((0.025, 0.54, 0.145), (c.x_skew(xr, 0.55) - 0.004, 0.0, 0.55), mat="trim")
    c.add_box((0.038, 0.42, 0.044), (c.x_skew(xr, 0.70) - 0.012, 0.0, 0.70), mat="gold_trim")
    # Tall formal vertical corner tail-lamps
    tx = c.x_skew(xr, 0.69) + 0.008
    for side in (1, -1):
        ty = side * 0.76
        c.add_box((0.085, 0.165, 0.21), (tx, ty, 0.71), mat="light_brake")
        c.add_box((0.082, 0.160, 0.078), (tx, ty, 0.57), mat="light_indicator")
        c.add_box((0.080, 0.080, 0.058), (tx, ty - side * 0.04, 0.50), mat="light_reverse")


def _spec_limo() -> SculptSpec:
    return SculptSpec(
        x_rear=-2.86,
        x_front=2.86,
        hw=0.98,
        bottom=0.23,
        belt=1.06,
        roof=1.68,
        cabin_hw=0.82,
        front_x=1.98,
        rear_x=-1.90,
        wheel_r=0.39,
        tyre_w=0.25,
        track=0.84,
        arch_r=0.45,
        arch_segs=8,
        arch_flare_style="flush",
        is_limo=True,
        hw_curve=[
            (-2.86, 0.89),
            (-2.50, 0.96),
            (-1.90, 0.98),
            (1.98, 0.98),
            (2.54, 0.96),
            (2.86, 0.89),
        ],
        z_top_curve=[
            (-2.86, 0.96),
            (-2.22, 1.03),
            (-1.92, 1.06),
            (1.24, 1.06),
            (2.04, 1.02),
            (2.60, 0.98),
            (2.86, 0.95),
        ],
        z_crown_curve=[
            (-2.86, 0.98),
            (-2.22, 1.05),
            (-1.92, 1.08),
            (1.24, 1.09),
            (2.04, 1.06),
            (2.60, 1.02),
            (2.86, 0.98),
        ],
        z_bot_curve=[
            (-2.86, 0.27),
            (-2.40, 0.23),
            (2.40, 0.23),
            (2.86, 0.27),
        ],
        rocker_tuck=0.065,
        rocker_h=0.088,
        shoulder_drop=0.062,
        shoulder_tumble=0.078,
        front_lean=0.035,
        rear_lean=0.030,
        hood_end_x=1.24,
        ws_top_x=0.78,
        roof_rear_x=-1.80,
        rear_deck_x=-2.14,
        roof_crown=0.065,
        roof_front_chamfer=0.14,
        roof_rear_chamfer=0.16,
        roof_side_chamfer=0.095,
        side_window_style="sedan",
        b_pillar_x=0.22,
        c_pillar_x=-1.10,
        door_x0=-1.06,
        door_x1=0.18,
        door_has_frame=True,
        seat_x=0.58,
        seat_z=0.54,
        sw_x=0.98,
        sw_z=0.95,
        sign_x=-0.10,
        sign_scale=0.96,
        front_plate_z=0.33,
        rear_plate_z=0.55,
        bumper_mat="gold_trim",
        build_fascia=_fascia_limo,
        build_rear=_rear_limo,
    )


# ======================================================================
# 8. BIG TEX — pickup
# ======================================================================
def _fascia_pickup(c: SculptedCab):
    s = c.s
    xf = s.x_front
    # Heavy lifted matte-dark off-road truck bumper + prominent silver trapezoidal skid plate!
    c.add_wrap_bumper(is_front=True, z_center=0.45, height=0.175, protrude=0.075, wrap_len=0.36, mat="trim")
    sk_x = c.x_skew(xf, 0.36)
    c.add_box((0.18, 0.88, 0.055), (sk_x + 0.02, 0.0, 0.34), mat="chrome", rot=("Y", -0.45))

    # Chunky 7-slot vertical-slat truck grille in bold chrome frame with proud 3D vertical ribs
    gx = c.x_skew(xf, 0.80) + 0.006
    c.add_box((0.055, 0.94, 0.34), (gx, 0.0, 0.80), mat="chrome")
    c.add_box((0.045, 0.86, 0.28), (gx + 0.008, 0.0, 0.80), mat="trim")
    for k in range(-3, 4):
        c.add_box((0.038, 0.030, 0.26), (gx + 0.030, k * 0.11, 0.80), mat="chrome")

    # Chunky angled A-frame bullbar tightly hugging front bumper (kept <= 0.125m past paint X!)
    bb_bot_x = c.x_skew(xf, 0.45) + 0.095
    bb_top_x = c.x_skew(xf, 0.74) + 0.088
    for side in (1, -1):
        c.add_beam((bb_bot_x, side * 0.46, 0.39), (bb_top_x, side * 0.35, 0.76), 0.062, 0.062, mat="trim")
        # Wide square glowing truck headlamps + lower amber indicators
        hy = side * 0.69
        hx = c.x_skew(xf, 0.82) + 0.002
        c.add_box((0.055, 0.28, 0.19), (hx, hy, 0.83), mat="chrome")
        c.add_box((0.060, 0.24, 0.15), (hx + 0.012, hy, 0.83), mat="light_head")
        c.add_box((0.050, 0.20, 0.062), (c.x_skew(xf, 0.66) + 0.008, hy, 0.66), mat="light_indicator")
    # Horizontal bullbar crossbars
    c.add_box((0.060, 0.76, 0.060), (bb_top_x, 0.0, 0.75), mat="trim")
    c.add_box((0.056, 0.86, 0.055), ((bb_bot_x + bb_top_x) * 0.5, 0.0, 0.56), mat="trim")


def _rear_pickup(c: SculptedCab):
    s = c.s
    xr = s.x_rear
    c.add_wrap_bumper(is_front=False, z_center=0.45, height=0.175, protrude=0.075, wrap_len=0.36, mat="trim")
    c.add_box((0.025, 0.52, 0.14), (c.x_skew(xr, 0.68) - 0.004, 0.0, 0.68), mat="trim")
    # Chunky black tailgate latch handle near top of tailgate
    c.add_box((0.042, 0.26, 0.060), (c.x_skew(xr, 1.00) - 0.012, 0.0, 1.00), mat="trim")
    # Tall chunky vertical pickup corner tail-lamps
    tx = c.x_skew(xr, 0.84) + 0.010
    for side in (1, -1):
        ty = side * 0.78
        c.add_box((0.095, 0.17, 0.24), (tx, ty, 0.86), mat="light_brake")
        c.add_box((0.090, 0.165, 0.088), (tx, ty, 0.70), mat="light_indicator")
        c.add_box((0.088, 0.085, 0.065), (tx, ty - side * 0.04, 0.63), mat="light_reverse")


def _extras_pickup(c: SculptedCab):
    """Chunky matte-dark sports bed rollbar with diagonal rear braces & 4 glowing square floodlights!"""
    s = c.s
    bx = s.bed_x0 if s.bed_x0 is not None else -0.82
    hoop_x = bx - 0.08
    rail_z = s.belt - 0.02
    hoop_top = s.roof - 0.045
    bot_y = s.cabin_hw * 0.96
    top_y = s.cabin_hw * 0.76
    for side in (1, -1):
        # Main vertical/slightly angled rollbar uprights
        c.add_beam((hoop_x, side * bot_y, rail_z), (hoop_x - 0.04, side * top_y, hoop_top), 0.082, 0.082, mat="trim")
        # Diagonal rear sports braces anchoring down into the pickup bed side walls
        c.add_beam((hoop_x - 0.04, side * (top_y - 0.02), hoop_top - 0.06), (bx - 0.86, side * bot_y, rail_z), 0.072, 0.072, mat="trim")
    # Top crossbar + 4 chunky square glowing rally floodlights (kept <= roof + 0.06 for meshAudit!)
    c.add_box((0.085, top_y * 2.08, 0.075), (hoop_x - 0.04, 0.0, hoop_top), mat="trim")
    for ly in (-0.42, -0.14, 0.14, 0.42):
        c.add_box((0.085, 0.16, 0.11), (hoop_x - 0.04, ly, hoop_top + 0.048), mat="trim")
        c.add_box((0.025, 0.125, 0.082), (hoop_x + 0.008, ly, hoop_top + 0.048), mat="light_head")


def _spec_pickup() -> SculptSpec:
    return SculptSpec(
        x_rear=-2.44,
        x_front=2.38,
        hw=0.98,
        bottom=0.34,
        belt=1.16,
        roof=1.84,
        cabin_hw=0.82,
        front_x=1.56,
        rear_x=-1.44,
        wheel_r=0.44,
        tyre_w=0.28,
        track=0.85,
        arch_r=0.51,
        arch_segs=8,
        arch_flare_style="heavy_trim",
        is_pickup=True,
        bed_x0=-0.82,
        bed_floor_z=0.78,
        hw_curve=[
            (-2.44, 0.90),
            (-2.12, 0.97),
            (-1.44, 0.98),
            (1.56, 0.98),
            (2.08, 0.96),
            (2.38, 0.88),
        ],
        z_top_curve=[
            (-2.44, 1.13),
            (-0.82, 1.16),
            (0.88, 1.16),
            (1.60, 1.13),
            (2.14, 1.09),
            (2.38, 1.05),
        ],
        z_crown_curve=[
            (-2.44, 1.14),
            (-0.82, 1.17),
            (0.88, 1.19),
            (1.60, 1.17),
            (2.14, 1.13),
            (2.38, 1.08),
        ],
        z_bot_curve=[
            (-2.44, 0.39),
            (-2.00, 0.34),
            (2.00, 0.34),
            (2.38, 0.39),
        ],
        rocker_tuck=0.070,
        rocker_h=0.095,
        shoulder_drop=0.062,
        shoulder_tumble=0.080,
        front_lean=0.045,
        rear_lean=0.030,
        hood_end_x=0.88,
        ws_top_x=0.44,
        roof_rear_x=-0.76,
        rear_deck_x=-0.82,
        roof_crown=0.065,
        roof_front_chamfer=0.12,
        roof_rear_chamfer=0.10,
        roof_side_chamfer=0.09,
        side_window_style="sedan",
        b_pillar_x=-0.10,
        door_x0=-0.74,
        door_x1=-0.14,
        door_has_frame=True,
        seat_x=0.22,
        seat_z=0.68,
        sw_x=0.60,
        sw_z=1.08,
        sign_x=-0.02,
        sign_scale=0.96,
        front_plate_z=0.45,
        rear_plate_z=0.68,
        build_fascia=_fascia_pickup,
        build_rear=_rear_pickup,
        build_extras=_extras_pickup,
    )


# ======================================================================
# 9. DAWN FLOAT — float
# ======================================================================
def _fascia_float(c: SculptedCab):
    s = c.s
    xf = s.x_front
    c.add_wrap_bumper(is_front=True, z_center=0.33, height=0.14, protrude=0.082, wrap_len=0.34, mat="trim", over_riders=True)

    # Signature smooth horizontal CREAM front nose stripe (no radiator grille — electric milk float!)
    nx = c.x_skew(xf, 0.72) + 0.008
    nw = c.y_outer(xf, 0.72) * 1.94
    c.add_box((0.032, nw, 0.175), (nx, 0.0, 0.72), mat="cream")

    # Twin friendly chunky glowing octagonal round headlamps + compact amber turn signals below
    for side in (1, -1):
        hy = side * 0.64
        hx = c.x_skew(xf, 0.72) + 0.004
        c.add_cyl(0.145, 0.065, 8, (hx, hy, 0.72), mat="trim", axis="X")
        c.add_cyl(0.128, 0.072, 8, (hx + 0.012, hy, 0.72), mat="chrome", axis="X")
        c.add_cyl(0.110, 0.076, 8, (hx + 0.020, hy, 0.72), mat="light_head", axis="X")
        c.add_box((0.048, 0.135, 0.058), (c.x_skew(xf, 0.51) + 0.010, hy, 0.51), mat="light_indicator")


def _rear_float(c: SculptedCab):
    s = c.s
    xr = s.x_rear
    c.add_wrap_bumper(is_front=False, z_center=0.33, height=0.145, protrude=0.078, wrap_len=0.34, mat="trim")
    c.add_box((0.025, 0.50, 0.14), (c.x_skew(xr, 0.56) - 0.004, 0.0, 0.56), mat="trim")
    tx = c.x_skew(xr, 0.74) + 0.008
    for side in (1, -1):
        ty = side * 0.74
        c.add_box((0.085, 0.15, 0.19), (tx, ty, 0.76), mat="light_brake")
        c.add_box((0.082, 0.145, 0.072), (tx, ty, 0.625), mat="light_indicator")
        c.add_box((0.080, 0.075, 0.058), (tx, ty - side * 0.035, 0.56), mat="light_reverse")


def _extras_float(c: SculptedCab):
    """Cream wooden slatted cargo bed side rails + 6 color-coded dairy crates packed with milk bottles!"""
    s = c.s
    bx0 = s.bed_x0 if s.bed_x0 is not None else -0.34
    x_tail = s.x_rear + 0.09
    rail_y = s.hw - 0.085
    rail_len = bx0 - x_tail - 0.08
    rail_cx = (x_tail + bx0) * 0.5

    # Cream wooden bed side slat rails + vertical stanchion posts (matching float.png!)
    for side in (1, -1):
        for rz in (s.belt + 0.07, s.belt + 0.175):
            c.add_segmented_box(x_tail + 0.04, bx0 - 0.04, side * rail_y, rz, 0.048, 0.046, mat="cream", max_seg=0.80)
        for px in (x_tail + 0.08, rail_cx - 0.36, rail_cx + 0.36, bx0 - 0.08):
            c.add_box((0.056, 0.056, 0.23), (px, side * rail_y, s.belt + 0.10), mat="cream")
    # Rear low wooden rail across top of tailgate
    c.add_box((0.048, rail_y * 2.02, 0.046), (x_tail + 0.05, 0.0, s.belt + 0.07), mat="cream")

    # 6 color-coded dairy crates (2 wide x 3 long: blue front, red middle, cream rear) + milk bottles!
    crate_xs = [bx0 - 0.34, bx0 - 0.94, bx0 - 1.54]
    crate_mats = ["crate", "crate_red", "cream"]
    crate_ys = (-0.34, 0.34)
    z_floor = s.bed_floor_z + 0.03
    for row_i, cx in enumerate(crate_xs):
        cmat = crate_mats[row_i]
        for cy in crate_ys:
            # Chunky dairy crate outer walls (4 sides + base)
            c.add_box((0.52, 0.56, 0.26), (cx, cy, z_floor + 0.13), mat=cmat)
            # 6 crisp low-poly white milk bottles protruding above each crate rim!
            for bx_off in (-0.14, 0.0, 0.14):
                for by_off in (-0.13, 0.13):
                    c.add_cyl(0.052, 0.15, 5, (cx + bx_off, cy + by_off, z_floor + 0.275), mat="bottle", axis="Z")
                    c.add_box((0.055, 0.055, 0.042), (cx + bx_off, cy + by_off, z_floor + 0.365), mat=cmat if cmat != "cream" else "chrome")


def _spec_float() -> SculptSpec:
    return SculptSpec(
        x_rear=-2.26,
        x_front=2.08,
        hw=0.94,
        bottom=0.24,
        belt=1.02,
        roof=1.78,
        cabin_hw=0.80,
        front_x=1.28,
        rear_x=-1.32,
        wheel_r=0.37,
        tyre_w=0.24,
        track=0.80,
        arch_r=0.43,
        arch_segs=8,
        arch_flare_style="flush",
        is_pickup=True,
        bed_x0=-0.34,
        bed_floor_z=0.78,
        roof_mat="cream",
        hw_curve=[
            (-2.26, 0.88),
            (-1.96, 0.94),
            (-1.32, 0.94),
            (1.28, 0.94),
            (1.80, 0.92),
            (2.08, 0.86),
        ],
        z_top_curve=[
            (-2.26, 1.00),
            (-0.34, 1.02),
            (1.06, 1.02),
            (1.66, 0.97),
            (2.08, 0.93),
        ],
        z_crown_curve=[
            (-2.26, 1.01),
            (-0.34, 1.03),
            (1.06, 1.05),
            (1.66, 1.00),
            (2.08, 0.95),
        ],
        z_bot_curve=[
            (-2.26, 0.28),
            (-1.86, 0.24),
            (1.70, 0.24),
            (2.08, 0.28),
        ],
        rocker_tuck=0.065,
        rocker_h=0.085,
        shoulder_drop=0.058,
        shoulder_tumble=0.075,
        front_lean=0.04,
        rear_lean=0.025,
        hood_end_x=1.06,
        ws_top_x=0.74,
        roof_rear_x=-0.28,
        rear_deck_x=-0.34,
        roof_crown=0.078,
        roof_front_chamfer=0.14,
        roof_rear_chamfer=0.14,
        roof_side_chamfer=0.10,
        side_window_style="cab_only",
        b_pillar_x=0.10,
        door_x0=-0.22,
        door_x1=0.82,
        door_has_frame=True,
        seat_x=0.46,
        seat_z=0.58,
        sw_x=0.80,
        sw_z=0.98,
        sign_x=0.22,
        sign_scale=0.90,
        front_plate_z=0.33,
        rear_plate_z=0.56,
        build_fascia=_fascia_float,
        build_rear=_rear_float,
        build_extras=_extras_float,
    )


# ======================================================================
# 10. HYDE PARK CART — cart
# ======================================================================
def _fascia_cart(c: SculptedCab):
    s = c.s
    xf = s.x_front
    c.add_wrap_bumper(is_front=True, z_center=0.32, height=0.135, protrude=0.082, wrap_len=0.30, mat="trim", over_riders=True)

    # Compact cute 2-slat recessed front cart grille
    gx = c.x_skew(xf, 0.51) + 0.008
    c.add_box((0.045, 0.62, 0.14), (gx, 0.0, 0.51), mat="trim")
    c.add_box((0.020, 0.54, 0.018), (gx + 0.022, 0.0, 0.51), mat="chrome")

    # Wide-set sculpted wraparound glowing headlamps hugging the sloped cart nose
    for side in (1, -1):
        c.add_wrap_headlamp(
            side=side,
            y_in=0.43,
            y_corner=0.73,
            x_wrap=xf - 0.08,
            z_bot_in=0.50,
            z_top_in=0.598,
            z_bot_out=0.50,
            z_top_out=0.605,
            bezel_pad=0.014,
            protrude=0.022,
        )
        c.add_box((0.042, 0.12, 0.045), (c.x_skew(xf, 0.43) + 0.008, side * 0.56, 0.43), mat="light_indicator")


def _rear_cart(c: SculptedCab):
    s = c.s
    xr = s.x_rear
    c.add_wrap_bumper(is_front=False, z_center=0.32, height=0.135, protrude=0.075, wrap_len=0.30, mat="trim")
    c.add_box((0.025, 0.44, 0.12), (c.x_skew(xr, 0.52) - 0.004, 0.0, 0.52), mat="trim")
    tx = c.x_skew(xr, 0.64) + 0.008
    for side in (1, -1):
        ty = side * 0.68
        c.add_box((0.075, 0.145, 0.185), (tx, ty, 0.65), mat="light_brake")
        c.add_box((0.072, 0.140, 0.068), (tx, ty, 0.525), mat="light_indicator")
        c.add_box((0.070, 0.072, 0.054), (tx, ty - side * 0.035, 0.465), mat="light_reverse")


def _extras_cart(c: SculptedCab):
    """Cute yellow mid-body front seat pedestal box + tubular side grab armrests (matching cart.png!)."""
    s = c.s
    # Mid-body yellow seat plinth box under front seats (carries cute patch of checker stripe just like cart.png!)
    c.add_box((0.46, s.hw * 1.94, 0.28), (0.14, 0.0, s.bottom + 0.26), mat="paint")
    # Dark side armrests / tubular hip rails on front & rear rows
    for side in (1, -1):
        y_arm = side * (s.hw - 0.12)
        c.add_beam((0.30, y_arm, 0.72), (-0.06, y_arm, 0.72), 0.036, 0.036, mat="trim")
        c.add_beam((0.28, y_arm, 0.54), (0.28, y_arm, 0.72), 0.032, 0.032, mat="trim")
        c.add_beam((-0.06, y_arm, 0.54), (-0.06, y_arm, 0.72), 0.032, 0.032, mat="trim")
        # Rear row hip rails
        c.add_beam((-0.44, y_arm, 0.86), (-0.86, y_arm, 0.86), 0.036, 0.036, mat="trim")
        c.add_beam((-0.46, y_arm, 0.72), (-0.46, y_arm, 0.86), 0.032, 0.032, mat="trim")


def _spec_cart() -> SculptSpec:
    return SculptSpec(
        x_rear=-1.78,
        x_front=1.84,
        hw=0.88,
        bottom=0.22,
        belt=0.84,
        roof=1.78,
        cabin_hw=0.78,
        front_x=1.14,
        rear_x=-1.04,
        wheel_r=0.34,
        tyre_w=0.22,
        track=0.77,
        arch_r=0.40,
        arch_segs=8,
        arch_flare_style="flush",
        open_side_canopy=True,
        step_cut_belt_z=0.36,
        canopy_posts_mat="trim",
        hw_curve=[
            (-1.78, 0.80),
            (-1.46, 0.87),
            (-1.04, 0.88),
            (1.14, 0.88),
            (1.56, 0.86),
            (1.84, 0.79),
        ],
        z_top_curve=[
            (-1.78, 0.83),
            (-1.04, 0.86),
            (-0.60, 0.84),
            (0.76, 0.84),
            (1.22, 0.80),
            (1.62, 0.74),
            (1.84, 0.69),
        ],
        z_crown_curve=[
            (-1.78, 0.84),
            (-1.04, 0.87),
            (-0.60, 0.85),
            (0.76, 0.87),
            (1.22, 0.83),
            (1.62, 0.77),
            (1.84, 0.71),
        ],
        z_bot_curve=[
            (-1.78, 0.26),
            (-1.44, 0.22),
            (1.48, 0.22),
            (1.84, 0.26),
        ],
        rocker_tuck=0.055,
        rocker_h=0.075,
        shoulder_drop=0.055,
        shoulder_tumble=0.068,
        front_lean=0.065,
        rear_lean=0.035,
        hood_end_x=0.76,
        ws_top_x=0.48,
        roof_rear_x=-1.32,
        rear_deck_x=-1.38,
        roof_crown=0.068,
        roof_front_chamfer=0.14,
        roof_rear_chamfer=0.14,
        roof_side_chamfer=0.09,
        door_x0=0.0,
        door_x1=0.0,
        door_has_frame=False,
        seat_x=0.16,
        seat_z=0.58,
        sw_x=0.58,
        sw_z=0.96,
        sign_x=0.10,
        sign_scale=0.88,
        front_plate_z=0.32,
        rear_plate_z=0.52,
        build_fascia=_fascia_cart,
        build_rear=_rear_cart,
        build_extras=_extras_cart,
    )


# ======================================================================
# 11. CAMDEN VAN — icecream (classic stubby-nosed yellow panel transit van)
# ======================================================================
def _fascia_icecream(c: SculptedCab):
    s = c.s
    xf = s.x_front
    c.add_wrap_bumper(is_front=True, z_center=0.36, height=0.16, protrude=0.082, wrap_len=0.34, mat="trim", over_riders=True)

    # Sturdy wide horizontal-slat transit-van grille in clean silver/dark bezel
    gx = c.x_skew(xf, 0.72) + 0.008
    c.add_box((0.052, 0.94, 0.30), (gx, 0.0, 0.72), mat="chrome")
    c.add_box((0.056, 0.86, 0.24), (gx + 0.010, 0.0, 0.72), mat="trim")
    for rz in (0.64, 0.695, 0.75, 0.805):
        c.add_box((0.022, 0.82, 0.018), (gx + 0.032, 0.0, rz), mat="chrome")

    # Bold square-recessed octagonal glowing van headlamps + rectangular amber indicators below
    for side in (1, -1):
        hy = side * 0.72
        hx = c.x_skew(xf, 0.74) + 0.004
        c.add_box((0.056, 0.28, 0.24), (hx, hy, 0.74), mat="chrome")
        c.add_box((0.060, 0.24, 0.20), (hx + 0.008, hy, 0.74), mat="trim")
        c.add_cyl(0.098, 0.058, 8, (hx + 0.024, hy, 0.74), mat="light_head", axis="X")
        c.add_box((0.048, 0.16, 0.058), (c.x_skew(xf, 0.56) + 0.010, hy, 0.56), mat="light_indicator")


def _rear_icecream(c: SculptedCab):
    s = c.s
    xr = s.x_rear
    c.add_wrap_bumper(is_front=False, z_center=0.36, height=0.165, protrude=0.080, wrap_len=0.34, mat="trim")
    c.add_box((0.025, 0.54, 0.145), (c.x_skew(xr, 0.60) - 0.004, 0.0, 0.60), mat="trim")
    # Classic right-side rear barn-door pull latch + subtle vertical barn-door center seam
    c.add_box((0.042, 0.18, 0.052), (c.x_skew(xr, 1.00) - 0.010, -0.22, 1.00), mat="trim")
    c.add_box((0.022, 0.024, 0.68), (c.x_skew(xr, 0.82) - 0.004, 0.0, 0.82), mat="trim")
    # Tall vertical corner transit van tail-lamps
    tx = c.x_skew(xr, 0.80) + 0.008
    for side in (1, -1):
        ty = side * 0.82
        c.add_box((0.090, 0.16, 0.22), (tx, ty, 0.82), mat="light_brake")
        c.add_box((0.086, 0.155, 0.082), (tx, ty, 0.665), mat="light_indicator")
        c.add_box((0.084, 0.080, 0.062), (tx, ty - side * 0.04, 0.595), mat="light_reverse")


def _extras_icecream(c: SculptedCab):
    """Subtle side sliding-door guide track and cargo pull handle cleanly clear of the checker livery."""
    s = c.s
    for side in (1, -1):
        y_side = side * (s.hw - 0.016)
        # Sleek dark sliding-door runner rail tucked cleanly at the upper shoulder crease above the checker band
        c.add_segmented_box(-1.26, 0.16, y_side, 1.125, 0.024, 0.026, mat="trim", max_seg=0.75)
        # Cargo sliding-door pull handle cleanly below the checker stripe
        c.add_box((0.15, 0.044, 0.040), (0.04, side * (s.hw + 0.004), 0.84), mat="trim")


def _spec_icecream() -> SculptSpec:
    return SculptSpec(
        x_rear=-2.38,
        x_front=2.18,
        hw=1.02,
        bottom=0.25,
        belt=1.16,
        roof=2.065,
        cabin_hw=0.92,
        front_x=1.44,
        rear_x=-1.36,
        wheel_r=0.40,
        tyre_w=0.26,
        track=0.89,
        arch_r=0.46,
        arch_segs=8,
        arch_flare_style="flush",
        is_van=True,
        van_panel_sides=True,
        hw_curve=[
            (-2.38, 0.94),
            (-2.08, 1.01),
            (-1.36, 1.02),
            (1.44, 1.02),
            (1.94, 0.99),
            (2.18, 0.92),
        ],
        z_top_curve=[
            (-2.38, 1.16),
            (1.36, 1.16),
            (1.68, 1.06),
            (2.00, 1.00),
            (2.18, 0.95),
        ],
        z_crown_curve=[
            (-2.38, 1.17),
            (1.36, 1.18),
            (1.68, 1.09),
            (2.00, 1.03),
            (2.18, 0.98),
        ],
        z_bot_curve=[
            (-2.38, 0.29),
            (-1.98, 0.25),
            (1.86, 0.25),
            (2.18, 0.29),
        ],
        rocker_tuck=0.065,
        rocker_h=0.090,
        shoulder_drop=0.062,
        shoulder_tumble=0.075,
        front_lean=0.055,
        rear_lean=0.025,
        hood_end_x=1.36,
        ws_top_x=0.90,
        roof_rear_x=-2.28,
        rear_deck_x=-2.36,
        roof_crown=0.088,
        roof_front_chamfer=0.16,
        roof_rear_chamfer=0.16,
        roof_side_chamfer=0.11,
        side_window_style="van",
        b_pillar_x=0.22,
        door_x0=0.26,
        door_x1=0.94,
        door_has_frame=True,
        seat_x=0.74,
        seat_z=0.66,
        sw_x=1.12,
        sw_z=1.06,
        sign_x=0.40,
        sign_scale=0.96,
        front_plate_z=0.36,
        rear_plate_z=0.60,
        build_fascia=_fascia_icecream,
        build_rear=_rear_icecream,
        build_extras=_extras_icecream,
    )


SCULPTED_CABS = {
    "cabbie": _spec_cabbie,
    "ecar": _spec_ecar,
    "hatch": _spec_hatch,
    "roadster": _spec_roadster,
    "cruiser": _spec_cruiser,
    "cabrio": _spec_cabrio,
    "limo": _spec_limo,
    "pickup": _spec_pickup,
    "float": _spec_float,
    "cart": _spec_cart,
    "icecream": _spec_icecream,
}


def build_sculpted_cab(name: str, spec: CabSpec, mats: dict, root):
    sc = SCULPTED_CABS[name]()
    cab = SculptedCab(name, spec, mats, sc)
    return cab.finalize(root)
