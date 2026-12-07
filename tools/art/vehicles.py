import itertools
import math
import os
import sys
from dataclasses import dataclass, field

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

import bmesh  # noqa: E402
import bpy  # noqa: E402
from mathutils import Vector  # noqa: E402

import vehicle_atlas as atlas  # noqa: E402

from cabbie import export_cabbie  # noqa: E402
from common import (  # noqa: E402
    Builder,
    bake_kit_ao,
    bake_vertex_ao,
    ball,
    beam,
    big_wing,
    box,
    clear_materials,
    cylinder,
    decal,
    effect_anchors,
    empty,
    export,
    lamp,
    lettering,
    material,
    output_dir,
    place,
    profile,
    quad,
    rect,
    reset_scene,
    spoke,
    tyre,
    well,
    wheel_arch,
    wire_rim,
    wraparound_tail,
)

TAXI_YELLOW = "#FFC21A"
CHECKER_SIZE = 0.09
PLATE = (0.46, 0.12)
ATLAS_PNG = os.path.join(os.path.dirname(os.path.abspath(__file__)), "source", "vehicles_atlas.png")


@dataclass
class Shape:
    length: float
    half_width: float
    wheel_radius: float
    front_axle: float
    rear_axle: float
    belt: float
    hood: float
    deck: float
    cabin_front: float
    cabin_rear: float
    screen_run: float
    rear_run: float
    roof: float
    seat_x: float
    bottom: float = 0.3
    paint: str = TAXI_YELLOW
    round_lights: bool = False
    grille: bool = False
    spoiler: bool = False
    b_pillar: bool = True
    door: tuple = (0.0, 0.0)
    sign_color: str = "#FFD23F"
    sign_at: tuple | None = None
    nose: float | None = None
    tyre_width: float = 0.34
    rear_step: bool = False
    roof_material: str = "paint"
    handlebar: bool = False
    spoiler_at: tuple | None = None
    electric: bool = False
    open_top: bool = False
    light_bar: bool = False
    disc_rims: bool = False
    flush_handles: bool = False
    bevel: float = 0.05
    rear_plate_z: float | None = None
    extras: list = field(default_factory=list)

    @property
    def arch_top(self):
        return 2 * self.wheel_radius + 0.07

    @property
    def floor(self):
        return max(self.arch_top + 0.04, self.belt - 0.3)

    @property
    def tail_edge(self):
        if self.spoiler_at:
            return self.spoiler_at
        rear_top = self.cabin_rear + self.rear_run
        if rear_top + self.length / 2 < 0.6:
            return rear_top, self.roof + 0.11
        return -self.length / 2 + 0.25, self.deck

    @property
    def cabin_back(self):
        return max(self.cabin_rear - 0.1, -self.length / 2 + 0.03)


def materials(shape):
    return {
        "paint": material(f"paint_{shape.paint}", shape.paint, 0.35, 0.1),
        "trim": material("trim", "#2A2A30", 0.5),
        "chrome": material("chrome", "#E3E7EC", 0.2, 0.85),
        "checker_dark": material("checker_dark", "#1B1B1F", 0.6),
        "checker_light": material("checker_light", "#FFFFFF", 0.6),
        "glass": material("glass", "#1F3346", 0.1, 0.0, alpha=0.55),
        "interior": material("interior", "#2B2D33", 0.9),
        "tyre": material("tyre", "#1A1A1C", 0.95),
        "rim": material("rim", "#C8CDD3", 0.35, 0.6),
        "light_head": material("light_head", "#FFF6D8", 0.3, emission="#FFF0C0", strength=1.5),
        "light_brake": material("light_brake", "#C0101A", 0.4, emission="#FF2A2A", strength=0.3),
        "light_indicator": material("light_indicator", "#FF9A1A", 0.4),
        "light_reverse": material("light_reverse", "#F4F1E6", 0.3),
        "sign": material(f"sign_{shape.sign_color}", shape.sign_color, 0.4, emission=shape.sign_color, strength=0.6),
        "sign_text": material("sign_text", "#1B1B1F", 0.6),
        "plate": material("plate", "#F4F1E6", 0.5),
        "canvas": material("canvas", "#3E4A36", 0.95),
        "soft_top": material("soft_top", "#1E1F24", 0.95),
        "cream": material("cream", "#F4ECD8", 0.6),
        "window": material("window", "#1E2A36", 0.15),
        "platform": material("platform", "#4A4A50", 0.9),
        "crate": material("crate", "#2F6FD0", 0.7),
        "bottle": material("bottle", "#F7F7F2", 0.3),
        "stripe": material("stripe", "#2E8B57", 0.8),
        "wafer": material("wafer", "#C98B4B", 0.9),
        "scoop": material("scoop", "#FFF3E0", 0.7),
        "flake": material("flake", "#5A3A22", 0.8),
    }


def side_profile(s):
    r, b = s.wheel_radius, s.bottom
    arch_top = s.arch_top
    arch = r + 0.1
    points = [(-s.length / 2, b + 0.05)]
    for axle in (s.rear_axle,) if s.nose else (s.rear_axle, s.front_axle):
        points += [
            (axle - arch, b),
            (axle - arch * 0.75, arch_top),
            (axle + arch * 0.75, arch_top),
            (axle + arch, b),
        ]
    if s.nose:
        points += [(s.cabin_front + 0.15, b)]
    else:
        points += [(s.length / 2, b + 0.05), (s.length / 2, s.hood), (s.cabin_front + 0.15, s.belt)]
    points += [
        (s.cabin_front + 0.15, s.floor),
        (s.cabin_back, s.floor),
        (s.cabin_back, s.belt),
    ]
    if s.rear_step:
        points += [(s.cabin_back - 0.08, s.belt), (s.cabin_back - 0.08, s.deck)]
    points += [(-s.length / 2, s.deck)]
    return points, arch_top


def checker(s, builder, door_builder, mats, arch_top):
    rows = 2
    z0 = arch_top + 0.04
    size = min(CHECKER_SIZE, (s.belt - 0.05 - z0) / rows)
    start = s.cabin_back + 0.05 if s.rear_step else -s.length / 2 + 0.2
    end = s.cabin_front + 0.1
    count = int((end - start) / size)
    door_x0, door_x1 = s.door
    for side in (1, -1):
        right = (-1, 0, 0) if side > 0 else (1, 0, 0)
        for i in range(count):
            x = start + i * size
            centre = x + size / 2
            on_door = side > 0 and door_x0 < centre < door_x1
            for row in range(rows):
                dark = (i + row) % 2 == 0
                mat = mats["checker_dark" if dark else "checker_light"]
                z = z0 + row * size
                if on_door:
                    origin = (x - door_x1, 0.026, z)
                    door_builder.add(decal(origin, right, (0, 0, 1), rect(-size, 0, 0, size)), mat)
                else:
                    y = side * (s.half_width + 0.006)
                    u = -x - size if side > 0 else x
                    builder.add(decal((0, y, z), right, (0, 0, 1), rect(u, 0, u + size, size)), mat)


def cabin(s, builder, mats):
    hw = s.half_width - 0.1
    front_top = s.cabin_front - s.screen_run
    rear_top = s.cabin_rear + s.rear_run
    belt, roof = s.belt, s.roof
    builder.add(
        quad([(s.cabin_front, -hw, belt), (s.cabin_front, hw, belt), (front_top, hw, roof), (front_top, -hw, roof)]),
        mats["glass"],
    )
    if s.open_top:
        windscreen_frame(s, builder, mats, hw, front_top)
    else:
        roof_and_pillars(s, builder, mats, hw, front_top, rear_top)
    interior(s, builder, mats, hw)


def windscreen_frame(s, builder, mats, hw, front_top):
    for y in (hw, -hw):
        builder.add(beam((s.cabin_front, y, s.belt), (front_top, y, s.roof), 0.06), mats["paint"])
    builder.add(beam((front_top, -hw - 0.03, s.roof), (front_top, hw + 0.03, s.roof), 0.06), mats["paint"])


