import os
import sys
from dataclasses import dataclass, field

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

from mathutils import Vector  # noqa: E402

from common import (  # noqa: E402
    Builder,
    beam,
    box,
    clear_materials,
    cylinder,
    empty,
    export,
    material,
    profile,
    quad,
    reset_scene,
)

VEHICLE_BUDGET = 3000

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
    extras: list = field(default_factory=list)

    @property
    def arch_top(self):
        return 2 * self.wheel_radius + 0.07

    @property
    def floor(self):
        return max(self.arch_top + 0.04, self.belt - 0.3)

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
        "sign": material(f"sign_{shape.sign_color}", shape.sign_color, 0.4, emission=shape.sign_color, strength=0.6),
        "sign_text": material("sign_text", "#1B1B1F", 0.6),
        "plate": material("plate", "#F4F1E6", 0.5),
        "skin": material("traffic_skin", "#E0A882", 0.7),
        "hair": material("traffic_hair", "#3A2A20", 0.9),
    }


def decal(origin, right, up, points):
    origin, right, up = Vector(origin), Vector(right), Vector(up)
    return quad([origin + right * u + up * v for u, v in points])


def rect(u0, v0, u1, v1):
    return [(u0, v0), (u1, v0), (u1, v1), (u0, v1)]


def stroke(a, b, width):
    a, b = Vector(a), Vector(b)
    side = (b - a).normalized()
    normal = Vector((-side.y, side.x)) * width / 2
    return [tuple(a - normal), tuple(b - normal), tuple(b + normal), tuple(a + normal)]


LETTERS = {
    "T": lambda w, h, t: [rect(0, h - t, w, h), rect(w / 2 - t / 2, 0, w / 2 + t / 2, h - t)],
    "A": lambda w, h, t: [
        rect(0, 0, t, h - t),
        rect(w - t, 0, w, h - t),
        rect(0, h - t, w, h),
        rect(t, h * 0.42, w - t, h * 0.42 + t),
    ],
    "X": lambda w, h, t: [stroke((0, 0), (w, h), t * 1.1), stroke((0, h), (w, 0), t * 1.1)],
    "I": lambda w, h, t: [rect(w / 2 - t / 2, 0, w / 2 + t / 2, h)],
}


def lettering(text, origin, right, up, height, builder, mat):
    width, thick, gap = height * 0.7, height * 0.24, height * 0.22
    widths = [thick * 2 if ch == "I" else width for ch in text]
    total = sum(widths) + gap * (len(text) - 1)
    cursor = -total / 2
    for ch, w in zip(text, widths):
        for poly in LETTERS[ch](w, height, thick):
            shifted = [(u + cursor, v - height / 2) for u, v in poly]
            builder.add(decal(origin, right, up, shifted), mat)
        cursor += w + gap


def side_profile(s):
    r, b = s.wheel_radius, s.bottom
    arch_top = s.arch_top
    arch = r + 0.1
    points = [(-s.length / 2, b + 0.05)]
    for axle in (s.rear_axle, s.front_axle):
        points += [
            (axle - arch, b),
            (axle - arch * 0.75, arch_top),
            (axle + arch * 0.75, arch_top),
            (axle + arch, b),
        ]
    points += [
        (s.length / 2, b + 0.05),
        (s.length / 2, s.hood),
        (s.cabin_front + 0.15, s.belt),
        (s.cabin_front + 0.15, s.floor),
        (s.cabin_back, s.floor),
        (s.cabin_back, s.belt),
    ]
    if s.cargo_until is not None:
        points += [(max(s.cabin_rear - 0.1, -s.length / 2 + 0.03), s.belt)]
    points += [(-s.length / 2, s.deck)]
    return points, arch_top


def checker(s, builder, door_builder, mats, arch_top):
    rows = 2
    z0 = arch_top + 0.04
    size = min(CHECKER_SIZE, (s.belt - 0.05 - z0) / rows)
    start = -s.length / 2 + 0.2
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
        mats["paint"],
    )
    floor = s.floor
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


