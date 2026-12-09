"""Build Taxiworld's 10 player cabs from sculpted Poly Pro Universe FBX assets.

Reuses pack_traffic.py's Atlas, FBX importer, wheel detector, and boundary-preserving decimation,
producing GLBs that satisfy all client contracts (door_l, driver_seat, steering_wheel,
glass + interior cabinLayout, 10 body-kit slots, uv0 + uv1 decal space, _ao, fx_* anchors).
"""

import math
import os
import sys
from dataclasses import dataclass

import bmesh
import bpy
from mathutils import Matrix, Vector
from mathutils.bvhtree import BVHTree

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

from car_parts import (
    CarMetrics,
    build_wheels_and_rims,
    ensure_kit_materials,
    exhaust_anchors,
    exhausts as kit_exhausts,
    front_bumpers as kit_front_bumpers,
    hoods as kit_hoods,
    mirrors as kit_mirrors,
    rear_bumpers as kit_rear_bumpers,
    roof_scoops as kit_roof_scoops,
    skirts as kit_skirts,
    spoilers as kit_spoilers,
    unwrap_car,
)
from common import (
    Builder,
    box,
    chamfer,
    cylinder,
    descendants,
    effect_anchors,
    empty,
    lettering,
    material,
    place,
    profile,
    quad,
)
from pack_traffic import (
    Atlas,
    TWIN_GAP,
    face_uv,
    import_car,
    pack_source,
    rgb,
    wheel_spots,
)

BODY_TRIS_TARGET = 3850
CHROME_MIN = 180
CHROME_MAX_DELTA = 32
DARK_TRIM_MAX = 96


@dataclass(frozen=True)
class CabSpec:
    stem: str
    paint: str
    scale: tuple[float, float, float]
    sign_color: str = "#FFD23F"
    door_prefix: str = "_Door_RL"
    electric: bool = False
    open_top: bool = False
    disc_rims: bool = False
    has_stock_spoiler: bool = False
    trike: bool = False
    strip_fbx_sign: bool = False
    stretch: float = 0.0
    stretch_cut_x: float = -0.18
    stretch_tilt_z: float = 0.0
    extra: str | None = None
    body_tris: int = BODY_TRIS_TARGET
    band_z: float = 0.92


CAB_SPECS: dict[str, CabSpec] = {
    "cabbie": CabSpec(
        stem="SM_Vehicle_Land_Sedan_02",
        paint="#FFD22E",
        scale=(1.0, 1.0, 1.0),
        door_prefix="_Door_RL",
        has_stock_spoiler=True,
        body_tris=3680,
        band_z=0.86,
    ),
    "roadster": CabSpec(
        stem="SM_Vehicle_Land_Muscle_01",
        paint="#FFD22E",
        scale=(1.0, 1.0, 1.0),
        door_prefix="_Door_L",
        has_stock_spoiler=True,
        body_tris=3680,
        band_z=0.76,
    ),
    "cruiser": CabSpec(
        stem="SM_Vehicle_Land_Taxi",
        paint="#FFD01A",
        scale=(0.96, 1.02, 1.08),
        door_prefix="_Door_RL",
        has_stock_spoiler=True,
        strip_fbx_sign=True,
        extra="promo_cruiser",
        body_tris=3450,
        band_z=0.86,
    ),
    "hatch": CabSpec(
        stem="SM_Vehicle_Land_SUV",
        paint="#FFD22E",
        scale=(1.02, 1.08, 0.96),
        door_prefix="_Door_RL",
        extra="hatch_interior",
        body_tris=3300,
        band_z=0.88,
    ),
    "float": CabSpec(
        stem="SM_Vehicle_Land_Farm_Truck",
        paint="#F3EAD2",
        scale=(0.94, 0.94, 0.94),
        door_prefix="_Door_L",
        electric=True,
        stretch=0.82,
        stretch_cut_x=-0.310,
        stretch_tilt_z=0.08,
        extra="float_crewcab",
        body_tris=3200,
        band_z=0.88,
    ),
    "tuktuk": CabSpec(
        stem="SM_Vehicle_Land_Airport_PassengerCar",
        paint="#F6C21A",
        scale=(1.0, 1.0, 1.0),
        door_prefix="",
        trike=True,
        extra="tuktuk_canopy",
        body_tris=2400,
        band_z=0.48,
    ),
    "icecream": CabSpec(
        stem="SM_Vehicle_Land_Van",
        paint="#FF9EC4",
        scale=(1.0, 1.0, 1.0),
        door_prefix="_Door_FL_01",
        body_tris=3500,
        band_z=1.06,
    ),
    "ecar": CabSpec(
        stem="SM_Vehicle_Land_Sedan_EV",
        paint="#D5DAE2",
        scale=(1.0, 1.0, 1.0),
        door_prefix="_Door_RL",
        electric=True,
        disc_rims=True,
        band_z=0.73,
    ),
    "cabrio": CabSpec(
        stem="SM_Vehicle_Land_Sports",
        paint="#E63946",
        scale=(1.0, 1.0, 1.0),
        door_prefix="_Door_L",
        open_top=True,
        has_stock_spoiler=True,
        body_tris=3680,
        band_z=0.74,
    ),
    "limo": CabSpec(
        stem="SM_Vehicle_Land_Sedan_02",
        paint="#1E2028",
        scale=(1.0, 1.0, 1.0),
        door_prefix="_Door_RL",
        stretch=1.40,
        stretch_cut_x=-0.18,
        body_tris=3680,
        band_z=0.86,
    ),
    "pickup": CabSpec(
        stem="SM_Vehicle_Land_PickupTruck",
        paint="#2E5FA8",
        scale=(1.0, 1.0, 1.0),
        door_prefix="_Door_RL",
        extra="pickup_rollbar",
        body_tris=3360,
        band_z=1.02,
    ),
}

CAB_SLOTS = (
    "paint",
    "trim",
    "chrome",
    "glass",
    "interior",
    "light_head",
    "light_brake",
    "light_reverse",
    "light_indicator",
    "sign",
    "sign_text",
    "crate",
    "bottle",
    "wafer",
    "scoop",
    "flake",
    "canvas",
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
        "canvas": material("canvas", "#3E4A36", 0.95),
    }
    return ensure_kit_materials(mats)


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

    # Bridge boundary edges across the gap, skipping open bottom interior holes if degenerate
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
        # Keep upward-facing interior floor/seat faces inside the cabin so street is never visible below
        if in_cabin and n.z > 0.20:
            cabin_faces.add(f)
            continue
        # Cull hidden downward-facing underbody slivers well below wheel axles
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
    # Floor pan + 4 inward-facing perimeter walls (10 tris total viewing into cabin) + 1 underside cap (2 tris) = 12 tris
    b0 = [tub.verts.new(p) for p in ((fx0, -tub_hw, floor_z), (fx1, -tub_hw, floor_z), (fx1, tub_hw, floor_z), (fx0, tub_hw, floor_z))]
    t0 = [tub.verts.new(p) for p in ((fx0, -tub_hw, top_z), (fx1, -tub_hw, top_z), (fx1, tub_hw, top_z), (fx0, tub_hw, top_z))]
    # Upward-facing floor quad (blocks downward rays from inside cabin)
    tub.faces.new(b0)
    # Inward-facing wall quads (blocks horizontal/steep rays through side/front/rear windows)
    for i in range(4):
        j = (i + 1) % 4
        tub.faces.new([b0[j], b0[i], t0[i], t0[j]])
    _append_bm(bm, tub, "interior", slot_names)