def roof_and_pillars(s, builder, mats, hw, front_top, rear_top):
    belt, roof = s.belt, s.roof
    rear_glass = [(s.cabin_rear, hw, belt), (s.cabin_rear, -hw, belt), (rear_top, -hw, roof), (rear_top, hw, roof)]
    builder.add(quad(rear_glass), mats["glass"])
    for y in (hw, -hw):
        builder.add(beam((s.cabin_front, y, belt), (front_top, y, roof), 0.09), mats["paint"])
        builder.add(beam((s.cabin_rear, y, belt), (rear_top, y, roof), 0.11), mats["paint"])
        if s.b_pillar:
            mid = (front_top + rear_top) / 2 - 0.15
            builder.add(beam((mid, y, belt), (mid, y, roof), 0.1), mats["paint"])
    roof_length = front_top - rear_top + 0.14
    builder.add(
        box((roof_length, hw * 2 + 0.1, 0.12), ((front_top + rear_top) / 2, 0, roof + 0.05), bevel=0.04),
        mats[s.roof_material],
    )


def interior(s, builder, mats, hw):
    belt, floor = s.belt, s.floor
    builder.add(
        box((s.cabin_front - s.cabin_rear, hw * 2, 0.03), ((s.cabin_front + s.cabin_rear) / 2, 0, floor + 0.01)),
        mats["interior"],
    )
    dash_top = belt + 0.17
    builder.add(
        box((0.3, hw * 2, dash_top - floor), (s.cabin_front - 0.2, 0, (dash_top + floor) / 2), bevel=0.03),
        mats["interior"],
    )
    back_top = belt + 0.29
    for y in (s.half_width - 0.5, -(s.half_width - 0.5)):
        builder.add(
            box((0.14, 0.42, back_top - floor), (s.seat_x - 0.25, y, (back_top + floor) / 2), bevel=0.03),
            mats["interior"],
        )
    sill_length = s.cabin_front + 0.15 - s.cabin_back
    sill_x = (s.cabin_front + 0.15 + s.cabin_back) / 2
    for side in (1, -1):
        builder.add(
            box((sill_length, 0.02, belt - floor), (sill_x, side * (s.half_width - 0.01), (belt + floor) / 2)),
            mats["paint"],
        )
        builder.add(
            box((sill_length, 0.04, belt - floor), (sill_x, side * (s.half_width - 0.04), (belt + floor) / 2)),
            mats["interior"],
        )


def headlamp(s, builder, mats, at, radius=0.15):
    x, y, z = at
    if s.round_lights:
        builder.add(cylinder(radius, 0.08, 8, (x + 0.01, y, z), axis="X"), mats["light_head"])
        builder.add(cylinder(radius + 0.03, 0.06, 8, at, axis="X"), mats["chrome"])
    else:
        builder.add(box((0.06, 0.34, 0.16), at, bevel=0.02), mats["light_head"])


def side_lamps(s, builder, mats, side, light_z):
    front, rear = s.length / 2, -s.length / 2
    y = side * (s.half_width - 0.28)
    if not s.nose:
        headlamp(s, builder, mats, (front, y, light_z))
    tail_z = s.deck - 0.16
    builder.add(box((0.06, 0.3, 0.13), (rear, y, tail_z + 0.035), bevel=0.02), mats["light_brake"])
    builder.add(box((0.06, 0.3, 0.07), (rear, y, tail_z - 0.065), bevel=0.01), mats["light_reverse"])
    builder.add(box((0.06, 0.12, 0.2), (rear, y - side * 0.24, tail_z), bevel=0.01), mats["light_indicator"])


def lights(s, builder, mats):
    front, rear = s.length / 2, -s.length / 2
    light_z = (s.hood + max(s.bottom + 0.3, 2 * s.wheel_radius - 0.05)) / 2
    if s.nose:
        headlamp(s, builder, mats, (front, 0, s.hood - 0.11), 0.1)
    if s.light_bar:
        light_bars(s, builder, mats)
    for side in (1, -1):
        if not s.light_bar:
            side_lamps(s, builder, mats, side, light_z)
        mirror = box((0.12, 0.16, 0.12), (s.cabin_front - 0.05, side * (s.half_width + 0.08), s.belt + 0.08), 0.02)
        builder.add(mirror, mats["paint"])
    bumpers = (rear - 0.13,) if s.nose else (front + 0.13, rear - 0.13)
    for x in bumpers:
        builder.add(
            box((0.24, s.half_width * 2 + 0.06, 0.22), (x, 0, s.bottom + 0.12), bevel=0.05),
            mats["trim"],
        )
    plate_w, plate_h = PLATE
    plate = rect(-plate_w / 2, -plate_h / 2, plate_w / 2, plate_h / 2)
    front_plate = (front + 0.005, s.arch_top + 0.11) if s.nose else (front + 0.255, s.bottom + 0.12)
    rear_plate = (rear - 0.005, s.rear_plate_z) if s.rear_plate_z else (rear - 0.255, s.bottom + 0.12)
    for (x, z), right in ((front_plate, (0, 1, 0)), (rear_plate, (0, -1, 0))):
        builder.add(decal((x, 0, z), right, (0, 0, 1), plate), mats["plate"])
    if s.grille:
        builder.add(box((0.05, 0.62, 0.3), (front, 0, light_z + 0.02), bevel=0.02), mats["chrome"])
        builder.add(box((0.05, 0.5, 0.22), (front + 0.012, 0, light_z + 0.02)), mats["trim"])
    strip_start = s.cabin_back if s.rear_step else rear + 0.15
    strip_end = s.cabin_front + 0.1
    for y in (1, -1):
        centre = ((strip_start + strip_end) / 2, y * (s.half_width + 0.012), s.belt - 0.03)
        builder.add(box((strip_end - strip_start, 0.03, 0.04), centre), mats["trim"])


def light_bars(s, builder, mats):
    front, rear = s.length / 2, -s.length / 2
    width = s.half_width * 2 - 0.12
    builder.add(box((0.04, width, 0.07), (front + 0.005, 0, s.hood - 0.07)), mats["light_head"])
    tail_z = s.deck - 0.1
    builder.add(box((0.04, width, 0.06), (rear - 0.005, 0, tail_z)), mats["light_brake"])
    for y in (s.half_width - 0.3, -(s.half_width - 0.3)):
        builder.add(box((0.04, 0.22, 0.05), (rear - 0.005, y, tail_z - 0.09)), mats["light_reverse"])


def exhaust_at(s):
    return -s.length / 2 - 0.05, -(s.half_width - 0.35), s.bottom + 0.05


def exhausts(s, root, mats):
    x, y, z = exhaust_at(s)
    if s.electric:
        empty("exhaust_0", root)
    else:
        Builder().add(cylinder(0.05, 0.2, 6, (x, y, z), axis="X"), mats["trim"]).object("exhaust_0", root)
    oval = Builder()
    for radius, length, mat in ((0.07, 0.2, "chrome"), (0.05, 0.21, "tyre")):
        tip = cylinder(radius, length, 8, axis="X")
        bmesh.ops.scale(tip, vec=(1, 1.45, 1), verts=tip.verts)
        oval.add(place(tip, (x - 0.02, y, z + 0.01)), mats[mat])
    oval.object("exhaust_1", root)


def anchor_points(s):
    rear = -s.length / 2
    _, pipe_y, pipe_z = exhaust_at(s)
    pipe = (rear - 0.27, pipe_y, pipe_z)
    lamp_y = s.half_width - (0.3 if s.light_bar else 0.28)
    lamp = (rear - 0.03, lamp_y, s.deck - (0.1 if s.light_bar else 0.13))
    track = s.half_width - 0.14
    return {
        "exhaust_0_l": pipe,
        "exhaust_0_r": pipe,
        "exhaust_1_l": pipe,
        "exhaust_1_r": pipe,
        "tail_l": lamp,
        "tail_r": (lamp[0], -lamp_y, lamp[2]),
        "wheel_rl": (s.rear_axle, track, 0),
        "wheel_rr": (s.rear_axle, -track, 0),
    }


def spoilers(s, root, mats):
    rear = -s.length / 2
    if s.spoiler:
        stock = Builder()
        stock.add(box((0.28, s.half_width * 1.8, 0.05), (rear + 0.2, 0, s.deck + 0.2), bevel=0.02), mats["trim"])
        for y in (0.55, -0.55):
            stock.add(box((0.08, 0.06, 0.18), (rear + 0.22, y, s.deck + 0.09)), mats["trim"])
        stock.object("spoiler_0", root)
    x, z = s.tail_edge
    width = s.half_width * 1.6
    lip = Builder()
    lip.add(box((0.22, width, 0.05), (x - 0.06, 0, z + 0.02), bevel=0.02, rot=("Y", 0.3)), mats["paint"])
    lip.object("spoiler_1", root)
    wing = Builder()
    big_wing(wing, x, z, width, mats["paint"], mats["trim"])
    wing.object("spoiler_3", root)


