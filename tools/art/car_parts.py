"""Parametric NFS-style body-kit, wheel, caliper, and UV helpers shared by pack_cabs.py, cabbie.py, and vehicles.py."""

import math
from dataclasses import dataclass

import bmesh
import bpy
from mathutils import Vector

from contract import PART_NODE
from common import (
    Builder,
    arc,
    beam,
    box,
    cylinder,
    decal,
    descendants,
    empty,
    material,
    place,
    profile,
    quad,
    rect,
    spoke,
    wire_rim,
)

PLATE = (0.46, 0.12)
DECAL_PAD = 0.15
TYRE_SEGMENTS = 14
LATHE_PROFILE = (
    (1.0, -0.46),
    (1.0, 0.44),
    (0.92, 0.50),
    (0.70, 0.50),
    (0.64, 0.42),
)


@dataclass
class CarMetrics:
    length: float
    half_width: float
    wheel_radius: float
    tyre_width: float
    front_axle: float
    rear_axle: float
    bottom: float
    belt: float
    hood: float
    deck: float
    roof: float
    cabin_front: float
    cabin_rear: float
    screen_run: float
    rear_run: float
    nose: float | None = None
    rear_plate_z: float | None = None
    front_plate_z: float | None = None
    front_plate_x: float | None = None
    rear_plate_x: float | None = None
    spoiler_at: tuple | None = None
    has_stock_spoiler: bool = False
    has_stock_mirrors: bool = False
    electric: bool = False
    open_top: bool = False
    disc_rims: bool = False
    rear_step: bool = False
    bonnet_slope: float = 0.12
    bonnet_start: float | None = None
    bonnet_end: float | None = None
    sign_at: tuple | None = None
    plate_out_front: float = 0.0
    plate_out_rear: float = 0.0
    exhaust_at: tuple | None = None
    mirror_at: tuple | None = None
    roof_top_z: float | None = None

    track_override: float | None = None
    fender_half_width: float | None = None
    front_chin_x: float | None = None
    front_chin_z: float | None = None
    front_corner_x: float | None = None
    front_corner_hw: float | None = None
    rear_valance_x: float | None = None
    rear_valance_z: float | None = None
    rear_corner_x: float | None = None
    rear_corner_hw: float | None = None
    sill_z: float | None = None
    sill_hw: float | None = None
    roof_scoop_z: float | None = None
    roof_scoop_slope: float = 0.0
    spoiler_post_z: float | None = None
    mirror_mount_y: float | None = None
    band_z: float = 0.92

    @property
    def arch_top(self):
        return 2 * self.wheel_radius + 0.07

    @property
    def tail_edge(self):
        if self.spoiler_at:
            return self.spoiler_at
        rear_top = self.cabin_rear + self.rear_run
        if rear_top + self.length / 2 < 0.6:
            return rear_top, self.roof + 0.11
        return -self.length / 2 + 0.25, self.deck

    @property
    def track(self):
        if self.track_override is not None:
            return self.track_override
        return self.half_width - self.tyre_width / 2 + 0.025


def ensure_kit_materials(mats):
    mats.setdefault("rotor", material("rotor", "#8B929B", 0.35, 0.75))
    mats.setdefault("caliper", material("caliper", "#D62828", 0.35, 0.35))
    return mats


def add_plate(builder, x, z, facing, mats):
    plate_w, plate_h = PLATE
    plate = rect(-plate_w / 2, -plate_h / 2, plate_w / 2, plate_h / 2)
    right = (0, 1, 0) if facing > 0 else (0, -1, 0)
    builder.add(decal((x, 0, z), right, (0, 0, 1), plate), mats["plate"])


def _tapered_wing(x_center, width, chord, thick, z_center, pitch=0.0):
    pts = [
        (-chord * 0.55, thick * 0.2),
        (-chord * 0.15, thick * 0.55),
        (chord * 0.5, thick * 0.35),
        (chord * 0.5, -thick * 0.35),
        (-chord * 0.55, -thick * 0.35),
    ]
    bm = profile(pts, width / 2, bevel=0.008)
    return place(bm, (x_center, 0, z_center), ("Y", pitch))


def _lathed_tyre(radius, width, sides=(1,)):
    """Watertight 14-segment lathed tyre with outer/inner sidewalls and closed inner backplate."""
    bm = bmesh.new()
    angles = [2 * math.pi * i / TYRE_SEGMENTS for i in range(TYRE_SEGMENTS)]
    segs = list(zip(LATHE_PROFILE[:-1], LATHE_PROFILE[1:]))
    if -1 in sides:
        segs += [
            ((0.92, -0.50), (1.0, -0.46)),
            ((0.70, -0.50), (0.92, -0.50)),
            ((0.64, -0.42), (0.70, -0.50)),
        ]
    else:
        segs += [
            ((0.94, -0.50), (1.0, -0.46)),
            ((0.64, -0.46), (0.94, -0.50)),
        ]
    for (r0, y0), (r1, y1) in segs:
        outward = Vector((y1 - y0, r0 - r1)).normalized()
        ring0 = [bm.verts.new((r0 * radius * math.cos(a), y0 * width, r0 * radius * math.sin(a))) for a in angles]
        ring1 = [bm.verts.new((r1 * radius * math.cos(a), y1 * width, r1 * radius * math.sin(a))) for a in angles]
        for i, a in enumerate(angles):
            j = (i + 1) % TYRE_SEGMENTS
            f = bm.faces.new([ring0[i], ring0[j], ring1[j], ring1[i]])
            f.normal_update()
            want = Vector((outward.x * math.cos(a), outward.y, outward.x * math.sin(a)))
            if f.normal.dot(want) < 0:
                f.normal_flip()
    if -1 not in sides:
        cap_ring = [bm.verts.new((0.64 * radius * math.cos(a), -0.46 * width, 0.64 * radius * math.sin(a))) for a in angles]
        center = bm.verts.new((0.0, -0.46 * width, 0.0))
        for i in range(TYRE_SEGMENTS):
            j = (i + 1) % TYRE_SEGMENTS
            f = bm.faces.new([cap_ring[i], cap_ring[j], center])
            f.normal_update()
            if f.normal.y > 0:
                f.normal_flip()
    bmesh.ops.remove_doubles(bm, verts=list(bm.verts), dist=1e-6)
    return bm


