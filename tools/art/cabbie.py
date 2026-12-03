import math
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

import bmesh  # noqa: E402
from mathutils import Vector  # noqa: E402

from common import (  # noqa: E402
    Builder,
    beam,
    box,
    chamfer,
    cylinder,
    decal,
    empty,
    lettering,
    material,
    place,
    profile,
    quad,
    rect,
)

CAB_BUDGET = 6000

HALF_LENGTH = 2.25
HALF_WIDTH = 0.9
WHEEL_RADIUS = 0.4
TYRE_WIDTH = 0.28
TRACK = HALF_WIDTH - TYRE_WIDTH / 2 - 0.02
FRONT_AXLE = 1.43
REAR_AXLE = -1.32
ARCH = 0.46
FLARE = 0.07
ROCKER = 0.3
BELT = 1.21
ROOF = 1.72
BELT_HALF = 0.84
ROOF_HALF = 0.68
WINDSCREEN = (0.93, 0.49)
REAR_SCREEN = (-1.45, -0.98)
B_PILLAR = -0.18
C_PILLAR = (-1.12, -0.9)
FLOORS = ((-0.78, 0.85, 0.48), (-1.4, -0.78, 0.92))
SEAT = (0.12, -0.38, 0.66)
DOOR = (-1.16, -0.18)
DOOR_SKIN = 0.015
CHECKER = 0.08
CHECKER_Z = 0.93
CHECKER_SPAN = (-2.12, 1.75)
PLATE = (0.46, 0.12)
PLATE_Z = 0.56
SIGN_X = -0.2


def materials():
    return {
        "paint": material("paint_#FFC21A", "#FFC21A", 0.35, 0.1),
        "trim": material("trim", "#3A3D44", 0.5),
        "chrome": material("chrome", "#E3E7EC", 0.2, 0.85),
        "checker_dark": material("checker_dark", "#1B1B1F", 0.6),
        "checker_light": material("checker_light", "#FFFFFF", 0.6),
        "glass": material("glass", "#1F3346", 0.1, 0.0, alpha=0.55),
        "interior": material("interior", "#2B2D33", 0.9),
        "tyre": material("tyre", "#1E1F22", 0.95),
        "rim": material("rim", "#9BA1A8", 0.35, 0.6),
        "light_head": material("light_head", "#FFF6D8", 0.3, emission="#FFF0C0", strength=1.5),
        "light_brake": material("light_brake", "#C0101A", 0.4, emission="#FF2A2A", strength=0.3),
        "light_reverse": material("light_reverse", "#F4F1E6", 0.3),
        "light_indicator": material("light_indicator", "#FF9A1A", 0.4),
        "sign": material("sign_#FFD23F", "#FFD23F", 0.4, emission="#FFD23F", strength=0.6),
        "sign_text": material("sign_text", "#1B1B1F", 0.6),
        "plate": material("plate", "#F4F1E6", 0.5),
    }


def arc(axle, radius, start=math.pi, stop=0.0, steps=6):
    return [
        (axle + radius * math.cos(a), WHEEL_RADIUS + radius * math.sin(a))
        for a in (start + (stop - start) * i / steps for i in range(steps + 1))
    ]


def wheel_arch(axle):
    return [(axle - ARCH, ROCKER), *arc(axle, ARCH), (axle + ARCH, ROCKER)]


def cabin_cut():
    (low_rear, low_front, low), (high_rear, _, high) = FLOORS
    return [
        (low_front, BELT),
        (low_front, low),
        (low_rear, low),
        (low_rear, high),
        (high_rear, high),
        (high_rear, BELT),
    ]


def side_profile():
    return [
        (-HALF_LENGTH, ROCKER + 0.1),
        (-HALF_LENGTH + 0.1, ROCKER),
        *wheel_arch(REAR_AXLE),
        *wheel_arch(FRONT_AXLE),
        (HALF_LENGTH - 0.1, ROCKER),
        (HALF_LENGTH, ROCKER + 0.1),
        (HALF_LENGTH, 0.98),
        (HALF_LENGTH - 0.08, 1.04),
        (1.0, 1.18),
        (WINDSCREEN[0] + 0.06, BELT),
        *cabin_cut(),
        (REAR_SCREEN[0] - 0.1, BELT + 0.02),
        (-2.15, 1.2),
        (-HALF_LENGTH, 1.14),
    ]


