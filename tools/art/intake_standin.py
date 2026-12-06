"""Stand-in Tripo deliveries for dry-running intake.py: a mannequin, its pieces and a cat, all built here, no downloads.

Run: Blender --background --factory-startup --python tools/art/intake_standin.py -- <out_dir>

Writes the way Tripo exports: a GLB whose figure looks at +Z (Blender -Y), at its own size and off-centre, with one
textured material (a two-band test image generated in code). The face parts `eye_l`, `eye_r`, `brow_l`, `brow_r`, `mouth`
travel in the body file. Pieces are built straight in the contract frame, as if fitted on `body_base_male`.
"""

import math
import os
import sys

import bmesh
import bpy
from mathutils import Matrix, Vector

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

from common import output_dir  # noqa: E402

TURN_TO_TRIPO = Matrix.Rotation(math.radians(-90), 4, "Z")
SIZE_IN_TRIPO = 1.31
OFFSET_IN_TRIPO = Vector((0.3, 0.2, 0.15))


def test_image():
    image = bpy.data.images.new("standin_bands", 64, 64, alpha=False)
    pixels = []
    for row in range(64):
        colour = (0.9, 0.55, 0.2, 1.0) if row < 32 else (0.2, 0.45, 0.85, 1.0)
        pixels += colour * 64
    image.pixels = pixels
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


def tube(bm, start, end, radius, segments=16):
    start, end = Vector(start), Vector(end)
    made = bmesh.ops.create_cone(bm, cap_ends=True, segments=segments, radius1=radius, radius2=radius, depth=(end - start).length)
    rotation = (end - start).to_track_quat("Z", "Y").to_matrix().to_4x4()
    place(bm, made["verts"], Matrix.Translation((start + end) / 2) @ rotation)


def ball(bm, centre, radius, segments=12, rings=8, squash=(1, 1, 1)):
    made = bmesh.ops.create_uvsphere(bm, u_segments=segments, v_segments=rings, radius=radius)
    place(bm, made["verts"], Matrix.Translation(centre) @ Matrix.Diagonal((*squash, 1)))


def cube(bm, centre, size):
    made = bmesh.ops.create_cube(bm, size=1.0)
    place(bm, made["verts"], Matrix.Translation(centre) @ Matrix.Diagonal((*size, 1)))


def mannequin_bm():
    bm = bmesh.new()
    for y in (0.1, -0.1):
        cube(bm, (0.05, y, 0.035), (0.26, 0.10, 0.07))
        tube(bm, (0, y, 0.07), (0, y, 0.46), 0.055)
        tube(bm, (0, y, 0.46), (0, y, 0.82), 0.07)
    cube(bm, (0, 0, 1.09), (0.22, 0.34, 0.58))
    tube(bm, (0, 0, 1.38), (0, 0, 1.44), 0.05)
    ball(bm, (0, 0, 1.585), 0.165, segments=32, rings=20)
    for sign in (1, -1):
        shoulder = Vector((0, sign * 0.19, 1.33))
        direction = Vector((0, sign * math.sin(math.radians(35)), -math.cos(math.radians(35))))
        tube(bm, shoulder, shoulder + direction * 0.5, 0.045)
        ball(bm, shoulder + direction * 0.56, 0.07, segments=14, rings=10)
        cube(bm, shoulder + direction * 0.54 + Vector((0.07, 0, 0)), (0.05, 0.04, 0.06))
    return bm


def face_parts():
    parts = {}
    for name, centre, size in (
        ("eye_l", (0.15, 0.06, 1.62), (0.035, 0.04, 0.04)),
        ("eye_r", (0.15, -0.06, 1.62), (0.035, 0.04, 0.04)),
        ("brow_l", (0.15, 0.06, 1.67), (0.015, 0.07, 0.015)),
        ("brow_r", (0.15, -0.06, 1.67), (0.015, 0.07, 0.015)),
        ("mouth", (0.158, 0.0, 1.53), (0.015, 0.09, 0.025)),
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


def body(name, height, folder):
    reset()
    image = test_image()
    k = height / 1.75
    main = new_object("tripo_body", mannequin_bm(), textured(image))
    unwrap(main)
    objects = [main]
    for part, bm in face_parts().items():
        objects.append(new_object(part, bm, coloured("tripo_face", (0.8, 0.8, 0.8))))
    for obj in objects:
        obj.data.transform(Matrix.Translation(OFFSET_IN_TRIPO) @ Matrix.Scale(SIZE_IN_TRIPO * k, 4) @ TURN_TO_TRIPO)
    export(objects, os.path.join(folder, f"{name}.glb"))


def piece(name, bm, rgb, folder):
    reset()
    export([new_object(name, bm, coloured("tripo_piece", rgb))], os.path.join(folder, f"{name}.glb"))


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
    body("body_base_male", 1.75, folder)
    body("body_base_female", 1.68, folder)
    hair = bmesh.new()
    ball(hair, (0, 0, 1.60), 0.19, segments=16, rings=10)
    piece("hair_neat", hair, (0.35, 0.2, 0.1), folder)
    top = bmesh.new()
    cube(top, (0, 0, 1.18), (0.26, 0.36, 0.44))
    for y in (0.24, -0.24):
        cube(top, (0, y, 1.30), (0.2, 0.14, 0.16))
    piece("top_tshirt", top, (0.9, 0.2, 0.2), folder)
    cat(folder)


main()
