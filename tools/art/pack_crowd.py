"""Crowd figures from the Poly Pro Universe pack: the source of truth for `client/public/models/ped_*.glb`.

Run: Blender --background --factory-startup --python tools/art/pack_crowd.py -- [--pack DIR] [--out DIR] [--renders DIR]
The pack is read from `3dmodels/package/src` of the main checkout (it is gitignored, so worktrees have none).

Each figure of `FIGURES` is one pack character from `Characters.fbx` wearing one pack hair attachment. The arms are
posed from the pack's T-pose down onto the arm line of the crowd clips' reference skeleton (`crowd_anims.CANON`) and the
pose is applied to the mesh. The pack's 36 skin weights merge into the 18 bones of the crowd rig (`MERGED`), the hair is
weighted fully to `head`, the figure turns into the contract frame (+X forward, Z up, feet on z = 0) and scales so the
whole figure, hair included, is `intake_core.body_height` tall. The rig's joints are the pack's own joints.

The near mesh and the far mesh are decimated to the `crowd figure` and `crowd figure far` budgets (with balanced
limb/torso protection, and sparing the face on near meshes) and keep the two strongest weights a vertex. UVs stay on the pack
character atlas; a face whose UVs lie on one flat swatch has them moved to the swatch centre, so mipmaps do not bleed
the neighbour in. Both meshes carry one material, `pack`, and are written packed (`intake_core.quantized`) as
`<name>.glb` and `<name>_far.glb`. The atlas is encoded to `<out>/textures/pack_characters-{1024,512}.ktx2`.

With `--renders DIR` the script also writes workbench renders of every near figure, front, back and side, to DIR.
"""

import argparse
import json
import math
import os
import subprocess
import sys

import bpy
import numpy as np
from mathutils import Matrix, Vector

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

import intake_core as core  # noqa: E402
from common import BUDGETS, reset_scene, triangles  # noqa: E402
from contract import art_check, publish, staging  # noqa: E402
from crowd_anims import CANON  # noqa: E402
from intake import build_armature, export_glb, select_only  # noqa: E402

