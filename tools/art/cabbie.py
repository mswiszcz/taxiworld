import math
import os
import shutil
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

import bmesh  # noqa: E402
import bpy  # noqa: E402
from mathutils import Vector  # noqa: E402

from car_parts import (  # noqa: E402
    CarMetrics,
    build_wheels_and_rims,
    ensure_kit_materials,
    exhaust_anchors,
    exhausts as kit_exhausts,
    front_bumpers as kit_front_bumpers,
    hoods as kit_hoods,
    mirrors as kit_mirrors,
    rear_bumpers as kit_rear_bumpers,
    roof_scoops as kit_roof_scoops,
    skirts as kit_skirts,
    spoilers as kit_spoilers,
    unwrap_car,
)
from contract import art_check, publish, staging  # noqa: E402
from common import (  # noqa: E402
    Builder,
    arc,
    bake_kit_ao,
    beam,
    box,
    chamfer,
    clear_materials,
    cylinder,
    decal,
    descendants,
    effect_anchors,
    empty,
    lamp,
    lettering,
    material,
    output_dir,
    place,
    profile,
    quad,
    rect,
    reset_scene,
    well,
    wheel_arch,
    wraparound_tail,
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
        "rotor": material("rotor", "#8B929B", 0.35, 0.75),
        "caliper": material("caliper", "#D62828", 0.35, 0.35),
    }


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
        *wheel_arch(REAR_AXLE, WHEEL_RADIUS, ARCH, ROCKER),
        *wheel_arch(FRONT_AXLE, WHEEL_RADIUS, ARCH, ROCKER),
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
        *arc((axle, WHEEL_RADIUS), outer),
        (axle + outer, foot),
        (axle + inner, foot),
        *arc((axle, WHEEL_RADIUS), inner, 0.0, math.pi),
        (axle - inner, foot),
    ]
    return place(profile(points, 0.02, bevel=0.01), (0, side * (HALF_WIDTH + 0.02), 0))


def lower_body(body, mats):
    body.add(profile(side_profile(), HALF_WIDTH, bevel=CHAMFER), mats["paint"])
    for axle in (REAR_AXLE, FRONT_AXLE):
        body.add(well(axle, WHEEL_RADIUS, ARCH, ROCKER, HALF_WIDTH - 0.06), mats["tyre"])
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
            lamp(body, (front, side * y, 0.88), (0.17, 0.17), mats["chrome"], mats["light_head"])
        body.add(box((0.04, 0.16, 0.07), (front + 0.07, side * 0.7, 0.6), bevel=0.01), mats["light_indicator"])
        body.add(box((0.14, 0.03, 0.09), (front - 0.1, side * (HALF_WIDTH + 0.005), 0.88)), mats["light_indicator"])


def tail(body, mats):
    rear = -HALF_LENGTH
    body.add(box((0.03, 0.46, 0.2), (rear, 0, 0.94)), mats["trim"])
    for side in (1, -1):
        lenses = (
            (0.74, 0.2, mats["light_brake"]),
            (0.585, 0.1, mats["light_tail_core"]),
            (0.485, 0.07, mats["light_reverse"]),
        )
        wraparound_tail(body, side, rear, HALF_WIDTH, 0.94, (0.64, 0.44), lenses, mats)
    body.add(cylinder(0.025, 0.03, 6, (rear - 0.005, 0, 1.06), axis="X"), mats["chrome"])


def bonnet_slope():
    (x0, z0), (x1, z1) = BONNET
    return math.atan2(z1 - z0, x0 - x1)


