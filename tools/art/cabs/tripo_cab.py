"""Tripo3D multi-part GLB intake and Taxiworld detailing-rig builder for player cabs.

Converts a multi-part Tripo3D GLB (e.g. tools/art/source/tripo/cabbie.glb) into a full
Taxiworld player cab assembly (+X forward, +Y left, +Z up, ground at z=0) with:
  - Semantic material splitting (paint, glass, chrome, trim, lights, sign) & zero embedded textures
  - Watertight solidified outer shell with real cutout windows, recessed translucent glass & doorway
  - Curved Tripo-surface hinged door_l, hollow cabin interior, seats, dashboard & RHD steering wheel
  - Exact wheel-arch anchors so Taxiworld's 7 swappable rims, tyres, calipers, body kits & UV1 work
"""

import math
import os
import sys

import bmesh
import bpy
from mathutils import Matrix, Vector
from mathutils.bvhtree import BVHTree

_ART_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
if _ART_DIR not in sys.path:
    sys.path.insert(0, _ART_DIR)

from common import box, cylinder  # noqa: E402

from cabs.mesh_ops import _add_taxi_sign, _append_bm, _triangulate_clean  # noqa: E402
from cabs.specs import CAB_SLOTS, CabSpec  # noqa: E402
from cabs.toy_builder import _pillar_box  # noqa: E402

TRIPO_SOURCE_DIR = os.path.join(_ART_DIR, "source", "tripo")

TRIPO_CAB_CONFIGS: dict[str, dict] = {
    "cabbie": {
        "file": "cabbie.glb",
        "scale": 4.05,
        "door_x0": -0.76,
        "door_x1": -0.10,
        "door_z0": 0.42,
        "door_z1": 1.68,
        "seat_x": 0.12,
        "seat_z": 0.57,
        "sw_x": 0.53,
        "sw_z": 1.05,
        "sign_scale": 0.84,
        "handle_z": 1.09,
    },
}


def tripo_source_path(name: str) -> str | None:
    cfg = TRIPO_CAB_CONFIGS.get(name)
    if not cfg:
        return None
    path = os.path.join(TRIPO_SOURCE_DIR, cfg["file"])
    return path if os.path.isfile(path) else None


def _get_obj_texture(obj):
    """Return (pixels_list, width, height) for an imported Tripo mesh's base-color image."""
    if not obj.data.materials:
        return None, 0, 0
    mat = obj.data.materials[0]
    if not mat or not mat.use_nodes or not mat.node_tree:
        return None, 0, 0
    for node in mat.node_tree.nodes:
        if node.type == "TEX_IMAGE" and node.image and node.image.size[0] > 0:
            img = node.image
            return list(img.pixels[:]), img.size[0], img.size[1]
    return None, 0, 0


def _sample_face_rgb(face, uv_layer, pixels, w: int, h: int) -> tuple[float, float, float]:
    if not pixels or uv_layer is None:
        return (0.5, 0.5, 0.5)
    uvs = [lp[uv_layer].uv for lp in face.loops]
    cu = sum(u.x for u in uvs) / len(uvs)
    cv = sum(u.y for u in uvs) / len(uvs)
    pts = [(cu, cv)] + [(cu * 0.40 + u.x * 0.60, cv * 0.40 + u.y * 0.60) for u in uvs]
    rs = gs = bs = 0.0
    for u, v in pts:
        px = max(0, min(w - 1, int((u % 1.0) * w)))
        py = max(0, min(h - 1, int((v % 1.0) * h)))
        idx = (py * w + px) * 4
        rs += pixels[idx]
        gs += pixels[idx + 1]
        bs += pixels[idx + 2]
    n = len(pts)
    return (rs / n, gs / n, bs / n)


def _split_islands(bm: bmesh.types.BMesh) -> list[list[bmesh.types.BMFace]]:
    bm.faces.ensure_lookup_table()
    visited = set()
    islands = []
    for f in bm.faces:
        if f.index in visited:
            continue
        stack = [f]
        visited.add(f.index)
        isl = []
        while stack:
            cur = stack.pop()
            isl.append(cur)
            for e in cur.edges:
                for nf in e.link_faces:
                    if nf.index not in visited:
                        visited.add(nf.index)
                        stack.append(nf)
        islands.append(isl)
    return islands


def _signed_volume(faces: list[bmesh.types.BMFace]) -> float:
    vol = 0.0
    for f in faces:
        vs = [v.co for v in f.verts]
        if len(vs) < 3:
            continue
        v0 = vs[0]
        for i in range(1, len(vs) - 1):
            vol += v0.dot(vs[i].cross(vs[i + 1])) / 6.0
    return vol


def _enforce_outward_islands(bm: bmesh.types.BMesh, drop_tiny_volume: bool = True) -> None:
    """Ensure every closed connected island has positive outward signed volume and drop flat debris."""
    drop = []
    for isl in _split_islands(bm):
        edges = {e for f in isl for e in f.edges}
        if all(len(e.link_faces) == 2 for e in edges):
            vol = _signed_volume(isl)
            if drop_tiny_volume and abs(vol) < 1e-6 and len(isl) <= 12:
                drop.extend(isl)
            elif vol < -1e-7:
                for f in isl:
                    f.normal_flip()
    if drop:
        bmesh.ops.delete(bm, geom=drop, context="FACES")
    loose = [v for v in bm.verts if not v.link_faces]
    if loose:
        bmesh.ops.delete(bm, geom=loose, context="VERTS")


