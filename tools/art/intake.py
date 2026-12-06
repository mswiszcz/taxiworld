"""Model intake: one Tripo GLB in, one game-ready GLB out, checked against tools/art/budgets.json.

Run: Blender --background --factory-startup --python tools/art/intake.py -- <input.glb> [options]
     npm run art:intake -- tools/art/tripo/models/body_base_male.glb

The asset name is the file name and must be in the Tripo Queue (`intake_core.QUEUE`). The pure rules live in
`intake_core.py`; the delivery checklist is docs/art/Model Delivery.md.

Every asset: import, stand it in the contract frame (+X forward, Z up, feet on z = 0), decimate to the family budget,
unwrap into its slot of the shared atlas and bake the Tripo base colour there (Cycles Emit), rename to the contract and
export `<out>/models/<name>.glb` with UVs and an untextured white material. The atlas is `<source>/<atlas>_atlas.png`,
encoded to `<out>/textures/<atlas>-{1024,512,256}.ktx2` for the character kit.

Bodies: scaled to 1.75 m (male) or 1.68 m (female), facing checked, 18-bone armature fitted from the mesh, rigid
segment weights, expression and eye and mouth preset shape keys when the file carries the face parts `eye_l`, `eye_r`,
`brow_l`, `brow_r` and `mouth`, nose preset keys when it carries the optional `nose`, and mitten-hand shape keys. Pieces
(hair, hats, tops, ...) are delivered already fitted on the base body; they are checked against it, then weighted to the
same skeleton. A piece fitted on the male body is also refitted to the female skeleton as `<name>_f.glb`; with
`--body female` intake writes only `<name>_f.glb`. Animals are staged to `<source>/animals/<name>.glb`.
"""

import argparse
import json
import math
import os
import re
import shutil
import subprocess
import sys

import bmesh
import bpy
import numpy as np
from mathutils import Matrix, Vector

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

import intake_core as core  # noqa: E402
from contract import art_check, publish, staging  # noqa: E402
from common import BUDGETS, descendants, hex_color, reset_scene, triangles  # noqa: E402

REPO = os.path.abspath(os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", ".."))
PAD = 6
MARGIN = 4
UNBAKED = (0.18, 0.18, 0.18, 1.0)
KTX2_SIZES = (1024, 512, 256)
KTX2_ENCODER = os.path.join(REPO, "tools", "art", "ktx2.sh")
POINT_LIMIT = 60000
BAKE_LIMIT = 60000
SURFACE_LIMIT = 6000
FACE_COLOURS = {"eye": "#141418", "brow": "#2A1A12", "mouth": "#5A1E1E", "nose": "#FFFFFF"}
FACE_PART = re.compile(rf"^({'|'.join((*core.FACE_PARTS, core.NOSE))})(\.\d+)?$")


def fail(message):
    sys.exit(f"intake: {message}")


def parse():
    argv = sys.argv[sys.argv.index("--") + 1 :] if "--" in sys.argv else []
    parser = argparse.ArgumentParser(prog="intake")
    parser.add_argument("input", help="the Tripo GLB; its file name is the asset name")
    parser.add_argument("--out", default=os.path.join(REPO, "client", "public"), help="public root: models/ and textures/")
    parser.add_argument("--source", default=os.path.join(REPO, "tools", "art", "source"), help="atlas PNGs")
    parser.add_argument("--facing", default="-Y", choices=sorted(core.FACING_TURN), help="where the model looks in Blender after import")
    parser.add_argument("--body", default="male", choices=("male", "female"), help="base body a piece was fitted on")
    parser.add_argument("--height", type=float, help="animals: height in metres")
    return parser.parse_args(argv)


def select_only(*objects, active=None):
    bpy.ops.object.select_all(action="DESELECT")
    for obj in objects:
        obj.select_set(True)
    bpy.context.view_layer.objects.active = active or objects[0]


def import_meshes(path):
    """Import a GLB and return its meshes unparented, with the node transforms baked into the vertices."""
    before = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=path)
    fresh = [obj for obj in bpy.data.objects if obj not in before]
    meshes = [obj for obj in fresh if obj.type == "MESH"]
    for obj in meshes:
        world = obj.matrix_world.copy()
        obj.parent = None
        obj.data.transform(world)
        obj.matrix_world = Matrix.Identity(4)
    for obj in fresh:
        if obj not in meshes:
            bpy.data.objects.remove(obj)
    if not meshes:
        fail(f"{path} has no mesh")
    return meshes


