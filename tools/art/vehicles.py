"""Build Taxiworld's non-cabbie player cabs and sculpted traffic (`blackcab`, London double-decker `bus`)."""

import math
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

import bmesh  # noqa: E402
import bpy  # noqa: E402
from mathutils import Matrix, Vector  # noqa: E402

import vehicle_atlas as atlas  # noqa: E402

from cabbie import export_cabbie  # noqa: E402
from car_parts import unwrap_car  # noqa: E402
from common import (  # noqa: E402
    Builder,
    bake_kit_ao,
    bake_vertex_ao,
    beam,
    box,
    chamfer,
    clear_materials,
    cylinder,
    decal,
    empty,
    export,
    lettering,
    material,
    output_dir,
    place,
    profile,
    rect,
    reset_scene,
)
from pack_cabs import _detect_paint_swatch, build_cab, shared_atlas  # noqa: E402
from pack_traffic import (  # noqa: E402
    CORNERS,
    cull_hidden,
    face_uv,
    import_car,
    pack_source,
    planar_merge,
    rgb,
    wheel_spots,
)

PLAYER_CABS = (
    "roadster",
    "cruiser",
    "hatch",
    "float",
    "cart",
    "tuktuk",
    "icecream",
    "ecar",
    "cabrio",
    "limo",
    "pickup",
)

PLATE = (0.46, 0.12)
ATLAS_PNG = os.path.join(os.path.dirname(os.path.abspath(__file__)), "source", "vehicles_atlas.png")
WHITE = atlas.centre("white")

TRAFFIC_SLOTS = (
    "paint",
    "trim",
    "chrome",
    "glazing",
    "interior",
    "light_head",
    "light_brake",
    "sign",
    "sign_text",
    "plate",
    "bus_red",
    "bus_cream",
    "bus_display",
)

WHEEL_PROFILE = (
    ("tyre", [(1.0, -0.48), (1.0, 0.46)]),
    ("tyre", [(1.0, 0.46), (0.7, 0.5)]),
    ("rim", [(0.7, 0.5), (0.64, 0.42)]),
    ("rim", [(0.64, 0.42), (0.24, 0.42)]),
    ("hub", [(0.24, 0.42), (0.0, 0.46)]),
)
WHEEL_SEGMENTS = 16


def fit(cell, axis="X"):
    """Maps a procedural part cleanly into a vehicle_atlas cell."""
    a, b = {"X": (1, 2), "Y": (0, 2), "Z": (0, 1)}[axis]

    def factory(part):
        lo = [min(v.co[i] for v in part.verts) for i in (a, b)]
        hi = [max(v.co[i] for v in part.verts) for i in (a, b)]

        def mapping(co, _face):
            return atlas.at(cell, (co[a] - lo[0]) / ((hi[0] - lo[0]) or 1), (co[b] - lo[1]) / ((hi[1] - lo[1]) or 1))

        return mapping

    return factory


def bevel_edges(bm, edges, offset, segments):
    if edges and offset > 0:
        bmesh.ops.bevel(bm, geom=edges, offset=offset, segments=segments, profile=0.5, affect="EDGES", clamp_overlap=True)


