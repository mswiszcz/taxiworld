import json
import math
import os
import re
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

import bmesh  # noqa: E402
import bpy  # noqa: E402
from mathutils import Vector  # noqa: E402

from common import (  # noqa: E402
    Builder,
    bake_vertex_ao_groups,
    beam,
    box,
    chamfer,
    clear_materials,
    cylinder,
    decal,
    descendants,
    empty,
    lettering,
    material,
    output_dir,
    place,
    profile,
    quad,
    rect,
    reset_scene,
)

HALF_LENGTH = 2.25
HALF_WIDTH = 0.9
WHEEL_RADIUS = 0.45
TYRE_WIDTH = 0.32
TRACK = HALF_WIDTH - TYRE_WIDTH / 2 + 0.04
FRONT_AXLE = 1.43
REAR_AXLE = -1.32
ARCH = 0.51
FLARE = 0.08
CHAMFER = 0.07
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
PLATE = (0.46, 0.12)
PLATE_Z = 0.56
SIGN_X = -0.2
BONNET = ((HALF_LENGTH - 0.08, 1.04), (1.0, 1.18))
PART_NODE = re.compile(r"^([a-z][A-Za-z]*)_(\d+)(?:_[a-z]+)?$")
DECAL_HALF_LENGTH = 2.4
DECAL_HEIGHT = 2.0


