"""Parametric NFS-style body-kit, wheel, caliper, and UV helpers shared by cabbie.py and vehicles.py."""

import math
from dataclasses import dataclass

import bmesh
import bpy
from mathutils import Vector

from contract import PART_NODE
from common import (
    Builder,
    arc,
    ball,
    beam,
    big_wing,
    box,
    cylinder,
    decal,
    descendants,
    empty,
    lamp,
    material,
    place,
    profile,
    quad,
    rect,
    spoke,
    tyre,
    wire_rim,
)

PLATE = (0.46, 0.12)
DECAL_PAD = 0.15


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
    spoiler_at: tuple | None = None
    has_stock_spoiler: bool = False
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
        return self.half_width - self.tyre_width / 2 + 0.035


def ensure_kit_materials(mats):
    mats.setdefault("rotor", material("rotor", "#8B929B", 0.35, 0.75))
    mats.setdefault("caliper", material("caliper", "#D62828", 0.35, 0.35))
    return mats


def add_plate(builder, x, z, facing, mats):
    plate_w, plate_h = PLATE
    plate = rect(-plate_w / 2, -plate_h / 2, plate_w / 2, plate_h / 2)
    right = (0, 1, 0) if facing > 0 else (0, -1, 0)
    builder.add(decal((x, 0, z), right, (0, 0, 1), plate), mats["plate"])


def front_bumpers(root, m: CarMetrics, mats):
    front = m.length / 2
    hw = m.nose if m.nose else m.half_width
    z_base = m.bottom + 0.12
    pz = m.front_plate_z if m.front_plate_z is not None else (m.arch_top + 0.11 if m.nose else z_base + 0.04)
    p_x_base = front + 0.01 if m.nose else front + 0.255 + m.plate_out_front

    # Variant 0: Stock bumper
    stock = Builder()
    if m.nose:
        stock.add(box((0.12, hw * 2 + 0.06, 0.14), (front - 0.02, 0, m.bottom + 0.08), bevel=0.03), mats["trim"])
        add_plate(stock, p_x_base, pz, 1, mats)
    else:
        stock.add(
            box((0.22, hw * 2 + 0.04, 0.24), (front + 0.11 + m.plate_out_front, 0, z_base + 0.02), bevel=0.05),
            mats["paint"],
        )
        stock.add(box((0.24, hw * 2 - 0.08, 0.1), (front + 0.09 + m.plate_out_front, 0, m.bottom + 0.02), bevel=0.02), mats["trim"])
        add_plate(stock, p_x_base, pz, 1, mats)
    stock.object("frontBumper_0", root)

    # Variant 1: Sport Splitter
    sport = Builder()
    sport_w = hw * 2 + 0.08
    sport_x = front + 0.1 + m.plate_out_front
    sport.add(box((0.24, sport_w, 0.25), (sport_x, 0, z_base + 0.02), bevel=0.04), mats["paint"])
    sport.add(box((0.36, sport_w + 0.06, 0.035), (sport_x + 0.06, 0, m.bottom - 0.01)), mats["trim"])
    for side in (1, -1):
        sport.add(box((0.06, hw * 0.45, 0.11), (sport_x + 0.11, side * hw * 0.56, z_base + 0.01)), mats["trim"])
    add_plate(sport, front + 0.02 if m.nose else sport_x + 0.126, pz, 1, mats)
    sport.object("frontBumper_1", root)

    # Variant 2: GT Aero Bumper (wide intercooler intake + carbon splitter + dive canards)
    gt = Builder()
    gt_x = front + 0.12 + m.plate_out_front
    gt.add(box((0.26, sport_w + 0.04, 0.27), (gt_x, 0, z_base + 0.02), bevel=0.04), mats["paint"])
    gt.add(box((0.42, sport_w + 0.12, 0.04), (gt_x + 0.08, 0, m.bottom - 0.02)), mats["trim"])
    gt.add(box((0.08, hw * 1.1, 0.16), (gt_x + 0.1, 0, z_base - 0.01)), mats["trim"])
    gt.add(box((0.04, hw * 0.96, 0.12), (gt_x + 0.125, 0, z_base - 0.01)), mats["chrome"])
    for side in (1, -1):
        gt.add(
            box((0.18, 0.09, 0.025), (gt_x + 0.06, side * (hw + 0.06), z_base + 0.04), rot=("Y", -0.22)),
            mats["trim"],
        )
        gt.add(
            box((0.14, 0.03, 0.11), (gt_x + 0.11, side * (hw + 0.04), m.bottom + 0.03)),
            mats["trim"],
        )
    add_plate(gt, front + 0.03 if m.nose else gt_x + 0.146, pz + 0.03, 1, mats)
    gt.object("frontBumper_2", root)

    # Variant 3: Outlaw Bash Bar (tubular bull bar + skid plate + quad rally fog lamps)
    rally = Builder()
    rx = front + 0.14 + m.plate_out_front
    rally.add(box((0.2, sport_w, 0.22), (rx - 0.04, 0, z_base + 0.03), bevel=0.04), mats["paint"])
    rally.add(box((0.28, hw * 1.3, 0.05), (rx + 0.06, 0, m.bottom + 0.01), rot=("Y", -0.2)), mats["chrome"])
    bar_x = rx + 0.16
    bar_low = m.bottom + 0.04
    bar_high = min(m.hood - 0.03, z_base + 0.24)
    for y in (hw * 0.55, -hw * 0.55):
        rally.add(beam((bar_x, y, bar_low), (bar_x, y, bar_high), 0.055), mats["trim"])
    for z in (bar_low + 0.05, bar_high):
        rally.add(beam((bar_x, -hw * 0.85, z), (bar_x, hw * 0.85, z), 0.05), mats["chrome"])
    fog_span = hw * 0.58
    for fy in (-fog_span, -fog_span * 0.35, fog_span * 0.35, fog_span):
        rally.add(cylinder(0.065, 0.05, 8, (bar_x + 0.02, fy, bar_high + 0.02), axis="X"), mats["trim"])
        rally.add(cylinder(0.048, 0.055, 8, (bar_x + 0.026, fy, bar_high + 0.02), axis="X"), mats["light_head"])
    add_plate(rally, bar_x + 0.03, (bar_low + bar_high) / 2, 1, mats)
    rally.object("frontBumper_3", root)


