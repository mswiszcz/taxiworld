"""Render a 2x3 diagnostic contact sheet PNG for any Taxiworld GLB (car, rigged character/animal, or prop).

Usage:
  Blender --background --factory-startup --python-exit-code 1 --python tools/art/inspect_model.py -- MODEL.glb
    [--out sheet.png] [--root name] [--exhaust 1] [--joints joints.json]
"""

import argparse
import json
import math
import os
import re
import sys
import tempfile

import bmesh
import bpy
import numpy as np
from mathutils import Vector

PANEL_W = 960
PANEL_H = 720
SHEET_COLS = 3
SHEET_ROWS = 2

PART_SLOT = re.compile(r"^(frontBumper|rearBumper|spoiler|roofScoop|skirts|hood|mirrors|exhaust|rims)_(\d+)")

ID_PALETTE = {
    "paint": (1.00, 0.85, 0.12),
    "trim": (0.95, 0.12, 0.78),
    "interior": (0.05, 0.90, 0.98),
    "chrome": (0.20, 0.96, 0.35),
    "glass": (0.22, 0.54, 1.00),
    "tyre": (0.14, 0.14, 0.16),
    "rim": (0.78, 0.80, 0.84),
    "caliper": (1.00, 0.25, 0.10),
    "light_head": (1.00, 1.00, 0.92),
    "light_brake": (1.00, 0.10, 0.10),
    "light_reverse": (0.92, 0.96, 1.00),
    "light_indicator": (1.00, 0.56, 0.00),
    "plate": (0.92, 0.92, 0.92),
    "sign": (0.98, 0.95, 0.28),
    "sign_text": (0.10, 0.10, 0.10),
    "canvas": (0.45, 0.72, 0.28),
    "skin": (0.95, 0.68, 0.50),
    "detail": (0.25, 0.45, 0.95),
    "coat": (0.85, 0.52, 0.20),
    "top": (0.20, 0.85, 0.40),
    "bottom": (0.20, 0.55, 0.95),
}

# 5x7 uppercase + digit + punctuation bitmap glyphs (each tuple has 7 strings of 5 chars).
FONT_5X7 = {
    "A": ("01110", "10001", "10001", "11111", "10001", "10001", "10001"),
    "B": ("11110", "10001", "10001", "11110", "10001", "10001", "11110"),
    "C": ("01111", "10000", "10000", "10000", "10000", "10000", "01111"),
    "D": ("11110", "10001", "10001", "10001", "10001", "10001", "11110"),
    "E": ("11111", "10000", "10000", "11110", "10000", "10000", "11111"),
    "F": ("11111", "10000", "10000", "11110", "10000", "10000", "10000"),
    "G": ("01111", "10000", "10000", "10111", "10001", "10001", "01111"),
    "H": ("10001", "10001", "10001", "11111", "10001", "10001", "10001"),
    "I": ("11111", "00100", "00100", "00100", "00100", "00100", "11111"),
    "J": ("00111", "00010", "00010", "00010", "10010", "10010", "01100"),
    "K": ("10001", "10010", "10100", "11000", "10100", "10010", "10001"),
    "L": ("10000", "10000", "10000", "10000", "10000", "10000", "11111"),
    "M": ("10001", "11011", "10101", "10101", "10001", "10001", "10001"),
    "N": ("10001", "11001", "10101", "10011", "10001", "10001", "10001"),
    "O": ("01110", "10001", "10001", "10001", "10001", "10001", "01110"),
    "P": ("11110", "10001", "10001", "11110", "10000", "10000", "10000"),
    "Q": ("01110", "10001", "10001", "10001", "10101", "10010", "01101"),
    "R": ("11110", "10001", "10001", "11110", "10100", "10010", "10001"),
    "S": ("01111", "10000", "10000", "01110", "00001", "00001", "11110"),
    "T": ("11111", "00100", "00100", "00100", "00100", "00100", "00100"),
    "U": ("10001", "10001", "10001", "10001", "10001", "10001", "01110"),
    "V": ("10001", "10001", "10001", "10001", "10001", "01010", "00100"),
    "W": ("10001", "10001", "10001", "10101", "10101", "11011", "10001"),
    "X": ("10001", "10001", "01010", "00100", "01010", "10001", "10001"),
    "Y": ("10001", "10001", "01010", "00100", "00100", "00100", "00100"),
    "Z": ("11111", "00001", "00010", "00100", "01000", "10000", "11111"),
    "0": ("01110", "10011", "10101", "10101", "11001", "10001", "01110"),
    "1": ("00100", "01100", "00100", "00100", "00100", "00100", "01110"),
    "2": ("01110", "10001", "00001", "00110", "01000", "10000", "11111"),
    "3": ("11110", "00001", "00001", "01110", "00001", "00001", "11110"),
    "4": ("00010", "00110", "01010", "10010", "11111", "00010", "00010"),
    "5": ("11111", "10000", "11110", "00001", "00001", "10001", "01110"),
    "6": ("01110", "10000", "11110", "10001", "10001", "10001", "01110"),
    "7": ("11111", "00001", "00010", "00100", "01000", "01000", "01000"),
    "8": ("01110", "10001", "10001", "01110", "10001", "10001", "01110"),
    "9": ("01110", "10001", "10001", "01111", "00001", "00001", "01110"),
    " ": ("00000", "00000", "00000", "00000", "00000", "00000", "00000"),
    "+": ("00000", "00100", "00100", "11111", "00100", "00100", "00000"),
    "-": ("00000", "00000", "00000", "11111", "00000", "00000", "00000"),
    "/": ("00001", "00010", "00010", "00100", "01000", "01000", "10000"),
    ":": ("00000", "01100", "01100", "00000", "01100", "01100", "00000"),
    "(": ("00010", "00100", "01000", "01000", "01000", "00100", "00010"),
    ")": ("01000", "00100", "00010", "00010", "00010", "00100", "01000"),
    ".": ("00000", "00000", "00000", "00000", "00000", "01100", "01100"),
}