def _clean_watertight(bm: bmesh.types.BMesh, weld_dist: float = 0.002) -> None:
    """Weld UV-seam splits, drop internal non-manifold fin faces, fill open loops, fix outward winding."""
    bmesh.ops.remove_doubles(bm, verts=list(bm.verts), dist=weld_dist)
    bmesh.ops.dissolve_degenerate(bm, dist=0.001, edges=list(bm.edges))
    bm.edges.ensure_lookup_table()
    bm.faces.ensure_lookup_table()

    # Remove tiny/internal faces causing >2-face non-manifold edges
    for _ in range(6):
        nm_edges = [e for e in bm.edges if len(e.link_faces) > 2]
        if not nm_edges:
            break
        drop = set()
        for e in nm_edges:
            faces_sorted = sorted(e.link_faces, key=lambda f: f.calc_area())
            for f in faces_sorted[: len(faces_sorted) - 2]:
                drop.add(f)
        if not drop:
            break
        bmesh.ops.delete(bm, geom=list(drop), context="FACES")
        bm.edges.ensure_lookup_table()

    # Fill open boundary holes (e.g. back attachment faces on Tripo parts)
    for _ in range(4):
        open_edges = [e for e in bm.edges if len(e.link_faces) == 1]
        if not open_edges:
            break
        bmesh.ops.holes_fill(bm, edges=open_edges, sides=0)
        bm.edges.ensure_lookup_table()

    # Drop any degenerate or loose geometry
    degen = [f for f in bm.faces if f.calc_area() < 1e-6]
    if degen:
        bmesh.ops.delete(bm, geom=degen, context="FACES")
    loose_v = [v for v in bm.verts if not v.link_faces]
    if loose_v:
        bmesh.ops.delete(bm, geom=loose_v, context="VERTS")

    _triangulate_clean(bm)
    bmesh.ops.recalc_face_normals(bm, faces=list(bm.faces))
    _enforce_outward_islands(bm)


def _prune_degenerate_and_slivers(bm: bmesh.types.BMesh) -> None:
    """Remove zero-area triangles and collapse sub-millimeter degenerate edges cleanly."""
    bmesh.ops.dissolve_degenerate(bm, dist=0.002, edges=list(bm.edges))
    degen = [f for f in bm.faces if f.calc_area() < 1e-6]
    if degen:
        bmesh.ops.delete(bm, geom=degen, context="FACES")
    loose = [v for v in bm.verts if not v.link_faces]
    if loose:
        bmesh.ops.delete(bm, geom=loose, context="VERTS")
    _triangulate_clean(bm)


def _solidify_with_slots(
    src_bm: bmesh.types.BMesh,
    slot_names: list[str],
    thickness: float,
    inner_slot: str,
    rim_slot: str,
    inward_shift: float = 0.0,
) -> bmesh.types.BMesh:
    """Solidify an open shell strictly inward into a watertight manifold preserving outer face slots."""
    if inner_slot not in slot_names:
        slot_names.append(inner_slot)
    if rim_slot not in slot_names:
        slot_names.append(rim_slot)
    inner_idx = slot_names.index(inner_slot)
    rim_idx = slot_names.index(rim_slot)

    work = src_bm.copy()
    bmesh.ops.remove_doubles(work, verts=list(work.verts), dist=0.002)
    bmesh.ops.dissolve_degenerate(work, dist=0.002, edges=list(work.edges))
    work.normal_update()
    if inward_shift != 0.0:
        for v in work.verts:
            if v.link_faces:
                n_avg = sum((f.normal for f in v.link_faces), Vector((0, 0, 0)))
                if n_avg.length > 1e-6:
                    v.co -= n_avg.normalized() * inward_shift
        work.normal_update()

    work.faces.ensure_lookup_table()
    orig_slots = [f.material_index for f in work.faces]
    orig_norms = [f.normal.copy() for f in work.faces]
    bvh = BVHTree.FromBMesh(work)

    tmp_mesh = bpy.data.meshes.new("_tmp_tripo_solid")
    work.to_mesh(tmp_mesh)
    work.free()
    for _ in slot_names:
        tmp_mesh.materials.append(None)

    tmp_obj = bpy.data.objects.new("_tmp_tripo_solid", tmp_mesh)
    bpy.context.scene.collection.objects.link(tmp_obj)
    mod = tmp_obj.modifiers.new("Solidify", "SOLIDIFY")
    mod.thickness = thickness
    mod.offset = -1.0
    mod.use_even_offset = True
    mod.thickness_clamp = 0.75
    mod.use_rim = True
    mod.use_rim_only = False

    depsgraph = bpy.context.evaluated_depsgraph_get()
    eval_obj = tmp_obj.evaluated_get(depsgraph)
    out_bm = bmesh.new()
    out_bm.from_mesh(eval_obj.to_mesh())
    eval_obj.to_mesh_clear()
    bpy.data.objects.remove(tmp_obj, do_unlink=True)
    bpy.data.meshes.remove(tmp_mesh, do_unlink=True)

    _clean_watertight(out_bm, weld_dist=0.001)
    out_bm.normal_update()

    # Classify post-solidify faces cleanly via BVH against the pre-solidify surface
    for f in out_bm.faces:
        c = f.calc_center_median()
        _loc, _n, idx, dist = bvh.find_nearest(c)
        if idx is None:
            f.material_index = inner_idx
            continue
        dot = f.normal.dot(orig_norms[idx])
        if dist < 0.004 and dot > 0.35:
            f.material_index = orig_slots[idx]
        elif dot < -0.25:
            f.material_index = inner_idx
        else:
            f.material_index = rim_idx

    _enforce_outward_islands(out_bm)
    return out_bm


