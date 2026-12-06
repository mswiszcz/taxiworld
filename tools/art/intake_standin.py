"""Stand-in Tripo deliveries for intake.py: both mannequins, every kit piece of the Tripo Queue and a cat, no downloads.

Run: Blender --background --factory-startup --python tools/art/intake_standin.py -- <out_dir>

Writes the way Tripo exports: a body GLB looks at +Z (Blender -Y), at its own size and off-centre, with one textured
material in a neutral light skin tone. The face parts `eye_l`, `eye_r`, `brow_l`, `brow_r`, `mouth` and `nose` travel in
the body file. Pieces are built straight in the contract frame, as if fitted on `body_base_male`, each in one light
colour so tints read; silhouettes tell them apart, detail does not.
"""

import math
import os
import sys
from dataclasses import dataclass

import bmesh
import bpy
from mathutils import Matrix, Vector

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

from common import output_dir  # noqa: E402

TURN_TO_TRIPO = Matrix.Rotation(math.radians(-90), 4, "Z")
SIZE_IN_TRIPO = 1.31
OFFSET_IN_TRIPO = Vector((0.3, 0.2, 0.15))
SKIN = (0.93, 0.85, 0.78)
CLOTH = (0.88, 0.88, 0.86)
ARM_ANGLE = math.radians(35)


@dataclass(frozen=True)
class Figure:
    torso: tuple
    shoulder_y: float
    arm: float
    thigh: float
    shin: float
    head_z: float
    head: float
    bust: bool


MALE = Figure(torso=(0.11, 0.17), shoulder_y=0.19, arm=0.045, thigh=0.07, shin=0.055, head_z=1.585, head=0.165, bust=False)
FEMALE = Figure(torso=(0.10, 0.15), shoulder_y=0.17, arm=0.04, thigh=0.066, shin=0.05, head_z=1.59, head=0.16, bust=True)


def test_image():
    image = bpy.data.images.new("standin_bands", 64, 64, alpha=False)
    pixels = []
    for row in range(64):
        colour = (0.9, 0.55, 0.2, 1.0) if row < 32 else (0.2, 0.45, 0.85, 1.0)
        pixels += colour * 64
    image.pixels = pixels
    image.pack()
    return image


def skin_image():
    image = bpy.data.images.new("standin_skin", 8, 8, alpha=False)
    image.pixels = (*SKIN, 1.0) * 64
    image.pack()
    return image


def textured(image):
    mat = bpy.data.materials.new("tripo_material")
    tex = mat.node_tree.nodes.new("ShaderNodeTexImage")
    tex.image = image
    mat.node_tree.links.new(tex.outputs["Color"], mat.node_tree.nodes["Principled BSDF"].inputs["Base Color"])
    return mat


def coloured(name, rgb):
    mat = bpy.data.materials.new(name)
    mat.node_tree.nodes["Principled BSDF"].inputs["Base Color"].default_value = (*rgb, 1.0)
    return mat


def place(bm, verts, matrix):
    bmesh.ops.transform(bm, matrix=matrix, verts=verts)


def tube(bm, start, end, radius, segments=16, radius_end=None, squash=(1, 1), spacing=0.12):
    """A capped cylinder or cone with a ring of vertices every `spacing` metres, so it can bend at a joint."""
    start, end = Vector(start), Vector(end)
    depth = (end - start).length
    for vert in bm.verts:
        vert.tag = True
    made = bmesh.ops.create_cone(
        bm, cap_ends=True, segments=segments, radius1=radius, radius2=radius if radius_end is None else radius_end, depth=depth
    )
    sides = list({edge for vert in made["verts"] for edge in vert.link_edges if abs(edge.verts[0].co.z - edge.verts[1].co.z) > 1e-6})
    if int(depth / spacing):
        bmesh.ops.subdivide_edges(bm, edges=sides, cuts=int(depth / spacing), use_grid_fill=True)
    rotation = (end - start).to_track_quat("Z", "Y").to_matrix().to_4x4()
    place(bm, [vert for vert in bm.verts if not vert.tag], Matrix.Translation((start + end) / 2) @ rotation @ Matrix.Diagonal((*squash, 1, 1)))


def ball(bm, centre, radius, segments=12, rings=8, squash=(1, 1, 1)):
    made = bmesh.ops.create_uvsphere(bm, u_segments=segments, v_segments=rings, radius=radius)
    place(bm, made["verts"], Matrix.Translation(centre) @ Matrix.Diagonal((*squash, 1)))


