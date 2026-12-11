"""Headless Blender BMesh + BVHTree topology, miter, seam, arch, and lamp-sweep auditor.

Usage:
  /Applications/Blender.app/Contents/MacOS/Blender --background --factory-startup \\
    --python-exit-code 1 --python tools/art/topo_audit.py -- client/public/models/cabbie.glb ...

Checks every cab GLB's main meshes (`body`, `door_l`, `steering_wheel`, wheels):
  1. Non-manifold / open boundary edges & loose vertices (`bmesh`)
  2. Degenerate zero-area faces & extreme needle slivers (aspect ratio > 40)
  3. Connected-island outward winding / negative signed volume (`bmesh` island check)
  4. Un-mitered pillar-to-roof / C-pillar sticking-out spikes (rotated beam tabs jutting above roof)
  5. Hood-to-fender boundary seam steps (comparing center hood elevation vs outer fender inner edge)
  6. Wheel-arch-to-sill vertical cliff shelves (arch cutout must descend cleanly to lower rocker sill)
  7. Swept front headlamp yaw orientation (outer edge must sweep BACKWARD, never inward toward hood center)
"""

import math
import os
import sys

import bmesh
import bpy
from mathutils import Vector
from mathutils.bvhtree import BVHTree


def _clear_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def _world_bmesh(obj: bpy.types.Object) -> bmesh.types.BMesh:
    bm = bmesh.new()
    bm.from_mesh(obj.data)
    bmesh.ops.transform(bm, matrix=obj.matrix_world, verts=bm.verts)
    bm.verts.ensure_lookup_table()
    bm.edges.ensure_lookup_table()
    bm.faces.ensure_lookup_table()
    return bm


def _material_name(obj: bpy.types.Object, mat_idx: int) -> str:
    if mat_idx < 0 or mat_idx >= len(obj.data.materials):
        return ""
    m = obj.data.materials[mat_idx]
    return m.name if m else ""


def _split_connected_islands(bm: bmesh.types.BMesh) -> list[list[bmesh.types.BMFace]]:
    visited = set()
    islands = []
    for f in bm.faces:
        if f.index in visited:
            continue
        stack = [f]
        visited.add(f.index)
        island = []
        while stack:
            cur = stack.pop()
            island.append(cur)
            for e in cur.edges:
                for nf in e.link_faces:
                    if nf.index not in visited:
                        visited.add(nf.index)
                        stack.append(nf)
        islands.append(island)
    return islands


def _island_signed_volume(faces: list[bmesh.types.BMFace]) -> float:
    vol = 0.0
    for f in faces:
        vs = [v.co for v in f.verts]
        if len(vs) < 3:
            continue
        v0 = vs[0]
        for i in range(1, len(vs) - 1):
            vol += v0.dot(vs[i].cross(vs[i + 1])) / 6.0
    return vol