def triangle_corners(mesh):
    mesh.calc_loop_triangles()
    vertices = np.empty(len(mesh.vertices) * 3, dtype=np.float64)
    mesh.vertices.foreach_get("co", vertices)
    corners = np.empty(len(mesh.loop_triangles) * 3, dtype=np.int64)
    mesh.loop_triangles.foreach_get("vertices", corners)
    return vertices.reshape(-1, 3)[corners.reshape(-1, 3)]


def points_of(objects):
    """POINT_LIMIT surface points spread by area over the objects' triangles, however many triangles they have, so a
    slice through a large low-poly triangle is sampled across its full width and a raw scan costs no more than a kit
    mesh. Seeded, so a delivery always gives the same landmarks."""
    corners = np.concatenate([triangle_corners(obj.data) for obj in objects])
    a, b, c = corners[:, 0], corners[:, 1], corners[:, 2]
    area = np.linalg.norm(np.cross(b - a, c - a), axis=1)
    random = np.random.default_rng(0)
    pick = random.choice(len(area), size=POINT_LIMIT, p=area / area.sum())
    root, split = np.sqrt(random.random((POINT_LIMIT, 1))), random.random((POINT_LIMIT, 1))
    points = (1 - root) * a[pick] + root * (1 - split) * b[pick] + root * split * c[pick]
    return [tuple(point) for point in points.tolist()]


def transform(objects, matrix):
    for obj in objects:
        obj.data.transform(matrix)


def join(name, objects):
    select_only(*objects)
    if len(objects) > 1:
        bpy.ops.object.join()
    obj = bpy.context.view_layer.objects.active
    obj.name = obj.data.name = name
    return obj


def tri_count(obj):
    return sum(len(p.vertices) - 2 for p in obj.data.polygons)


def triangulate(mesh):
    bm = bmesh.new()
    bm.from_mesh(mesh)
    bmesh.ops.triangulate(bm, faces=bm.faces)
    bm.to_mesh(mesh)
    bm.free()


def decimated(high, target, name):
    """A triangle copy of `high` collapsed to at most `target` triangles."""
    low = high.copy()
    low.data = high.data.copy()
    low.name = low.data.name = name
    bpy.context.scene.collection.objects.link(low)
    triangulate(low.data)
    count = tri_count(low)
    if count <= target:
        return low
    modifier = low.modifiers.new("decimate", "DECIMATE")
    modifier.decimate_type = "COLLAPSE"
    modifier.use_collapse_triangulate = True
    ratio = target / count
    for _ in range(10):
        modifier.ratio = ratio
        mesh = bpy.data.meshes.new_from_object(low.evaluated_get(bpy.context.evaluated_depsgraph_get()))
        count = sum(len(p.vertices) - 2 for p in mesh.polygons)
        if count <= target:
            low.modifiers.remove(modifier)
            low.data = mesh
            return low
        bpy.data.meshes.remove(mesh)
        ratio *= target / count * 0.97
    fail(f"{name}: could not decimate to {target} tris")


def load_atlas(source, atlas, slot):
    path = os.path.join(source, f"{atlas}_atlas.png")
    if os.path.exists(path):
        image = bpy.data.images.load(path)
    else:
        image = bpy.data.images.new(f"{atlas}_atlas", core.ATLAS_SIZE, core.ATLAS_SIZE, alpha=False)
        image.pixels.foreach_set(np.tile(np.array(UNBAKED, dtype=np.float32), core.ATLAS_SIZE**2))
    image.name = f"{atlas}_atlas"
    if tuple(image.size) != (core.ATLAS_SIZE, core.ATLAS_SIZE):
        fail(f"{path} is {tuple(image.size)}, expected {core.ATLAS_SIZE} px square")
    pixels = np.empty(core.ATLAS_SIZE**2 * 4, dtype=np.float32)
    image.pixels.foreach_get(pixels)
    grid = pixels.reshape(core.ATLAS_SIZE, core.ATLAS_SIZE, 4)
    grid[slot.y : slot.y + slot.size, slot.x : slot.x + slot.size] = UNBAKED
    image.pixels.foreach_set(grid.reshape(-1))
    return image, path