def shared_wheels(name, root, mats, radius, width, axles, track):
    """16-segment pack-style lathed wheel mesh instanced on 4 corners, rim facing +Y."""
    bm = bmesh.new()
    uv = bm.loops.layers.uv.new("UVMap")
    angles = [2 * math.pi * i / WHEEL_SEGMENTS for i in range(WHEEL_SEGMENTS)]
    slot_names = ["tyre", "rim"]
    for band, ((r0, y0), (r1, y1)) in WHEEL_PROFILE:
        outward = Vector((y1 - y0, r0 - r1)).normalized()
        rings = []
        for r, y in ((r0, y0), (r1, y1)):
            if r == 0:
                rings.append([bm.verts.new((0, y * width, 0))])
            else:
                rings.append([bm.verts.new((r * radius * math.cos(a), y * width, r * radius * math.sin(a))) for a in angles])
        for i, angle in enumerate(angles):
            j = (i + 1) % WHEEL_SEGMENTS
            ring = [rings[0][i], rings[0][j]] + [rings[1][k] for k in ((j, i) if len(rings[1]) > 1 else (0,))]
            face = bm.faces.new(ring)
            face.normal_update()
            want = Vector((outward.x * math.cos(angle), outward.y, outward.x * math.sin(angle)))
            if face.normal.dot(want) < 0:
                face.normal_flip()
            is_rim = band in ("rim", "hub")
            face.material_index = 1 if is_rim else 0
            for lp in face.loops:
                if is_rim:
                    co = lp.vert.co
                    lp[uv].uv = atlas.at("rim", 0.5 + co.x / (2 * radius * 0.72), 0.5 + co.z / (2 * radius * 0.72))
                else:
                    lp[uv].uv = WHITE
    bmesh.ops.remove_doubles(bm, verts=list(bm.verts), dist=1e-6)
    shared = bpy.data.meshes.new(f"{name}_wheel_shared")
    bm.to_mesh(shared)
    bm.free()
    for s in slot_names:
        shared.materials.append(mats[s])
    for axle, tag in zip(axles, "fr"):
        for side, label in ((1, "l"), (-1, "r")):
            loc = (axle, side * track, radius)
            parent = empty(f"{name}_steer_f{label}", root, loc) if tag == "f" else root
            w_obj = bpy.data.objects.new(f"{name}_wheel_{tag}{label}", shared)
            bpy.context.scene.collection.objects.link(w_obj)
            w_obj.parent = parent
            w_obj.location = (0, 0, 0) if tag == "f" else loc
            w_obj.rotation_euler = (0, 0, 0 if side > 0 else math.pi)
    return shared


def _traffic_materials(paint_hex="#1B1B1F"):
    return {
        "paint": material(f"paint_{paint_hex}", paint_hex, 0.35, 0.12),
        "trim": material("trim", "#2A2A30", 0.55),
        "chrome": material("chrome", "#E3E7EC", 0.2, 0.85),
        "glazing": material("glazing", "#3A5570", 0.15),
        "interior": material("interior", "#2B2D33", 0.9),
        "light_head": material("light_head", "#FFF6D8", 0.3, emission="#FFF0C0", strength=1.5),
        "light_brake": material("light_brake", "#C0101A", 0.4, emission="#FF2A2A", strength=0.35),
        "sign": material("sign_#FF9A1A", "#FF9A1A", 0.4, emission="#FF9A1A", strength=0.65),
        "sign_text": material("sign_text", "#1B1B1F", 0.6),
        "plate": material("plate", "#F4F1E6", 0.5),
        "bus_red": material("bus_red", "#E2231A", 0.42, 0.1),
        "bus_cream": material("bus_cream", "#F4ECD8", 0.6),
        "bus_display": material("bus_display", "#FFB21A", 0.4, emission="#FFB21A", strength=0.45),
        "tyre": material("tyre", "#1A1A1C", 0.95),
        "rim": material("rim", "#C8CDD3", 0.35, 0.6),
    }


def _glaze_to_vehicle_atlas(bm, glazing_idx, front_x=None):
    """Map pane-grouped glazing faces cleanly onto vehicle_atlas window gradient."""
    uv = bm.loops.layers.uv.active
    panes = {f for f in bm.faces if f.material_index == glazing_idx}

    def facing(face):
        n = face.normal
        axis = 2 if abs(n.z) > 0.9 else 0 if abs(n.x) > abs(n.y) else 1
        return axis, n[axis] > 0

    left = set(panes)
    while left:
        start = left.pop()
        key, pane, stack = facing(start), [start], [start]
        while stack:
            for e in stack.pop().edges:
                for other in e.link_faces:
                    if other in left and facing(other) == key:
                        left.discard(other)
                        pane.append(other)
                        stack.append(other)
        a, b = {0: (1, 2), 1: (0, 2), 2: (1, 0)}[key[0]]
        corners = [v.co for f in pane for v in f.verts]
        lo = [min(c[i] for c in corners) for i in (a, b)]
        span = [max(c[i] for c in corners) - lo[k] or 1.0 for k, i in enumerate((a, b))]
        use_front = front_x is not None and key == (0, True) and all(c.x > front_x for c in corners)
        cell = "bus_front" if use_front else "glass"
        for f in pane:
            for lp in f.loops:
                co = lp.vert.co
                lp[uv].uv = atlas.at(cell, (co[a] - lo[0]) / span[0], (co[b] - lo[1]) / span[1])