def cube(bm, centre, size, rotation=None, bevel=0.0):
    made = bmesh.ops.create_cube(bm, size=1.0)
    place(bm, made["verts"], Matrix.Translation(centre) @ (rotation or Matrix.Identity(4)) @ Matrix.Diagonal((*size, 1)))
    if bevel:
        edges = list({edge for vert in made["verts"] for edge in vert.link_edges})
        bmesh.ops.bevel(bm, geom=edges, offset=bevel, segments=1, affect="EDGES", clamp_overlap=True)


def bar(bm, start, end, width, depth):
    """A thin box from `start` to `end`: straps, collars, lightning strokes."""
    start, end = Vector(start), Vector(end)
    rotation = (end - start).to_track_quat("Z", "Y").to_matrix().to_4x4()
    cube(bm, (start + end) / 2, (width, depth, (end - start).length), rotation)


def trim(bm, keep):
    bmesh.ops.delete(bm, geom=[f for f in bm.faces if not keep(f.calc_center_median())], context="FACES")


def fan(bm, outline, depth, matrix):
    """A flat badge extruded `depth` along local Z from a star-shaped outline in local XY, fanned from its middle."""
    rings = []
    for w in (-depth / 2, depth / 2):
        rings.append([bm.verts.new(matrix @ Vector((u, v, w))) for u, v in outline])
    middles = [bm.verts.new(matrix @ Vector((0, 0, w))) for w in (-depth / 2, depth / 2)]
    n = len(outline)
    for i in range(n):
        j = (i + 1) % n
        bm.faces.new((middles[0], rings[0][j], rings[0][i]))
        bm.faces.new((middles[1], rings[1][i], rings[1][j]))
        bm.faces.new((rings[0][i], rings[0][j], rings[1][j], rings[1][i]))


def facing_front(centre, size):
    """Local XY onto the body's YZ plane at `centre`, local Z out of the chest (+X), scaled by `size`."""
    return Matrix(((0, 0, 1, centre[0]), (size, 0, 0, centre[1]), (0, size, 0, centre[2]), (0, 0, 0, 1)))


def star(points=5, inner=0.45):
    return [
        (r * math.cos(math.pi / 2 + math.pi * i / points), r * math.sin(math.pi / 2 + math.pi * i / points))
        for i in range(2 * points)
        for r in [1.0 if i % 2 == 0 else inner]
    ]


def heart(steps=10):
    outline = []
    for i in range(steps):
        t = 2 * math.pi * i / steps
        outline.append((16 * math.sin(t) ** 3 / 16, (13 * math.cos(t) - 5 * math.cos(2 * t) - 2 * math.cos(3 * t) - math.cos(4 * t)) / 16 + 0.15))
    return outline


def arm(figure, sign, t):
    """A point `t` metres down the arm of `figure` on side `sign` (+1 left)."""
    return Vector((0, sign * figure.shoulder_y, 1.33)) + Vector((0, sign * math.sin(ARM_ANGLE), -math.cos(ARM_ANGLE))) * t


def mannequin_bm(figure):
    bm = bmesh.new()
    hx, hy = figure.torso
    for y in (0.1, -0.1):
        cube(bm, (0.05, y, 0.035), (0.26, 0.10, 0.07))
        tube(bm, (0, y, 0.07), (0, y, 0.46), figure.shin, segments=8, spacing=0.08)
        tube(bm, (0, y, 0.46), (0, y, 0.82), figure.thigh, segments=8, spacing=0.08)
    cube(bm, (0, 0, 1.09), (2 * hx, 2 * hy, 0.58))
    if figure.bust:
        cube(bm, (0, 0, 0.87), (0.2, 0.32, 0.14))
        for y in (0.065, -0.065):
            ball(bm, (0.065, y, 1.2), 0.05, segments=6, rings=4)
    tube(bm, (0, 0, 1.38), (0, 0, 1.44), 0.05 * figure.head / 0.165, segments=8)
    ball(bm, (0, 0, figure.head_z), figure.head, segments=14, rings=10)
    for sign in (1, -1):
        tube(bm, arm(figure, sign, 0), arm(figure, sign, 0.5), figure.arm, segments=8, spacing=0.08)
        ball(bm, arm(figure, sign, 0.56), 0.07, segments=8, rings=6)
        cube(bm, arm(figure, sign, 0.54) + Vector((0.07, 0, 0)), (0.05, 0.04, 0.06))
    return bm