def front_bumpers(root, m: CarMetrics, mats):
    front = m.length / 2
    hw = m.nose if m.nose else (m.front_corner_hw or m.fender_half_width or m.half_width)
    c_hw = min(hw, m.front_corner_hw) if (m.nose and m.front_corner_hw) else hw
    z_low = m.front_chin_z if m.front_chin_z is not None else max(0.18, m.bottom - 0.03)
    chin_x = m.front_chin_x if m.front_chin_x is not None else (front - 0.04)
    c_x = m.front_corner_x if m.front_corner_x is not None else (chin_x - 0.14)
    pz = m.front_plate_z if m.front_plate_z is not None else z_low + 0.30
    px0 = m.front_plate_x if m.front_plate_x is not None else (front + 0.015)

    # Variant 0: Pure flush UK front plate respecting sculpted Poly Pro Universe bumper
    stock = Builder()
    add_plate(stock, px0, pz, 1, mats)
    stock.object("frontBumper_0", root)

    # Variant 1: Sport Carbon Chin Splitter (flush to tapered front bumper corners)
    sport = Builder()
    spl_w = c_hw * 2 - 0.02
    pts1 = [(-0.36, -0.02), (0.12, -0.015), (0.15, 0.022), (-0.36, 0.045)]
    sport.add(place(profile(pts1, spl_w / 2, bevel=0.008), (chin_x, 0, z_low + 0.012)), mats["trim"])
    for side in (1, -1):
        sport.add(
            box((max(0.24, chin_x - c_x + 0.14), 0.06, 0.11), ((chin_x + c_x) / 2 - 0.02, side * (spl_w / 2 - 0.015), z_low + 0.05), bevel=0.01),
            mats["paint"],
        )
    add_plate(sport, px0 + 0.01, pz, 1, mats)
    sport.object("frontBumper_1", root)

    # Variant 2: GT Track Aero Splitter + Dive Canards (flush to tapered bumper corners)
    gt = Builder()
    gt_w = spl_w + 0.05
    pts2 = [(-0.38, -0.02), (0.16, -0.018), (0.20, 0.024), (-0.38, 0.048)]
    gt.add(place(profile(pts2, gt_w / 2, bevel=0.01), (chin_x, 0, z_low + 0.012)), mats["trim"])
    gt.add(box((0.12, c_hw * 0.94, 0.045), (chin_x + 0.06, 0, z_low + 0.045), bevel=0.01), mats["paint"])
    for side in (1, -1):
        gt.add(
            box((max(0.26, chin_x - c_x + 0.16), 0.055, 0.13), ((chin_x + c_x) / 2 - 0.02, side * (gt_w / 2 - 0.015), z_low + 0.06)),
            mats["trim"],
        )
        gt.add(box((0.20, 0.11, 0.028), (c_x - 0.02, side * (c_hw - 0.02), z_low + 0.20), rot=("Y", -0.22)), mats["trim"])
        gt.add(
            beam((chin_x + 0.12, side * (c_hw * 0.40), z_low + 0.03), (chin_x - 0.12, side * (c_hw * 0.36), z_low + 0.20), 0.016),
            mats["chrome"],
        )
    add_plate(gt, px0 + 0.015, pz + 0.01, 1, mats)
    gt.object("frontBumper_2", root)

    # Variant 3: Outlaw Tubular Bash Bar + Quad Rally Fog Lamps (skid plate + twin rear tubes weld into fascia)
    rally = Builder()
    bar_x = max(chin_x + 0.09, px0 + 0.02)
    rally.add(
        box((0.30, c_hw * 1.18, 0.045), (chin_x - 0.03, 0, z_low + 0.025), rot=("Y", -0.22), bevel=0.01),
        mats["chrome"],
    )
    bar_low = z_low + 0.07
    bar_high = min(m.hood + 0.03, z_low + 0.34)
    for y in (c_hw * 0.44, -c_hw * 0.44):
        rally.add(beam((chin_x - 0.04, y, bar_low), (bar_x, y, bar_high), 0.045), mats["trim"])
        for z in (bar_low + 0.03, bar_high):
            rally.add(beam((bar_x, y, z), (chin_x - 0.22, y, z), 0.038), mats["trim"])
    for z in (bar_low + 0.03, bar_high):
        rally.add(beam((bar_x, -c_hw * 0.72, z), (bar_x, c_hw * 0.72, z), 0.042), mats["chrome"])
    fog_span = c_hw * 0.48
    for fy in (-fog_span, -fog_span * 0.34, fog_span * 0.34, fog_span):
        rally.add(cylinder(0.060, 0.06, 8, (bar_x + 0.02, fy, bar_high + 0.04), axis="X"), mats["trim"])
        rally.add(cylinder(0.044, 0.068, 8, (bar_x + 0.026, fy, bar_high + 0.04), axis="X"), mats["light_head"])
    add_plate(rally, bar_x + 0.03, (bar_low + bar_high) / 2, 1, mats)
    rally.object("frontBumper_3", root)