def _append_builder_to_bm(bm, builder, slot_names, slot_map):
    uv = bm.loops.layers.uv.active
    src_uv = builder.uv
    vmap = {v: bm.verts.new(v.co) for v in builder.bm.verts}
    for f in builder.bm.faces:
        mat_name = slot_map[builder.mats[f.material_index].name]
        if mat_name not in slot_names:
            slot_names.append(mat_name)
        idx = slot_names.index(mat_name)
        try:
            nf = bm.faces.new([vmap[v] for v in f.verts])
        except ValueError:
            continue
        nf.material_index = idx
        for lp, slp in zip(nf.loops, f.loops):
            lp[uv].uv = slp[src_uv].uv if src_uv else WHITE
    builder.bm.free()


def _collapse_traffic_body(obj, budget, glazing_idx, preserve_uv_slots):
    tris = sum(len(p.vertices) - 2 for p in obj.data.polygons)
    if tris <= budget:
        return
    faces, slots = {}, {}
    for p in obj.data.polygons:
        for key in p.edge_keys:
            faces[key] = faces.get(key, 0) + 1
        for i in p.vertices:
            slots.setdefault(i, set()).add(p.material_index)
    rims = {i for key, count in faces.items() if count == 1 for i in key}
    borders = {i for i, used in slots.items() if len(used) > 1}
    vg = obj.vertex_groups.new(name="keep")
    vg.add(sorted(rims | borders), 1.0, "REPLACE")
    mod = obj.modifiers.new("collapse", "DECIMATE")
    mod.decimate_type = "COLLAPSE"
    mod.ratio = max(0.32, budget / tris * 0.995)
    mod.use_collapse_triangulate = True
    mod.vertex_group = vg.name
    mod.invert_vertex_group = True
    reduced = bpy.data.meshes.new_from_object(obj.evaluated_get(bpy.context.evaluated_depsgraph_get()))
    obj.modifiers.clear()
    old, obj.data = obj.data, reduced
    bpy.data.meshes.remove(old)
    reduced.name = obj.name
    # Re-pin non-gradient/non-textured faces strictly onto WHITE so collapse UVs never drift onto wrong atlas cells
    bm = bmesh.new()
    bm.from_mesh(reduced)
    uv = bm.loops.layers.uv.active
    for f in bm.faces:
        if f.material_index not in preserve_uv_slots:
            for lp in f.loops:
                lp[uv].uv = WHITE
    bm.to_mesh(reduced)
    bm.free()


def _import_and_normalize(stem, scale_vec, strip_names=(), strip_sign=False, upper_clip_z=None):
    pack_atlas = shared_atlas()
    fbx_path = os.path.join(pack_source(), "FBX", "Individual Assets", "Vehicle", "Land", f"{stem}.fbx")
    parts = import_car(fbx_path)
    spots = wheel_spots(parts)

    bm = bmesh.new()
    uv = bm.loops.layers.uv.new("UVMap")
    glass = bm.faces.layers.int.new("glass")
    for pname, mesh in parts.items():
        if "_Wheel_" in pname or "_SteeringWheel" in pname or "NumberPlate" in pname:
            continue
        if any(s in pname for s in strip_names):
            continue
        part = bmesh.new()
        part.from_mesh(mesh)
        src_uv = part.loops.layers.uv.active
        gslots = {i for i, m in enumerate(mesh.materials) if m and "Glass" in m.name}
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

    if strip_sign:
        drop = [
            f
            for f in bm.faces
            if any(v.co.z > 1.49 for v in f.verts) and abs(f.calc_center_median().x) < 0.8 and abs(f.calc_center_median().y) < 0.5
        ]
        if drop:
            bmesh.ops.delete(bm, geom=drop, context="FACES")

    ground = min(c.z - r for c, r, _, _ in spots.values())
    xs = [v.co.x for v in bm.verts]
    ys = [v.co.y for v in bm.verts]
    shift = Vector((-(min(xs) + max(xs)) / 2, -(min(ys) + max(ys)) / 2, -ground))
    sx, sy, sz = scale_vec
    bmesh.ops.translate(bm, vec=shift, verts=list(bm.verts))
    bmesh.ops.scale(bm, vec=scale_vec, verts=list(bm.verts))

    if upper_clip_z is not None:
        clip_drop = [f for f in bm.faces if f.calc_center_median().z > upper_clip_z]
        if clip_drop:
            bmesh.ops.delete(bm, geom=clip_drop, context="FACES")

    placed_spots = {}
    for corner, (cen, rad, w, _) in spots.items():
        c2 = Vector(((cen.x + shift.x) * sx, (cen.y + shift.y) * sy, (cen.z + shift.z) * sz))
        r2 = rad * ((sx + sz) / 2)
        c2.z = r2
        placed_spots[corner] = (c2, r2, w * sy)

    for mesh in parts.values():
        bpy.data.meshes.remove(mesh)
    return bm, glass, placed_spots, pack_atlas