def stamp_header(buf, text):
    """Add a high-contrast dark banner strip and crisp white label at the top of a panel."""
    buf[:32, :, :3] = buf[:32, :, :3] * 0.25 + 0.04
    buf[:32, :, 3] = 1.0
    stamp_text(buf, 12, 9, text, (1.0, 1.0, 1.0, 1.0), 2)
def stamp_text(buf, x0, y0, text, color=(1.0, 1.0, 1.0, 1.0), scale=2):
    """Draw crisp bitmap label onto top-down float32 RGBA image array (H, W, 4)."""
    h, w, _ = buf.shape
    cx = x0
    for ch in text.upper():
        glyph = FONT_5X7.get(ch, FONT_5X7[" "])
        for row_i, row in enumerate(glyph):
            for col_i, bit in enumerate(row):
                if bit != "1":
                    continue
                px0, py0 = cx + col_i * scale, y0 + row_i * scale
                px1, py1 = min(w, px0 + scale), min(h, py0 + scale)
                if px0 >= 0 and py0 >= 0 and px0 < px1 and py0 < py1:
                    buf[py0:py1, px0:px1] = color
        cx += 6 * scale


def base_slot(name):
    if name.startswith("paint"):
        return "paint"
    if name.startswith("sign_"):
        return "sign_text" if name == "sign_text" else "sign"
    return name


def hash_color(key):
    h = abs(hash(key))
    return (0.25 + ((h >> 0) & 255) / 360.0, 0.25 + ((h >> 8) & 255) / 360.0, 0.25 + ((h >> 16) & 255) / 360.0)


def parse_args():
    argv = sys.argv[sys.argv.index("--") + 1 :] if "--" in sys.argv else []
    p = argparse.ArgumentParser(prog="inspect_model")
    p.add_argument("glb", help="Path to GLB file")
    p.add_argument("--out", help="Output PNG path")
    p.add_argument("--root", help="Optional root object name")
    p.add_argument("--exhaust", type=int, default=1, help="Exhaust variant to highlight in rear shot")
    p.add_argument("--joints", help="Optional path to dump bone positions JSON for rigged models")
    return p.parse_args(argv)