def _ensure_closed_glass_header(bm, glass_idx, seat_x):
    g_verts = list({v for f in bm.faces if f.material_index == glass_idx for v in f.verts})
    if not g_verts:
        return
    ahead = [v for v in g_verts if v.co.x > seat_x + 0.1]
    if not ahead:
        return
    front_top = max(v.co.z for v in ahead)
    max_z = max(v.co.z for v in g_verts)
    if max_z - front_top > 0.035:
        for v in g_verts:
            if v.co.z > front_top + 0.035:
                v.co.z = front_top + 0.035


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
    """Decimate ONLY the cabin interior subset into a temporary mesh so exterior topology stays 100% untouched."""
    tris = sum(len(f.verts) - 2 for f in interior_faces if f.is_valid)
    if tris <= target_tris:
        return
    sub = bmesh.new()
    vmap = {}
    uv_src = bm.loops.layers.uv.active
    uv_dst = sub.loops.layers.uv.new("UVMap")
    for f in interior_faces:
        if not f.is_valid:
            continue
        vs = []
        for v in f.verts:
            nv = vmap.get(v)
            if nv is None:
                nv = sub.verts.new(v.co)
                vmap[v] = nv
            vs.append(nv)
        try:
            nf = sub.faces.new(vs)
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

    # Lock trim within 3.8cm of glass surfaces (catches unwelded door frames) + 1 hop over upper trim & mirrors
    raw_x_min = min(v.co.x for v in bm.verts)
    raw_x_max = max(v.co.x for v in bm.verts)
    raw_y_min = min(v.co.y for v in bm.verts)
    raw_y_max = max(v.co.y for v in bm.verts)
    raw_z_min = min(v.co.z for v in bm.verts)
    raw_z_max = max(v.co.z for v in bm.verts)
    frame_bverts = {v for f in bm.faces if f.material_index == g_idx for v in f.verts} if g_idx >= 0 else set()
    if trim_idx >= 0:
        if frame_bverts:
            verts_all = list(bm.verts)
            v_map = {v: idx for idx, v in enumerate(verts_all)}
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
        frame_bverts |= {v for v in bm.verts if abs(v.co.y) > fender_hw + 0.04 and v.co.z > 1.0}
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
    raw_mx_min = min(v.co.x for v in mesh.vertices)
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
        frame_verts |= {i for i, v in enumerate(mesh.vertices) if abs(v.co.y) > fender_hw + 0.04 and v.co.z > 1.0}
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


def _boxify_cruiser(bm):
    """Lift and square up Strand Cruiser's hood, fenders, front nose corners, and greenhouse shoulders."""

    def smoothstep(e0, e1, t):
        u = min(max((t - e0) / (e1 - e0), 0.0), 1.0)
        return u * u * (3.0 - 2.0 * u)

    for v in bm.verts:
        front_t = smoothstep(0.90, 2.35, v.co.x)
        upper_f = smoothstep(0.55, 0.92, v.co.z)
        v.co.z += 0.07 * front_t * upper_f
        front_corner = smoothstep(1.55, 2.38, v.co.x) * smoothstep(0.35, 0.88, abs(v.co.y)) * smoothstep(0.32, 0.95, v.co.z)
        v.co.x += 0.16 * front_corner
        if abs(v.co.y) > 0.35:
            sign_y = 1.0 if v.co.y > 0 else -1.0
            shoulder_t = smoothstep(1.00, 1.58, v.co.z) * smoothstep(0.35, 0.72, abs(v.co.y))
            corner_t = smoothstep(1.45, 2.35, abs(v.co.x)) * smoothstep(0.40, 0.80, v.co.z)
            v.co.y += sign_y * (0.065 * shoulder_t + 0.045 * corner_t)


def _boxify_ecar(bm):
    """Square up Shoreditch Volt's droopy hood, fastback rear, pinched corners & sloped tumblehome."""

    def smoothstep(e0, e1, t):
        u = min(max((t - e0) / (e1 - e0), 0.0), 1.0)
        return u * u * (3.0 - 2.0 * u)

    for v in bm.verts:
        front_t = smoothstep(0.95, 2.35, v.co.x)
        upper_f = smoothstep(0.58, 0.90, v.co.z)
        v.co.z += 0.13 * front_t * upper_f
        front_corner = smoothstep(1.65, 2.40, v.co.x) * smoothstep(0.45, 0.90, abs(v.co.y)) * smoothstep(0.38, 0.92, v.co.z)
        v.co.x += 0.07 * front_corner

        rear_t = smoothstep(-1.10, -2.35, v.co.x)
        upper_r = smoothstep(0.68, 1.15, v.co.z)
        v.co.z += 0.08 * rear_t * upper_r
        fastback_t = smoothstep(-0.70, -2.10, v.co.x) * smoothstep(0.85, 1.48, v.co.z)
        v.co.z += 0.11 * fastback_t

        if abs(v.co.y) > 0.35:
            sign_y = 1.0 if v.co.y > 0 else -1.0
            corner_t = smoothstep(1.35, 2.35, abs(v.co.x)) * smoothstep(0.42, 0.80, v.co.z)
            shoulder_t = smoothstep(0.92, 1.48, v.co.z) * smoothstep(0.35, 0.72, abs(v.co.y))
            v.co.y += sign_y * (0.080 * corner_t + 0.095 * shoulder_t)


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
        _append_bm(bm, box((0.03, 1.66, 0.24), (x_min + 0.26, 0.0, 0.34)), "trim", slot_names)


def _unify_float_side_paint(bm, slot_names, body_bbox=None):
    """Promote Dawn Float's secondary mid-side grey panels onto `paint` so liveries span the full side."""
    if "paint" not in slot_names:
        return
    paint_idx = slot_names.index("paint")
    side_slots = {slot_names.index(s) for s in ("trim", "chrome") if s in slot_names}
    if not side_slots:
        return
    x_min = body_bbox[0] if body_bbox else min(v.co.x for v in bm.verts)
    x_max = body_bbox[1] if body_bbox else max(v.co.x for v in bm.verts)
    bm.normal_update()
    for f in bm.faces:
        if f.material_index not in side_slots:
            continue
        c = f.calc_center_median()
        n = f.normal
        min_area = 0.0004 if c.z < 1.06 else 0.005
        if (
            (x_min + 0.16) < c.x < (x_max - 0.16)
            and abs(c.y) > 0.82
            and 0.54 < c.z < 1.24
            and abs(n.y) > 0.55
            and c.y * n.y > 0
            and f.calc_area() > min_area
        ):
            f.material_index = paint_idx


def _seal_front_grille(bm, slot_names, spec: CabSpec):
    """Replace recessed bright/interior faces behind open front grilles with opaque matte black radiator backing."""
    if "tyre" not in slot_names:
        slot_names.append("tyre")
    tyre_idx = slot_names.index("tyre")
    paint_idx = slot_names.index("paint")
    int_idx = slot_names.index("interior")
    trim_idx = slot_names.index("trim") if "trim" in slot_names else -1
    x_max = max(v.co.x for v in bm.verts)
    bm.normal_update()
    if spec.stem == "SM_Vehicle_Land_Sedan_02":
        for f in bm.faces:
            c = f.calc_center_median()
            if (
                f.material_index in (paint_idx, int_idx)
                and (x_max - 0.27) < c.x < (x_max - 0.14)
                and abs(c.y) < 0.46
                and 0.58 < c.z < 0.82
                and f.normal.x > 0.75
            ):
                f.material_index = tyre_idx
        _append_bm(bm, box((0.022, 0.86, 0.19), (x_max - 0.175, 0.0, 0.695)), "tyre", slot_names)
    elif spec.stem == "SM_Vehicle_Land_PickupTruck":
        grille_xs = (
            [
                v.co.x
                for f in bm.faces
                if f.material_index == trim_idx
                and 0.80 < f.calc_center_median().z < 1.18
                and abs(f.calc_center_median().y) < 0.45
                and f.calc_center_median().x > x_max - 0.45
                for v in f.verts
            ]
            if trim_idx >= 0
            else []
        )
        back_x = (min(grille_xs) - 0.06) if grille_xs else (x_max - 0.28)
        _append_bm(bm, box((0.024, 0.94, 0.38), (back_x, 0.0, 0.99)), "tyre", slot_names)


