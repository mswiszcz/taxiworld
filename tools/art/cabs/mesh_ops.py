"""Shared BMesh, material slot assignment, visibility culling, decimation, and contour extrusion utilities."""

import math
import os
import sys

import bmesh
import bpy
from mathutils import Vector
from mathutils.bvhtree import BVHTree

_ART_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
if _ART_DIR not in sys.path:
    sys.path.insert(0, _ART_DIR)

from car_parts import ensure_kit_materials  # noqa: E402
from common import Builder, box, chamfer, lettering, material, place  # noqa: E402
from pack_traffic import Atlas, TWIN_GAP, face_uv, pack_source, rgb  # noqa: E402

from cabs.specs import (  # noqa: E402
    CAB_SLOTS,
    CHROME_MAX_DELTA,
    CHROME_MIN,
    DARK_TRIM_MAX,
    CabSpec,
)

_ATLAS: Atlas | None = None


def shared_atlas():
    global _ATLAS
    if _ATLAS is None:
        textures = os.path.join(pack_source(), "Textures")
        _ATLAS = Atlas(
            os.path.join(textures, "T_SimpligonUniverse_03_A.png"),
            os.path.join(textures, "T_SimpligonUniverse_03_Emissive.png"),
        )
    return _ATLAS


def cab_materials(spec: CabSpec):
    mats = {
        "paint": material(f"paint_{spec.paint}", spec.paint, 0.35, 0.1),
        "trim": material("trim", "#2D2F36", 0.52),
        "chrome": material("chrome", "#E3E7EC", 0.2, 0.85),
        "glass": material("glass", "#1F3346", 0.1, 0.0, alpha=0.55),
        "interior": material("interior", "#2B2D33", 0.9),
        "tyre": material("tyre", "#1B1C20", 0.95),
        "rim": material("rim", "#B8BFC7", 0.32, 0.65),
        "light_head": material("light_head", "#FFF6D8", 0.3, emission="#FFF0C0", strength=1.5),
        "light_brake": material("light_brake", "#C0101A", 0.4, emission="#FF2A2A", strength=0.35),
        "light_reverse": material("light_reverse", "#F4F1E6", 0.3),
        "light_indicator": material("light_indicator", "#FF9A1A", 0.4),
        "sign": material(f"sign_{spec.sign_color}", spec.sign_color, 0.4, emission=spec.sign_color, strength=0.6),
        "sign_text": material("sign_text", "#1B1B1F", 0.6),
        "plate": material("plate", "#F4F1E6", 0.5),
        "crate": material("crate", "#2F6FD0", 0.7),
        "bottle": material("bottle", "#F7F7F2", 0.3),
        "wafer": material("wafer", "#C98B4B", 0.9),
        "scoop": material("scoop", "#FFF3E0", 0.7),
        "flake": material("flake", "#5A3A22", 0.8),
        "canvas": material("canvas", "#353A42", 0.90),
        "cream": material("cream", "#FFF6E3", 0.42),
        "crate_red": material("crate_red", "#D63A32", 0.7),
        "gold_trim": material("gold_trim", "#CFC3A4", 0.28, 0.72),
        "accent_cyan": material("accent_cyan", "#30D8FF", 0.25, emission="#30D8FF", strength=0.75),
    }
    return ensure_kit_materials(mats)


def extrude_contour(points_2d, depth, center=(0.0, 0.0, 0.0), axis="Y", bevel=0.0):
    """Build a solid extruded bmesh from a closed 2D orthographic contour (e.g. traced silhouette)."""
    bm = bmesh.new()
    h = depth / 2.0

    def pt3(u, v, d):
        if axis == "Y":
            return (u, d, v)
        if axis == "X":
            return (d, u, v)
        return (u, v, d)

    front = [bm.verts.new(pt3(u, v, h)) for u, v in points_2d]
    back = [bm.verts.new(pt3(u, v, -h)) for u, v in points_2d]
    bm.faces.new(front)
    bm.faces.new(list(reversed(back)))
    n = len(points_2d)
    for i in range(n):
        j = (i + 1) % n
        bm.faces.new([back[i], back[j], front[j], front[i]])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    if bevel > 0.0:
        bm = chamfer(bm, bevel)
    if center != (0.0, 0.0, 0.0):
        bmesh.ops.translate(bm, vec=Vector(center), verts=list(bm.verts))
    return bm


def _frustum(bottom, top, z0, z1):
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
    return chamfer(bm, 0.018)


def _append_bm(dst_bm, src_bm, slot_name, slot_names):
    if slot_name not in slot_names:
        slot_names.append(slot_name)
    idx = slot_names.index(slot_name)
    uv = dst_bm.loops.layers.uv.active
    vmap = {v: dst_bm.verts.new(v.co) for v in src_bm.verts}
    for f in src_bm.faces:
        try:
            nf = dst_bm.faces.new([vmap[v] for v in f.verts])
        except ValueError:
            continue
        nf.material_index = idx
        if uv:
            for lp in nf.loops:
                lp[uv].uv = (0.0, 0.0)
    src_bm.free()