def rear_bumpers(root, m: CarMetrics, mats):
    rear = -m.length / 2
    hw = m.half_width
    z_base = m.bottom + 0.12
    high_plate = m.rear_plate_z is not None and m.rear_plate_z > m.bottom + 0.45
    pz = m.rear_plate_z if m.rear_plate_z is not None else z_base + 0.04
    rx = rear - 0.11 - m.plate_out_rear

    def rear_plate_x(bumper_face):
        return rear - 0.012 if high_plate else bumper_face

    # Variant 0: Stock Rear Bumper
    stock = Builder()
    stock.add(box((0.22, hw * 2 + 0.04, 0.24), (rx, 0, z_base + 0.02), bevel=0.05), mats["paint"])
    stock.add(box((0.24, hw * 2 - 0.08, 0.1), (rx + 0.02, 0, m.bottom + 0.02), bevel=0.02), mats["trim"])
    add_plate(stock, rear_plate_x(rx - 0.122), pz, -1, mats)
    stock.object("rearBumper_0", root)

    # Variant 1: Sport Diffuser
    diff = Builder()
    diff.add(box((0.24, hw * 2 + 0.04, 0.25), (rx - 0.01, 0, z_base + 0.02), bevel=0.04), mats["paint"])
    diff.add(box((0.32, hw * 1.75, 0.05), (rx - 0.02, 0, m.bottom)), mats["trim"])
    for k in (-0.45, -0.15, 0.15, 0.45):
        diff.add(box((0.28, 0.025, 0.12), (rx - 0.03, k * hw, m.bottom + 0.06)), mats["trim"])
    add_plate(diff, rear_plate_x(rx - 0.135), pz, -1, mats)
    diff.object("rearBumper_1", root)

    # Variant 2: GT Track Diffuser (twin tunnels + end fins + tow hook)
    gt = Builder()
    gt.add(box((0.25, hw * 2 + 0.08, 0.26), (rx - 0.02, 0, z_base + 0.02), bevel=0.04), mats["paint"])
    gt.add(box((0.38, hw * 1.88, 0.045), (rx - 0.05, 0, m.bottom - 0.01)), mats["trim"])
    for k in (-0.58, -0.22, 0.22, 0.58):
        gt.add(box((0.34, 0.03, 0.15), (rx - 0.06, k * hw, m.bottom + 0.06)), mats["trim"])
    for side in (1, -1):
        gt.add(box((0.2, 0.04, 0.18), (rx - 0.03, side * (hw + 0.03), z_base)), mats["trim"])
    gt.add(box((0.09, 0.07, 0.025), (rx - 0.16, 0.32 * hw, m.bottom + 0.07)), mats["caliper"])
    add_plate(gt, rear_plate_x(rx - 0.15), pz, -1, mats)
    gt.object("rearBumper_2", root)

    # Variant 3: Widebody Valance
    wide = Builder()
    wide.add(box((0.28, hw * 2 + 0.16, 0.28), (rx - 0.03, 0, z_base + 0.02), bevel=0.04), mats["paint"])
    wide.add(box((0.36, hw * 1.9, 0.06), (rx - 0.05, 0, m.bottom - 0.01)), mats["trim"])
    for side in (1, -1):
        wide.add(box((0.24, 0.12, 0.24), (rx + 0.02, side * (hw + 0.04), z_base + 0.02)), mats["paint"])
        wide.add(box((0.18, 0.05, 0.14), (rx - 0.05, side * hw * 0.5, m.bottom + 0.08)), mats["trim"])
    add_plate(wide, rear_plate_x(rx - 0.175), pz, -1, mats)
    wide.object("rearBumper_3", root)


