"""Blender helpers for Taxiworld city models.

World convention: Blender X = east (model front), Y = north, Z = up, metres.
The glTF exporter turns this into three.js +X forward, +Y up, which is what
the client expects (heading 0 faces +X).
"""

import math
import os
import sys

import bmesh
import bpy
from mathutils import Matrix, Vector

_materials = {}


def out_dir():
    args = sys.argv[sys.argv.index("--") + 1 :] if "--" in sys.argv else []
    path = args[0] if args else "client/public/models"
    os.makedirs(path, exist_ok=True)
    return path


def reset():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    _materials.clear()


def material(name, color, roughness=0.8, emission=None, strength=1.0):
    key = name
    if key in _materials:
        return _materials[key]
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    bsdf = mat.node_tree.nodes["Principled BSDF"]
    rgb = hex_rgb(color)
    bsdf.inputs["Base Color"].default_value = (*rgb, 1.0)
    bsdf.inputs["Roughness"].default_value = roughness
    bsdf.inputs["Metallic"].default_value = 0.0
    if emission:
        bsdf.inputs["Emission Color"].default_value = (*hex_rgb(emission), 1.0)
        bsdf.inputs["Emission Strength"].default_value = strength
    mat.diffuse_color = (*rgb, 1.0)
    _materials[key] = mat
    return mat


def hex_rgb(value):
    value = value.lstrip("#")
    srgb = [int(value[i : i + 2], 16) / 255 for i in (0, 2, 4)]
    return tuple(c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4 for c in srgb)


def _object(name, bm, mat, parent=None):
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    for poly in mesh.polygons:
        poly.use_smooth = False
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.scene.collection.objects.link(obj)
    if mat is not None:
        obj.data.materials.append(mat)
    if parent is not None:
        obj.parent = parent
    return obj


def box(name, size, at, mat, rotate_z=0.0, parent=None, taper=1.0):
    """Axis box of `size` (x, y, z) whose bottom centre sits at `at`.

    `taper` scales the top face (1 = straight walls, <1 = narrowing)."""
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1.0)
    for v in bm.verts:
        if v.co.z > 0 and taper != 1.0:
            v.co.x *= taper
            v.co.y *= taper
        v.co.z += 0.5
    bmesh.ops.scale(bm, vec=Vector(size), verts=bm.verts)
    bmesh.ops.rotate(bm, verts=bm.verts, cent=(0, 0, 0), matrix=Matrix.Rotation(rotate_z, 3, "Z"))
    bmesh.ops.translate(bm, vec=Vector(at), verts=bm.verts)
    return _object(name, bm, mat, parent)


def cylinder(name, radius, height, at, mat, segments=8, top_radius=None, parent=None, axis="Z"):
    """Cylinder/cone with its base centre at `at`, growing along +axis."""
    bm = bmesh.new()
    top = radius if top_radius is None else top_radius
    bmesh.ops.create_cone(
        bm,
        cap_ends=True,
        segments=segments,
        radius1=radius,
        radius2=max(top, 0.0),
        depth=height,
    )
    bmesh.ops.translate(bm, vec=Vector((0, 0, height / 2)), verts=bm.verts)
    if axis == "X":
        bmesh.ops.rotate(bm, verts=bm.verts, cent=(0, 0, 0), matrix=Matrix.Rotation(math.pi / 2, 3, "Y"))
    elif axis == "Y":
        bmesh.ops.rotate(bm, verts=bm.verts, cent=(0, 0, 0), matrix=Matrix.Rotation(-math.pi / 2, 3, "X"))
    bmesh.ops.translate(bm, vec=Vector(at), verts=bm.verts)
    return _object(name, bm, mat, parent)


def sphere(name, radius, at, mat, subdivisions=1, squash=1.0, parent=None):
    """Low-poly icosphere centred at `at`; `squash` scales Z."""
    bm = bmesh.new()
    bmesh.ops.create_icosphere(bm, subdivisions=subdivisions, radius=radius)
    for v in bm.verts:
        v.co.z *= squash
    bmesh.ops.translate(bm, vec=Vector(at), verts=bm.verts)
    return _object(name, bm, mat, parent)