def materials():
    return {
        "paint": material("paint_#FFD22E", "#FFD22E", 0.35, 0.1),
        "trim": material("trim", "#3A3D44", 0.5),
        "chrome": material("chrome", "#E3E7EC", 0.2, 0.85),
        "glass": material("glass", "#1F3346", 0.1, 0.0, alpha=0.55),
        "interior": material("interior", "#2B2D33", 0.9),
        "tyre": material("tyre", "#1E1F22", 0.95),
        "rim": material("rim", "#9BA1A8", 0.35, 0.6),
        "light_head": material("light_head", "#FFF6D8", 0.3, emission="#FFF0C0", strength=1.5),
        "light_brake": material("light_brake", "#C0101A", 0.4, emission="#FF2A2A", strength=0.3),
        "light_reverse": material("light_reverse", "#F4F1E6", 0.3),
        "light_tail_core": material("light_tail_core", "#FF3B3B", 0.3, emission="#FF2A2A", strength=1.2),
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
    body.add(profile(side_profile(), HALF_WIDTH, bevel=CHAMFER), mats["paint"])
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
        box((roof_length, ROOF_HALF * 2 + 0.06, 0.07), ((front[1] + rear[1]) / 2, 0, ROOF + 0.025), bevel=0.034),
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
    body.add(box((0.03, 0.9, 0.26), (front, 0, 0.88), bevel=0.01), mats["chrome"])
    body.add(box((0.04, 0.84, 0.2), (front + 0.01, 0, 0.88)), mats["trim"])
    for z in (0.83, 0.93):
        body.add(box((0.02, 0.8, 0.015), (front + 0.03, 0, z)), mats["chrome"])
    body.add(box((0.03, 0.09, 0.09), (front + 0.04, 0, 0.88), rot=("X", math.pi / 4)), mats["chrome"])
    for side in (1, -1):
        body.add(box((0.05, 0.44, 0.22), (front, side * 0.64, 0.88), bevel=0.015), mats["trim"])
        for y in (0.535, 0.745):
            body.add(box((0.03, 0.2, 0.2), (front + 0.02, side * y, 0.88), bevel=0.01), mats["chrome"])
            body.add(box((0.03, 0.17, 0.17), (front + 0.035, side * y, 0.88), bevel=0.01), mats["light_head"])
        body.add(box((0.04, 0.16, 0.07), (front + 0.07, side * 0.7, 0.6), bevel=0.01), mats["light_indicator"])
        body.add(box((0.14, 0.03, 0.09), (front - 0.1, side * (HALF_WIDTH + 0.005), 0.88)), mats["light_indicator"])


def tail(body, mats):
    rear = -HALF_LENGTH
    body.add(box((0.03, 0.46, 0.2), (rear, 0, 0.94)), mats["trim"])
    for side in (1, -1):
        body.add(box((0.05, 0.44, 0.26), (rear, side * 0.64, 0.94), bevel=0.015), mats["trim"])
        body.add(box((0.18, 0.04, 0.26), (rear + 0.08, side * (HALF_WIDTH - 0.005), 0.95), bevel=0.01), mats["trim"])
        body.add(box((0.03, 0.2, 0.2), (rear - 0.02, side * 0.74, 0.94)), mats["light_brake"])
        body.add(box((0.03, 0.1, 0.2), (rear - 0.02, side * 0.585, 0.94)), mats["light_tail_core"])
        body.add(box((0.03, 0.07, 0.2), (rear - 0.02, side * 0.485, 0.94)), mats["light_reverse"])
        body.add(box((0.14, 0.03, 0.2), (rear + 0.08, side * (HALF_WIDTH + 0.02), 0.95)), mats["light_brake"])
    body.add(cylinder(0.025, 0.03, 6, (rear - 0.005, 0, 1.06), axis="X"), mats["chrome"])


def plates(builder, x, mats):
    plate_w, plate_h = PLATE
    plate = rect(-plate_w / 2, -plate_h / 2, plate_w / 2, plate_h / 2)
    right = (0, 1, 0) if x > 0 else (0, -1, 0)
    builder.add(decal((x, 0, PLATE_Z), right, (0, 0, 1), plate), mats["plate"])


def front_bumpers(root, mats):
    front = HALF_LENGTH
    stock = Builder()
    stock.add(box((0.12, HALF_WIDTH * 2 + 0.02, 0.3), (front + 0.02, 0, 0.56), bevel=0.05), mats["paint"])
    stock.add(box((0.14, HALF_WIDTH * 2 - 0.1, 0.12), (front, 0, 0.36), bevel=0.03), mats["trim"])
    plates(stock, front + 0.085, mats)
    stock.object("frontBumper_0", root)
    sport = Builder()
    sport.add(box((0.18, HALF_WIDTH * 2 + 0.04, 0.34), (front + 0.04, 0, 0.55), bevel=0.06), mats["paint"])
    sport.add(box((0.34, HALF_WIDTH * 2 + 0.06, 0.03), (front + 0.06, 0, 0.36), bevel=0.01), mats["trim"])
    for side in (1, -1):
        sport.add(box((0.04, 0.34, 0.12), (front + 0.12, side * 0.58, 0.5), bevel=0.02), mats["trim"])
    plates(sport, front + 0.135, mats)
    sport.object("frontBumper_1", root)


def rear_bumpers(root, mats):
    rear = -HALF_LENGTH
    stock = Builder()
    stock.add(box((0.12, HALF_WIDTH * 2 + 0.02, 0.3), (rear - 0.02, 0, 0.56), bevel=0.05), mats["paint"])
    stock.add(box((0.14, HALF_WIDTH * 2 - 0.1, 0.12), (rear, 0, 0.36), bevel=0.03), mats["trim"])
    plates(stock, rear - 0.085, mats)
    stock.object("rearBumper_0", root)
    diffuser = Builder()
    diffuser.add(box((0.14, HALF_WIDTH * 2 + 0.02, 0.28), (rear - 0.03, 0, 0.58), bevel=0.05), mats["paint"])
    diffuser.add(box((0.3, HALF_WIDTH * 2 - 0.2, 0.05), (rear - 0.02, 0, 0.36), bevel=0.01), mats["trim"])
    for y in (-0.45, -0.15, 0.15, 0.45):
        diffuser.add(box((0.28, 0.025, 0.12), (rear - 0.03, y, 0.42)), mats["trim"])
    plates(diffuser, rear - 0.105, mats)
    diffuser.object("rearBumper_1", root)


def exhausts(root, mats):
    rear = -HALF_LENGTH
    twin = Builder()
    for side in (1, -1):
        twin.add(cylinder(0.05, 0.16, 8, (rear - 0.1, side * 0.5, 0.33), axis="X"), mats["chrome"])
        twin.add(cylinder(0.035, 0.17, 8, (rear - 0.1, side * 0.5, 0.33), axis="X"), mats["tyre"])
    twin.object("exhaust_0", root)
    oval = Builder()
    tip = cylinder(0.075, 0.2, 10, (0, 0, 0), axis="X")
    bmesh.ops.scale(tip, vec=(1, 1.45, 1), verts=tip.verts)
    oval.add(place(tip, (rear - 0.12, -0.5, 0.33)), mats["chrome"])
    core = cylinder(0.055, 0.21, 10, (0, 0, 0), axis="X")
    bmesh.ops.scale(core, vec=(1, 1.45, 1), verts=core.verts)
    oval.add(place(core, (rear - 0.12, -0.5, 0.33)), mats["tyre"])
    oval.object("exhaust_1", root)


def skirts(root, mats):
    length = FRONT_AXLE - ARCH - (REAR_AXLE + ARCH) - 0.04
    centre = (FRONT_AXLE - ARCH + REAR_AXLE + ARCH) / 2
    stock = Builder()
    sport = Builder()
    for side in (1, -1):
        y = side * (HALF_WIDTH - 0.01)
        stock.add(box((length, 0.07, 0.16), (centre, y, ROCKER + 0.02), bevel=0.02), mats["trim"])
        sport.add(box((length, 0.1, 0.22), (centre, side * HALF_WIDTH, ROCKER + 0.01), bevel=0.04), mats["paint"])
        sport.add(box((length + 0.04, 0.12, 0.03), (centre, side * (HALF_WIDTH + 0.01), ROCKER - 0.1)), mats["trim"])
    stock.object("skirts_0", root)
    sport.object("skirts_1", root)


def bonnet_slope():
    (x0, z0), (x1, z1) = BONNET
    return math.atan2(z1 - z0, x0 - x1)


def hoods(root, mats):
    (x0, z0), (x1, z1) = BONNET
    angle = bonnet_slope()
    centre = ((x0 + x1) / 2 + 0.03, 0, (z0 + z1) / 2 + 0.012)
    panel = ((x0 - x1) * 0.92, BELT_HALF * 2 - 0.12, 0.03)
    plain = Builder()
    plain.add(box(panel, centre, bevel=0.012, rot=("Y", angle)), mats["paint"])
    plain.object("hood_0", root)
    scoop = Builder()
    scoop.add(box(panel, centre, bevel=0.012, rot=("Y", angle)), mats["paint"])
    at = (1.42, 0, 1.17)
    scoop.add(box((0.46, 0.52, 0.11), at, bevel=0.04, rot=("Y", angle)), mats["paint"])
    scoop.add(box((0.03, 0.42, 0.06), (at[0] + 0.23, 0, at[2] + 0.005), rot=("Y", angle)), mats["trim"])
    scoop.object("hood_1", root)


def spoilers(root, mats):
    wing = Builder()
    wing.add(box((0.36, 1.5, 0.07), (-2.04, 0, 1.36), bevel=0.02, rot=("Y", 0.22)), mats["paint"])
    for y in (0.55, -0.55):
        wing.add(box((0.16, 0.06, 0.14), (-2.0, y, 1.27), bevel=0.01), mats["paint"])
    for y in (0.76, -0.76):
        wing.add(box((0.38, 0.04, 0.16), (-2.04, y, 1.37), bevel=0.01, rot=("Y", 0.22)), mats["paint"])
    wing.object("spoiler_0", root)
    lip = Builder()
    lip.add(box((0.2, 1.46, 0.05), (-2.13, 0, 1.235), bevel=0.02, rot=("Y", 0.3)), mats["paint"])
    lip.object("spoiler_1", root)


def mirrors(root, mats):
    stalks = Builder()
    for side in (1, -1):
        base = (WINDSCREEN[0] - 0.06, side * (HALF_WIDTH - 0.02), BELT + 0.02)
        head = (WINDSCREEN[0] - 0.1, side * (HALF_WIDTH + 0.17), BELT + 0.12)
        stalks.add(beam(base, head, 0.025), mats["trim"])
        stalks.add(box((0.1, 0.16, 0.12), head, bevel=0.025), mats["trim"])
        stalks.add(box((0.012, 0.13, 0.09), (head[0] - 0.052, head[1], head[2])), mats["chrome"])
    stalks.object("mirrors_0", root)


def sides(body, mats):
    for side in (1, -1):
        seams = (WINDSCREEN[0] - 0.11, B_PILLAR) if side > 0 else (WINDSCREEN[0] - 0.11, B_PILLAR, DOOR[0])
        for x in seams:
            seam = rect(-0.006, ROCKER + 0.04, 0.006, BELT - 0.02)
            right = (-1, 0, 0) if side > 0 else (1, 0, 0)
            body.add(decal((x, side * (HALF_WIDTH + 0.004), 0), right, (0, 0, 1), seam), mats["trim"])
        handles = (0.0,) if side > 0 else (0.0, -1.0)
        for x in handles:
            body.add(box((0.14, 0.02, 0.035), (x, side * (HALF_WIDTH + 0.01), BELT - 0.08)), mats["trim"])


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


def spokes(builder, count, size, reach, face, angle, mat):
    for k in range(count):
        spoke = place(box(size), (reach, 0, 0))
        builder.add(place(spoke, (0, face, 0), ("Y", angle + k * 2 * math.pi / count)), mat)


def rims(wheel_name, parent, side, mats):
    face = side * TYRE_WIDTH / 2
    tag = wheel_name.split("_")[1]
    five = Builder()
    five.add(cylinder(0.3, 0.012, 16, (0, face, 0), axis="Y"), mats["rim"])
    five.add(cylinder(0.25, 0.012, 16, (0, face + side * 0.008, 0), axis="Y"), mats["tyre"])
    spokes(five, 5, (0.22, 0.03, 0.075), 0.15, face + side * 0.015, 0.0, mats["rim"])
    five.add(cylinder(0.075, 0.03, 8, (0, face + side * 0.02, 0), axis="Y"), mats["chrome"])
    five.object(f"rims_0_{tag}", parent)
    dish = Builder()
    dish.add(cylinder(0.3, 0.02, 16, (0, face + side * 0.004, 0), axis="Y", radius_top=0.26), mats["chrome"])
    dish.add(cylinder(0.2, 0.012, 12, (0, face + side * 0.016, 0), axis="Y"), mats["rim"])
    spokes(dish, 6, (0.025, 0.02, 0.025), 0.14, face + side * 0.02, 0.0, mats["chrome"])
    dish.add(cylinder(0.06, 0.03, 8, (0, face + side * 0.024, 0), axis="Y"), mats["tyre"])
    dish.object(f"rims_1_{tag}", parent)
    split = Builder()
    split.add(cylinder(0.3, 0.012, 16, (0, face, 0), axis="Y"), mats["tyre"])
    split.add(cylinder(0.27, 0.016, 16, (0, face + side * 0.004, 0), axis="Y"), mats["trim"])
    for offset in (-0.09, 0.09):
        spokes(split, 6, (0.23, 0.022, 0.03), 0.15, face + side * 0.016, offset, mats["rim"])
    split.add(cylinder(0.07, 0.03, 6, (0, face + side * 0.022, 0), axis="Y"), mats["chrome"])
    split.object(f"rims_2_{tag}", parent)


def wheel(name, parent, loc, side, mats):
    builder = Builder()
    builder.add(chamfer(cylinder(WHEEL_RADIUS, TYRE_WIDTH, 16, axis="Y"), 0.045), mats["tyre"])
    obj = builder.object(name, parent, loc)
    rims(name, obj, side, mats)
    return obj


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
    sides(body, mats)
    roof_sign(body, mats)
    body.object("body", root)
    door.object("door_l", root, (DOOR[1], HALF_WIDTH + DOOR_SKIN + 0.001, 0))
    empty("driver_seat", root, SEAT)
    steering_wheel(root, mats)
    wheels(root, mats)
    front_bumpers(root, mats)
    rear_bumpers(root, mats)
    skirts(root, mats)
    hoods(root, mats)
    spoilers(root, mats)
    mirrors(root, mats)
    exhausts(root, mats)
    return root


def decal_uv(point, normal):
    x, y, z = point
    nx, ny, nz = (abs(c) for c in normal)
    along = (x + DECAL_HALF_LENGTH) / (2 * DECAL_HALF_LENGTH)
    height = min(max(z / DECAL_HEIGHT, 0.0), 1.0)
    across = (y + HALF_WIDTH) / (2 * HALF_WIDTH)
    if ny >= nx and ny >= nz:
        return (1 - along, height * 0.375) if normal[1] > 0 else (along, 0.375 + height * 0.375)
    if nz >= nx:
        return (1 - along, 0.75 + across * 0.125)
    face = (z - 0.3) / 1.1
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


def unwrap(root):
    bpy.context.view_layer.update()
    for obj in descendants(root):
        if obj.type != "MESH" or not decal_space(obj, root):
            continue
        mesh = obj.data
        matrix = obj.matrix_world
        turn = matrix.to_3x3()
        layers = [mesh.uv_layers.new(name="atlas"), mesh.uv_layers.new(name="decal")]
        for poly in mesh.polygons:
            painted = mesh.materials[poly.material_index].name.startswith("paint_")
            normal = (turn @ poly.normal).normalized()
            for index in poly.loop_indices:
                point = matrix @ mesh.vertices[mesh.loops[index].vertex_index].co
                uv = decal_uv(point, normal) if painted else (0.0, 0.0)
                for layer in layers:
                    layer.data[index].uv = uv


def part_key(obj):
    while obj is not None:
        match = PART_NODE.match(obj.name)
        if match:
            return match.group(1), int(match.group(2))
        obj = obj.parent
    return None


def kit_triangles(root):
    base = 0
    variants = {}
    for obj in descendants(root):
        if obj.type != "MESH":
            continue
        count = sum(len(p.vertices) - 2 for p in obj.data.polygons)
        key = part_key(obj)
        if key is None:
            base += count
        else:
            slot, variant = key
            variants.setdefault(slot, {}).setdefault(variant, 0)
            variants[slot][variant] += count
    stock = base + sum(tris.get(0, 0) for tris in variants.values())
    heaviest = base + sum(max(tris.values()) for tris in variants.values())
    return stock, heaviest


def bake_cab_ao(root):
    meshes = [obj for obj in descendants(root) if obj.type == "MESH"]
    keys = {obj: part_key(obj) for obj in meshes}
    stock = [obj for obj in meshes if keys[obj] is None or keys[obj][1] == 0]
    groups = [(stock, stock)]
    for slot, variant in sorted({key for key in keys.values() if key and key[1] > 0}):
        fitted = [obj for obj in meshes if keys[obj] == (slot, variant)]
        others = [obj for obj in stock if not keys[obj] or keys[obj][0] != slot]
        groups.append((fitted, others + fitted))
    bake_vertex_ao_groups(groups)


def export_cabbie():
    reset_scene()
    clear_materials()
    root = cabbie()
    with open(os.path.join(os.path.dirname(os.path.abspath(__file__)), "budgets.json")) as file:
        budget = json.load(file)["families"]["cab"]
    stock, heaviest = kit_triangles(root)
    print(f"cabbie.glb: default kit {stock} tris, heaviest kit {heaviest} tris")
    if stock > budget["trisPerRoot"] or heaviest > budget["heaviestTris"]:
        sys.exit("cabbie.glb is over the cab budget in budgets.json; not exported")
    bake_cab_ao(root)
    unwrap(root)
    bpy.ops.object.select_all(action="DESELECT")
    for obj in descendants(root):
        obj.select_set(True)
    path = os.path.abspath(os.path.join(output_dir(), "cabbie.glb"))
    bpy.ops.export_scene.gltf(
        filepath=path,
        export_format="GLB",
        use_selection=True,
        export_texcoords=True,
        export_normals=False,
        export_yup=True,
        export_apply=True,
        export_extras=False,
        export_animations=False,
        export_attributes=True,
    )
    print(f"wrote {path} ({os.path.getsize(path)} bytes)")


if __name__ == "__main__":
    export_cabbie()