def skirts(root, m: CarMetrics, mats):
    arch = m.wheel_radius + 0.1
    span_front = (m.cabin_front + 0.05 if m.nose else m.front_axle - arch) - 0.02
    span_rear = m.rear_axle + arch + 0.02
    length = max(0.5, span_front - span_rear)
    centre = (span_front + span_rear) / 2
    hw = m.half_width
    z_sill = m.bottom + 0.04

    # Variant 0: Stock rubbing strip
    stock = Builder()
    for side in (1, -1):
        stock.add(box((length, 0.06, 0.12), (centre, side * (hw - 0.005), z_sill), bevel=0.015), mats["trim"])
    stock.object("skirts_0", root)

    # Variant 1: Sport Skirts
    sport = Builder()
    for side in (1, -1):
        sport.add(box((length, 0.11, 0.18), (centre, side * (hw + 0.015), z_sill), bevel=0.03), mats["paint"])
        sport.add(box((length + 0.04, 0.13, 0.03), (centre, side * (hw + 0.025), m.bottom - 0.02)), mats["trim"])
    sport.object("skirts_1", root)

    # Variant 2: GT Aero Blades (carbon side blades + rear winglets)
    gt = Builder()
    for side in (1, -1):
        gt.add(box((length, 0.12, 0.17), (centre, side * (hw + 0.025), z_sill), bevel=0.03), mats["paint"])
        gt.add(box((length + 0.08, 0.18, 0.03), (centre, side * (hw + 0.05), m.bottom - 0.025)), mats["trim"])
        gt.add(box((0.2, 0.04, 0.16), (span_rear + 0.1, side * (hw + 0.11), z_sill + 0.02)), mats["trim"])
    gt.object("skirts_2", root)

    # Variant 3: Widebody Arches (boxed sill + chunky overfenders over wheels)
    wide = Builder()
    for side in (1, -1):
        wide.add(box((length + 0.06, 0.18, 0.22), (centre, side * (hw + 0.06), z_sill + 0.01), bevel=0.03), mats["paint"])
        wide.add(box((length + 0.08, 0.22, 0.04), (centre, side * (hw + 0.08), m.bottom - 0.025)), mats["trim"])
        axles = (m.rear_axle,) if m.nose else (m.rear_axle, m.front_axle)
        for axle in axles:
            outer = arch + 0.09
            inner = arch - 0.01
            foot = m.bottom + 0.01
            pts = [
                (axle - outer, foot),
                *arc((axle, m.wheel_radius), outer, steps=4),
                (axle + outer, foot),
                (axle + inner, foot),
                *arc((axle, m.wheel_radius), inner, 0.0, math.pi, steps=4),
                (axle - inner, foot),
            ]
            wide.add(place(profile(pts, 0.065), (0, side * (hw + 0.055), 0)), mats["paint"])
    wide.object("skirts_3", root)