def blackcab():
    """Sculpted London Black Cab (`blackcab` in `traffic.glb`) matching 1:1 Poly Pro Universe traffic scale."""
    mats = _traffic_materials("#1B1B1F")
    root = empty("blackcab")
    bm, glass, spots, pack_atlas = _import_and_normalize("SM_Vehicle_Land_Sedan_02", (1.0, 1.0, 1.0))

    # Create wheels first so cull_hidden occludes interior behind wheels accurately
    fl_c, rad, width = spots["fl"]
    rl_c = spots["rl"][0]
    wheel_mesh = shared_wheels("blackcab", root, mats, rad, width, (fl_c.x, rl_c.x), fl_c.y)
    flip = Matrix.Rotation(math.pi, 4, "Z")
    w_mats = [Matrix.Translation(spots[c][0]) @ (flip if c[1] == "r" else Matrix()) for c in CORNERS]
    cull_hidden(bm, [(wheel_mesh, w_mats)], "blackcab")

    uv = bm.loops.layers.uv.active
    paint_key = _detect_paint_swatch(bm, glass, pack_atlas)

    slot_names = ["paint", "trim", "chrome", "glazing", "light_head", "light_brake", "interior", "sign", "sign_text", "plate"]
    xs = [v.co.x for v in bm.verts]
    mid_x = (min(xs) + max(xs)) / 2
    for f in bm.faces:
        centre = face_uv(f, uv)
        k = pack_atlas.colour(centre)
        emit = pack_atlas.emission(centre)
        c = f.calc_center_median()
        if f[glass]:
            slot = "glazing"
        elif max(emit) > 80:
            r, g, b = emit
            if c.x > mid_x and min(r, g, b) > 160:
                slot = "light_head"
            elif c.x <= mid_x and r > 150 and g < 95:
                slot = "light_brake"
            else:
                slot = "light_head" if c.x > mid_x else "light_brake"
        elif paint_key is not None and k == paint_key:
            slot = "paint"
        else:
            r, g, b = rgb(k)
            slot = "chrome" if (min(r, g, b) >= 180 and (max(r, g, b) - min(r, g, b)) < 32) else "trim"
        f.material_index = slot_names.index(slot)
        if slot != "glazing":
            for lp in f.loops:
                lp[uv].uv = WHITE

    # Add sculpted amber TAXI roof beacon & front/rear UK license plates + subtle interior marker
    xs = [v.co.x for v in bm.verts]
    zs = [v.co.z for v in bm.verts]
    roof_z = max(zs)
    sign_x = -0.1
    b_extra = Builder(WHITE)
    b_extra.add(box((0.20, 0.44, 0.045), (sign_x, 0, roof_z + 0.02)), mats["trim"])
    b_extra.add(box((0.28, 0.68, 0.24), (sign_x, 0, roof_z + 0.14), bevel=0.035), mats["sign"])
    for facing, right in ((sign_x + 0.142, (0, 1, 0)), (sign_x - 0.142, (0, -1, 0))):
        lettering("TAXI", (facing, 0, roof_z + 0.14), right, (0, 0, 1), 0.13, b_extra, mats["sign_text"])
    plate = rect(-PLATE[0] / 2, -PLATE[1] / 2, PLATE[0] / 2, PLATE[1] / 2)
    b_extra.add(decal((max(xs) + 0.012, 0, 0.52), (0, 1, 0), (0, 0, 1), plate), mats["plate"], fit("plate"))
    b_extra.add(decal((min(xs) - 0.012, 0, 0.62), (0, -1, 0), (0, 0, 1), plate), mats["plate"], fit("plate"))
    b_extra.add(box((0.1, 0.1, 0.1), (0.0, 0.0, 0.65)), mats["interior"])
    slot_map = {mats[s].name: s for s in slot_names}
    _append_builder_to_bm(bm, b_extra, slot_names, slot_map)

    _glaze_to_vehicle_atlas(bm, slot_names.index("glazing"))
    wheel_tris = 4 * sum(len(p.vertices) - 2 for p in wheel_mesh.polygons)
    budget = 4600 - wheel_tris
    planar_merge(bm, budget, "blackcab")
    ngons = [f for f in bm.faces if len(f.verts) > 3]
    if ngons:
        bmesh.ops.triangulate(bm, faces=ngons, quad_method="BEAUTY", ngon_method="BEAUTY")

    mesh = bpy.data.meshes.new("blackcab_body")
    bm.to_mesh(mesh)
    bm.free()
    mesh.attributes.remove(mesh.attributes["glass"])
    for s in slot_names:
        mesh.materials.append(mats[s])
    obj = bpy.data.objects.new("blackcab_body", mesh)
    bpy.context.scene.collection.objects.link(obj)
    obj.parent = root
    _collapse_traffic_body(obj, budget, slot_names.index("glazing"), {slot_names.index("glazing"), slot_names.index("plate")})
    return root