def setup_scene():
    scene = bpy.context.scene
    scene.render.engine = "BLENDER_EEVEE"
    scene.view_settings.view_transform = "Standard"
    scene.render.resolution_x = PANEL_W
    scene.render.resolution_y = PANEL_H
    scene.render.image_settings.file_format = "PNG"

    world = bpy.data.worlds.new("inspect_world")
    world.use_nodes = True
    bg = world.node_tree.nodes["Background"]
    bg.inputs[0].default_value = (0.76, 0.80, 0.86, 1.0)
    bg.inputs[1].default_value = 1.05
    scene.world = world

    sun1 = bpy.data.objects.new("key_light", bpy.data.lights.new("key_light", "SUN"))
    sun1.data.energy = 2.8
    sun1.rotation_euler = (math.radians(42), math.radians(15), math.radians(40))
    scene.collection.objects.link(sun1)

    sun2 = bpy.data.objects.new("fill_light", bpy.data.lights.new("fill_light", "SUN"))
    sun2.data.energy = 1.4
    sun2.rotation_euler = (math.radians(35), math.radians(-20), math.radians(-145))
    scene.collection.objects.link(sun2)

    cam_data = bpy.data.cameras.new("inspect_cam")
    cam_obj = bpy.data.objects.new("inspect_cam", cam_data)
    scene.collection.objects.link(cam_obj)
    scene.camera = cam_obj
    return scene, cam_obj


def world_bounds(meshes):
    bpy.context.view_layer.update()
    pts = [m.matrix_world @ Vector(c) for m in meshes for c in m.bound_box]
    low = Vector((min(p.x for p in pts), min(p.y for p in pts), min(p.z for p in pts)))
    high = Vector((max(p.x for p in pts), max(p.y for p in pts), max(p.z for p in pts)))
    return low, high


def set_car_kit_visibility(objects, exhaust_variant=1):
    for obj in objects:
        m = PART_SLOT.match(obj.name)
        if not m:
            obj.hide_render = False
            continue
        slot, var = m.group(1), int(m.group(2))
        wanted = exhaust_variant if slot == "exhaust" else 0
        hidden = var != wanted
        obj.hide_render = hidden
        for child in obj.children_recursive:
            child.hide_render = hidden


def set_car_max_kit_visibility(objects):
    max_by_slot = {}
    for obj in objects:
        m = PART_SLOT.match(obj.name)
        if m:
            slot, var = m.group(1), int(m.group(2))
            if var > max_by_slot.get(slot, -1):
                max_by_slot[slot] = var
    for obj in objects:
        m = PART_SLOT.match(obj.name)
        if not m:
            obj.hide_render = False
            continue
        slot, var = m.group(1), int(m.group(2))
        hidden = var != max_by_slot.get(slot, 0)
        obj.hide_render = hidden
        for child in obj.children_recursive:
            child.hide_render = hidden


def enable_opaque_backface_culling(meshes):
    for m in meshes:
        for mat in m.data.materials:
            if mat and base_slot(mat.name) != "glass":
                mat.use_backface_culling = True


