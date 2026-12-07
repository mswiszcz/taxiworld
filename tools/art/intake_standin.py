"""Stand-in Tripo deliveries for intake.py: both mannequins, every kit piece of the Tripo Queue, two dressed crowd
figures and a cat, no downloads.

Run: Blender --background --factory-startup --python tools/art/intake_standin.py -- <out_dir>

Writes the way Tripo exports: a body GLB looks at +X (in Blender too), at its own size and off-centre, with one textured
material in a neutral light skin tone. The face parts `eye_l`, `eye_r`, `brow_l`, `brow_r`, `mouth` and `nose` travel in
the body file. Pieces are built straight in the contract frame, as if fitted on `body_base_male`, each in one light
colour so tints read; silhouettes tell them apart, detail does not. A crowd figure is a mannequin wearing some of those
pieces in loud colours, delivered whole as `ped_<name>.glb`.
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

SIZE_IN_TRIPO = 1.31
OFFSET_IN_TRIPO = Vector((0.3, 0.2, 0.15))
SKIN = (0.93, 0.85, 0.78)
CLOTH = (0.88, 0.88, 0.86)
BROWN = (0.25, 0.12, 0.05)
ORANGE = (0.9, 0.4, 0.1)
WHITE = (0.95, 0.95, 0.95)
BLUE = (0.1, 0.25, 0.8)
RED = (0.8, 0.05, 0.05)
PINK = (0.9, 0.35, 0.55)
GREY = (0.4, 0.4, 0.42)
ARM_ANGLE = math.radians(35)


@dataclass(frozen=True)
class Figure:
    """A toy-proportioned A-pose mannequin in the male 1.75 m frame (the female one is scaled down to her height)."""

    torso: tuple
    hips: tuple | None
    shoulder_y: float
    arm: float
    hand: float
    thigh: float
    shin: float
    neck: float
    head: float
    bust: bool


MALE = Figure(torso=(0.15, 0.23), hips=None, shoulder_y=0.25, arm=0.07, hand=0.09, thigh=0.1, shin=0.085, neck=0.07, head=0.18, bust=False)
FEMALE = Figure(torso=(0.135, 0.185), hips=(0.15, 0.235), shoulder_y=0.2, arm=0.062, hand=0.082, thigh=0.098, shin=0.08, neck=0.062, head=0.175, bust=True)
LEG_Y = 0.13
ANKLE_Z = 0.07
KNEE_Z = 0.44
HIP_Z = 0.8
WAIST_Z = 0.74
NECK_Z = 1.32
SHOULDER_Z = 1.26
ARM_LENGTH = 0.44
HAND_T = 0.5
HEAD_Z = 1.57
FOOT = (0.3, 0.13, 0.08)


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
    return Vector((0, sign * figure.shoulder_y, SHOULDER_Z)) + Vector((0, sign * math.sin(ARM_ANGLE), -math.cos(ARM_ANGLE))) * t


def mannequin_bm(figure):
    bm = bmesh.new()
    depth, width = figure.torso
    for y in (LEG_Y, -LEG_Y):
        cube(bm, (0.06, y, FOOT[2] / 2), FOOT)
        tube(bm, (0, y, ANKLE_Z), (0, y, KNEE_Z), figure.shin, segments=8, spacing=0.1)
        tube(bm, (0, y, KNEE_Z), (0, y, HIP_Z + 0.02), figure.thigh, segments=8, spacing=0.1)
    tube(bm, (0, 0, WAIST_Z), (0, 0, NECK_Z), 1.0, segments=8, squash=(depth, width), spacing=0.08)
    if figure.hips:
        tube(bm, (0, 0, WAIST_Z), (0, 0, WAIST_Z + 0.22), 1.0, segments=8, squash=figure.hips, spacing=0.08)
    if figure.bust:
        for y in (0.07, -0.07):
            ball(bm, (depth - 0.03, y, 1.13), 0.065, segments=6, rings=4)
    tube(bm, (0, 0, NECK_Z - 0.04), (0, 0, HEAD_Z - 0.12), figure.neck, segments=8)
    ball(bm, (0, 0, HEAD_Z), figure.head, segments=12, rings=8)
    for sign in (1, -1):
        tube(bm, arm(figure, sign, 0), arm(figure, sign, ARM_LENGTH), figure.arm, segments=8, spacing=0.1)
        ball(bm, arm(figure, sign, HAND_T), figure.hand, segments=8, rings=5)
        cube(bm, arm(figure, sign, HAND_T - 0.02) + Vector((figure.hand, 0, 0)), (0.06, 0.05, 0.07))
    return bm


def face_parts(figure):
    r, z = figure.head, HEAD_Z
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
        obj.data.transform(Matrix.Translation(OFFSET_IN_TRIPO) @ Matrix.Scale(SIZE_IN_TRIPO * k, 4))
    export(objects, os.path.join(folder, f"{name}.glb"))


def piece(name, bm, folder):
    reset()
    export([new_object(name, bm, coloured("tripo_piece", CLOTH))], os.path.join(folder, f"{name}.glb"))


REFERENCE_HEAD_Z = 1.585
REFERENCE_HEAD = 0.165
HEAD = Vector((0, 0, REFERENCE_HEAD_Z))
ONTO_HEAD = Matrix.Translation((0, 0, HEAD_Z)) @ Matrix.Scale(MALE.head / REFERENCE_HEAD, 4) @ Matrix.Translation(-HEAD)


def scalp(bm, radius, low, fringe, centre=(0.0, 0.0, 0.0), squash=(1, 1, 1), segments=12, rings=10):
    """A hair cap around the head: kept above `low` and, over the face, above the `fringe` line."""
    middle = HEAD + Vector(centre)
    made = bmesh.ops.create_uvsphere(bm, u_segments=segments, v_segments=rings, radius=radius)
    place(bm, made["verts"], Matrix.Translation(middle) @ Matrix.Diagonal((*squash, 1)))
    trim(bm, lambda c: c.z > low and not (c.x > 0.05 and c.z < fringe))


def on_scalp(direction, lift=0.0):
    return HEAD + Vector(direction).normalized() * (REFERENCE_HEAD + lift)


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
    scalp(bm, 0.2, 1.43, 1.71, centre=(-0.02, 0, 0.0), squash=(1.05, 1.1, 1.0), segments=12, rings=10)
    for centre in ((-0.1, 0.17, 1.46), (-0.18, 0.09, 1.46), (-0.18, -0.09, 1.46), (-0.1, -0.17, 1.46)):
        ball(bm, centre, 0.06, segments=6, rings=4, squash=(1.0, 1.0, 0.8))


def cap(bm, peak):
    scalp(bm, 0.182, 1.69, 1.69, centre=(0, 0, 0.03), segments=12, rings=8)
    cube(bm, (peak * 0.24, 0, 1.7), (0.17, 0.22, 0.014), Matrix.Rotation(peak * math.radians(-8), 4, "Y"))


def hat_flat_cap(bm):
    tube(bm, (0.0, 0, 1.69), (0.0, 0, 1.765), 0.19, segments=12, squash=(1.12, 1.0))
    cube(bm, (0.21, 0, 1.71), (0.09, 0.27, 0.014), Matrix.Rotation(math.radians(12), 4, "Y"))


def hat_cap_plain(bm):
    cap(bm, 1)


def hat_cap_checker(bm):
    cap(bm, -1)
    ball(bm, (0, 0, 1.805), 0.02, segments=6, rings=4)


def hat_beanie(bm):
    scalp(bm, 0.185, 1.7, 1.7, centre=(0, 0, 0.02), squash=(1, 1, 1.12), segments=12, rings=8)
    tube(bm, (0, 0, 1.69), (0, 0, 1.75), 0.19, segments=12)
    ball(bm, (0, 0, 1.8), 0.04, segments=6, rings=4)


EYE_Z = REFERENCE_HEAD_Z + 0.21 * REFERENCE_HEAD
EYE_Y = 0.36 * REFERENCE_HEAD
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


def torso(bm, low, high, pad=0.02, bevel=0.03):
    """A box over the male trunk from `low` to `high`, `pad` metres proud of it front, back and sides."""
    depth, width = MALE.torso
    cube(bm, (0, 0, (low + high) / 2), (2 * (depth + pad), 2 * (width + pad), high - low), bevel=bevel)


def front(pad):
    return MALE.torso[0] + pad


def band_around(bm, z, pad, height=0.04):
    depth, width = MALE.torso
    cube(bm, (0, 0, z), (2 * (depth + pad), 2 * (width + pad), height))


def sleeves(bm, reach, pad, cuff=None):
    for sign in (1, -1):
        tube(bm, arm(MALE, sign, -0.02), arm(MALE, sign, reach), MALE.arm + pad, segments=8)
        if cuff:
            tube(bm, arm(MALE, sign, reach - 0.04), arm(MALE, sign, reach), MALE.arm + cuff, segments=8)


def collar(bm, spread=0.06, inset=0.01):
    for sign in (1, -1):
        cube(bm, (front(-inset), sign * spread, NECK_Z + 0.01), (0.03, 0.07, 0.07), Matrix.Rotation(sign * math.radians(-30), 4, "X"))


def straps(bm, half_y=0.12):
    for sign in (1, -1):
        cube(bm, (0, sign * half_y, NECK_Z - 0.02), (2 * front(0.015), 0.05, 0.08))


def top_tshirt(bm):
    torso(bm, 0.72, 1.34)
    sleeves(bm, 0.15, 0.025)


def top_tank(bm):
    torso(bm, 0.74, 1.25, pad=0.015)
    straps(bm)


def top_open_shirt(bm):
    depth, width = MALE.torso
    cube(bm, (-0.03, 0, 1.02), (2 * depth - 0.02, 2 * width + 0.04, 0.64), bevel=0.02)
    for sign in (1, -1):
        cube(bm, (front(-0.01), sign * 0.12, 1.02), (0.06, 0.16, 0.64))
    collar(bm, spread=0.07)
    sleeves(bm, 0.32, 0.019)


def top_hoodie(bm):
    torso(bm, 0.68, 1.34, pad=0.03, bevel=0.04)
    sleeves(bm, 0.33, 0.02, cuff=0.024)
    ball(bm, (-front(0.0), 0, NECK_Z + 0.03), 0.14, segments=10, rings=6, squash=(0.8, 1.1, 0.65))
    cube(bm, (front(0.035), 0, 0.82), (0.03, 0.2, 0.11))


def top_bomber(bm):
    torso(bm, 0.74, 1.34, pad=0.04, bevel=0.05)
    tube(bm, (0, 0, 0.69), (0, 0, 0.76), 1.0, segments=10, squash=(front(0.04), MALE.torso[1] + 0.03))
    tube(bm, (0, 0, NECK_Z - 0.01), (0, 0, NECK_Z + 0.06), MALE.neck + 0.03, segments=10)
    sleeves(bm, 0.33, 0.028, cuff=0.018)


def top_crop_jacket(bm):
    torso(bm, 1.0, 1.34, pad=0.025)
    collar(bm, spread=0.075)
    sleeves(bm, 0.36, 0.021)


def top_crop_star(bm):
    torso(bm, 1.03, 1.27, pad=0.015)
    straps(bm)
    fan(bm, star(), 0.02, facing_front((front(0.02), 0, 1.15), 0.07))


def top_blazer(bm):
    torso(bm, 0.64, 1.34, pad=0.025, bevel=0.02)
    for sign in (1, -1):
        cube(bm, (0, sign * (MALE.torso[1] + 0.02), NECK_Z - 0.01), (2 * front(0.0), 0.1, 0.06))
        cube(bm, (front(0.03), sign * 0.055, 1.18), (0.02, 0.06, 0.22), Matrix.Rotation(sign * math.radians(18), 4, "X"))
    sleeves(bm, 0.37, 0.017)


def top_tweed_jacket(bm):
    torso(bm, 0.66, 1.34, pad=0.03, bevel=0.02)
    band_around(bm, 0.88, 0.04)
    for sign in (1, -1):
        cube(bm, (front(0.035), sign * 0.09, 0.78), (0.03, 0.09, 0.09))
    tube(bm, (0, 0, NECK_Z - 0.01), (0, 0, NECK_Z + 0.09), MALE.neck + 0.02, segments=10)
    sleeves(bm, 0.36, 0.019)


def top_hivis(bm):
    torso(bm, 0.74, 1.3, pad=0.03, bevel=0.02)
    for z in (0.89, 1.06):
        band_around(bm, z, 0.035)
    straps(bm, half_y=0.13)


def top_oxford(bm):
    torso(bm, 0.74, 1.34, pad=0.015, bevel=0.02)
    collar(bm, spread=0.045, inset=0.0)
    sleeves(bm, 0.37, 0.013, cuff=0.023)


def waist(bm):
    torso(bm, 0.72, 0.88, pad=0.025)


def legs(bm, end, top_pad, end_pad):
    end_radius = (MALE.thigh if end > KNEE_Z else MALE.shin) + end_pad
    for y in (LEG_Y, -LEG_Y):
        tube(bm, (0, y, HIP_Z), (0, y, end), MALE.thigh + top_pad, segments=8, radius_end=end_radius)


def bottom_jeans(bm):
    waist(bm)
    legs(bm, 0.1, 0.015, 0.015)


def bottom_chinos(bm):
    waist(bm)
    legs(bm, 0.14, 0.012, 0.01)
    for y in (LEG_Y, -LEG_Y):
        tube(bm, (0, y, 0.1), (0, y, 0.145), MALE.shin + 0.02, segments=8)
    band_around(bm, 0.86, 0.035, height=0.03)


def bottom_denim_shorts(bm):
    waist(bm)
    legs(bm, 0.58, 0.02, 0.022)


def bottom_cargo(bm):
    waist(bm)
    legs(bm, 0.09, 0.025, 0.025)
    for sign in (1, -1):
        cube(bm, (0, sign * (LEG_Y + MALE.thigh + 0.025), 0.55), (0.1, 0.045, 0.13))


def bottom_pleated_skirt(bm):
    depth, width = MALE.torso
    top = [bm.verts.new(((depth + 0.02) * math.cos(a), (width + 0.02) * math.sin(a), 0.86)) for a in angles(16)]
    hem = [bm.verts.new(((0.28 if i % 2 else 0.31) * math.cos(a), (0.31 if i % 2 else 0.34) * math.sin(a), 0.5)) for i, a in enumerate(angles(16))]
    for i in range(16):
        j = (i + 1) % 16
        bm.faces.new((top[i], top[j], hem[j], hem[i]))
    bm.faces.new(tuple(reversed(top)))
    band_around(bm, 0.84, 0.025, height=0.05)


def feet(bm, build):
    for y in (LEG_Y, -LEG_Y):
        build(bm, y)


def sneaker(bm, y):
    cube(bm, (0.065, y, 0.05), (FOOT[0] + 0.03, FOOT[1] + 0.025, FOOT[2] + 0.02), bevel=0.02)
    cube(bm, (0.065, y, 0.015), (FOOT[0] + 0.05, FOOT[1] + 0.035, 0.03))


def boot(bm, y):
    sneaker(bm, y)
    tube(bm, (-0.01, y, 0.06), (-0.01, y, 0.26), MALE.shin + 0.015, segments=8)


def dress_shoe(bm, y):
    made = bmesh.ops.create_cube(bm, size=1.0)
    for vert in made["verts"]:
        ahead = vert.co.x > 0
        vert.co = Vector((0.065 + vert.co.x * (FOOT[0] + 0.04), y + vert.co.y * (0.085 if ahead else 0.14), 0.045 + vert.co.z * (0.06 if ahead else 0.1)))
    cube(bm, (-0.07, y, 0.015), (0.08, 0.12, 0.03))


def lightning_shoe(bm, y):
    sneaker(bm, y)
    tube(bm, (0.0, y, 0.08), (0.0, y, 0.17), MALE.shin + 0.013, segments=6)
    side = 0.08 if y > 0 else -0.08
    for start, end in (((-0.06, 0.16), (0.04, 0.09)), ((0.04, 0.09), (0.0, 0.07)), ((0.0, 0.07), (0.13, 0.0))):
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
        tube(bm, arm(MALE, sign, ARM_LENGTH - 0.05), arm(MALE, sign, HAND_T - 0.005), MALE.hand + 0.008, segments=8)
        tube(bm, arm(MALE, sign, ARM_LENGTH - 0.06), arm(MALE, sign, ARM_LENGTH - 0.025), MALE.arm + 0.015, segments=8)


CHIN_X = 0.12
CHIN_Z = REFERENCE_HEAD_Z - 0.145


def moustache(bm):
    cube(bm, (0.16, 0, REFERENCE_HEAD_Z - 0.035), (0.03, 0.1, 0.025))


def jaw(bm):
    cube(bm, (0.06, 0, CHIN_Z + 0.02), (0.22, 0.28, 0.07), bevel=0.02)


def tuft(bm, length, width=0.07):
    """Chin hair hanging `length` metres down from the chin."""
    cube(bm, (CHIN_X, 0, CHIN_Z - length / 2), (0.07, width, length))


def beard_moustache(bm):
    moustache(bm)


def beard_chin(bm):
    tuft(bm, 0.05)


def beard_goatee(bm):
    moustache(bm)
    tuft(bm, 0.05)


def beard_short(bm):
    moustache(bm)
    jaw(bm)


def beard_full(bm):
    beard_short(bm)
    tuft(bm, 0.08, width=0.16)


def beard_long(bm):
    beard_short(bm)
    tuft(bm, 0.22, width=0.14)


def beard_braid(bm):
    beard_short(bm)
    tuft(bm, 0.22, width=0.05)
    cube(bm, (CHIN_X, 0, CHIN_Z - 0.2), (0.085, 0.065, 0.02))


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
        beard_moustache,
        beard_goatee,
        beard_chin,
        beard_short,
        beard_full,
        beard_long,
        beard_braid,
    )
}


def chest_panel(bm):
    cube(bm, (front(0.03), 0, 1.1), (0.03, 0.2, 0.25))


def built(build):
    """The bmesh of one stand-in piece; head pieces are moved onto the stand-in head."""
    bm = bmesh.new()
    build(bm)
    if build.__name__.startswith(("hair_", "hat_", "glasses_", "beard_")):
        place(bm, bm.verts, ONTO_HEAD)
    return bm


CROWD = {
    "ped_casual_man": (
        1.75,
        MALE,
        ((hair_neat, BROWN), (top_tshirt, ORANGE), (chest_panel, WHITE), (bottom_jeans, BLUE), (shoes_sneakers, RED)),
    ),
    "ped_casual_woman": (1.68, FEMALE, ((hair_bob, BROWN), (top_tshirt, PINK), (bottom_pleated_skirt, GREY))),
}


def ped(name, height, figure, outfit, folder):
    """A dressed crowd figure: the mannequin under stand-in pieces, each in one colour, exported as Tripo would."""
    reset()
    objects = [new_object("tripo_figure", mannequin_bm(figure), coloured("tripo_skin", SKIN))]
    for build, rgb in outfit:
        objects.append(new_object(build.__name__, built(build), coloured(f"tripo_{build.__name__}", rgb)))
    for obj in objects:
        obj.data.transform(Matrix.Translation(OFFSET_IN_TRIPO) @ Matrix.Scale(SIZE_IN_TRIPO * height / 1.75, 4))
    export(objects, os.path.join(folder, f"{name}.glb"))


TWO_COLOUR = {"top_tshirt": ((top_tshirt, ORANGE), (chest_panel, WHITE))}


def two_colour(name, outfit, folder):
    """A piece delivered in two colours, as Tripo paints a print or a trim: written to `two_colour/<name>.glb`."""
    reset()
    os.makedirs(os.path.join(folder, "two_colour"), exist_ok=True)
    objects = [new_object(build.__name__, built(build), coloured(f"tripo_{build.__name__}", rgb)) for build, rgb in outfit]
    export(objects, os.path.join(folder, "two_colour", f"{name}.glb"))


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
    obj.data.transform(Matrix.Translation((1.0, 0.5, 0.0)) @ Matrix.Scale(2.0, 4))
    export([obj], os.path.join(folder, "cat.glb"))


def main():
    folder = output_dir()
    os.makedirs(folder, exist_ok=True)
    body("body_base_male", 1.75, MALE, folder)
    body("body_base_female", 1.68, FEMALE, folder)
    for name, build in PIECES.items():
        piece(name, built(build), folder)
    for name, outfit in TWO_COLOUR.items():
        two_colour(name, outfit, folder)
    for name, (height, figure, outfit) in CROWD.items():
        ped(name, height, figure, outfit, folder)
    cat(folder)


main()