def _upper_deck_shell(x_back, x_front, half_w, z_base, z_top):
    """Sculpted London double-decker upper deck matching Poly Pro Universe rounded corner geometry."""
    outline = [(x_back, z_base), (x_front, z_base), (x_front - 0.08, z_top), (x_back + 0.05, z_top)]
    bm = profile(outline, half_w)
    corners = [e for e in bm.edges if all(abs(e.verts[0].co.y) > half_w - 1e-3 and abs(e.verts[1].co.y) > half_w - 1e-3 and abs(e.verts[0].co.z - e.verts[1].co.z) > 0.4 for _ in (0,))]
    # Bevel vertical front/rear corner pillars cleanly, then crown the roof perimeter
    bevel_edges(
        bm,
        [e for e in bm.edges if all(abs(abs(v.co.y) - half_w) < 1e-3 for v in e.verts) and abs(e.verts[0].co.x - e.verts[1].co.x) < 0.25 and abs(e.verts[0].co.z - e.verts[1].co.z) > 0.3],
        0.26,
        2,
    )
    roof = [e for e in bm.edges if all(abs(v.co.z - z_top) < 1e-3 for v in e.verts)]
    bevel_edges(bm, roof, 0.38, 3)
    return bm


def bus():
    """Reworked London Red Double-Decker Bus built onto sculpted Poly Pro Universe SM_Vehicle_Land_Bus.fbx."""
    mats = _traffic_materials()
    root = empty("bus")
    # Uniform 0.84x scale preserves circular arches and realistic London double-decker proportions
    bm, glass, spots, pack_atlas = _import_and_normalize(
        "SM_Vehicle_Land_Bus",
        (0.84, 0.84, 0.84),
        upper_clip_z=2.18,
    )

    fl_c, rad, width = spots["fl"]
    rl_c = spots["rl"][0]
    wheel_mesh = shared_wheels("bus", root, mats, rad, min(0.38, width), (fl_c.x, rl_c.x), fl_c.y)
    flip = Matrix.Rotation(math.pi, 4, "Z")
    w_mats = [Matrix.Translation(spots[c][0]) @ (flip if c[1] == "r" else Matrix()) for c in CORNERS]
    cull_hidden(bm, [(wheel_mesh, w_mats)], "bus")

    uv = bm.loops.layers.uv.active
    xs = [v.co.x for v in bm.verts]
    ys = [v.co.y for v in bm.verts]
    x_min, x_max = min(xs), max(xs)
    half_w = max(abs(min(ys)), abs(max(ys)))
    mid_x = (x_min + x_max) / 2

    slot_names = ["bus_red", "bus_cream", "bus_display", "trim", "chrome", "glazing", "light_head", "light_brake", "plate", "interior"]
    for f in bm.faces:
        centre = face_uv(f, uv)
        k = pack_atlas.colour(centre)
        emit = pack_atlas.emission(centre)
        c = f.calc_center_median()
        if f[glass]:
            slot = "glazing"
        elif max(emit) > 80:
            r, g, b = emit
            if c.x > mid_x and min(r, g, b) > 160:
                slot = "light_head"
            elif c.x <= mid_x and r > 150 and g < 95:
                slot = "light_brake"
            else:
                slot = "light_head" if c.x > mid_x else "light_brake"
        else:
            r, g, b = rgb(k)
            if min(r, g, b) >= 185 and (max(r, g, b) - min(r, g, b)) < 25 and b > 200:
                slot = "bus_red"
            elif b > r + 15 or max(r, g, b) >= 170:
                slot = "bus_red"
            elif min(r, g, b) >= 145 and (max(r, g, b) - min(r, g, b)) < 25:
                slot = "chrome"
            else:
                slot = "trim"
        f.material_index = slot_names.index(slot)
        if slot != "glazing":
            for lp in f.loops:
                lp[uv].uv = WHITE

    # Construct Iconic Sculpted Second Upper Deck (z = 2.14m to 4.42m) flush atop the lower deck beltline
    upper = Builder(WHITE)
    up_hw = half_w * 0.96
    up_back, up_front = x_min + 0.06, x_max - 0.14
    z_deck = 2.14
    z_roof = 4.42

    # Cream London beltline divider wrapping cleanly between lower & upper decks
    upper.add(
        chamfer(profile([(up_back - 0.02, z_deck - 0.02), (up_front + 0.04, z_deck - 0.02), (up_front + 0.04, z_deck + 0.14), (up_back - 0.02, z_deck + 0.14)], up_hw + 0.015), 0.04),
        mats["bus_cream"],
        fit("bus_cream", "Y"),
    )
    # Sculpted crimson upper deck body shell with rounded corners and curved roof crown
    upper.add(_upper_deck_shell(up_back, up_front, up_hw, z_deck + 0.12, z_roof), mats["bus_red"])

    # Clean upper-deck side glazing panes framed by 3D dark mullions (no solid backing overlapping glass!)
    win_z0, win_z1 = 2.60, 3.58
    num_bays = 7
    bx0, bx1 = up_back + 0.42, up_front - 0.56
    pitch = (bx1 - bx0) / num_bays
    for side in (1, -1):
        origin = (0, side * (up_hw + 0.014), 0)
        # Top & bottom horizontal rubber seal rails (cleanly clear of glass pane face)
        upper.add(box((bx1 - bx0 + 0.12, 0.024, 0.05), ((bx0 + bx1) / 2, side * (up_hw + 0.004), win_z1 + 0.025)), mats["trim"])
        upper.add(box((bx1 - bx0 + 0.12, 0.024, 0.05), ((bx0 + bx1) / 2, side * (up_hw + 0.004), win_z0 - 0.025)), mats["trim"])
        for i in range(num_bays + 1):
            mx = bx0 + i * pitch
            upper.add(box((0.08, 0.024, win_z1 - win_z0 + 0.04), (mx, side * (up_hw + 0.004), (win_z0 + win_z1) / 2)), mats["trim"])
        for i in range(num_bays):
            a = bx0 + i * pitch + 0.045
            b = bx0 + (i + 1) * pitch - 0.045
            pts = [(-side * a, win_z0), (-side * b, win_z0), (-side * b, win_z1), (-side * a, win_z1)]
            upper.add(decal(origin, (-side, 0, 0), (0, 0, 1), pts[:: -side]), mats["glazing"], fit("glass", "Y"))
        # Side chrome rub rail & upper mirror arms
        upper.add(box((up_front - up_back - 0.6, 0.03, 0.05), ((up_back + up_front) / 2, side * (up_hw + 0.02), z_deck - 0.14)), mats["trim"])

    # Upper deck panoramic front & rear windows (slim border frame + clear glazing)
    inner_w = up_hw - 0.24
    upper.add(box((0.024, inner_w * 2 + 0.08, 0.05), (up_front + 0.002, 0, win_z1 + 0.025)), mats["trim"])
    upper.add(box((0.024, inner_w * 2 + 0.08, 0.05), (up_front + 0.002, 0, win_z0 - 0.025)), mats["trim"])
    upper.add(decal((up_front + 0.016, 0, 0), (0, 1, 0), (0, 0, 1), rect(-inner_w, win_z0, inner_w, win_z1)), mats["glazing"], fit("bus_front"))
    upper.add(box((0.024, inner_w * 1.4 + 0.08, 0.05), (up_back - 0.002, 0, win_z1 + 0.025)), mats["trim"])
    upper.add(box((0.024, inner_w * 1.4 + 0.08, 0.05), (up_back - 0.002, 0, win_z0 - 0.025)), mats["trim"])
    for side in (1, -1):
        upper.add(box((0.024, 0.05, win_z1 - win_z0 + 0.04), (up_back - 0.002, side * (inner_w * 0.7 + 0.02), (win_z0 + win_z1) / 2)), mats["trim"])
    upper.add(decal((up_back - 0.014, 0, 0), (0, -1, 0), (0, 0, 1), rect(-inner_w * 0.7, win_z0 + 0.04, inner_w * 0.7, win_z1)), mats["glazing"], fit("glass"))

    # Illuminated amber destination & route blind box cleanly integrated into upper brow
    blind_z = (z_deck + win_z0) / 2 + 0.02
    upper.add(box((0.04, 1.56, 0.26), (up_front + 0.005, 0, blind_z), bevel=0.015), mats["trim"])
    upper.add(decal((up_front + 0.028, -0.14, blind_z), (0, 1, 0), (0, 0, 1), rect(-0.56, -0.10, 0.56, 0.10)), mats["bus_display"], fit("bus_blind"))
    upper.add(decal((up_front + 0.028, 0.62, blind_z), (0, 1, 0), (0, 0, 1), rect(-0.15, -0.10, 0.15, 0.10)), mats["bus_display"], fit("bus_blind"))

    # Roof crown air pods + UK front/rear license plates + subtle interior marker
    for rx in (1.4, -1.6):
        upper.add(box((0.72, 0.88, 0.08), (rx, 0, z_roof + 0.02), bevel=0.03), mats["bus_red"])
        upper.add(box((0.52, 0.68, 0.095), (rx, 0, z_roof + 0.02)), mats["trim"])
    plate = rect(-PLATE[0] / 2, -PLATE[1] / 2, PLATE[0] / 2, PLATE[1] / 2)
    upper.add(decal((x_max + 0.02, 0, 0.42), (0, 1, 0), (0, 0, 1), plate), mats["plate"], fit("plate"))
    upper.add(decal((x_min - 0.02, 0, 0.48), (0, -1, 0), (0, 0, 1), plate), mats["plate"], fit("plate"))
    upper.add(box((0.1, 0.1, 0.1), (0.0, 0.0, 1.2)), mats["interior"])

    slot_map = {mats[s].name: s for s in slot_names}
    _append_builder_to_bm(bm, upper, slot_names, slot_map)

    _glaze_to_vehicle_atlas(bm, slot_names.index("glazing"), front_x=up_front - 0.35)
    wheel_tris = 4 * sum(len(p.vertices) - 2 for p in wheel_mesh.polygons)
    budget = 4800 - wheel_tris
    planar_merge(bm, budget, "bus")

    mesh = bpy.data.meshes.new("bus_body")
    bm.to_mesh(mesh)
    bm.free()
    mesh.attributes.remove(mesh.attributes["glass"])
    for s in slot_names:
        mesh.materials.append(mats[s])
    obj = bpy.data.objects.new("bus_body", mesh)
    bpy.context.scene.collection.objects.link(obj)
    obj.parent = root
    _collapse_traffic_body(
        obj,
        budget,
        slot_names.index("glazing"),
        {slot_names.index("glazing"), slot_names.index("plate"), slot_names.index("bus_cream"), slot_names.index("bus_display")},
    )
    return root


def _build_cab(name):
    reset_scene()
    clear_materials()
    root, m = build_cab(name)
    bake_kit_ao(root)
    unwrap_car(root, m)
    export([root], f"{name}.glb", texcoords=True)


def build(targets=()):
    valid = ("cabbie", *PLAYER_CABS, "traffic")
    unknown = [t for t in targets if t not in valid]
    if unknown:
        sys.exit(f"vehicles: unknown target(s): {', '.join(unknown)} (expected one of: {', '.join(valid)})")
    selected = targets if targets else valid
    for target in selected:
        if target == "cabbie":
            export_cabbie()
        elif target == "traffic":
            build_traffic()
        else:
            _build_cab(target)


def build_traffic():
    reset_scene()
    clear_materials()
    traffic = [blackcab(), bus()]
    bake_vertex_ao(traffic)
    export(traffic, "traffic.glb", texcoords=True)
    textures = os.path.join(os.path.dirname(os.path.abspath(output_dir())), "textures")
    atlas.write({}, ATLAS_PNG, textures)


if __name__ == "__main__":
    args = sys.argv[sys.argv.index("--") + 1 :] if "--" in sys.argv else []
    build(tuple(args[1:]))