def hoods(root, m: CarMetrics, mats):
    x_front = m.bonnet_end if m.bonnet_end is not None else (m.length / 2 - 0.08)
    x_rear = m.bonnet_start if m.bonnet_start is not None else (m.cabin_front + 0.06)
    span = max(0.32, x_front - x_rear)
    cx = (x_front + x_rear) / 2
    cz = (m.hood + m.belt) / 2 + 0.015 if not m.nose else m.hood + 0.015
    width = (m.nose * 1.6 if m.nose else (m.half_width - 0.12) * 2)
    angle = m.bonnet_slope
    panel_size = (span * 0.9, width, 0.03)

    # Variant 0: Stock Bonnet
    plain = Builder()
    plain.add(box(panel_size, (cx, 0, cz), bevel=0.012, rot=("Y", angle)), mats["paint"])
    plain.object("hood_0", root)

    # Variant 1: Scoop Bonnet
    scoop = Builder()
    scoop.add(box(panel_size, (cx, 0, cz), bevel=0.012, rot=("Y", angle)), mats["paint"])
    scoop_l = min(0.5, span * 0.55)
    scoop_w = min(0.56, width * 0.45)
    scoop.add(box((scoop_l, scoop_w, 0.1), (cx - 0.02, 0, cz + 0.045), bevel=0.035, rot=("Y", angle)), mats["paint"])
    scoop.add(box((0.035, scoop_w * 0.78, 0.055), (cx + scoop_l * 0.48, 0, cz + 0.05), rot=("Y", angle)), mats["trim"])
    scoop.object("hood_1", root)

    # Variant 2: Vented Track Bonnet
    vent = Builder()
    vent.add(box(panel_size, (cx, 0, cz), rot=("Y", angle)), mats["paint"])
    vent.add(box((span * 0.65, width * 0.14, 0.05), (cx, 0, cz + 0.02), rot=("Y", angle)), mats["paint"])
    for side in (1, -1):
        for offset in (-span * 0.14, span * 0.14):
            vent.add(
                box((span * 0.2, width * 0.24, 0.035), (cx + offset, side * width * 0.24, cz + 0.022), rot=("Y", angle + 0.1)),
                mats["trim"],
            )
    vent.object("hood_2", root)

    # Variant 3: Outlaw Chrome Supercharger Blower
    blower = Builder()
    blower.add(box(panel_size, (cx, 0, cz), rot=("Y", angle)), mats["paint"])
    bx = cx + span * 0.04
    bz = cz + 0.11
    bw = min(0.42, width * 0.36)
    bl = min(0.46, span * 0.6)
    blower.add(box((bl, bw, 0.14), (bx, 0, bz)), mats["trim"])
    blower.add(box((bl * 0.9, bw * 0.88, 0.11), (bx + 0.02, 0, bz + 0.1), bevel=0.015), mats["chrome"])
    for y_off in (-bw * 0.26, 0.0, bw * 0.26):
        blower.add(cylinder(0.042, 0.06, 6, (bx + bl * 0.46, y_off, bz + 0.1), axis="X"), mats["caliper"])
    blower.object("hood_3", root)


def spoilers(root, m: CarMetrics, mats):
    rear = -m.length / 2
    if m.has_stock_spoiler:
        stock = Builder()
        stock.add(box((0.28, m.half_width * 1.8, 0.05), (rear + 0.2, 0, m.deck + 0.2), bevel=0.02), mats["trim"])
        for y in (0.55, -0.55):
            stock.add(box((0.08, 0.06, 0.18), (rear + 0.22, y, m.deck + 0.09)), mats["trim"])
        stock.object("spoiler_0", root)

    x, z = m.tail_edge
    width = m.half_width * 1.62

    # Variant 1: Lip
    lip = Builder()
    lip.add(box((0.22, width, 0.055), (x - 0.05, 0, z + 0.025), bevel=0.02, rot=("Y", 0.3)), mats["paint"])
    lip.object("spoiler_1", root)

    # Variant 2: Spoiler Delete (no node)

    # Variant 3: Big Wing
    wing = Builder()
    big_wing(wing, x, z, width, mats["paint"], mats["trim"])
    wing.object("spoiler_3", root)

    # Variant 4: Dual-Plane Swan-Neck GT Wing
    dual = Builder()
    for y in (width * 0.28, -width * 0.28):
        dual.add(box((0.16, 0.04, 0.42), (x + 0.05, y, z + 0.21)), mats["trim"])
        dual.add(box((0.18, 0.045, 0.06), (x, y, z + 0.43), rot=("Y", -0.25)), mats["trim"])
    dual.add(box((0.36, width + 0.16, 0.045), (x - 0.04, 0, z + 0.34), rot=("Y", 0.16)), mats["trim"])
    dual.add(box((0.46, width + 0.22, 0.055), (x - 0.08, 0, z + 0.46), rot=("Y", 0.24)), mats["paint"])
    for y in (width / 2 + 0.12, -(width / 2 + 0.12)):
        dual.add(box((0.52, 0.04, 0.32), (x - 0.06, y, z + 0.4)), mats["trim"])
        dual.add(box((0.48, 0.044, 0.14), (x - 0.06, y, z + 0.46)), mats["paint"])
    dual.object("spoiler_4", root)


