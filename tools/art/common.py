import json
import math
import os
import sys

import bmesh
import bpy
from mathutils import Matrix, Vector

from contract import PART_NODE


def output_dir():
    args = sys.argv[sys.argv.index("--") + 1 :] if "--" in sys.argv else []
    return args[0] if args else "client/public/models"


def reset_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def hex_color(value):
    value = value.lstrip("#")
    srgb = [int(value[i : i + 2], 16) / 255 for i in (0, 2, 4)]
    return [c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4 for c in srgb] + [1.0]


_materials = {}


def material(name, color, roughness=0.6, metallic=0.0, emission=None, strength=1.0, alpha=1.0):
    if name in _materials:
        return _materials[name]
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    bsdf = mat.node_tree.nodes["Principled BSDF"]
    bsdf.inputs["Base Color"].default_value = hex_color(color)
    bsdf.inputs["Roughness"].default_value = roughness
    bsdf.inputs["Metallic"].default_value = metallic
    if emission:
        bsdf.inputs["Emission Color"].default_value = hex_color(emission)
        bsdf.inputs["Emission Strength"].default_value = strength
    if alpha < 1:
        bsdf.inputs["Alpha"].default_value = alpha
        mat.surface_render_method = "BLENDED"
    _materials[name] = mat
    return mat


def clear_materials():
    _materials.clear()


def chamfer(bm, amount):
    if amount > 0:
        bmesh.ops.bevel(
            bm,
            geom=list(bm.edges),
            offset=amount,
            segments=1,
            affect="EDGES",
            clamp_overlap=True,
        )
    return bm


def box(size, loc=(0, 0, 0), bevel=0.0, rot=None):
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1.0)
    bmesh.ops.scale(bm, vec=Vector(size), verts=bm.verts)
    chamfer(bm, bevel)
    place(bm, loc, rot)
    return bm


def cylinder(radius, depth, segments=10, loc=(0, 0, 0), axis="Z", radius_top=None):
    bm = bmesh.new()
    bmesh.ops.create_cone(
        bm,
        cap_ends=True,
        segments=segments,
        radius1=radius,
        radius2=radius if radius_top is None else radius_top,
        depth=depth,
    )
    turn = {"Z": None, "Y": ("X", math.pi / 2), "X": ("Y", math.pi / 2)}[axis]
    place(bm, loc, turn)
    return bm