def _detect_paint_swatch(bm, glass_layer, atlas):
    """Largest non-dark, non-emissive swatch by area (handles chromatic AND silver/white pack FBXs cleanly)."""
    uv = bm.loops.layers.uv.active
    areas = {}
    for f in bm.faces:
        if f[glass_layer]:
            continue
        centre = face_uv(f, uv)
        if max(atlas.emission(centre)) > 80:
            continue
        key = atlas.colour(centre)
        if max(rgb(key)) < DARK_TRIM_MAX:
            continue
        areas[key] = areas.get(key, 0.0) + f.calc_area()
    return max(areas, key=areas.get) if areas else None


def _strip_roof_taxi_sign(bm, roof_cutoff=1.49):
    bad = [
        f
        for f in bm.faces
        if any(v.co.z > roof_cutoff for v in f.verts)
        and abs(f.calc_center_median().x) < 0.8
        and abs(f.calc_center_median().y) < 0.5
    ]
    if bad:
        bmesh.ops.delete(bm, geom=bad, context="FACES")


def _strip_interior_twin_glass(bm, glass_layer):
    bm.normal_update()
    glass_faces = [f for f in bm.faces if f[glass_layer]]
    if not glass_faces:
        return
    g_bm = bmesh.new()
    vmap = {v: g_bm.verts.new(v.co) for f in glass_faces for v in f.verts}
    for f in glass_faces:
        try:
            g_bm.faces.new([vmap[v] for v in f.verts])
        except ValueError:
            pass
    tree = BVHTree.FromBMesh(g_bm)
    g_bm.free()
    drop = []
    for f in glass_faces:
        c = f.calc_center_median()
        hit = tree.ray_cast(c + f.normal * 0.002, f.normal, TWIN_GAP)
        if hit[0] is not None:
            drop.append(f)
    if drop:
        bmesh.ops.delete(bm, geom=drop, context="FACES")


def _stretch_limo_bmesh(bm, glass_layer, cut_x, half_shift, tilt_z=0.0):
    """Split a cab cleanly behind the front doors along a tilted/vertical cut plane and bridge the bay."""
    plane_co = Vector((cut_x, 0.0, 1.0))
    plane_no = Vector((1.0, 0.0, -tilt_z)).normalized()
    bmesh.ops.bisect_plane(
        bm,
        geom=list(bm.verts) + list(bm.edges) + list(bm.faces),
        plane_co=plane_co,
        plane_no=plane_no,
    )
    uv = bm.loops.layers.uv.active
    cut_verts = [v for v in bm.verts if abs((v.co - plane_co).dot(plane_no)) < 1e-4]
    neg_faces = [f for f in bm.faces if (f.calc_center_median() - plane_co).dot(plane_no) < 0.0]
    cut_dup = {v: bm.verts.new(v.co) for v in cut_verts}
    for f in list(neg_faces):
        if any(v in cut_dup for v in f.verts):
            mat_i = f.material_index
            gl = f[glass_layer]
            uvs = [lp[uv].uv.copy() for lp in f.loops]
            new_vs = [cut_dup.get(v, v) for v in f.verts]
            bm.faces.remove(f)
            nf = bm.faces.new(new_vs)
            nf.material_index = mat_i
            nf[glass_layer] = gl
            for lp, u in zip(nf.loops, uvs):
                lp[uv].uv = u
    for v in bm.verts:
        if v in cut_dup.values():
            v.co.x -= half_shift
        elif v in cut_dup:
            v.co.x += half_shift
        elif (v.co - plane_co).dot(plane_no) >= 0.0:
            v.co.x += half_shift
        else:
            v.co.x -= half_shift

    for e in list(bm.edges):
        v0, v1 = e.verts
        if v0 in cut_dup and v1 in cut_dup:
            n0, n1 = cut_dup[v0], cut_dup[v1]
            pos_faces = [lf for lf in e.link_faces if (lf.calc_center_median() - plane_co).dot(plane_no) > 0.0]
            if not pos_faces:
                continue
            ref = pos_faces[0]
            try:
                bf = bm.faces.new([v0, v1, n1, n0])
            except ValueError:
                continue
            bf.material_index = ref.material_index
            bf[glass_layer] = ref[glass_layer]
            ref_uv = face_uv(ref, uv)
            for lp in bf.loops:
                lp[uv].uv = ref_uv
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)