def _add_extras(bm, slot_names, spec: CabSpec, bbox, metrics_hints):
    x_min, x_max, fender_hw, z_max = bbox
    if spec.extra == "float_crewcab":
        # Open 2nd-row crew-cab window apertures cut into stretched cabin walls + handle & bench seat
        bay_x0, bay_x1 = metrics_hints["bay_x0"], metrics_hints["bay_x1"]
        win_cx = (bay_x0 + bay_x1) / 2
        paint_idx = slot_names.index("paint")
        trim_idx = slot_names.index("trim")
        int_idx = slot_names.index("interior")
        glass_idx = slot_names.index("glass")
        uv = bm.loops.layers.uv.active or bm.loops.layers.uv.new("UVMap")
        bm.normal_update()

        def quad_corners(faces):
            vs = list({v for f in faces for v in f.verts})
            vs.sort(key=lambda v: v.co.z)
            bot = sorted(vs[:2], key=lambda v: v.co.x)
            top = sorted(vs[2:], key=lambda v: v.co.x)
            return bot[0], bot[1], top[1], top[0]

        def make_face(verts, slot_idx, want_dir, point_toward=None):
            try:
                nf = bm.faces.new(verts)
            except ValueError:
                return
            nf.material_index = slot_idx
            nf.normal_update()
            if point_toward is not None:
                if nf.normal.dot(point_toward - nf.calc_center_median()) < 0:
                    nf.normal_flip()
            elif nf.normal.dot(want_dir) < 0:
                nf.normal_flip()
            for lp in nf.loops:
                lp[uv].uv = (0.0, 0.0)

        for side in (1, -1):
            bay_faces = [
                f
                for f in bm.faces
                if (
                    abs(f.calc_center_median().x - win_cx) < 0.22
                    and 1.30 < f.calc_center_median().z < 1.68
                    and f.calc_center_median().y * side > 0.55
                    and abs(f.normal.y) > 0.70
                    and (max(v.co.x for v in f.verts) - min(v.co.x for v in f.verts)) > 0.35
                )
            ]
            outer_fs = [f for f in bay_faces if f.material_index == paint_idx and f.normal.y * side > 0]
            inner_fs = [
                f for f in bay_faces if f.material_index in (trim_idx, int_idx) and f.normal.y * side < 0
            ]
            if outer_fs:
                ov = quad_corners(outer_fs)  # bl, br, tr, tl
                ov_co = [v.co.copy() for v in ov]
                if inner_fs:
                    iv = quad_corners(inner_fs)
                    inner_slot = inner_fs[0].material_index
                    iv_co = [v.co.copy() for v in iv]
                else:
                    iv_co = [p - Vector((0.0, side * 0.055, 0.0)) for p in ov_co]
                    iv = [bm.verts.new(p) for p in iv_co]
                    inner_slot = int_idx

                def interp_panel(pts, u, v):
                    bot_p = pts[0].lerp(pts[1], u)
                    top_p = pts[3].lerp(pts[2], u)
                    return bot_p.lerp(top_p, v)

                z_o0, z_o1 = (ov_co[0].z + ov_co[1].z) / 2, (ov_co[2].z + ov_co[3].z) / 2
                z_i0, z_i1 = (iv_co[0].z + iv_co[1].z) / 2, (iv_co[2].z + iv_co[3].z) / 2
                wz0, wz1 = 1.258, 1.665
                u0, u1 = 0.08, 0.92
                vo0 = min(max((wz0 - z_o0) / max(0.05, z_o1 - z_o0), 0.05), 0.35)
                vo1 = min(max((wz1 - z_o0) / max(0.05, z_o1 - z_o0), 0.65), 0.92)
                vi0 = min(max((wz0 - z_i0) / max(0.05, z_i1 - z_i0), 0.05), 0.35)
                vi1 = min(max((wz1 - z_i0) / max(0.05, z_i1 - z_i0), 0.65), 0.95)

                bmesh.ops.delete(bm, geom=outer_fs + inner_fs, context="FACES_ONLY")
                # Also remove any asymmetric stray interior ledge blocking the cut 2nd-row window opening
                stray_ledge = [
                    f
                    for f in bm.faces
                    if f.is_valid
                    and f.material_index == int_idx
                    and abs(f.calc_center_median().x - win_cx) < 0.22
                    and 1.28 < f.calc_center_median().z < 1.65
                    and f.calc_center_median().y * side > 0.62
                    and (max(v.co.x for v in f.verts) - min(v.co.x for v in f.verts)) > 0.35
                ]
                if stray_ledge:
                    bmesh.ops.delete(bm, geom=stray_ledge, context="FACES_ONLY")

                ow = [
                    bm.verts.new(interp_panel(ov_co, u, v))
                    for u, v in ((u0, vo0), (u1, vo0), (u1, vo1), (u0, vo1))
                ]
                iw = [
                    bm.verts.new(interp_panel(iv_co, u, v))
                    for u, v in ((u0, vi0), (u1, vi0), (u1, vi1), (u0, vi1))
                ]
                out_dir = Vector((0.0, side, 0.0))
                in_dir = Vector((0.0, -side, 0.0))
                win_mid = sum((v.co for v in ow + iw), Vector()) / 8.0
                for k in range(4):
                    kn = (k + 1) % 4
                    make_face([ov[k], ov[kn], ow[kn], ow[k]], paint_idx, out_dir)
                    make_face([iv[k], iv[kn], iw[kn], iw[k]], inner_slot, in_dir)
                    make_face([ow[k], ow[kn], iw[kn], iw[k]], trim_idx, out_dir, point_toward=win_mid)

                # Translucent glass pane halfway through the cut door frame
                gv = [bm.verts.new(ow[k].co.lerp(iw[k].co, 0.45)) for k in range(4)]
                make_face(gv, glass_idx, out_dir)

            # Flush rear door handle aligned at exact front door handle height & size
            bvh = BVHTree.FromBMesh(bm)
            hit = bvh.ray_cast((win_cx, side * 2.5, 1.1305), (0.0, -side, 0.0), 3.0)[0]
            y_mid = abs(hit.y) if hit is not None else fender_hw * 0.95
            _append_bm(
                bm,
                box((0.142, 0.024, 0.029), (bay_x0 + 0.14, side * (y_mid + 0.010), 1.1305)),
                "trim",
                slot_names,
            )

        # 2nd-row crew-cab bench cushion & backrest inside the stretched cabin bay
        _append_bm(bm, box((0.36, fender_hw * 1.32, 0.16), (win_cx, 0.0, 0.72), bevel=0.02), "interior", slot_names)
        _append_bm(bm, box((0.12, fender_hw * 1.30, 0.42), (bay_x0 + 0.08, 0.0, 0.98), bevel=0.02), "interior", slot_names)
        # Clear any stray stretched interior beam across the new 2nd-row window opening
        stray_int = [
            f
            for f in bm.faces
            if f.material_index == int_idx
            and -0.36 < f.calc_center_median().x < 0.22
            and 1.26 < f.calc_center_median().z < 1.64
            and abs(f.calc_center_median().y) < fender_hw * 0.88
        ]
        if stray_int:
            bmesh.ops.delete(bm, geom=stray_int, context="FACES_ONLY")
    elif spec.extra == "tuktuk_canopy":
        # Solid sculpted auto-rickshaw canvas canopy roof + 4 pillars + nose cowl fairing
        front_x = x_max
        _append_bm(bm, box((0.72, 0.48, 0.66), (front_x - 0.28, 0, 0.56), bevel=0.08), "paint", slot_names)
        _append_bm(bm, box((0.52, 0.32, 0.24), (front_x - 0.12, 0, 0.34), bevel=0.05), "trim", slot_names)
        _append_bm(bm, cylinder(0.11, 0.08, 10, (front_x + 0.05, 0, 0.72), axis="X"), "chrome", slot_names)
        _append_bm(bm, cylinder(0.085, 0.09, 10, (front_x + 0.06, 0, 0.72), axis="X"), "light_head", slot_names)
        # Canopy roof & tubular frame poles connecting windscreen to rear bench
        canopy_pts = [
            (x_min + 0.04, z_max - 0.14),
            (x_min + 0.14, z_max),
            (front_x - 0.54, z_max),
            (front_x - 0.46, z_max - 0.10),
        ]
        _append_bm(bm, profile(canopy_pts, fender_hw * 0.88, bevel=0.025), "canvas", slot_names)
        pole_top = z_max - 0.04
        for px, py in ((front_x - 0.48, fender_hw * 0.76), (front_x - 0.48, -fender_hw * 0.76)):
            _append_bm(bm, cylinder(0.024, pole_top - 0.85, 6, (px, py, (pole_top + 0.85) / 2)), "trim", slot_names)
        for px, py in ((x_min + 0.36, fender_hw * 0.86), (x_min + 0.36, -fender_hw * 0.86)):
            _append_bm(bm, cylinder(0.024, pole_top - 0.62, 6, (px, py, (pole_top + 0.62) / 2)), "trim", slot_names)
        # Windscreen & upper canvas side rain-curtains ("glass")
        ws = quad([(front_x - 0.25, -0.52, 0.90), (front_x - 0.25, 0.52, 0.90), (front_x - 0.50, 0.50, z_max - 0.06), (front_x - 0.50, -0.50, z_max - 0.06)])
        _append_bm(bm, ws, "glass", slot_names)
        for side in (1, -1):
            curtain = quad([(x_min + 0.22, side * (fender_hw * 0.80), z_max - 0.30), (-0.15, side * (fender_hw * 0.80), z_max - 0.30), (-0.15, side * (fender_hw * 0.78), z_max - 0.06), (x_min + 0.22, side * (fender_hw * 0.78), z_max - 0.06)])
            if side < 0:
                bmesh.ops.reverse_faces(curtain, faces=curtain.faces)
            _append_bm(bm, curtain, "glass", slot_names)
        _append_bm(bm, box((0.55, 0.96, 0.28), (-0.55, 0, 0.54), bevel=0.04), "interior", slot_names)
        _append_bm(bm, box((0.28, 0.88, 0.32), (front_x - 0.45, 0, 0.80), bevel=0.03), "interior", slot_names)
    elif spec.extra == "pickup_rollbar":
        cab_back = metrics_hints["cabin_rear"]
        hw = fender_hw * 0.80
        _append_bm(bm, cylinder(0.045, hw * 2, 8, (cab_back - 0.14, 0, z_max - 0.05), axis="Y"), "chrome", slot_names)
        for side in (1, -1):
            _append_bm(bm, cylinder(0.04, 0.58, 8, (cab_back - 0.14, side * hw, z_max - 0.34)), "chrome", slot_names)
    elif spec.extra == "hatch_interior":
        cx_min = metrics_hints["cx_min"]
        cx_max = metrics_hints["cx_max"]
        sx_pos = metrics_hints["seat_x"]
        sy_pos = metrics_hints["seat_y"]
        sz_pos = metrics_hints["seat_z"]
        floor_x0 = max(x_min + 0.24, cx_min + 0.10)
        floor_x1 = min(cx_max - 0.12, x_max - 0.65)
        _append_bm(
            bm,
            box((max(0.50, floor_x1 - floor_x0), fender_hw * 1.36, 0.06), ((floor_x1 + floor_x0) / 2, 0.0, 0.44)),
            "interior",
            slot_names,
        )
        # Dashboard & center console
        _append_bm(bm, box((0.28, fender_hw * 1.40, 0.28), (cx_max - 0.14, 0.0, 0.98)), "interior", slot_names)
        _append_bm(bm, box((0.14, 0.36, 0.09), (cx_max - 0.16, sy_pos, 1.14)), "trim", slot_names)
        _append_bm(
            bm,
            box((max(0.28, cx_max - sx_pos + 0.16), 0.18, 0.22), ((cx_max + sx_pos) / 2 - 0.05, 0.0, 0.58)),
            "interior",
            slot_names,
        )
        # Front bucket seats
        for sy in (sy_pos, -sy_pos):
            _append_bm(bm, box((0.40, 0.38, 0.12), (sx_pos, sy, sz_pos - 0.06)), "interior", slot_names)
            _append_bm(
                bm,
                box((0.12, 0.36, 0.44), (sx_pos - 0.18, sy, sz_pos + 0.16), rot=("Y", -0.18)),
                "interior",
                slot_names,
            )
            _append_bm(bm, box((0.10, 0.20, 0.14), (sx_pos - 0.22, sy, sz_pos + 0.43)), "trim", slot_names)
        # Rear 2nd-row bench + parcel shelf + dark roof headliner
        rear_x = max(floor_x0 + 0.32, sx_pos - 0.86)
        _append_bm(bm, box((0.40, fender_hw * 1.26, 0.13), (rear_x, 0.0, sz_pos - 0.04)), "interior", slot_names)
        _append_bm(
            bm,
            box((0.13, fender_hw * 1.24, 0.44), (rear_x - 0.18, 0.0, sz_pos + 0.18), rot=("Y", -0.16)),
            "interior",
            slot_names,
        )
        for hy in (-fender_hw * 0.38, fender_hw * 0.38):
            _append_bm(bm, box((0.10, 0.20, 0.14), (rear_x - 0.22, hy, sz_pos + 0.44)), "trim", slot_names)
        cargo_x0 = max(x_min + 0.28, cx_min + 0.14)
        cargo_x1 = rear_x - 0.24
        if cargo_x1 - cargo_x0 > 0.12:
            _append_bm(
                bm,
                box((cargo_x1 - cargo_x0, fender_hw * 1.28, 0.06), ((cargo_x1 + cargo_x0) / 2, 0.0, 0.96)),
                "trim",
                slot_names,
            )
        paint_idx = slot_names.index("paint")
        rxs = [
            v.co.x
            for f in bm.faces
            if f.material_index == paint_idx
            for v in f.verts
            if v.co.z > z_max - 0.09 and abs(v.co.y) < 0.42
        ]
        if rxs:
            hx0 = min(rxs) + 0.18
            hx1 = max(rxs) - 0.18
            if hx1 - hx0 > 0.25:
                _append_bm(
                    bm,
                    box((hx1 - hx0, fender_hw * 0.90, 0.03), ((hx1 + hx0) / 2, 0.0, z_max - 0.08)),
                    "trim",
                    slot_names,
                )
    elif spec.extra == "promo_cruiser":
        if "tyre" not in slot_names:
            slot_names.append("tyre")
        paint_idx = slot_names.index("paint")
        trim_idx = slot_names.index("trim")
        bm.normal_update()
        # Erase Taxi door side plates/trim strips + repaint old front lamps & pockets into clean body shell
        for f in bm.faces:
            c = f.calc_center_median()
            if (
                f.material_index == trim_idx
                and -0.25 < c.x < 1.15
                and 0.50 < c.z < 0.86
                and abs(c.y) > fender_hw * 0.86
                and abs(f.normal.y) > 0.82
            ):
                f.material_index = paint_idx
            elif f.material_index == trim_idx and c.x > x_max - 0.50 and c.z > 0.54:
                f.material_index = paint_idx
        for sname in ("light_head", "light_indicator"):
            if sname in slot_names:
                sidx = slot_names.index(sname)
                for f in bm.faces:
                    if f.material_index == sidx and f.calc_center_median().x > x_max - 0.55:
                        f.material_index = paint_idx
        bvh = BVHTree.FromBMesh(bm)
        hit = bvh.ray_cast((x_max + 0.5, 0.0, 0.75), (-1.0, 0.0, 0.0), 3.0)[0]
        nose_x = hit.x if hit is not None else (x_max - 0.08)
        # Solid body-colored boxy front fascia cowling sealing flush into hood and fenders
        _append_bm(bm, box((0.30, fender_hw * 1.94, 0.44), (nose_x - 0.14, 0.0, 0.72), bevel=0.018), "paint", slot_names)
        # Recessed grille surround, 4 horizontal slats, center bar, and matte-black backing
        _append_bm(bm, box((0.03, 0.76, 0.27), (nose_x + 0.005, 0.0, 0.74)), "tyre", slot_names)
        for gz in (0.59, 0.89):
            _append_bm(bm, box((0.05, 0.86, 0.042), (nose_x + 0.018, 0.0, gz)), "chrome", slot_names)
        for gy in (-0.408, 0.408):
            _append_bm(bm, box((0.05, 0.045, 0.34), (nose_x + 0.018, gy, 0.74)), "chrome", slot_names)
        for sz_bar in (0.64, 0.705, 0.775, 0.84):
            _append_bm(bm, box((0.035, 0.77, 0.018), (nose_x + 0.025, 0.0, sz_bar)), "trim", slot_names)
        _append_bm(bm, box((0.036, 0.028, 0.27), (nose_x + 0.027, 0.0, 0.74)), "trim", slot_names)
        for side in (1, -1):
            _append_bm(bm, box((0.05, 0.44, 0.25), (nose_x - 0.005, side * 0.67, 0.74)), "trim", slot_names)
            _append_bm(bm, box((0.05, 0.30, 0.21), (nose_x + 0.015, side * 0.60, 0.74)), "light_head", slot_names)
            _append_bm(bm, box((0.14, 0.13, 0.21), (nose_x - 0.03, side * 0.82, 0.74)), "light_indicator", slot_names)
        # Chunky chrome bumper embedded into lower valance with dual dark overriders
        _append_bm(
            bm,
            box((0.24, fender_hw * 1.98, 0.15), (nose_x - 0.02, 0.0, 0.41), bevel=0.025),
            "chrome",
            slot_names,
        )
        for side in (1, -1):
            _append_bm(
                bm,
                box((0.11, 0.11, 0.24), (nose_x + 0.07, side * 0.43, 0.45), bevel=0.015),
                "trim",
                slot_names,
            )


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
            # Prefer rear-facing, lowest, innermost face so outer corner taillight wrap stays crisp red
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
            # Bisect a flush lower sub-strip on the existing tail lens quad/tri instead of floating a box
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


