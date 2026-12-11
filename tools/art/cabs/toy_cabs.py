"""Crafted Toy Low-Poly player cab blueprints (1:1 matched to docs/gdd/reference/boards/cabs/)."""

from cabs.sculpt_cabs import SCULPTED_CABS, build_sculpted_cab
from cabs.specs import CabSpec
from cabs.toy_builder import BodyDims, ToyCabBuilder


def _dims_cabbie() -> BodyDims:
    """HACKNEY CLASSIC — chunky upright London cab with stepped bonnet wings, vertical chrome grille & octagonal lamps."""
    return BodyDims(
        x_rear=-2.32,
        x_front=2.32,
        hw=0.88,
        bottom=0.22,
        belt=1.06,
        roof=1.68,
        cabin_hw=0.77,
        front_x=1.54,
        rear_x=-1.44,
        wheel_r=0.37,
        tyre_w=0.24,
        track=0.76,
        arch_r=0.44,
        hood_end_x=0.88,
        ws_top_x=0.44,
        roof_rear_x=-1.28,
        rear_deck_x=-1.72,
        nose_z=0.96,
        hood_cowl_z=1.06,
        trunk_z=0.96,
        trunk_slope=0.06,
        raised_bonnet_center=True,
        door_x0=-0.82,
        door_x1=-0.06,
        door_has_frame=True,
        seat_x=0.14,
        seat_z=0.52,
        sw_x=0.56,
        sw_z=0.94,
        grille_style="vertical",
        headlamp_style="octa",
        taillamp_style="vertical",
        arch_flare_style="flush",
        b_pillar_x=-0.02,
        c_pillar_x=-0.86,
        sign_x=-0.34,
        sign_scale=0.94,
        front_plate_z=0.32,
        rear_plate_z=0.52,
    )


def _dims_cruiser() -> BodyDims:
    """STRAND CRUISER — 80s boxy 4-door notchback sedan with horizontal grille, rect lamps & rear wing."""
    return BodyDims(
        x_rear=-2.12,
        x_front=2.14,
        hw=0.88,
        bottom=0.22,
        belt=0.98,
        roof=1.54,
        cabin_hw=0.76,
        front_x=1.38,
        rear_x=-1.32,
        wheel_r=0.35,
        tyre_w=0.24,
        track=0.76,
        arch_r=0.42,
        hood_end_x=0.76,
        ws_top_x=0.34,
        roof_rear_x=-0.98,
        rear_deck_x=-1.46,
        nose_z=0.79,
        hood_cowl_z=0.94,
        trunk_z=0.96,
        trunk_slope=0.03,
        door_x0=-0.76,
        door_x1=-0.04,
        door_has_frame=True,
        seat_x=0.14,
        seat_z=0.49,
        sw_x=0.54,
        sw_z=0.88,
        grille_style="horizontal",
        headlamp_style="rect",
        taillamp_style="wide",
        arch_flare_style="trim",
        b_pillar_x=-0.02,
        c_pillar_x=-0.78,
        sign_x=-0.30,
        sign_scale=0.94,
        front_plate_z=0.30,
        rear_plate_z=0.54,
    )


def _dims_roadster() -> BodyDims:
    """THAMES ROADSTER — low sporty 2-door coupe with long scooped bonnet, quad headlamps & fastback roof."""
    return BodyDims(
        x_rear=-2.12,
        x_front=2.16,
        hw=0.90,
        bottom=0.20,
        belt=0.90,
        roof=1.38,
        cabin_hw=0.76,
        front_x=1.40,
        rear_x=-1.34,
        wheel_r=0.35,
        tyre_w=0.25,
        track=0.78,
        arch_r=0.42,
        hood_end_x=0.66,
        ws_top_x=0.14,
        roof_rear_x=-0.84,
        rear_deck_x=-1.52,
        nose_z=0.72,
        hood_cowl_z=0.86,
        trunk_z=0.90,
        trunk_slope=0.04,
        has_hood_scoop=True,
        door_x0=-0.38,
        door_x1=0.60,
        door_has_frame=True,
        seat_x=0.00,
        seat_z=0.44,
        sw_x=0.40,
        sw_z=0.81,
        grille_style="horizontal",
        headlamp_style="quad",
        taillamp_style="wide",
        arch_flare_style="trim",
        b_pillar_x=-0.40,
        dark_b_pillar=True,
        sign_x=-0.32,
        sign_scale=0.88,
        front_plate_z=0.28,
        rear_plate_z=0.48,
    )