def dish_rim(builder, face, side, scale, mats):
    builder.add(
        cylinder(0.3 * scale, 0.02, 10, (0, face + side * 0.004, 0), axis="Y", radius_top=0.26 * scale),
        mats["chrome"],
    )
    builder.add(cylinder(0.2 * scale, 0.012, 8, (0, face + side * 0.016, 0), axis="Y"), mats["rim"])
    builder.add(cylinder(0.06 * scale, 0.03, 6, (0, face + side * 0.024, 0), axis="Y"), mats["tyre"])


def split_rim(builder, face, side, scale, mats):
    builder.add(cylinder(0.3 * scale, 0.012, 10, (0, face, 0), axis="Y"), mats["tyre"])
    builder.add(cylinder(0.27 * scale, 0.016, 10, (0, face + side * 0.004, 0), axis="Y"), mats["trim"])
    for k in range(6):
        for offset in (-0.09, 0.09):
            angle = k * 2 * math.pi / 6 + offset
            start, end = (0.06 * scale, angle), (0.26 * scale, angle)
            spoke(builder, face + side * 0.014, side, start, end, 0.035 * scale, mats["rim"])
    builder.add(cylinder(0.07 * scale, 0.03, 6, (0, face + side * 0.022, 0), axis="Y"), mats["chrome"])


RIM_DESIGNS = (dish_rim, split_rim, wire_rim)


def rims(tag, wheel_obj, radius, width, faces, mats, disc=False):
    stock = Builder()
    if disc:
        stock.add(cylinder(radius * 0.74, width + 0.02, 12, axis="Y"), mats["rim"])
        stock.add(cylinder(radius * 0.12, width + 0.04, 6, axis="Y"), mats["trim"])
    else:
        stock.add(cylinder(radius * 0.62, width + 0.02, 8, axis="Y"), mats["rim"])
        stock.add(cylinder(radius * 0.22, width + 0.06, 6, axis="Y"), mats["chrome"])
    stock.object(f"rims_0_{tag}", wheel_obj)
    for variant, design in enumerate(RIM_DESIGNS, 1):
        fitted = Builder()
        for side in faces:
            design(fitted, side * width / 2, side, radius / 0.45, mats)
        fitted.object(f"rims_{variant}_{tag}", wheel_obj)


def sign(s, builder, mats):
    x, roof_top = s.sign_at or ((s.cabin_front - s.screen_run + s.cabin_rear + s.rear_run) / 2, s.roof + 0.11)
    builder.add(box((0.18, 0.5, 0.06), (x, 0, roof_top + 0.03)), mats["trim"])
    builder.add(box((0.34, 0.92, 0.3), (x, 0, roof_top + 0.2), bevel=0.04), mats["sign"])
    for face, right in ((x + 0.172, (0, 1, 0)), (x - 0.172, (0, -1, 0))):
        lettering("TAXI", (face, 0, roof_top + 0.2), right, (0, 0, 1), 0.17, builder, mats["sign_text"])


def wheel(name, parent, loc, radius, mats, width, faces, disc):
    builder = Builder()
    builder.add(cylinder(radius, width, 10, axis="Y"), mats["tyre"])
    obj = builder.object(name, parent, loc)
    rims(name.rsplit("_", 1)[1], obj, radius, width, faces, mats, disc)
    return obj


def wheels(s, root, mats):
    track = s.half_width - 0.14
    pair = ((track, "l"), (-track, "r"))
    for axle, tag in ((s.front_axle, "f"), (s.rear_axle, "r")):
        for y, side in ((0, "l"),) if tag == "f" and s.nose else pair:
            loc = (axle, y, s.wheel_radius)
            faces = (1, -1) if y == 0 else ((1,) if y > 0 else (-1,))
            fit = (s.wheel_radius, mats, s.tyre_width, faces, s.disc_rims)
            if tag == "f":
                pivot = empty(f"steer_f{side}", root, loc)
                wheel(f"wheel_f{side}", pivot, (0, 0, 0), *fit)
            else:
                wheel(f"wheel_r{side}", root, loc, *fit)


def steering_wheel(s, root, mats):
    seat_y = -(s.half_width - 0.55)
    builder = Builder()
    if s.handlebar:
        builder.add(beam((0, -0.26, 0.04), (0, 0.26, 0.04), 0.035), mats["trim"])
        for y in (0.22, -0.22):
            builder.add(cylinder(0.025, 0.1, 6, (0, y, 0.04), axis="Y"), mats["interior"])
        builder.add(beam((0.18, 0, -0.2), (0, 0, 0.04), 0.05), mats["trim"])
    else:
        builder.add(cylinder(0.16, 0.04, 8, axis="X"), mats["trim"])
        builder.add(beam((0.18, 0, -0.12), (0, 0, 0), 0.04), mats["trim"])
    builder.object("steering_wheel", root, (s.seat_x + 0.42, seat_y, s.belt + 0.12))


def door(s, root, mats):
    x0, x1 = s.door
    hinge = (x1, s.half_width + 0.02, 0)
    builder = Builder()
    height = s.belt - 0.06 - (2 * s.wheel_radius + 0.07)
    panel = box((x1 - x0, 0.04, height), (-(x1 - x0) / 2, 0.0, 2 * s.wheel_radius + 0.07 + height / 2), bevel=0.012)
    builder.add(panel, mats["paint"])
    if s.flush_handles:
        builder.add(box((0.16, 0.012, 0.03), (-(x1 - x0) + 0.2, 0.022, s.belt - 0.12)), mats["trim"])
    else:
        builder.add(box((0.14, 0.03, 0.04), (-(x1 - x0) + 0.2, 0.03, s.belt - 0.12)), mats["chrome"])
    return builder, hinge


def nose(s, builder, mats):
    arch = s.wheel_radius + 0.06
    axle, front, rear = s.front_axle, s.length / 2, s.cabin_front + 0.05
    points = [
        (rear, s.bottom),
        (axle - arch, s.bottom),
        (axle - arch * 0.75, s.arch_top),
        (axle + arch * 0.75, s.arch_top),
        (front, s.arch_top + 0.04),
        (front, s.hood),
        (rear, s.belt + 0.28),
    ]
    builder.add(profile(points, s.nose, bevel=0.04), mats["paint"])


def panel(builder, mat, x0, x1, y, z0, z1, thickness=0.04):
    builder.add(box((x1 - x0, thickness, z1 - z0), ((x0 + x1) / 2, y, (z0 + z1) / 2)), mat)


def milk_bed(s, builder, mats):
    hw, rear = s.half_width, -s.length / 2
    front = s.cabin_back - 0.08
    for y in (hw - 0.03, -(hw - 0.03)):
        builder.add(box((front - rear, 0.05, 0.12), ((front + rear) / 2, y, s.deck + 0.06)), mats["trim"])
    builder.add(box((0.05, hw * 2, 0.12), (rear + 0.03, 0, s.deck + 0.06)), mats["trim"])
    for x in (front - 0.3, front - 0.8, front - 1.3):
        for y in (0.24, -0.24):
            builder.add(box((0.44, 0.4, 0.26), (x, y, s.deck + 0.13)), mats["crate"])
            for dx in (0.1, -0.1):
                for dy in (0.09, -0.09):
                    builder.add(box((0.08, 0.08, 0.2), (x + dx, y + dy, s.deck + 0.26)), mats["bottle"])
    top = s.roof + 0.15
    for x in (front - 0.03, rear + 0.06):
        for y in (hw - 0.05, -(hw - 0.05)):
            builder.add(box((0.05, 0.05, top - s.deck), (x, y, (top + s.deck) / 2)), mats["trim"])
    canopy_front = s.cabin_rear + s.rear_run
    stripes = 6
    width = (canopy_front - rear + 0.04) / stripes
    for i in range(stripes):
        x = rear - 0.04 + (i + 0.5) * width
        mat = mats["stripe" if i % 2 == 0 else "cream"]
        builder.add(box((width, hw * 2 + 0.12, 0.05), (x, 0, top)), mat)
        for y in (hw + 0.05, -(hw + 0.05)):
            builder.add(box((width, 0.02, 0.14), (x, y, top - 0.09)), mat)