def rear_bumpers(root, m: CarMetrics, mats):
    rear = -m.length / 2
    hw = m.rear_corner_hw or m.fender_half_width or m.half_width
    rc_x = m.rear_corner_x if m.rear_corner_x is not None else (rear + 0.14)
    z_low = m.rear_valance_z if m.rear_valance_z is not None else max(0.18, m.bottom - 0.02)
    val_x = m.rear_valance_x if m.rear_valance_x is not None else (rear + 0.04)
    pz = m.rear_plate_z if m.rear_plate_z is not None else z_low + 0.38
    rx0 = m.rear_plate_x if m.rear_plate_x is not None else (rear - 0.012)

    # Variant 0: Pure flush UK rear plate respecting sculpted Poly Pro Universe bumper
    stock = Builder()
    add_plate(stock, rx0, pz, -1, mats)
    stock.object("rearBumper_0", root)

    # Variant 1: Sport Finned Diffuser (tucks deep into rear valance with zero daylight seam)
    diff = Builder()
    pts1 = [(-0.12, -0.018), (0.36, -0.018), (0.36, 0.068), (-0.10, 0.058)]
    diff.add(place(profile(pts1, hw * 0.80, bevel=0.008), (val_x + 0.02, 0, z_low + 0.018)), mats["trim"])
    for k in (-0.48, -0.16, 0.16, 0.48):
        diff.add(box((0.32, 0.026, 0.12), (val_x + 0.06, k * hw, z_low + 0.055), bevel=0.006), mats["trim"])
    add_plate(diff, rx0 - 0.008, pz, -1, mats)
    diff.object("rearBumper_1", root)

    # Variant 2: GT Track Twin-Tunnel Diffuser + Tow Hook
    gt = Builder()
    gt.add(place(profile(pts1, hw * 0.88, bevel=0.008), (val_x + 0.01, 0, z_low + 0.015)), mats["trim"])
    for k in (-0.60, -0.22, 0.22, 0.60):
        gt.add(box((0.36, 0.030, 0.135), (val_x + 0.06, k * hw, z_low + 0.062)), mats["trim"])
    for side in (1, -1):
        gt.add(
            box((max(0.24, rc_x - val_x + 0.16), 0.095, 0.15), ((rc_x + val_x) / 2 + 0.03, side * (hw - 0.035), z_low + 0.095)),
            mats["paint"],
        )
    gt.add(box((0.12, 0.06, 0.022), (val_x - 0.08, 0.28 * hw, z_low + 0.065)), mats["caliper"])
    add_plate(gt, rx0 - 0.012, pz, -1, mats)
    gt.object("rearBumper_2", root)

    # Variant 3: Widebody Corner Spats + Valance
    wide = Builder()
    wide.add(place(profile(pts1, hw * 0.90, bevel=0.01), (val_x + 0.01, 0, z_low + 0.018)), mats["trim"])
    for side in (1, -1):
        wide.add(
            box((max(0.28, rc_x - val_x + 0.20), 0.14, 0.22), ((rc_x + val_x) / 2 + 0.04, side * (hw - 0.025), z_low + 0.125), bevel=0.025),
            mats["paint"],
        )
        wide.add(box((0.28, 0.032, 0.12), (val_x + 0.05, side * hw * 0.52, z_low + 0.062), bevel=0.006), mats["trim"])
    add_plate(wide, rx0 - 0.012, pz, -1, mats)
    wide.object("rearBumper_3", root)


def skirts(root, m: CarMetrics, mats):
    arch = m.wheel_radius + 0.08
    span_front = (m.cabin_front - 0.05 if m.nose else m.front_axle - arch) - 0.02
    span_rear = m.rear_axle + arch + 0.02
    length = max(0.5, span_front - span_rear)
    centre = (span_front + span_rear) / 2
    hw = m.sill_hw or m.fender_half_width or m.half_width
    fender_hw = m.fender_half_width or m.half_width
    z_sill = m.sill_z if m.sill_z is not None else max(0.18, m.bottom - 0.02)

    # Variant 0: Empty stock skirts (keeps pure Poly Pro Universe sills)
    empty("skirts_0", root)

    # Variant 1: Sport Aero Rocker Skirts (inner edge embeds 8cm deep into body sill)
    sport = Builder()
    for side in (1, -1):
        sport.add(box((length, 0.15, 0.11), (centre, side * (hw - 0.015), z_sill + 0.04), bevel=0.02), mats["paint"])
        sport.add(box((length + 0.04, 0.17, 0.028), (centre, side * (hw - 0.005), z_sill), bevel=0.006), mats["trim"])
    sport.object("skirts_1", root)

    # Variant 2: GT Carbon Side Blades + Rear Winglets
    gt = Builder()
    for side in (1, -1):
        gt.add(box((length, 0.16, 0.11), (centre, side * (hw - 0.01), z_sill + 0.04), bevel=0.02), mats["paint"])
        gt.add(box((length + 0.08, 0.21, 0.032), (centre, side * (hw + 0.01), z_sill - 0.005), bevel=0.008), mats["trim"])
        gt.add(box((0.20, 0.075, 0.15), (span_rear + 0.10, side * (hw + 0.07), z_sill + 0.06), bevel=0.01), mats["trim"])
    gt.object("skirts_2", root)

    # Variant 3: Widebody Arches + Boxed Sills
    wide = Builder()
    for side in (1, -1):
        wide.add(box((length + 0.04, 0.19, 0.14), (centre, side * (hw + 0.01), z_sill + 0.05), bevel=0.025), mats["paint"])
        wide.add(box((length + 0.08, 0.22, 0.035), (centre, side * (hw + 0.025), z_sill - 0.005), bevel=0.008), mats["trim"])
        axles = (m.rear_axle,) if m.nose else (m.rear_axle, m.front_axle)
        for axle in axles:
            outer = arch + 0.085
            inner = arch - 0.02
            foot = z_sill
            pts = [
                (axle - outer, foot),
                *arc((axle, m.wheel_radius), outer, steps=5),
                (axle + outer, foot),
                (axle + inner, foot),
                *arc((axle, m.wheel_radius), inner, 0.0, math.pi, steps=5),
                (axle - inner, foot),
            ]
            wide.add(place(profile(pts, 0.07), (0, side * (fender_hw + 0.005), 0)), mats["paint"])
    wide.object("skirts_3", root)