def face_parts(figure):
    r, z = figure.head, figure.head_z
    parts = {}
    for name, centre, size in (
        ("eye_l", (0.91 * r, 0.36 * r, z + 0.21 * r), (0.21 * r, 0.24 * r, 0.24 * r)),
        ("eye_r", (0.91 * r, -0.36 * r, z + 0.21 * r), (0.21 * r, 0.24 * r, 0.24 * r)),
        ("brow_l", (0.91 * r, 0.36 * r, z + 0.515 * r), (0.09 * r, 0.42 * r, 0.09 * r)),
        ("brow_r", (0.91 * r, -0.36 * r, z + 0.515 * r), (0.09 * r, 0.42 * r, 0.09 * r)),
        ("mouth", (0.958 * r, 0.0, z - 0.33 * r), (0.09 * r, 0.545 * r, 0.15 * r)),
        ("nose", (0.97 * r, 0.0, z - 0.06 * r), (0.24 * r, 0.21 * r, 0.3 * r)),
    ):
        bm = bmesh.new()
        cube(bm, centre, size)
        parts[name] = bm
    return parts


def new_object(name, bm, mat):
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    mesh.materials.append(mat)
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.scene.collection.objects.link(obj)
    return obj


def unwrap(obj):
    bpy.ops.object.select_all(action="DESELECT")
    obj.select_set(True)
    bpy.context.view_layer.objects.active = obj
    obj.data.uv_layers.new(name="UVMap")
    bpy.ops.object.mode_set(mode="EDIT")
    bpy.ops.mesh.select_all(action="SELECT")
    bpy.ops.uv.smart_project()
    bpy.ops.object.mode_set(mode="OBJECT")


def export(objects, path):
    bpy.ops.object.select_all(action="DESELECT")
    for obj in objects:
        obj.select_set(True)
    bpy.ops.export_scene.gltf(
        filepath=path, export_format="GLB", use_selection=True, export_yup=True, export_normals=False, export_extras=False
    )
    print(f"wrote {path} ({os.path.getsize(path)} bytes)")


def reset():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def body(name, height, figure, folder):
    reset()
    k = height / 1.75
    main = new_object("tripo_body", mannequin_bm(figure), textured(skin_image()))
    unwrap(main)
    objects = [main]
    for part, bm in face_parts(figure).items():
        objects.append(new_object(part, bm, coloured("tripo_face", (0.8, 0.8, 0.8))))
    for obj in objects:
        obj.data.transform(Matrix.Translation(OFFSET_IN_TRIPO) @ Matrix.Scale(SIZE_IN_TRIPO * k, 4) @ TURN_TO_TRIPO)
    export(objects, os.path.join(folder, f"{name}.glb"))


def piece(name, bm, folder):
    reset()
    export([new_object(name, bm, coloured("tripo_piece", CLOTH))], os.path.join(folder, f"{name}.glb"))


HEAD = Vector((0, 0, MALE.head_z))


def scalp(bm, radius, low, fringe, centre=(0.0, 0.0, 0.0), squash=(1, 1, 1), segments=12, rings=10):
    """A hair cap around the head: kept above `low` and, over the face, above the `fringe` line."""
    middle = HEAD + Vector(centre)
    made = bmesh.ops.create_uvsphere(bm, u_segments=segments, v_segments=rings, radius=radius)
    place(bm, made["verts"], Matrix.Translation(middle) @ Matrix.Diagonal((*squash, 1)))
    trim(bm, lambda c: c.z > low and not (c.x > 0.05 and c.z < fringe))


def on_scalp(direction, lift=0.0):
    return HEAD + Vector(direction).normalized() * (MALE.head + lift)


def hair_neat(bm):
    scalp(bm, 0.178, 1.5, 1.70, centre=(-0.005, 0, 0.007))
    ball(bm, (0.07, 0.05, 1.735), 0.065, segments=8, rings=5, squash=(1.3, 1.4, 0.55))