def ice_cream_box(s, builder, mats):
    hw, rear = s.half_width, -s.length / 2
    front = s.cabin_front - s.screen_run
    top = s.sign_at[1]
    middle = (front + rear) / 2
    builder.add(box((front - rear, hw * 2, top - s.roof), (middle, 0, (top + s.roof) / 2), bevel=0.06), mats["paint"])
    builder.add(box((front - rear + 0.02, hw * 2 + 0.02, 0.08), (middle, 0, s.roof + 0.04)), mats["cream"])
    side_front = s.seat_x - 0.3
    hatch_rear, hatch_front = rear + 0.15, rear + 1.45
    wall = hw - 0.02
    panel(builder, mats["paint"], rear, side_front, -wall, s.belt, s.roof)
    panel(builder, mats["paint"], rear, hatch_rear, wall, s.belt, s.roof)
    panel(builder, mats["paint"], hatch_front, side_front, wall, s.belt, s.roof)
    panel(builder, mats["paint"], hatch_rear, hatch_front, wall, s.belt, s.belt + 0.12)
    hatch_middle, hatch_run = (hatch_rear + hatch_front) / 2, hatch_front - hatch_rear
    builder.add(box((hatch_run + 0.1, 0.24, 0.04), (hatch_middle, hw + 0.1, s.belt + 0.12)), mats["trim"])
    flaps = 5
    for i in range(flaps):
        x = hatch_rear - 0.1 + (i + 0.5) * (hatch_run + 0.2) / flaps
        flap = box(((hatch_run + 0.2) / flaps, 0.5, 0.03), (x, hw + 0.22, s.roof + 0.02), rot=("X", -0.35))
        builder.add(flap, mats["cream" if i % 2 == 0 else "paint"])
    cone_x = rear + 0.9
    builder.add(cylinder(0.06, 0.5, 8, (cone_x, 0, top + 0.25), radius_top=0.28), mats["wafer"])
    builder.add(ball(0.27, (cone_x, 0, top + 0.62)), mats["scoop"])
    builder.add(beam((cone_x + 0.06, 0, top + 0.72), (cone_x + 0.16, 0, top + 0.92), 0.06), mats["flake"])


def folded_top(s, builder, mats):
    hw = s.half_width - 0.12
    x = s.cabin_back - 0.34
    builder.add(box((0.46, hw * 2, 0.16), (x, 0, s.belt + 0.06), bevel=0.06), mats["soft_top"])
    builder.add(box((0.3, hw * 2 - 0.1, 0.1), (x - 0.04, 0, s.belt + 0.17), bevel=0.04), mats["soft_top"])


LIMO_WINDOWS = 6


def limo_trim(s, builder, mats):
    hw = s.half_width - 0.1
    front_top, rear_top = s.cabin_front - s.screen_run, s.cabin_rear + s.rear_run
    belt, roof = s.belt, s.roof
    for y in (hw, -hw):
        window = [(s.cabin_front, y, belt), (front_top, y, roof), (rear_top, y, roof), (s.cabin_rear, y, belt)]
        builder.add(quad(window if y > 0 else list(reversed(window))), mats["glass"])
        for i in range(1, LIMO_WINDOWS):
            x = front_top + (rear_top - front_top) * i / LIMO_WINDOWS
            builder.add(beam((x, y, belt), (x, y, roof), 0.06), mats["paint"])
        out = y + (0.03 if y > 0 else -0.03)
        builder.add(beam((front_top, out, roof - 0.02), (rear_top, out, roof - 0.02), 0.03), mats["chrome"])
        edge = y + (0.02 if y > 0 else -0.02)
        builder.add(beam((front_top, edge, roof + 0.12), (rear_top, edge, roof + 0.12), 0.03, 0.06), mats["chrome"])
        builder.add(beam((s.cabin_front, out, belt + 0.01), (s.cabin_rear, out, belt + 0.01), 0.03), mats["chrome"])
    arch = s.wheel_radius + 0.1
    sill_front, sill_rear = s.front_axle - arch, s.rear_axle + arch
    for y in (s.half_width + 0.012, -(s.half_width + 0.012)):
        centre = ((sill_front + sill_rear) / 2, y, s.bottom + 0.1)
        builder.add(box((sill_front - sill_rear, 0.03, 0.06), centre), mats["chrome"])
    aerial = (-s.length / 2 + 0.35, -(hw - 0.2), s.deck)
    builder.add(beam(aerial, (aerial[0] - 0.08, aerial[1], s.deck + 0.65), 0.015), mats["chrome"])


def pickup_bed(s, builder, mats):
    hw, rear = s.half_width, -s.length / 2
    step = s.cabin_back - 0.08
    middle = (step + rear) / 2
    for y in (hw - 0.03, -(hw - 0.03)):
        panel(builder, mats["paint"], rear, step, y, s.deck, s.belt, thickness=0.06)
        builder.add(box((step - rear, 0.1, 0.04), (middle, y, s.belt + 0.02)), mats["trim"])
    builder.add(box((0.06, hw * 2, s.belt - s.deck), (rear + 0.03, 0, (s.belt + s.deck) / 2)), mats["paint"])
    builder.add(box((0.08, hw * 2, 0.04), (rear + 0.03, 0, s.belt + 0.02)), mats["trim"])
    builder.add(box((step - rear - 0.06, hw * 2 - 0.12, 0.02), (middle + 0.03, 0, s.deck + 0.01)), mats["platform"])
    builder.add(box((0.46, hw * 2 + 0.02, 0.3), (step - 0.27, 0, s.belt + 0.06), bevel=0.02), mats["chrome"])
    builder.add(box((0.48, hw * 2 + 0.04, 0.03), (step - 0.27, 0, s.belt + 0.1)), mats["trim"])


def bull_bar(s, builder, mats):
    front = s.length / 2
    low, high = s.bottom + 0.3, s.hood - 0.04
    middle = (low + high) / 2
    builder.add(box((0.05, 1.04, high - low), (front + 0.01, 0, middle), bevel=0.02), mats["chrome"])
    for i in range(4):
        z = low + 0.07 + i * (high - low - 0.14) / 3
        builder.add(box((0.04, 0.9, 0.05), (front + 0.03, 0, z)), mats["trim"])
    x = front + 0.34
    for y in (0.42, -0.42):
        builder.add(beam((x, y, s.bottom + 0.02), (x, y, high), 0.07), mats["chrome"])
    for z in (high, s.bottom + 0.42):
        builder.add(beam((x, -0.5, z), (x, 0.5, z), 0.07), mats["chrome"])


def canvas_trim(s, builder, mats):
    front, rear = s.cabin_front - s.screen_run + 0.07, s.cabin_rear + s.rear_run - 0.07
    edge = s.half_width - 0.05
    for y in (edge, -edge):
        builder.add(box((front - rear, 0.03, 0.14), ((front + rear) / 2, y, s.roof - 0.02)), mats["canvas"])
    builder.add(box((0.03, edge * 2, 0.14), (rear, 0, s.roof - 0.02)), mats["canvas"])


def vehicle(name, s):
    mats = materials(s)
    root = empty(name)
    body = Builder()
    points, arch_top = side_profile(s)
    body.add(profile(points, s.half_width, bevel=s.bevel), mats["paint"])
    if s.nose:
        nose(s, body, mats)
    cabin(s, body, mats)
    lights(s, body, mats)
    door_parts, hinge = door(s, root, mats)
    checker(s, body, door_parts, mats, arch_top)
    sign(s, body, mats)
    for extra in s.extras:
        extra(s, body, mats)
    body.object("body", root)
    door_parts.object("door_l", root, hinge)
    empty("driver_seat", root, (s.seat_x, -(s.half_width - 0.55), s.belt - 0.2))
    steering_wheel(s, root, mats)
    spoilers(s, root, mats)
    exhausts(s, root, mats)
    effect_anchors(root, anchor_points(s))
    wheels(s, root, mats)
    return root


