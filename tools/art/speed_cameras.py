"""Chunky low-poly UK GATSO speed camera 3D models (`client/public/models/speed_camera.glb`).

Run:
  Blender --background --factory-startup --python-exit-code 1 --python tools/art/speed_cameras.py -- client/public/models

Exports 2 non-destructible elevated/outboard roots:
  - `speed_camera_wall`: wall-mounted cantilevered GATSO camera (origin at wall flange, mounted at z = 5.0 m)
  - `speed_camera_parapet`: bridge parapet outboard post GATSO camera (origin at parapet base, post rises to 4.6 m)

In Blender coordinates, `+X` points toward the roadway, `+Y` is left, `+Z` is up.
Each root carries a dedicated `flash_lens_*` child mesh so Three.js can animate strobe flashes.
"""

import math
import os
import sys

import bmesh
import bpy
from mathutils import Euler, Vector

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

from common import (  # noqa: E402
    bake_vertex_ao,
    box,
    clear_materials,
    cylinder,
    export,
    material,
    place,
    reset_scene,
    triangles,
)


def camera_materials():
    """Chunky arcade GATSO palette with low metalness and bright yellow housing."""
    return {
        "gatso_yellow": material("gatso_yellow", "#FFD11A", roughness=0.36, metallic=0.08),
        "gatso_stripe_dark": material("gatso_stripe_dark", "#1B1B1F", roughness=0.55, metallic=0.06),
        "steel_dark": material("steel_dark", "#2C3344", roughness=0.58, metallic=0.16),
        "steel_bolt": material("steel_bolt", "#8C96A8", roughness=0.42, metallic=0.25),
        "lens_dark": material("lens_dark", "#111622", roughness=0.15, metallic=0.10),
        "sign_plate": material("sign_plate", "#F5F7FA", roughness=0.45, metallic=0.04),
        "flash_lens": material(
            "flash_lens",
            "#FFFCE8",
            roughness=0.15,
            metallic=0.02,
            emission="#FFF8D6",
            strength=0.6,
        ),
    }


class MeshBuilder:
    """Collects bmesh parts with EAR_CLIP triangulation and outward normals."""

    def __init__(self):
        self.bm = bmesh.new()
        self.mats = []

    def add(self, part, mat):
        if mat not in self.mats:
            self.mats.append(mat)
        idx = self.mats.index(mat)
        part.normal_update()
        ngons = [f for f in part.faces if len(f.verts) > 4]
        if ngons:
            bmesh.ops.triangulate(part, faces=ngons, quad_method="FIXED", ngon_method="EAR_CLIP")
        bmesh.ops.recalc_face_normals(part, faces=part.faces)
        vmap = {v: self.bm.verts.new(v.co) for v in part.verts}
        for face in part.faces:
            made = self.bm.faces.new([vmap[v] for v in face.verts])
            made.material_index = idx
        part.free()
        return self

    def object(self, name, parent=None, loc=(0, 0, 0), rot=(0, 0, 0)):
        mesh = bpy.data.meshes.new(name)
        bmesh.ops.recalc_face_normals(self.bm, faces=self.bm.faces)
        self.bm.to_mesh(mesh)
        self.bm.free()
        for mat in self.mats:
            mesh.materials.append(mat)
        obj = bpy.data.objects.new(name, mesh)
        bpy.context.scene.collection.objects.link(obj)
        obj.location = loc
        obj.rotation_euler = rot
        obj.parent = parent
        return obj


def rotate_euler(bm, rot):
    bmesh.ops.rotate(bm, verts=bm.verts, cent=(0, 0, 0), matrix=Euler(rot).to_matrix())
    return bm


def transform_part(bm, loc=(0, 0, 0), rot=(0, 0, 0)):
    rotate_euler(bm, rot)
    bmesh.ops.translate(bm, vec=Vector(loc), verts=bm.verts)
    return bm