def bake_material(image):
    mat = bpy.data.materials.new("atlas_bake")
    nodes, links = mat.node_tree.nodes, mat.node_tree.links
    tex = nodes.new("ShaderNodeTexImage")
    tex.image = image
    links.new(tex.outputs["Color"], nodes["Principled BSDF"].inputs["Base Color"])
    nodes.active = tex
    return mat


def emit_base_colour(obj):
    """Rewire every material of `obj` to emit its base colour, so the bake carries the colour and none of the lighting."""
    if not obj.data.materials:
        obj.data.materials.append(bpy.data.materials.new("untextured"))
    for mat in obj.data.materials:
        nodes, links = mat.node_tree.nodes, mat.node_tree.links
        bsdf = next((n for n in nodes if n.bl_idname == "ShaderNodeBsdfPrincipled"), None)
        out = next(n for n in nodes if n.bl_idname == "ShaderNodeOutputMaterial" and n.is_active_output)
        emit = nodes.new("ShaderNodeEmission")
        if bsdf is None:
            emit.inputs["Color"].default_value = (0.8, 0.8, 0.8, 1.0)
        elif bsdf.inputs["Base Color"].links:
            links.new(bsdf.inputs["Base Color"].links[0].from_socket, emit.inputs["Color"])
        else:
            emit.inputs["Color"].default_value = bsdf.inputs["Base Color"].default_value
        links.new(emit.outputs["Emission"], out.inputs["Surface"])


def unwrap(obj, slot):
    mesh = obj.data
    for layer in list(mesh.uv_layers):
        mesh.uv_layers.remove(layer)
    for attribute in list(mesh.color_attributes):
        mesh.color_attributes.remove(attribute)
    mesh.uv_layers.new(name="UVMap")
    select_only(obj)
    bpy.ops.object.mode_set(mode="EDIT")
    bpy.ops.mesh.select_all(action="SELECT")
    bpy.ops.uv.smart_project(angle_limit=math.radians(60), island_margin=0.0, scale_to_bounds=False)
    bpy.ops.uv.select_all(action="SELECT")
    bpy.ops.uv.pack_islands(rotate=True, scale=True, margin_method="FRACTION", margin=PAD / slot.size)
    bpy.ops.object.mode_set(mode="OBJECT")
    for loop in mesh.uv_layers.active.data:
        u, v = loop.uv
        loop.uv = ((slot.x + u * slot.size) / core.ATLAS_SIZE, (slot.y + v * slot.size) / core.ATLAS_SIZE)


def bake(low, high, image, extrusion):
    scene = bpy.context.scene
    scene.render.engine = "CYCLES"
    scene.cycles.device = "CPU"
    scene.cycles.samples = 1
    emit_base_colour(high)
    low.data.materials.clear()
    low.data.materials.append(bake_material(image))
    select_only(high, low, active=low)
    for cage, reach in ((extrusion * 4, extrusion * 12), (extrusion, extrusion * 3)):
        bpy.ops.object.bake(
            type="EMIT",
            use_selected_to_active=True,
            cage_extrusion=cage,
            max_ray_distance=reach,
            margin=MARGIN,
            margin_type="EXTEND",
            use_clear=False,
            target="IMAGE_TEXTURES",
        )


def stage_atlas(image, path, encode_to, scratch):
    """Renders the atlas PNG and its KTX2 levels into scratch; returns (staged, final) pairs."""
    scene = bpy.context.scene
    scene.view_settings.view_transform = "Standard"
    settings = scene.render.image_settings
    settings.file_format = "PNG"
    settings.color_mode = "RGB"
    staged = os.path.join(scratch, os.path.basename(path))
    image.save_render(staged, scene=scene)
    moves = [(staged, path)]
    if encode_to:
        atlas = os.path.basename(path).removesuffix("_atlas.png")
        for size in KTX2_SIZES:
            name = f"{atlas}-{size}.ktx2"
            subprocess.run([KTX2_ENCODER, "color", staged, os.path.join(scratch, name), str(size)], check=True)
            moves.append((os.path.join(scratch, name), os.path.join(encode_to, name)))
    return moves