def mirrors(root, m: CarMetrics, mats):
    mx, mz = m.mirror_at if m.mirror_at else (m.cabin_front - 0.05, m.belt + 0.06)
    hw = m.half_width

    # Variant 0: Stock Stalk Mirrors
    stock = Builder()
    for side in (1, -1):
        base = (mx, side * (hw - 0.03), mz - 0.04)
        head = (mx - 0.05, side * (hw + 0.11), mz + 0.06)
        stock.add(beam(base, head, 0.028), mats["trim"])
        stock.add(box((0.1, 0.15, 0.11), head, bevel=0.025), mats["paint"])
        stock.add(box((0.012, 0.12, 0.08), (head[0] - 0.052, head[1], head[2])), mats["chrome"])
    stock.object("mirrors_0", root)

    # Variant 1: Aero Bullet Mirrors
    aero = Builder()
    for side in (1, -1):
        base = (mx + 0.02, side * (hw - 0.02), mz - 0.02)
        head = (mx - 0.04, side * (hw + 0.13), mz + 0.03)
        aero.add(beam(base, head, 0.026), mats["paint"])
        aero.add(box((0.16, 0.11, 0.08), head, bevel=0.035), mats["paint"])
        aero.add(box((0.012, 0.08, 0.055), (head[0] - 0.08, head[1], head[2])), mats["chrome"])
    aero.object("mirrors_1", root)

    # Variant 2: GT Carbon Twin-Stalk Mirrors
    gt = Builder()
    for side in (1, -1):
        for dz in (-0.04, 0.01):
            gt.add(beam((mx + 0.03, side * (hw - 0.02), mz + dz), (mx - 0.03, side * (hw + 0.16), mz + 0.06), 0.018), mats["trim"])
        head = (mx - 0.04, side * (hw + 0.17), mz + 0.06)
        gt.add(box((0.12, 0.16, 0.075), head), mats["trim"])
        gt.add(box((0.012, 0.13, 0.055), (head[0] - 0.06, head[1], head[2])), mats["chrome"])
    gt.object("mirrors_2", root)

    # Variant 3: Fender-Mount JDM Stalks
    jdm = Builder()
    fx = min(m.length / 2 - 0.45, m.front_axle + 0.05) if not m.nose else mx + 0.25
    fz = m.hood + 0.03 if not m.nose else mz
    for side in (1, -1):
        base = (fx, side * (hw * 0.78), fz - 0.02)
        head = (fx - 0.04, side * (hw * 0.85), fz + 0.14)
        jdm.add(beam(base, head, 0.022), mats["chrome"])
        jdm.add(box((0.11, 0.13, 0.085), head), mats["trim"])
        jdm.add(box((0.012, 0.1, 0.06), (head[0] - 0.056, head[1], head[2])), mats["chrome"])
    jdm.object("mirrors_3", root)