def flare(axle, side):
    outer, inner = ARCH + FLARE, ARCH
    foot = ROCKER + 0.02
    points = [
        (axle - outer, foot),
        *arc(axle, outer),
        (axle + outer, foot),
        (axle + inner, foot),
        *arc(axle, inner, 0.0, math.pi),
        (axle - inner, foot),
    ]
    return place(profile(points, 0.02, bevel=0.01), (0, side * (HALF_WIDTH + 0.02), 0))


def lower_body(body, mats):
    body.add(profile(side_profile(), HALF_WIDTH, bevel=0.04), mats["paint"])
    for axle in (REAR_AXLE, FRONT_AXLE):
        well = [(axle + ARCH, ROCKER), *arc(axle, ARCH, 0.0, math.pi), (axle - ARCH, ROCKER)]
        body.add(profile(well, HALF_WIDTH - 0.06), mats["tyre"])
        for side in (1, -1):
            body.add(flare(axle, side), mats["paint"])
    for x0, x1, floor in FLOORS:
        length, centre = x1 - x0, (x0 + x1) / 2
        height, z = BELT - floor, (BELT + floor) / 2
        for side in (1, -1):
            body.add(box((length, 0.02, height), (centre, side * (HALF_WIDTH - 0.01), z)), mats["paint"])
            body.add(box((length, 0.04, height), (centre, side * (HALF_WIDTH - 0.04), z)), mats["interior"])
        body.add(box((length, BELT_HALF * 2, 0.03), (centre, 0, floor + 0.01)), mats["interior"])
    skirt = FRONT_AXLE - ARCH - (REAR_AXLE + ARCH) - 0.04
    centre = (FRONT_AXLE - ARCH + REAR_AXLE + ARCH) / 2
    for side in (1, -1):
        body.add(
            box((skirt, 0.07, 0.16), (centre, side * (HALF_WIDTH - 0.01), ROCKER + 0.02), bevel=0.02), mats["trim"]
        )


def glasshouse(x, t, side):
    return (x, side * (BELT_HALF + (ROOF_HALF - BELT_HALF) * t), BELT + (ROOF - BELT) * t)


def greenhouse(body, mats):
    front, rear = WINDSCREEN, REAR_SCREEN
    body.add(
        quad(
            [
                glasshouse(front[0], 0, -1),
                glasshouse(front[0], 0, 1),
                glasshouse(front[1], 1, 1),
                glasshouse(front[1], 1, -1),
            ]
        ),
        mats["glass"],
    )
    body.add(
        quad(
            [
                glasshouse(rear[0], 0, 1),
                glasshouse(rear[0], 0, -1),
                glasshouse(rear[1], 1, -1),
                glasshouse(rear[1], 1, 1),
            ]
        ),
        mats["glass"],
    )
    for side in (1, -1):

        def g(x, t, side=side):
            return glasshouse(x, t, side)

        windows = (
            [g(front[0], 0), g(B_PILLAR, 0), g(B_PILLAR - 0.06, 1), g(front[1], 1)],
            [g(B_PILLAR, 0), g(C_PILLAR[0], 0), g(C_PILLAR[1], 1), g(B_PILLAR - 0.06, 1)],
        )
        for pane in windows:
            body.add(quad(pane if side > 0 else list(reversed(pane))), mats["glass"])
        c_panel = [g(C_PILLAR[0], 0), g(rear[0], 0), g(rear[1], 1), g(C_PILLAR[1], 1)]
        body.add(quad(c_panel if side > 0 else list(reversed(c_panel))), mats["paint"])
        body.add(beam(g(front[0], 0), g(front[1], 1), 0.07), mats["paint"])
        body.add(beam(g(rear[0], 0), g(rear[1], 1), 0.07), mats["paint"])
        body.add(beam(g(B_PILLAR, 0), g(B_PILLAR - 0.06, 1), 0.08), mats["trim"])
        body.add(beam(g(C_PILLAR[0], 0), g(C_PILLAR[1], 1), 0.04), mats["trim"])
        body.add(beam(g(front[0], 0), g(C_PILLAR[0], 0), 0.035), mats["trim"])
        body.add(beam(g(front[1], 1), g(C_PILLAR[1], 1), 0.035), mats["trim"])
    roof_length = front[1] - rear[1] + 0.1
    body.add(
        box((roof_length, ROOF_HALF * 2 + 0.06, 0.07), ((front[1] + rear[1]) / 2, 0, ROOF + 0.025), bevel=0.03),
        mats["paint"],
    )
    body.add(beam((-1.0, -0.6, ROOF - 0.04), (-1.14, -0.64, ROOF + 0.36), 0.015), mats["trim"])