def hair_spiky(bm):
    scalp(bm, 0.175, 1.52, 1.70)
    for direction in ((0, 0, 1), (0.6, 0, 1), (-0.6, 0, 1), (0.2, 0.7, 0.8), (0.2, -0.7, 0.8), (-0.5, 0.6, 0.7), (-0.5, -0.6, 0.7), (0.9, 0.3, 0.6), (0.9, -0.3, 0.6)):
        root = on_scalp(direction, -0.01)
        tube(bm, root, root + Vector(direction).normalized() * 0.1, 0.04, segments=5, radius_end=0.0)


def hair_tousled(bm):
    scalp(bm, 0.176, 1.5, 1.70, segments=10, rings=8)
    for direction, size in (((0.5, 0.3, 1), 0.08), ((0.1, -0.5, 1), 0.075), ((-0.4, 0.4, 0.8), 0.08), ((-0.6, -0.3, 0.6), 0.07), ((0.7, -0.1, 0.7), 0.065)):
        ball(bm, on_scalp(direction, -0.005), size, segments=6, rings=4, squash=(1.2, 1.0, 0.7))


def hair_ponytail(bm):
    scalp(bm, 0.174, 1.5, 1.71)
    ball(bm, (-0.185, 0, 1.6), 0.04, segments=8, rings=5)
    tube(bm, (-0.2, 0, 1.6), (-0.29, 0, 1.43), 0.055, segments=8, radius_end=0.025)
    ball(bm, (-0.29, 0, 1.43), 0.03, segments=6, rings=4)


def hair_bob(bm):
    scalp(bm, 0.195, 1.45, 1.70, centre=(-0.01, 0, 0.0), squash=(1.0, 1.05, 1.0), segments=14, rings=10)


def hair_buzz(bm):
    scalp(bm, 0.172, 1.57, 1.72, segments=10, rings=8)


def hair_curly(bm):
    scalp(bm, 0.19, 1.5, 1.70, centre=(-0.01, 0, 0.03), squash=(1.0, 1.1, 1.0), segments=10, rings=8)
    for direction in ((0, 0, 1), (0.5, 0.4, 0.9), (0.5, -0.4, 0.9), (-0.3, 0.7, 0.7), (-0.3, -0.7, 0.7), (-0.8, 0, 0.6), (0.1, 0.9, 0.3), (0.1, -0.9, 0.3), (-0.7, 0.5, 0.1), (-0.7, -0.5, 0.1)):
        ball(bm, on_scalp(direction, 0.04), 0.055, segments=5, rings=3)


def hair_long_wavy(bm):
    scalp(bm, 0.2, 1.43, 1.71, centre=(-0.02, 0, 0.0), squash=(1.05, 1.15, 1.0), segments=12, rings=10)
    for centre in ((-0.1, 0.2, 1.44), (-0.18, 0.1, 1.44), (-0.18, -0.1, 1.44), (-0.1, -0.2, 1.44)):
        ball(bm, centre, 0.06, segments=6, rings=4, squash=(1.0, 1.0, 0.8))


def cap(bm, peak):
    scalp(bm, 0.182, 1.645, 2.0, centre=(0, 0, 0.03), segments=12, rings=8)
    cube(bm, (peak * 0.24, 0, 1.655), (0.17, 0.22, 0.014), Matrix.Rotation(peak * math.radians(-8), 4, "Y"))


def hat_flat_cap(bm):
    tube(bm, (0.0, 0, 1.66), (0.0, 0, 1.735), 0.19, segments=12, squash=(1.12, 1.0))
    cube(bm, (0.21, 0, 1.672), (0.09, 0.27, 0.014), Matrix.Rotation(math.radians(12), 4, "Y"))


def hat_cap_plain(bm):
    cap(bm, 1)


def hat_cap_checker(bm):
    cap(bm, -1)
    ball(bm, (0, 0, 1.805), 0.02, segments=6, rings=4)


def hat_beanie(bm):
    scalp(bm, 0.185, 1.64, 2.0, centre=(0, 0, 0.02), squash=(1, 1, 1.12), segments=12, rings=8)
    tube(bm, (0, 0, 1.6), (0, 0, 1.67), 0.19, segments=12)
    ball(bm, (0, 0, 1.8), 0.04, segments=6, rings=4)


EYE_Z = MALE.head_z + 0.21 * MALE.head
EYE_Y = 0.36 * MALE.head
LENS_X = 0.19