def add_gatso_head(builder, head_loc, pitch_rad, mats, parent, flash_name):
    """Build the iconic chunky yellow UK GATSO housing + recessed lenses + separate flash_lens."""
    rot = (0.0, pitch_rad, 0.0)
    rot_mat = Euler(rot).to_matrix()
    origin = Vector(head_loc)

    def add_local(part, local_pos, mat, local_rot=(0.0, 0.0, 0.0)):
        rotate_euler(part, local_rot)
        bmesh.ops.translate(part, vec=Vector(local_pos), verts=part.verts)
        bmesh.ops.rotate(part, verts=part.verts, cent=(0, 0, 0), matrix=rot_mat)
        bmesh.ops.translate(part, vec=origin, verts=part.verts)
        builder.add(part, mat)

    # Main bevelled yellow GATSO box (0.64 x 0.64 x 0.92 m)
    add_local(box((0.64, 0.64, 0.92), bevel=0.045), (0, 0, 0), mats["gatso_yellow"])

    # Two chunky black hazard stripe bands wrapping sides & rear
    for stripe_z in (0.20, -0.22):
        add_local(box((0.56, 0.66, 0.11), bevel=0.012), (-0.05, 0, stripe_z), mats["gatso_stripe_dark"])

    # Projecting upper weather hood / visor over front face (+X)
    add_local(box((0.24, 0.66, 0.07), bevel=0.015), (0.37, 0, 0.43), mats["gatso_yellow"])
    add_local(box((0.20, 0.60, 0.03)), (0.36, 0, 0.39), mats["gatso_stripe_dark"])

    # Recessed dark front faceplate
    add_local(box((0.06, 0.48, 0.72), bevel=0.01), (0.31, 0, -0.02), mats["lens_dark"])

    # Upper circular camera/radar lens barrel (metal bezel + recessed dark lens)
    add_local(
        cylinder(0.155, 0.09, segments=10, axis="X", radius_top=0.145),
        (0.34, 0, 0.18),
        mats["steel_bolt"],
    )
    add_local(
        cylinder(0.115, 0.05, segments=10, axis="X", radius_top=0.105),
        (0.37, 0, 0.18),
        mats["lens_dark"],
    )

    # Lower rectangular strobe bezel housing
    add_local(box((0.06, 0.34, 0.24), bevel=0.015), (0.33, 0, -0.18), mats["gatso_stripe_dark"])

    # Top ventilation/beacon nub + underside pivot collar
    add_local(cylinder(0.10, 0.07, segments=8, axis="Z"), (-0.06, 0, 0.48), mats["gatso_stripe_dark"])
    add_local(box((0.26, 0.24, 0.14), bevel=0.02), (-0.02, 0, -0.49), mats["steel_dark"])

    # Dedicated child mesh `flash_lens` seated cleanly inside the lower strobe bay
    flash_builder = MeshBuilder()
    flash_bm = box((0.04, 0.26, 0.16), bevel=0.01)
    bmesh.ops.translate(flash_bm, vec=Vector((0.355, 0, -0.18)), verts=flash_bm.verts)
    bmesh.ops.rotate(flash_bm, verts=flash_bm.verts, cent=(0, 0, 0), matrix=rot_mat)
    bmesh.ops.translate(flash_bm, vec=origin, verts=flash_bm.verts)
    flash_builder.add(flash_bm, mats["flash_lens"])
    flash_builder.object(flash_name, parent=parent)


def build_wall_camera(mats):
    b = MeshBuilder()

    # Wall mounting flange plate anchored at x = 0 (min_z = -0.34 so bake_vertex_ao skips ground plane)
    b.add(box((0.10, 0.44, 0.68), (0.03, 0, 0.0), bevel=0.02), mats["steel_dark"])
    for sy in (-0.15, 0.15):
        for sz in (-0.24, 0.24):
            b.add(cylinder(0.032, 0.04, segments=6, loc=(0.09, sy, sz), axis="X"), mats["steel_bolt"])

    # Horizontal cantilever boom (+X toward roadway)
    b.add(box((0.98, 0.14, 0.14), (0.55, 0, 0.06), bevel=0.015), mats["steel_dark"])

    # Angled diagonal lower gusset strut
    strut_len = math.hypot(0.76, 0.26)
    strut_angle = math.atan2(-0.26, 0.76)
    b.add(
        transform_part(
            box((strut_len, 0.09, 0.09), bevel=0.01),
            loc=(0.46, 0, -0.12),
            rot=(0, strut_angle, 0),
        ),
        mats["steel_dark"],
    )

    # Hanging UK speed-camera warning sign plaque under mid-boom (clears diagonal gusset cleanly)
    b.add(box((0.05, 0.06, 0.22), (0.60, 0, -0.07)), mats["steel_dark"])
    b.add(box((0.34, 0.07, 0.34), (0.60, 0, -0.33), bevel=0.015), mats["gatso_yellow"])
    b.add(box((0.26, 0.082, 0.26), (0.60, 0, -0.33), bevel=0.01), mats["sign_plate"])
    b.add(box((0.14, 0.095, 0.10), (0.59, 0, -0.34)), mats["gatso_stripe_dark"])
    b.add(cylinder(0.032, 0.098, segments=6, loc=(0.66, 0, -0.34), axis="Y"), mats["gatso_stripe_dark"])

    # Head mount knuckle
    b.add(box((0.18, 0.20, 0.18), (0.98, 0, 0.08), bevel=0.02), mats["steel_dark"])

    # Head pitched downward +16 deg around +Y (note: Blender +Y rotation tilts +X downward toward -Z!)
    temp_parent = bpy.data.objects.new("_tmp_wall", None)
    bpy.context.scene.collection.objects.link(temp_parent)
    add_gatso_head(b, (1.02, 0, 0.26), math.radians(16), mats, temp_parent, "flash_lens_wall")
    flash_obj = temp_parent.children[0]

    root = b.object("speed_camera_wall")
    flash_obj.parent = root
    bpy.data.objects.remove(temp_parent, do_unlink=True)
    return root


