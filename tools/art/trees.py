"""Author original chunky low-poly multi-cluster trees matching GDD foliage references.

Run: Blender --background --factory-startup --python-exit-code 1 --python tools/art/trees.py -- <out_dir>
Writes near & `_far` LOD GLBs (`tree_round`, `tree_tall`, `tree_small`, `tree_autumn`) into <out_dir>,
preserving the shared `pack_props` bark swatch UV, `_tint` mask (0 = bark, 1 = crown), `crown_*` 3-tone
facet materials, and baked vertex `_ao` expected by `streetLife.ts` and `tools/art/check.ts`.
"""

import math
import os
import sys

import bmesh
import bpy
from mathutils import Euler, Matrix, Vector

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

from citykit import out_dir, reset  # noqa: E402
from common import bake_vertex_ao  # noqa: E402

BARK_UV = (0.2504, 1.0 - 0.8900)
WHITE_UV = (0.0636, 1.0 - 0.6981)
WHITE_SWATCH_LUMA = 0.968
LIT_Z = 0.60
UNDER_Z = -0.25
TREE_SINK = 0.12

PALETTES = {
    "green": ("#1F8A5A", "#4CBB4A", "#9BE04F"),
    "blossom": ("#E44A94", "#FF7DBC", "#FFC2E2"),
    "autumn": ("#A8431B", "#E57F1E", "#FFD84A"),
}

# Exact world-scale specs matching `tree_*` footprint bounds while keeping tris ~205-245 (vs 546 legacy).
TREE_SPECS = {
    "tree_round": {
        "palette": PALETTES["green"],
        "trunk": {"r0": 0.24, "r1": 0.13, "top": 1.65},
        "branches": [
            ((0.0, 0.0, 1.05), (0.38, 0.22, 1.85), 0.10, 0.05),
            ((0.0, 0.0, 1.12), (-0.36, 0.24, 1.90), 0.10, 0.05),
            ((0.0, 0.0, 1.18), (0.02, -0.38, 1.82), 0.10, 0.05),
        ],
        "pods": [
            ((0.02, 0.0, 2.28), 0.72, 1.04, 1, 0.12),
            ((0.52, 0.28, 2.04), 0.50, 0.96, 0, 0.08),
            ((-0.48, 0.30, 2.10), 0.52, 0.98, 0, 0.08),
            ((0.06, -0.48, 2.02), 0.52, 0.95, 0, 0.08),
            ((-0.14, 0.12, 2.68), 0.44, 0.90, 0, 0.06),
        ],
        "far_pods": [
            ((0.02, 0.0, 2.25), 0.78, 1.08, 0, 0.0),
            ((0.46, 0.26, 2.04), 0.54, 0.96, 0, 0.0),
            ((-0.44, 0.24, 2.08), 0.54, 0.96, 0, 0.0),
            ((0.05, -0.44, 2.00), 0.52, 0.95, 0, 0.0),
        ],
    },
    "tree_tall": {
        "palette": PALETTES["green"],
        "trunk": {"r0": 0.22, "r1": 0.11, "top": 2.15},
        "branches": [
            ((0.0, 0.0, 1.25), (0.34, 0.18, 2.10), 0.09, 0.045),
            ((0.0, 0.0, 1.38), (-0.32, -0.20, 2.25), 0.09, 0.045),
            ((0.0, 0.0, 1.50), (-0.10, 0.34, 2.40), 0.08, 0.04),
        ],
        "pods": [
            ((0.0, 0.0, 2.65), 0.64, 1.28, 1, 0.10),
            ((0.42, 0.22, 2.20), 0.46, 1.06, 0, 0.07),
            ((-0.40, -0.24, 2.32), 0.48, 1.10, 0, 0.07),
            ((-0.10, 0.42, 2.48), 0.46, 1.06, 0, 0.07),
            ((0.10, -0.06, 3.08), 0.42, 1.04, 0, 0.05),
        ],
        "far_pods": [
            ((0.0, 0.0, 2.65), 0.70, 1.26, 0, 0.0),
            ((0.38, 0.18, 2.22), 0.48, 1.04, 0, 0.0),
            ((-0.36, -0.20, 2.34), 0.48, 1.04, 0, 0.0),
            ((0.08, 0.04, 3.06), 0.44, 1.02, 0, 0.0),
        ],
    },
    "tree_small": {
        "palette": PALETTES["blossom"],
        "trunk": {"r0": 0.19, "r1": 0.10, "top": 1.55},
        "branches": [
            ((0.0, 0.0, 0.96), (0.36, 0.18, 1.72), 0.085, 0.045),
            ((0.0, 0.0, 1.04), (-0.34, 0.14, 1.78), 0.085, 0.045),
            ((0.0, 0.0, 1.08), (0.04, -0.34, 1.68), 0.085, 0.045),
        ],
        "pods": [
            ((0.0, 0.0, 2.15), 0.66, 0.96, 1, 0.10),
            ((0.46, 0.24, 1.92), 0.48, 0.88, 0, 0.08),
            ((-0.44, 0.20, 1.98), 0.48, 0.90, 0, 0.08),
            ((0.04, -0.44, 1.88), 0.48, 0.88, 0, 0.08),
            ((-0.08, 0.08, 2.50), 0.42, 0.86, 0, 0.05),
        ],
        "far_pods": [
            ((0.0, 0.0, 2.12), 0.72, 0.96, 0, 0.0),
            ((0.42, 0.20, 1.92), 0.50, 0.88, 0, 0.0),
            ((-0.40, 0.18, 1.96), 0.50, 0.88, 0, 0.0),
            ((0.04, -0.40, 1.88), 0.48, 0.88, 0, 0.0),
        ],
    },
    "tree_autumn": {
        "palette": PALETTES["autumn"],
        "trunk": {"r0": 0.27, "r1": 0.14, "top": 2.35},
        "branches": [
            ((0.0, 0.0, 1.45), (0.56, 0.30, 2.55), 0.12, 0.06),
            ((0.0, 0.0, 1.56), (-0.54, 0.26, 2.65), 0.12, 0.06),
            ((0.0, 0.0, 1.64), (0.06, -0.56, 2.48), 0.11, 0.055),
        ],
        "pods": [
            ((0.0, 0.0, 3.08), 0.92, 1.06, 1, 0.14),
            ((0.68, 0.38, 2.74), 0.64, 0.96, 0, 0.10),
            ((-0.66, 0.32, 2.82), 0.66, 0.98, 0, 0.10),
            ((0.10, -0.68, 2.68), 0.64, 0.95, 0, 0.10),
            ((-0.14, 0.16, 3.66), 0.58, 0.92, 0, 0.08),
        ],
        "far_pods": [
            ((0.0, 0.0, 3.06), 1.00, 1.06, 0, 0.0),
            ((0.62, 0.34, 2.74), 0.66, 0.96, 0, 0.0),
            ((-0.60, 0.30, 2.80), 0.68, 0.96, 0, 0.0),
            ((0.08, -0.62, 2.68), 0.64, 0.95, 0, 0.0),
        ],
    },
}