def interior(body, mats):
    low = FLOORS[0][2]
    dash_top = BELT + 0.06
    body.add(
        box((0.26, BELT_HALF * 2 - 0.1, dash_top - low), (WINDSCREEN[0] - 0.16, 0, (dash_top + low) / 2), bevel=0.03),
        mats["interior"],
    )
    seat_x, seat_y, seat_z = SEAT
    back_top = BELT + 0.2
    for y in (seat_y, -seat_y):
        body.add(
            box((0.14, 0.42, back_top - seat_z), (seat_x - 0.25, y, (back_top + seat_z) / 2), bevel=0.03),
            mats["interior"],
        )


def nose(body, mats):
    front = HALF_LENGTH
    body.add(box((0.12, HALF_WIDTH * 2 + 0.02, 0.3), (front + 0.02, 0, 0.56), bevel=0.04), mats["paint"])
    body.add(box((0.14, HALF_WIDTH * 2 - 0.1, 0.12), (front, 0, 0.36), bevel=0.03), mats["trim"])
    body.add(box((0.03, 0.9, 0.26), (front, 0, 0.88), bevel=0.01), mats["chrome"])
    body.add(box((0.04, 0.84, 0.2), (front + 0.01, 0, 0.88)), mats["trim"])
    for z in (0.83, 0.93):
        body.add(box((0.02, 0.8, 0.015), (front + 0.03, 0, z)), mats["chrome"])
    body.add(box((0.03, 0.09, 0.09), (front + 0.04, 0, 0.88), rot=("X", math.pi / 4)), mats["chrome"])
    for side in (1, -1):
        body.add(box((0.05, 0.4, 0.2), (front, side * 0.64, 0.88), bevel=0.015), mats["trim"])
        for y in (0.53, 0.74):
            body.add(box((0.03, 0.16, 0.14), (front + 0.02, side * y, 0.88), bevel=0.01), mats["light_head"])
        body.add(box((0.04, 0.16, 0.07), (front + 0.07, side * 0.7, 0.6), bevel=0.01), mats["light_indicator"])
        body.add(box((0.14, 0.03, 0.09), (front - 0.1, side * (HALF_WIDTH + 0.005), 0.88)), mats["light_indicator"])


def tail(body, mats):
    rear = -HALF_LENGTH
    body.add(box((0.12, HALF_WIDTH * 2 + 0.02, 0.3), (rear - 0.02, 0, 0.56), bevel=0.04), mats["paint"])
    body.add(box((0.14, HALF_WIDTH * 2 - 0.1, 0.12), (rear, 0, 0.36), bevel=0.03), mats["trim"])
    body.add(box((0.03, 0.46, 0.2), (rear, 0, 0.94)), mats["trim"])
    for side in (1, -1):
        body.add(box((0.04, 0.4, 0.22), (rear, side * 0.63, 0.94), bevel=0.015), mats["light_brake"])
        body.add(box((0.03, 0.1, 0.1), (rear - 0.02, side * 0.5, 0.94)), mats["light_reverse"])
        body.add(box((0.14, 0.03, 0.18), (rear + 0.08, side * (HALF_WIDTH + 0.005), 0.95)), mats["light_brake"])
        body.add(cylinder(0.05, 0.16, 8, (rear - 0.08, side * 0.5, 0.34), axis="X"), mats["chrome"])
        body.add(cylinder(0.035, 0.17, 8, (rear - 0.08, side * 0.5, 0.34), axis="X"), mats["tyre"])
    body.add(cylinder(0.025, 0.03, 6, (rear - 0.005, 0, 1.06), axis="X"), mats["chrome"])
    plate_w, plate_h = PLATE
    plate = rect(-plate_w / 2, -plate_h / 2, plate_w / 2, plate_h / 2)
    for x, right in ((HALF_LENGTH + 0.085, (0, 1, 0)), (rear - 0.085, (0, -1, 0))):
        body.add(decal((x, 0, PLATE_Z), right, (0, 0, 1), plate), mats["plate"])