def roof_scoops(root, m: CarMetrics, mats):
    # Variant 0: Empty stock roof
    empty("roofScoop_0", root)

    if m.open_top:
        # Cabrio uses rear deck behind seats for roll-hoops / aero bar
        rx = m.cabin_rear + 0.15
        rz = m.belt + 0.04
        rw = m.half_width * 0.65
        v1 = Builder()
        v1.add(box((0.36, 0.42, 0.2), (rx, 0, rz + 0.1), bevel=0.04), mats["paint"])
        v1.add(box((0.04, 0.32, 0.1), (rx + 0.17, 0, rz + 0.1)), mats["trim"])
        v1.object("roofScoop_1", root)

        v2 = Builder()
        for side in (1, -1):
            v2.add(box((0.14, 0.28, 0.26), (rx, side * rw * 0.55, rz + 0.13), bevel=0.04), mats["chrome"])
            v2.add(box((0.1, 0.18, 0.18), (rx, side * rw * 0.55, rz + 0.1), bevel=0.02), mats["trim"])
        v2.object("roofScoop_2", root)

        v3 = Builder()
        v3.add(box((0.12, m.half_width * 1.4, 0.08), (rx, 0, rz + 0.28), bevel=0.02), mats["trim"])
        for side in (1, -1):
            v3.add(beam((rx, side * rw, rz), (rx, side * rw * 0.9, rz + 0.28), 0.05), mats["trim"])
        for ly in (-0.36, -0.12, 0.12, 0.36):
            v3.add(cylinder(0.055, 0.05, 8, (rx + 0.05, ly, rz + 0.34), axis="X"), mats["light_head"])
        v3.object("roofScoop_3", root)
        return

    sign_x = m.sign_at[0] if m.sign_at else (m.cabin_front - m.screen_run + m.cabin_rear + m.rear_run) / 2
    roof_z = m.roof_top_z if m.roof_top_z is not None else (m.roof + 0.11)
    # Place roof scoops slightly ahead of the TAXI sign (or behind for forward cabs)
    ahead = m.cabin_front - m.screen_run - 0.18
    sx = (ahead + sign_x - 0.18) / 2 if ahead - sign_x > 0.2 else sign_x + 0.42
    sx = min(sx, m.cabin_front - m.screen_run - 0.12)
    rw = min(0.56, (m.half_width - 0.18) * 0.9)

    # Variant 1: Rally Roof Scoop
    v1 = Builder()
    v1.add(box((0.46, rw, 0.14), (sx, 0, roof_z + 0.06), bevel=0.035), mats["paint"])
    v1.add(box((0.04, rw * 0.78, 0.08), (sx + 0.22, 0, roof_z + 0.065)), mats["trim"])
    v1.object("roofScoop_1", root)

    # Variant 2: Twin Carbon Roof Vent
    v2 = Builder()
    for side in (1, -1):
        v2.add(box((0.42, rw * 0.42, 0.11), (sx, side * rw * 0.45, roof_z + 0.045), bevel=0.025), mats["trim"])
        v2.add(box((0.04, rw * 0.3, 0.06), (sx + 0.2, side * rw * 0.45, roof_z + 0.05)), mats["paint"])
    v2.object("roofScoop_2", root)

    # Variant 3: Outlaw Roof Rack + Rally Lightbar
    v3 = Builder()
    bar_w = (m.half_width - 0.14) * 2
    v3.add(box((0.18, bar_w, 0.06), (sx + 0.04, 0, roof_z + 0.05), bevel=0.02), mats["trim"])
    for ly in (-bar_w * 0.34, -bar_w * 0.12, bar_w * 0.12, bar_w * 0.34):
        v3.add(cylinder(0.06, 0.06, 8, (sx + 0.11, ly, roof_z + 0.1), axis="X"), mats["trim"])
        v3.add(cylinder(0.045, 0.065, 8, (sx + 0.118, ly, roof_z + 0.1), axis="X"), mats["light_head"])
    v3.object("roofScoop_3", root)


def exhaust_base(m: CarMetrics):
    if m.exhaust_at:
        return m.exhaust_at
    return (-m.length / 2 - 0.12, -(m.half_width - 0.36), m.bottom + 0.05)