def _build_door(spec: CabSpec, parts, shift, scale_vec, atlas, paint_swatch, cabin_bounds, body_bbox):
    door_meshes = []
    if spec.door_prefix:
        for name, m in parts.items():
            if name.startswith(spec.stem + spec.door_prefix) or (spec.door_prefix in name and "_Door_" in name):
                door_meshes.append((m, "_Glass" in name))
    if not door_meshes:
        x0, x1 = -0.82, -0.05
        hw = body_bbox[2]
        hinge = (x1, hw - 0.012, 0.0)
        return None, hinge, None
    bm, glass = _merge_fbx_meshes(door_meshes)
    bmesh.ops.translate(bm, vec=shift, verts=list(bm.verts))
    if spec.stretch > 0 and spec.door_prefix == "_Door_RL":
        # Rear door stays on the rear stretched half; front doors stay forward on the front half
        bmesh.ops.translate(bm, vec=(-spec.stretch / 2, 0, 0), verts=list(bm.verts))
    elif spec.stretch > 0 and spec.door_prefix == "_Door_L":
        bmesh.ops.translate(bm, vec=(spec.stretch / 2, 0, 0), verts=list(bm.verts))
    bmesh.ops.scale(bm, vec=scale_vec, verts=list(bm.verts))
    if spec.stem == "SM_Vehicle_Land_Sedan_EV":
        _boxify_ecar(bm)
    elif spec.extra == "promo_cruiser":
        _boxify_cruiser(bm)
    slot_names = _assign_slots(bm, glass, atlas, paint_swatch, cabin_bounds)
    if spec.stem == "SM_Vehicle_Land_Farm_Truck":
        _unify_float_side_paint(bm, slot_names, body_bbox)
    _triangulate_clean(bm)
    xs = [v.co.x for v in bm.verts]
    ys = [v.co.y for v in bm.verts]
    hinge_x = max(xs)
    hinge_y = max(ys)
    bmesh.ops.translate(bm, vec=(-hinge_x, -hinge_y, 0.0), verts=list(bm.verts))
    return bm, (hinge_x, hinge_y, 0.0), slot_names