def hoods(root, m: CarMetrics, mats):
    x_front = m.bonnet_end if m.bonnet_end is not None else (m.length / 2 - 0.12)
    x_rear = m.bonnet_start if m.bonnet_start is not None else (m.cabin_front + 0.08)
    span = max(0.32, x_front - x_rear)
    cx = (x_front + x_rear) / 2
    cz = m.hood
    width = m.nose * 1.4 if m.nose else (m.half_width - 0.18) * 2
    angle = m.bonnet_slope

    # Variant 0: Empty stock bonnet (keeps sculpted Poly Pro Universe hood)
    empty("hood_0", root)

    # Variant 1: Sculpted Rally Power-Dome Scoop (base extends 3cm into BVH-measured bonnet surface)
    scoop = Builder()
    scoop_l = min(0.55, span * 0.56)
    scoop_w = min(0.54, width * 0.44)
    pts = [
        (-scoop_l * 0.55, 0.0),
        (-scoop_l * 0.1, 0.095),
        (scoop_l * 0.48, 0.09),
        (scoop_l * 0.48, -0.035),
        (-scoop_l * 0.55, -0.035),
    ]
    scoop.add(place(profile(pts, scoop_w / 2, bevel=0.018), (cx, 0, cz), ("Y", angle)), mats["paint"])
    scoop.add(box((0.04, scoop_w * 0.78, 0.06), (cx + scoop_l * 0.46, 0, cz + 0.038), rot=("Y", angle)), mats["trim"])
    scoop.object("hood_1", root)

    # Variant 2: Vented Track Louvers (embedded flush into bonnet slope)
    vent = Builder()
    for side in (1, -1):
        for offset in (-span * 0.14, span * 0.14):
            vz = cz - offset * math.tan(angle)
            vent.add(
                box((span * 0.22, width * 0.22, 0.055), (cx + offset, side * width * 0.24, vz), rot=("Y", angle + 0.08), bevel=0.008),
                mats["trim"],
            )
    vent.add(box((span * 0.60, width * 0.11, 0.06), (cx, 0, cz), rot=("Y", angle), bevel=0.01), mats["paint"])
    vent.object("hood_2", root)

    # Variant 3: Outlaw Chrome V8 Supercharger Blower
    blower = Builder()
    bx = cx + span * 0.02
    bz = cz + 0.035
    bw = min(0.38, width * 0.34)
    bl = min(0.42, span * 0.55)
    blower.add(box((bl, bw, 0.15), (bx, 0, bz), bevel=0.015, rot=("Y", angle)), mats["trim"])
    blower.add(box((bl * 0.9, bw * 0.88, 0.10), (bx + 0.015, 0, bz + 0.095), bevel=0.015, rot=("Y", angle)), mats["chrome"])
    blower.add(cylinder(0.06, 0.035, 10, (bx + bl * 0.44, 0, bz), axis="X"), mats["chrome"])
    for y_off in (-bw * 0.26, 0.0, bw * 0.26):
        blower.add(cylinder(0.038, 0.055, 8, (bx + bl * 0.45, y_off, bz + 0.095), axis="X"), mats["caliper"])
    blower.object("hood_3", root)


def spoilers(root, m: CarMetrics, mats):
    x, z = m.tail_edge
    post_z = m.spoiler_post_z if m.spoiler_post_z is not None else z
    width = (m.fender_half_width or m.half_width) * 1.56

    if m.has_stock_spoiler:
        stock = Builder()
        wing_z = max(z, post_z) + 0.048
        post_bot = post_z - 0.04
        post_top = wing_z - 0.012
        stock.add(_tapered_wing(x - 0.02, width * 0.94, 0.20, 0.058, wing_z, 0.14), mats["paint"])
        for y in (width * 0.30, -width * 0.30):
            stock.add(box((0.085, 0.042, max(0.04, post_top - post_bot)), (x, y, (post_bot + post_top) / 2)), mats["trim"])
        stock.object("spoiler_0", root)

    # Variant 1: Contoured Street Ducktail Lip (seated deep into trunk lid)
    lip = Builder()
    lip.add(_tapered_wing(x - 0.03, width, 0.24, 0.075, z + 0.02, 0.32), mats["paint"])
    lip.object("spoiler_1", root)

    # Variant 2: Spoiler Delete (no node)

    # Variant 3: GT Carbon Big Wing (stanchions sink 4cm into BVH-measured trunk deck)
    wing = Builder()
    wing_z = max(z, post_z) + 0.34
    base_z = post_z - 0.04
    for y in (width * 0.30, -width * 0.30):
        wing.add(box((0.12, 0.036, wing_z - base_z), (x + 0.04, y, (base_z + wing_z) / 2)), mats["trim"])
    wing.add(_tapered_wing(x - 0.02, width + 0.12, 0.42, 0.055, wing_z, 0.20), mats["paint"])
    for y in (width / 2 + 0.07, -(width / 2 + 0.07)):
        wing.add(box((0.46, 0.03, 0.22), (x - 0.02, y, wing_z - 0.01)), mats["paint"])
    wing.object("spoiler_3", root)

    # Variant 4: Dual-Plane Swan-Neck GT Wing
    dual = Builder()
    top_z = max(z, post_z) + 0.46
    for y in (width * 0.28, -width * 0.28):
        dual.add(box((0.15, 0.036, top_z - base_z), (x + 0.05, y, (base_z + top_z) / 2)), mats["trim"])
        dual.add(box((0.18, 0.042, 0.055), (x, y, top_z - 0.03), rot=("Y", -0.25)), mats["trim"])
    dual.add(_tapered_wing(x - 0.03, width + 0.16, 0.34, 0.045, top_z - 0.13, 0.16), mats["trim"])
    dual.add(_tapered_wing(x - 0.08, width + 0.22, 0.44, 0.055, top_z, 0.24), mats["paint"])
    for y in (width / 2 + 0.12, -(width / 2 + 0.12)):
        dual.add(box((0.50, 0.032, 0.32), (x - 0.06, y, top_z - 0.06)), mats["trim"])
        dual.add(box((0.46, 0.038, 0.14), (x - 0.06, y, top_z)), mats["paint"])
    dual.object("spoiler_4", root)