def apply_uv1_checker_overlay(meshes):
    originals = {}
    uv1_name = ""
    for m in meshes:
        if len(m.data.uv_layers) > 1:
            uv1_name = m.data.uv_layers[1].name
            break
    if not uv1_name:
        return originals

    cache = {}
    for m in meshes:
        orig_mats = list(m.data.materials)
        originals[m] = orig_mats
        for idx, mat in enumerate(orig_mats):
            if not mat or not mat.name.startswith("paint"):
                continue
            if mat not in cache:
                base_col = (1.0, 0.82, 0.18, 1.0)
                if mat.use_nodes and mat.node_tree:
                    bsdf = mat.node_tree.nodes.get("Principled BSDF")
                    if bsdf:
                        base_col = tuple(bsdf.inputs["Base Color"].default_value)
                chk_mat = bpy.data.materials.new(f"_uv1_{mat.name}")
                chk_mat.use_nodes = True
                chk_mat.use_backface_culling = True
                nt = chk_mat.node_tree
                nt.nodes.clear()
                out = nt.nodes.new("ShaderNodeOutputMaterial")
                bsdf = nt.nodes.new("ShaderNodeBsdfPrincipled")
                bsdf.inputs["Roughness"].default_value = 0.35

                uv_node = nt.nodes.new("ShaderNodeUVMap")
                uv_node.uv_map = uv1_name

                sep = nt.nodes.new("ShaderNodeSeparateXYZ")
                nt.links.new(uv_node.outputs["UV"], sep.inputs["Vector"])

                def make_band(v_lo, v_hi):
                    gt = nt.nodes.new("ShaderNodeMath")
                    gt.operation = "GREATER_THAN"
                    gt.inputs[1].default_value = v_lo
                    nt.links.new(sep.outputs["Y"], gt.inputs[0])

                    lt = nt.nodes.new("ShaderNodeMath")
                    lt.operation = "LESS_THAN"
                    lt.inputs[1].default_value = v_hi
                    nt.links.new(sep.outputs["Y"], lt.inputs[0])

                    mul = nt.nodes.new("ShaderNodeMath")
                    mul.operation = "MULTIPLY"
                    nt.links.new(gt.outputs[0], mul.inputs[0])
                    nt.links.new(lt.outputs[0], mul.inputs[1])
                    return mul

                # Match car_parts.py UV1 layout: SIDE_L beltline at V=0.1875, SIDE_R at V=0.5625
                band_l = make_band(0.155, 0.220)
                band_r = make_band(0.530, 0.595)
                band = nt.nodes.new("ShaderNodeMath")
                band.operation = "MAXIMUM"
                nt.links.new(band_l.outputs[0], band.inputs[0])
                nt.links.new(band_r.outputs[0], band.inputs[1])

                checker = nt.nodes.new("ShaderNodeTexChecker")
                checker.inputs["Scale"].default_value = 34.0
                checker.inputs["Color1"].default_value = (0.06, 0.06, 0.08, 1.0)
                checker.inputs["Color2"].default_value = (0.96, 0.96, 0.98, 1.0)
                nt.links.new(uv_node.outputs["UV"], checker.inputs["Vector"])

                mix = nt.nodes.new("ShaderNodeMix")
                mix.data_type = "RGBA"
                mix.inputs["A"].default_value = base_col
                nt.links.new(band.outputs[0], mix.inputs["Factor"])
                nt.links.new(checker.outputs["Color"], mix.inputs["B"])
                nt.links.new(mix.outputs["Result"], bsdf.inputs["Base Color"])
                nt.links.new(bsdf.outputs["BSDF"], out.inputs["Surface"])
                cache[mat] = chk_mat
            m.data.materials[idx] = cache[mat]
    return originals


def make_grid_mesh(center, axis_u, axis_v, axis_n, span_u, span_v, offset_n):
    """Create thin dark & bold 3D metric grid strips (10 cm minor, 50 cm major) behind ortho subject."""
    bm = bmesh.new()
    step = 0.10
    half_u = span_u / 2
    half_v = span_v / 2
    origin = center + axis_n * offset_n

    def add_line(p0, p1, half_t, mat_idx):
        d = (p1 - p0).normalized()
        perp = d.cross(axis_n).normalized() * half_t
        vs = [bm.verts.new(p0 - perp), bm.verts.new(p0 + perp), bm.verts.new(p1 + perp), bm.verts.new(p1 - perp)]
        f = bm.faces.new(vs)
        f.material_index = mat_idx

    n_u = int(math.ceil(half_u / step))
    for i in range(-n_u, n_u + 1):
        u = i * step
        major = (i % 5) == 0
        add_line(origin + axis_u * u - axis_v * half_v, origin + axis_u * u + axis_v * half_v, 0.004 if major else 0.0016, 0 if major else 1)

    n_v = int(math.ceil(half_v / step))
    for j in range(-n_v, n_v + 1):
        v = j * step
        major = (j % 5) == 0
        add_line(origin - axis_u * half_u + axis_v * v, origin + axis_u * half_u + axis_v * v, 0.004 if major else 0.0016, 0 if major else 1)

    mesh = bpy.data.meshes.new("_inspect_grid")
    bm.to_mesh(mesh)
    bm.free()

    for mname, col in (("_grid_major", (0.22, 0.24, 0.28, 1.0)), ("_grid_minor", (0.58, 0.62, 0.68, 1.0))):
        mat = bpy.data.materials.new(mname)
        mat.use_nodes = True
        nt = mat.node_tree
        nt.nodes.clear()
        out = nt.nodes.new("ShaderNodeOutputMaterial")
        em = nt.nodes.new("ShaderNodeEmission")
        em.inputs[0].default_value = col
        em.inputs[1].default_value = 1.0
        nt.links.new(em.outputs[0], out.inputs[0])
        mesh.materials.append(mat)

    obj = bpy.data.objects.new("_inspect_grid", mesh)
    bpy.context.scene.collection.objects.link(obj)
    return obj