def _extract_steering(parts, shift, scale_vec, target_seat_y, stretch=0.0):
    for name, m in parts.items():
        if name.endswith("_SteeringWheel"):
            bm = bmesh.new()
            bm.from_mesh(m)
            bmesh.ops.translate(bm, vec=shift, verts=list(bm.verts))
            if stretch > 0:
                bmesh.ops.translate(bm, vec=(stretch / 2, 0, 0), verts=list(bm.verts))
            bmesh.ops.scale(bm, vec=scale_vec, verts=list(bm.verts))
            xs = [v.co.x for v in bm.verts]
            ys = [v.co.y for v in bm.verts]
            zs = [v.co.z for v in bm.verts]
            cx = (min(xs) + max(xs)) / 2
            cy = (min(ys) + max(ys)) / 2
            cz = (min(zs) + max(zs)) / 2
            bmesh.ops.translate(bm, vec=(-cx, -cy, -cz), verts=list(bm.verts))
            mesh = bpy.data.meshes.new("steering_wheel")
            bm.to_mesh(mesh)
            bm.free()
            return mesh, (cx, target_seat_y, cz)
    return None, (0.3, target_seat_y, 0.95)


def _compute_metrics(spec: CabSpec, body_mesh, spots, fender_hw, sign_at, plate_pos):
    xs = [v.co.x for v in body_mesh.vertices]
    ys = [v.co.y for v in body_mesh.vertices]
    zs = [v.co.z for v in body_mesh.vertices]
    x_min, x_max = min(xs), max(xs)
    z_max = max(zs)
    half_width = max(abs(min(ys)), abs(max(ys)))
    length = x_max - x_min

    fl = spots["fl"][0]
    rl = spots["rl"][0]
    front_axle = fl.x
    rear_axle = rl.x
    wheel_radius = spots["fl"][1]
    tyre_width = min(0.34, max(0.22, spots["fl"][2]))
    actual_track = abs(spots["rr"][0].y) if spec.trike else abs(fl.y)

    bm_bvh = bmesh.new()
    bm_bvh.from_mesh(body_mesh)
    bvh = BVHTree.FromBMesh(bm_bvh)
    bm_bvh.free()

    def ray_z(x, y, z0=z_max + 0.5):
        hit = bvh.ray_cast((x, y, z0), (0.0, 0.0, -1.0), z0 + 1.0)[0]
        return hit.z if hit is not None else None

    def ray_x(x0, dx, z, y=0.0):
        hit = bvh.ray_cast((x0, y, z), (dx, 0.0, 0.0), length + 1.0)[0]
        return hit.x if hit is not None else None

    def ray_y_abs(x, side, z):
        hit = bvh.ray_cast((x, side * (half_width + 0.6), z), (0.0, -side, 0.0), half_width + 1.2)[0]
        return abs(hit.y) if hit is not None else None

    glass_idx = next((i for i, m in enumerate(body_mesh.materials) if m and m.name == "glass"), None)
    glass_xs, glass_zs = [], []
    if glass_idx is not None:
        for p in body_mesh.polygons:
            if p.material_index == glass_idx:
                for vi in p.vertices:
                    co = body_mesh.vertices[vi].co
                    glass_xs.append(co.x)
                    glass_zs.append(co.z)
    cabin_front = max(glass_xs) if glass_xs else front_axle - 0.25
    cabin_rear = min(glass_xs) if glass_xs else rear_axle - 0.1
    roof = max(glass_zs) if glass_zs else z_max
    belt = min(glass_zs) if glass_zs else roof - 0.45

    bottom = min((v.co.z for v in body_mesh.vertices if v.co.z > 0.12 and abs(v.co.x) < length * 0.35), default=0.26)
    screen_run = max(0.25, (cabin_front - front_axle) * 0.55)
    rear_run = max(0.15, (cabin_front - cabin_rear) * 0.18) if not spec.open_top else 0.0

    # Front chin & bumper corner surface anchors (BVH inward raycast at actual tapered front corner)
    f_chin_zs = [v.co.z for v in body_mesh.vertices if v.co.x > front_axle + wheel_radius * 0.55 and abs(v.co.y) < fender_hw * 0.72 and v.co.z > 0.12]
    front_chin_z = max(0.14, min(f_chin_zs) if f_chin_zs else max(0.18, bottom - 0.02))
    fc_hits = [ray_x(x_max + 0.5, -1.0, front_chin_z + dz, y) for dz in (0.04, 0.08) for y in (-0.25, 0.0, 0.25)]
    fc_hits = [h for h in fc_hits if h is not None and h > front_axle]
    front_chin_x = max(fc_hits) if fc_hits else x_max - 0.04
    front_corner_x = front_chin_x - 0.14
    fc_y_hits = [ray_y_abs(front_corner_x + dx, s, front_chin_z + dz) for dx in (-0.04, 0.04) for dz in (0.07, 0.13, 0.19) for s in (1, -1)]
    fc_y_hits = [h for h in fc_y_hits if h is not None and h > fender_hw * 0.35]
    front_corner_hw = (sum(fc_y_hits) / len(fc_y_hits)) if fc_y_hits else fender_hw * 0.86

    # Rear valance & corner surface anchors (BVH inward raycast at actual tapered rear corner)
    r_val_zs = [v.co.z for v in body_mesh.vertices if v.co.x < rear_axle - wheel_radius * 0.55 and abs(v.co.y) < fender_hw * 0.72 and v.co.z > 0.12]
    rear_valance_z = max(0.15, min(r_val_zs) if r_val_zs else max(0.18, bottom - 0.02))
    rv_hits = [ray_x(x_min - 0.5, 1.0, rear_valance_z + dz, y) for dz in (0.04, 0.09) for y in (-0.25, 0.0, 0.25)]
    rv_hits = [h for h in rv_hits if h is not None and h < rear_axle]
    rear_valance_x = min(rv_hits) if rv_hits else x_min + 0.04
    rear_corner_x = rear_valance_x + 0.14
    rc_y_hits = [ray_y_abs(rear_corner_x + dx, s, rear_valance_z + dz) for dx in (-0.04, 0.04) for dz in (0.07, 0.13, 0.19) for s in (1, -1)]
    rc_y_hits = [h for h in rc_y_hits if h is not None and h > fender_hw * 0.35]
    rear_corner_hw = (sum(rc_y_hits) / len(rc_y_hits)) if rc_y_hits else fender_hw * 0.86

    # Rocker sill surface anchors between wheel arches
    sill_verts = [
        v.co
        for v in body_mesh.vertices
        if rear_axle + wheel_radius + 0.08 <= v.co.x <= front_axle - wheel_radius - 0.08 and 0.12 < v.co.z <= bottom + 0.22 and abs(v.co.y) > 0.40
    ]
    sill_z = max(0.14, min((c.z for c in sill_verts), default=bottom))
    sill_hw = max((abs(c.y) for c in sill_verts), default=fender_hw)

    # Exact BVH-measured plates sitting flush against nose/tail without recessed clipping
    fp_z, rp_z, rp_x = plate_pos
    fp_band = [v.co.x for v in body_mesh.vertices if v.co.x > front_axle and abs(v.co.y) < 0.24 and abs(v.co.z - fp_z) < 0.07]
    fp_hit = ray_x(x_max + 0.5, -1.0, fp_z, 0.0)
    front_plate_x = max([x_max - 0.06, *(fp_band or []), *([fp_hit] if fp_hit else [])]) + 0.015

    rp_band = [v.co.x for v in body_mesh.vertices if v.co.x < rear_axle and abs(v.co.y) < 0.24 and abs(v.co.z - rp_z) < 0.07]
    rp_hit = ray_x(x_min - 0.5, 1.0, rp_z, 0.0)
    rp_candidates = [x for x in [rp_x, rp_hit, *(rp_band or [])] if x is not None]
    rear_plate_x = (min(rp_candidates) if rp_candidates else x_min) - 0.012

    # Bonnet center height & exact tangent slope via downward BVH raycasts
    bonnet_start = cabin_front + 0.08
    bonnet_end = x_max - 0.14
    bon_cx = (bonnet_start + bonnet_end) / 2
    bon_span = max(0.32, bonnet_end - bonnet_start)
    z_mid = ray_z(bon_cx, 0.0, z_max + 0.5)
    z_back = ray_z(bon_cx - bon_span * 0.20, 0.0, z_max + 0.5)
    z_front = ray_z(bon_cx + bon_span * 0.20, 0.0, z_max + 0.5)
    hood_zs = [v.co.z for v in body_mesh.vertices if v.co.x > cabin_front + 0.12 and abs(v.co.y) < fender_hw * 0.55 and v.co.z > wheel_radius * 1.35]
    hood = z_mid if z_mid is not None else (max(hood_zs) if hood_zs else belt - 0.12)
    if z_back is not None and z_front is not None:
        bonnet_slope = max(0.0, min(0.35, math.atan2(z_back - z_front, bon_span * 0.40)))
    else:
        bonnet_slope = math.atan2(max(0.02, belt - hood), max(0.35, bonnet_end - bonnet_start))

    # Trunk deck & spoiler stanchion surface heights
    rear_trunk_zs = [v.co.z for v in body_mesh.vertices if x_min + 0.08 <= v.co.x <= x_min + 0.48 and abs(v.co.y) < fender_hw * 0.6 and v.co.z > wheel_radius * 1.4]
    deck = max(rear_trunk_zs) if rear_trunk_zs else belt
    if spec.stem == "SM_Vehicle_Land_Hatchback":
        tail_edge = (x_min + 0.48, roof + 0.04)
    elif spec.stem == "SM_Vehicle_Land_SUV":
        tail_edge = (x_min + 0.22, roof + 0.02)
    elif spec.stem == "SM_Vehicle_Land_Van":
        tail_edge = (x_min + 0.14, roof + 0.02)
    else:
        tx = x_min + 0.22
        td_hits = [ray_z(tx, y, roof + 0.3) for y in (-fender_hw * 0.46, 0.0, fender_hw * 0.46)]
        td_hits = [h for h in td_hits if h is not None and h > wheel_radius * 1.2]
        tail_edge = (tx, max(td_hits) if td_hits else deck)
    post_hits = [ray_z(tail_edge[0], y, tail_edge[1] + 0.3) for y in (-fender_hw * 0.48, fender_hw * 0.48)]
    post_hits = [h for h in post_hits if h is not None and h > wheel_radius]
    spoiler_post_z = min(post_hits) if post_hits else tail_edge[1]

    # Exact roof scoop mount height & slope matching car_parts.roof_scoops x calculation
    sign_x_val = sign_at[0] if sign_at else (cabin_front + cabin_rear) / 2
    ahead = cabin_front - screen_run - 0.12
    scoop_x = min(ahead, max(sign_x_val + 0.36, (ahead + sign_x_val) / 2))
    rs_mid = ray_z(scoop_x, 0.0, z_max + 0.5)
    rs_f = ray_z(scoop_x + 0.14, 0.0, z_max + 0.5)
    rs_b = ray_z(scoop_x - 0.14, 0.0, z_max + 0.5)
    roof_scoop_z = rs_mid if rs_mid is not None else (sign_at[1] if sign_at else roof)
    roof_scoop_slope = math.atan2(rs_b - rs_f, 0.28) if (rs_f is not None and rs_b is not None) else 0.0

    # Mirror mount door/pillar surface Y via inward raycasts
    mx, mz = cabin_front - 0.10, belt + 0.04
    m_hits = [ray_y_abs(mx + dx, s, mz + dz) for dx in (-0.06, 0.0, 0.06) for dz in (-0.04, 0.0) for s in (1, -1)]
    m_hits = [h for h in m_hits if h is not None and h > fender_hw * 0.45]
    mirror_mount_y = (sum(m_hits) / len(m_hits)) if m_hits else fender_hw * 0.92

    brake_idx = next((i for i, m in enumerate(body_mesh.materials) if m and m.name == "light_brake"), None)
    brake_pts = [body_mesh.polygons[pi].center for pi, p in enumerate(body_mesh.polygons) if p.material_index == brake_idx] if brake_idx is not None else []
    if brake_pts:
        tail_x = min(min(p.x for p in brake_pts) - 0.02, x_min + 0.14)
        tail_y = max(abs(p.y) for p in brake_pts)
        tail_z = sum(p.z for p in brake_pts) / len(brake_pts)
    else:
        tail_x, tail_y, tail_z = x_min + 0.04, fender_hw * 0.72, deck - 0.15

    return (
        CarMetrics(
            length=length,
            half_width=half_width,
            fender_half_width=fender_hw,
            wheel_radius=wheel_radius,
            tyre_width=tyre_width,
            track_override=actual_track,
            front_axle=front_axle,
            rear_axle=rear_axle,
            bottom=bottom,
            belt=belt,
            hood=hood,
            deck=deck,
            roof=roof,
            cabin_front=cabin_front,
            cabin_rear=cabin_rear,
            screen_run=screen_run,
            rear_run=rear_run,
            nose=0.36 if spec.trike else None,
            front_plate_z=fp_z,
            rear_plate_z=rp_z,
            front_plate_x=front_plate_x,
            rear_plate_x=rear_plate_x,
            spoiler_at=tail_edge,
            has_stock_spoiler=spec.has_stock_spoiler,
            electric=spec.electric,
            open_top=spec.open_top,
            disc_rims=spec.disc_rims,
            bonnet_slope=bonnet_slope,
            bonnet_start=bonnet_start,
            bonnet_end=bonnet_end,
            sign_at=sign_at,
            roof_top_z=sign_at[1] if sign_at else roof,
            exhaust_at=(min(x_min, rear_valance_x, rear_plate_x) + 0.045, -(rear_corner_hw * 0.54), rear_valance_z + 0.05),
            mirror_at=(mx, mz),
            front_chin_x=front_chin_x,
            front_chin_z=front_chin_z,
            front_corner_x=front_corner_x,
            front_corner_hw=front_corner_hw,
            rear_valance_x=rear_valance_x,
            rear_valance_z=rear_valance_z,
            rear_corner_x=rear_corner_x,
            rear_corner_hw=rear_corner_hw,
            sill_z=sill_z,
            sill_hw=sill_hw,
            roof_scoop_z=roof_scoop_z,
            roof_scoop_slope=roof_scoop_slope,
            spoiler_post_z=spoiler_post_z,
            mirror_mount_y=mirror_mount_y,
            band_z=spec.band_z,
        ),
        (tail_x, tail_y, tail_z),
    )