def mirrors(root, m: CarMetrics, mats):
    mx, mz = m.mirror_at if m.mirror_at else (m.cabin_front - 0.12, m.belt + 0.04)
    hw = m.fender_half_width or m.half_width
    my = m.mirror_mount_y if m.mirror_mount_y is not None else (hw * 0.90)
    out_y = max(my + 0.10, hw + 0.06)

    # Variant 0: Chunky toy stock side mirrors on procedural player cabs, or empty when FBX/built-in
    if m.has_stock_mirrors:
        stock_m = Builder()
        stock_out = max(out_y, 1.02)
        for side in (1, -1):
            base = (mx + 0.03, side * (my - 0.05), mz - 0.01)
            head = (mx - 0.03, side * stock_out, mz + 0.035)
            stock_m.add(beam(base, head, 0.022), mats["trim"])
            stock_m.add(box((0.10, 0.13, 0.085), head, bevel=0.015), mats["trim"])
            stock_m.add(box((0.012, 0.10, 0.062), (head[0] - 0.048, head[1], head[2])), mats["chrome"])
        stock_m.object("mirrors_0", root)
    else:
        empty("mirrors_0", root)

    # Variant 1: Aero Teardrop Bullet Mirrors
    aero = Builder()
    for side in (1, -1):
        base = (mx + 0.04, side * (my - 0.06), mz - 0.02)
        head = (mx - 0.02, side * out_y, mz + 0.04)
        aero.add(beam(base, head, 0.024), mats["paint"])
        aero.add(box((0.16, 0.10, 0.075), head, bevel=0.032), mats["paint"])
        aero.add(box((0.012, 0.075, 0.052), (head[0] - 0.08, head[1], head[2])), mats["chrome"])
    aero.object("mirrors_1", root)

    # Variant 2: GT Carbon Twin-Stalk Mirrors
    gt = Builder()
    for side in (1, -1):
        for dz in (-0.035, 0.01):
            gt.add(beam((mx + 0.04, side * (my - 0.06), mz + dz), (mx - 0.02, side * (out_y + 0.04), mz + 0.05), 0.018), mats["trim"])
        head = (mx - 0.03, side * (out_y + 0.05), mz + 0.05)
        gt.add(box((0.12, 0.15, 0.072), head, bevel=0.018), mats["trim"])
        gt.add(box((0.012, 0.12, 0.05), (head[0] - 0.06, head[1], head[2])), mats["chrome"])
    gt.object("mirrors_2", root)

    # Variant 3: Chrome Fender-Mount JDM Stalks
    jdm = Builder()
    fx = min(m.length / 2 - 0.48, m.front_axle + 0.06) if not m.nose else mx + 0.25
    fz = m.hood + 0.02 if not m.nose else mz
    for side in (1, -1):
        base = (fx, side * (hw * 0.72), fz - 0.04)
        head = (fx - 0.04, side * (hw * 0.86), fz + 0.13)
        jdm.add(beam(base, head, 0.022), mats["chrome"])
        jdm.add(box((0.11, 0.12, 0.08), head, bevel=0.02), mats["trim"])
        jdm.add(box((0.012, 0.095, 0.056), (head[0] - 0.056, head[1], head[2])), mats["chrome"])
    jdm.object("mirrors_3", root)