REPO = os.path.abspath(os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", ".."))
GIT_COMMON = ["git", "-C", REPO, "rev-parse", "--path-format=absolute", "--git-common-dir"]
CHECKOUT = os.path.dirname(subprocess.run(GIT_COMMON, capture_output=True, text=True, check=True).stdout.strip())
PACK = os.path.join(CHECKOUT, "3dmodels", "package", "src")
CHARACTERS = os.path.join("FBX", "Individual Assets", "Characters")
ATLAS = os.path.join("Textures", "T_SimpligonUniverse_02_A_01.png")
KTX2_ENCODER = os.path.join(REPO, "tools", "art", "ktx2.sh")
ATLAS_SIZES = (1024, 512)
MATERIAL = "pack"
GARMENTS = ("top", "bottom")
HAIR = "hair"
GRADE = {"saturation": 1.35, "gamma": 0.8}
RAMP = {"x": 1600, "y": 1296, "block": 64, "columns": 8, "rows": 4, "low": 0.12, "high": 1.0}
NEUTRAL = 0.8
SKIN_DISTANCE = 0.12
HIPS_TOP_SHARE = 0.5
SAMPLE_REACH = 0.6
TOP_BONES = ("spine", "chest", "upper_arm", "forearm")
BOTTOM_BONES = ("thigh", "shin")
KEPT_BONES = ("head", "neck", "hand", "foot")
PREVIEW = {"top": "#d9734e", "bottom": "#3f6fb5"}

FIGURES = {
    "ped_casual_man": ("SK_Char_Casual_Male_01", "Male_02"),
    "ped_office_man": ("SK_Char_Professional_Male_02", "Male_11"),
    "ped_old_man": ("SK_Char_Old_Male", "Male_10"),
    "ped_jacket_man": ("SK_Char_Casual_Jacket_Male", "Male_05"),
    "ped_suit_man": ("SK_Char_Boss_Male", "Male_01"),
    "ped_street_man": ("SK_Char_Casual_Male_02", "Male_12"),
    "ped_casual_woman": ("SK_Char_Casual_Skirt_Female_01", "Female_07"),
    "ped_office_woman": ("SK_Char_Professional_Female_01", "Female_10"),
    "ped_gym_woman": ("SK_Char_Gym_Female", "Female_04"),
    "ped_jacket_woman": ("SK_Char_Casual_Jacket_Female", "Female_06"),
    "ped_old_woman": ("SK_Char_Old_Female", "Female_02"),
    "ped_skirt_woman": ("SK_Char_Casual_Skirt_Female_02", "Female_09"),
}

MERGED = {
    "spine": "hips",
    "pelvis": "hips",
    "spine.01": "spine",
    "spine.02": "spine",
    "spine.03": "chest",
    "shoulder": "chest",
    "neck": "neck",
    "head": "head",
    "upperarm": "upper_arm",
    "forearm": "forearm",
    "hand": "hand",
    "thumb": "hand",
    "fingerleft": "hand",
    "fingerright": "hand",
    "thigh": "thigh",
    "shin": "shin",
    "foot": "foot",
    "toe": "foot",
}
JOINTS = {
    "hips": "spine",
    "spine": "spine.01",
    "chest": "spine.03",
    "neck": "neck",
    "head": "head",
    **{
        f"{part}_{side}": f"{pack}.{side.upper()}"
        for side in core.SIDES
        for part, pack in (
            ("upper_arm", "upperarm"),
            ("forearm", "forearm"),
            ("hand", "hand"),
            ("thigh", "thigh"),
            ("shin", "shin"),
            ("foot", "foot"),
        )
    },
}
TIP = {"hand": "hand", "foot": "toe"}
TO_CONTRACT = Matrix.Rotation(math.pi / 2, 4, "Z")
SWATCH = {"tolerance": 0.02, "largest": 160, "inset": 4}
DECIMATE_TRIES = 12
HEAD_GROUP = "head"
ARM_BONES = ("upper_arm_l", "upper_arm_r", "forearm_l", "forearm_r")
LEG_BONES = ("thigh_l", "thigh_r", "shin_l", "shin_r")
TORSO_BONES = ("chest", "spine", "hips")
NEAR_DECIMATE_FACTOR = 0.015
FAR_DECIMATE_FACTOR = 0.04
SKIN_BONES = 2
RENDER_WIDTH = 1600


def parse():
    argv = sys.argv[sys.argv.index("--") + 1 :] if "--" in sys.argv else []
    parser = argparse.ArgumentParser(prog="pack_crowd")
    parser.add_argument("--pack", default=PACK, help="the pack's src directory")
    parser.add_argument("--out", default=os.path.join(REPO, "client", "public"), help="public root: models/ and textures/")
    parser.add_argument("--renders", help="directory for workbench renders of the near figures")
    return parser.parse_args(argv)


def fail(message):
    sys.exit(f"pack_crowd: {message}")


def imported(path):
    before = set(bpy.data.objects)
    bpy.ops.import_scene.fbx(filepath=path)
    return [obj for obj in bpy.data.objects if obj not in before]


def our_bone(group):
    """The crowd rig bone a pack vertex group merges into, or None for a group the rig has no use for."""
    base, side = (group[:-2], group[-1].lower()) if group.endswith((".L", ".R")) else (group, "")
    bone = MERGED.get(base if base.startswith("spine") else base.split(".")[0])
    return bone and (f"{bone}_{side}" if f"{bone}_{side}" in core.BONE_NAMES else bone)


def arm_line():
    """The direction from shoulder to wrist of the left arm of the clips' reference skeleton, contract frame."""
    bones = {bone.name: bone for bone in core.skeleton(CANON)}
    return (Vector(bones["hand_l"].head) - Vector(bones["upper_arm_l"].head)).normalized()


def lower_arms(rig):
    """Turns each upper arm about its shoulder so the arm runs along the reference arm line."""
    to_pack = TO_CONTRACT.inverted().to_3x3()
    world = rig.matrix_world
    for side, sign in (("L", 1), ("R", -1)):
        line = arm_line()
        wanted = to_pack @ Vector((line.x, sign * line.y, line.z))
        upper = rig.pose.bones[f"upperarm.{side}"]
        shoulder = world @ upper.head
        wrist = world @ rig.pose.bones[f"hand.{side}"].head
        turn = (wrist - shoulder).rotation_difference(wanted).to_matrix().to_4x4()
        local = world.inverted() @ turn @ world
        local.translation = (0, 0, 0)
        pivot = upper.head.copy()
        upper.matrix = Matrix.Translation(pivot) @ local @ Matrix.Translation(-pivot) @ upper.matrix
        bpy.context.view_layer.update()


def merged_weights(body):
    """Replaces the pack's vertex groups with the crowd rig's, summing the weights of every pack bone merged into one."""
    names = {group.index: our_bone(group.name) for group in body.vertex_groups}
    shares = []
    for vertex in body.data.vertices:
        own = {}
        for entry in vertex.groups:
            bone = names.get(entry.group)
            if bone and entry.weight > 0:
                own[bone] = own.get(bone, 0.0) + entry.weight
        if not own:
            fail(f"{body.name}: vertex {vertex.index} has no weight on a crowd rig bone")
        shares.append(own)
    body.vertex_groups.clear()
    groups = {name: body.vertex_groups.new(name=name) for name in core.BONE_NAMES if name != "root"}
    for index, own in enumerate(shares):
        total = sum(own.values())
        for bone, weight in own.items():
            groups[bone].add([index], weight / total, "REPLACE")


def joints(rig):
    """Head of every crowd rig bone in the posed pack skeleton, world space."""
    world = rig.matrix_world
    heads = {ours: world @ rig.pose.bones[pack].head for ours, pack in JOINTS.items()}
    tips = {
        f"{ours}_{side}": world @ rig.pose.bones[f"{pack}.{side.upper()}"].tail
        for ours, pack in TIP.items()
        for side in core.SIDES
    }
    return heads, tips


def skeleton(heads, tips, top):
    above = {"hips": "root", "spine": "hips", "chest": "spine", "neck": "chest", "head": "neck"}
    tail = {"hips": "spine", "spine": "chest", "chest": "neck", "neck": "head"}
    bones = [core.Bone("root", None, (heads["hips"].x, heads["hips"].y, 0.0), tuple(heads["hips"]), 0.0)]
    for name in ("hips", "spine", "chest", "neck", "head"):
        end = heads[tail[name]] if name in tail else Vector((heads["head"].x, heads["head"].y, top))
        bones.append(core.Bone(name, above[name], tuple(heads[name]), tuple(end), 0.0))
    for side in core.SIDES:
        for chain, parent in ((("upper_arm", "forearm", "hand"), "chest"), (("thigh", "shin", "foot"), "hips")):
            for index, part in enumerate(chain):
                name = f"{part}_{side}"
                end = heads[f"{chain[index + 1]}_{side}"] if index + 1 < len(chain) else tips[name]
                bones.append(core.Bone(name, parent, tuple(heads[name]), tuple(end), 0.0))
                parent = name
    return bones


def apply_modifiers(obj):
    select_only(obj)
    for modifier in list(obj.modifiers):
        bpy.ops.object.modifier_apply(modifier=modifier.name)


def with_hair(body, hair_path, head):
    """Joins the hair onto the body, weighted fully to `head`; its faces take the `HAIR` material slot."""
    hair = [obj for obj in imported(hair_path) if obj.type == "MESH"]
    for obj in hair:
        obj.location = obj.location + head
        apply_modifiers(obj)
        group = obj.vertex_groups.new(name="head")
        group.add([v.index for v in obj.data.vertices], 1.0, "REPLACE")
        obj.data.materials.clear()
        obj.data.materials.append(bpy.data.materials[HAIR])
    select_only(body, *hair, active=body)
    bpy.ops.object.parent_clear(type="CLEAR_KEEP_TRANSFORM")
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    bpy.ops.object.join()


def figure_materials():
    """The slots of a figure: `MATERIAL`, the garments, and `HAIR`, which marks the hair until `zoned` drops it."""
    return [bpy.data.materials.get(name) or bpy.data.materials.new(name) for name in (MATERIAL, *GARMENTS, HAIR)]


def body_material(body):
    body.data.materials.clear()
    for material in figure_materials():
        body.data.materials.append(material)
    for polygon in body.data.polygons:
        polygon.material_index = 0


def figure_mesh(pack, mesh_name, hair, height):
    """The posed, weighted, hair-wearing figure in the contract frame, and its bones."""
    reset_scene()
    objects = imported(os.path.join(pack, CHARACTERS, "Characters.fbx"))
    rig = next(obj for obj in objects if obj.type == "ARMATURE")
    body = next((obj for obj in objects if obj.name == mesh_name), None)
    if body is None:
        fail(f"Characters.fbx has no mesh {mesh_name}")
    for obj in objects:
        if obj.type == "MESH" and obj is not body:
            bpy.data.objects.remove(obj)
    head = rig.matrix_world @ rig.data.bones["head"].head_local
    select_only(rig)
    bpy.ops.object.mode_set(mode="POSE")
    lower_arms(rig)
    bpy.ops.object.mode_set(mode="OBJECT")
    heads, tips = joints(rig)
    apply_modifiers(body)
    merged_weights(body)
    body_material(body)
    with_hair(body, os.path.join(pack, CHARACTERS, f"SK_Char_Attachment_Hair_{hair}.fbx"), head)
    bpy.data.objects.remove(rig)
    placed = Matrix.Scale(height / max(v.co.z for v in body.data.vertices), 4) @ TO_CONTRACT
    body.data.transform(placed)
    heads, tips = ({name: placed @ point for name, point in points.items()} for points in (heads, tips))
    return body, skeleton(heads, tips, height)


def decimated(obj, budget, spare_head):
    """Collapses `obj` until it is within `budget` triangles with soft limb/torso protection, sparing the face on near meshes."""
    have = triangles(obj)
    if have <= budget:
        return have
    modifier = obj.modifiers.new("decimate", "DECIMATE")
    modifier.use_collapse_triangulate = True
    head_index = obj.vertex_groups[HEAD_GROUP].index if HEAD_GROUP in obj.vertex_groups else None
    arm_indices = {obj.vertex_groups[name].index for name in ARM_BONES if name in obj.vertex_groups}
    leg_indices = {obj.vertex_groups[name].index for name in LEG_BONES if name in obj.vertex_groups}
    torso_indices = {obj.vertex_groups[name].index for name in TORSO_BONES if name in obj.vertex_groups}
    use_temp = (spare_head and head_index is not None) or bool(arm_indices or leg_indices or torso_indices)
    if use_temp:
        body_verts = set()
        if spare_head:
            hair_slot = next((i for i, m in enumerate(obj.data.materials) if m and m.name.split(".")[0] == HAIR), None)
            body_verts = {v for p in obj.data.polygons if p.material_index != hair_slot for v in p.vertices}
        temp_group = obj.vertex_groups.new(name="_decimate")
        for vertex in obj.data.vertices:
            head_w = sum(g.weight for g in vertex.groups if g.group == head_index) if head_index is not None else 0.0
            arm_w = sum(g.weight for g in vertex.groups if g.group in arm_indices)
            leg_w = sum(g.weight for g in vertex.groups if g.group in leg_indices)
            torso_w = sum(g.weight for g in vertex.groups if g.group in torso_indices)
            if spare_head and head_w >= 0.25 and vertex.index in body_verts:
                weight = 0.0
            elif arm_w >= 0.25:
                weight = 0.35
            elif leg_w >= 0.25:
                weight = 0.55
            elif torso_w >= 0.25:
                weight = 0.70
            else:
                weight = 1.0
            temp_group.add([vertex.index], weight, "REPLACE")
        modifier.vertex_group = temp_group.name
        modifier.invert_vertex_group = False
        modifier.vertex_group_factor = NEAR_DECIMATE_FACTOR if spare_head else FAR_DECIMATE_FACTOR
    for _ in range(DECIMATE_TRIES):
        modifier.ratio *= budget / have * 0.995
        have = triangles_with(obj)
        if have <= budget:
            apply_modifiers(obj)
            if use_temp:
                group = obj.vertex_groups.get("_decimate")
                if group is not None:
                    obj.vertex_groups.remove(group)
            obj.data.validate()
            return triangles(obj)
    if use_temp:
        group = obj.vertex_groups.get("_decimate")
        if group is not None:
            obj.vertex_groups.remove(group)
    fail(f"{obj.name} does not decimate to {budget} tris")


def two_bones(obj):
    """Keeps the `SKIN_BONES` strongest weights of every vertex, as the crowd shader blends two bones a vertex."""
    select_only(obj)
    bpy.ops.object.vertex_group_limit_total(group_select_mode="ALL", limit=SKIN_BONES)
    bpy.ops.object.vertex_group_normalize_all(lock_active=False)


def triangles_with(obj):
    evaluated = obj.evaluated_get(bpy.context.evaluated_depsgraph_get())
    mesh = evaluated.to_mesh()
    mesh.calc_loop_triangles()
    count = len(mesh.loop_triangles)
    evaluated.to_mesh_clear()
    return count


def load_atlas(pack):
    image = bpy.data.images.load(os.path.join(pack, ATLAS))
    width, height = image.size
    pixels = np.empty(width * height * 4, dtype=np.float32)
    image.pixels.foreach_get(pixels)
    return pixels.reshape(height, width, 4)[:, :, :3]


def graded(atlas):
    """The atlas brighter and more saturated (`GRADE`, on sRGB values), with the grey ramp of `RAMP` painted in."""
    luma = atlas @ np.array([0.2126, 0.7152, 0.0722], dtype=np.float32)
    out = np.clip(luma[..., None] + (atlas - luma[..., None]) * GRADE["saturation"], 0.0, 1.0) ** GRADE["gamma"]
    for level in range(ramp_levels()):
        x0, y0 = ramp_block(level)
        out[y0 : y0 + RAMP["block"], x0 : x0 + RAMP["block"]] = ramp_grey(level)
    return out


def ramp_levels():
    return RAMP["columns"] * RAMP["rows"]


def ramp_grey(level):
    return RAMP["low"] + (RAMP["high"] - RAMP["low"]) * level / (ramp_levels() - 1)


def ramp_block(level):
    return RAMP["x"] + (level % RAMP["columns"]) * RAMP["block"], RAMP["y"] + (level // RAMP["columns"]) * RAMP["block"]


def ramp_area():
    return RAMP["x"], RAMP["y"], RAMP["x"] + RAMP["columns"] * RAMP["block"], RAMP["y"] + RAMP["rows"] * RAMP["block"]


def check_ramp_area(atlas):
    x0, y0, x1, y1 = ramp_area()
    area = atlas[y0:y1, x0:x1]
    if np.abs(area - area[0, 0]).max() > SWATCH["tolerance"]:
        fail("the grey ramp would cover painted texels of the atlas; move RAMP to an empty area")


def saved_atlas(pixels, path):
    height, width, _ = pixels.shape
    image = bpy.data.images.new("graded", width, height, alpha=False)
    image.pixels.foreach_set(np.concatenate([pixels, np.ones((height, width, 1), np.float32)], axis=2).ravel())
    image.filepath_raw = path
    image.file_format = "PNG"
    image.save()
    return image


def texel(atlas, point):
    height, width, _ = atlas.shape
    return atlas[min(height - 1, int((point.y % 1.0) * height)), min(width - 1, int((point.x % 1.0) * width))]


def face_colour(atlas, points):
    """Mean texel colour over the face: its middle and a point toward each corner, so a pattern averages out."""
    middle = sum((Vector(point) for point in points), Vector((0, 0))) / len(points)
    samples = [middle, *(middle.lerp(Vector(point), SAMPLE_REACH) for point in points)]
    return np.mean([texel(atlas, sample) for sample in samples], axis=0)


def bone_of(obj, polygon, names):
    shares = {}
    for index in polygon.vertices:
        for entry in obj.data.vertices[index].groups:
            shares[names[entry.group]] = shares.get(names[entry.group], 0.0) + entry.weight
    return max(shares, key=shares.get).removesuffix("_l").removesuffix("_r")


def zoned(obj, atlas):
    """Sorts the faces into the pack texture and the `GARMENTS`, and points every garment face at the grey of `RAMP`
    that keeps its brightness relative to the rest of its garment, so a per-instance tint colours it. Hair, the
    head, hands, feet, any face of the skin colour (the median colour of the hands) and any shin face nearer the shoe colour
    than the thighs' colour (boots) keep the texture. A hips face joins the top only when it is clearly nearer the top's median colour
    (`HIPS_TOP_SHARE`), else the bottom, so a waistband stays with the trousers. Returns the
    face count of each garment."""
    uv = obj.data.uv_layers.active.data
    names = {group.index: group.name for group in obj.vertex_groups}
    slot = {material.name.split(".")[0]: index for index, material in enumerate(obj.data.materials)}
    x0, y0, x1, y1 = ramp_area()
    faces = []
    for polygon in obj.data.polygons:
        points = [uv[loop].uv for loop in polygon.loop_indices]
        if any(x0 <= (p.x % 1.0) * atlas.shape[1] < x1 and y0 <= (p.y % 1.0) * atlas.shape[0] < y1 for p in points):
            fail(f"{obj.name}: a face samples the area kept for the grey ramp")
        faces.append((polygon, bone_of(obj, polygon, names), face_colour(atlas, points)))
    skin, shoes = (np.median([colour for _, bone, colour in faces if bone == part], axis=0) for part in ("hand", "foot"))
    legs = np.median(
        [colour for _, bone, colour in faces if bone == "thigh" and np.linalg.norm(colour - skin) >= SKIN_DISTANCE],
        axis=0,
    )

    def boot(colour):
        return np.linalg.norm(colour - shoes) < min(SKIN_DISTANCE, np.linalg.norm(colour - legs))

    zone = {}
    for polygon, bone, colour in faces:
        if (
            polygon.material_index == slot[HAIR]
            or bone in KEPT_BONES
            or np.linalg.norm(colour - skin) < SKIN_DISTANCE
            or (bone == "shin" and boot(colour))
        ):
            continue
        zone[polygon.index] = "top" if bone in TOP_BONES else "bottom" if bone in BOTTOM_BONES else None
    medians = {
        garment: np.median([colour for polygon, _, colour in faces if zone.get(polygon.index) == garment], axis=0)
        for garment in GARMENTS
    }
    for polygon, _, colour in faces:
        if polygon.index in zone and zone[polygon.index] is None:
            nearer_top = np.linalg.norm(colour - medians["top"]) < HIPS_TOP_SHARE * np.linalg.norm(colour - medians["bottom"])
            zone[polygon.index] = "top" if nearer_top else "bottom"
    luminance = np.array([0.2126, 0.7152, 0.0722])
    reference = {garment: float(medians[garment] @ luminance) for garment in GARMENTS}
    counts = dict.fromkeys(GARMENTS, 0)
    for polygon, _, colour in faces:
        garment = zone.get(polygon.index)
        polygon.material_index = slot[garment] if garment else slot[MATERIAL]
        if not garment:
            continue
        grey = min(RAMP["high"], max(RAMP["low"], NEUTRAL * float(colour @ luminance) / reference[garment]))
        level = round((grey - RAMP["low"]) / (RAMP["high"] - RAMP["low"]) * (ramp_levels() - 1))
        bx, by = ramp_block(level)
        centre = Vector(((bx + RAMP["block"] / 2) / atlas.shape[1], (by + RAMP["block"] / 2) / atlas.shape[0]))
        for loop in polygon.loop_indices:
            uv[loop].uv = centre
        counts[garment] += 1
    obj.data.materials.pop(index=slot[HAIR])
    return counts


def swatch(atlas, u, v):
    """The texel box (x0, y0, x1, y1) of the flat colour around (u, v), or None when the colour is not a flat swatch."""
    height, width, _ = atlas.shape
    x = min(width - 1, max(0, int(u * width)))
    y = min(height - 1, max(0, int(v * height)))
    colour = atlas[y, x]

    def reach(dx, dy):
        steps = 0
        while steps <= SWATCH["largest"]:
            nx, ny = x + dx * (steps + 1), y + dy * (steps + 1)
            if not (0 <= nx < width and 0 <= ny < height) or np.abs(atlas[ny, nx] - colour).max() > SWATCH["tolerance"]:
                return steps
            steps += 1
        return None

    left, right, down, up = reach(-1, 0), reach(1, 0), reach(0, -1), reach(0, 1)
    if None in (left, right, down, up):
        return None
    return x - left, y - down, x + right, y + up


def centred_on_swatches(obj, atlas):
    """Moves the UVs of each face that lies on one flat swatch, but closer than the inset to its edge, to the swatch
    centre; returns how many faces moved. A face whose UVs span several colours (a pattern, a face) keeps them."""
    height, width, _ = atlas.shape
    uv = obj.data.uv_layers.active.data
    moved = 0
    for polygon in obj.data.polygons:
        loops = list(polygon.loop_indices)
        points = [uv[loop].uv for loop in loops]
        middle = sum((Vector(point) for point in points), Vector((0, 0))) / len(points)
        box = swatch(atlas, middle.x % 1.0, middle.y % 1.0)
        if box is None:
            continue
        x0, y0, x1, y1 = box

        def within(margin):
            return all(
                x0 + margin <= (p.x % 1.0) * width <= x1 + 1 - margin
                and y0 + margin <= (p.y % 1.0) * height <= y1 + 1 - margin
                for p in points
            )

        if within(SWATCH["inset"]) or not within(-SWATCH["inset"]):
            continue
        centre = Vector(((x0 + x1 + 1) / 2 / width, (y0 + y1 + 1) / 2 / height))
        for loop in loops:
            uv[loop].uv = centre
        moved += 1
    return moved


def wrapped_uvs(obj):
    """Brings every face's UVs into the unit square by whole tiles, as `intake_core.quantized` needs."""
    uv = obj.data.uv_layers.active.data
    for polygon in obj.data.polygons:
        loops = list(polygon.loop_indices)
        shift = Vector([math.floor(min(uv[loop].uv[k] for loop in loops)) for k in range(2)])
        for loop in loops:
            uv[loop].uv = uv[loop].uv - shift
    for loop in uv:
        if not (0.0 <= loop.uv.x <= 1.0 and 0.0 <= loop.uv.y <= 1.0):
            fail(f"{obj.name}: a face spans more than one UV tile")


def written(root, output, models, scratch, family):
    staged = os.path.join(scratch, f"{output}.glb")
    export_glb(root, staged)
    with open(staged, "rb") as file:
        packed = core.quantized(file.read())
    with open(staged, "wb") as file:
        file.write(packed)
    problems = art_check(staged, family)
    if problems:
        fail("\n".join(problems) + f"\n{output}.glb not written")
    return staged, os.path.join(models, f"{output}.glb")


def rigged(name, body, bones):
    root = bpy.data.objects.new(name, None)
    bpy.context.scene.collection.objects.link(root)
    rig = build_armature(bones, root)
    body.name = body.data.name = "figure"
    body.parent = rig
    modifier = body.modifiers.new("rig", "ARMATURE")
    modifier.object = rig
    return root


def render_views(name, directory, atlas_path):
    """Renders the figure front, side and back with its garments tinted by `PREVIEW`, as the client tints them."""
    scene = bpy.context.scene
    image = bpy.data.images.load(atlas_path, check_existing=True)
    for material in (bpy.data.materials[MATERIAL], *(bpy.data.materials[garment] for garment in GARMENTS)):
        tree = material.node_tree
        texture = tree.nodes.new("ShaderNodeTexImage")
        texture.image = image
        tint = tree.nodes.new("ShaderNodeMix")
        tint.data_type = "RGBA"
        tint.blend_type = "MULTIPLY"
        tint.inputs[0].default_value = 1.0
        colour = PREVIEW.get(material.name)
        rgb = [int(colour[k : k + 2], 16) / 255 / NEUTRAL for k in (1, 3, 5)] if colour else [1.0, 1.0, 1.0]
        tint.inputs[7].default_value = (*(((c / 12.92) if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4) for c in rgb), 1.0)
        tree.links.new(texture.outputs["Color"], tint.inputs[6])
        emission = tree.nodes.new("ShaderNodeEmission")
        tree.links.new(tint.outputs[2], emission.inputs["Color"])
        tree.links.new(emission.outputs["Emission"], tree.nodes["Material Output"].inputs["Surface"])
    scene.render.engine = "BLENDER_EEVEE"
    scene.view_settings.view_transform = "Standard"
    scene.render.resolution_x = RENDER_WIDTH
    scene.render.resolution_y = RENDER_WIDTH
    camera = bpy.data.objects.new("camera", bpy.data.cameras.new("camera"))
    camera.data.type = "ORTHO"
    camera.data.ortho_scale = 2.0
    scene.collection.objects.link(camera)
    scene.camera = camera
    for view, angle in (("front", 0.0), ("side", math.pi / 2), ("back", math.pi)):
        camera.location = (4 * math.cos(angle), 4 * math.sin(angle), 0.9)
        camera.rotation_euler = (math.pi / 2, 0.0, angle + math.pi / 2)
        scene.render.filepath = os.path.join(directory, f"{name}_{view}.png")
        bpy.ops.render.render(write_still=True)
    bpy.data.objects.remove(camera)


def main():
    args = parse()
    with open(BUDGETS) as file:
        budgets = json.load(file)
    atlas = load_atlas(args.pack)
    check_ramp_area(atlas)
    models = os.path.join(args.out, "models")
    scratch = staging(models)
    atlas_path = os.path.join(scratch, "pack_characters.png")
    grade = graded(atlas)
    saved_atlas(grade, atlas_path)
    moves = []
    for name, (mesh_name, hair) in FIGURES.items():
        far_name = f"{name}{core.FAR_SUFFIX}"
        for output, family in ((name, "crowd figure"), (far_name, "crowd figure far")):
            body, bones = figure_mesh(args.pack, mesh_name, hair, core.body_height(name))
            tris = decimated(body, budgets["families"][family]["trisPerRoot"], output == name)
            two_bones(body)
            counts = zoned(body, atlas)
            moved = centred_on_swatches(body, grade)
            wrapped_uvs(body)
            root = rigged(output, body, bones)
            moves.append(written(root, output, models, scratch, family))
            print(
                f"pack_crowd: {output}.glb {tris} tris, top {counts['top']} and bottom {counts['bottom']} faces tinted,"
                f" {moved} faces centred on their swatch"
            )
            if args.renders and output == name:
                os.makedirs(args.renders, exist_ok=True)
                render_views(name, args.renders, atlas_path)
    textures = os.path.join(args.out, "textures")
    for size in ATLAS_SIZES:
        staged = os.path.join(scratch, f"pack_characters-{size}.ktx2")
        subprocess.run([KTX2_ENCODER, "color-uastc", atlas_path, staged, str(size)], check=True)
        moves.append((staged, os.path.join(textures, os.path.basename(staged))))
    publish(moves, scratch)
    for _, path in moves:
        print(f"pack_crowd: wrote {path} ({os.path.getsize(path)} bytes)")


if __name__ == "__main__":
    main()