TAXIS = {
    "roadster": Shape(
        length=4.5,
        half_width=0.95,
        wheel_radius=0.37,
        front_axle=1.45,
        rear_axle=-1.38,
        belt=0.98,
        hood=0.8,
        deck=1.0,
        cabin_front=0.6,
        cabin_rear=-1.25,
        screen_run=0.62,
        rear_run=0.45,
        roof=1.78,
        seat_x=-0.15,
        spoiler=True,
        door=(-1.0, -0.15),
    ),
    "hatch": Shape(
        length=3.6,
        half_width=0.92,
        wheel_radius=0.4,
        front_axle=1.12,
        rear_axle=-1.12,
        belt=1.14,
        hood=0.98,
        deck=1.14,
        cabin_front=0.82,
        cabin_rear=-1.72,
        screen_run=0.42,
        rear_run=0.1,
        roof=1.92,
        seat_x=0.05,
        b_pillar=True,
        door=(-1.0, -0.05),
    ),
}


CABS = {
    "float": Shape(
        length=3.8,
        half_width=0.9,
        wheel_radius=0.3,
        front_axle=1.25,
        rear_axle=-1.2,
        belt=1.0,
        hood=0.9,
        deck=0.8,
        cabin_front=1.45,
        cabin_rear=-0.15,
        screen_run=0.08,
        rear_run=0.2,
        roof=1.8,
        seat_x=0.7,
        paint="#F3EAD2",
        round_lights=True,
        b_pillar=False,
        rear_step=True,
        electric=True,
        door=(-0.05, 0.8),
        spoiler_at=(-1.85, 1.975),
        extras=[milk_bed],
    ),
    "tuktuk": Shape(
        length=2.8,
        half_width=0.7,
        wheel_radius=0.22,
        front_axle=1.0,
        rear_axle=-0.85,
        belt=0.82,
        hood=0.9,
        deck=0.82,
        cabin_front=0.6,
        cabin_rear=-1.3,
        screen_run=0.1,
        rear_run=0.05,
        roof=1.55,
        seat_x=0.1,
        paint="#F6C21A",
        round_lights=True,
        b_pillar=False,
        nose=0.3,
        tyre_width=0.18,
        roof_material="canvas",
        handlebar=True,
        door=(-1.2, -0.5),
        extras=[canvas_trim],
    ),
    "icecream": Shape(
        length=4.6,
        half_width=1.05,
        wheel_radius=0.38,
        front_axle=1.5,
        rear_axle=-1.45,
        belt=1.2,
        hood=1.05,
        deck=1.2,
        cabin_front=1.35,
        cabin_rear=-2.2,
        screen_run=0.3,
        rear_run=0.0,
        roof=2.0,
        seat_x=0.6,
        paint="#FF9EC4",
        b_pillar=False,
        door=(-0.6, 0.6),
        sign_at=(0.45, 2.65),
        spoiler_at=(-2.2, 2.65),
        extras=[ice_cream_box],
    ),
    "ecar": Shape(
        length=4.6,
        half_width=0.98,
        wheel_radius=0.34,
        front_axle=1.5,
        rear_axle=-1.45,
        belt=0.95,
        hood=0.64,
        deck=1.06,
        cabin_front=0.88,
        cabin_rear=-1.6,
        screen_run=0.98,
        rear_run=0.75,
        roof=1.7,
        seat_x=-0.2,
        paint="#D5DAE2",
        bevel=0.015,
        electric=True,
        light_bar=True,
        disc_rims=True,
        flush_handles=True,
        roof_material="window",
        door=(-1.05, -0.2),
    ),
    "cabrio": Shape(
        length=4.4,
        half_width=0.95,
        wheel_radius=0.35,
        front_axle=1.42,
        rear_axle=-1.35,
        belt=1.0,
        hood=0.82,
        deck=0.98,
        cabin_front=0.55,
        cabin_rear=-1.2,
        screen_run=0.3,
        rear_run=0.0,
        roof=1.34,
        seat_x=-0.05,
        paint="#E63946",
        b_pillar=False,
        open_top=True,
        door=(-0.85, 0.25),
        sign_at=(0.25, 1.37),
        extras=[folded_top],
    ),
    "limo": Shape(
        length=6.0,
        half_width=1.0,
        wheel_radius=0.35,
        front_axle=2.2,
        rear_axle=-2.1,
        belt=1.0,
        hood=0.86,
        deck=1.0,
        cabin_front=1.75,
        cabin_rear=-2.05,
        screen_run=0.2,
        rear_run=0.1,
        roof=1.76,
        seat_x=0.95,
        paint="#20222B",
        grille=True,
        b_pillar=False,
        door=(0.45, 1.4),
        extras=[limo_trim],
    ),
    "pickup": Shape(
        length=5.4,
        half_width=1.08,
        wheel_radius=0.47,
        front_axle=1.78,
        rear_axle=-1.72,
        bottom=0.42,
        belt=1.42,
        hood=1.32,
        deck=1.12,
        cabin_front=1.05,
        cabin_rear=-0.8,
        screen_run=0.32,
        rear_run=0.0,
        roof=2.14,
        seat_x=0.3,
        paint="#2F6FDE",
        b_pillar=True,
        rear_step=True,
        tyre_width=0.42,
        door=(-0.25, 0.75),
        rear_plate_z=1.27,
        spoiler_at=(-2.58, 1.44),
        extras=[pickup_bed, bull_bar],
    ),
}


@dataclass
class Car:
    length: float
    half_width: float
    wheel_radius: float
    front_axle: float
    rear_axle: float
    paint: str
    top: list
    cabin: list | None
    doors: list
    pillars: list
    tail: tuple
    screen: tuple | None = None
    window_rear: float | None = None
    tyre_width: float = 0.3
    bottom: float = 0.3
    round_lamps: bool = False
    chrome: bool = False
    rails: bool = False
    sign: bool = False
    sign_color: str = "#FFD23F"

    @property
    def end(self):
        return self.length / 2 + 0.1

    @property
    def arch(self):
        return self.wheel_radius + 0.08

    @property
    def track(self):
        return self.half_width - self.tyre_width / 2 + 0.03

    @property
    def nose(self):
        return self.top[0][1]

    @property
    def frame(self):
        return -self.end, self.bottom, self.end, max(z for _, z in self.top)

    @property
    def windscreen(self):
        return self.screen or (self.cabin[0], self.cabin[1])

    @property
    def base_half(self):
        return self.half_width - 0.1 if self.cabin else self.half_width

    def glass_half(self, z):
        if not self.cabin:
            return self.half_width
        low, high = self.cabin[0][1], self.cabin[1][1]
        return self.base_half - CABIN_TAPER * (z - low) / (high - low)

    def top_at(self, x):
        for (x0, z0), (x1, z1) in itertools.pairwise(self.top):
            if x1 <= x <= x0:
                return z0 + (z1 - z0) * (x - x0) / (x1 - x0)
        return self.frame[3]

    def arch_at(self, x):
        for axle in (self.front_axle, self.rear_axle):
            if abs(x - axle) < self.arch:
                return self.wheel_radius + math.sqrt(self.arch**2 - (x - axle) ** 2)
        return self.bottom


CHAMFER = 0.07
ARCH_STEPS = 8
TYRE_SEGMENTS = 16
RIM_PROUD = 0.023
CABIN_CHAMFER = 0.06
CABIN_TAPER = 0.14
GLASS_LIFT = 0.012
SHUT = 0.32
WHITE = atlas.centre("white")


def fit(cell, axis="X"):
    """Maps a part into a cell, projected along one axis over the part's bounds, so its faces share UVs."""
    a, b = {"X": (1, 2), "Y": (0, 2), "Z": (0, 1)}[axis]

    def factory(part):
        lo = [min(v.co[i] for v in part.verts) for i in (a, b)]
        hi = [max(v.co[i] for v in part.verts) for i in (a, b)]

        def mapping(co, face):
            return atlas.at(cell, (co[a] - lo[0]) / ((hi[0] - lo[0]) or 1), (co[b] - lo[1]) / ((hi[1] - lo[1]) or 1))

        return mapping

    return factory