def srgb_hex_to_crown_linear(value):
    srgb = [int(value.lstrip("#")[i : i + 2], 16) / 255.0 for i in (0, 2, 4)]
    scaled = [min(1.0, c / WHITE_SWATCH_LUMA) for c in srgb]
    return tuple(c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4 for c in scaled)


def pack_props_material():
    mat = bpy.data.materials.get("pack_props")
    if mat:
        return mat
    mat = bpy.data.materials.new("pack_props")
    mat.use_nodes = True
    bsdf = mat.node_tree.nodes["Principled BSDF"]
    bsdf.inputs["Base Color"].default_value = (1.0, 1.0, 1.0, 1.0)
    bsdf.inputs["Roughness"].default_value = 0.8
    return mat


def crown_material(colour):
    name = f"crown_{colour[1:]}"
    mat = bpy.data.materials.get(name)
    if mat:
        return mat
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    bsdf = mat.node_tree.nodes["Principled BSDF"]
    bsdf.inputs["Base Color"].default_value = (*srgb_hex_to_crown_linear(colour), 1.0)
    bsdf.inputs["Roughness"].default_value = 0.8
    return mat


def add_limb(bm, start, end, r0, r1, segments=5):
    p0 = Vector(start)
    p1 = Vector(end)
    axis = p1 - p0
    length = axis.length
    ret = bmesh.ops.create_cone(
        bm,
        cap_ends=True,
        segments=segments,
        radius1=r0,
        radius2=r1,
        depth=length,
    )
    verts = ret["verts"]
    bmesh.ops.translate(bm, vec=Vector((0.0, 0.0, length * 0.5)), verts=verts)
    rot = axis.normalized().to_track_quat("Z", "Y").to_matrix()
    bmesh.ops.rotate(bm, verts=verts, cent=(0.0, 0.0, 0.0), matrix=rot)
    bmesh.ops.translate(bm, vec=p0, verts=verts)
    faces = list({f for v in verts for f in v.link_faces})
    # Drop bottom endcaps above ground to keep triangle count lean
    drop = [f for f in faces if p0.z > 0.0 and f.normal.z < -0.9]
    if drop:
        bmesh.ops.delete(bm, geom=drop, context="FACES_ONLY")
    return [v for v in verts if v.is_valid]