def _dims_hatch() -> BodyDims:
    """SOHO HOPPER — chunky short-tail 3-door hot-hatch with rally bumper fog lamps & roof spoiler."""
    return BodyDims(
        x_rear=-1.86,
        x_front=1.96,
        hw=0.87,
        bottom=0.22,
        belt=0.96,
        roof=1.56,
        cabin_hw=0.76,
        front_x=1.24,
        rear_x=-1.20,
        wheel_r=0.36,
        tyre_w=0.24,
        track=0.76,
        arch_r=0.43,
        hood_end_x=0.70,
        ws_top_x=0.28,
        roof_rear_x=-1.75,
        rear_deck_x=-1.84,
        nose_z=0.78,
        hood_cowl_z=0.93,
        trunk_z=0.96,
        trunk_slope=0.04,
        door_x0=-0.34,
        door_x1=0.58,
        door_has_frame=True,
        seat_x=0.08,
        seat_z=0.49,
        sw_x=0.48,
        sw_z=0.87,
        grille_style="horizontal",
        headlamp_style="rect",
        has_fog_lamps=True,
        taillamp_style="vertical",
        arch_flare_style="trim",
        b_pillar_x=-0.36,
        sign_x=-0.34,
        sign_scale=0.92,
        front_plate_z=0.30,
        rear_plate_z=0.50,
    )


def _float_extras(tb: ToyCabBuilder):
    """Add cream front nose fascia band, cream flatbed side guard rails, and 6 colour-coded milk crates + bottles."""
    d = tb.d
    # Cream front fascia band between headlamps (classic dairy milk-float face!)
    tb.add_box((0.04, 1.06, 0.14), (d.x_front + 0.008, 0.0, 0.64), mat="cream", bevel=0.01)
    # Cream upper cargo bed side rails + rear corner posts
    bx0 = d.bed_x0 if d.bed_x0 is not None else -0.30
    rail_len = (bx0 - d.x_rear) - 0.14
    rail_cx = (bx0 + d.x_rear + 0.08) * 0.5
    for side in (1, -1):
        ry = side * (d.hw - 0.05)
        tb.add_box((rail_len, 0.045, 0.045), (rail_cx, ry, d.belt + 0.14), mat="cream")
        for px in (d.x_rear + 0.12, bx0 - 0.06, (d.x_rear + 0.12 + bx0 - 0.06) * 0.5):
            tb.add_box((0.05, 0.045, 0.14), (px, ry, d.belt + 0.06), mat="cream")

    # 6 milk crates (3 rows x 2 cols) with chunky glass bottles inside the open bed
    crate_mats = ("crate", "crate_red", "cream")
    for row_i, cx in enumerate((-0.78, -1.34, -1.90)):
        c_mat = crate_mats[row_i % len(crate_mats)]
        for col_i, cy in enumerate((-0.34, 0.34)):
            # Hollow-look crate walls + rim
            cz = d.bed_floor_z + 0.12
            tb.add_box((0.48, 0.56, 0.22), (cx, cy, cz), mat=c_mat)
            # 6 square/low-poly milk bottles (2x3) standing cleanly inside each crate (stays well under 8500 tris!)
            for bx in (-0.14, 0.0, 0.14):
                for by in (-0.14, 0.14):
                    tb.add_box((0.088, 0.088, 0.18), (cx + bx, cy + by, cz + 0.13), mat="bottle")
                    tb.add_box((0.048, 0.048, 0.045), (cx + bx, cy + by, cz + 0.23), mat="chrome")