def ring(bm, centre, outer, inner, depth, segments=8):
    """A flat frame around a lens: front and back faces only."""
    for w in (-depth / 2, depth / 2):
        outside = [bm.verts.new((centre[0] + w, centre[1] + outer * math.cos(a), centre[2] + outer * 0.8 * math.sin(a))) for a in angles(segments)]
        inside = [bm.verts.new((centre[0] + w, centre[1] + inner * math.cos(a), centre[2] + inner * 0.8 * math.sin(a))) for a in angles(segments)]
        for i in range(segments):
            j = (i + 1) % segments
            quad = (outside[i], outside[j], inside[j], inside[i])
            bm.faces.new(quad if w > 0 else tuple(reversed(quad)))


def angles(segments):
    return [2 * math.pi * i / segments for i in range(segments)]


def bridge(bm):
    cube(bm, (LENS_X, 0, EYE_Z + 0.008), (0.008, 0.045, 0.008))


def glasses_rimmed(bm):
    for sign in (1, -1):
        ring(bm, (LENS_X, sign * EYE_Y, EYE_Z), 0.042, 0.032, 0.008)
    bridge(bm)


def glasses_sunglasses(bm):
    for sign in (1, -1):
        cube(bm, (LENS_X, sign * (EYE_Y + 0.005), EYE_Z - 0.004), (0.01, 0.085, 0.055), Matrix.Rotation(sign * math.radians(6), 4, "X"))
    cube(bm, (LENS_X - 0.003, 0, EYE_Z + 0.03), (0.012, 0.23, 0.012))


def glasses_heart(bm):
    for sign in (1, -1):
        fan(bm, heart(), 0.01, facing_front((LENS_X, sign * EYE_Y, EYE_Z), 0.05))
    bridge(bm)


def torso(bm, low, high, half=(0.13, 0.19), bevel=0.03):
    cube(bm, (0, 0, (low + high) / 2), (2 * half[0], 2 * half[1], high - low), bevel=bevel)


def sleeves(bm, reach, radius, cuff=None):
    for sign in (1, -1):
        tube(bm, arm(MALE, sign, -0.02), arm(MALE, sign, reach), radius, segments=8)
        if cuff:
            tube(bm, arm(MALE, sign, reach - 0.04), arm(MALE, sign, reach), cuff, segments=8)


def collar(bm, spread=0.06, x=0.1):
    for sign in (1, -1):
        cube(bm, (x, sign * spread, 1.39), (0.03, 0.07, 0.07), Matrix.Rotation(sign * math.radians(-30), 4, "X"))


def straps(bm, half_y=0.11):
    for sign in (1, -1):
        cube(bm, (0, sign * half_y, 1.36), (0.25, 0.05, 0.08))


def top_tshirt(bm):
    torso(bm, 0.78, 1.4)
    sleeves(bm, 0.17, 0.07)


def top_tank(bm):
    torso(bm, 0.8, 1.31, half=(0.125, 0.18))
    straps(bm)


def top_open_shirt(bm):
    cube(bm, (-0.03, 0, 1.08), (0.2, 0.38, 0.64), bevel=0.02)
    for sign in (1, -1):
        cube(bm, (0.1, sign * 0.115, 1.08), (0.06, 0.15, 0.64))
    collar(bm, spread=0.07)
    sleeves(bm, 0.36, 0.064)


def top_hoodie(bm):
    torso(bm, 0.74, 1.4, half=(0.14, 0.2), bevel=0.04)
    sleeves(bm, 0.41, 0.068, cuff=0.072)
    ball(bm, (-0.13, 0, 1.43), 0.13, segments=10, rings=6, squash=(0.8, 1.1, 0.65))
    cube(bm, (0.145, 0, 0.88), (0.03, 0.2, 0.11))


def top_bomber(bm):
    torso(bm, 0.8, 1.4, half=(0.15, 0.21), bevel=0.05)
    tube(bm, (0, 0, 0.75), (0, 0, 0.82), 0.2, segments=10, squash=(0.8, 1.08))
    tube(bm, (0, 0, 1.37), (0, 0, 1.44), 0.09, segments=10)
    sleeves(bm, 0.4, 0.078, cuff=0.066)


def top_crop_jacket(bm):
    torso(bm, 1.06, 1.4, half=(0.135, 0.195))
    collar(bm, spread=0.075)
    sleeves(bm, 0.41, 0.066)


def top_crop_star(bm):
    torso(bm, 1.09, 1.33, half=(0.125, 0.18))
    straps(bm)
    fan(bm, star(), 0.02, facing_front((0.13, 0, 1.21), 0.07))