def roof_scoops(root, m: CarMetrics, mats):
    empty("roofScoop_0", root)

    if m.open_top:
        rx = m.cabin_rear - 0.15
        rz = m.belt + 0.01
        rw = (m.fender_half_width or m.half_width) * 0.62
        v1 = Builder()
        v1.add(box((0.34, 0.40, 0.18), (rx, 0, rz + 0.07), bevel=0.04), mats["paint"])
        v1.add(box((0.04, 0.30, 0.09), (rx + 0.16, 0, rz + 0.07)), mats["trim"])
        v1.object("roofScoop_1", root)

        v2 = Builder()
        for side in (1, -1):
            v2.add(box((0.14, 0.26, 0.24), (rx, side * rw * 0.54, rz + 0.10), bevel=0.04), mats["chrome"])
            v2.add(box((0.10, 0.16, 0.16), (rx, side * rw * 0.54, rz + 0.07), bevel=0.02), mats["trim"])
        v2.object("roofScoop_2", root)

        v3 = Builder()
        v3.add(box((0.12, (m.fender_half_width or m.half_width) * 1.35, 0.075), (rx, 0, rz + 0.25), bevel=0.02), mats["trim"])
        for side in (1, -1):
            v3.add(beam((rx, side * rw, rz - 0.03), (rx, side * rw * 0.9, rz + 0.25), 0.045), mats["trim"])
        for ly in (-0.34, -0.11, 0.11, 0.34):
            v3.add(cylinder(0.052, 0.05, 8, (rx + 0.05, ly, rz + 0.31), axis="X"), mats["light_head"])
        v3.object("roofScoop_3", root)
        return

    sign_x = m.sign_at[0] if m.sign_at else (m.cabin_front + m.cabin_rear) / 2
    roof_z = m.roof_scoop_z if m.roof_scoop_z is not None else (m.roof_top_z if m.roof_top_z is not None else m.roof)
    slope = m.roof_scoop_slope
    ahead = m.cabin_front - m.screen_run - 0.12
    sx = min(ahead, max(sign_x + 0.36, (ahead + sign_x) / 2))
    rw = min(0.54, ((m.fender_half_width or m.half_width) - 0.20) * 0.85)

    # Variant 1: Rally Roof Scoop (seated into BVH-measured curved roof + slope)
    v1 = Builder()
    v1.add(box((0.44, rw, 0.14), (sx, 0, roof_z + 0.02), bevel=0.035, rot=("Y", slope)), mats["paint"])
    v1.add(box((0.04, rw * 0.76, 0.075), (sx + 0.21, 0, roof_z + 0.035 - 0.21 * math.tan(slope)), rot=("Y", slope)), mats["trim"])
    v1.object("roofScoop_1", root)

    # Variant 2: Twin Carbon Roof Vents
    v2 = Builder()
    for side in (1, -1):
        v2.add(box((0.40, rw * 0.40, 0.11), (sx, side * rw * 0.45, roof_z + 0.015), bevel=0.025, rot=("Y", slope)), mats["trim"])
        v2.add(box((0.04, rw * 0.28, 0.055), (sx + 0.19, side * rw * 0.45, roof_z + 0.025 - 0.19 * math.tan(slope)), rot=("Y", slope)), mats["paint"])
    v2.object("roofScoop_2", root)

    # Variant 3: Outlaw Roof Rack + Rally Lightbar
    v3 = Builder()
    bar_w = ((m.fender_half_width or m.half_width) - 0.18) * 1.85
    v3.add(box((0.16, bar_w, 0.07), (sx + 0.04, 0, roof_z + 0.015), bevel=0.018, rot=("Y", slope)), mats["trim"])
    for ly in (-bar_w * 0.34, -bar_w * 0.12, bar_w * 0.12, bar_w * 0.34):
        v3.add(cylinder(0.058, 0.06, 10, (sx + 0.10, ly, roof_z + 0.075), axis="X"), mats["trim"])
        v3.add(cylinder(0.042, 0.065, 10, (sx + 0.108, ly, roof_z + 0.075), axis="X"), mats["light_head"])
    v3.object("roofScoop_3", root)


def exhaust_base(m: CarMetrics):
    if m.exhaust_at:
        return m.exhaust_at
    return (-m.length / 2 - 0.02, -(m.half_width * 0.56), m.bottom + 0.04)


def exhausts(root, m: CarMetrics, mats):
    x, y, z = exhaust_base(m)
    abs_y = abs(y)
    # Rear pipe tips always sit at x - 0.09 (5mm ahead of fx_exhaust_* anchor) while forward shafts extend
    # cleanly past rear_valance_x into the underbody so tips never float or sink inside overhanging bumpers.
    pipe_len = max(0.50, ((m.rear_valance_x or (x + 0.02)) - (x - 0.09)) + 0.25)
    cx = (x - 0.09) + pipe_len / 2

    # Variant 0: Empty on EVs; twin chrome tailpipes otherwise (tips at x - 0.09)
    if m.electric:
        empty("exhaust_0", root)
    else:
        stock = Builder()
        for side in (1, -1):
            stock.add(cylinder(0.046, pipe_len, 10, (cx, side * abs_y, z), axis="X"), mats["chrome"])
            stock.add(cylinder(0.031, pipe_len + 0.01, 10, (cx, side * abs_y, z), axis="X"), mats["tyre"])
        stock.object("exhaust_0", root)

    # Variant 1: Single Chrome Oval Cannon
    oval = Builder()
    for radius, length, mat_name in ((0.072, pipe_len, "chrome"), (0.052, pipe_len + 0.01, "tyre")):
        tip = cylinder(radius, length, 12, axis="X")
        bmesh.ops.scale(tip, vec=(1, 1.42, 1), verts=tip.verts)
        oval.add(place(tip, (cx, y, z + 0.01)), mats[mat_name])
    oval.object("exhaust_1", root)

    # Variant 2: Quad GT Titanium Dual-Pair Pipes
    quad_ex = Builder()
    for side in (1, -1):
        for dy in (-0.058, 0.058):
            py = side * abs_y + dy
            quad_ex.add(cylinder(0.042, pipe_len, 10, (cx, py, z + 0.01), axis="X"), mats["chrome"])
            quad_ex.add(cylinder(0.028, pipe_len + 0.01, 10, (cx, py, z + 0.01), axis="X"), mats["tyre"])
    quad_ex.object("exhaust_2", root)

    # Variant 3: Twin Angled Street Cannons
    angled = Builder()
    for side in (1, -1):
        outer = cylinder(0.065, pipe_len, 12, axis="X")
        inner = cylinder(0.046, pipe_len + 0.01, 12, axis="X")
        rot = ("Z", side * 0.24)
        angled.add(place(outer, (cx, side * abs_y, z + 0.02), rot), mats["chrome"])
        angled.add(place(inner, (cx, side * abs_y, z + 0.02), rot), mats["tyre"])
    angled.object("exhaust_3", root)


def exhaust_anchors(m: CarMetrics):
    x, y, z = exhaust_base(m)
    tip_x = x - 0.095
    abs_y = abs(y)
    return {
        "exhaust_0_l": (tip_x, abs_y, z),
        "exhaust_0_r": (tip_x, -abs_y, z),
        "exhaust_1_l": (tip_x, y, z + 0.01),
        "exhaust_1_r": (tip_x, y, z + 0.01),
        "exhaust_2_l": (tip_x, abs_y, z + 0.01),
        "exhaust_2_r": (tip_x, -abs_y, z + 0.01),
        "exhaust_3_l": (tip_x, abs_y, z + 0.02),
        "exhaust_3_r": (tip_x, -abs_y, z + 0.02),
    }


