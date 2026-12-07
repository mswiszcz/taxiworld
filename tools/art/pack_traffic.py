"""Traffic cars from the Poly Pro Universe pack, one root per variant in the frame of tools/art/vehicles.py.

Usage: Blender --background --factory-startup --python tools/art/pack_traffic.py -- client/public/models
Reads the pack from 3dmodels/package/src of the main checkout and writes traffic_pack.glb. The client samples the
pack atlas T_SimpligonUniverse_03_A through the exported UVs; paint and lamp faces sit on a white texel so their
material colour (or the per-car tint for `paint_body`) shows unchanged. Glass is `glazing` over the window gradient of
tools/art/vehicle_atlas.py, painted into an unused corner of the pack atlas, which is written as
pack_vehicles-{1024,512}.ktx2 next to the models directory.
"""

import math
import os
import subprocess
import sys
import tempfile

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

import bmesh  # noqa: E402
import bpy  # noqa: E402
import numpy as np  # noqa: E402
import vehicle_atlas  # noqa: E402
from mathutils import Matrix, Vector  # noqa: E402
from mathutils.bvhtree import BVHTree  # noqa: E402

from common import bake_vertex_ao, empty, export, material, output_dir, reset_scene  # noqa: E402

HERE = os.path.dirname(os.path.abspath(__file__))
CARS = {
    "sedan": "SM_Vehicle_Land_Sedan_01",
    "hatchback": "SM_Vehicle_Land_Hatchback",
    "van": "SM_Vehicle_Land_Van",
    "estate": "SM_Vehicle_Land_SUV",
    "compact": "SM_Vehicle_Land_Sedan_EV",
}
CORNERS = ("fl", "fr", "rl", "rr")
TRIS_PER_ROOT = 5000
SWATCH_MARGIN = 4
SWATCH_SEARCH = 96
DETAIL_SPAN = 24
VIEW_DIRECTIONS = 256
RAY_LIFT = 0.002
PLANAR_ANGLE = 1.0
TWIN_GAP = 0.01
TRIM_DARKEST = 64
WHEEL_SEGMENTS = 16
WHEEL_PROFILE = (
    ("tyre", [(1.0, -0.5), (1.0, 0.5)]),
    ("tyre", [(1.0, 0.5), (0.7, 0.5)]),
    ("rim", [(0.7, 0.5), (0.64, 0.42)]),
    ("rim", [(0.64, 0.42), (0.24, 0.42)]),
    ("hub", [(0.24, 0.42), (0.0, 0.46)]),
)
MATERIALS = ("body", "paint_body", "glazing", "light_head", "light_brake")
GLASS_SCALE = 8
KTX2_SIZES = (1024, 512)


def pack_source():
    git = subprocess.run(
        ["git", "rev-parse", "--path-format=absolute", "--git-common-dir"],
        cwd=HERE,
        capture_output=True,
        text=True,
        check=True,
    )
    return os.path.join(os.path.dirname(git.stdout.strip()), "3dmodels", "package", "src")


def pixels(path):
    image = bpy.data.images.load(path)
    width, height = image.size
    flat = np.empty(width * height * 4, np.float32)
    image.pixels.foreach_get(flat)
    bpy.data.images.remove(image)
    rgb = np.round(flat.reshape(height, width, 4)[:, :, :3] * 255).astype(np.int32)
    return rgb[:, :, 0] << 16 | rgb[:, :, 1] << 8 | rgb[:, :, 2]


def rgb(key):
    return (key >> 16) & 255, (key >> 8) & 255, key & 255