def build_cab(name: str):
    spec = CAB_SPECS[name]
    atlas = shared_atlas()
    mats = cab_materials(spec)
    fbx_path = os.path.join(pack_source(), "FBX", "Individual Assets", "Vehicle", "Land", f"{spec.stem}.fbx")
    parts = import_car(fbx_path)
    spots = wheel_spots(parts)

    plate_meshes = [m for k, m in parts.items() if "NumberPlate" in k]
    exclude_substrings = ("_Wheel_", "_SteeringWheel", "NumberPlate")
    body_inputs = []
    for pname, mesh in parts.items():
        if any(sub in pname for sub in exclude_substrings):
            continue
        if spec.door_prefix and (pname.startswith(spec.stem + spec.door_prefix) or (spec.door_prefix in pname and "_Door_" in pname)):
            continue
        body_inputs.append((mesh, True))

    bm, glass_layer = _merge_fbx_meshes(
        body_inputs,
        is_limo=(spec.stretch > 0),
        stretch=spec.stretch,
        stretch_cut_x=spec.stretch_cut_x,
        stretch_tilt_z=spec.stretch_tilt_z,
        strip_fbx_sign=spec.strip_fbx_sign,
    )

    ground = min(c.z - r for c, r, _, _ in spots.values())
    xs = [v.co.x for v in bm.verts]
    ys = [v.co.y for v in bm.verts]
    shift = Vector((-(min(xs) + max(xs)) / 2, -(min(ys) + max(ys)) / 2, -ground))
    sx, sy, sz = spec.scale
    scale_vec = Vector((sx, sy, sz))

    bmesh.ops.translate(bm, vec=shift, verts=list(bm.verts))
    bmesh.ops.scale(bm, vec=scale_vec, verts=list(bm.verts))
    if spec.stem == "SM_Vehicle_Land_Sedan_EV":
        _boxify_ecar(bm)
    elif spec.extra == "promo_cruiser":
        _boxify_cruiser(bm)

    placed_spots = {}
    for corner, (cen, rad, w, _) in spots.items():
        c2 = Vector((cen.x + shift.x, cen.y + shift.y, cen.z + shift.z))
        if spec.stretch > 0:
            c2.x += (spec.stretch / 2) if c2.x >= spec.stretch_cut_x else (-spec.stretch / 2)
        c2 = Vector((c2.x * sx, c2.y * sy, c2.z * sz))
        r_scaled = rad * ((sx + sz) / 2)
        c2.z = r_scaled
        placed_spots[corner] = (c2, r_scaled, w * sy, spots[corner][3])

    if spec.trike:
        fl_c, fl_r, fl_w, fl_m = placed_spots["fl"]
        placed_spots = {
            "fl": (Vector((fl_c.x, 0.0, fl_r)), fl_r, fl_w, fl_m),
            "rl": placed_spots["rl"],
            "rr": placed_spots["rr"],
        }

    xs2 = [v.co.x for v in bm.verts]
    ys2 = [v.co.y for v in bm.verts]
    zs2 = [v.co.z for v in bm.verts]
    x_min, x_max = min(xs2), max(xs2)
    y_max = max(abs(min(ys2)), abs(max(ys2)))
    # Measure fender half-width at wheel/bumper waist level (excludes protruding mirrors)
    fender_ys = [abs(v.co.y) for v in bm.verts if 0.35 <= v.co.z <= 1.05]
    fender_hw = max(fender_ys) if fender_ys else y_max
    z_max = max(zs2)

    g_xs = [v.co.x for f in bm.faces if f[glass_layer] for v in f.verts]
    g_zs = [v.co.z for f in bm.faces if f[glass_layer] for v in f.verts]
    if spec.open_top:
        # Open-top roadster glass is windscreen-only; classify interior back behind seats (-1.15 .. front windscreen)
        cx_min = -1.15
        cx_max = max(g_xs) - 0.05 if g_xs else 0.75
        cz_min = 0.25
        cz_max = min(g_zs) + 0.06 if g_zs else 1.10
    elif g_xs:
        cx_min = min(g_xs) + 0.05
        cx_max = max(g_xs) - 0.05
        cz_min = max(0.32, min(g_zs) - 0.55)
        # Keep interior backTop cleanly below HEADLINER (roof - 0.06 - HEADREST.height 0.14)
        cz_max = max(cz_min + 0.25, max(g_zs) - 0.26)
    else:
        cx_min, cx_max, cz_min, cz_max = x_min * 0.5, x_max * 0.45, 0.32, z_max - 0.26
    cabin_bounds = (cx_min, cx_max, y_max * 0.72, cz_min, cz_max)

    paint_swatch = _detect_paint_swatch(bm, glass_layer, atlas)
    slot_names = _assign_slots(bm, glass_layer, atlas, paint_swatch, cabin_bounds)
    if spec.stem == "SM_Vehicle_Land_Farm_Truck":
        _unify_float_side_paint(bm, slot_names, (x_min, x_max, fender_hw, z_max))
    elif spec.stem == "SM_Vehicle_Land_PickupTruck":
        brake_idx = slot_names.index("light_brake")
        trim_idx = slot_names.index("trim")
        for f in bm.faces:
            c = f.calc_center_median()
            if f.material_index == brake_idx and c.z > 1.50 and abs(c.y) < 0.30:
                f.material_index = trim_idx
    _strip_fbx_exhausts(bm, slot_names, spec)

    # Build closed-door occluder in placed body coordinates so visibility culling treats cabin doors as shut
    closed_door_bm, door_hinge, _ = _build_door(
        spec, parts, shift, scale_vec, atlas, paint_swatch, cabin_bounds, (x_min, x_max, fender_hw, z_max)
    )
    door_occ_mesh = None
    closed_doors = []
    if closed_door_bm is not None:
        bmesh.ops.translate(closed_door_bm, vec=door_hinge, verts=list(closed_door_bm.verts))
        door_occ_mesh = bpy.data.meshes.new("_tmp_occ_door")
        closed_door_bm.to_mesh(door_occ_mesh)
        closed_door_bm.free()
        closed_doors = [(door_occ_mesh, [Matrix.Identity(4)])]

    wheel_occ_meshes = []
    if not spec.trike:
        dummy_wheels = [(cylinder(r, w, 12, axis="Y"), [Matrix.Translation(c)]) for c, r, w, _ in placed_spots.values()]
        for wbm, mats_list in dummy_wheels:
            wm = bpy.data.meshes.new("_tmp_occ_w")
            wbm.to_mesh(wm)
            wbm.free()
            wheel_occ_meshes.append((wm, mats_list))
    cabin_faces = _cull_body_cavities(
        bm,
        glass_layer,
        slot_names,
        wheel_occ_meshes,
        closed_doors,
        cabin_bounds,
        spots["fl"][1] * ((sx + sz) / 2),
        name,
    )
    for wm, _ in wheel_occ_meshes:
        bpy.data.meshes.remove(wm)
    if door_occ_mesh is not None:
        bpy.data.meshes.remove(door_occ_mesh)

    if spec.extra == "hatch_interior":
        int_idx = slot_names.index("interior")
        trim_idx = slot_names.index("trim")
        glass_idx = slot_names.index("glass")
        glass_polys = [[v.index for v in f.verts] for f in bm.faces if f.material_index == glass_idx]
        bm.verts.index_update()
        glass_bvh = BVHTree.FromPolygons([v.co for v in bm.verts], glass_polys) if glass_polys else None
        old_int = [
            f
            for f in bm.faces
            if (
                f.material_index == int_idx
                and (cx_min - 0.55) <= f.calc_center_median().x <= (cx_max + 0.12)
                and abs(f.calc_center_median().y) < fender_hw * 0.78
                and f.calc_center_median().z > 0.36
            )
            or (
                f.material_index == trim_idx
                and (
                    (
                        (cx_min + 0.08) <= f.calc_center_median().x <= (cx_max - 0.14)
                        and abs(f.calc_center_median().y) < fender_hw * 0.72
                        and 0.38 < f.calc_center_median().z < z_max - 0.14
                        and (glass_bvh is None or (glass_bvh.find_nearest(f.calc_center_median())[3] or 99.0) > 0.045)
                    )
                    or (f.calc_center_median().z < 0.38 and abs(f.calc_center_median().y) < fender_hw * 0.78)
                    or (f.normal.z < -0.5 and f.calc_center_median().z < 0.46)
                )
            )
        ]
        if old_int:
            bmesh.ops.delete(bm, geom=old_int, context="FACES")
        _append_bm(
            bm,
            box((x_max - x_min - 0.65, fender_hw * 1.38, 0.02), ((x_max + x_min - 0.05) / 2, 0.0, 0.35)),
            "trim",
            slot_names,
        )
        cabin_faces = []

    seat_y = -(fender_hw * 0.44) if not spec.trike else -0.22
    sw_mesh, sw_loc = _extract_steering(parts, shift, scale_vec, seat_y, spec.stretch)
    seat_x = sw_loc[0] - 0.40 if spec.extra == "float_crewcab" else sw_loc[0] - 0.44
    seat_z = max(0.72, sw_loc[2] - 0.12) if spec.open_top else max(0.48, sw_loc[2] - 0.30)

    if spec.open_top:
        g_idx = slot_names.index("glass")
        bad_glass = [f for f in bm.faces if f.material_index == g_idx and f.calc_center_median().x < -0.1]
        if bad_glass:
            bmesh.ops.delete(bm, geom=bad_glass, context="FACES")
    else:
        _ensure_closed_glass_header(bm, slot_names.index("glass"), seat_x)

    # Optimize ONLY hidden-behind-glass cabin interior & excess trim; leave 100% of paint/glass/lights/chrome intact
    int_target = 640 if spec.open_top else (100 if name in ("hatch", "pickup") else 220)
    _decimate_interior_subset(bm, cabin_faces, mats, slot_names, int_target)
    _decimate_excess_trim_only(bm, mats, slot_names, spec.body_tris, name, fender_hw)
    _add_cabin_floor_seal(bm, slot_names, cabin_bounds, fender_hw, spots["fl"][1] * ((sx + sz) / 2), spec)

    bay_center_z = 1.40
    bay_cut_mid = spec.stretch_cut_x + ((bay_center_z / sz) - 1.0) * spec.stretch_tilt_z
    metrics_hints = {
        "cabin_rear": min(g_xs) if g_xs else x_min * 0.4,
        "deck": max((v.co.z for v in bm.verts if v.co.x < -0.8 and v.co.z > 0.5), default=1.0),
        "bay_x0": (bay_cut_mid - spec.stretch / 2 + shift.x) * sx,
        "bay_x1": (bay_cut_mid + spec.stretch / 2 + shift.x) * sx,
        "cx_min": cx_min,
        "cx_max": cx_max,
        "seat_x": seat_x,
        "seat_y": seat_y,
        "seat_z": seat_z,
    }
    _add_extras(bm, slot_names, spec, (x_min, x_max, fender_hw, z_max), metrics_hints)
    if spec.stem in ("SM_Vehicle_Land_Sedan_02", "SM_Vehicle_Land_PickupTruck"):
        _seal_front_grille(bm, slot_names, spec)
    _ensure_reverse_lamps(bm, slot_names)
    _triangulate_clean(bm)

    if spec.open_top:
        sign_x = -1.90
        deck_zs = [v.co.z for v in bm.verts if -2.08 <= v.co.x <= -1.72 and abs(v.co.y) < 0.36 and v.co.z > 0.85]
        sign_z = (max(deck_zs) - 0.015) if deck_zs else (z_max - 0.24)
        _add_taxi_sign(bm, slot_names, sign_x, sign_z, 0.84)
        sign_at = (sign_x, sign_z)
    elif spec.stem == "SM_Vehicle_Land_Hatchback":
        paint_idx = slot_names.index("paint")
        sign_x = -0.82
        hatch_roof_zs = [
            v.co.z
            for f in bm.faces
            if f.material_index == paint_idx
            for v in f.verts
            if -1.08 <= v.co.x <= -0.56 and abs(v.co.y) < 0.34 and v.co.z > 1.50
        ]
        sign_z = max(hatch_roof_zs) if hatch_roof_zs else z_max - 0.14
        _add_taxi_sign(bm, slot_names, sign_x, sign_z, 0.96)
        sign_at = (sign_x, sign_z)
    else:
        roof_zs = [v.co.z for v in bm.verts if v.co.z > z_max - 0.18 and abs(v.co.y) < fender_hw * 0.34]
        roof_xs = [v.co.x for v in bm.verts if v.co.z > z_max - 0.18 and abs(v.co.y) < fender_hw * 0.34]
        sign_x = (min(roof_xs) + max(roof_xs)) / 2 if roof_xs else -0.2
        sign_z = max(roof_zs) if roof_zs else z_max
        sign_scale = 0.88 if spec.trike else 0.96
        _add_taxi_sign(bm, slot_names, sign_x, sign_z, sign_scale)
        sign_at = (sign_x, sign_z)

    fp_z, rp_z, rp_x = (0.41 if spec.extra == "promo_cruiser" else 0.55), 0.65, None
    for pm in plate_meshes:
        pxs = [v.co.x + shift.x for v in pm.vertices]
        pzs = [(v.co.z + shift.z) * sz for v in pm.vertices]
        if not pxs:
            continue
        avg_x = sum(pxs) / len(pxs)
        avg_z = sum(pzs) / len(pzs)
        if avg_x > 0:
            fp_z = avg_z
        else:
            rp_z = avg_z
            rp_x = (min(pxs) - (spec.stretch / 2 if spec.stretch > 0 else 0)) * sx

    root = empty(name)
    body_mesh = bpy.data.meshes.new("body")
    bm.to_mesh(body_mesh)
    bm.free()
    if "glass" in body_mesh.attributes:
        body_mesh.attributes.remove(body_mesh.attributes["glass"])
    for s in slot_names:
        body_mesh.materials.append(mats[s])
    body_mesh.validate(verbose=False)
    body_obj = bpy.data.objects.new("body", body_mesh)
    bpy.context.scene.collection.objects.link(body_obj)
    body_obj.parent = root

    door_bm, hinge, door_slots = _build_door(spec, parts, shift, scale_vec, atlas, paint_swatch, cabin_bounds, (x_min, x_max, fender_hw, z_max))
    if door_bm is not None:
        door_mesh = bpy.data.meshes.new("door_l")
        door_bm.to_mesh(door_mesh)
        door_bm.free()
        if "glass" in door_mesh.attributes:
            door_mesh.attributes.remove(door_mesh.attributes["glass"])
        for s in door_slots:
            door_mesh.materials.append(mats[s])
        door_mesh.validate(verbose=False)
        door_obj = bpy.data.objects.new("door_l", door_mesh)
        bpy.context.scene.collection.objects.link(door_obj)
        door_obj.location = hinge
        door_obj.parent = root
    else:
        db = Builder()
        db.add(box((0.76, 0.04, 0.42), (-0.38, 0.0, 0.50), bevel=0.015), mats["paint"])
        db.add(box((0.12, 0.02, 0.03), (-0.64, 0.025, 0.62)), mats["trim"])
        db.object("door_l", root, hinge)

    if sw_mesh is not None:
        sw_mesh.materials.clear()
        sw_mesh.materials.append(mats["trim"])
        sw_obj = bpy.data.objects.new("steering_wheel", sw_mesh)
        bpy.context.scene.collection.objects.link(sw_obj)
        sw_obj.location = sw_loc
        sw_obj.parent = root
        _decimate_mesh_obj(sw_obj, 96)
    else:
        empty("steering_wheel", root, sw_loc)

    empty("driver_seat", root, (seat_x, seat_y, seat_z))
    empty("authored_interior", root)

    m, tail_pt = _compute_metrics(spec, body_obj.data, placed_spots, fender_hw, sign_at, (fp_z, rp_z, rp_x))
    build_wheels_and_rims(root, m, mats)
    kit_front_bumpers(root, m, mats)
    kit_rear_bumpers(root, m, mats)
    kit_skirts(root, m, mats)
    kit_hoods(root, m, mats)
    kit_spoilers(root, m, mats)
    kit_mirrors(root, m, mats)
    kit_roof_scoops(root, m, mats)
    kit_exhausts(root, m, mats)
    anchors = {
        **exhaust_anchors(m),
        "tail_l": (tail_pt[0], tail_pt[1], tail_pt[2]),
        "tail_r": (tail_pt[0], -tail_pt[1], tail_pt[2]),
        "wheel_rl": (m.rear_axle, m.track, 0),
        "wheel_rr": (m.rear_axle, -m.track, 0),
    }
    effect_anchors(root, anchors)

    for mesh in parts.values():
        bpy.data.meshes.remove(mesh)
    return root, m