def build_parapet_camera(mats):
    b = MeshBuilder()

    # Outboard bridge parapet base shoe & dual clamp plates (grounded at z = 0)
    b.add(box((0.28, 0.34, 0.16), (0.02, 0, 0.08), bevel=0.02), mats["steel_dark"])
    b.add(box((0.12, 0.30, 1.05), (0.08, 0, 0.56), bevel=0.015), mats["steel_dark"])
    for sy in (-0.10, 0.10):
        for sz in (0.34, 0.86):
            b.add(cylinder(0.03, 0.04, segments=6, loc=(0.15, sy, sz), axis="X"), mats["steel_bolt"])

    # Tall octagonal stanchion post rising from z = 0.08 to z = 4.62 m
    b.add(cylinder(0.11, 4.54, segments=8, loc=(0, 0, 2.35)), mats["steel_dark"])

    # Collar rings + bright yellow/black warning sleeve near z = 3.15..3.85 m
    b.add(cylinder(0.145, 0.12, segments=8, loc=(0, 0, 1.15)), mats["steel_bolt"])
    b.add(cylinder(0.135, 0.72, segments=8, loc=(0, 0, 3.50)), mats["gatso_yellow"])
    for band_z in (3.24, 3.50, 3.76):
        b.add(cylinder(0.142, 0.10, segments=8, loc=(0, 0, band_z)), mats["gatso_stripe_dark"])

    # Top cantilever arm reaching inward (+X) above bus/kaiju clearance
    b.add(box((0.52, 0.16, 0.16), (0.20, 0, 4.56), bevel=0.015), mats["steel_dark"])
    b.add(
        transform_part(
            box((0.44, 0.10, 0.10), bevel=0.01),
            loc=(0.18, 0, 4.38),
            rot=(0, math.radians(-35), 0),
        ),
        mats["steel_dark"],
    )

    temp_parent = bpy.data.objects.new("_tmp_parapet", None)
    bpy.context.scene.collection.objects.link(temp_parent)
    add_gatso_head(b, (0.44, 0, 4.74), math.radians(18), mats, temp_parent, "flash_lens_parapet")
    flash_obj = temp_parent.children[0]

    root = b.object("speed_camera_parapet")
    flash_obj.parent = root
    bpy.data.objects.remove(temp_parent, do_unlink=True)
    return root


def main():
    reset_scene()
    clear_materials()
    mats = camera_materials()

    roots = [
        build_wall_camera(mats),
        build_parapet_camera(mats),
    ]

    for root in roots:
        zs = [
            (obj.matrix_world @ Vector(c))[2]
            for obj in [root, *root.children_recursive]
            if obj.type == "MESH"
            for c in obj.bound_box
        ]
        print(f"[speed_cameras] {root.name}: {triangles(root)} tris, z=[{min(zs):.3f}, {max(zs):.3f}]")

    bake_vertex_ao(roots, distance=0.9, samples=48, strength=0.75)
    export(roots, "speed_camera.glb")


if __name__ == "__main__":
    main()