def _merge_fbx_meshes(meshes, is_limo=False, stretch=0.0, stretch_cut_x=-0.18, stretch_tilt_z=0.0, strip_fbx_sign=False):
    bm = bmesh.new()
    uv = bm.loops.layers.uv.new("UVMap")
    glass = bm.faces.layers.int.new("glass")
    for mesh, allow_glass in meshes:
        part = bmesh.new()
        part.from_mesh(mesh)
        src_uv = part.loops.layers.uv.active
        gslots = {i for i, m in enumerate(mesh.materials) if m and "Glass" in m.name} if allow_glass else set()
        made = {v: bm.verts.new(v.co) for v in part.verts}
        for f in part.faces:
            try:
                nf = bm.faces.new([made[v] for v in f.verts])
            except ValueError:
                continue
            nf[glass] = 1 if f.material_index in gslots else 0
            for lp, slp in zip(nf.loops, f.loops):
                lp[uv].uv = slp[src_uv].uv if src_uv else (0.0, 0.0)
        part.free()
    bmesh.ops.remove_doubles(bm, verts=list(bm.verts), dist=1e-5)
    if strip_fbx_sign:
        _strip_roof_taxi_sign(bm)
    if is_limo and stretch > 0:
        _stretch_limo_bmesh(bm, glass, cut_x=stretch_cut_x, half_shift=stretch / 2, tilt_z=stretch_tilt_z)
    _strip_interior_twin_glass(bm, glass)
    return bm, glass


def _assign_slots(bm, glass_layer, atlas, paint_swatch, cabin_bounds):
    uv = bm.loops.layers.uv.active
    slot_names = list(CAB_SLOTS[:9])
    cx_min, cx_max, cy_half, cz_min, cz_max = cabin_bounds
    mid_x = (cx_min + cx_max) / 2
    for f in bm.faces:
        centre = face_uv(f, uv)
        k = atlas.colour(centre)
        emit = atlas.emission(centre)
        c = f.calc_center_median()
        if f[glass_layer]:
            slot = "glass"
        elif max(emit) > 80:
            r, g, b = emit
            if c.x > mid_x and min(r, g, b) > 160:
                slot = "light_head"
            elif c.x <= mid_x and r > 150 and g < 95 and b < 95:
                slot = "light_brake"
            elif c.x <= mid_x and min(r, g, b) > 160:
                slot = "light_reverse"
            elif r > 170 and g > 80 and b < 90:
                slot = "light_indicator"
            else:
                slot = "light_head" if c.x > mid_x else "light_brake"
        elif paint_swatch is not None and k == paint_swatch:
            slot = "paint"
        else:
            r, g, b = rgb(k)
            inside_cabin = cx_min <= c.x <= cx_max and abs(c.y) <= cy_half and cz_min <= c.z <= cz_max
            if inside_cabin:
                slot = "interior"
            elif min(r, g, b) >= CHROME_MIN and (max(r, g, b) - min(r, g, b)) < CHROME_MAX_DELTA:
                slot = "chrome"
            else:
                slot = "trim"
        f.material_index = slot_names.index(slot)
    return slot_names


def _triangulate_clean(bm):
    """Symmetric BEAUTY triangulation so artist quads split without crumpled diagonal facets."""
    ngons = [f for f in bm.faces if len(f.verts) > 3]
    if ngons:
        bmesh.ops.triangulate(bm, faces=ngons, quad_method="BEAUTY", ngon_method="BEAUTY")


def _build_bvh_from_parts(bm, wheels, closed_doors, glass_layer, include_glass):
    scene = bmesh.new()
    vmap = {}
    for f in bm.faces:
        if not include_glass and f[glass_layer]:
            continue
        vs = []
        for v in f.verts:
            nv = vmap.get(v)
            if nv is None:
                nv = scene.verts.new(v.co)
                vmap[v] = nv
            vs.append(nv)
        try:
            scene.faces.new(vs)
        except ValueError:
            pass
    for mesh, matrices in wheels + closed_doors:
        for mat in matrices:
            part = bmesh.new()
            part.from_mesh(mesh)
            part.transform(mat)
            pmap = {v: scene.verts.new(v.co) for v in part.verts}
            for f in part.faces:
                try:
                    scene.faces.new([pmap[v] for v in f.verts])
                except ValueError:
                    pass
            part.free()
    tree = BVHTree.FromBMesh(scene)
    scene.free()
    return tree


def _face_seen_in_tree(tree, f, normal, dirs):
    c = f.calc_center_median()
    pts = [c] + [c.lerp(v.co, 0.9) for v in f.verts]
    facing = [d for d in dirs if d.dot(normal) > 0.03]
    for pt in pts:
        origin = pt + normal * 0.003
        for d in facing:
            if tree.ray_cast(origin, d, 45.0)[0] is None:
                return True
    return False