def ball(radius, loc=(0, 0, 0), segments=8):
    bm = bmesh.new()
    bmesh.ops.create_uvsphere(bm, u_segments=segments, v_segments=segments // 2 + 1, radius=radius)
    return place(bm, loc)


def place(bm, loc, rot=None):
    if rot:
        bmesh.ops.rotate(bm, verts=bm.verts, cent=(0, 0, 0), matrix=Matrix.Rotation(rot[1], 3, rot[0]))
    bmesh.ops.translate(bm, vec=Vector(loc), verts=bm.verts)
    return bm


def profile(points_xz, half_width, bevel=0.0):
    bm = bmesh.new()
    left = [bm.verts.new((x, half_width, z)) for x, z in points_xz]
    right = [bm.verts.new((x, -half_width, z)) for x, z in points_xz]
    bm.faces.new(left)
    bm.faces.new(list(reversed(right)))
    count = len(points_xz)
    for i in range(count):
        j = (i + 1) % count
        bm.faces.new([left[j], left[i], right[i], right[j]])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    return chamfer(bm, bevel)


def quad(corners):
    bm = bmesh.new()
    bm.faces.new([bm.verts.new(c) for c in corners])
    return bm


def beam(start, end, thickness, width=None):
    start, end = Vector(start), Vector(end)
    axis = end - start
    bm = box((axis.length, width or thickness, thickness))
    rotation = axis.to_track_quat("X", "Z").to_matrix()
    bmesh.ops.rotate(bm, verts=bm.verts, cent=(0, 0, 0), matrix=rotation)
    bmesh.ops.translate(bm, vec=(start + end) / 2, verts=bm.verts)
    return bm


class Builder:
    """Collects parts into one mesh. With `blank`, the mesh carries UVs: a part added with `uv`, a factory that
    takes the part and returns (co, face) -> (u, v), is mapped by it; every other part sits on `blank`."""

    def __init__(self, blank=None):
        self.bm = bmesh.new()
        self.mats = []
        self.blank = blank
        self.uv = self.bm.loops.layers.uv.new("UVMap") if blank else None

    def add(self, part, mat, uv=None):
        if mat not in self.mats:
            self.mats.append(mat)
        index = self.mats.index(mat)
        mapping = None
        if uv:
            part.normal_update()
            mapping = uv(part)
        vmap = {v: self.bm.verts.new(v.co) for v in part.verts}
        for face in part.faces:
            made = self.bm.faces.new([vmap[v] for v in face.verts])
            made.material_index = index
            if self.uv:
                for loop, source in zip(made.loops, face.loops):
                    loop[self.uv].uv = mapping(source.vert.co, face) if mapping else self.blank
        part.free()
        return self

    def object(self, name, parent=None, loc=(0, 0, 0)):
        mesh = bpy.data.meshes.new(name)
        self.bm.to_mesh(mesh)
        self.bm.free()
        for mat in self.mats:
            mesh.materials.append(mat)
        obj = bpy.data.objects.new(name, mesh)
        bpy.context.scene.collection.objects.link(obj)
        obj.location = loc
        obj.parent = parent
        return obj


def empty(name, parent=None, loc=(0, 0, 0)):
    obj = bpy.data.objects.new(name, None)
    bpy.context.scene.collection.objects.link(obj)
    obj.location = loc
    obj.parent = parent
    return obj


def effect_anchors(root, anchors):
    """Effect anchor empties `fx_<name>` on root; anchors maps each name to (x forward, y left, z up) metres."""
    for name, loc in anchors.items():
        empty(f"fx_{name}", root, loc)


def descendants(root):
    return [root] + [child for child in root.children_recursive]


def part_key(obj):
    while obj is not None:
        match = PART_NODE.match(obj.name)
        if match:
            return match.group(1), int(match.group(2))
        obj = obj.parent
    return None


def stock(obj):
    key = part_key(obj)
    return key is None or key[1] == 0


def triangles(root):
    """Triangles of the root with its stock kit (part variant 0); art:check judges the heaviest kit."""
    total = 0
    for obj in descendants(root):
        if obj.type == "MESH" and stock(obj):
            total += sum(len(p.vertices) - 2 for p in obj.data.polygons)
    return total


BUDGETS = os.path.join(os.path.dirname(os.path.abspath(__file__)), "budgets.json")


def tris_budget(filename):
    with open(BUDGETS) as file:
        families = json.load(file)["families"]
    for family, budget in families.items():
        if filename in budget["assets"]:
            return family, budget.get("trisPerRoot")
    sys.exit(f"{filename} is not listed in any family of {BUDGETS}")


AO_ATTRIBUTE = "_ao"
AO_DISTANCE = 0.9
AO_SAMPLES = 48
AO_STRENGTH = 0.8
GROUND_SNAP = 0.15


def mesh_objects(roots):
    return [obj for root in roots for obj in descendants(root) if obj.type == "MESH"]


def ground_plane(meshes):
    lowest = min(corner[2] for obj in meshes for corner in (obj.matrix_world @ Vector(c) for c in obj.bound_box))
    if abs(lowest) > GROUND_SNAP:
        return None
    bm = box((60, 60, 0.2), (0, 0, -0.1))
    mesh = bpy.data.meshes.new("ao_ground")
    bm.to_mesh(mesh)
    bm.free()
    plane = bpy.data.objects.new("ao_ground", mesh)
    bpy.context.scene.collection.objects.link(plane)
    return plane


def bake_vertex_ao(roots, distance=AO_DISTANCE, samples=AO_SAMPLES, strength=AO_STRENGTH):
    """Cycles AO into the float vertex attribute `_ao` (1 = open, lower = occluded) of every mesh under `roots`.

    Each root is baked alone, over a ground plane when it rests on z = 0. The glTF exporter writes `_ao` as AO,
    which GLTFLoader exposes as the attribute `_ao`. Call it before `export`."""
    groups = [(meshes, meshes) for meshes in (mesh_objects([root]) for root in roots)]
    bake_vertex_ao_groups(groups, distance, samples, strength)


def bake_vertex_ao_groups(groups, distance=AO_DISTANCE, samples=AO_SAMPLES, strength=AO_STRENGTH, crease_safe=False):
    """Like `bake_vertex_ao` for (targets, occluders) pairs of mesh lists: only the targets receive `_ao`, and
    only the occluders (which include the targets) block light. Use it for parts that never coexist."""
    scene = bpy.context.scene
    scene.render.engine = "CYCLES"
    scene.cycles.device = "CPU"
    scene.cycles.samples = samples
    scene.cycles.use_denoising = False
    if scene.world is None:
        scene.world = bpy.data.worlds.new("ao_world")
    scene.world.light_settings.distance = distance
    everything = [obj for obj in scene.objects if obj.type == "MESH"]
    visibility = {obj: obj.hide_render for obj in everything}
    # Temporarily replace `glass` slots with Transparent BSDF during AO baking so windows never cast
    # pitch-black opaque AO onto door frames, pillars, or cabin interiors.
    glass_swaps = []
    trans_mat = None
    if crease_safe:
        trans_mat = bpy.data.materials.new("_ao_transparent_glass")
        trans_mat.use_nodes = True
        nt = trans_mat.node_tree
        nt.nodes.clear()
        out_n = nt.nodes.new("ShaderNodeOutputMaterial")
        tr_n = nt.nodes.new("ShaderNodeBsdfTransparent")
        nt.links.new(tr_n.outputs[0], out_n.inputs[0])
        seen_meshes = set()
        for obj in everything:
            mesh = obj.data
            if mesh in seen_meshes:
                continue
            seen_meshes.add(mesh)
            for idx, mat in enumerate(mesh.materials):
                if mat and mat.name == "glass":
                    glass_swaps.append((mesh, idx, mat))
                    mesh.materials[idx] = trans_mat
    bake_domain = "CORNER" if crease_safe else "POINT"
    for targets, occluders in groups:
        visible = set(occluders) | set(targets)
        for obj in everything:
            obj.hide_render = obj not in visible
        plane = ground_plane(list(visible))
        if plane:
            plane.hide_render = False
        meshes = list(dict.fromkeys(obj.data for obj in targets))
        for mesh in meshes:
            mesh.color_attributes.new("ao_bake", "FLOAT_COLOR", bake_domain)
            mesh.color_attributes.active_color = mesh.color_attributes["ao_bake"]
        bpy.ops.object.select_all(action="DESELECT")
        for obj in targets:
            obj.select_set(True)
        bpy.context.view_layer.objects.active = targets[0]
        bpy.ops.object.bake(type="AO", target="VERTEX_COLORS", use_clear=True)
        for mesh in meshes:
            store_ao(mesh, strength, from_corner=crease_safe)
        if plane:
            bpy.data.objects.remove(plane)
    for mesh, idx, mat in glass_swaps:
        mesh.materials[idx] = mat
    if trans_mat is not None:
        bpy.data.materials.remove(trans_mat)
    for obj, hidden in visibility.items():
        obj.hide_render = hidden


def bake_kit_ao(root):
    """AO for a root with part variants: the stock kit together, each variant over the stock kit minus its slot.

    Bakes `door_l` separately from `body` (so flush/inset door seams never self-occlude) and reduces face-corner
    AO via per-vertex max into the compact `POINT` `_ao` attribute so sharp door/jamb creases never darken outer panels.
    """
    meshes = [obj for obj in descendants(root) if obj.type == "MESH"]
    keys = {obj: part_key(obj) for obj in meshes}
    fitted_stock = [obj for obj in meshes if stock(obj)]
    doors = [obj for obj in fitted_stock if obj.name == "door_l"]
    non_doors = [obj for obj in fitted_stock if obj.name != "door_l"]
    groups = [(non_doors, non_doors)]
    if doors:
        # Bake hinged door_l with wheels/ground but without body jamb occlusion
        door_occ = [obj for obj in non_doors if obj.name != "body"] + doors
        groups.append((doors, door_occ))
    for slot, variant in sorted({key for key in keys.values() if key and key[1] > 0}):
        fitted = [obj for obj in meshes if keys[obj] == (slot, variant)]
        others = [obj for obj in fitted_stock if not keys[obj] or keys[obj][0] != slot]
        groups.append((fitted, others + fitted))
    bake_vertex_ao_groups(groups, crease_safe=True)


def arc(centre, radius, start=math.pi, stop=0.0, steps=6):
    cx, cz = centre
    return [
        (cx + radius * math.cos(a), cz + radius * math.sin(a))
        for a in (start + (stop - start) * i / steps for i in range(steps + 1))
    ]


def wheel_arch(axle, hub, radius, foot, steps=6):
    """A side-profile notch over the wheel at x = axle: a half circle about (axle, hub) down to the sill at foot."""
    return [(axle - radius, foot), *arc((axle, hub), radius, steps=steps), (axle + radius, foot)]


def well(axle, hub, radius, foot, half, steps=6):
    """The dark wheel well that fills a `wheel_arch` notch, `half` wide each side."""
    return profile([(axle + radius, foot), *arc((axle, hub), radius, 0.0, math.pi, steps), (axle - radius, foot)], half)


def tyre(radius, width, segments=16, bevel=0.045):
    """A tyre on the Y axis, its sidewalls chamfered."""
    return chamfer(cylinder(radius, width, segments, axis="Y"), bevel)


def lamp(builder, at, size, bezel, lens, facing=1, uv=None):
    """A lens of size (width, height) in a bezel 3 cm larger, on a face at x = at[0] looking along facing * X."""
    x, y, z = at
    width, height = size
    builder.add(box((0.03, width + 0.03, height + 0.03), (x + facing * 0.02, y, z), bevel=0.01), bezel)
    builder.add(box((0.03, width, height), (x + facing * 0.035, y, z), bevel=0.01), lens, uv)


def wraparound_tail(builder, side, rear, half_width, z, housing, lenses, mats, height=0.2, uv=None):
    """A tail cluster on the rear face at x = rear that wraps round the corner onto the side at half_width.

    housing is (centre y, width) of the trim housing; lenses are (centre y, width, material), the first one
    also wrapping round the side."""
    centre, width = housing
    builder.add(box((0.05, width, height + 0.06), (rear, side * centre, z), bevel=0.015), mats["trim"])
    side_housing = box((0.18, 0.04, height + 0.06), (rear + 0.08, side * (half_width - 0.005), z + 0.01), bevel=0.01)
    builder.add(side_housing, mats["trim"])
    for y, lens_width, mat in lenses:
        builder.add(box((0.03, lens_width, height), (rear - 0.02, side * y, z)), mat, uv)
    builder.add(box((0.14, 0.03, height), (rear + 0.08, side * (half_width + 0.02), z + 0.01)), lenses[0][2], uv)


def spoke(builder, y, side, start, end, width, mat):
    """A flat spoke on the wheel face at height y, from (radius, angle) start to end, facing out on side."""
    (r0, a0), (r1, a1) = start, end
    p0 = Vector((r0 * math.cos(a0), r0 * math.sin(a0)))
    p1 = Vector((r1 * math.cos(a1), r1 * math.sin(a1)))
    along = (p1 - p0).normalized()
    across = Vector((-along.y, along.x)) * width / 2
    corners = [p0 - across, p1 - across, p1 + across, p0 + across]
    if side > 0:
        corners.reverse()
    builder.add(quad([(c.x, y, c.y) for c in corners]), mat)


def wire_rim(builder, face, side, scale, mats, segments=10):
    """Wire Wheels on one wheel face: chrome ring, dark well, 16 laced spokes and a knock-off hub."""
    builder.add(cylinder(0.3 * scale, 0.014, segments, (0, face + side * 0.002, 0), axis="Y"), mats["chrome"])
    builder.add(cylinder(0.26 * scale, 0.012, segments, (0, face + side * 0.006, 0), axis="Y"), mats["tyre"])
    for i in range(16):
        angle = i * 2 * math.pi / 16
        twist = 0.5 if i % 2 else -0.5
        start, end = (0.05 * scale, angle), (0.25 * scale, angle + twist)
        spoke(builder, face + side * 0.014, side, start, end, 0.014 * scale, mats["chrome"])
    builder.add(cylinder(0.05 * scale, 0.04, 6, (0, face + side * 0.02, 0), axis="Y"), mats["chrome"])
    builder.add(box((0.18 * scale, 0.02, 0.035 * scale), (0, face + side * 0.04, 0)), mats["chrome"])


def big_wing(builder, x, z, width, wing_mat, post_mat):
    """Big Wing: a tall two-post wing with end plates, its posts standing at (x, z)."""
    for y in (width * 0.32, -width * 0.32):
        builder.add(box((0.12, 0.05, 0.34), (x + 0.04, y, z + 0.17)), post_mat)
    builder.add(box((0.44, width + 0.1, 0.06), (x - 0.02, 0, z + 0.36), rot=("Y", 0.2)), wing_mat)
    for y in (width / 2 + 0.07, -(width / 2 + 0.07)):
        builder.add(box((0.48, 0.04, 0.22), (x - 0.02, y, z + 0.34)), wing_mat)


def store_ao(mesh, strength, from_corner=False):
    baked = mesh.color_attributes["ao_bake"]
    values = [0.0] * (len(baked.data) * 4)
    baked.data.foreach_get("color", values)
    if AO_ATTRIBUTE in mesh.attributes:
        mesh.attributes.remove(mesh.attributes[AO_ATTRIBUTE])
    ao = mesh.attributes.new(AO_ATTRIBUTE, "FLOAT", "POINT")
    if from_corner:
        v_max = [0.0] * len(mesh.vertices)
        v_seen = [False] * len(mesh.vertices)
        for li, loop in enumerate(mesh.loops):
            vi = loop.vertex_index
            val = min(1.0, values[li * 4])
            if not v_seen[vi] or val > v_max[vi]:
                v_max[vi] = val
                v_seen[vi] = True
        ao.data.foreach_set("value", [1 - strength * (1 - (v if seen else 1.0)) for v, seen in zip(v_max, v_seen)])
    else:
        ao.data.foreach_set("value", [1 - strength * (1 - min(1.0, values[i])) for i in range(0, len(values), 4)])
    mesh.color_attributes.remove(baked)


def export(roots, filename, texcoords=False):
    family, budget = tris_budget(filename)
    over = False
    for root in roots:
        count = triangles(root)
        flag = "" if budget is None or count <= budget else f"  OVER BUDGET ({family} {budget})"
        over = over or bool(flag)
        print(f"{filename}: {root.name} {count} tris{flag}")
    if over:
        sys.exit(f"{filename} is over the {family} budget in {BUDGETS}; not exported")
    bpy.ops.object.select_all(action="DESELECT")
    for root in roots:
        for obj in descendants(root):
            obj.select_set(True)
    path = os.path.abspath(os.path.join(output_dir(), filename))
    os.makedirs(os.path.dirname(path), exist_ok=True)
    bpy.ops.export_scene.gltf(
        filepath=path,
        export_format="GLB",
        use_selection=True,
        export_texcoords=texcoords,
        export_normals=False,
        export_yup=True,
        export_apply=True,
        export_extras=False,
        export_animations=False,
        export_attributes=True,
    )
    print(f"wrote {path} ({os.path.getsize(path)} bytes)")


def decal(origin, right, up, points):
    origin, right, up = Vector(origin), Vector(right), Vector(up)
    return quad([origin + right * u + up * v for u, v in points])


def rect(u0, v0, u1, v1):
    return [(u0, v0), (u1, v0), (u1, v1), (u0, v1)]


def stroke(a, b, width):
    a, b = Vector(a), Vector(b)
    side = (b - a).normalized()
    normal = Vector((-side.y, side.x)) * width / 2
    return [tuple(a - normal), tuple(b - normal), tuple(b + normal), tuple(a + normal)]


LETTERS = {
    "T": lambda w, h, t: [rect(0, h - t, w, h), rect(w / 2 - t / 2, 0, w / 2 + t / 2, h - t)],
    "A": lambda w, h, t: [
        rect(0, 0, t, h - t),
        rect(w - t, 0, w, h - t),
        rect(0, h - t, w, h),
        rect(t, h * 0.42, w - t, h * 0.42 + t),
    ],
    "X": lambda w, h, t: [stroke((0, 0), (w, h), t * 1.1), stroke((0, h), (w, 0), t * 1.1)],
    "I": lambda w, h, t: [rect(w / 2 - t / 2, 0, w / 2 + t / 2, h)],
}


def lettering(text, origin, right, up, height, builder, mat):
    width, thick, gap = height * 0.7, height * 0.24, height * 0.22
    widths = [thick * 2 if ch == "I" else width for ch in text]
    total = sum(widths) + gap * (len(text) - 1)
    cursor = -total / 2
    for ch, w in zip(text, widths):
        for poly in LETTERS[ch](w, height, thick):
            shifted = [(u + cursor, v - height / 2) for u, v in poly]
            builder.add(decal(origin, right, up, shifted), mat)
        cursor += w + gap