def _simplify_slot_interior(bm: bmesh.types.BMesh, slot_idx: int, angle_deg: float = 18.0) -> None:
    """Dissolve near-coplanar edges strictly inside one material slot while staying 100% manifold."""
    inner_edges = [
        e
        for e in bm.edges
        if len(e.link_faces) == 2 and all(f.material_index == slot_idx for f in e.link_faces)
    ]
    inner_verts = [
        v
        for v in bm.verts
        if v.link_faces and all(f.material_index == slot_idx for f in v.link_faces)
    ]
    if inner_edges:
        bmesh.ops.dissolve_limit(
            bm,
            angle_limit=math.radians(angle_deg),
            use_dissolve_boundaries=False,
            verts=inner_verts,
            edges=inner_edges,
            delimit={"MATERIAL"},
        )
        _clean_watertight(bm, weld_dist=0.001)


def _build_steering_wheel(mats, sw_loc, root):
    sw_bm = bmesh.new()
    r_ring = 0.150
    segs = 10
    tilt = Matrix.Rotation(-0.42, 3, "Y")
    for i in range(segs):
        a0 = 2 * math.pi * i / segs
        a1 = 2 * math.pi * ((i + 1) % segs) / segs
        p0 = Vector((0.0, math.cos(a0) * r_ring, math.sin(a0) * r_ring))
        p1 = Vector((0.0, math.cos(a1) * r_ring, math.sin(a1) * r_ring))
        _append_bm(sw_bm, _pillar_box(p0, p1, 0.025, 0.025), "trim", ["trim"])
    for ang in (0.0, 2.2, -2.2):
        _append_bm(
            sw_bm,
            _pillar_box(
                Vector((0.0, 0.0, 0.0)),
                Vector((0.0, math.cos(ang) * r_ring, math.sin(ang) * r_ring)),
                0.021,
                0.019,
            ),
            "trim",
            ["trim"],
        )
    _append_bm(sw_bm, cylinder(0.036, 0.042, 8, (0.0, 0.0, 0.0), axis="X"), "trim", ["trim"])
    bmesh.ops.rotate(sw_bm, matrix=tilt, verts=list(sw_bm.verts))
    _triangulate_clean(sw_bm)
    bmesh.ops.recalc_face_normals(sw_bm, faces=list(sw_bm.faces))
    sw_mesh = bpy.data.meshes.new("steering_wheel")
    sw_bm.to_mesh(sw_mesh)
    sw_bm.free()
    sw_mesh.materials.append(mats["trim"])
    for poly in sw_mesh.polygons:
        poly.use_smooth = False
    sw_obj = bpy.data.objects.new("steering_wheel", sw_mesh)
    bpy.context.scene.collection.objects.link(sw_obj)
    sw_obj.location = sw_loc
    sw_obj.parent = root
    return sw_obj