def _cull_body_cavities(bm, glass_layer, slot_names, wheels, closed_doors, cabin_bounds, wheel_radius, name):
    """Separate Exterior (Zone A) + Visible Cabin (Zone B) using closed-door BVHs; delete buried cavities (Zone C).
    Never cull or flip exterior paint, glass, lamp, or chrome faces."""
    bm.normal_update()
    protected_slots = {
        slot_names.index(s)
        for s in ("paint", "glass", "light_head", "light_brake", "light_reverse", "light_indicator", "chrome")
        if s in slot_names
    }
    tree_opaque = _build_bvh_from_parts(bm, wheels, closed_doors, glass_layer, include_glass=True)
    tree_open = _build_bvh_from_parts(bm, wheels, closed_doors, glass_layer, include_glass=False)
    golden = math.pi * (3 - math.sqrt(5))
    dirs = [
        Vector(
            (
                math.sqrt(1 - (1 - 2 * (i + 0.5) / 64) ** 2) * math.cos(golden * i),
                math.sqrt(1 - (1 - 2 * (i + 0.5) / 64) ** 2) * math.sin(golden * i),
                1 - 2 * (i + 0.5) / 64,
            )
        )
        for i in range(64)
    ]
    up_dirs = [d for d in dirs if d.z > 0.06]
    cx0, cx1, cy_half, cz0, cz1 = cabin_bounds

    drop = []
    cabin_faces = set()
    flipped = 0
    for f in bm.faces:
        if f[glass_layer] or f.material_index in protected_slots:
            continue
        c = f.calc_center_median()
        n = f.normal
        in_cabin = cx0 - 0.15 <= c.x <= cx1 + 0.15 and abs(c.y) <= cy_half and cz0 - 0.15 <= c.z <= cz1 + 0.15
        if in_cabin and n.z > 0.20:
            cabin_faces.add(f)
            continue
        if not in_cabin and n.z < -0.48 and c.z < wheel_radius * 0.72 and abs(c.y) < cy_half * 1.15:
            drop.append(f)
            continue
        if _face_seen_in_tree(tree_opaque, f, n, dirs):
            continue
        back = -n
        twin = tree_opaque.ray_cast(c + back * 1e-4, back, TWIN_GAP)[0] is not None
        if not twin and _face_seen_in_tree(tree_opaque, f, back, dirs):
            f.normal_flip()
            flipped += 1
            continue
        if in_cabin:
            if _face_seen_in_tree(tree_open, f, n, up_dirs) or (
                not twin and _face_seen_in_tree(tree_open, f, back, up_dirs)
            ):
                cabin_faces.add(f)
                continue
        drop.append(f)
    if drop:
        bmesh.ops.delete(bm, geom=drop, context="FACES")
    print(f"{name}: culled {len(drop)} hidden faces, kept {len(cabin_faces)} cabin faces, turned {flipped}")
    return cabin_faces


def _add_cabin_floor_seal(bm, slot_names, cabin_bounds, fender_hw, wheel_radius, spec: CabSpec):
    """Add an opaque inset dark interior floor pan + inward walls (~16 tris) so the street never peeks through windows."""
    cx0, cx1, cy_half, cz0, cz1 = cabin_bounds
    fx0 = cx0 - 0.04
    fx1 = cx1 + 0.04
    if fx1 - fx0 < 0.45:
        mid = (cx0 + cx1) / 2
        fx0, fx1 = mid - 0.25, mid + 0.25
    low_body = min(
        (v.co.z for v in bm.verts if fx0 <= v.co.x <= fx1 and abs(v.co.y) < fender_hw * 0.85 and v.co.z > 0.14),
        default=max(0.24, wheel_radius * 0.65),
    )
    floor_z = max(low_body + 0.06, min(max(0.32, wheel_radius * 0.82), cz0 + 0.10))
    tub_hw = min(cy_half * 0.96, fender_hw - (0.08 if spec.trike else 0.10))
    min_sill_hw = min(
        (
            abs(v.co.y)
            for v in bm.verts
            if fx0 <= v.co.x <= fx1 and floor_z - 0.04 <= v.co.z <= floor_z + 0.28 and abs(v.co.y) > fender_hw * 0.65
        ),
        default=tub_hw + 0.04,
    )
    tub_hw = max(0.32, min(tub_hw, min_sill_hw - 0.025))
    wall_top = min(cz0 + (0.28 if (spec.open_top or spec.trike) else 0.38), cz1 - 0.08)
    top_z = max(floor_z + 0.12, wall_top)

    tub = bmesh.new()
    b0 = [tub.verts.new(p) for p in ((fx0, -tub_hw, floor_z), (fx1, -tub_hw, floor_z), (fx1, tub_hw, floor_z), (fx0, tub_hw, floor_z))]
    t0 = [tub.verts.new(p) for p in ((fx0, -tub_hw, top_z), (fx1, -tub_hw, top_z), (fx1, tub_hw, top_z), (fx0, tub_hw, top_z))]
    tub.faces.new(b0)
    for i in range(4):
        j = (i + 1) % 4
        tub.faces.new([b0[j], b0[i], t0[i], t0[j]])
    _append_bm(bm, tub, "interior", slot_names)