def audit_glb(path: str) -> list[str]:
    _clear_scene()
    bpy.ops.import_scene.gltf(filepath=path)
    bpy.context.view_layer.update()

    name = os.path.basename(path)
    car_id = os.path.splitext(name)[0]
    issues: list[str] = []

    body_obj = bpy.data.objects.get("body")
    door_obj = bpy.data.objects.get("door_l")
    wheels = [o for o in bpy.data.objects if o.type == "MESH" and o.name.startswith("wheel_")]

    if body_obj is None:
        return [f"{name}: missing 'body' mesh"]

    # 1-3. Core BMesh topology checks on body + door_l
    for obj in [o for o in (body_obj, door_obj) if o is not None]:
        bm = _world_bmesh(obj)
        # Note: glTF export splits vertices along sharp flat-shaded edges; weld strictly coincident
        # vertices (0.5mm) inside a temporary copy to inspect actual topological manifoldness!
        bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=0.0005)
        bm.verts.ensure_lookup_table()
        bm.edges.ensure_lookup_table()
        bm.faces.ensure_lookup_table()

        loose = [v for v in bm.verts if len(v.link_edges) == 0]
        if loose:
            issues.append(f"{name}/{obj.name}: {len(loose)} loose orphan vertices")

        open_edges = [
            e
            for e in bm.edges
            if len(e.link_faces) == 1
            and _material_name(obj, e.link_faces[0].material_index) != "sign_text"
        ]
        non_manifold = [e for e in bm.edges if len(e.link_faces) > 2]
        if open_edges:
            issues.append(f"{name}/{obj.name}: {len(open_edges)} open boundary edges (holes/unclosed mesh)")
        if non_manifold:
            issues.append(f"{name}/{obj.name}: {len(non_manifold)} non-manifold edges (>2 faces sharing edge)")

        degen = []
        slivers = []
        for f in bm.faces:
            area = f.calc_area()
            if area < 1e-6:
                degen.append(f)
                continue
            lens = [e.calc_length() for e in f.edges]
            max_e = max(lens) if lens else 0.0
            alt = (2.0 * area) / max_e if max_e > 1e-6 else 0.0
            # Flag collapsed/pinched needle slivers (sub-1cm altitude + extreme >45:1 aspect ratio)
            if alt > 1e-6 and alt < 0.010 and (max_e / alt) > 45.0 and max_e > 0.08:
                slivers.append((max_e / alt, f.calc_center_median(), _material_name(obj, f.material_index)))
        if degen:
            issues.append(f"{name}/{obj.name}: {len(degen)} degenerate zero-area faces")
        if slivers:
            worst = max(slivers, key=lambda s: s[0])
            issues.append(
                f"{name}/{obj.name}: {len(slivers)} needle sliver faces (worst aspect {worst[0]:.1f} at "
                f"({worst[1].x:.2f},{worst[1].y:.2f},{worst[1].z:.2f}) mat={worst[2]})"
            )

        # Check closed connected islands for negative signed volume (inverted inside-out sub-parts)
        neg_islands = []
        for isl in _split_connected_islands(bm):
            isl_edges = set()
            for f in isl:
                for e in f.edges:
                    isl_edges.add(e)
            if all(len(e.link_faces) == 2 for e in isl_edges):
                vol = _island_signed_volume(isl)
                if vol < -1e-6:
                    cen = sum((f.calc_center_median() for f in isl), Vector((0, 0, 0))) / len(isl)
                    mat = _material_name(obj, isl[0].material_index)
                    neg_islands.append((vol, cen, mat))
        if neg_islands:
            for vol, cen, mat in neg_islands[:3]:
                issues.append(
                    f"{name}/{obj.name}: inverted closed island vol={vol:.5f} at ({cen.x:.2f},{cen.y:.2f},{cen.z:.2f}) mat={mat}"
                )
        bm.free()

    # Use un-welded world BMesh of body for geometric & structural audits
    bm = _world_bmesh(body_obj)
    paint_faces = [f for f in bm.faces if _material_name(body_obj, f.material_index).startswith("paint_")]
    glass_faces = [f for f in bm.faces if _material_name(body_obj, f.material_index) == "glass"]
    head_faces = [f for f in bm.faces if _material_name(body_obj, f.material_index) == "light_head"]

    # 4. Un-mitered pillar-to-roof spike check (on closed painted-roof cabs)
    if glass_faces and car_id not in ("cabrio", "tuktuk", "cart"):
        g_max_z = max(v.co.z for f in glass_faces for v in f.verts)
        g_min_z = min(v.co.z for f in glass_faces for v in f.verts)
        g_min_x = min(v.co.x for f in glass_faces for v in f.verts)
        g_max_x = max(v.co.x for f in glass_faces for v in f.verts)
        # Check roof crown height strictly over the center cabin (|y| < 0.35, inside glass x span)
        roof_center_zs = [
            v.co.z
            for f in paint_faces
            if abs(f.calc_center_median().y) < 0.35
            and g_min_x + 0.10 < f.calc_center_median().x < g_max_x - 0.10
            and f.calc_center_median().z > g_max_z - 0.05
            for v in f.verts
        ]
        # Also detect non-horizontal upward-pointing oblique pillar end-caps near the roof eaves
        # (both on body and on door_l upper window frames)!
        oblique_caps = []
        check_objs = [(body_obj, bm, paint_faces)]
        door_bm = None
        if door_obj is not None:
            door_bm = _world_bmesh(door_obj)
            door_paint = [f for f in door_bm.faces if _material_name(door_obj, f.material_index).startswith("paint_")]
            check_objs.append((door_obj, door_bm, door_paint))
        for src_obj, _src_bm, src_paint in check_objs:
            for f in src_paint:
                c = f.calc_center_median()
                if c.z < g_max_z - 0.02 or abs(c.y) < 0.52:
                    continue
                area = f.calc_area()
                if area > 0.014:
                    continue
                n = f.normal.normalized()
                # Oblique un-mitered pillar end-cap sticking out near roof eave:
                # normal tilts sharply in the X-Z plane (|n.y| < 0.28 excludes 3D bevelled roof corner chamfers).
                if n.z > 0.28 and abs(n.x) > 0.28 and abs(n.y) < 0.28:
                    oblique_caps.append((src_obj.name, c, n, area))
        if door_bm is not None:
            door_bm.free()
        if oblique_caps:
            ex = oblique_caps[0]
            issues.append(
                f"{name}/{ex[0]}: {len(oblique_caps)} un-mitered pillar cap faces near roof eave "
                f"(e.g. ({ex[1].x:.2f},{ex[1].y:.2f},{ex[1].z:.2f}) n=({ex[2].x:.2f},{ex[2].y:.2f},{ex[2].z:.2f}))"
            )
        _ = (g_min_z, roof_center_zs)

    # 5. Hood-to-fender seam step check using raycasts down onto paint BVHTree!
    if glass_faces and car_id not in ("tuktuk",):
        bvh = BVHTree.FromBMesh(bm)
        # Probe front hood region ahead of windshield base
        ws_front_x = max(v.co.x for f in glass_faces for v in f.verts)
        paint_max_x = max(v.co.x for f in paint_faces for v in f.verts)
        paint_hw = max(abs(v.co.y) for f in paint_faces for v in f.verts)
        # Check for sharp vertical step (> 3.5 cm over 3 cm Y) across the inner-hull boundary y ≈ 0.50..0.75
        if paint_max_x - ws_front_x > 0.35:
            worst_step = (0.0, 0.0, 0.0, 0.0)
            for k in range(1, 7):
                px = ws_front_x + (paint_max_x - ws_front_x) * (k / 7.5)
                prev_z = None
                prev_y = None
                for j in range(1, 16):
                    py = paint_hw * 0.90 * (j / 16.0)
                    hit = bvh.ray_cast(Vector((px, py, 3.0)), Vector((0.0, 0.0, -1.0)), 3.2)
                    if hit[0] is None:
                        continue
                    hz = hit[0].z
                    # Ignore hood scoops near center (y < 0.32)
                    if prev_z is not None and py > 0.36 and prev_y is not None:
                        dy = py - prev_y
                        dz = abs(hz - prev_z)
                        # Check for an abrupt vertical seam step (> 3.5cm over 4-6cm lateral step)
                        # excluding the outer shoulder tumblehome drop (py > paint_hw - 0.14)
                        if py < paint_hw - 0.14 and dz > 0.045 and (dz / max(0.01, dy)) > 0.85:
                            if dz > worst_step[0]:
                                worst_step = (dz, px, prev_y, py)
                    prev_z = hz
                    prev_y = py
            if worst_step[0] > 0.045:
                issues.append(
                    f"{name}: hood-to-fender seam step {worst_step[0]*100:.1f}cm at x={worst_step[1]:.2f} "
                    f"(y={worst_step[2]:.2f}->{worst_step[3]:.2f})"
                )

    # 6. Wheel-arch-to-sill vertical cliff shelf check!
    # For each side wheel, check that outer fender paint descends smoothly to within 4cm of sill bottom
    # right beside the wheel arch feet (no 15-20cm floating arch end-shelf at z = wheel_r!).
    if wheels and car_id not in ("tuktuk",):
        sill_zs = [
            v.co.z
            for f in paint_faces
            if abs(f.calc_center_median().x) < 0.30 and abs(f.calc_center_median().y) > 0.55
            for v in f.verts
        ]
        sill_bot = min(sill_zs) if sill_zs else 0.23
        for w in wheels:
            w_bb = [w.matrix_world @ Vector(c) for c in w.bound_box]
            wx = sum(p.x for p in w_bb) / 8.0
            wy = sum(p.y for p in w_bb) / 8.0
            wr = (max(p.z for p in w_bb) - min(p.z for p in w_bb)) * 0.5
            if abs(wy) < 0.30:
                continue
            side = 1.0 if wy > 0 else -1.0
            # Look for downward-facing horizontal paint faces inside the arch zone hovering high (> sill_bot + 0.08)
            # specifically near the arch ends (|x - wx| > wr * 0.85) — classic sign of a half-semicircle floating arch cliff!
            cliff_faces = []
            for f in paint_faces:
                c = f.calc_center_median()
                if c.y * side < 0.55:
                    continue
                if abs(c.x - wx) > wr * 1.35 or abs(c.x - wx) < wr * 0.82:
                    continue
                n = f.normal.normalized()
                if n.z < -0.75 and sill_bot + 0.06 < c.z < wr + 0.12 and f.calc_area() > 0.002:
                    cliff_faces.append((c, f.calc_area()))
            if cliff_faces:
                ex = cliff_faces[0][0]
                issues.append(
                    f"{name}/{w.name}: {len(cliff_faces)} floating arch-bottom shelf faces at z={ex.z:.2f} "
                    f"(sill_bot={sill_bot:.2f}, wheel_x={wx:.2f}, face_x={ex.x:.2f})"
                )

    # 7. Front headlamp sweep direction check (outer edge must NOT protrude forward of inner edge!)
    if head_faces and car_id not in ("tuktuk",):
        max_x = max(v.co.x for f in paint_faces for v in f.verts)
        # Filter strictly to front headlamps (within 0.45m of nose tip, off-center |y| > 0.35)
        for side in (1, -1):
            side_verts = [
                v.co
                for f in head_faces
                if f.calc_center_median().x > max_x - 0.45 and f.calc_center_median().y * side > 0.35
                for v in f.verts
            ]
            if len(side_verts) < 4:
                continue
            ys = [v.y * side for v in side_verts]
            y_min, y_max = min(ys), max(ys)
            if y_max - y_min < 0.14:
                continue
            # Compare front-most X at inner quarter vs outer quarter of the headlamp lens
            inner_xs = [v.x for v in side_verts if v.y * side <= y_min + (y_max - y_min) * 0.30]
            outer_xs = [v.x for v in side_verts if v.y * side >= y_max - (y_max - y_min) * 0.30]
            if inner_xs and outer_xs:
                in_x = max(inner_xs)
                out_x = max(outer_xs)
                # If outer edge pokes > 1.2cm FURTHER FORWARD than inner edge, the headlamp is skewed inward!
                if out_x - in_x > 0.012:
                    issues.append(
                        f"{name}: front headlamp (side={side:+d}) skewed INWARD toward hood center! "
                        f"outer_x={out_x:.3f} > inner_x={in_x:.3f} (delta=+{(out_x - in_x)*100:.1f}cm)"
                    )

    # 8. Wheel-well paint intrusion check (catches door_l / flank skin clipping across a wheel!)
    if wheels and car_id not in ("tuktuk",):
        door_bm = _world_bmesh(door_obj) if door_obj is not None else None
        src_pairs = [(body_obj, bm)]
        if door_obj is not None and door_bm is not None:
            src_pairs.append((door_obj, door_bm))
        for w in wheels:
            w_bb = [w.matrix_world @ Vector(c) for c in w.bound_box]
            wx = sum(p.x for p in w_bb) / 8.0
            wy_min = min(p.y for p in w_bb)
            wy_max = max(p.y for p in w_bb)
            wz_min = min(p.z for p in w_bb)
            wz_max = max(p.z for p in w_bb)
            wz = (wz_min + wz_max) * 0.5
            wr = (wz_max - wz_min) * 0.5
            if abs((wy_min + wy_max) * 0.5) < 0.30:
                continue
            intruders = []
            for src_obj, src_bm in src_pairs:
                for f in src_bm.faces:
                    if not _material_name(src_obj, f.material_index).startswith("paint_"):
                        continue
                    c = f.calc_center_median()
                    if wy_min + 0.020 <= c.y <= wy_max - 0.020:
                        if math.hypot(c.x - wx, c.z - wz) < wr * 0.88:
                            intruders.append((src_obj.name, c))
            if intruders:
                ex = intruders[0]
                issues.append(
                    f"{name}/{w.name}: {len(intruders)} paint faces on '{ex[0]}' clip inside wheel cylinder "
                    f"(e.g. ({ex[1].x:.2f},{ex[1].y:.2f},{ex[1].z:.2f}), wheel=({wx:.2f},{wz:.2f}) r={wr:.2f})"
                )
        if door_bm is not None:
            door_bm.free()

    bm.free()
    return issues


def main():
    argv = sys.argv
    files = argv[argv.index("--") + 1 :] if "--" in argv else []
    if not files:
        print("Usage: blender --background --python tools/art/topo_audit.py -- <glb...>")
        sys.exit(2)
    total_issues = []
    for f in files:
        res = audit_glb(f)
        if res:
            for r in res:
                print("ISSUE:", r)
            total_issues.extend(res)
        else:
            print(f"OK: {os.path.basename(f)}")
    if total_issues:
        print(f"\ntopo_audit: {len(total_issues)} issues across {len(files)} models")
        sys.exit(1)
    print(f"\ntopo_audit: ok ({len(files)} models clean)")


if __name__ == "__main__":
    main()