def panel_uv(axles, hub, arch, side=None):
    """A body shell: undersides and arches dark, sides into the side cell (cell, frame) if given, the rest white."""
    dark = atlas.centre("dark")

    def mapping(co, face):
        n, middle = face.normal, face.calc_center_median()
        in_arch = any(math.hypot(middle.x - a, middle.z - hub) < arch + 0.06 for a in axles)
        if n.z < -0.5 or (in_arch and abs(n.y) < 0.9):
            return dark
        if side and abs(n.y) > max(abs(n.x), abs(n.z)):
            cell, (x0, z0, x1, z1) = side
            return atlas.at(cell, (co.x - x0) / (x1 - x0), (co.z - z0) / (z1 - z0))
        return WHITE

    return lambda part: mapping


def side_marks(c):
    x0, z0, x1, z1 = c.frame
    shoulder = c.top_at(0.0)
    marks = [(x0, shoulder - 0.2, x1, shoulder - 0.18, 0.78)]
    sill = c.bottom + 0.1
    marks.append((c.rear_axle + c.arch + 0.05, sill, c.front_axle - c.arch - 0.05, sill, 0.45))
    for front, rear in c.doors:
        for x in (front, rear):
            marks.append((x, max(c.bottom + 0.06, c.arch_at(x) + 0.05), x, c.top_at(x) - 0.05, SHUT))
        handle = c.top_at(rear + 0.16) - 0.15
        marks.append((rear + 0.08, handle, rear + 0.24, handle + 0.04, 0.4))
    if not c.cabin:
        marks.append((x0, 0.78, x1, 0.86, 0.45))
    return (x0, z0, x1, z1), marks


def along(p, q, z):
    (xp, zp), (xq, zq) = p, q
    return xp + (xq - xp) * (z - zp) / (zq - zp)


def screen(c, body, mats, base, top, facing):
    (xb, zb), (xt, zt) = base, top
    up = Vector((xt - xb, 0, zt - zb))
    normal = Vector((facing * up.z, 0, -facing * up.x)).normalized()
    origin = Vector((xb, 0, zb)) + normal * GLASS_LIFT
    low, high = 0.08, 0.92
    points = []
    for t, edge in ((low, -1), (low, 1), (high, 1), (high, -1)):
        points.append((edge * (c.glass_half(zb + (zt - zb) * t) - 0.1), t))
    body.add(decal(origin, (0, facing, 0), up, points), mats["glazing"], fit("glass"))


def side_glass(c, body, mats):
    front_base, front_top = c.windscreen
    low = max(front_base[1], c.cabin[3][1] if c.cabin else 0) + 0.1
    high = front_top[1] - 0.1

    def front_edge(z):
        return along(front_base, front_top, z) - 0.1

    def rear_edge(z):
        return c.window_rear if c.window_rear is not None else along(c.cabin[3], c.cabin[2], z) + 0.1

    edges = [(front_edge, None)]
    for pillar in c.pillars:
        edges += [(lambda z, p=pillar: p - 0.05, lambda z, p=pillar: p + 0.05)]
    edges.append((None, rear_edge))
    for (front, _), (_, rear) in itertools.pairwise(edges):
        for side in (1, -1):
            slope = (c.glass_half(high) - c.glass_half(low)) / (high - low)
            origin = (0, side * (c.glass_half(low) + GLASS_LIFT), low)
            right, up = (-side, 0, 0), (0, side * slope, 1)
            corners = [(front(low), 0), (rear(low), 0), (rear(high), high - low), (front(high), high - low)]
            points = [(-side * x, v) for x, v in corners]
            body.add(decal(origin, right, up, points[::side]), mats["glazing"], fit("glass", "Y"))


def cabin_shell(c):
    bm = profile(c.cabin, c.base_half)
    for v in bm.verts:
        v.co.y = math.copysign(c.glass_half(v.co.z), v.co.y)
    bevel_edges(bm, list(bm.edges), CABIN_CHAMFER, 2)
    return bm


def rear_glass(c, body, mats):
    if c.cabin:
        screen(c, body, mats, c.cabin[3], c.cabin[2], -1)
        return
    x = -c.end - GLASS_LIFT
    for u0, u1 in ((0.08, c.half_width - 0.15), (0.15 - c.half_width, -0.08)):
        body.add(decal((x, 0, 0), (0, -1, 0), (0, 0, 1), rect(u0, 1.45, u1, 2.1)), mats["glazing"], fit("glass"))
    split = rect(-0.02, c.bottom + 0.12, 0.02, c.frame[3] - 0.1)
    body.add(decal((x, 0, 0), (0, -1, 0), (0, 0, 1), split), mats["trim"], fit("dark"))
    body.add(box((0.04, 0.5, 0.06), (-c.end - 0.015, 0, c.frame[3] - 0.18)), mats["light_brake"], fit("tail"))


def nose_and_tail(c, body, mats):
    e, hw = c.end, c.half_width
    bumper = mats["chrome" if c.chrome else "paint"]
    plate = rect(-PLATE[0] / 2, -PLATE[1] / 2, PLATE[0] / 2, PLATE[1] / 2)
    for facing in (1, -1):
        body.add(box((0.2, hw * 2 + 0.04, 0.22), (facing * (e + 0.05), 0, 0.42), bevel=0.06), bumper, fit("bumper"))
        body.add(decal((facing * (e + 0.156), 0, 0.42), (0, facing, 0), (0, 0, 1), plate), mats["plate"], fit("plate"))
    lamp_z = (0.53 + c.nose) / 2
    lamp_h = min(0.16, c.nose - 0.61)
    grille, cell = (mats["chrome"], "grille_cab") if c.chrome else (mats["trim"], "grille")
    height = c.nose - 0.58 if c.chrome else lamp_h
    body.add(box((0.04, (hw - 0.5) * 2, height), (e + 0.01, 0, 0.56 + height / 2 if c.chrome else lamp_z)), grille, fit(cell))
    z, tail_h = c.tail
    lenses = (
        (hw - 0.16, 0.2, mats["light_brake"]),
        (hw - 0.31, 0.1, mats["light_indicator"]),
        (hw - 0.405, 0.07, mats["light_reverse"]),
    )
    for side in (1, -1):
        y = side * (hw - 0.3)
        if c.round_lamps:
            radius = lamp_h / 2 + 0.02
            body.add(cylinder(radius + 0.03, 0.04, 10, (e + 0.02, y, lamp_z), axis="X"), mats["chrome"])
            lens = cylinder(radius, 0.04, 10, (e + 0.035, y, lamp_z), axis="X")
            body.add(lens, mats["light_head"], fit("head"))
        else:
            lamp(body, (e, y, lamp_z), (0.3, lamp_h), mats["trim"], mats["light_head"], uv=fit("head"))
        wraparound_tail(body, side, -e, hw, z, (hw - 0.26, 0.44), lenses, mats, tail_h, fit("tail"))


def mirrors(c, body, mats):
    x, z = c.windscreen[0]
    for side in (1, -1):
        head = (x - 0.1, side * (c.half_width + 0.1), z + 0.12)
        body.add(beam((x - 0.04, side * (c.half_width - 0.05), z + 0.04), head, 0.04), mats["trim"])
        body.add(box((0.1, 0.12, 0.12), head, bevel=0.025), mats["paint"])


def cabin_fittings(c, body, mats):
    x, z = c.windscreen[0]
    body.add(box((0.2, (c.half_width - 0.3) * 2, 0.15), (x - 0.4, 0, z + 0.06)), mats["interior"])
    for y in (c.half_width - 0.5, -(c.half_width - 0.5)):
        body.add(box((0.12, 0.4, 0.4), (x - 1.2, y, z + 0.16)), mats["interior"])
    if c.rails:
        roof, half = c.cabin[1][1], c.glass_half(c.cabin[1][1]) - 0.12
        front, rear = c.cabin[1][0] - 0.15, c.cabin[2][0] + 0.15
        for y in (half, -half):
            body.add(beam((rear, y, roof + 0.06), (front, y, roof + 0.06), 0.035), mats["trim"])
            for x in (front - 0.05, rear + 0.05):
                body.add(box((0.06, 0.035, 0.06), (x, y, roof + 0.03)), mats["trim"])
    if c.sign:
        roof, x = c.cabin[1][1], (c.cabin[1][0] + c.cabin[2][0]) / 2
        body.add(box((0.18, 0.4, 0.05), (x, 0, roof + 0.025)), mats["trim"])
        body.add(box((0.3, 0.72, 0.26), (x, 0, roof + 0.18), bevel=0.04), mats["sign"])
        for face, right in ((x + 0.152, (0, 1, 0)), (x - 0.152, (0, -1, 0))):
            lettering("TAXI", (face, 0, roof + 0.18), right, (0, 0, 1), 0.14, body, mats["sign_text"])