def _build_cabin_interior(bm, slot_names, body_bbox, glass_bounds, seat_pos, sw_loc, door_x0, door_x1):
    """Build crisp watertight cabin floor, dash, console, front buckets, rear bench & bulkhead."""
    x_min, x_max, fender_hw, z_max = body_bbox
    gx_min, gx_max, belt_z, glass_top_z, glass_hw = glass_bounds
    sx, sy, sz = seat_pos

    cab_hw = min(fender_hw - 0.19, max(0.56, glass_hw - 0.06))
    x_front = min(gx_max - 0.04, sw_loc[0] + 0.34)
    x_back = max(gx_min + 0.14, x_min + 0.46)
    floor_z = max(0.38, sz - 0.18)
    cx = (x_back + x_front) * 0.5
    cab_len = max(1.15, x_front - x_back)

    # 1. Floor pan
    _append_bm(bm, box((cab_len, cab_hw * 1.92, 0.05), (cx, 0.0, floor_z)), "interior", slot_names)

    # 2. Inner lower door cards on -Y (right) and ahead/behind left doorway on +Y
    card_top = min(belt_z - 0.05, floor_z + 0.68)
    card_h = max(0.24, card_top - floor_z)
    card_z = (floor_z + card_top) * 0.5
    wall_y = cab_hw * 0.94
    _append_bm(bm, box((cab_len - 0.06, 0.04, card_h), (cx, -wall_y, card_z)), "interior", slot_names)
    if door_x0 > x_back + 0.10:
        _append_bm(
            bm,
            box((door_x0 - x_back - 0.04, 0.04, card_h), ((x_back + door_x0) * 0.5, wall_y, card_z)),
            "interior",
            slot_names,
        )
    if x_front - door_x1 > 0.10:
        _append_bm(
            bm,
            box((x_front - door_x1 - 0.04, 0.04, card_h), ((door_x1 + x_front) * 0.5, wall_y, card_z)),
            "interior",
            slot_names,
        )

    # 3. Dashboard / firewall + gauge hood + center console
    dash_x = min(x_front - 0.12, sw_loc[0] + 0.18)
    dash_top = min(belt_z - 0.04, sw_loc[2] + 0.06)
    _append_bm(
        bm,
        box((0.28, cab_hw * 1.88, max(0.24, dash_top - floor_z)), (dash_x, 0.0, (floor_z + dash_top) * 0.5)),
        "interior",
        slot_names,
    )
    _append_bm(
        bm,
        box((0.14, 0.34, 0.09), (dash_x - 0.04, sy, dash_top + 0.035)),
        "trim",
        slot_names,
    )
    con_x0 = max(x_back + 0.24, sx - 0.26)
    con_x1 = dash_x - 0.12
    con_top = min(dash_top - 0.08, sz + 0.16)
    if con_x1 > con_x0 + 0.12:
        _append_bm(
            bm,
            box(
                (con_x1 - con_x0, 0.18, max(0.12, con_top - floor_z)),
                ((con_x0 + con_x1) * 0.5, 0.0, (floor_z + con_top) * 0.5),
            ),
            "interior",
            slot_names,
        )

    # 4. Front driver & passenger bucket seats
    back_h = min(0.54, max(0.36, belt_z - sz + 0.06))
    for side_y in (sy, -sy):
        _append_bm(bm, box((0.36, 0.36, 0.10), (sx, side_y, sz - 0.05)), "interior", slot_names)
        _append_bm(
            bm,
            box((0.11, 0.35, back_h), (sx - 0.15, side_y, sz + back_h * 0.44), rot=("Y", -0.15)),
            "interior",
            slot_names,
        )
        _append_bm(
            bm,
            box((0.10, 0.19, 0.12), (sx - 0.20, side_y, sz + back_h + 0.04)),
            "trim",
            slot_names,
        )

    # 5. Rear Hackney passenger bench + rear bulkhead seal
    bench_x = min(sx - 0.60, max(x_back + 0.26, -0.92))
    bench_w = cab_hw * 1.72
    _append_bm(bm, box((0.38, bench_w, 0.11), (bench_x, 0.0, sz - 0.05)), "interior", slot_names)
    _append_bm(
        bm,
        box((0.11, bench_w - 0.02, back_h), (bench_x - 0.17, 0.0, sz + back_h * 0.44), rot=("Y", -0.14)),
        "interior",
        slot_names,
    )
    bulk_top = max(floor_z + 0.28, belt_z - 0.03)
    _append_bm(
        bm,
        box((0.08, cab_hw * 1.84, bulk_top - floor_z), (x_back + 0.04, 0.0, (floor_z + bulk_top) * 0.5)),
        "interior",
        slot_names,
    )