def build_id_materials(meshes, highlight_backfaces=False):
    originals = {}
    id_cache = {}
    for m in meshes:
        orig_mats = list(m.data.materials)
        originals[m] = orig_mats
        for idx, mat in enumerate(orig_mats):
            sname = base_slot(mat.name if mat else "unknown")
            if sname not in id_cache:
                col = ID_PALETTE.get(sname, hash_color(sname))
                id_mat = bpy.data.materials.new(f"_id_{sname}")
                id_mat.use_nodes = True
                id_mat.use_backface_culling = False
                nt = id_mat.node_tree
                nt.nodes.clear()
                out = nt.nodes.new("ShaderNodeOutputMaterial")
                em = nt.nodes.new("ShaderNodeEmission")
                if highlight_backfaces and sname != "glass":
                    geom = nt.nodes.new("ShaderNodeNewGeometry")
                    mix = nt.nodes.new("ShaderNodeMix")
                    mix.data_type = "RGBA"
                    mix.inputs["A"].default_value = (*col, 1.0)
                    mix.inputs["B"].default_value = (1.0, 0.0, 0.0, 1.0)
                    nt.links.new(geom.outputs["Backfacing"], mix.inputs["Factor"])
                    nt.links.new(mix.outputs["Result"], em.inputs[0])
                else:
                    em.inputs[0].default_value = (*col, 1.0)
                em.inputs[1].default_value = 1.0
                nt.links.new(em.outputs[0], out.inputs[0])
                id_cache[sname] = id_mat
            # Replace slots in place so polygon.material_index values are never wiped
            m.data.materials[idx] = id_cache[sname]
    return originals


def restore_materials(originals):
    for m, mats in originals.items():
        for idx, mt in enumerate(mats):
            m.data.materials[idx] = mt


def aim_persp(cam_obj, eye, target, fov_deg=40):
    cam_obj.data.type = "PERSP"
    cam_obj.data.angle = math.radians(fov_deg)
    cam_obj.location = Vector(eye)
    cam_obj.rotation_euler = (Vector(target) - Vector(eye)).to_track_quat("-Z", "Y").to_euler()


def aim_ortho(cam_obj, center, forward_dir, ortho_scale, up_axis="Y"):
    cam_obj.data.type = "ORTHO"
    cam_obj.data.ortho_scale = ortho_scale
    cam_obj.location = Vector(center) - Vector(forward_dir).normalized() * 20.0
    cam_obj.rotation_euler = Vector(forward_dir).to_track_quat("-Z", up_axis).to_euler()


def render_to_array(scene, tmp_path, width=PANEL_W, height=PANEL_H):
    scene.render.resolution_x = width
    scene.render.resolution_y = height
    scene.render.filepath = tmp_path
    bpy.ops.render.render(write_still=True)
    img = bpy.data.images.load(tmp_path)
    arr = np.empty(width * height * 4, dtype=np.float32)
    img.pixels.foreach_get(arr)
    bpy.data.images.remove(img)
    return np.flipud(arr.reshape((height, width, 4))).copy()