def _spokes(builder, count, size, reach, face, angle, mat):
    for k in range(count):
        arm = place(box(size), (reach, 0, 0))
        builder.add(place(arm, (0, face, 0), ("Y", angle + k * 2 * math.pi / count)), mat)


def _rim_builder(variant: int, faces: tuple[int, ...], width: float, scale: float, mats, disc=False):
    b = Builder()
    for side in faces:
        face = side * width * 0.42
        if variant == 0:
            if disc:
                b.add(cylinder(0.31 * scale, 0.018, 14, (0, face, 0), axis="Y"), mats["rim"])
                b.add(cylinder(0.08 * scale, 0.028, 6, (0, face + side * 0.008, 0), axis="Y"), mats["trim"])
            else:
                b.add(cylinder(0.29 * scale, 0.014, 14, (0, face, 0), axis="Y"), mats["rim"])
                b.add(cylinder(0.24 * scale, 0.014, 14, (0, face + side * 0.005, 0), axis="Y"), mats["tyre"])
                _spokes(b, 5, (0.21 * scale, 0.024, 0.065 * scale), 0.145 * scale, face + side * 0.014, 0.0, mats["rim"])
                b.add(cylinder(0.068 * scale, 0.028, 8, (0, face + side * 0.018, 0), axis="Y"), mats["chrome"])
        elif variant == 1:
            # Deep Dish
            b.add(cylinder(0.295 * scale, 0.024, 14, (0, face + side * 0.004, 0), axis="Y", radius_top=0.255 * scale), mats["chrome"])
            b.add(cylinder(0.21 * scale, 0.014, 12, (0, face + side * 0.016, 0), axis="Y"), mats["rim"])
            _spokes(b, 6, (0.18 * scale, 0.02, 0.032 * scale), 0.135 * scale, face + side * 0.020, 0.0, mats["chrome"])
            b.add(cylinder(0.06 * scale, 0.028, 6, (0, face + side * 0.024, 0), axis="Y"), mats["tyre"])
        elif variant == 2:
            # Split Six
            b.add(cylinder(0.29 * scale, 0.012, 14, (0, face, 0), axis="Y"), mats["tyre"])
            b.add(cylinder(0.27 * scale, 0.016, 14, (0, face + side * 0.004, 0), axis="Y"), mats["trim"])
            for offset in (-0.09, 0.09):
                _spokes(b, 6, (0.22 * scale, 0.022, 0.026 * scale), 0.145 * scale, face + side * 0.016, offset, mats["rim"])
            b.add(cylinder(0.068 * scale, 0.028, 6, (0, face + side * 0.022, 0), axis="Y"), mats["chrome"])
        elif variant == 3:
            # Wire Wheels
            wire_rim(b, face, side, scale, mats, segments=12)
        elif variant == 4:
            # Apex 6-Spoke Concave Tuner
            b.add(cylinder(0.30 * scale, 0.014, 14, (0, face + side * 0.002, 0), axis="Y"), mats["rim"])
            b.add(cylinder(0.255 * scale, 0.012, 12, (0, face + side * 0.008, 0), axis="Y"), mats["tyre"])
            _spokes(b, 6, (0.23 * scale, 0.026, 0.05 * scale), 0.145 * scale, face + side * 0.018, 0.25, mats["rim"])
            b.add(cylinder(0.07 * scale, 0.032, 6, (0, face + side * 0.022, 0), axis="Y"), mats["chrome"])
        elif variant == 5:
            # Euro Mesh
            b.add(cylinder(0.30 * scale, 0.02, 12, (0, face + side * 0.003, 0), axis="Y"), mats["chrome"])
            b.add(cylinder(0.26 * scale, 0.014, 10, (0, face + side * 0.008, 0), axis="Y"), mats["tyre"])
            for offset in (-0.11, 0.11):
                _spokes(b, 6, (0.21 * scale, 0.02, 0.018 * scale), 0.14 * scale, face + side * 0.016, offset, mats["rim"])
            b.add(cylinder(0.072 * scale, 0.03, 6, (0, face + side * 0.022, 0), axis="Y"), mats["chrome"])
        else:
            # Variant 6: Aero Turbofan Rally Disc
            b.add(cylinder(0.305 * scale, 0.018, 12, (0, face + side * 0.008, 0), axis="Y"), mats["rim"])
            b.add(cylinder(0.28 * scale, 0.022, 12, (0, face + side * 0.012, 0), axis="Y"), mats["trim"])
            _spokes(b, 8, (0.24 * scale, 0.024, 0.032 * scale), 0.145 * scale, face + side * 0.016, 0.35, mats["rim"])
            b.add(cylinder(0.09 * scale, 0.034, 6, (0, face + side * 0.024, 0), axis="Y"), mats["chrome"])
    return b