def add_pod(bm, centre, radius, squash, subdivisions, jitter, idx):
    ret = bmesh.ops.create_icosphere(bm, subdivisions=subdivisions, radius=radius)
    verts = ret["verts"]
    for i, v in enumerate(verts):
        v.co.z *= squash
        if jitter > 0.0:
            n = v.co.normalized()
            wobble = 1.0 + jitter * math.sin((i + 1) * 2.13 + idx * 1.71)
            v.co = n * (v.co.length * wobble)
    angle = Euler((0.18 * idx, -0.14 * idx, 0.85 * idx), "XYZ").to_matrix()
    bmesh.ops.rotate(bm, verts=verts, cent=(0.0, 0.0, 0.0), matrix=angle)
    bmesh.ops.translate(bm, vec=Vector(centre), verts=verts)
    return verts


def build_tree_clean(name, spec, is_far=False):
    bm = bmesh.new()
    bark_verts = []
    trunk = spec["trunk"]
    bark_verts.extend(
        add_limb(bm, (0.0, 0.0, -TREE_SINK), (0.0, 0.0, trunk["top"]), trunk["r0"], trunk["r1"], segments=5)
    )
    if not is_far:
        for start, end, r0, r1 in spec["branches"]:
            bark_verts.extend(add_limb(bm, start, end, r0, r1, segments=4))

    bark_faces = {f for v in bark_verts for f in v.link_faces}
    for f in bark_faces:
        f.material_index = 0

    pods = spec["far_pods"] if is_far else spec["pods"]
    crown_verts = []
    for idx, (centre, radius, squash, subdiv, jitter) in enumerate(pods):
        crown_verts.extend(add_pod(bm, centre, radius, squash, subdiv, jitter, idx))

    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    crown_faces = [f for f in bm.faces if f not in bark_faces]
    for f in crown_faces:
        f.material_index = 1 + (f.normal.z > UNDER_Z) + (f.normal.z > LIT_Z)

    bmesh.ops.triangulate(bm, faces=list(bm.faces))
    uv_bm = bm.loops.layers.uv.new("UVMap")
    for f in bm.faces:
        uv = BARK_UV if f.material_index == 0 else WHITE_UV
        for loop in f.loops:
            loop[uv_bm].uv = uv

    mesh_name = f"{name}_far" if is_far else name
    mesh = bpy.data.meshes.new(mesh_name)
    bm.to_mesh(mesh)
    bm.free()

    for poly in mesh.polygons:
        poly.use_smooth = False

    mesh.materials.append(pack_props_material())
    for colour in spec["palette"]:
        mesh.materials.append(crown_material(colour))

    # `_tint`: 0 on bark vertices, 1 on crown vertices
    tint_vals = [0.0] * len(mesh.vertices)
    for poly in mesh.polygons:
        if poly.material_index > 0:
            for vi in poly.vertices:
                tint_vals[vi] = 1.0
    mesh.attributes.new("_tint", "FLOAT", "POINT").data.foreach_set("value", tint_vals)

    obj = bpy.data.objects.new(mesh_name, mesh)
    bpy.context.scene.collection.objects.link(obj)
    return obj


def export_tree(obj, models_dir):
    bpy.ops.object.select_all(action="DESELECT")
    obj.select_set(True)
    bpy.context.view_layer.objects.active = obj
    path = os.path.join(models_dir, f"{obj.name}.glb")
    bpy.ops.export_scene.gltf(
        filepath=path,
        export_format="GLB",
        use_selection=True,
        export_apply=True,
        export_yup=True,
        export_texcoords=True,
        export_attributes=True,
        export_normals=False,
        export_materials="EXPORT",
        export_extras=False,
        export_animations=False,
        export_cameras=False,
        export_lights=False,
    )
    tris = sum(max(len(p.vertices) - 2, 0) for p in obj.data.polygons)
    print(f"[trees] {obj.name}.glb {tris} tris {os.path.getsize(path) / 1024:.1f} KB")


def main():
    models_dir = out_dir()
    reset()
    built = []
    for name, spec in TREE_SPECS.items():
        built.append(build_tree_clean(name, spec, is_far=False))
        built.append(build_tree_clean(name, spec, is_far=True))
    bake_vertex_ao(built)
    for obj in built:
        export_tree(obj, models_dir)


if __name__ == "__main__":
    main()