def _ensure_closed_glass_header(bm, glass_idx, seat_x):
    g_verts = list({v for f in bm.faces if f.material_index == glass_idx for v in f.verts})
    if not g_verts:
        return
    ahead = [v for v in g_verts if v.co.x > seat_x + 0.1]
    behind = [v for v in g_verts if v.co.x <= seat_x + 0.1]
    if not ahead or not behind:
        return
    top_ahead = max(v.co.z for v in ahead)
    top_behind = max(v.co.z for v in behind)
    if top_ahead >= top_behind - 0.04:
        return
    raise_z = (top_behind - 0.01) - top_ahead
    for v in ahead:
        if v.co.z > top_ahead - 0.16:
            v.co.z += raise_z


def _decimate_mesh_obj(obj, target_tris, lock_vert_indices=None, lock_borders=True):
    obj.data.validate(verbose=False)
    tris = sum(len(p.vertices) - 2 for p in obj.data.polygons)
    if tris <= target_tris:
        return
    faces, slots = {}, {}
    for p in obj.data.polygons:
        for key in p.edge_keys:
            faces[key] = faces.get(key, 0) + 1
        if lock_borders:
            for i in p.vertices:
                slots.setdefault(i, set()).add(p.material_index)
    rims = {i for key, count in faces.items() if count == 1 for i in key} if lock_borders else set()
    borders = {i for i, used in slots.items() if len(used) > 1} if lock_borders else set()
    locked = rims | borders | (set(lock_vert_indices) if lock_vert_indices else set())
    vg = obj.vertex_groups.new(name="keep")
    vg.add(sorted(locked), 1.0, "REPLACE")
    mod = obj.modifiers.new("collapse", "DECIMATE")
    mod.decimate_type = "COLLAPSE"
    mod.ratio = max(0.08, target_tris / tris * 0.99)
    mod.use_collapse_triangulate = True
    mod.vertex_group = vg.name
    mod.invert_vertex_group = True
    reduced = bpy.data.meshes.new_from_object(obj.evaluated_get(bpy.context.evaluated_depsgraph_get()))
    obj.modifiers.clear()
    old, obj.data = obj.data, reduced
    bpy.data.meshes.remove(old)
    reduced.name = obj.name
    reduced.validate(verbose=False)


def _decimate_interior_subset(bm, interior_faces, mats, slot_names, target_tris):
    """Collapse dense curved seats & dash inside Zone B down to target_tris without touching exterior shell."""
    valid_int = [f for f in interior_faces if f.is_valid]
    cur_tris = sum(len(f.verts) - 2 for f in valid_int)
    if cur_tris <= target_tris or not valid_int:
        return
    sub = bmesh.new()
    uv_src = bm.loops.layers.uv.active
    uv_dst = sub.loops.layers.uv.new("UVMap")
    vmap = {v: sub.verts.new(v.co) for f in valid_int for v in f.verts}
    for f in valid_int:
        try:
            nf = sub.faces.new([vmap[v] for v in f.verts])
        except ValueError:
            continue
        nf.material_index = f.material_index
        if uv_src:
            for lp, slp in zip(nf.loops, f.loops):
                lp[uv_dst].uv = slp[uv_src].uv
    bmesh.ops.delete(bm, geom=[f for f in interior_faces if f.is_valid], context="FACES")

    sub_mesh = bpy.data.meshes.new("_tmp_cab_int")
    sub.to_mesh(sub_mesh)
    sub.free()
    for s in slot_names:
        sub_mesh.materials.append(mats[s])
    sub_obj = bpy.data.objects.new("_tmp_cab_int", sub_mesh)
    bpy.context.scene.collection.objects.link(sub_obj)
    _decimate_mesh_obj(sub_obj, target_tris)

    dec_bm = bmesh.new()
    dec_bm.from_mesh(sub_obj.data)
    bpy.data.objects.remove(sub_obj)
    for m in list(bpy.data.meshes):
        if m.name.startswith("_tmp_cab_int"):
            bpy.data.meshes.remove(m)
    uv_in = dec_bm.loops.layers.uv.active
    uv_out = bm.loops.layers.uv.active or bm.loops.layers.uv.new("UVMap")
    back_map = {v: bm.verts.new(v.co) for v in dec_bm.verts}
    for f in dec_bm.faces:
        try:
            nf = bm.faces.new([back_map[v] for v in f.verts])
        except ValueError:
            continue
        nf.material_index = f.material_index
        if uv_in:
            for lp, slp in zip(nf.loops, f.loops):
                lp[uv_out].uv = slp[uv_in].uv
    dec_bm.free()
    bmesh.ops.remove_doubles(bm, verts=list(bm.verts), dist=1e-5)