def open_inside(bm):
    """Drops the flat face looking along -Y, the side of a wheel that faces the car."""
    bm.normal_update()
    bmesh.ops.delete(bm, geom=[f for f in bm.faces if f.normal.y < -0.99], context="FACES_ONLY")
    return bm


def shared_wheels(name, root, mats, radius, width, axles, track, segments=TYRE_SEGMENTS):
    """Four wheel nodes sharing one mesh with its rim on +Y; right-hand nodes turn it half round the vertical axis.

    The barrel reaches as far inward as the rim stands proud outward, so each node's bounds stay centred on it."""
    builder = Builder(WHITE)
    barrel = place(tyre(radius, width + RIM_PROUD, segments, 0.04), (0, -RIM_PROUD / 2, 0))
    builder.add(open_inside(barrel), mats["tyre"])
    rim = cylinder(radius * 0.66, 0.03, 10, (0, width / 2 + RIM_PROUD - 0.015, 0), axis="Y")
    builder.add(open_inside(rim), mats["rim"], fit("rim", "Y"))
    shared = builder.object(f"{name}_wheel_fl").data
    bpy.data.objects.remove(bpy.data.objects[f"{name}_wheel_fl"])
    for axle, tag in zip(axles, "fr"):
        for side, label in ((1, "l"), (-1, "r")):
            loc = (axle, side * track, radius)
            parent = empty(f"{name}_steer_f{label}", root, loc) if tag == "f" else root
            wheel_obj = bpy.data.objects.new(f"{name}_wheel_{tag}{label}", shared)
            bpy.context.scene.collection.objects.link(wheel_obj)
            wheel_obj.parent = parent
            wheel_obj.location = (0, 0, 0) if tag == "f" else loc
            wheel_obj.rotation_euler = (0, 0, 0 if side > 0 else math.pi)


def car(name, c):
    mats = materials(c)
    mats["glazing"] = material("glazing", "#3A5570", 0.15)
    root = empty(name)
    body = Builder(WHITE)
    b, e = c.bottom, c.end
    outline = [(-e, b + 0.12), (-e + 0.12, b)]
    for axle in (c.rear_axle, c.front_axle):
        outline += wheel_arch(axle, c.wheel_radius, c.arch, b, ARCH_STEPS)
    outline += [(e - 0.12, b), (e, b + 0.12), *c.top]
    side = (f"side_{name}", c.frame)
    arches = panel_uv((c.front_axle, c.rear_axle), c.wheel_radius, c.arch, side)
    body.add(profile(outline, c.half_width, bevel=CHAMFER), mats["paint"], arches)
    for axle in (c.rear_axle, c.front_axle):
        body.add(well(axle, c.wheel_radius, c.arch - 0.005, b, c.half_width - 0.06, ARCH_STEPS), mats["tyre"])
    if c.cabin:
        body.add(cabin_shell(c), mats["paint"])
    screen(c, body, mats, *c.windscreen, 1)
    side_glass(c, body, mats)
    rear_glass(c, body, mats)
    nose_and_tail(c, body, mats)
    mirrors(c, body, mats)
    cabin_fittings(c, body, mats)
    body.object(f"{name}_body", root)
    shared_wheels(name, root, mats, c.wheel_radius, c.tyre_width, (c.front_axle, c.rear_axle), c.track)
    return root


TRAFFIC = {
    "sedan": Car(
        length=4.5,
        half_width=0.95,
        wheel_radius=0.35,
        front_axle=1.45,
        rear_axle=-1.38,
        paint="#E2231A",
        top=[(2.35, 0.76), (2.21, 0.82), (0.85, 0.92), (-1.5, 0.96), (-2.25, 0.94), (-2.35, 0.86)],
        cabin=[(0.9, 0.9), (0.15, 1.69), (-0.85, 1.69), (-1.6, 0.93)],
        doors=[(0.8, -0.25), (-0.25, -1.3)],
        pillars=[-0.25],
        tail=(0.72, 0.14),
    ),
    "hatchback": Car(
        length=3.6,
        half_width=0.92,
        wheel_radius=0.36,
        front_axle=1.12,
        rear_axle=-1.12,
        paint="#2F6FE0",
        top=[(1.9, 0.82), (1.76, 0.9), (0.85, 1.0), (-1.75, 1.06), (-1.9, 0.98)],
        cabin=[(0.9, 0.98), (0.25, 1.85), (-0.7, 1.82), (-1.84, 1.04)],
        doors=[(0.85, -0.15), (-0.15, -0.95)],
        pillars=[-0.15],
        tail=(0.82, 0.18),
    ),
    "van": Car(
        length=4.7,
        half_width=1.0,
        wheel_radius=0.4,
        front_axle=1.55,
        rear_axle=-1.5,
        paint="#F2F2F2",
        top=[(2.45, 0.92), (2.32, 1.08), (1.72, 1.24), (1.0, 2.3), (0.86, 2.41), (-2.38, 2.41), (-2.45, 2.32)],
        cabin=None,
        screen=((1.72, 1.24), (1.0, 2.3)),
        window_rear=0.42,
        doors=[(1.15, 0.35), (0.2, -1.0)],
        pillars=[],
        tail=(0.9, 0.36),
        tyre_width=0.32,
    ),
    "estate": Car(
        length=4.5,
        half_width=0.95,
        wheel_radius=0.36,
        front_axle=1.45,
        rear_axle=-1.38,
        paint="#19B5A5",
        top=[(2.35, 0.76), (2.21, 0.82), (0.85, 0.94), (-2.27, 0.99), (-2.35, 0.92)],
        cabin=[(0.9, 0.92), (0.15, 1.66), (-2.12, 1.66), (-2.3, 0.98)],
        doors=[(0.8, -0.25), (-0.25, -1.3)],
        pillars=[-0.25, -1.35],
        tail=(0.76, 0.2),
        rails=True,
    ),
    "compact": Car(
        length=3.2,
        half_width=0.85,
        wheel_radius=0.34,
        front_axle=0.98,
        rear_axle=-0.98,
        paint="#8A4FD8",
        top=[(1.7, 0.84), (1.6, 0.94), (1.22, 1.02), (-1.66, 1.04), (-1.7, 0.98)],
        cabin=[(1.25, 1.0), (0.62, 1.77), (-1.5, 1.77), (-1.62, 1.02)],
        doors=[(1.0, -0.4)],
        pillars=[-0.55],
        tail=(0.8, 0.18),
        round_lamps=True,
    ),
    "blackcab": Car(
        length=4.3,
        half_width=0.97,
        wheel_radius=0.42,
        front_axle=1.4,
        rear_axle=-1.38,
        paint="#1B1B1F",
        top=[(2.25, 0.98), (2.13, 1.06), (1.0, 1.14), (-2.15, 1.18), (-2.25, 1.08)],
        cabin=[(1.05, 1.12), (0.72, 2.13), (-1.4, 2.13), (-1.72, 1.16)],
        doors=[(0.95, 0.0), (-0.05, -1.0)],
        pillars=[-0.02, -1.05],
        tail=(0.95, 0.2),
        round_lamps=True,
        chrome=True,
        sign=True,
        sign_color="#FF9A1A",
    ),
}


BUS_LENGTH = 8.0
BUS_HALF = 1.25
BUS_ROOF = 4.3
BUS_AXLES = (2.6, -2.4)
BUS_WHEEL = 0.5
BUS_TYRE = 0.4
BUS_ARCH = 0.62
BUS_ROOF_RADIUS = 0.42
BUS_CORNER_RADIUS = 0.28
BUS_TYRE_SEGMENTS = 22
BUS_DECKS = ((1.25, 2.0), (2.62, 3.52))
BUS_PANES = ((-3.55, 3.15, 7), (-3.75, 3.75, 8))
BUS_CREAM = (2.36, 2.46)
PANE_GAP = 0.12