class Atlas:
    """The pack's colour atlas and its emissive mask, addressed by texel (column, row from the bottom) as UVs run."""

    def __init__(self, colour, emissive):
        self.key = pixels(colour)
        self.glow = pixels(emissive)
        self.size = self.key.shape[0]
        self.uniform = self.flat_within(SWATCH_MARGIN)
        self.white = self.white_point()
        self.glass = self.reserve_glass()

    def flat_within(self, margin):
        key = self.key
        rows = np.ones_like(key, bool)
        for dx in range(-margin, margin + 1):
            if dx:
                rows &= key == np.roll(key, -dx, 1)
        flat = rows.copy()
        for dy in range(-margin, margin + 1):
            if dy:
                flat &= np.roll(rows, -dy, 0) & (key == np.roll(key, -dy, 0))
        return flat

    def white_point(self):
        white = (self.key == 0xFFFFFF).astype(np.int32)
        table = np.pad(white.cumsum(0).cumsum(1), ((1, 0), (1, 0)))
        for side in (256, 192, 128, 96, 64, 48, 32):
            block = table[side:, side:] - table[:-side, side:] - table[side:, :-side] + table[:-side, :-side]
            rows, cols = np.nonzero(block == side * side)
            if len(rows):
                print(f"white texel block {side}px at column {cols[0]}, row {rows[0]}")
                return self.uv(cols[0] + side // 2, rows[0] + side // 2)
        sys.exit("the pack atlas has no white block")

    def reserve_glass(self):
        """A block of the atlas's fill colour, unused by any swatch, for the window gradient and its gutter: (column,
        row, width, height) of the cell. Swatch searches never land in it."""
        _, _, width, height = (v * GLASS_SCALE for v in vehicle_atlas.CELLS["glass"])
        gutter = vehicle_atlas.GUTTER * GLASS_SCALE
        keys, counts = np.unique(self.key, return_counts=True)
        fill = (self.key == keys[np.argmax(counts)]).astype(np.int32)
        table = np.pad(fill.cumsum(0).cumsum(1), ((1, 0), (1, 0)))
        w, h = width + 2 * gutter, height + 2 * gutter
        block = table[h:, w:] - table[:-h, w:] - table[h:, :-w] + table[:-h, :-w]
        rows, cols = np.nonzero(block == w * h)
        if not len(rows):
            sys.exit("the pack atlas has no room for the window gradient")
        row, col = rows[0], cols[0]
        self.uniform[row : row + h, col : col + w] = False
        print(f"window gradient at column {col + gutter}, row {row + gutter}")
        return col + gutter, row + gutter, width, height

    def glass_uv(self, s, t):
        col, row, width, height = self.glass
        s, t = min(max(s, 0.0), 1.0), min(max(t, 0.0), 1.0)
        return (col + 0.5 + s * (width - 1)) / self.size, (row + 0.5 + t * (height - 1)) / self.size

    def write(self, colour, textures):
        """The pack atlas with the window gradient (and its edge texels as gutter) painted in, as KTX2."""
        image = bpy.data.images.load(colour)
        size = image.size[0]
        flat = np.empty(size * size * 4, np.float32)
        image.pixels.foreach_get(flat)
        texels = flat.reshape(size, size, 4)
        col, row, width, height = self.glass
        gutter = vehicle_atlas.GUTTER * GLASS_SCALE
        grey = np.array(
            [[vehicle_atlas.glass((i + 0.5) / width, (j + 0.5) / height) for i in range(width)] for j in range(height)]
        )
        grey = np.pad(grey, gutter, mode="edge")
        texels[row - gutter : row + height + gutter, col - gutter : col + width + gutter, :3] = grey[:, :, None]
        image.pixels.foreach_set(texels.ravel())
        os.makedirs(textures, exist_ok=True)
        with tempfile.TemporaryDirectory() as scratch:
            png = os.path.join(scratch, "pack_vehicles.png")
            image.filepath_raw = png
            image.file_format = "PNG"
            image.save()
            for side in KTX2_SIZES:
                path = os.path.join(textures, f"pack_vehicles-{side}.ktx2")
                subprocess.run([vehicle_atlas.KTX2_ENCODER, "color-uastc", png, path, str(side)], check=True)
                print(f"wrote {path} ({os.path.getsize(path)} bytes)")
        bpy.data.images.remove(image)

    def texel(self, uv):
        n = self.size
        return min(n - 1, max(0, int((uv[0] % 1.0) * n))), min(n - 1, max(0, int((uv[1] % 1.0) * n)))

    def uv(self, col, row):
        return (col + 0.5) / self.size, (row + 0.5) / self.size

    def colour(self, uv):
        col, row = self.texel(uv)
        return int(self.key[row, col])

    def emission(self, uv):
        col, row = self.texel(uv)
        return rgb(int(self.glow[row, col]))

    def inside(self, uv, key):
        col, row = self.texel(uv)
        return bool(self.uniform[row, col]) and int(self.key[row, col]) == key

    def swatch_point(self, uv, key):
        """The nearest texel to uv that lies at least SWATCH_MARGIN texels inside a swatch of colour key."""
        col, row = self.texel(uv)
        r, n = SWATCH_SEARCH, self.size
        c0, r0 = max(0, col - r), max(0, row - r)
        window = self.uniform[r0 : row + r + 1, c0 : col + r + 1] & (
            self.key[r0 : row + r + 1, c0 : col + r + 1] == key
        )
        rows, cols = np.nonzero(window)
        if not len(rows):
            return None
        best = np.argmin((rows + r0 - row) ** 2 + (cols + c0 - col) ** 2)
        return self.uv(min(n - 1, cols[best] + c0), min(n - 1, rows[best] + r0))


def face_uv(face, layer):
    loops = face.loops
    return (sum(lp[layer].uv.x for lp in loops) / len(loops), sum(lp[layer].uv.y for lp in loops) / len(loops))


def set_uv(face, layer, uv):
    for loop in face.loops:
        loop[layer].uv = uv


def import_car(path):
    before = set(bpy.data.objects)
    bpy.ops.import_scene.fbx(filepath=path)
    objects = [obj for obj in bpy.data.objects if obj not in before]
    turn = Matrix.Rotation(math.pi / 2, 4, "Z")
    parts = {}
    for obj in objects:
        mesh = obj.data.copy()
        mesh.transform(turn @ obj.matrix_world)
        parts[obj.name] = mesh
    for obj in objects:
        bpy.data.objects.remove(obj)
    return parts


def glass_slots(mesh):
    return {i for i, mat in enumerate(mesh.materials) if mat and "Glass" in mat.name}


def body_mesh(parts, stem):
    """Body, doors, trunk, plates and glass merged; integer face layer `glass` marks the glass faces."""
    bm = bmesh.new()
    uv = bm.loops.layers.uv.new("UVMap")
    glass = bm.faces.layers.int.new("glass")
    for name, mesh in parts.items():
        if "_Wheel_" in name or name.endswith("_SteeringWheel"):
            continue
        part = bmesh.new()
        part.from_mesh(mesh)
        source_uv = part.loops.layers.uv.active
        slots = glass_slots(mesh)
        made = {v: bm.verts.new(v.co) for v in part.verts}
        for face in part.faces:
            try:
                copy = bm.faces.new([made[v] for v in face.verts])
            except ValueError:
                continue
            copy[glass] = 1 if face.material_index in slots else 0
            for loop, src in zip(copy.loops, face.loops):
                loop[uv].uv = src[source_uv].uv
        part.free()
    bmesh.ops.remove_doubles(bm, verts=list(bm.verts), dist=1e-5)
    print(f"{stem}: {len(bm.faces)} body faces before culling")
    return bm


def wheel_spots(parts):
    spots = {}
    for name, mesh in parts.items():
        if "_Wheel_" not in name:
            continue
        corner = name.rsplit("_Wheel_", 1)[1].lower()
        xs, ys, zs = zip(*(v.co for v in mesh.vertices))
        centre = Vector(((min(xs) + max(xs)) / 2, (min(ys) + max(ys)) / 2, (min(zs) + max(zs)) / 2))
        spots[corner] = (centre, (max(zs) - min(zs)) / 2, max(ys) - min(ys), mesh)
    return spots


def wheel_colours(atlas, mesh, centre, radius):
    """The atlas colour (key, uv) covering the largest area of the tread, the rim and the hub of a pack wheel."""
    side = 1 if centre.y > 0 else -1
    areas = {"tyre": {}, "rim": {}, "hub": {}}
    uv_layer = mesh.uv_layers.active.data
    for poly in mesh.polygons:
        normal, middle = poly.normal, poly.center - centre
        if abs(normal.y) < 0.3:
            band = "tyre"
        elif normal.y * side > 0.7:
            reach = math.hypot(middle.x, middle.z) / radius
            band = "hub" if reach < 0.3 else "rim" if reach < 0.75 else "tyre"
        else:
            continue
        loops = [uv_layer[i].uv for i in poly.loop_indices]
        uv = (sum(u.x for u in loops) / len(loops), sum(u.y for u in loops) / len(loops))
        key = atlas.colour(uv)
        area, _ = areas[band].get(key, (0.0, uv))
        areas[band][key] = (area + poly.area, uv)
    picks = {}
    for band, found in areas.items():
        key, (_, uv) = max(found.items(), key=lambda item: item[1][0])
        picks[band] = atlas.swatch_point(uv, key) or uv
    return picks


def wheel_mesh(name, radius, width, picks):
    """A lathed wheel on the Y axis, its rim facing +Y and its inner side open: WHEEL_PROFILE over 16 segments."""
    bm = bmesh.new()
    uv = bm.loops.layers.uv.new("UVMap")
    angles = [2 * math.pi * i / WHEEL_SEGMENTS for i in range(WHEEL_SEGMENTS)]
    for band, ((r0, y0), (r1, y1)) in WHEEL_PROFILE:
        outward = Vector((y1 - y0, r0 - r1)).normalized()
        rings = []
        for r, y in ((r0, y0), (r1, y1)):
            if r == 0:
                rings.append([bm.verts.new((0, y * width, 0))])
            else:
                rings.append(
                    [bm.verts.new((r * radius * math.cos(a), y * width, r * radius * math.sin(a))) for a in angles]
                )
        for i, angle in enumerate(angles):
            j = (i + 1) % WHEEL_SEGMENTS
            ring = [rings[0][i], rings[0][j]] + [rings[1][k] for k in ((j, i) if len(rings[1]) > 1 else (0,))]
            face = bm.faces.new(ring)
            face.normal_update()
            want = Vector((outward.x * math.cos(angle), outward.y, outward.x * math.sin(angle)))
            if face.normal.dot(want) < 0:
                face.normal_flip()
            set_uv(face, uv, picks[band])
    bmesh.ops.remove_doubles(bm, verts=list(bm.verts), dist=1e-6)
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    mesh.materials.append(material("body", "#FFFFFF", 0.6))
    return mesh


def fibonacci_sphere(count):
    golden = math.pi * (3 - math.sqrt(5))
    points = []
    for i in range(count):
        z = 1 - 2 * (i + 0.5) / count
        r = math.sqrt(1 - z * z)
        points.append(Vector((r * math.cos(golden * i), r * math.sin(golden * i), z)))
    return points


def occluders(bm, wheels):
    """One BVH of the body, its glass treated as opaque, and the wheels at their spots."""
    scene = bm.copy()
    for mesh, matrices in wheels:
        for matrix in matrices:
            part = bmesh.new()
            part.from_mesh(mesh)
            part.transform(matrix)
            made = {v: scene.verts.new(v.co) for v in part.verts}
            for face in part.faces:
                scene.faces.new([made[v] for v in face.verts])
            part.free()
    tree = BVHTree.FromBMesh(scene)
    scene.free()
    return tree


def seen(tree, face, directions, normal):
    """True when a ray leaves some point of the face, on the side `normal` points to, without hitting the car."""
    middle = face.calc_center_median()
    corners = [v.co for v in face.verts]
    edges = [(a + b) / 2 for a, b in zip(corners, corners[1:] + corners[:1])]
    points = [middle] + [middle.lerp(p, reach) for p in corners + edges for reach in (0.5, 0.97)]
    facing = [d for d in directions if d.dot(normal) > 0.02]
    for point in points:
        origin = point + normal * RAY_LIFT
        for direction in facing:
            if tree.ray_cast(origin, direction, 50.0)[0] is None:
                return True
    return False


def cull_hidden(bm, wheels, stem):
    """Deletes every face that no outside view reaches with glass opaque: seats, dashboard, inner panels. A face
    seen only from its back (the pack draws both sides; some lamp lenses face inward) is turned round instead,
    unless an outward twin lies within TWIN_GAP behind it (the SUV's glass is two shells)."""
    bm.normal_update()
    tree = occluders(bm, wheels)
    directions = fibonacci_sphere(VIEW_DIRECTIONS)
    hidden, turned = [], []
    for face in bm.faces:
        if seen(tree, face, directions, face.normal):
            continue
        back = -face.normal
        twin = tree.ray_cast(face.calc_center_median() + back * 1e-4, back, TWIN_GAP)[0] is not None
        (turned if not twin and seen(tree, face, directions, back) else hidden).append(face)
    for face in turned:
        face.normal_flip()
    bmesh.ops.delete(bm, geom=hidden, context="FACES")
    print(f"{stem}: culled {len(hidden)} hidden faces, turned {len(turned)}, {len(bm.faces)} left")


def classify(bm, atlas, stem):
    """Material slots by MATERIALS: glass → glazing, the body colour covering the largest area → paint_body (dark
    trim greys never count: an SUV's cladding outsizes its paint), lit lamps → lights."""
    uv = bm.loops.layers.uv.active
    glass = bm.faces.layers.int["glass"]
    areas = {}
    for face in bm.faces:
        key = atlas.colour(face_uv(face, uv))
        if not face[glass] and max(rgb(key)) >= TRIM_DARKEST:
            areas[key] = areas.get(key, 0.0) + face.calc_area()
    paint = max(areas, key=areas.get)
    print(f"{stem}: paint swatch #{paint:06X} covers {areas[paint]:.1f} m2")
    xs = [v.co.x for v in bm.verts]
    middle = (min(xs) + max(xs)) / 2
    for face in bm.faces:
        centre = face_uv(face, uv)
        if face[glass]:
            slot = "glazing"
        elif atlas.colour(centre) == paint:
            slot = "paint_body"
        else:
            slot = lamp(atlas.emission(centre), face.calc_center_median().x > middle) or "body"
        face.material_index = MATERIALS.index(slot)


def glaze(bm, atlas):
    """Maps each pane onto the window gradient as vehicles.py did: faces looking mostly along X project over (y, z),
    along Y over (x, z), straight up over (y, x); a pane is the glazing faces joined by edges that look the same way."""
    uv = bm.loops.layers.uv.active
    slot = MATERIALS.index("glazing")
    panes = {face for face in bm.faces if face.material_index == slot}

    def facing(face):
        n = face.normal
        axis = 2 if abs(n.z) > 0.9 else 0 if abs(n.x) > abs(n.y) else 1
        return axis, n[axis] > 0

    left = set(panes)
    while left:
        start = left.pop()
        key, pane, stack = facing(start), [start], [start]
        while stack:
            for edge in stack.pop().edges:
                for other in edge.link_faces:
                    if other in left and facing(other) == key:
                        left.discard(other)
                        pane.append(other)
                        stack.append(other)
        a, b = {0: (1, 2), 1: (0, 2), 2: (1, 0)}[key[0]]
        corners = [v.co for face in pane for v in face.verts]
        lo = [min(c[i] for c in corners) for i in (a, b)]
        span = [max(c[i] for c in corners) - lo[k] or 1.0 for k, i in enumerate((a, b))]
        for face in pane:
            for loop in face.loops:
                co = loop.vert.co
                loop[uv].uv = atlas.glass_uv((co[a] - lo[0]) / span[0], (co[b] - lo[1]) / span[1])


def settle(bm, atlas, stem):
    """Faces of every slot but `body` and `glazing` sit on the white texel; `body` faces keep their swatch,
    SWATCH_MARGIN texels off its edges."""
    uv = bm.loops.layers.uv.active
    moved = 0
    for face in bm.faces:
        if MATERIALS[face.material_index] == "glazing":
            continue
        if MATERIALS[face.material_index] != "body":
            set_uv(face, uv, atlas.white)
        else:
            moved += keep_inside_swatch(face, uv, atlas, face_uv(face, uv))
    print(f"{stem}: {moved} faces moved off swatch edges")


def lamp(emission, front):
    r, g, b = emission
    if front and min(r, g, b) > 180:
        return "light_head"
    if not front and r > 150 and g < 90 and b < 90:
        return "light_brake"
    return None


def keep_inside_swatch(face, uv, atlas, centre):
    """Collapses a face drawn from one flat swatch onto a texel at least SWATCH_MARGIN inside it. Faces spanning
    real texture detail (plates, grilles) stay as they are."""
    loops = [tuple(lp[uv].uv) for lp in face.loops]
    key = atlas.colour(centre)
    if all(atlas.inside(point, key) for point in loops + [centre]):
        return 0
    span = max(math.hypot(u - centre[0], v - centre[1]) for u, v in loops) * atlas.size
    if span > DETAIL_SPAN:
        return 0
    keys = [atlas.colour(point) for point in loops + [centre]]
    key = max(set(keys), key=keys.count)
    point = atlas.swatch_point(centre, key)
    if point is None:
        return 0
    set_uv(face, uv, point)
    return 1


def planar_merge(bm, budget, stem):
    """Merges near-coplanar faces that share a material and UVs, a change the chase camera cannot see."""
    tris = sum(len(f.verts) - 2 for f in bm.faces)
    if tris <= budget:
        return
    bmesh.ops.dissolve_limit(
        bm,
        angle_limit=math.radians(PLANAR_ANGLE),
        verts=list(bm.verts),
        edges=list(bm.edges),
        delimit={"MATERIAL", "UV"},
    )
    bmesh.ops.triangulate(bm, faces=list(bm.faces))
    print(f"{stem}: {tris} → {len(bm.faces)} tris after planar merge")


def collapse(obj, budget, atlas):
    """Collapses edges evenly until the body fits the budget, then settles the UVs the collapse moved. Vertices on
    open edges and on material borders stay put: collapsing them tears notches into panel rims and drags paint over
    trim, as at the hatchback's rear arch."""
    tris = sum(len(p.vertices) - 2 for p in obj.data.polygons)
    if tris <= budget:
        return
    faces, slots = {}, {}
    for poly in obj.data.polygons:
        for key in poly.edge_keys:
            faces[key] = faces.get(key, 0) + 1
        for i in poly.vertices:
            slots.setdefault(i, set()).add(poly.material_index)
    rims = {i for key, count in faces.items() if count == 1 for i in key}
    borders = {i for i, used in slots.items() if len(used) > 1}
    group = obj.vertex_groups.new(name="rims")
    group.add(sorted(rims | borders), 1.0, "REPLACE")
    modifier = obj.modifiers.new("collapse", "DECIMATE")
    modifier.decimate_type = "COLLAPSE"
    modifier.ratio = budget / tris * 0.995
    modifier.use_collapse_triangulate = True
    modifier.vertex_group = group.name
    modifier.invert_vertex_group = True
    reduced = bpy.data.meshes.new_from_object(obj.evaluated_get(bpy.context.evaluated_depsgraph_get()))
    obj.modifiers.clear()
    old, obj.data = obj.data, reduced
    bpy.data.meshes.remove(old)
    reduced.name = obj.name
    bm = bmesh.new()
    bm.from_mesh(reduced)
    settle(bm, atlas, obj.name)
    bm.to_mesh(reduced)
    bm.free()
    print(f"{obj.name}: {tris} → {sum(len(p.vertices) - 2 for p in reduced.polygons)} tris after collapse")


def car(variant, stem, atlas, source):
    parts = import_car(os.path.join(source, "FBX", "Individual Assets", "Vehicle", "Land", f"{stem}.fbx"))
    spots = wheel_spots(parts)
    body = body_mesh(parts, stem)
    xs = [v.co.x for v in body.verts]
    ys = [v.co.y for v in body.verts]
    ground = min(centre.z - radius for centre, radius, _, _ in spots.values())
    shift = Vector((-(min(xs) + max(xs)) / 2, -(min(ys) + max(ys)) / 2, -ground))
    bmesh.ops.translate(body, vec=shift, verts=list(body.verts))
    _, radius, width, _ = spots["fl"]
    centre_fl, _, _, source_wheel = spots["fl"]
    wheel = wheel_mesh(f"{variant}_wheel", radius, width, wheel_colours(atlas, source_wheel, centre_fl, radius))
    placed = {corner: spot[0] + shift for corner, spot in spots.items()}
    flip = Matrix.Rotation(math.pi, 4, "Z")
    matrices = [Matrix.Translation(placed[c]) @ (flip if c[1] == "r" else Matrix()) for c in CORNERS]
    cull_hidden(body, [(wheel, matrices)], stem)
    classify(body, atlas, stem)
    glaze(body, atlas)
    settle(body, atlas, stem)
    budget = TRIS_PER_ROOT - 4 * sum(len(p.vertices) - 2 for p in wheel.polygons)
    planar_merge(body, budget, stem)
    for mesh in parts.values():
        bpy.data.meshes.remove(mesh)

    root = empty(variant)
    mesh = bpy.data.meshes.new(f"{variant}_body")
    body.to_mesh(mesh)
    body.free()
    mesh.attributes.remove(mesh.attributes["glass"])
    for slot in MATERIALS:
        mesh.materials.append(slot_material(slot))
    obj = bpy.data.objects.new(f"{variant}_body", mesh)
    bpy.context.scene.collection.objects.link(obj)
    obj.parent = root
    collapse(obj, budget, atlas)
    for corner in CORNERS:
        side = corner[1]
        at = placed[corner]
        parent = empty(f"{variant}_steer_f{side}", root, tuple(at)) if corner[0] == "f" else root
        node = bpy.data.objects.new(f"{variant}_wheel_{corner}", wheel)
        bpy.context.scene.collection.objects.link(node)
        node.parent = parent
        node.location = (0, 0, 0) if corner[0] == "f" else tuple(at)
        node.rotation_euler = (0, 0, math.pi if side == "r" else 0)
    return root


def slot_material(slot):
    return {
        "body": lambda: material("body", "#FFFFFF", 0.6),
        "paint_body": lambda: material("paint_body", "#FFFFFF", 0.35, 0.1),
        "glazing": lambda: material("glazing", "#3A5570", 0.15),
        "light_head": lambda: material("light_head", "#FFF6D8", 0.3, emission="#FFF0C0", strength=1.5),
        "light_brake": lambda: material("light_brake", "#C0101A", 0.4, emission="#FF2A2A", strength=0.3),
    }[slot]()


def build():
    reset_scene()
    source = pack_source()
    textures = os.path.join(source, "Textures")
    atlas = Atlas(
        os.path.join(textures, "T_SimpligonUniverse_03_A.png"),
        os.path.join(textures, "T_SimpligonUniverse_03_Emissive.png"),
    )
    atlas.write(
        os.path.join(textures, "T_SimpligonUniverse_03_A.png"),
        os.path.join(os.path.dirname(os.path.abspath(output_dir())), "textures"),
    )
    roots = [car(variant, stem, atlas, source) for variant, stem in CARS.items()]
    bake_vertex_ao(roots)
    export(roots, "traffic_pack.glb", texcoords=True)


if __name__ == "__main__":
    build()