def _decimate_excess_trim_only(bm, mats, slot_names, target_tris, name, fender_hw):
    """If exterior+interior still exceeds body_target, simplify ONLY interior & trim vertices.
    Every vertex touching paint, glass, light_*, chrome, side mirrors, or glass-adjacent trim stays locked."""
    tris = sum(len(f.verts) - 2 for f in bm.faces)
    if tris <= target_tris:
        return
    g_idx = slot_names.index("glass") if "glass" in slot_names else -1
    trim_idx = slot_names.index("trim") if "trim" in slot_names else -1
    g_zs = [v.co.z for f in bm.faces if f.material_index == g_idx for v in f.verts] if g_idx >= 0 else []
    belt_lock_z = max(0.80, min(1.30, min(g_zs) - 0.04)) if g_zs else 0.90
    dec_slots = {slot_names.index(s) for s in ("trim", "interior") if s in slot_names}

    raw_x_min = min(v.co.x for v in bm.verts)
    raw_x_max = max(v.co.x for v in bm.verts)
    raw_y_min = min(v.co.y for v in bm.verts)
    raw_y_max = max(v.co.y for v in bm.verts)
    raw_z_min = min(v.co.z for v in bm.verts)
    raw_z_max = max(v.co.z for v in bm.verts)
    lamp_slots = [slot_names.index("light_head")] if "light_head" in slot_names else []
    frame_bverts = {v for f in bm.faces if f.material_index == g_idx for v in f.verts} if g_idx >= 0 else set()
    if trim_idx >= 0:
        verts_all = list(bm.verts)
        v_map = {v: idx for idx, v in enumerate(verts_all)}
        if frame_bverts:
            glass_polys = [[v_map[v] for v in f.verts] for f in bm.faces if f.material_index == g_idx]
            glass_bvh = BVHTree.FromPolygons([v.co for v in verts_all], glass_polys)
            trim_hi = [f for f in bm.faces if f.material_index == trim_idx and f.calc_center_median().z > belt_lock_z]
            near = set()
            for f in trim_hi:
                for v in f.verts:
                    if v not in near and (glass_bvh.find_nearest(v.co)[3] or 99.0) < 0.038:
                        near.add(v)
            frame_bverts |= near
            frame_bverts |= {v for f in trim_hi if any(fv in frame_bverts for fv in f.verts) for v in f.verts}
        if lamp_slots and name not in ("hatch", "pickup"):
            lamp_polys = [[v_map[v] for v in f.verts] for f in bm.faces if f.material_index in lamp_slots]
            if lamp_polys:
                lamp_bvh = BVHTree.FromPolygons([v.co for v in verts_all], lamp_polys)
                for f in bm.faces:
                    if f.material_index == trim_idx:
                        for v in f.verts:
                            if v not in frame_bverts and (lamp_bvh.find_nearest(v.co)[3] or 99.0) < 0.035:
                                frame_bverts.add(v)
        frame_bverts |= {v for v in bm.verts if abs(v.co.y) > fender_hw + 0.04 and v.co.z > 1.0}
        if name == "hatch":
            frame_bverts |= {
                v
                for v in bm.verts
                if v.co.x > raw_x_max - 0.26 and 0.62 < v.co.z < 1.00 and abs(v.co.y) > 0.40
            }
        if name == "pickup":
            frame_bverts |= {
                v for v in bm.verts if abs(v.co.y) < 0.45 and v.co.x > raw_x_max - 0.22 and v.co.z < 0.82
            }

    trim_edges = [
        e
        for e in bm.edges
        if e.verts[0] not in frame_bverts
        and e.verts[1] not in frame_bverts
        and all(f.material_index in dec_slots for f in e.link_faces)
    ]
    trim_verts = [
        v
        for v in bm.verts
        if v not in frame_bverts and all(f.material_index in dec_slots for f in v.link_faces)
    ]
    if trim_edges and trim_verts:
        bmesh.ops.dissolve_limit(
            bm,
            angle_limit=math.radians(12.0),
            verts=trim_verts,
            edges=trim_edges,
            delimit={"MATERIAL", "UV"},
        )
        _triangulate_clean(bm)
    tris_after_merge = sum(len(f.verts) - 2 for f in bm.faces)
    if tris_after_merge <= target_tris:
        print(f"{name}: trim planar merge {tris} → {tris_after_merge} tris (target={target_tris})")
        return

    protected_slots = {
        slot_names.index(s)
        for s in ("paint", "glass", "light_head", "light_brake", "light_reverse", "light_indicator", "chrome")
        if s in slot_names
    }
    mesh = bpy.data.meshes.new("_tmp_body_trim")
    bm.to_mesh(mesh)
    if "glass" in mesh.attributes:
        mesh.attributes.remove(mesh.attributes["glass"])
    for s in slot_names:
        mesh.materials.append(mats[s])
    edge_counts = {}
    for p in mesh.polygons:
        for k in p.edge_keys:
            edge_counts[k] = edge_counts.get(k, 0) + 1
    upper_boundaries = {i for k, cnt in edge_counts.items() if cnt == 1 for i in k if mesh.vertices[i].co.z > 0.65}
    raw_mx_max = max(v.co.x for v in mesh.vertices)
    frame_verts = {i for p in mesh.polygons if p.material_index == g_idx for i in p.vertices} if g_idx >= 0 else set()
    if trim_idx >= 0:
        if frame_verts:
            glass_polys = [list(p.vertices) for p in mesh.polygons if p.material_index == g_idx]
            glass_bvh = BVHTree.FromPolygons([v.co for v in mesh.vertices], glass_polys)
            trim_hi = [p for p in mesh.polygons if p.material_index == trim_idx and p.center.z > belt_lock_z]
            near = set()
            for p in trim_hi:
                for i in p.vertices:
                    if i not in near and (glass_bvh.find_nearest(mesh.vertices[i].co)[3] or 99.0) < 0.038:
                        near.add(i)
            frame_verts |= near
            frame_verts |= {i for p in trim_hi if any(vi in frame_verts for vi in p.vertices) for i in p.vertices}
        if lamp_slots and name not in ("hatch", "pickup"):
            lamp_polys = [list(p.vertices) for p in mesh.polygons if p.material_index in lamp_slots]
            if lamp_polys:
                lamp_bvh = BVHTree.FromPolygons([v.co for v in mesh.vertices], lamp_polys)
                for p in mesh.polygons:
                    if p.material_index == trim_idx:
                        for i in p.vertices:
                            if i not in frame_verts and (lamp_bvh.find_nearest(mesh.vertices[i].co)[3] or 99.0) < 0.035:
                                frame_verts.add(i)
        frame_verts |= {i for i, v in enumerate(mesh.vertices) if abs(v.co.y) > fender_hw + 0.04 and v.co.z > 1.0}
        if name == "hatch":
            frame_verts |= {
                i
                for i, v in enumerate(mesh.vertices)
                if v.co.x > raw_mx_max - 0.26 and 0.62 < v.co.z < 1.00 and abs(v.co.y) > 0.40
            }
        if name == "pickup":
            frame_verts |= {
                i
                for i, v in enumerate(mesh.vertices)
                if abs(v.co.y) < 0.45 and v.co.x > raw_mx_max - 0.22 and v.co.z < 0.82
            }
    locked_verts = (
        {i for p in mesh.polygons if p.material_index in protected_slots for i in p.vertices}
        | upper_boundaries
        | frame_verts
    )
    obj = bpy.data.objects.new("_tmp_body_trim", mesh)
    bpy.context.scene.collection.objects.link(obj)
    _decimate_mesh_obj(obj, target_tris, locked_verts, lock_borders=False)
    out_tris = sum(len(p.vertices) - 2 for p in obj.data.polygons)
    print(f"{name}: trim-only collapse {tris} → {out_tris} tris (target={target_tris})")

    bm.clear()
    bm.from_mesh(obj.data)
    for v in bm.verts:
        v.co.x = min(max(v.co.x, raw_x_min), raw_x_max)
        v.co.y = min(max(v.co.y, raw_y_min), raw_y_max)
        v.co.z = min(max(v.co.z, raw_z_min), raw_z_max)
    if not bm.loops.layers.uv.active:
        bm.loops.layers.uv.new("UVMap")
    rem = obj.data
    bpy.data.objects.remove(obj)
    bpy.data.meshes.remove(rem)