def _dims_float() -> BodyDims:
    """DAWN FLOAT — vintage electric milk float cab with cream roof cap & 6 crate flatbed."""
    return BodyDims(
        x_rear=-2.26,
        x_front=2.08,
        hw=0.88,
        bottom=0.22,
        belt=0.96,
        roof=1.66,
        cabin_hw=0.77,
        front_x=1.32,
        rear_x=-1.36,
        wheel_r=0.36,
        tyre_w=0.24,
        track=0.76,
        arch_r=0.43,
        hood_end_x=0.88,
        ws_top_x=0.60,
        roof_rear_x=-0.34,
        rear_deck_x=-0.42,
        nose_z=0.86,
        hood_cowl_z=0.95,
        trunk_z=0.96,
        door_x0=-0.24,
        door_x1=0.78,
        door_has_frame=True,
        seat_x=0.34,
        seat_z=0.52,
        sw_x=0.70,
        sw_z=0.92,
        grille_style="none",
        headlamp_style="octa",
        taillamp_style="vertical",
        arch_flare_style="flush",
        rear_pillars=False,
        roof_mat="cream",
        bed_x0=-0.46,
        bed_floor_z=0.74,
        sign_x=0.14,
        sign_scale=0.92,
        front_plate_z=0.32,
        rear_plate_z=0.50,
        custom_extras=_float_extras,
    )


def _dims_cart() -> BodyDims:
    """HYDE PARK CART — compact open-sided electric park buggy with dark canopy posts & yellow roof."""
    return BodyDims(
        x_rear=-1.68,
        x_front=1.78,
        hw=0.84,
        bottom=0.20,
        belt=0.80,
        roof=1.66,
        cabin_hw=0.76,
        front_x=1.12,
        rear_x=-1.04,
        wheel_r=0.31,
        tyre_w=0.20,
        track=0.74,
        arch_r=0.38,
        hood_end_x=0.84,
        ws_top_x=0.58,
        roof_rear_x=-1.26,
        rear_deck_x=-1.34,
        nose_z=0.72,
        hood_cowl_z=0.80,
        trunk_z=0.80,
        step_cut_belt_z=0.42,
        door_x0=0.0,
        door_x1=0.0,
        door_has_frame=False,
        open_side_canopy=True,
        canopy_posts_mat="trim",
        seat_x=0.14,
        seat_z=0.48,
        sw_x=0.56,
        sw_z=0.86,
        grille_style="horizontal",
        headlamp_style="rect",
        taillamp_style="vertical",
        arch_flare_style="flush",
        rear_pillars=False,
        cab_rows=1,
        sign_x=-0.04,
        sign_scale=0.86,
        front_plate_z=0.28,
        rear_plate_z=0.48,
    )


def _dims_icecream() -> BodyDims:
    """NINETY-NINE VAN — clean boxy yellow taxi transit van (strictly no ice-cream props)."""
    return BodyDims(
        x_rear=-2.26,
        x_front=2.18,
        hw=0.92,
        bottom=0.24,
        belt=1.06,
        roof=2.08,
        cabin_hw=0.82,
        front_x=1.44,
        rear_x=-1.36,
        wheel_r=0.37,
        tyre_w=0.25,
        track=0.79,
        arch_r=0.45,
        hood_end_x=1.02,
        ws_top_x=0.62,
        roof_rear_x=-2.14,
        rear_deck_x=-2.22,
        nose_z=0.94,
        hood_cowl_z=1.04,
        trunk_z=1.06,
        is_van=True,
        van_panel_sides=True,
        door_x0=0.08,
        door_x1=0.94,
        door_has_frame=True,
        seat_x=0.36,
        seat_z=0.62,
        sw_x=0.78,
        sw_z=1.02,
        grille_style="horizontal",
        headlamp_style="octa",
        taillamp_style="vertical",
        arch_flare_style="flush",
        b_pillar_x=0.06,
        cab_rows=2,
        sign_x=0.16,
        sign_scale=0.96,
        front_plate_z=0.34,
        rear_plate_z=0.54,
    )


def _limo_extras(tb: ToyCabBuilder):
    """Add classic chrome bonnet mascot ornament and side opera coach-lamp accents on limo."""
    d = tb.d
    bx = d.x_front - 0.10
    bz = d.nose_z + 0.03
    tb.add_box((0.05, 0.05, 0.03), (bx, 0.0, bz), mat="chrome")
    tb.add_box((0.03, 0.022, 0.065), (bx, 0.0, bz + 0.04), mat="chrome")
    tb.add_box((0.055, 0.018, 0.025), (bx - 0.01, 0.0, bz + 0.075), mat="chrome")