def exhausts(root, m: CarMetrics, mats):
    x, y, z = exhaust_base(m)
    abs_y = abs(y)

    # Variant 0: Stock (empty on EVs, twin/single round otherwise)
    if m.electric:
        empty("exhaust_0", root)
    else:
        stock = Builder()
        for side in (1, -1):
            stock.add(cylinder(0.048, 0.18, 8, (x, side * abs_y, z), axis="X"), mats["chrome"])
            stock.add(cylinder(0.032, 0.19, 8, (x, side * abs_y, z), axis="X"), mats["tyre"])
        stock.object("exhaust_0", root)

    # Variant 1: Single Chrome Oval Cannon
    oval = Builder()
    for radius, length, mat_name in ((0.075, 0.22, "chrome"), (0.055, 0.23, "tyre")):
        tip = cylinder(radius, length, 10, axis="X")
        bmesh.ops.scale(tip, vec=(1, 1.45, 1), verts=tip.verts)
        oval.add(place(tip, (x - 0.03, y, z + 0.01)), mats[mat_name])
    oval.object("exhaust_1", root)

    # Variant 2: Quad GT Titanium Dual-Pair Pipes
    quad_ex = Builder()
    for side in (1, -1):
        for dy in (-0.06, 0.06):
            py = side * abs_y + dy
            quad_ex.add(cylinder(0.044, 0.22, 8, (x - 0.03, py, z + 0.01), axis="X"), mats["chrome"])
            quad_ex.add(cylinder(0.03, 0.23, 8, (x - 0.03, py, z + 0.01), axis="X"), mats["tyre"])
    quad_ex.object("exhaust_2", root)

    # Variant 3: Twin Angled Street Cannons
    angled = Builder()
    for side in (1, -1):
        outer = cylinder(0.068, 0.26, 10, axis="X")
        inner = cylinder(0.048, 0.27, 10, axis="X")
        rot = ("Z", side * 0.26)
        angled.add(place(outer, (x - 0.04, side * abs_y, z + 0.02), rot), mats["chrome"])
        angled.add(place(inner, (x - 0.04, side * abs_y, z + 0.02), rot), mats["tyre"])
    angled.object("exhaust_3", root)


def exhaust_anchors(m: CarMetrics):
    x, y, z = exhaust_base(m)
    tip_x = x - 0.14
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
        face = side * width / 2
        if variant == 0:
            if disc:
                b.add(cylinder(0.32 * scale, 0.018, 12, (0, face, 0), axis="Y"), mats["rim"])
                b.add(cylinder(0.08 * scale, 0.028, 6, (0, face + side * 0.008, 0), axis="Y"), mats["trim"])
            else:
                b.add(cylinder(0.3 * scale, 0.012, 14, (0, face, 0), axis="Y"), mats["rim"])
                b.add(cylinder(0.25 * scale, 0.012, 14, (0, face + side * 0.006, 0), axis="Y"), mats["tyre"])
                _spokes(b, 5, (0.22 * scale, 0.026, 0.07 * scale), 0.15 * scale, face + side * 0.014, 0.0, mats["rim"])
                b.add(cylinder(0.07 * scale, 0.028, 8, (0, face + side * 0.018, 0), axis="Y"), mats["chrome"])
        elif variant == 1:
            # Deep Dish
            b.add(cylinder(0.3 * scale, 0.022, 14, (0, face + side * 0.004, 0), axis="Y", radius_top=0.26 * scale), mats["chrome"])
            b.add(cylinder(0.21 * scale, 0.014, 12, (0, face + side * 0.016, 0), axis="Y"), mats["rim"])
            _spokes(b, 6, (0.025 * scale, 0.02, 0.025 * scale), 0.14 * scale, face + side * 0.02, 0.0, mats["chrome"])
            b.add(cylinder(0.06 * scale, 0.028, 8, (0, face + side * 0.024, 0), axis="Y"), mats["tyre"])
        elif variant == 2:
            # Split Six
            b.add(cylinder(0.3 * scale, 0.012, 14, (0, face, 0), axis="Y"), mats["tyre"])
            b.add(cylinder(0.27 * scale, 0.016, 14, (0, face + side * 0.004, 0), axis="Y"), mats["trim"])
            for offset in (-0.09, 0.09):
                _spokes(b, 6, (0.23 * scale, 0.022, 0.028 * scale), 0.15 * scale, face + side * 0.016, offset, mats["rim"])
            b.add(cylinder(0.07 * scale, 0.028, 6, (0, face + side * 0.022, 0), axis="Y"), mats["chrome"])
        elif variant == 3:
            # Wire Wheels
            wire_rim(b, face, side, scale, mats, segments=10)
        elif variant == 4:
            # Apex 6-Spoke Concave Tuner
            b.add(cylinder(0.31 * scale, 0.014, 12, (0, face + side * 0.002, 0), axis="Y"), mats["rim"])
            b.add(cylinder(0.26 * scale, 0.012, 10, (0, face + side * 0.008, 0), axis="Y"), mats["tyre"])
            _spokes(b, 6, (0.24 * scale, 0.028, 0.052 * scale), 0.15 * scale, face + side * 0.018, 0.25, mats["rim"])
            b.add(cylinder(0.072 * scale, 0.032, 6, (0, face + side * 0.022, 0), axis="Y"), mats["chrome"])
        elif variant == 5:
            # Euro Mesh (10-spoke Y-mesh + chrome lip)
            b.add(cylinder(0.31 * scale, 0.02, 12, (0, face + side * 0.003, 0), axis="Y"), mats["chrome"])
            b.add(cylinder(0.265 * scale, 0.014, 10, (0, face + side * 0.008, 0), axis="Y"), mats["tyre"])
            for offset in (-0.11, 0.11):
                _spokes(b, 8, (0.22 * scale, 0.02, 0.018 * scale), 0.145 * scale, face + side * 0.016, offset, mats["rim"])
            b.add(cylinder(0.075 * scale, 0.03, 6, (0, face + side * 0.022, 0), axis="Y"), mats["chrome"])
        else:
            # Variant 6: Aero Turbofan Rally Disc
            b.add(cylinder(0.315 * scale, 0.018, 12, (0, face + side * 0.008, 0), axis="Y"), mats["rim"])
            b.add(cylinder(0.29 * scale, 0.022, 12, (0, face + side * 0.012, 0), axis="Y"), mats["trim"])
            _spokes(b, 10, (0.25 * scale, 0.024, 0.035 * scale), 0.15 * scale, face + side * 0.016, 0.35, mats["rim"])
            b.add(cylinder(0.095 * scale, 0.034, 6, (0, face + side * 0.024, 0), axis="Y"), mats["chrome"])
    return b


