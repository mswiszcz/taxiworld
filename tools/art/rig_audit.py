"""Audit skinned GLB deformations across diagnostic poses using Blender depsgraph + intake_core.audit_pose_stretch.

Usage:
  Blender --background --factory-startup --python-exit-code 1 --python tools/art/rig_audit.py -- MODEL.glb [--max-ratio 2.2]
"""

import argparse
import math
import os
import sys

import bpy

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

import intake_core as core  # noqa: E402

# Pose bone Euler angles in local bone axes, matching both Taxiworld 18-bone and Mixamo naming.
POSE_SPECS = {
    "arms_up_90": {
        ("upper_arm_l", "LeftArm"): (math.radians(80), 0.0, 0.0),
        ("upper_arm_r", "RightArm"): (math.radians(80), 0.0, 0.0),
    },
    "arms_fwd_60": {
        ("upper_arm_l", "LeftArm"): (0.0, 0.0, math.radians(60)),
        ("upper_arm_r", "RightArm"): (0.0, 0.0, math.radians(-60)),
    },
    "step_l": {
        ("thigh_l", "LeftUpLeg"): (math.radians(-45), 0.0, 0.0),
        ("thigh_r", "RightUpLeg"): (math.radians(25), 0.0, 0.0),
    },
    "head_turn_60": {
        ("head", "Head"): (0.0, math.radians(60), 0.0),
    },
}


def parse_args():
    argv = sys.argv[sys.argv.index("--") + 1 :] if "--" in sys.argv else []
    p = argparse.ArgumentParser(prog="rig_audit")
    p.add_argument("glb", help="Path to skinned GLB model")
    p.add_argument("--max-ratio", type=float, default=2.2, help="Fail if any edge stretches beyond this ratio")
    return p.parse_args(argv)


def extract_weights(mesh_obj):
    names = {g.index: g.name for g in mesh_obj.vertex_groups}
    out = []
    for v in mesh_obj.data.vertices:
        w = {names[g.group]: g.weight for g in v.groups if g.group in names and g.weight > 0.0}
        out.append(w)
    return out


def clear_pose(arm_obj):
    for pb in arm_obj.pose.bones:
        pb.rotation_mode = "XYZ"
        pb.rotation_euler = (0.0, 0.0, 0.0)


def apply_pose(arm_obj, spec):
    clear_pose(arm_obj)
    for aliases, rot in spec.items():
        for bname in aliases:
            pb = arm_obj.pose.bones.get(bname)
            if pb is not None:
                pb.rotation_mode = "XYZ"
                pb.rotation_euler = rot
                break
    bpy.context.view_layer.update()


def world_verts(mesh_obj, depsgraph):
    ev = mesh_obj.evaluated_get(depsgraph)
    m = ev.to_mesh()
    pts = [(mesh_obj.matrix_world @ v.co) for v in m.vertices]
    coords = [(p.x, p.y, p.z) for p in pts]
    ev.to_mesh_clear()
    return coords


def main():
    args = parse_args()
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=args.glb)

    arm_obj = next((o for o in bpy.data.objects if o.type == "ARMATURE"), None)
    if arm_obj is None:
        sys.exit(f"rig_audit: {args.glb} has no Armature")
    meshes = [o for o in bpy.data.objects if o.type == "MESH"]
    if not meshes:
        sys.exit(f"rig_audit: {args.glb} has no Mesh")

    # Audit primary skinned mesh (largest vertex count)
    mesh_obj = max(meshes, key=lambda o: len(o.data.vertices))
    clear_pose(arm_obj)
    bpy.context.view_layer.update()
    depsgraph = bpy.context.evaluated_depsgraph_get()
    rest = world_verts(mesh_obj, depsgraph)
    edges = [(e.vertices[0], e.vertices[1]) for e in mesh_obj.data.edges]
    weights = extract_weights(mesh_obj)

    worst_overall = 1.0
    print(f"=== rig_audit: {os.path.basename(args.glb)} | mesh={mesh_obj.name} ({len(rest)} verts, {len(edges)} edges) ===")
    for pose_name, spec in POSE_SPECS.items():
        apply_pose(arm_obj, spec)
        depsgraph = bpy.context.evaluated_depsgraph_get()
        posed = world_verts(mesh_obj, depsgraph)
        rep = core.audit_pose_stretch(rest, posed, edges, weights, max_ratio=args.max_ratio)
        worst_overall = max(worst_overall, rep["max_ratio"])
        print(
            f"  pose {pose_name:12s}: max_ratio={rep['max_ratio']:.3f} stretched_edges={rep['stretched_count']}"
        )
        if rep["worst_verts"]:
            top3 = rep["worst_verts"][:3]
            print(f"    top worst verts: {top3}")

    clear_pose(arm_obj)
    if worst_overall > args.max_ratio:
        sys.exit(f"rig_audit: FAIL worst stretch {worst_overall:.3f} > max-ratio {args.max_ratio:.3f}")
    print(f"rig_audit: ok (max_ratio={worst_overall:.3f} <= {args.max_ratio:.3f})")


if __name__ == "__main__":
    main()