def top_blazer(bm):
    torso(bm, 0.7, 1.4, half=(0.135, 0.195), bevel=0.02)
    for sign in (1, -1):
        cube(bm, (0, sign * 0.2, 1.37), (0.24, 0.1, 0.06))
        cube(bm, (0.14, sign * 0.055, 1.24), (0.02, 0.06, 0.22), Matrix.Rotation(sign * math.radians(18), 4, "X"))
    sleeves(bm, 0.42, 0.062)


def top_tweed_jacket(bm):
    torso(bm, 0.72, 1.4, half=(0.14, 0.2), bevel=0.02)
    cube(bm, (0, 0, 0.94), (0.3, 0.42, 0.04))
    for sign in (1, -1):
        cube(bm, (0.145, sign * 0.09, 0.84), (0.03, 0.09, 0.09))
    tube(bm, (0, 0, 1.37), (0, 0, 1.47), 0.085, segments=10)
    sleeves(bm, 0.41, 0.064)


def top_hivis(bm):
    torso(bm, 0.8, 1.36, half=(0.14, 0.2), bevel=0.02)
    for z in (0.95, 1.12):
        cube(bm, (0, 0, z), (0.31, 0.43, 0.04))
    straps(bm, half_y=0.12)


def top_oxford(bm):
    torso(bm, 0.8, 1.4, half=(0.125, 0.185), bevel=0.02)
    collar(bm, spread=0.045, x=0.11)
    sleeves(bm, 0.42, 0.058, cuff=0.068)


def waist(bm):
    cube(bm, (0, 0, 0.84), (0.25, 0.4, 0.16), bevel=0.03)


def legs(bm, end, top_radius, end_radius):
    for y in (0.1, -0.1):
        tube(bm, (0, y, 0.82), (0, y, end), top_radius, segments=8, radius_end=end_radius)


def bottom_jeans(bm):
    waist(bm)
    legs(bm, 0.1, 0.085, 0.07)


def bottom_chinos(bm):
    waist(bm)
    legs(bm, 0.14, 0.082, 0.063)
    for y in (0.1, -0.1):
        tube(bm, (0, y, 0.1), (0, y, 0.145), 0.074, segments=8)
    cube(bm, (0, 0, 0.9), (0.27, 0.42, 0.03))


def bottom_denim_shorts(bm):
    waist(bm)
    legs(bm, 0.58, 0.09, 0.092)


def bottom_cargo(bm):
    waist(bm)
    legs(bm, 0.09, 0.098, 0.085)
    for sign in (1, -1):
        cube(bm, (0, sign * 0.19, 0.55), (0.1, 0.045, 0.13))


def bottom_pleated_skirt(bm):
    top = [bm.verts.new((0.13 * math.cos(a), 0.2 * math.sin(a), 0.92)) for a in angles(16)]
    hem = [bm.verts.new(((0.27 if i % 2 else 0.3) * math.cos(a), (0.29 if i % 2 else 0.32) * math.sin(a), 0.55)) for i, a in enumerate(angles(16))]
    for i in range(16):
        j = (i + 1) % 16
        bm.faces.new((top[i], top[j], hem[j], hem[i]))
    bm.faces.new(tuple(reversed(top)))
    cube(bm, (0, 0, 0.9), (0.27, 0.41, 0.05))


def feet(bm, build):
    for y in (0.1, -0.1):
        build(bm, y)


def sneaker(bm, y):
    cube(bm, (0.055, y, 0.065), (0.29, 0.125, 0.08), bevel=0.02)
    cube(bm, (0.055, y, 0.015), (0.31, 0.135, 0.03))


def boot(bm, y):
    sneaker(bm, y)
    tube(bm, (-0.01, y, 0.06), (-0.01, y, 0.26), 0.07, segments=8)


def dress_shoe(bm, y):
    made = bmesh.ops.create_cube(bm, size=1.0)
    for vert in made["verts"]:
        front = vert.co.x > 0
        vert.co = Vector((0.06 + vert.co.x * 0.33, y + vert.co.y * (0.07 if front else 0.115), 0.04 + vert.co.z * (0.05 if front else 0.08)))
    cube(bm, (-0.06, y, 0.015), (0.07, 0.1, 0.03))