def spoiler(body, mats):
    body.add(box((0.36, 1.5, 0.07), (-2.04, 0, 1.36), bevel=0.02, rot=("Y", 0.22)), mats["paint"])
    for y in (0.55, -0.55):
        body.add(box((0.16, 0.06, 0.14), (-2.0, y, 1.27), bevel=0.01), mats["paint"])
    for y in (0.76, -0.76):
        body.add(box((0.38, 0.04, 0.16), (-2.04, y, 1.37), bevel=0.01, rot=("Y", 0.22)), mats["paint"])


def sides(body, mats):
    for side in (1, -1):
        y = side * (HALF_WIDTH + 0.1)
        body.add(box((0.1, 0.12, 0.13), (WINDSCREEN[0] - 0.1, y, BELT + 0.09), bevel=0.02), mats["trim"])
        body.add(box((0.06, 0.1, 0.04), (WINDSCREEN[0] - 0.08, side * (HALF_WIDTH + 0.03), BELT + 0.03)), mats["trim"])
        seams = (WINDSCREEN[0] - 0.11, B_PILLAR) if side > 0 else (WINDSCREEN[0] - 0.11, B_PILLAR, DOOR[0])
        for x in seams:
            seam = rect(-0.006, ROCKER + 0.04, 0.006, BELT - 0.02)
            right = (-1, 0, 0) if side > 0 else (1, 0, 0)
            body.add(decal((x, side * (HALF_WIDTH + 0.004), 0), right, (0, 0, 1), seam), mats["trim"])
        handles = (0.0,) if side > 0 else (0.0, -1.0)
        for x in handles:
            body.add(box((0.14, 0.02, 0.035), (x, side * (HALF_WIDTH + 0.01), BELT - 0.08)), mats["trim"])


def checker(body, door, mats):
    rows = 2
    start, end = CHECKER_SPAN
    count = int((end - start) / CHECKER)
    door_x0, door_x1 = DOOR
    for side in (1, -1):
        right = (-1, 0, 0) if side > 0 else (1, 0, 0)
        for i in range(count):
            x = start + i * CHECKER
            on_door = side > 0 and door_x0 < x + CHECKER / 2 < door_x1
            for row in range(rows):
                mat = mats["checker_dark" if (i + row) % 2 == 0 else "checker_light"]
                z = CHECKER_Z + row * CHECKER
                if on_door:
                    origin = (x - door_x1, DOOR_SKIN + 0.004, z)
                    door.add(decal(origin, right, (0, 0, 1), rect(-CHECKER, 0, 0, CHECKER)), mat)
                else:
                    u = -x - CHECKER if side > 0 else x
                    origin = (0, side * (HALF_WIDTH + 0.006), z)
                    body.add(decal(origin, right, (0, 0, 1), rect(u, 0, u + CHECKER, CHECKER)), mat)


def frustum(bottom, top, z0, z1):
    bm = bmesh.new()
    (bx, by), (tx, ty) = bottom, top
    corners = ((1, 1), (-1, 1), (-1, -1), (1, -1))
    low = [bm.verts.new((sx * bx, sy * by, z0)) for sx, sy in corners]
    high = [bm.verts.new((sx * tx, sy * ty, z1)) for sx, sy in corners]
    bm.faces.new(list(reversed(low)))
    bm.faces.new(high)
    for i in range(4):
        j = (i + 1) % 4
        bm.faces.new([low[i], low[j], high[j], high[i]])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    return chamfer(bm, 0.02)