def lights(s, builder, mats):
    front, rear = s.length / 2, -s.length / 2
    light_z = (s.hood + max(s.bottom + 0.3, 2 * s.wheel_radius - 0.05)) / 2
    for side in (1, -1):
        y = side * (s.half_width - 0.28)
        if s.round_lights:
            builder.add(cylinder(0.15, 0.08, 8, (front + 0.01, y, light_z), axis="X"), mats["light_head"])
            builder.add(cylinder(0.18, 0.06, 8, (front, y, light_z), axis="X"), mats["chrome"])
        else:
            builder.add(box((0.06, 0.34, 0.16), (front, y, light_z), bevel=0.02), mats["light_head"])
        tail_z = s.deck - 0.16
        builder.add(box((0.06, 0.3, 0.2), (rear, y, tail_z), bevel=0.02), mats["light_brake"])
        builder.add(box((0.06, 0.12, 0.2), (rear, y - side * 0.24, tail_z), bevel=0.01), mats["light_indicator"])
        mirror = box((0.12, 0.16, 0.12), (s.cabin_front - 0.05, side * (s.half_width + 0.08), s.belt + 0.08), 0.02)
        builder.add(mirror, mats["paint"])
    for x in (front + 0.13, rear - 0.13):
        builder.add(
            box((0.24, s.half_width * 2 + 0.06, 0.22), (x, 0, s.bottom + 0.12), bevel=0.05),
            mats["trim"],
        )
    plate_w, plate_h = PLATE
    plate = rect(-plate_w / 2, -plate_h / 2, plate_w / 2, plate_h / 2)
    for x, right in ((front + 0.255, (0, 1, 0)), (rear - 0.255, (0, -1, 0))):
        builder.add(decal((x, 0, s.bottom + 0.12), right, (0, 0, 1), plate), mats["plate"])
    if s.grille:
        builder.add(box((0.05, 0.62, 0.3), (front, 0, light_z + 0.02), bevel=0.02), mats["chrome"])
        builder.add(box((0.05, 0.5, 0.22), (front + 0.012, 0, light_z + 0.02)), mats["trim"])
    builder.add(cylinder(0.05, 0.2, 6, (rear - 0.05, -(s.half_width - 0.35), s.bottom + 0.05), axis="X"), mats["trim"])
    strip_start, strip_end = rear + 0.15, s.cabin_front + 0.1
    for y in (1, -1):
        centre = ((strip_start + strip_end) / 2, y * (s.half_width + 0.012), s.belt - 0.03)
        builder.add(box((strip_end - strip_start, 0.03, 0.04), centre), mats["trim"])
    if s.spoiler:
        builder.add(box((0.28, s.half_width * 1.8, 0.05), (rear + 0.2, 0, s.deck + 0.2), bevel=0.02), mats["trim"])
        for y in (0.55, -0.55):
            builder.add(box((0.08, 0.06, 0.18), (rear + 0.22, y, s.deck + 0.09)), mats["trim"])


def sign(s, builder, mats):
    roof_top = s.roof + 0.11
    x = (s.cabin_front - s.screen_run + s.cabin_rear + s.rear_run) / 2
    builder.add(box((0.18, 0.5, 0.06), (x, 0, roof_top + 0.03)), mats["trim"])
    builder.add(box((0.34, 0.92, 0.3), (x, 0, roof_top + 0.2), bevel=0.04), mats["sign"])
    for face, right in ((x + 0.172, (0, 1, 0)), (x - 0.172, (0, -1, 0))):
        lettering("TAXI", (face, 0, roof_top + 0.2), right, (0, 0, 1), 0.17, builder, mats["sign_text"])


def wheel(name, parent, loc, radius, mats):
    builder = Builder()
    builder.add(cylinder(radius, 0.34, 10, axis="Y"), mats["tyre"])
    builder.add(cylinder(radius * 0.62, 0.36, 8, axis="Y"), mats["rim"])
    builder.add(cylinder(radius * 0.22, 0.4, 6, axis="Y"), mats["chrome"])
    return builder.object(name, parent, loc)


def wheels(s, root, mats, prefix=""):
    track = s.half_width - 0.14
    for axle, tag in ((s.front_axle, "f"), (s.rear_axle, "r")):
        for y, side in ((track, "l"), (-track, "r")):
            loc = (axle, y, s.wheel_radius)
            if tag == "f":
                pivot = empty(f"{prefix}steer_f{side}", root, loc)
                wheel(f"{prefix}wheel_f{side}", pivot, (0, 0, 0), s.wheel_radius, mats)
            else:
                wheel(f"{prefix}wheel_r{side}", root, loc, s.wheel_radius, mats)


def steering_wheel(s, root, mats):
    seat_y = -(s.half_width - 0.55)
    builder = Builder()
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


def vehicle(name, s, prefix=""):
    mats = materials(s)
    root = empty(name)
    body = Builder()
    points, arch_top = side_profile(s)
    body.add(profile(points, s.half_width, bevel=0.05), mats["paint"])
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
    wheels(s, root, mats, prefix)
    return root


TAXIS = {
    "cabbie": Shape(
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
        grille=True,
        door=(-1.15, -0.1),
    ),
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
    shape = Shape(**dict(TAXIS["cabbie"].__dict__))
    shape.paint = "#1B1B1F"
    shape.sign_color = "#FF9A1A"
    shape.taxi = False
    shape.extras = [sign]
    return shape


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
    for name, shape in TAXIS.items():
        reset_scene()
        clear_materials()
        export([vehicle(name, shape)], f"{name}.glb", VEHICLE_BUDGET)
    reset_scene()
    clear_materials()
    traffic = [vehicle(name, shape, f"{name}_") for name, shape in TRAFFIC.items()]
    traffic.append(vehicle("blackcab", blackcab(), "blackcab_"))
    traffic.append(bus())
    export(traffic, "traffic.glb", VEHICLE_BUDGET)


if __name__ == "__main__":
    build()