def build_wheels_and_rims(root, m: CarMetrics, mats):
    ensure_kit_materials(mats)
    scale = m.wheel_radius / 0.45
    width = m.tyre_width
    radius = m.wheel_radius
    track = m.track

    def make_tyre_mesh(faces: tuple[int, ...], name: str):
        wb = Builder()
        wb.add(_lathed_tyre(radius, width, faces), mats["tyre"])
        for side in faces:
            face = side * width * 0.42
            wb.add(cylinder(radius * 0.56, 0.018, 10, (0, face - side * 0.032, 0), axis="Y"), mats["rotor"])
            wb.add(
                box((radius * 0.24, 0.05, radius * 0.34), (radius * 0.28, face - side * 0.025, radius * 0.12)),
                mats["caliper"],
            )
        mesh = wb.object(name).data
        bpy.data.objects.remove(bpy.data.objects[name])
        return mesh

    single_tyre = make_tyre_mesh((1,), f"{root.name}_wheel_shared")
    single_rims = {}
    for variant in range(7):
        obj = _rim_builder(variant, (1,), width, scale, mats, m.disc_rims).object(f"_tmp_rim_{variant}")
        single_rims[variant] = obj.data
        bpy.data.objects.remove(obj)

    pairs = ((track, "l"), (-track, "r"))
    for axle, tag in ((m.front_axle, "f"), (m.rear_axle, "r")):
        slots = ((0, "l"),) if tag == "f" and m.nose else pairs
        for y, label in slots:
            loc = (axle, y, radius)
            parent = empty(f"steer_f{label}", root, loc) if tag == "f" else root
            twin = y == 0
            w_mesh = make_tyre_mesh((1, -1), f"_tmp_trike_w_{label}") if twin else single_tyre
            wheel_obj = bpy.data.objects.new(f"wheel_{tag}{label}", w_mesh)
            bpy.context.scene.collection.objects.link(wheel_obj)
            wheel_obj.parent = parent
            wheel_obj.location = (0, 0, 0) if tag == "f" else loc
            wheel_obj.rotation_euler = (0, 0, 0 if y >= 0 else math.pi)
            corner = f"{tag}{label}"
            for variant in range(7):
                if twin:
                    rm = _rim_builder(variant, (1, -1), width, scale, mats, m.disc_rims).object(f"rims_{variant}_{corner}", wheel_obj)
                else:
                    rm = bpy.data.objects.new(f"rims_{variant}_{corner}", single_rims[variant])
                    bpy.context.scene.collection.objects.link(rm)
                    rm.parent = wheel_obj


def _classify_decal_face(center, max_abs_y, normal, m: CarMetrics):
    """Assign each painted polygon to one UV1 island (SIDE_L, SIDE_R, TOP, REAR, FRONT, or PLAIN) per polygon."""
    fhw = m.fender_half_width or m.half_width
    if max_abs_y > fhw + 0.015:
        return "PLAIN"
    nx, ny, nz = (abs(c) for c in normal)
    on_outer_fender = center[2] < m.belt - 0.05 and abs(center[1]) >= fhw * 0.82 and ny >= 0.55
    if ny >= nx * 1.15 and (ny >= nz or on_outer_fender):
        if center[1] * normal[1] <= 0.0 or abs(center[1]) < fhw * 0.62:
            return "PLAIN"
        return "SIDE_L" if normal[1] > 0 else "SIDE_R"
    if nz >= nx:
        return "TOP"
    return "REAR" if normal[0] < 0 else "FRONT"


def decal_uv(point, normal, m: CarMetrics, zone=None):
    x, y, z = point
    if zone is None:
        zone = _classify_decal_face(point, abs(y), normal, m)
    if zone == "PLAIN":
        return (0.01, 0.76)
    half_len = m.length / 2 + DECAL_PAD
    along = min(max((x + half_len) / (2 * half_len), 0.002), 0.998)
    across = min(max((y + m.half_width) / (2 * m.half_width), 0.004), 0.996)
    if zone == "SIDE_L":
        height = min(max(0.50 + (z - m.band_z) / 2.0, 0.004), 0.996)
        return (1 - along, height * 0.375)
    if zone == "SIDE_R":
        height = min(max(0.50 + (z - m.band_z) / 2.0, 0.004), 0.996)
        return (along, 0.375 + height * 0.375)
    if zone == "TOP":
        return (1 - along, 0.75 + across * 0.125)
    face = min(max((z - m.bottom) / max(0.8, m.belt - m.bottom + 0.3), 0.004), 0.996)
    if zone == "REAR":
        return (across * 0.5, 0.875 + face * 0.125)
    return (0.5 + (1 - across) * 0.5, 0.875 + face * 0.125)


def decal_space(obj, root):
    """Painted meshes, plus the body and the parts that merge into it, which must share its attributes."""
    if any(m and m.name.startswith("paint_") for m in obj.data.materials):
        return True
    top = obj
    while top.parent is not None and top.parent is not root:
        top = top.parent
    return top.name == "body" or PART_NODE.match(top.name) is not None


def unwrap_car(root, m: CarMetrics):
    bpy.context.view_layer.update()
    seen_meshes = set()
    for obj in descendants(root):
        if obj.type != "MESH" or not decal_space(obj, root):
            continue
        mesh = obj.data
        if mesh in seen_meshes:
            continue
        seen_meshes.add(mesh)
        while mesh.uv_layers:
            mesh.uv_layers.remove(mesh.uv_layers[0])
        matrix = obj.matrix_world
        turn = matrix.to_3x3()
        layers = [mesh.uv_layers.new(name="atlas"), mesh.uv_layers.new(name="decal")]
        for poly in mesh.polygons:
            mat = mesh.materials[poly.material_index]
            painted = bool(mat and mat.name.startswith("paint_"))
            normal = (turn @ poly.normal).normalized()
            center = matrix @ poly.center
            max_abs_y = max(
                (abs((matrix @ mesh.vertices[mesh.loops[index].vertex_index].co)[1]) for index in poly.loop_indices),
                default=0.0,
            )
            zone = _classify_decal_face(center, max_abs_y, normal, m) if painted else None
            for index in poly.loop_indices:
                point = matrix @ mesh.vertices[mesh.loops[index].vertex_index].co
                uv = decal_uv(point, normal, m, zone) if painted else (0.0, 0.0)
                for layer in layers:
                    layer.data[index].uv = uv