def _add_taxi_sign(bm, slot_names, x, roof_z, sign_scale=1.0):
    w = 0.28 * sign_scale
    l_half = 0.14 * sign_scale
    top_l = 0.11 * sign_scale
    top_w = 0.23 * sign_scale
    _append_bm(bm, box((0.22 * sign_scale, 0.44 * sign_scale, 0.045), (x, 0, roof_z + 0.015)), "trim", slot_names)
    z0, z1 = roof_z + 0.035, roof_z + 0.035 + 0.29 * sign_scale
    _append_bm(bm, place(_frustum((l_half, w), (top_l, top_w), z0, z1), (x, 0, 0)), "sign", slot_names)
    lean = Vector((top_l - l_half, 0, z1 - z0)).normalized()
    b_text = Builder()
    dummy = material("_tmp_text", "#1B1B1F")
    for facing in (1, -1):
        up = Vector((facing * lean.x, 0, lean.z))
        normal = Vector((facing * lean.z, 0, -lean.x))
        centre = Vector((x + facing * (l_half + top_l) / 2, 0, (z0 + z1) / 2)) + normal * 0.004
        lettering("TAXI", centre, (0, facing, 0), up, 0.115 * sign_scale, b_text, dummy)
    _append_bm(bm, b_text.bm, "sign_text", slot_names)
    bpy.data.materials.remove(dummy)