def build_joint_markers(arm_obj):
    bm = bmesh.new()
    joints = {}
    for bone in arm_obj.data.bones:
        pos = arm_obj.matrix_world @ bone.head_local
        joints[bone.name] = [round(pos.x, 4), round(pos.y, 4), round(pos.z, 4)]
        bmesh.ops.create_icosphere(bm, subdivisions=1, radius=0.028, matrix=bpy.data.objects.new("_t", None).matrix_world.Translation(pos))
    mesh = bpy.data.meshes.new("_inspect_joints")
    bm.to_mesh(mesh)
    bm.free()
    mat = bpy.data.materials.new("_joint_dot")
    mat.use_nodes = True
    nt = mat.node_tree
    nt.nodes.clear()
    out = nt.nodes.new("ShaderNodeOutputMaterial")
    em = nt.nodes.new("ShaderNodeEmission")
    em.inputs[0].default_value = (1.0, 0.25, 0.05, 1.0)
    em.inputs[1].default_value = 1.0
    nt.links.new(em.outputs[0], out.inputs[0])
    mesh.materials.append(mat)
    obj = bpy.data.objects.new("_inspect_joints", mesh)
    bpy.context.scene.collection.objects.link(obj)
    return obj, joints


def print_telemetry(name, meshes, low, high, arm_obj=None):
    size = high - low
    total_tris = sum(sum(len(p.vertices) - 2 for p in m.data.polygons) for m in meshes if not m.hide_render)
    print(f"=== inspect: {name} | size=({size.x:.3f}, {size.y:.3f}, {size.z:.3f})m | visibleTris={total_tris} ===")
    for m in meshes:
        if m.hide_render:
            continue
        tris = sum(len(p.vertices) - 2 for p in m.data.polygons)
        print(f"  mesh {m.name:20s}: {tris:4d} tris")
    if arm_obj:
        print(f"  armature {arm_obj.name}: {len(arm_obj.data.bones)} bones")