def plain(name, colour):
    mat = bpy.data.materials.new(name)
    bsdf = mat.node_tree.nodes["Principled BSDF"]
    bsdf.inputs["Base Color"].default_value = hex_color(colour)
    bsdf.inputs["Roughness"].default_value = 0.8
    return mat


def tag_face_parts(parts):
    materials = {}
    for obj in parts:
        part = FACE_PART.match(obj.name).group(1)
        family = part.split("_")[0]
        obj.vertex_groups.new(name=f"face_{part}").add(range(len(obj.data.vertices)), 1.0, "REPLACE")
        obj.data.materials.clear()
        if family not in materials:
            materials[family] = plain(family, FACE_COLOURS[family])
        obj.data.materials.append(materials[family])
        for layer in list(obj.data.uv_layers):
            obj.data.uv_layers.remove(layer)


def vertex_group_indices(obj, name):
    group = obj.vertex_groups.get(name)
    if group is None:
        return []
    return [v.index for v in obj.data.vertices if any(g.group == group.index for g in v.groups)]


def build_armature(bones, parent):
    data = bpy.data.armatures.new("rig")
    rig = bpy.data.objects.new("rig", data)
    bpy.context.scene.collection.objects.link(rig)
    rig.parent = parent
    select_only(rig)
    bpy.ops.object.mode_set(mode="EDIT")
    made = {}
    for bone in bones:
        edit = data.edit_bones.new(bone.name)
        edit.head = Vector(bone.head)
        tail = Vector(bone.tail)
        edit.tail = tail if (tail - edit.head).length > 0.01 else edit.head + Vector((0, 0, 0.01))
        made[bone.name] = edit
    for bone in bones:
        if bone.parent:
            made[bone.name].parent = made[bone.parent]
    bpy.ops.object.mode_set(mode="OBJECT")
    return rig


def skin(obj, bones, rig, height, surface=None):
    """Rigid segment weights, one vertex group per bone, and the armature modifier. A piece takes the weights of the
    nearest point of the body `surface` it was fitted on; face parts follow the head alone."""
    face = {i for part in (*core.FACE_PARTS, core.NOSE) for i in vertex_group_indices(obj, f"face_{part}")}
    groups = {b.name: obj.vertex_groups.new(name=b.name) for b in bones}
    weights = []
    for vertex in obj.data.vertices:
        point = tuple(vertex.co)
        if vertex.index in face:
            shares = {"head": 1.0}
        elif surface:
            shares = core.surface_weights(point, surface, bones, height)
        else:
            shares = core.segment_weights(point, bones, height)
        weights.append(shares)
        for bone, share in shares.items():
            groups[bone].add([vertex.index], share, "REPLACE")
    modifier = obj.modifiers.new("rig", "ARMATURE")
    modifier.object = rig
    return weights


def shape_keys(obj, bones, weights, height):
    base = np.empty(len(obj.data.vertices) * 3, dtype=np.float32)
    obj.data.vertices.foreach_get("co", base)
    base = base.reshape(-1, 3)
    obj.shape_key_add(name="Basis", from_mix=False)
    parts = {part: indices for part in (*core.FACE_PARTS, core.NOSE) if (indices := vertex_group_indices(obj, f"face_{part}"))}
    keys = {}
    for key, offsets in core.face_keys([tuple(p) for p in base.tolist()], parts, height).items():
        moved = base.copy()
        for i, offset in offsets.items():
            moved[i] += offset
        keys[key] = moved
    by_name = {b.name: b for b in bones}
    for side in core.SIDES:
        hand = by_name[f"hand_{side}"]
        indices = [i for i, shares in enumerate(weights) if shares.get(hand.name, 0) >= 0.5]
        for shape in core.HAND_SHAPES:
            moved = base.copy()
            for i in indices:
                moved[i] += core.hand_offset(shape, tuple(base[i]), hand.head, hand.tail, (1.0, 0.0, 0.0))
            keys[f"{shape}_{side}"] = moved
    for name, coords in keys.items():
        key = obj.shape_key_add(name=name, from_mix=False)
        key.value = 0.0
        key.data.foreach_set("co", coords.reshape(-1))
    return list(keys)