def polygon_prism(name, points, bottom, height, mat, parent=None):
    """Extrude a 2D outline (list of (x, y), counter-clockwise) from z=bottom."""
    bm = bmesh.new()
    verts = [bm.verts.new((x, y, bottom)) for x, y in points]
    face = bm.faces.new(verts)
    result = bmesh.ops.extrude_face_region(bm, geom=[face])
    top = [e for e in result["geom"] if isinstance(e, bmesh.types.BMVert)]
    bmesh.ops.translate(bm, vec=Vector((0, 0, height)), verts=top)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    return _object(name, bm, mat, parent)


def empty(name, at=(0, 0, 0), parent=None):
    obj = bpy.data.objects.new(name, None)
    obj.location = at
    bpy.context.scene.collection.objects.link(obj)
    if parent is not None:
        obj.parent = parent
    return obj


def join(name, objects):
    """Join meshes into one object named `name` (materials are kept)."""
    objects = [o for o in objects if o.type == "MESH"]
    if not objects:
        return None
    bpy.ops.object.select_all(action="DESELECT")
    for obj in objects:
        obj.select_set(True)
    bpy.context.view_layer.objects.active = objects[0]
    if len(objects) > 1:
        bpy.ops.object.join()
    result = bpy.context.view_layer.objects.active
    result.name = name
    result.data.name = name
    return result


def triangles(objects=None):
    objects = objects or [o for o in bpy.context.scene.objects if o.type == "MESH"]
    total = 0
    for obj in objects:
        for poly in obj.data.polygons:
            total += len(poly.vertices) - 2
    return total


def export(name, roots=None, keep_uvs=False):
    """Export the scene (or the given root objects and their children) as `<name>.glb`."""
    path = os.path.join(out_dir(), f"{name}.glb")
    bpy.ops.object.select_all(action="DESELECT")
    selection = roots
    if selection:
        for root in selection:
            root.select_set(True)
            for child in root.children_recursive:
                child.select_set(True)
    if not keep_uvs:
        for obj in bpy.context.scene.objects:
            if obj.type == "MESH":
                for layer in list(obj.data.uv_layers):
                    obj.data.uv_layers.remove(layer)
    bpy.ops.export_scene.gltf(
        filepath=path,
        export_format="GLB",
        use_selection=bool(selection),
        export_apply=True,
        export_yup=True,
        export_texcoords=keep_uvs,
        export_attributes=True,
        export_normals=True,
        export_materials="EXPORT",
        export_extras=False,
        export_animations=False,
        export_cameras=False,
        export_lights=False,
    )
    tris = triangles()
    size = os.path.getsize(path)
    print(f"[citykit] {name}.glb {tris} tris {size / 1024:.1f} KB")
    return path


def turntable(path, distance, height, target_z, frames=4, resolution=640):
    """Render `frames` Eevee views around the model into `<path>_<i>.png`."""
    scene = bpy.context.scene
    scene.render.engine = "BLENDER_EEVEE"
    scene.render.resolution_x = resolution
    scene.render.resolution_y = resolution
    world = bpy.data.worlds.new("sky")
    world.use_nodes = True
    world.node_tree.nodes["Background"].inputs["Color"].default_value = (*hex_rgb("#9ED8FF"), 1)
    world.node_tree.nodes["Background"].inputs["Strength"].default_value = 0.9
    scene.world = world
    sun_data = bpy.data.lights.new("sun", "SUN")
    sun_data.energy = 3.5
    sun = bpy.data.objects.new("sun", sun_data)
    sun.rotation_euler = (math.radians(40), 0, math.radians(35))
    scene.collection.objects.link(sun)
    cam_data = bpy.data.cameras.new("cam")
    cam = bpy.data.objects.new("cam", cam_data)
    scene.collection.objects.link(cam)
    scene.camera = cam
    for i in range(frames):
        angle = math.radians(30 + i * 360 / frames)
        cam.location = (math.cos(angle) * distance, math.sin(angle) * distance, height)
        direction = Vector((0, 0, target_z)) - cam.location
        cam.rotation_euler = direction.to_track_quat("-Z", "Y").to_euler()
        scene.render.filepath = f"{path}_{i}.png"
        bpy.ops.render.render(write_still=True)
    bpy.data.objects.remove(cam)
    bpy.data.objects.remove(sun)