def cabbie_metrics():
    return CarMetrics(
        length=HALF_LENGTH * 2,
        half_width=HALF_WIDTH,
        wheel_radius=WHEEL_RADIUS,
        tyre_width=TYRE_WIDTH,
        front_axle=FRONT_AXLE,
        rear_axle=REAR_AXLE,
        bottom=ROCKER,
        belt=BELT,
        hood=1.04,
        deck=1.2,
        roof=ROOF,
        cabin_front=WINDSCREEN[0],
        cabin_rear=REAR_SCREEN[0],
        screen_run=WINDSCREEN[0] - WINDSCREEN[1],
        rear_run=REAR_SCREEN[1] - REAR_SCREEN[0],
        rear_plate_z=PLATE_Z,
        front_plate_z=PLATE_Z,
        plate_out_front=-0.04,
        plate_out_rear=-0.04,
        spoiler_at=(-2.04, 1.24),
        has_stock_spoiler=True,
        bonnet_slope=bonnet_slope(),
        bonnet_start=BONNET[1][0],
        bonnet_end=BONNET[0][0],
        sign_at=(SIGN_X, ROOF + 0.06),
        roof_top_z=ROOF + 0.06,
        exhaust_at=(-HALF_LENGTH - 0.1, -0.5, 0.33),
        mirror_at=(WINDSCREEN[0] - 0.06, BELT + 0.04),
    )


def anchor_points(metrics):
    lamp_pt = (-HALF_LENGTH - 0.035, 0.66, 0.94)
    return {
        **exhaust_anchors(metrics),
        "tail_l": lamp_pt,
        "tail_r": (lamp_pt[0], -lamp_pt[1], lamp_pt[2]),
        "wheel_rl": (REAR_AXLE, metrics.track, 0),
        "wheel_rr": (REAR_AXLE, -metrics.track, 0),
    }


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
    outline = [(x1, ROCKER + 0.04), (x1, BELT - 0.02), (x0, BELT - 0.02), *arc((REAR_AXLE, WHEEL_RADIUS), radius, start, 0.0, 4)]
    outline += [(REAR_AXLE + radius, ROCKER + 0.04)]
    door = Builder()
    door.add(profile([(x - x1, z) for x, z in outline], DOOR_SKIN, bevel=0.006), mats["paint"])
    door.add(box((0.14, 0.02, 0.035), (x0 - x1 + 0.18, DOOR_SKIN + 0.01, BELT - 0.08)), mats["trim"])
    return door


def steering_wheel(root, mats):
    seat_x, seat_y, seat_z = SEAT
    builder = Builder()
    builder.add(cylinder(0.16, 0.04, 8, axis="X"), mats["trim"])
    builder.add(beam((0.18, 0, -0.12), (0, 0, 0), 0.04), mats["trim"])
    builder.object("steering_wheel", root, (seat_x + 0.4, seat_y, seat_z + 0.38))


def cabbie():
    mats = ensure_kit_materials(materials())
    m = cabbie_metrics()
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
    build_wheels_and_rims(root, m, mats)
    kit_front_bumpers(root, m, mats)
    kit_rear_bumpers(root, m, mats)
    kit_skirts(root, m, mats)
    kit_hoods(root, m, mats)
    kit_spoilers(root, m, mats)
    kit_mirrors(root, m, mats)
    kit_roof_scoops(root, m, mats)
    kit_exhausts(root, m, mats)
    effect_anchors(root, anchor_points(m))
    return root, m


def export_cabbie():
    reset_scene()
    clear_materials()
    root, m = cabbie()
    bake_kit_ao(root)
    unwrap_car(root, m)
    bpy.ops.object.select_all(action="DESELECT")
    for obj in descendants(root):
        obj.select_set(True)
    path = os.path.abspath(os.path.join(output_dir(), "cabbie.glb"))
    scratch = staging(os.path.dirname(path))
    staged = os.path.join(scratch, "cabbie.glb")
    bpy.ops.export_scene.gltf(
        filepath=staged,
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
    problems = art_check(staged)
    if problems:
        shutil.rmtree(scratch, ignore_errors=True)
        sys.exit("\n".join(problems) + "\ncabbie.glb not exported")
    publish([(staged, path)], scratch)
    print(f"wrote {path} ({os.path.getsize(path)} bytes)")


if __name__ == "__main__":
    export_cabbie()