def export_glb(root, path):
    select_only(*descendants(root))
    bpy.ops.export_scene.gltf(
        filepath=path,
        export_format="GLB",
        use_selection=True,
        export_apply=False,
        export_yup=True,
        export_texcoords=True,
        export_normals=False,
        export_materials="EXPORT",
        export_image_format="NONE",
        export_skins=True,
        export_morph=True,
        export_morph_normal=False,
        export_animations=False,
        export_extras=False,
        export_cameras=False,
        export_lights=False,
    )


def stand_body(name, kind, objects, args):
    turn = Matrix.Rotation(math.radians(core.FACING_TURN[args.facing]), 4, "Z")
    transform(objects, turn)
    points = points_of(objects)
    if kind == "body":
        if not core.feet_face_forward(points):
            fail(f"{name} faces backwards after --facing {args.facing}; pass the direction the figure's nose points to in Blender")
        scale, offset = core.body_placement(points, core.body_height(name))
    else:
        if args.height is None:
            fail(f"{name}: animals need --height")
        lows, highs = core.bounds(points)
        scale = args.height / (highs[2] - lows[2])
        offset = (-(lows[0] + highs[0]) / 2 * scale, -(lows[1] + highs[1]) / 2 * scale, -lows[2] * scale)
    transform(objects, Matrix.Translation(offset) @ Matrix.Scale(scale, 4))


def reference_skeleton(out, body):
    path = os.path.join(out, "models", f"{core.reference_body(body)}.glb")
    if not os.path.exists(path):
        fail(f"pieces are checked against {path}; run intake on {core.reference_body(body)} first")
    body = next((o for o in import_meshes(path) if o.name.split(".")[0] == "body"), None)
    if body is None:
        fail(f"{path} has no mesh node named body")
    points = points_of([body])
    for obj in list(bpy.data.objects):
        bpy.data.objects.remove(obj)
    return points


def export_checked(root, output, models, scratch, family, fit=None):
    """Exports `root` as `<output>.glb` into scratch, marks a female piece with how it was fitted and runs the art:check
    rules on it; returns (staged, final)."""
    filename = f"{output}.glb"
    staged = os.path.join(scratch, filename)
    export_glb(root, staged)
    if fit:
        with open(staged, "rb") as file:
            marked = core.with_fit(file.read(), fit)
        with open(staged, "wb") as file:
            file.write(marked)
    problems = art_check(staged, family)
    if problems:
        shutil.rmtree(scratch, ignore_errors=True)
        fail("\n".join(problems) + f"\n{filename} not written")
    return staged, os.path.join(models, filename)


def refit(name, kind, low, root, weights, bones, female_points):
    """Moves a male-fitted piece onto the female skeleton in place and rigs it there; a poor fit is only a warning."""
    female = core.fit_landmarks(female_points)
    target = core.skeleton(female)
    source, by_name = {b.name: b for b in bones}, {b.name: b for b in target}
    for vertex, shares in zip(low.data.vertices, weights):
        vertex.co = core.refit_point(tuple(vertex.co), shares, source, by_name)
    for problem in core.fit_problems(name, kind, points_of([low]), female):
        print(f"intake: warning: {problem} after the refit to {core.reference_body('female')}")
    bpy.data.objects.remove(low.parent)
    rig = build_armature(target, root)
    low.parent = rig
    low.modifiers["rig"].object = rig
    root.name = f"{name}_f"


