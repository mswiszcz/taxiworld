import math
import os
import sys
from dataclasses import dataclass, field

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

import bmesh  # noqa: E402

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
    lettering,
    material,
    place,
    profile,
    quad,
    rect,
    reset_scene,
    spoke,
    wire_rim,
)

TAXI_YELLOW = "#FFC21A"
CHECKER_SIZE = 0.09
PLATE = (0.46, 0.12)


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
    taxi: bool = True
    round_lights: bool = False
    grille: bool = False
    spoiler: bool = False
    b_pillar: bool = True
    cargo_until: float | None = None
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
        if self.cargo_until is not None:
            return self.cargo_until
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
        "skin": material("traffic_skin", "#E0A882", 0.7),
        "hair": material("traffic_hair", "#3A2A20", 0.9),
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
    if s.cargo_until is not None:
        points += [(max(s.cabin_rear - 0.1, -s.length / 2 + 0.03), s.belt)]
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
    builder.add(quad(rear_glass), mats["paint" if s.cargo_until is not None else "glass"])
    for y in (hw, -hw):
        builder.add(beam((s.cabin_front, y, belt), (front_top, y, roof), 0.09), mats["paint"])
        builder.add(beam((s.cabin_rear, y, belt), (rear_top, y, roof), 0.11), mats["paint"])
        if s.b_pillar:
            mid = (front_top + rear_top) / 2 - 0.15
            builder.add(beam((mid, y, belt), (mid, y, roof), 0.1), mats["paint"])
        if s.cargo_until is not None:
            panel = [(s.cabin_rear, y, belt), (s.cargo_until, y, belt), (s.cargo_until, y, roof), (rear_top, y, roof)]
            builder.add(quad(panel if y < 0 else list(reversed(panel))), mats["paint"])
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
    if s.taxi:
        builder.add(box((0.06, 0.3, 0.13), (rear, y, tail_z + 0.035), bevel=0.02), mats["light_brake"])
        builder.add(box((0.06, 0.3, 0.07), (rear, y, tail_z - 0.065), bevel=0.01), mats["light_reverse"])
    else:
        builder.add(box((0.06, 0.3, 0.2), (rear, y, tail_z), bevel=0.02), mats["light_brake"])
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
    if not s.taxi:
        builder.add(cylinder(0.05, 0.2, 6, exhaust_at(s), axis="X"), mats["trim"])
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


def wheel(name, parent, loc, radius, mats, width=0.34, faces=None, disc=False):
    builder = Builder()
    builder.add(cylinder(radius, width, 10, axis="Y"), mats["tyre"])
    if faces is None:
        builder.add(cylinder(radius * 0.62, width + 0.02, 8, axis="Y"), mats["rim"])
        builder.add(cylinder(radius * 0.22, width + 0.06, 6, axis="Y"), mats["chrome"])
        return builder.object(name, parent, loc)
    obj = builder.object(name, parent, loc)
    rims(name.rsplit("_", 1)[1], obj, radius, width, faces, mats, disc)
    return obj


def wheels(s, root, mats, prefix=""):
    track = s.half_width - 0.14
    pair = ((track, "l"), (-track, "r"))
    for axle, tag in ((s.front_axle, "f"), (s.rear_axle, "r")):
        for y, side in ((0, "l"),) if tag == "f" and s.nose else pair:
            loc = (axle, y, s.wheel_radius)
            faces = ((1, -1) if y == 0 else ((1,) if y > 0 else (-1,))) if s.taxi else None
            fit = (s.wheel_radius, mats, s.tyre_width, faces, s.disc_rims)
            if tag == "f":
                pivot = empty(f"{prefix}steer_f{side}", root, loc)
                wheel(f"{prefix}wheel_f{side}", pivot, (0, 0, 0), *fit)
            else:
                wheel(f"{prefix}wheel_r{side}", root, loc, *fit)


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


def dummy_driver(s, builder, mats):
    seat_y = -(s.half_width - 0.55)
    seat_top = s.belt + 0.26
    builder.add(
        box((0.26, 0.36, seat_top - s.floor), (s.seat_x, seat_y, (seat_top + s.floor) / 2), bevel=0.04),
        mats["interior"],
    )
    builder.add(box((0.3, 0.3, 0.3), (s.seat_x + 0.02, seat_y, s.belt + 0.42), bevel=0.04), mats["skin"])
    builder.add(box((0.3, 0.32, 0.1), (s.seat_x - 0.01, seat_y, s.belt + 0.59), bevel=0.03), mats["hair"])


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


def vehicle(name, s, prefix=""):
    mats = materials(s)
    root = empty(name)
    body = Builder()
    points, arch_top = side_profile(s)
    body.add(profile(points, s.half_width, bevel=s.bevel), mats["paint"])
    if s.nose:
        nose(s, body, mats)
    cabin(s, body, mats)
    lights(s, body, mats)
    door_parts = None
    if s.taxi:
        door_parts, hinge = door(s, root, mats)
        checker(s, body, door_parts, mats, arch_top)
        sign(s, body, mats)
    else:
        dummy_driver(s, body, mats)
    for extra in s.extras:
        extra(s, body, mats)
    body.object(f"{prefix}body", root)
    if door_parts:
        door_parts.object("door_l", root, hinge)
        empty("driver_seat", root, (s.seat_x, -(s.half_width - 0.55), s.belt - 0.2))
        steering_wheel(s, root, mats)
        spoilers(s, root, mats)
        exhausts(s, root, mats)
        effect_anchors(root, anchor_points(s))
    wheels(s, root, mats, prefix)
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


def traffic_car(base, **changes):
    values = dict(base.__dict__)
    values.update(taxi=False, door=(0.0, 0.0), spoiler=False, **changes)
    return Shape(**values)