def lightning_shoe(bm, y):
    cube(bm, (0.055, y, 0.065), (0.29, 0.125, 0.08))
    cube(bm, (0.055, y, 0.015), (0.31, 0.135, 0.03))
    tube(bm, (0.0, y, 0.08), (0.0, y, 0.17), 0.068, segments=6)
    side = 0.07 if y > 0 else -0.07
    for start, end in (((-0.06, 0.16), (0.04, 0.09)), ((0.04, 0.09), (0.0, 0.07)), ((0.0, 0.07), (0.12, 0.0))):
        bar(bm, (start[0], y + side, start[1] + 0.01), (end[0], y + side, end[1] + 0.03), 0.025, 0.012)


def shoes_sneakers(bm):
    feet(bm, sneaker)


def shoes_boots(bm):
    feet(bm, boot)


def shoes_dress(bm):
    feet(bm, dress_shoe)


def shoes_lightning(bm):
    feet(bm, lightning_shoe)


def gloves_fingerless(bm):
    for sign in (1, -1):
        tube(bm, arm(MALE, sign, 0.45), arm(MALE, sign, 0.555), 0.076, segments=8)
        tube(bm, arm(MALE, sign, 0.44), arm(MALE, sign, 0.475), 0.06, segments=8)


def bag_backpack(bm):
    cube(bm, (-0.21, 0, 1.12), (0.16, 0.28, 0.34), bevel=0.02)
    cube(bm, (-0.3, 0, 1.04), (0.04, 0.2, 0.14))
    for sign in (1, -1):
        cube(bm, (0.13, sign * 0.09, 1.16), (0.02, 0.04, 0.4))
        cube(bm, (0, sign * 0.09, 1.405), (0.27, 0.04, 0.02))


def bag_shopping(bm):
    cube(bm, (0.0, -0.235, 0.82), (0.26, 0.08, 0.3))
    for x in (-0.07, 0.07):
        bar(bm, (x, -0.235, 0.97), (0.0, -0.235, 1.03), 0.012, 0.012)
    bar(bm, (0.14, 0.16, 1.36), (0.14, -0.2, 0.98), 0.04, 0.012)
    bar(bm, (-0.13, 0.16, 1.36), (-0.04, -0.21, 0.98), 0.04, 0.012)


PIECES = {
    builder.__name__: builder
    for builder in (
        hair_neat,
        hair_spiky,
        hair_tousled,
        hair_ponytail,
        hair_bob,
        hair_buzz,
        hair_curly,
        hair_long_wavy,
        hat_flat_cap,
        hat_cap_plain,
        hat_cap_checker,
        hat_beanie,
        glasses_rimmed,
        glasses_sunglasses,
        glasses_heart,
        top_tshirt,
        top_tank,
        top_open_shirt,
        top_hoodie,
        top_bomber,
        top_crop_jacket,
        top_crop_star,
        top_blazer,
        top_tweed_jacket,
        top_hivis,
        top_oxford,
        bottom_jeans,
        bottom_chinos,
        bottom_denim_shorts,
        bottom_cargo,
        bottom_pleated_skirt,
        shoes_sneakers,
        shoes_boots,
        shoes_dress,
        shoes_lightning,
        gloves_fingerless,
        bag_backpack,
        bag_shopping,
    )
}


def cat(folder):
    reset()
    image = test_image()
    bm = bmesh.new()
    ball(bm, (0, 0, 0.22), 0.16, squash=(1.8, 0.9, 0.9))
    ball(bm, (0.3, 0, 0.32), 0.1)
    for x in (0.18, -0.18):
        for y in (0.07, -0.07):
            tube(bm, (x, y, 0.0), (x, y, 0.16), 0.03, segments=8)
    tube(bm, (-0.3, 0, 0.26), (-0.55, 0, 0.4), 0.025, segments=8)
    obj = new_object("tripo_cat", bm, textured(image))
    unwrap(obj)
    obj.data.transform(Matrix.Translation((1.0, 0.5, 0.0)) @ Matrix.Scale(2.0, 4) @ TURN_TO_TRIPO)
    export([obj], os.path.join(folder, "cat.glb"))


def main():
    folder = output_dir()
    os.makedirs(folder, exist_ok=True)
    body("body_base_male", 1.75, MALE, folder)
    body("body_base_female", 1.68, FEMALE, folder)
    for name, build in PIECES.items():
        bm = bmesh.new()
        build(bm)
        piece(name, bm, folder)
    cat(folder)


main()