def main():
    args = parse()
    name = os.path.splitext(os.path.basename(args.input))[0]
    try:
        kind = core.kind_of(name)
    except ValueError as error:
        fail(str(error))
    with open(BUDGETS) as file:
        budgets = json.load(file)
    family, budget = core.family_for_kind(budgets, kind)
    spec = core.KINDS[kind]
    slot = core.slot_for(name)

    reset_scene()
    piece = kind in core.PIECE_KINDS
    body_points = reference_skeleton(args.out, args.body) if piece else None
    female_points = reference_skeleton(args.out, "female") if piece and args.body == "male" else None
    output = f"{name}_f" if piece and args.body == "female" else name
    objects = import_meshes(os.path.abspath(args.input))
    parts = [o for o in objects if FACE_PART.match(o.name)]
    sources = [o for o in objects if o not in parts]
    face_tris = sum(len(p.vertices) - 2 for o in parts for p in o.data.polygons)
    present = {FACE_PART.match(o.name).group(1) for o in parts}
    problem = core.face_parts_problem(name, present) or core.face_budget_problem(
        name, face_tris, budget["trisPerRoot"]
    )
    if problem:
        fail(problem)
    if kind in ("body", "animal"):
        stand_body(name, kind, objects, args)
    else:
        lm = core.fit_landmarks(body_points)
        problems = core.fit_problems(name, kind, points_of(sources), lm)
        if problems:
            fail("\n".join(problems) + "\nPieces must sit on the base body; see docs/art/Model Delivery.md")

    high = join("high", sources)
    if tri_count(high) > BAKE_LIMIT:
        raw, high = high, decimated(high, BAKE_LIMIT, "high")
        bpy.data.objects.remove(raw)
    low = decimated(high, budget["trisPerRoot"] - face_tris, "low")
    image, atlas_path = load_atlas(args.source, spec.atlas, slot)
    unwrap(low, slot)
    height = max(v.co.z for v in low.data.vertices) - min(v.co.z for v in low.data.vertices)
    bake(low, high, image, extrusion=0.012 * height)
    bpy.data.objects.remove(high)

    tag_face_parts(parts)
    select_only(low, *parts, active=low)
    if parts:
        bpy.ops.object.join()
    low.data.materials[0] = plain(spec.material, "#FFFFFF")
    low.name = low.data.name = spec.mesh if kind != "animal" else name
    root = bpy.data.objects.new(output, None)
    bpy.context.scene.collection.objects.link(root)
    low.parent = root

    keys = []
    if kind != "animal":
        landmarks = core.fit_landmarks(body_points or points_of([low]))
        bones = core.skeleton(landmarks)
        rig = build_armature(bones, root)
        low.parent = rig
        surface = None
        if body_points:
            surface = core.piece_surface(kind, body_points[:: max(1, len(body_points) // SURFACE_LIMIT)], bones, landmarks.height)
        weights = skin(low, bones, rig, landmarks.height, surface)
        if kind == "body":
            keys = shape_keys(low, bones, weights, landmarks.height)
            if not present & set(core.FACE_PARTS):
                print(f"intake: {name} has no face parts ({', '.join(core.FACE_PARTS)}): no expression shape keys")
            if core.NOSE not in present:
                print(f"intake: {name} has no nose part: no nose presets")

    shipped = kind != "animal"
    models = os.path.join(args.out, "models") if shipped else os.path.join(args.source, "animals")
    scratch = staging(models)
    hand_fitted = piece and args.body == "female"
    written = [export_checked(root, output, models, scratch, family, core.FIT_HAND if hand_fitted else None)]
    if female_points is not None:
        female_path = os.path.join(models, f"{name}_f.glb")
        existing = None
        if os.path.exists(female_path):
            with open(female_path, "rb") as file:
                existing = file.read()
        if core.refit_replaces(existing):
            refit(name, kind, low, root, weights, bones, female_points)
            written.append(export_checked(root, f"{name}_f", models, scratch, family, core.FIT_AUTO))
        else:
            print(f"intake: {name}_f.glb is hand-fitted: kept (deliver with --body female to replace it, or delete it to refit)")
    moves = stage_atlas(image, atlas_path, os.path.join(args.out, "textures") if shipped else None, scratch)
    publish([*written, *moves], scratch)
    for _, path in written:
        print(
            f"intake: {os.path.basename(path)} {triangles(root)} tris ({family} budget {budget['trisPerRoot']}), "
            f"{os.path.getsize(path)} bytes, atlas slot {slot}"
        )
    if keys:
        print(f"intake: shape keys {', '.join(keys)}")


main()