def main():
    args = parse_args()
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=args.glb)
    roots = [o for o in bpy.context.selected_objects if o.parent is None]
    root = next((o for o in roots if o.name == args.root), roots[0]) if roots else None
    all_objs = [root, *root.children_recursive] if root else list(bpy.data.objects)
    for o in bpy.data.objects:
        if o not in all_objs:
            o.hide_render = True

    meshes = [o for o in all_objs if o.type == "MESH"]
    arms = [o for o in all_objs if o.type == "ARMATURE"]
    arm_obj = arms[0] if arms else None
    is_car = any(o.name == "body" or PART_SLOT.match(o.name) for o in all_objs)

    scene, cam_obj = setup_scene()
    if is_car:
        set_car_kit_visibility(all_objs, exhaust_variant=args.exhaust)
    enable_opaque_backface_culling(meshes)
    visible_meshes = [m for m in meshes if not m.hide_render]
    low, high = world_bounds(visible_meshes)
    center = (low + high) / 2
    diag = (high - low).length

    print_telemetry(os.path.basename(args.glb), visible_meshes, low, high, arm_obj)

    panels = []

    with tempfile.TemporaryDirectory() as tmp:
        # 1. Front 3/4 (+ UV1 checker stripe overlay for cars)
        if is_car:
            set_car_kit_visibility(all_objs, exhaust_variant=0)
            uv_saved = apply_uv1_checker_overlay([m for m in meshes if not m.hide_render])
        else:
            uv_saved = {}
        aim_persp(cam_obj, center + Vector((diag * 0.96, diag * 0.78, diag * 0.36)), center)
        p1 = render_to_array(scene, os.path.join(tmp, "p1.png"))
        if uv_saved:
            restore_materials(uv_saved)
        stamp_header(p1, "1. FRONT 3/4 + UV1 CHECKER" if is_car else "1. FRONT 3/4")
        panels.append(p1)

        # 2. Rear 3/4
        if is_car:
            set_car_kit_visibility(all_objs, exhaust_variant=args.exhaust)
        aim_persp(cam_obj, center + Vector((-diag * 0.96, diag * 0.78, diag * 0.34)), center)
        p2 = render_to_array(scene, os.path.join(tmp, "p2.png"))
        stamp_header(p2, f"2. REAR 3/4 (EXH {args.exhaust})" if is_car else "2. REAR 3/4")
        panels.append(p2)

        # 3. Ortho side + 10cm metric grid
        span_side = max(high.x - low.x, high.z - low.z) * 1.25
        grid_side = make_grid_mesh(center, Vector((1, 0, 0)), Vector((0, 0, 1)), Vector((0, -1, 0)), span_side * 1.3, span_side, diag)
        aim_ortho(cam_obj, center, Vector((0, -1, 0)), span_side)
        p3 = render_to_array(scene, os.path.join(tmp, "p3.png"))
        bpy.data.objects.remove(grid_side, do_unlink=True)
        stamp_header(p3, "3. ORTHO SIDE (10CM/50CM GRID)")
        panels.append(p3)

        # 4. Ortho front + rear split
        span_end = max(high.y - low.y, high.z - low.z) * 1.48
        gf = make_grid_mesh(center, Vector((0, 1, 0)), Vector((0, 0, 1)), Vector((-1, 0, 0)), span_end * 1.1, span_end, diag)
        aim_ortho(cam_obj, center, Vector((-1, 0, 0)), span_end)
        pf = render_to_array(scene, os.path.join(tmp, "pf.png"), PANEL_W // 2, PANEL_H)
        bpy.data.objects.remove(gf, do_unlink=True)

        gb = make_grid_mesh(center, Vector((0, 1, 0)), Vector((0, 0, 1)), Vector((1, 0, 0)), span_end * 1.1, span_end, diag)
        aim_ortho(cam_obj, center, Vector((1, 0, 0)), span_end)
        pb = render_to_array(scene, os.path.join(tmp, "pb.png"), PANEL_W // 2, PANEL_H)
        bpy.data.objects.remove(gb, do_unlink=True)
        p4 = np.concatenate([pf, pb], axis=1)
        p4[:, PANEL_W // 2 - 1 : PANEL_W // 2 + 1] = (0.15, 0.15, 0.18, 1.0)
        stamp_header(p4, "4. ORTHO FRONT / REAR")
        panels.append(p4)

        # 5. Material ID pass (+ red backface highlight)
        if is_car:
            set_car_kit_visibility(all_objs, exhaust_variant=0)
        originals = build_id_materials([m for m in meshes if not m.hide_render], highlight_backfaces=is_car)
        aim_persp(cam_obj, center + Vector((diag * 0.94, diag * 0.76, diag * 0.38)), center)
        p5 = render_to_array(scene, os.path.join(tmp, "p5.png"))
        restore_materials(originals)
        stamp_header(p5, "5. MATERIAL ID + BACKFACES" if is_car else "5. MATERIAL ID PASS")
        panels.append(p5)

        # 6. Mode-specific close-up
        if is_car:
            glass_saved = {}
            xray_glass = bpy.data.materials.new("_inspect_glass")
            xray_glass.use_nodes = True
            bsdf = xray_glass.node_tree.nodes.get("Principled BSDF")
            if bsdf:
                bsdf.inputs["Base Color"].default_value = (0.15, 0.28, 0.42, 1.0)
                bsdf.inputs["Roughness"].default_value = 0.1
                bsdf.inputs["Alpha"].default_value = 0.18
            for m in meshes:
                if not m.hide_render:
                    glass_saved[m] = list(m.data.materials)
                    for idx, mt in enumerate(m.data.materials):
                        if mt and mt.name == "glass":
                            m.data.materials[idx] = xray_glass
            eye6 = Vector((center.x + 0.55, high.y + 0.72, low.z + (high.z - low.z) * 0.86))
            tgt6 = Vector((center.x + 0.05, -0.05, low.z + (high.z - low.z) * 0.46))
            aim_persp(cam_obj, eye6, tgt6, fov_deg=48)
            p6 = render_to_array(scene, os.path.join(tmp, "p6.png"))
            restore_materials(glass_saved)
            stamp_header(p6, "6. CABIN / INTERIOR CLOSEUP")
            panels.append(p6)

            # 7. Low arch / under-car
            eye7 = Vector((center.x + diag * 0.58, center.y + diag * 0.56, max(0.24, low.z + 0.28)))
            tgt7 = Vector((center.x + 0.15, center.y, low.z + 0.44))
            aim_persp(cam_obj, eye7, tgt7, fov_deg=42)
            p7 = render_to_array(scene, os.path.join(tmp, "p7.png"))
            stamp_header(p7, "7. LOW ARCH / UNDER-CAR")
            panels.append(p7)

            # 8. Grille / rear lamp tight crops
            car_h = high.z - low.z
            aim_persp(
                cam_obj,
                Vector((high.x + 1.55, center.y + 0.78, low.z + car_h * 0.42)),
                Vector((high.x - 0.35, center.y, low.z + car_h * 0.34)),
                fov_deg=34,
            )
            p8l = render_to_array(scene, os.path.join(tmp, "p8l.png"), PANEL_W // 2, PANEL_H)
            set_car_kit_visibility(all_objs, exhaust_variant=args.exhaust)
            aim_persp(
                cam_obj,
                Vector((low.x - 1.55, center.y + 0.78, low.z + car_h * 0.46)),
                Vector((low.x + 0.35, center.y, low.z + car_h * 0.40)),
                fov_deg=34,
            )
            p8r = render_to_array(scene, os.path.join(tmp, "p8r.png"), PANEL_W // 2, PANEL_H)
            p8 = np.concatenate([p8l, p8r], axis=1)
            p8[:, PANEL_W // 2 - 1 : PANEL_W // 2 + 1] = (0.15, 0.15, 0.18, 1.0)
            stamp_header(p8, "8. GRILLE / REAR LAMP CROPS")
            panels.append(p8)

            # 9. Max body kit
            set_car_max_kit_visibility(all_objs)
            aim_persp(cam_obj, center + Vector((diag * 0.96, diag * 0.78, diag * 0.36)), center)
            p9 = render_to_array(scene, os.path.join(tmp, "p9.png"))
            set_car_kit_visibility(all_objs, exhaust_variant=args.exhaust)
            stamp_header(p9, "9. MAX BODY KIT")
            panels.append(p9)
        elif arm_obj:
            j_obj, joints = build_joint_markers(arm_obj)
            if args.joints:
                os.makedirs(os.path.dirname(os.path.abspath(args.joints)), exist_ok=True)
                with open(args.joints, "w", encoding="utf8") as f:
                    json.dump(joints, f, indent=2)
            gj = make_grid_mesh(center, Vector((0, 1, 0)), Vector((0, 0, 1)), Vector((-1, 0, 0)), span_end * 1.2, span_end, diag)
            aim_ortho(cam_obj, center, Vector((-1, 0, 0)), span_end)
            p6 = render_to_array(scene, os.path.join(tmp, "p6.png"))
            bpy.data.objects.remove(gj, do_unlink=True)
            bpy.data.objects.remove(j_obj, do_unlink=True)
            stamp_header(p6, "6. JOINT GRID")
            panels.append(p6)
        else:
            span_top = max(high.x - low.x, high.y - low.y) * 1.25
            gt = make_grid_mesh(center, Vector((1, 0, 0)), Vector((0, 1, 0)), Vector((0, 0, -1)), span_top * 1.1, span_top, diag)
            aim_ortho(cam_obj, center, Vector((0, 0, -1)), span_top, up_axis="X")
            p6 = render_to_array(scene, os.path.join(tmp, "p6.png"))
            bpy.data.objects.remove(gt, do_unlink=True)
            stamp_header(p6, "6. ORTHO TOP")
            panels.append(p6)

    rows = [
        np.concatenate(panels[i : i + SHEET_COLS], axis=1)
        for i in range(0, len(panels), SHEET_COLS)
    ]
    sheet = np.concatenate(rows, axis=0)
    sheet_rows = len(rows)

    out_path = args.out or os.path.splitext(args.glb)[0] + "_inspect.png"
    os.makedirs(os.path.dirname(os.path.abspath(out_path)), exist_ok=True)
    out_w = PANEL_W * SHEET_COLS
    out_h = PANEL_H * sheet_rows
    img = bpy.data.images.new("_inspect_sheet", width=out_w, height=out_h, alpha=True)
    img.pixels.foreach_set(np.flipud(sheet).ravel())
    img.filepath_raw = out_path
    img.file_format = "PNG"
    img.save()
    bpy.data.images.remove(img)
    print(f"wrote {out_path}")


if __name__ == "__main__":
    main()