def build_tripo_cab(name: str, spec: CabSpec, mats: dict, root: bpy.types.Object):
    """Ingest a multi-part Tripo3D GLB and return the standard build_cab assembly tuple + stock mirrors."""
    cfg = TRIPO_CAB_CONFIGS[name]
    glb_path = tripo_source_path(name)
    if glb_path is None:
        raise FileNotFoundError(f"Missing Tripo source GLB for {name!r} in {TRIPO_SOURCE_DIR}")

    before_objs = set(bpy.data.objects)
    before_meshes = set(bpy.data.meshes)
    before_mats = set(bpy.data.materials)
    before_imgs = set(bpy.data.images)

    bpy.ops.import_scene.gltf(filepath=glb_path)
    bpy.context.view_layer.update()
    imported_objs = [o for o in bpy.data.objects if o not in before_objs]
    mesh_objs = [o for o in imported_objs if o.type == "MESH"]

    rot = Matrix.Rotation(math.radians(90), 4, "Z")
    scale = cfg["scale"]

    raw_info = []
    for o in mesh_objs:
        xform = rot @ o.matrix_world
        pts = [xform @ v.co for v in o.data.vertices]
        xs = [p.x for p in pts]
        ys = [p.y for p in pts]
        zs = [p.z for p in pts]
        raw_info.append(
            {
                "obj": o,
                "xform": xform,
                "x0": min(xs),
                "x1": max(xs),
                "y0": min(ys),
                "y1": max(ys),
                "z0": min(zs),
                "z1": max(zs),
                "cx": (min(xs) + max(xs)) * 0.5,
                "cy": (min(ys) + max(ys)) * 0.5,
                "cz": (min(zs) + max(zs)) * 0.5,
                "sx": max(xs) - min(xs),
                "sy": max(ys) - min(ys),
                "sz": max(zs) - min(zs),
            }
        )

    body_info = max(raw_info, key=lambda d: d["sx"])
    wheel_infos = [
        d
        for d in raw_info
        if d is not body_info
        and d["z0"] < 0.03
        and 0.80 <= (d["sx"] / max(d["sz"], 1e-6)) <= 1.25
        and abs(d["cy"]) > 0.10
    ]
    if len(wheel_infos) != 4:
        raise ValueError(f"{name}: expected 4 Tripo wheels, found {len(wheel_infos)}")

    center_x = body_info["cx"]
    center_y = sum(d["cy"] for d in wheel_infos) / len(wheel_infos)
    ground_z = min(d["z0"] for d in wheel_infos)

    def to_tw_bmesh(info):
        bm = bmesh.new()
        bm.from_mesh(info["obj"].data)
        bmesh.ops.transform(bm, matrix=info["xform"], verts=list(bm.verts))
        bmesh.ops.translate(bm, vec=(-center_x, -center_y, -ground_z), verts=list(bm.verts))
        bmesh.ops.scale(bm, vec=(scale, scale, scale), verts=list(bm.verts))
        return bm

    def scaled_box(d):
        return (
            (d["x0"] - center_x) * scale,
            (d["x1"] - center_x) * scale,
            (d["y0"] - center_y) * scale,
            (d["y1"] - center_y) * scale,
            (d["z0"] - ground_z) * scale,
            (d["z1"] - ground_z) * scale,
        )

    bx0, bx1, by0, by1, bz0, bz1 = scaled_box(body_info)
    fender_hw = max(abs(by0), abs(by1))
    body_bbox = (bx0, bx1, fender_hw, bz1)

    front_ws = [d for d in wheel_infos if (d["cx"] - center_x) > 0]
    rear_ws = [d for d in wheel_infos if (d["cx"] - center_x) <= 0]
    front_axle = sum((d["cx"] - center_x) * scale for d in front_ws) / len(front_ws)
    rear_axle = sum((d["cx"] - center_x) * scale for d in rear_ws) / len(rear_ws)
    wheel_r = sum(((d["sx"] + d["sz"]) * 0.25) * scale for d in wheel_infos) / len(wheel_infos)
    tyre_w = sum(d["sy"] * scale for d in wheel_infos) / len(wheel_infos)
    track = sum(abs(d["cy"] - center_y) * scale for d in wheel_infos) / len(wheel_infos)

    placed_spots = {
        "fl": (Vector((front_axle, track, wheel_r)), wheel_r, tyre_w, None),
        "fr": (Vector((front_axle, -track, wheel_r)), wheel_r, tyre_w, None),
        "rl": (Vector((rear_axle, track, wheel_r)), wheel_r, tyre_w, None),
        "rr": (Vector((rear_axle, -track, wheel_r)), wheel_r, tyre_w, None),
    }

    bumpers = []
    mirrors_parts = []
    headlights = []
    indicators = []
    taillights = []
    sign_parts = []
    front_plate_info = None

    wheel_set = {id(d) for d in wheel_infos}
    for d in raw_info:
        if d is body_info or id(d) in wheel_set:
            continue
        x0, x1, y0, y1, z0, z1 = scaled_box(d)
        cx = (x0 + x1) * 0.5
        cy = (y0 + y1) * 0.5
        cz = (z0 + z1) * 0.5
        sx, sy, sz = x1 - x0, y1 - y0, z1 - z0

        if z0 > bz1 - 0.14 and abs(cy) < 0.25:
            sign_parts.append(d)
        elif cx > bx1 - 0.08 and sx < 0.08 and abs(cy) < 0.20 and cz < 0.70:
            front_plate_info = (cx, cz)
        elif max(abs(y0), abs(y1)) > fender_hw + 0.03 and 0.85 < cz < 1.48:
            mirrors_parts.append(d)
        elif sy > fender_hw * 1.35 and cz < 0.70:
            bumpers.append(d)
        elif cx > front_axle + 0.24 and abs(cy) > 0.34:
            if cz > 0.64:
                headlights.append(d)
            else:
                indicators.append(d)
        elif cx < rear_axle - 0.24 and abs(cy) > 0.34:
            taillights.append(d)

    # --- 1. Main body shell: sample texture per face BEFORE welding ---
    body_raw = to_tw_bmesh(body_info)
    uv_layer = body_raw.loops.layers.uv.active
    pixels, img_w, img_h = _get_obj_texture(body_info["obj"])

    slot_names = list(CAB_SLOTS)
    idx_paint = slot_names.index("paint")
    idx_trim = slot_names.index("trim")
    idx_chrome = slot_names.index("chrome")
    idx_glass = slot_names.index("glass")

    rear_plate_pts = []
    grille_trim_pts = []
    body_raw.normal_update()
    for f in body_raw.faces:
        r, g, b = _sample_face_rgb(f, uv_layer, pixels, img_w, img_h)
        c = f.calc_center_median()
        n = f.normal
        lum = 0.299 * r + 0.587 * g + 0.114 * b
        is_yellow = r > 0.58 and g > 0.40 and (r - b) > 0.18

        if b > r + 0.045 and b > 0.28 and c.z > 1.06:
            f.material_index = idx_glass
        elif c.x > bx1 - 0.18 and abs(c.y) < 0.32 and 0.44 < c.z < 1.12 and not is_yellow:
            if lum > 0.36:
                f.material_index = idx_chrome
            else:
                f.material_index = idx_trim
                if n.x > 0.55:
                    grille_trim_pts.append(c.copy())
        elif c.x < bx0 + 0.16 and abs(c.y) < 0.33 and 0.56 < c.z < 1.04 and not is_yellow:
            if lum > 0.52 and abs(r - b) < 0.15 and 0.58 < c.z < 0.90:
                rear_plate_pts.append(c.copy())
                f.material_index = idx_paint
            elif c.z > 0.85 and lum < 0.35:
                f.material_index = idx_trim
            else:
                f.material_index = idx_paint
        elif n.z < -0.55 and c.z < 0.52:
            f.material_index = idx_trim
        elif (
            lum < 0.22
            and c.z < 0.74
            and abs(c.y) < fender_hw - 0.08
            and (abs(c.x - front_axle) < wheel_r * 1.35 or abs(c.x - rear_axle) < wheel_r * 1.35)
        ):
            f.material_index = idx_trim
        else:
            f.material_index = idx_paint

    _clean_watertight(body_raw, weld_dist=0.002)

    # 1-pass neighbor fill ONLY for rear/side window stray corner triangles (keep front windshield top crisp)
    body_raw.normal_update()
    fill_glass = []
    for f in body_raw.faces:
        if f.material_index == idx_glass:
            continue
        c = f.calc_center_median()
        if c.x > 0.0 or c.z < 1.12 or c.z > bz1 - 0.14:
            continue
        adj_glass = [
            nf
            for e in f.edges
            for nf in e.link_faces
            if nf is not f and nf.material_index == idx_glass and f.normal.dot(nf.normal) > 0.70
        ]
        if len(adj_glass) >= 2:
            fill_glass.append(f)
    for f in fill_glass:
        f.material_index = idx_glass

    g_verts_all = [v.co for f in body_raw.faces if f.material_index == idx_glass for v in f.verts]
    glass_bounds = (
        min(v.x for v in g_verts_all),
        max(v.x for v in g_verts_all),
        min(v.z for v in g_verts_all),
        max(v.z for v in g_verts_all),
        max(abs(v.y) for v in g_verts_all),
    )

    # --- 2. Cleanly bisect +Y left rear passenger doorway on the outer shell ---
    door_x0 = cfg["door_x0"]
    door_x1 = cfg["door_x1"]
    door_z0 = cfg["door_z0"]
    door_z1 = cfg["door_z1"]

    for plane_co, plane_no in (
        ((door_x0, 0.0, 0.0), (1.0, 0.0, 0.0)),
        ((door_x1, 0.0, 0.0), (1.0, 0.0, 0.0)),
        ((0.0, 0.0, door_z0), (0.0, 0.0, 1.0)),
        ((0.0, 0.0, door_z1), (0.0, 0.0, 1.0)),
    ):
        left_faces = [
            f
            for f in body_raw.faces
            if f.calc_center_median().y > 0.40
            and any(v.co.y > 0.38 for v in f.verts)
            and any(door_x0 - 0.50 <= v.co.x <= door_x1 + 0.50 for v in f.verts)
        ]
        geom_set = set(left_faces)
        for f in left_faces:
            geom_set.update(f.edges)
            geom_set.update(f.verts)
        bmesh.ops.bisect_plane(
            body_raw,
            geom=list(geom_set),
            plane_co=plane_co,
            plane_no=plane_no,
            dist=0.002,
        )

    # Collapse sub-6mm micro-sliver cut vertices along the 4 doorway cut planes
    cut_verts = [
        v
        for v in body_raw.verts
        if v.co.y > 0.40
        and (
            abs(v.co.x - door_x0) < 0.008
            or abs(v.co.x - door_x1) < 0.008
            or abs(v.co.z - door_z0) < 0.008
            or abs(v.co.z - door_z1) < 0.008
        )
    ]
    if cut_verts:
        bmesh.ops.remove_doubles(body_raw, verts=cut_verts, dist=0.006)
    _prune_degenerate_and_slivers(body_raw)

    # Partition body_raw faces into: door_paint, door_glass, body_glass, body_shell
    door_paint_bm = bmesh.new()
    door_glass_bm = bmesh.new()
    body_glass_bm = bmesh.new()
    body_shell_bm = bmesh.new()

    def _copy_face(dst, src_f):
        vs = [dst.verts.new(v.co) for v in src_f.verts]
        try:
            nf = dst.faces.new(vs)
            nf.material_index = src_f.material_index
        except ValueError:
            pass

    for f in body_raw.faces:
        c = f.calc_center_median()
        in_door = c.y > 0.46 and door_x0 <= c.x <= door_x1 and door_z0 <= c.z <= door_z1
        if in_door:
            if f.material_index == idx_glass:
                _copy_face(door_glass_bm, f)
            else:
                _copy_face(door_paint_bm, f)
        elif f.material_index == idx_glass:
            _copy_face(body_glass_bm, f)
        else:
            _copy_face(body_shell_bm, f)
    body_raw.free()

    # Solidify all 4 sheets into 100% watertight manifolds
    body_solid = _solidify_with_slots(body_shell_bm, slot_names, 0.036, "interior", "trim")
    body_shell_bm.free()
    _simplify_slot_interior(body_solid, slot_names.index("interior"), angle_deg=24.0)
    _clean_watertight(body_solid, weld_dist=0.001)

    body_glass_solid = _solidify_with_slots(body_glass_bm, slot_names, 0.016, "glass", "glass", inward_shift=0.010)
    body_glass_bm.free()
    _simplify_slot_interior(body_glass_solid, slot_names.index("glass"), angle_deg=8.0)
    # Keep front/side glass top within cabin.ts ROOF_BAND (0.06m) of rear glass top so rear rider seats cleanly
    rear_g_zs = [v.co.z for f in body_glass_solid.faces if f.calc_center_median().x < -1.0 for v in f.verts]
    if rear_g_zs:
        glass_z_cap = max(rear_g_zs) + 0.042
        for v in body_glass_solid.verts:
            if v.co.z > glass_z_cap:
                v.co.z = glass_z_cap
    _clean_watertight(body_glass_solid, weld_dist=0.001)

    door_paint_solid = _solidify_with_slots(door_paint_bm, slot_names, 0.038, "interior", "paint")
    door_paint_bm.free()
    _simplify_slot_interior(door_paint_solid, slot_names.index("interior"), angle_deg=20.0)

    door_glass_solid = _solidify_with_slots(door_glass_bm, slot_names, 0.016, "glass", "glass", inward_shift=0.010)
    door_glass_bm.free()
    _simplify_slot_interior(door_glass_solid, slot_names.index("glass"), angle_deg=8.0)

    final_body = bmesh.new()
    for src in (body_solid, body_glass_solid):
        vmap = {v: final_body.verts.new(v.co) for v in src.verts}
        for f in src.faces:
            try:
                nf = final_body.faces.new([vmap[v] for v in f.verts])
                nf.material_index = f.material_index
            except ValueError:
                pass
        src.free()

    # --- 3. Crisp vertical chrome Hackney radiator grille slats ---
    if grille_trim_pts:
        gx = max(p.x for p in grille_trim_pts) + 0.008
        gy_half = min(0.20, max(abs(p.y) for p in grille_trim_pts) * 0.80)
        gz_lo = min(p.z for p in grille_trim_pts) + 0.03
        gz_hi = max(p.z for p in grille_trim_pts) - 0.03
        slat_h = max(0.24, gz_hi - gz_lo)
        slat_z = (gz_lo + gz_hi) * 0.5
        for k in range(-2, 3):
            sy = k * (gy_half / 2.4)
            _append_bm(final_body, box((0.022, 0.018, slat_h), (gx, sy, slat_z)), "chrome", slot_names)

    # --- 4. Append watertight exterior hardware (bumpers, lights) ---
    for d in bumpers:
        x0, x1, y0, y1, z0, z1 = scaled_box(d)
        cx_b = (x0 + x1) * 0.5
        if cx_b > 0:
            # Build clean watertight sculpted Hackney front bumper matching Tripo's exact bbox + twin overriders
            bh = z1 - z0
            bz = (z0 + z1) * 0.5
            bw = (y1 - y0)
            bar_x0 = x1 - 0.16
            bar_cx = (bar_x0 + x1) * 0.5
            _append_bm(final_body, box((x1 - bar_x0, bw * 0.94, bh * 0.72), (bar_cx, 0.0, bz - bh * 0.06), bevel=0.024), "trim", slot_names)
            # Wraparound corner returns tucking cleanly into front fenders
            ret_len = max(0.22, x1 - x0 - 0.06)
            ret_cx = x1 - ret_len * 0.5 - 0.02
            for side in (1, -1):
                _append_bm(
                    final_body,
                    box((ret_len, 0.14, bh * 0.68), (ret_cx, side * (bw * 0.5 - 0.07), bz - bh * 0.06), bevel=0.020),
                    "trim",
                    slot_names,
                )
            # Twin classic Hackney upright rubber overriders flanking the front plate
            for side in (1, -1):
                _append_bm(
                    final_body,
                    box((0.09, 0.085, bh * 1.05), (x1 - 0.025, side * 0.34, bz + bh * 0.04), bevel=0.014),
                    "trim",
                    slot_names,
                )
        else:
            bm = to_tw_bmesh(d)
            _clean_watertight(bm, weld_dist=0.002)
            _append_bm(final_body, bm, "trim", slot_names)
            bm.free()

    for d in headlights:
        bm = to_tw_bmesh(d)
        _clean_watertight(bm, weld_dist=0.002)
        bm.normal_update()
        max_x = max(v.co.x for v in bm.verts)
        vmap = {v: final_body.verts.new(v.co) for v in bm.verts}
        idx_head = slot_names.index("light_head")
        for f in bm.faces:
            c = f.calc_center_median()
            is_lens = f.normal.x > 0.55 and c.x > max_x - 0.042
            try:
                nf = final_body.faces.new([vmap[v] for v in f.verts])
                nf.material_index = idx_head if is_lens else idx_chrome
            except ValueError:
                pass
        bm.free()

    for d in indicators:
        bm = to_tw_bmesh(d)
        _clean_watertight(bm, weld_dist=0.002)
        _append_bm(final_body, bm, "light_indicator", slot_names)
        bm.free()

    for d in taillights:
        bm = to_tw_bmesh(d)
        _clean_watertight(bm, weld_dist=0.002)
        bm.normal_update()
        z_lo = min(v.co.z for v in bm.verts)
        z_hi = max(v.co.z for v in bm.verts)
        rev_cut = z_lo + (z_hi - z_lo) * 0.22
        vmap = {v: final_body.verts.new(v.co) for v in bm.verts}
        idx_brake = slot_names.index("light_brake")
        idx_rev = slot_names.index("light_reverse")
        for f in bm.faces:
            c = f.calc_center_median()
            is_rev = f.normal.x < -0.45 and c.z < rev_cut
            try:
                nf = final_body.faces.new([vmap[v] for v in f.verts])
                nf.material_index = idx_rev if is_rev else idx_brake
            except ValueError:
                pass
        bm.free()

    # --- 5. Roof TAXI sign with live sign_#FFD23F + 3D "TAXI" lettering ---
    if sign_parts:
        s_xs = [((d["x0"] + d["x1"]) * 0.5 - center_x) * scale for d in sign_parts]
        sign_x = sum(s_xs) / len(s_xs)
        sign_z = min((d["z0"] - ground_z) * scale for d in sign_parts) - 0.020
    else:
        sign_x = 0.15
        sign_z = bz1 - 0.02
    _add_taxi_sign(final_body, slot_names, sign_x, sign_z, cfg["sign_scale"])
    sign_at = (sign_x, sign_z)

    # --- 6. Hollow cabin interior (seats, dash, console, floor, bulkhead) ---
    seat_y = -(fender_hw * 0.36)
    driver_seat_pos = (cfg["seat_x"], seat_y, cfg["seat_z"])
    sw_loc = (cfg["sw_x"], seat_y, cfg["sw_z"])
    _build_cabin_interior(final_body, slot_names, body_bbox, glass_bounds, driver_seat_pos, sw_loc, door_x0, door_x1)

    # Crisp exterior door handle on -Y right side (sits cleanly above checker stripe, below window sill)
    handle_z = cfg["handle_z"]
    _append_bm(final_body, box((0.12, 0.030, 0.026), (door_x0 + 0.14, -(fender_hw - 0.02), handle_z)), "trim", slot_names)

    _prune_degenerate_and_slivers(final_body)
    _enforce_outward_islands(final_body)
    body_mesh = bpy.data.meshes.new("body")
    final_body.to_mesh(body_mesh)
    final_body.free()
    for s in slot_names:
        body_mesh.materials.append(mats[s])
    for poly in body_mesh.polygons:
        poly.use_smooth = False
    body_mesh.validate(verbose=False)
    body_obj = bpy.data.objects.new("body", body_mesh)
    bpy.context.scene.collection.objects.link(body_obj)
    body_obj.parent = root

    # --- 7. Build hinged curved Tripo door_l ---
    door_bm = bmesh.new()
    door_slots = list(slot_names)
    for src in (door_paint_solid, door_glass_solid):
        vmap = {v: door_bm.verts.new(v.co) for v in src.verts}
        for f in src.faces:
            try:
                nf = door_bm.faces.new([vmap[v] for v in f.verts])
                nf.material_index = f.material_index
            except ValueError:
                pass
        src.free()

    door_max_y = max(v.co.y for v in door_bm.verts)
    _append_bm(door_bm, box((0.12, 0.030, 0.026), (door_x0 + 0.14, door_max_y - 0.01, handle_z)), "trim", door_slots)
    hinge_x = door_x1
    hinge_y = door_max_y
    bmesh.ops.translate(door_bm, vec=(-hinge_x, -hinge_y, 0.0), verts=list(door_bm.verts))
    _prune_degenerate_and_slivers(door_bm)
    _enforce_outward_islands(door_bm)

    door_mesh = bpy.data.meshes.new("door_l")
    door_bm.to_mesh(door_mesh)
    door_bm.free()
    for s in door_slots:
        door_mesh.materials.append(mats[s])
    for poly in door_mesh.polygons:
        poly.use_smooth = False
    door_mesh.validate(verbose=False)
    door_obj = bpy.data.objects.new("door_l", door_mesh)
    bpy.context.scene.collection.objects.link(door_obj)
    door_obj.location = (hinge_x, hinge_y, 0.0)
    door_obj.parent = root

    # --- 8. Build sculpted Tripo stock mirrors mesh (for mirrors_0 swap) ---
    mirrors_mesh = None
    if mirrors_parts:
        mbm = bmesh.new()
        mslots = ["trim", "chrome"]
        for d in mirrors_parts:
            sub = to_tw_bmesh(d)
            _clean_watertight(sub, weld_dist=0.002)
            sub.normal_update()
            min_x = min(v.co.x for v in sub.verts)
            vmap = {v: mbm.verts.new(v.co) for v in sub.verts}
            for f in sub.faces:
                c = f.calc_center_median()
                is_mirror_face = f.normal.x < -0.60 and c.x < min_x + 0.04
                try:
                    nf = mbm.faces.new([vmap[v] for v in f.verts])
                    nf.material_index = 1 if is_mirror_face else 0
                except ValueError:
                    pass
            sub.free()
        _prune_degenerate_and_slivers(mbm)
        _enforce_outward_islands(mbm)
        mirrors_mesh = bpy.data.meshes.new("tripo_mirrors_0")
        mbm.to_mesh(mirrors_mesh)
        mbm.free()
        for s in mslots:
            mirrors_mesh.materials.append(mats[s])
        for poly in mirrors_mesh.polygons:
            poly.use_smooth = False
        mirrors_mesh.validate(verbose=False)

    # --- 9. Steering wheel ---
    _build_steering_wheel(mats, sw_loc, root)

    # --- 10. Plate anchor coordinates ---
    fp_z = front_plate_info[1] if front_plate_info else 0.33
    if rear_plate_pts:
        rp_z = sum(p.z for p in rear_plate_pts) / len(rear_plate_pts)
        rp_x = min(p.x for p in rear_plate_pts)
    else:
        rp_z = 0.72
        rp_x = bx0
    plate_pos = (fp_z, rp_z, rp_x)

    # --- 11. Purge ALL imported temporary Tripo objects, meshes, materials & 4K JPEG images ---
    for o in imported_objs:
        if o.name in bpy.data.objects:
            bpy.data.objects.remove(o, do_unlink=True)
    for m in list(bpy.data.meshes):
        if m not in before_meshes and m is not mirrors_mesh and m.users == 0:
            bpy.data.meshes.remove(m, do_unlink=True)
    for mat in list(bpy.data.materials):
        if mat not in before_mats and mat.users == 0:
            bpy.data.materials.remove(mat, do_unlink=True)
    for img in list(bpy.data.images):
        if img not in before_imgs:
            bpy.data.images.remove(img, do_unlink=True)

    return body_obj, door_obj, mirrors_mesh, placed_spots, fender_hw, sign_at, plate_pos, driver_seat_pos