def bevel_edges(bm, edges, offset, segments):
    bmesh.ops.bevel(bm, geom=edges, offset=offset, segments=segments, profile=0.5, affect="EDGES", clamp_overlap=True)


def bus_shell():
    """One extruded side profile: rounded front and rear corners, chamfered sides, and the roof rounded in three
    steps along its long edges and both ends."""
    half, end, b = BUS_HALF, BUS_LENGTH / 2, 0.3
    outline = [(-end, b + 0.12), (-end + 0.12, b)]
    for axle in reversed(BUS_AXLES):
        outline += wheel_arch(axle, BUS_WHEEL, BUS_ARCH, b, ARCH_STEPS)
    outline += [(end - 0.12, b), (end, b + 0.12), (end, BUS_ROOF), (-end, BUS_ROOF)]
    bm = profile(outline, half)
    corners = [e for e in bm.edges if all(abs(abs(v.co.x) - end) < 1e-4 and abs(abs(v.co.y) - half) < 1e-4 for v in e.verts)]
    bevel_edges(bm, corners, BUS_CORNER_RADIUS, 2)
    sides = [e for e in bm.edges if all(abs(abs(v.co.y) - half) < 1e-4 for v in e.verts)]
    bevel_edges(bm, [e for e in sides if not all(abs(v.co.z - BUS_ROOF) < 1e-4 for v in e.verts)], CHAMFER, 1)
    roof = [e for e in bm.edges if all(abs(v.co.z - BUS_ROOF) < 1e-4 for v in e.verts)]
    bevel_edges(bm, roof, BUS_ROOF_RADIUS, 4)
    return bm


def bus_panes(body, glass):
    for (z0, z1), (x0, x1, count) in zip(BUS_DECKS, BUS_PANES):
        pitch = (x1 - x0) / count
        for i in range(count):
            a, b = x0 + i * pitch + PANE_GAP / 2, x0 + (i + 1) * pitch - PANE_GAP / 2
            for side in (1, -1):
                origin = (0, side * (BUS_HALF + GLASS_LIFT), 0)
                points = [(-side * a, z0), (-side * b, z0), (-side * b, z1), (-side * a, z1)]
                body.add(decal(origin, (-side, 0, 0), (0, 0, 1), points[::-side]), glass, fit("glass", "Y"))


def bus_ends(body, mats):
    end, half = BUS_LENGTH / 2, BUS_HALF
    inner = half - 0.2
    front, rear = (end + GLASS_LIFT, 0, 0), (-end - GLASS_LIFT, 0, 0)
    (low0, low1), (up0, up1) = BUS_DECKS
    body.add(decal(front, (0, 1, 0), (0, 0, 1), rect(-inner, up0, inner, up1)), mats["glazing"], fit("bus_front"))
    body.add(decal(front, (0, 1, 0), (0, 0, 1), rect(-inner, low0 + 0.05, inner, low1)), mats["glazing"], fit("glass"))
    body.add(decal(rear, (0, -1, 0), (0, 0, 1), rect(-inner, up0, inner, up1)), mats["glazing"], fit("bus_front"))
    body.add(decal(rear, (0, -1, 0), (0, 0, 1), rect(-0.55, low0 + 0.1, 0.55, low1)), mats["glazing"], fit("glass"))
    blind_z = (low1 + BUS_CREAM[0]) / 2
    for width, y in ((1.2, -0.2), (0.36, 0.72)):
        body.add(box((0.05, width, 0.26), (end + 0.01, y, blind_z)), mats["display"], fit("bus_blind"))
    z0, z1 = BUS_CREAM
    for facing in (1, -1):
        strip = rect(-(end - 0.1), z0, end - 0.1, z1)
        body.add(decal((0, facing * (half + GLASS_LIFT), 0), (-facing, 0, 0), (0, 0, 1), strip), mats["cream"], fit("bus_cream", "Y"))
        cap = rect(-(half - 0.1), z0, half - 0.1, z1)
        body.add(decal((facing * (end + GLASS_LIFT), 0, 0), (0, facing, 0), (0, 0, 1), cap), mats["cream"], fit("bus_cream"))


def bus_nose_and_tail(body, mats):
    end, half = BUS_LENGTH / 2, BUS_HALF
    plate = rect(-PLATE[0] / 2, -PLATE[1] / 2, PLATE[0] / 2, PLATE[1] / 2)
    for facing in (1, -1):
        body.add(box((0.18, half * 2 + 0.04, 0.24), (facing * (end + 0.09), 0, 0.42), bevel=0.06), mats["trim"])
        body.add(decal((facing * (end + 0.186), 0, 0.42), (0, facing, 0), (0, 0, 1), plate), mats["plate"], fit("plate"))
    body.add(box((0.04, 0.8, 0.42), (end + 0.01, 0, 0.86)), mats["trim"], fit("grille"))
    for x in (1.6, -1.9):
        body.add(box((0.7, 0.9, 0.08), (x, 0, BUS_ROOF + 0.02), bevel=0.03), mats["red"])
    for side in (1, -1):
        strip = box((BUS_LENGTH - 0.9, 0.05, 0.06), (0.1, side * (half + 0.02), BUS_DECKS[0][0] - 0.08), bevel=0.02)
        body.add(strip, mats["trim"])
    lenses = ((half - 0.16, 0.2, mats["light_brake"]), (half - 0.31, 0.1, mats["light_brake"]))
    for side in (1, -1):
        lamp(body, (end, side * (half - 0.3), 0.86), (0.26, 0.2), mats["chrome"], mats["light_head"], uv=fit("head"))
        wraparound_tail(body, side, -end, half, 0.95, (half - 0.22, 0.36), lenses, mats, 0.34, fit("tail"))
        head = (end - 0.25, side * (half + 0.05), 2.05)
        body.add(beam((end - 0.1, side * (half - 0.05), 1.95), head, 0.04), mats["trim"])
        body.add(box((0.06, 0.1, 0.24), head), mats["trim"])


def bus():
    root = empty("bus")
    mats = {
        "red": material("bus_red", "#E2231A", 0.45, 0.1),
        "cream": material("bus_cream", "#F4ECD8", 0.6),
        "glazing": material("glazing", "#3A5570", 0.15),
        "trim": material("trim", "#2A2A30", 0.5),
        "chrome": material("chrome", "#E3E7EC", 0.2, 0.85),
        "light_head": material("light_head", "#FFF6D8", 0.3, emission="#FFF0C0", strength=1.5),
        "light_brake": material("light_brake", "#C0101A", 0.4, emission="#FF2A2A", strength=0.3),
        "display": material("bus_display", "#FFB21A", 0.4, emission="#FFB21A", strength=0.4),
        "plate": material("plate", "#F4F1E6", 0.5),
        "tyre": material("tyre", "#1A1A1C", 0.95),
        "rim": material("rim", "#C8CDD3", 0.35, 0.6),
    }
    body = Builder(WHITE)
    body.add(bus_shell(), mats["red"], panel_uv(BUS_AXLES, BUS_WHEEL, BUS_ARCH))
    for axle in BUS_AXLES:
        body.add(well(axle, BUS_WHEEL, BUS_ARCH - 0.005, 0.3, BUS_HALF - 0.06, ARCH_STEPS), mats["tyre"])
    bus_panes(body, mats["glazing"])
    bus_ends(body, mats)
    bus_nose_and_tail(body, mats)
    body.object("bus_body", root)
    track = BUS_HALF - BUS_TYRE / 2 + 0.03
    shared_wheels("bus", root, mats, BUS_WHEEL, BUS_TYRE, BUS_AXLES, track, BUS_TYRE_SEGMENTS)
    return root


def build():
    export_cabbie()
    for name, shape in {**TAXIS, **CABS}.items():
        reset_scene()
        clear_materials()
        root = vehicle(name, shape)
        bake_kit_ao(root)
        export([root], f"{name}.glb")
    reset_scene()
    clear_materials()
    traffic = [car(name, spec) for name, spec in TRAFFIC.items()]
    traffic.append(bus())
    bake_vertex_ao(traffic)
    export(traffic, "traffic.glb", texcoords=True)
    textures = os.path.join(os.path.dirname(os.path.abspath(output_dir())), "textures")
    atlas.write({name: side_marks(spec) for name, spec in TRAFFIC.items()}, ATLAS_PNG, textures)


if __name__ == "__main__":
    build()