def build_wheels_and_rims(root, m: CarMetrics, mats):
    ensure_kit_materials(mats)
    scale = m.wheel_radius / 0.45
    width = m.tyre_width
    radius = m.wheel_radius
    track = m.track

    # Build canonical single-sided wheel + brake rotor + caliper mesh (facing +Y)
    def make_tyre_mesh(faces: tuple[int, ...], name: str):
        wb = Builder()
        wb.add(tyre(radius, width, segments=12, bevel=0.042), mats["tyre"])
        for side in faces:
            face = side * width / 2
            wb.add(cylinder(radius * 0.56, 0.02, 10, (0, face - side * 0.028, 0), axis="Y"), mats["rotor"])
            wb.add(
                box((radius * 0.24, 0.06, radius * 0.34), (radius * 0.28, face - side * 0.02, radius * 0.12)),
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
            w_mesh = make_tyre_mesh((1, -1), f"_tmp_trike_w") if twin else single_tyre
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


def decal_uv(point, normal, m: CarMetrics):
    x, y, z = point
    nx, ny, nz = (abs(c) for c in normal)
    half_len = m.length / 2 + DECAL_PAD
    along = min(max((x + half_len) / (2 * half_len), 0.0), 1.0)
    z_top = max(m.roof + 0.25, 2.0)
    height = min(max(z / z_top, 0.0), 1.0)
    across = min(max((y + m.half_width) / (2 * m.half_width), 0.0), 1.0)
    if ny >= nx and ny >= nz:
        return (1 - along, height * 0.375) if normal[1] > 0 else (along, 0.375 + height * 0.375)
    if nz >= nx:
        return (1 - along, 0.75 + across * 0.125)
    face = (z - m.bottom) / max(0.8, m.belt - m.bottom + 0.3)
    if normal[0] < 0:
        return (across * 0.5, 0.875 + min(max(face, 0.0), 1.0) * 0.125)
    return (0.5 + (1 - across) * 0.5, 0.875 + min(max(face, 0.0), 1.0) * 0.125)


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
        matrix = obj.matrix_world
        turn = matrix.to_3x3()
        layers = [mesh.uv_layers.new(name="atlas"), mesh.uv_layers.new(name="decal")]
        for poly in mesh.polygons:
            mat = mesh.materials[poly.material_index]
            painted = bool(mat and mat.name.startswith("paint_"))
            normal = (turn @ poly.normal).normalized()
            for index in poly.loop_indices:
                point = matrix @ mesh.vertices[mesh.loops[index].vertex_index].co
                uv = decal_uv(point, normal, m) if painted else (0.0, 0.0)
                for layer in layers:
                    layer.data[index].uv = uv