def roof_sign(body, mats):
    base = ROOF + 0.06
    bottom, top, z0, z1 = (0.23, 0.39), (0.17, 0.31), base + 0.05, base + 0.27
    body.add(box((0.3, 0.6, 0.05), (SIGN_X, 0, base + 0.025)), mats["trim"])
    body.add(place(frustum(bottom, top, z0, z1), (SIGN_X, 0, 0)), mats["sign"])
    lean = Vector((top[0] - bottom[0], 0, z1 - z0)).normalized()
    for facing in (1, -1):
        up = Vector((facing * lean.x, 0, lean.z))
        normal = Vector((facing * lean.z, 0, -lean.x))
        centre = Vector((SIGN_X + facing * (bottom[0] + top[0]) / 2, 0, (z0 + z1) / 2)) + normal * 0.004
        lettering("TAXI", centre, (0, facing, 0), up, 0.12, body, mats["sign_text"])


def door_panel(mats):
    x0, x1 = DOOR
    radius = ARCH + FLARE
    start = math.acos((x0 - REAR_AXLE) / radius)
    outline = [(x1, ROCKER + 0.04), (x1, BELT - 0.02), (x0, BELT - 0.02), *arc(REAR_AXLE, radius, start, 0.0, 4)]
    outline += [(REAR_AXLE + radius, ROCKER + 0.04)]
    door = Builder()
    door.add(profile([(x - x1, z) for x, z in outline], DOOR_SKIN, bevel=0.006), mats["paint"])
    door.add(box((0.14, 0.02, 0.035), (x0 - x1 + 0.18, DOOR_SKIN + 0.01, BELT - 0.08)), mats["trim"])
    return door


def wheel(name, parent, loc, side, mats):
    builder = Builder()
    builder.add(chamfer(cylinder(WHEEL_RADIUS, TYRE_WIDTH, 16, axis="Y"), 0.035), mats["tyre"])
    face = side * TYRE_WIDTH / 2
    builder.add(cylinder(0.27, 0.012, 16, (0, face, 0), axis="Y"), mats["rim"])
    builder.add(cylinder(0.23, 0.012, 16, (0, face + side * 0.008, 0), axis="Y"), mats["tyre"])
    for k in range(5):
        spoke = place(box((0.2, 0.03, 0.07)), (0.14, 0, 0))
        builder.add(place(spoke, (0, face + side * 0.015, 0), ("Y", k * 2 * math.pi / 5)), mats["rim"])
    builder.add(cylinder(0.07, 0.03, 8, (0, face + side * 0.02, 0), axis="Y"), mats["chrome"])
    return builder.object(name, parent, loc)


def wheels(root, mats):
    for axle, tag in ((FRONT_AXLE, "f"), (REAR_AXLE, "r")):
        for side, label in ((1, "l"), (-1, "r")):
            loc = (axle, side * TRACK, WHEEL_RADIUS)
            if tag == "f":
                wheel(f"wheel_f{label}", empty(f"steer_f{label}", root, loc), (0, 0, 0), side, mats)
            else:
                wheel(f"wheel_r{label}", root, loc, side, mats)


def steering_wheel(root, mats):
    seat_x, seat_y, seat_z = SEAT
    builder = Builder()
    builder.add(cylinder(0.16, 0.04, 8, axis="X"), mats["trim"])
    builder.add(beam((0.18, 0, -0.12), (0, 0, 0), 0.04), mats["trim"])
    builder.object("steering_wheel", root, (seat_x + 0.4, seat_y, seat_z + 0.38))


def cabbie():
    mats = materials()
    root = empty("cabbie")
    body = Builder()
    door = door_panel(mats)
    lower_body(body, mats)
    greenhouse(body, mats)
    interior(body, mats)
    nose(body, mats)
    tail(body, mats)
    spoiler(body, mats)
    sides(body, mats)
    checker(body, door, mats)
    roof_sign(body, mats)
    body.object("body", root)
    door.object("door_l", root, (DOOR[1], HALF_WIDTH + DOOR_SKIN + 0.001, 0))
    empty("driver_seat", root, SEAT)
    steering_wheel(root, mats)
    wheels(root, mats)
    return root