def _strip_fbx_exhausts(bm, slot_names, spec: CabSpec):
    """Remove baked FBX rear exhaust pipes so only swappable exhaust_0..3 kit parts appear."""
    keep_slots = {slot_names.index(s) for s in ("trim", "chrome") if s in slot_names}
    if not keep_slots:
        return
    x_min = min(v.co.x for v in bm.verts)
    to_delete = []
    visited = set()
    for f in bm.faces:
        if f in visited or f.material_index not in keep_slots:
            continue
        comp = []
        stack = [f]
        visited.add(f)
        while stack:
            cur = stack.pop()
            comp.append(cur)
            for e in cur.edges:
                for nf in e.link_faces:
                    if nf not in visited:
                        visited.add(nf)
                        stack.append(nf)
        if not (12 <= len(comp) <= 60) or not all(cf.material_index in keep_slots for cf in comp):
            continue
        cxs = [v.co.x for cf in comp for v in cf.verts]
        cys = [v.co.y for cf in comp for v in cf.verts]
        czs = [v.co.z for cf in comp for v in cf.verts]
        if (
            min(cxs) < x_min + 0.45
            and max(czs) < 0.56
            and (max(cys) - min(cys)) < 0.22
            and (max(czs) - min(czs)) < 0.22
            and abs((min(cys) + max(cys)) / 2) > 0.35
        ):
            to_delete.extend(comp)

    if spec.stem == "SM_Vehicle_Land_Muscle_01":
        barrel_faces = [
            f
            for f in bm.faces
            if f.material_index in keep_slots
            and f.calc_center_median().x < x_min + 0.28
            and 0.505 < abs(f.calc_center_median().y) < 0.648
            and 0.350 < f.calc_center_median().z < 0.480
        ]
        to_delete.extend(barrel_faces)
    if to_delete:
        bmesh.ops.delete(bm, geom=list(set(to_delete)), context="FACES_ONLY")
    if spec.stem == "SM_Vehicle_Land_Muscle_01":
        _append_bm(bm, box((0.02, 1.44, 0.14), (x_min + 0.24, 0.0, 0.415)), "trim", slot_names)
    elif spec.stem == "SM_Vehicle_Land_Sports":
        _append_bm(bm, box((0.03, 1.10, 0.20), (x_min + 0.22, 0.0, 0.36)), "trim", slot_names)
        for side in (1, -1):
            # Solid watertight swept prism tucking inside the rear bumper corners to fill exhaust pockets
            z_bot, z_top = 0.270, 0.455
            rear_xy = [
                (x_min + 0.08, side * 0.44),
                (x_min + 0.16, side * 0.64),
                (x_min + 0.25, side * 0.82),
            ]
            front_xy = [(px + 0.22, py) for px, py in rear_xy]
            # Order closed 2D loop counter-clockwise cleanly
            poly_xy = (rear_xy + list(reversed(front_xy))) if side > 0 else (front_xy + list(reversed(rear_xy)))
            p_bm = extrude_contour(poly_xy, z_top - z_bot, center=(0.0, 0.0, (z_bot + z_top) / 2), axis="Z")
            _append_bm(bm, p_bm, "trim", slot_names)


def _ensure_reverse_lamps(bm, slot_names):
    """Assign lower/innermost rear-corner brake-lamp faces cleanly to `light_reverse` (never roof CHMSL)."""
    rev_idx = slot_names.index("light_reverse")
    brake_idx = slot_names.index("light_brake")
    if any(f.material_index == rev_idx for f in bm.faces):
        return
    bm.normal_update()
    brakes = [
        f
        for f in bm.faces
        if f.material_index == brake_idx and abs(f.calc_center_median().y) > 0.25 and f.calc_center_median().z < 1.65
    ]
    for side in (1, -1):
        side_brakes = [f for f in brakes if (f.calc_center_median().y > 0) == (side > 0)]
        if len(side_brakes) > 1:
            side_brakes.sort(
                key=lambda f: (
                    0 if f.normal.x < -0.45 else 1,
                    f.calc_center_median().z,
                    abs(f.calc_center_median().y),
                )
            )
            side_brakes[0].material_index = rev_idx
        elif len(side_brakes) == 1:
            src = side_brakes[0]
            src.normal_update()
            c = src.calc_center_median()
            n = src.normal.normalized()
            pts = [v.co.copy() for v in src.verts]
            half_pts = [c.lerp(p, 0.45) + n * 0.003 for p in pts]
            try:
                nf = bm.faces.new([bm.verts.new(p) for p in half_pts])
                nf.material_index = rev_idx
                uv = bm.loops.layers.uv.active
                if uv:
                    for lp in nf.loops:
                        lp[uv].uv = (0.0, 0.0)
            except ValueError:
                pass