TRAFFIC = {
    "sedan": traffic_car(TAXIS["roadster"], paint="#E2231A", wheel_radius=0.35, belt=0.94, roof=1.58, hood=0.78),
    "hatchback": traffic_car(TAXIS["hatch"], paint="#2F6FE0", wheel_radius=0.36, belt=1.02, roof=1.74, hood=0.9),
    "van": traffic_car(
        TAXIS["hatch"],
        paint="#F2F2F2",
        length=4.7,
        half_width=1.0,
        front_axle=1.55,
        rear_axle=-1.5,
        belt=1.18,
        hood=1.0,
        deck=1.9,
        cabin_front=1.25,
        cabin_rear=-2.3,
        screen_run=0.42,
        rear_run=0.0,
        roof=2.3,
        seat_x=0.55,
        cargo_until=0.1,
    ),
    "estate": traffic_car(
        TAXIS["roadster"],
        paint="#19B5A5",
        wheel_radius=0.36,
        belt=0.98,
        roof=1.66,
        cabin_rear=-1.95,
        rear_run=0.14,
        hood=0.8,
        deck=0.98,
    ),
    "compact": traffic_car(
        TAXIS["hatch"],
        paint="#8A4FD8",
        length=3.2,
        half_width=0.85,
        wheel_radius=0.34,
        front_axle=0.98,
        rear_axle=-0.98,
        belt=0.96,
        hood=0.86,
        deck=0.98,
        cabin_front=0.62,
        cabin_rear=-1.5,
        screen_run=0.4,
        rear_run=0.18,
        roof=1.66,
        seat_x=-0.05,
    ),
}


def blackcab():
    return Shape(
        length=4.3,
        half_width=0.97,
        wheel_radius=0.42,
        front_axle=1.4,
        rear_axle=-1.38,
        belt=1.2,
        hood=1.06,
        deck=1.12,
        cabin_front=0.72,
        cabin_rear=-1.62,
        screen_run=0.3,
        rear_run=0.18,
        roof=2.02,
        seat_x=0.1,
        round_lights=True,
        paint="#1B1B1F",
        sign_color="#FF9A1A",
        taxi=False,
        extras=[sign],
        grille=True,
    )


def bus():
    root = empty("bus")
    red = material("bus_red", "#E2231A", 0.45, 0.1)
    cream = material("bus_cream", "#F4ECD8", 0.6)
    glass = material("bus_glass", "#1E2A36", 0.15)
    trim = material("trim", "#2A2A30", 0.5)
    head = material("light_head", "#FFF6D8", 0.3, emission="#FFF0C0", strength=1.5)
    brake = material("light_brake", "#C0101A", 0.4, emission="#FF2A2A", strength=0.3)
    display = material("bus_display", "#1B1B1F", 0.4, emission="#FFB21A", strength=0.4)
    mats = {"tyre": material("tyre", "#1A1A1C", 0.95), "rim": material("rim", "#C8CDD3", 0.35, 0.6)}
    mats["chrome"] = material("chrome", "#E3E7EC", 0.2, 0.85)
    length, half = 8.0, 1.25
    body = Builder()
    lower = [(-length / 2, 0.3)]
    for axle in (-2.4, 2.6):
        lower += [(axle - 0.65, 0.3), (axle - 0.5, 1.08), (axle + 0.5, 1.08), (axle + 0.65, 0.3)]
    lower += [(length / 2, 0.3), (length / 2, 1.8), (-length / 2, 1.8)]
    body.add(profile(lower, half, bevel=0.08), red)
    body.add(box((length - 0.2, half * 2 + 0.02, 0.75), (0, 0, 2.15), bevel=0.04), glass)
    body.add(box((length, half * 2, 0.55), (0, 0, 2.8), bevel=0.06), red)
    body.add(box((length - 0.2, half * 2 + 0.02, 0.75), (0, 0, 3.45), bevel=0.04), glass)
    body.add(box((length, half * 2, 0.5), (0, 0, 4.05), bevel=0.12), red)
    body.add(box((length + 0.02, half * 2 + 0.02, 0.08), (0, 0, 2.58)), cream)
    for x in range(-3, 4):
        for z in (2.15, 3.45):
            body.add(box((0.1, half * 2 + 0.04, 0.75), (x * 1.1, 0, z)), red)
    body.add(box((0.06, 1.6, 0.32), (length / 2 + 0.01, 0, 3.0)), display)
    for side in (1, -1):
        body.add(box((0.06, 0.3, 0.2), (length / 2, side * 0.85, 0.75), bevel=0.02), head)
        body.add(box((0.06, 0.24, 0.3), (-length / 2, side * 0.95, 0.85), bevel=0.02), brake)
    for x in (length / 2 + 0.08, -length / 2 - 0.08):
        body.add(box((0.2, half * 2 + 0.04, 0.24), (x, 0, 0.42), bevel=0.05), trim)
    body.add(box((0.5, 0.08, 1.3), (2.7, -half - 0.01, 1.15)), glass)
    body.object("bus_body", root)
    for x, tag in ((2.6, "f"), (-2.4, "r")):
        for y, side in ((half - 0.1, "l"), (-(half - 0.1), "r")):
            wheel(f"bus_wheel_{tag}{side}", root, (x, y, 0.5), 0.5, mats)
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
    traffic = [vehicle(name, shape, f"{name}_") for name, shape in TRAFFIC.items()]
    traffic.append(vehicle("blackcab", blackcab(), "blackcab_"))
    traffic.append(bus())
    bake_vertex_ao(traffic)
    export(traffic, "traffic.glb")


if __name__ == "__main__":
    build()