def _pickup_extras(tb: ToyCabBuilder):
    """Add front tubular bull-bar with chrome skid plate and open-bed roll-bar with 4 off-road spotlights."""
    d = tb.d
    xf = d.x_front
    bump_z = d.bottom + 0.065
    # Front tubular dark trim bull-bar + chrome skid plate (kept <= xf + 0.11)
    bar_x = xf + 0.075
    for side in (1, -1):
        tb.add_box((0.055, 0.05, 0.30), (bar_x, side * 0.34, bump_z + 0.15), mat="trim")
    tb.add_box((0.055, 0.72, 0.055), (bar_x, 0.0, bump_z + 0.28), mat="trim")
    tb.add_box((0.05, 0.60, 0.12), (xf + 0.02, 0.0, bump_z - 0.02), mat="chrome", rot=("Y", 0.35))

    # Bed roll-bar cage + 4 off-road spotlights (strictly <= d.roof + 0.05 for meshAudit containment!)
    bx0 = d.bed_x0 if d.bed_x0 is not None else -0.66
    hoop_x = bx0 - 0.08
    hoop_z = d.roof - 0.025
    hoop_w = d.cabin_hw * 1.44
    for side in (1, -1):
        tb.add_box((0.065, 0.065, hoop_z - d.belt + 0.02), (hoop_x, side * (hoop_w * 0.5), (d.belt + hoop_z) * 0.5), mat="trim")
        tb.add_pillar(
            (hoop_x, side * (hoop_w * 0.5), hoop_z - 0.04),
            (hoop_x - 0.44, side * (d.hw - 0.08), d.belt),
            0.055,
            0.055,
            mat="trim",
        )
    tb.add_box((0.065, hoop_w + 0.065, 0.06), (hoop_x, 0.0, hoop_z), mat="trim")
    for sy in (-0.39, -0.13, 0.13, 0.39):
        tb.add_box((0.055, 0.11, 0.065), (hoop_x, sy, hoop_z + 0.035), mat="trim")
        tb.add_box((0.035, 0.085, 0.045), (hoop_x + 0.022, sy, hoop_z + 0.035), mat="light_head")


def _dims_ecar() -> BodyDims:
    """SHOREDITCH VOLT — sleek electric coupe-SUV with cyan trim accents, slim LEDs & rear lightbar."""
    return BodyDims(
        x_rear=-2.10,
        x_front=2.14,
        hw=0.89,
        bottom=0.22,
        belt=0.96,
        roof=1.50,
        cabin_hw=0.76,
        front_x=1.36,
        rear_x=-1.32,
        wheel_r=0.36,
        tyre_w=0.24,
        track=0.77,
        arch_r=0.43,
        hood_end_x=0.72,
        ws_top_x=0.22,
        roof_rear_x=-0.82,
        rear_deck_x=-1.76,
        nose_z=0.76,
        hood_cowl_z=0.94,
        trunk_z=0.96,
        trunk_slope=0.04,
        door_x0=-0.76,
        door_x1=-0.02,
        door_has_frame=True,
        seat_x=0.12,
        seat_z=0.49,
        sw_x=0.52,
        sw_z=0.88,
        grille_style="ev",
        headlamp_style="slim",
        taillamp_style="bar",
        arch_flare_style="trim",
        ev_cyan_accents=True,
        b_pillar_x=0.00,
        c_pillar_x=-0.80,
        dark_b_pillar=True,
        sign_x=-0.30,
        sign_scale=0.90,
        front_plate_z=0.30,
        rear_plate_z=0.50,
    )


def _dims_cabrio() -> BodyDims:
    """CHELSEA CABRIO — open-top roadster convertible with wrap windshield & TAXI roll-hoop arch."""
    return BodyDims(
        x_rear=-2.08,
        x_front=2.12,
        hw=0.89,
        bottom=0.20,
        belt=0.88,
        roof=1.44,
        glass_top_z=1.38,
        cabin_hw=0.76,
        front_x=1.36,
        rear_x=-1.32,
        wheel_r=0.35,
        tyre_w=0.25,
        track=0.77,
        arch_r=0.42,
        hood_end_x=0.66,
        ws_top_x=0.26,
        roof_rear_x=-1.10,
        rear_deck_x=-1.14,
        nose_z=0.76,
        hood_cowl_z=0.88,
        trunk_z=0.88,
        trunk_slope=0.03,
        open_top=True,
        cabrio_roll_hoop=True,
        door_x0=-0.38,
        door_x1=0.60,
        door_has_frame=False,
        seat_x=-0.04,
        seat_z=0.56,
        sw_x=0.38,
        sw_z=0.88,
        grille_style="horizontal",
        headlamp_style="rect",
        taillamp_style="wide",
        arch_flare_style="flush",
        rear_pillars=False,
        sign_x=-0.98,
        sign_scale=0.88,
        front_plate_z=0.28,
        rear_plate_z=0.48,
    )


def _dims_limo() -> BodyDims:
    """MAYFAIR STRETCH — 5.44 m VIP stretch limousine with Pantheon grille, quad lamps & gold bumpers."""
    return BodyDims(
        x_rear=-2.70,
        x_front=2.74,
        hw=0.90,
        bottom=0.22,
        belt=1.00,
        roof=1.58,
        cabin_hw=0.78,
        front_x=1.94,
        rear_x=-1.84,
        wheel_r=0.35,
        tyre_w=0.24,
        track=0.77,
        arch_r=0.42,
        hood_end_x=1.28,
        ws_top_x=0.88,
        roof_rear_x=-1.68,
        rear_deck_x=-2.16,
        nose_z=0.92,
        hood_cowl_z=1.00,
        trunk_z=0.98,
        trunk_slope=0.04,
        raised_bonnet_center=True,
        is_limo=True,
        door_x0=-0.92,
        door_x1=0.22,
        door_has_frame=True,
        seat_x=0.68,
        seat_z=0.51,
        sw_x=1.08,
        sw_z=0.90,
        grille_style="vertical",
        headlamp_style="quad",
        taillamp_style="vertical",
        arch_flare_style="flush",
        bumper_mat="gold_trim",
        b_pillar_x=0.26,
        c_pillar_x=-0.96,
        sign_x=0.14,
        sign_scale=0.94,
        front_plate_z=0.30,
        rear_plate_z=0.52,
        custom_extras=_limo_extras,
    )


def _dims_pickup() -> BodyDims:
    """BIG TEX — lifted double-cab pickup taxi with front bull-bar and rear bed roll-bar spotlight rack."""
    return BodyDims(
        x_rear=-2.36,
        x_front=2.34,
        hw=0.93,
        bottom=0.30,
        belt=1.08,
        roof=1.78,
        cabin_hw=0.78,
        front_x=1.52,
        rear_x=-1.46,
        wheel_r=0.41,
        tyre_w=0.27,
        track=0.80,
        arch_r=0.48,
        hood_end_x=0.98,
        ws_top_x=0.58,
        roof_rear_x=-0.56,
        rear_deck_x=-0.62,
        nose_z=0.98,
        hood_cowl_z=1.07,
        trunk_z=1.08,
        is_pickup=True,
        bed_x0=-0.66,
        bed_floor_z=0.84,
        door_x0=-0.52,
        door_x1=0.10,
        door_has_frame=True,
        seat_x=0.38,
        seat_z=0.66,
        sw_x=0.76,
        sw_z=1.06,
        grille_style="vertical",
        headlamp_style="rect",
        taillamp_style="vertical",
        arch_flare_style="trim",
        b_pillar_x=0.14,
        sign_x=0.04,
        sign_scale=0.96,
        front_plate_z=0.38,
        rear_plate_z=0.58,
        custom_extras=_pickup_extras,
    )


_CAB_DIMS_BUILDERS = {
    "cabbie": _dims_cabbie,
    "cruiser": _dims_cruiser,
    "roadster": _dims_roadster,
    "hatch": _dims_hatch,
    "float": _dims_float,
    "cart": _dims_cart,
    "icecream": _dims_icecream,
    "ecar": _dims_ecar,
    "cabrio": _dims_cabrio,
    "limo": _dims_limo,
    "pickup": _dims_pickup,
}


def build_toy_cab(name: str, spec: CabSpec, mats: dict, root):
    """Build a Crafted Toy Low-Poly cab assembly compatible with cabs.builder.build_cab."""
    if name in SCULPTED_CABS:
        return build_sculpted_cab(name, spec, mats, root)
    dims = _CAB_DIMS_BUILDERS[name]()
    tb = ToyCabBuilder(name, spec, mats, dims)
    tb.build_lower_body()
    tb.build_greenhouse()
    tb.build_front_and_rear_details()
    tb.build_interior()
    return tb.finalize(root)
