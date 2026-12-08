"""Taxiworld crowd animation clips: the source of truth for `client/public/models/crowd_anims.glb`.

Run: Blender --background --factory-startup --python tools/art/crowd_anims.py -- <out_dir> <fbx_dir>
Film strips of every clip on one crowd figure, side and front view, eight frames each:
     ... --python tools/art/crowd_anims.py -- <out_dir> <fbx_dir> --strips <ped_figure.glb> <strip_dir>

Frame: metres, Z up, +X forward, +Y left, feet on z = 0, the frame of `intake_core.py`.

Every clip is motion capture downloaded from Mixamo as FBX (`SOURCES` names the file of each clip) and copied
onto the crowd's 18 bones. A Mixamo skeleton has 65 bones; each of ours takes the world turn of one of them
(`MIXAMO`) from its rest pose, so the shoulders, the extra spine joints, the toes and the fingers fold into the
bone above them. Mixamo rests in a T pose and our skeleton with its arms hanging out, so the arm bones are
first turned onto Mixamo's rest arm.

A clip stores, per key, one rotation per bone and the place of the pelvis. Every rotation is a turn about the
axes of the figure (not of the bone), relative to the bone's parent: the world turn of a bone from its rest
pose is the product of the turns down its chain. That makes a clip independent of bone rolls and of the
proportions of a figure, so the file has no mesh and no bind pose: its nodes sit at the joints of a reference
skeleton (`CANON`, built by `intake_core.skeleton`) with no rest rotation, and the client turns the bones of
each crowd figure by the same world turns (`crowdRig.ts`).

Heights are the ones Mixamo recorded, scaled by the ratio of hip heights: a clip on the floor has its pelvis
near the ground. The pelvis is centred over the origin and the ground a clip covers is taken out of it, so
every clip plays in place and the game moves the figure; `report` prints that ground for the client.

The file is written here, not by Blender's glTF exporter: see `write`. A loop is stored without its closing key
(the client wraps it) and a one-shot with every key.
"""

import json
import math
import os
import struct
import sys
from dataclasses import dataclass

import bpy
from mathutils import Quaternion, Vector

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

import intake_core as core  # noqa: E402

X, Y, Z = Vector((1, 0, 0)), Vector((0, 1, 0)), Vector((0, 0, 1))
SIDES = (("l", 1), ("r", -1))

CANON = core.Landmarks(
    height=1.75,
    floor=0.0,
    cx=0.0,
    cy=0.0,
    crotch=0.6575,
    leg_x=0.0,
    hip_y=0.125,
    toe_x=0.14,
    neck_bottom=1.28,
    neck_top=1.37,
    shoulder=1.2275,
    shoulder_y=0.19,
    tip_l=(0.0, 0.488, 0.8015),
    tip_r=(0.0, -0.488, 0.8015),
)
BONES = core.skeleton(CANON)
HEAD = {bone.name: Vector(bone.head) for bone in BONES}
TAIL = {bone.name: Vector(bone.tail) for bone in BONES}
PARENT = {bone.name: bone.parent for bone in BONES}
LIMB = ("upper_arm", "forearm", "hand", "thigh", "shin", "foot")
RIG_BONES = ["root", "hips", "spine", "chest", "neck", "head"] + [f"{part}_{side}" for side in "lr" for part in LIMB]
assert sorted(RIG_BONES) == sorted(HEAD), "RIG_BONES of client/src/render/models/crowdRig.ts and intake_core.skeleton differ"
SOLE = TAIL["foot_l"] - HEAD["foot_l"]
ARM = {side: (TAIL[f"hand_{side}"] - HEAD[f"upper_arm_{side}"]).normalized() for side, _ in SIDES}

TURN_RANGE = math.sqrt(0.5)
PELVIS_UNITS = 1000
FACING = Quaternion(Z, math.pi / 2)
ARM_TUCK = math.radians(10)
"""Each arm is swung this far towards the body about the chest's fore-aft axis: Mixamo's actor holds the arms wide, which on our blocky hands reads as hands sticking out."""
AIRBORNE = 0.04
LEAD_IN = 0.05
MIXAMO = {
    "hips": "Hips",
    "spine": "Spine1",
    "chest": "Spine2",
    "neck": "Neck",
    "head": "Head",
    **{
        f"{ours}_{side}": f"{prefix}{theirs}"
        for side, prefix in (("l", "Left"), ("r", "Right"))
        for ours, theirs in (
            ("upper_arm", "Arm"),
            ("forearm", "ForeArm"),
            ("hand", "Hand"),
            ("thigh", "UpLeg"),
            ("shin", "Leg"),
            ("foot", "Foot"),
        )
    },
}


@dataclass(frozen=True)
class Source:
    """One clip of the game and the Mixamo file it comes from. `rate` is keys per second. `ground` says how the
    figure is stood on z = 0: `feet` lowers the whole clip until its lowest foot touches, `flight` does so on
    every key (a jump keeps its tuck and loses its arc: the game lifts the figure), `kept` trusts the recorded
    pelvis height. `part` cuts a jump: `flight` from take-off to landing, `landing` from there to the end."""

    name: str
    file: str
    rate: float
    loop: bool = True
    ground: str = "feet"
    part: str = ""


SOURCES = (
    Source("idle_a", "Breathing Idle", 4),
    Source("idle_b", "Standing Idle", 4),
    Source("walk_a", "Walk", 16),
    Source("walk_b", "Standard Walk", 14),
    Source("walk_f", "Female Walk", 14),
    Source("walk_drunk", "Drunk Walk", 12),
    Source("jog", "Jogging", 20),
    Source("run_a", "Running Slow", 20),
    Source("run_b", "Running", 24),
    Source("chat_a", "Talking", 6),
    Source("chat_b", "talking-2", 6),
    Source("chat_c", "Talking 3", 6),
    Source("hail", "Waving", 8),
    Source("cheer_a", "Cheering", 10),
    Source("cheer_b", "Clapping", 12),
    Source("leap", "Jump", 24, loop=False, ground="flight", part="flight"),
    Source("recover", "Jump", 20, loop=False, ground="flight", part="landing"),
    Source("leap_run", "Running Jump", 24, loop=False, ground="flight", part="flight"),
    Source("recover_run", "Running Jump", 20, loop=False, ground="flight", part="landing"),
    Source("dismiss", "Dismissing Gesture", 8, loop=False),
    Source("sit", "Sitting", 0, loop=False),
    Source("bench_a", "Sitting", 5),
    Source("bench_b", "Sitting-2", 5),
    Source("bench_laugh", "Sitting Laughing", 6),
    Source("bench_clap", "Sitting Clap", 8),
    Source("floor_idle", "Sitting Idle On the floor", 5, ground="kept"),
    Source("floor_pose", "Sitting Pose On the floor", 0, loop=False, ground="kept"),
    Source("situps", "Situps", 12, ground="kept"),
    Source("stretch", "Arm Stretching", 6),
    Source("dance_twist", "Twist Dance", 12),
    Source("dance_break", "Breakdance Uprock Var 2", 12),
)
STANDING_POSE = "Male Standing Pose"


@dataclass
class Clip:
    """Keys as (turns, pelvis); a loop does not repeat its first key. `ground` is the metres the source covered."""

    name: str
    seconds: float
    loop: bool
    keys: list
    ground: float

    def at(self, phase):
        index = round(phase * (len(self.keys) if self.loop else len(self.keys) - 1))
        return self.keys[index % len(self.keys)]


def world_turns(turns):
    world = {}
    for bone in BONES:
        world[bone.name] = (world[bone.parent] if bone.parent else Quaternion()) @ turns[bone.name]
    return world


def joints(solved):
    """Where every bone's head ends up, for measuring a clip."""
    turns, pelvis = solved
    world, at = world_turns(turns), {}
    for bone in BONES:
        if bone.parent is None:
            at[bone.name] = HEAD[bone.name].copy()
        else:
            at[bone.name] = at[bone.parent] + world[bone.parent] @ (HEAD[bone.name] - HEAD[bone.parent])
        if bone.name == "hips":
            at[bone.name] += pelvis
    return at, world



def smooth(t):
    t = max(0.0, min(1.0, t))
    return t * t * (3 - 2 * t)


def lowest_foot(solved):
    at, world = joints(solved)
    lows = []
    for side, _ in SIDES:
        ankle = at[f"foot_{side}"]
        toe = ankle + world[f"foot_{side}"] @ SOLE
        lows += [ankle.z - HEAD["foot_l"].z, toe.z - TAIL["foot_l"].z]
    return min(lows)


class Capture:
    """One Mixamo file in Blender, read as poses of our skeleton."""

    def __init__(self, path):
        if not os.path.exists(path):
            raise SystemExit(f"missing Mixamo clip {path}")
        bpy.ops.wm.read_factory_settings(use_empty=True)
        bpy.ops.import_scene.fbx(filepath=path)
        self.rig = next(o for o in bpy.data.objects if o.type == "ARMATURE")
        prefix = next(b.name for b in self.rig.data.bones if b.name.endswith("Hips"))[: -len("Hips")]
        self.bones = {ours: prefix + theirs for ours, theirs in MIXAMO.items()}
        self.first, self.last = self.rig.animation_data.action.frame_range
        self.seconds = (self.last - self.first) / bpy.context.scene.render.fps
        world = self.rig.matrix_world
        rest = {ours: world @ self.rig.data.bones[theirs].matrix_local for ours, theirs in self.bones.items()}
        self.rest = {ours: matrix.decompose()[1] for ours, matrix in rest.items()}
        self.scale = HEAD["hips"].z / rest["hips"].translation.z
        self.fit = {}
        for side, _ in SIDES:
            theirs = FACING @ (rest[f"hand_{side}"].translation - rest[f"upper_arm_{side}"].translation)
            fit = ARM[side].rotation_difference(theirs.normalized())
            for part in ("upper_arm", "forearm", "hand"):
                self.fit[f"{part}_{side}"] = fit

    def pose(self, frame, tuck=ARM_TUCK):
        """Our skeleton at `frame`, as (turns, pelvis); the pelvis is where Mixamo's hips are, in our frame and size."""
        scene = bpy.context.scene
        scene.frame_set(int(frame), subframe=frame - int(frame))
        world = {"root": Quaternion()}
        for ours, theirs in self.bones.items():
            now = (self.rig.matrix_world @ self.rig.pose.bones[theirs].matrix).decompose()[1]
            turned = FACING @ now @ self.rest[ours].inverted() @ FACING.inverted()
            world[ours] = turned @ self.fit.get(ours, Quaternion())
        for side, sign in SIDES:
            inward = world["chest"] @ Quaternion(X, -sign * tuck) @ world["chest"].inverted()
            for part in ("upper_arm", "forearm", "hand"):
                world[f"{part}_{side}"] = inward @ world[f"{part}_{side}"]
        turns = {name: world[PARENT[name]].inverted() @ world[name] if PARENT[name] else world[name] for name in HEAD}
        hips = (self.rig.matrix_world @ self.rig.pose.bones[self.bones["hips"]].matrix).translation
        return turns, (FACING @ hips) * self.scale - HEAD["hips"]

    def airborne(self):
        """First and last frame of the clip's highest flight: both feet off the ground, around its highest frame."""
        frames = list(range(int(self.first), int(self.last) + 1))
        lows = [lowest_foot(self.pose(frame)) for frame in frames]
        floor = min(lows)
        peak = max(range(len(lows)), key=lows.__getitem__)
        up = down = peak
        while up > 0 and lows[up - 1] - floor > AIRBORNE:
            up -= 1
        while down < len(lows) - 1 and lows[down + 1] - floor > AIRBORNE:
            down += 1
        return frames[up], frames[down]


def close_loop(keys):
    """Spreads the gap between a loop's last and first pose over its last quarter, and drops the repeated key."""
    (first_turns, first_pelvis), (last_turns, last_pelvis) = keys[0], keys[-1]
    gaps = {name: first_turns[name] @ last_turns[name].inverted() for name in first_turns}
    shift = first_pelvis - last_pelvis
    span = max(1, len(keys) // 4)
    for back in range(span):
        turns, pelvis = keys[-1 - back]
        weight = smooth(1 - back / span)
        for name in turns:
            turns[name] = Quaternion().slerp(gaps[name], weight) @ turns[name]
        pelvis += shift * weight
    return keys[:-1]


def capture(source, folder, cache):
    path = os.path.join(folder, f"{source.file}.fbx")
    if path not in cache:
        cache.clear()
        cache[path] = Capture(path)
        cache["airborne"] = None
    shot = cache[path]
    first, last = shot.first, shot.last
    if source.part:
        cache["airborne"] = cache["airborne"] or shot.airborne()
        up, down = cache["airborne"]
        lead = LEAD_IN * bpy.context.scene.render.fps
        first, last = (max(first, up - lead), down) if source.part == "flight" else (down, last)
    fps = bpy.context.scene.render.fps
    seconds = (last - first) / fps
    count = max(2, round(seconds * source.rate)) if source.rate else 1
    steps = count if source.loop else max(1, count - 1)
    keys = [shot.pose(first + (last - first) * k / steps) for k in range(steps + 1 if count > 1 else 1)]
    start, end = keys[0][1].copy(), keys[-1][1].copy()
    covered = Vector((end.x - start.x, end.y - start.y, 0))
    for k, (_, pelvis) in enumerate(keys):
        pelvis -= covered * (k / max(1, len(keys) - 1))
    if source.loop:
        keys = close_loop(keys)
    centre = sum((pelvis for _, pelvis in keys), Vector()) / len(keys)
    lows = [lowest_foot(key) for key in keys]
    for (_, pelvis), low in zip(keys, lows):
        pelvis.x -= centre.x
        pelvis.y -= centre.y
        if source.ground == "feet":
            pelvis.z -= min(lows)
        elif source.ground == "flight":
            pelvis.z -= low
    return Clip(source.name, 1.0 if count == 1 else seconds, source.loop, keys, covered.length)


def capture_all(folder):
    cache = {}
    return [capture(source, folder, cache) for source in SOURCES]


def standing_pose(folder):
    """Prints where every bone of the garage character points in `Male Standing Pose`, in the frame of
    `client/src/render/persona/pose.ts` (+X forward, +Y up, the figure's left at -Z)."""
    turns, _ = Capture(os.path.join(folder, f"{STANDING_POSE}.fbx")).pose(1, tuck=0)
    world = world_turns(turns)
    print("STANDING in client/src/render/persona/pose.ts:")
    for bone in BONES:
        if bone.parent is None:
            continue
        aim = world[bone.name] @ (TAIL[bone.name] - HEAD[bone.name]).normalized()
        print(f'  ["{bone.name}", [{aim.x:.3f}, {aim.z:.3f}, {-aim.y:.3f}]],')


def gltf_vector(v):
    return (v.x, v.z, -v.y)


def gltf_turn(q):
    return (q.x, q.z, -q.y, q.w)


def packed_turn(q):
    """A rotation in 32 bits: which of x, y, z, w is largest, then the other three at 10 bits each."""
    parts = gltf_turn(q.normalized())
    largest = max(range(4), key=lambda k: abs(parts[k]))
    sign = 1 if parts[largest] >= 0 else -1
    word = largest
    for k in range(4):
        if k != largest:
            word = (word << 10) | round((sign * parts[k] / TURN_RANGE + 1) / 2 * 1023)
    return word


def packed_key(key):
    turns, pelvis = key
    world = world_turns(turns)
    place = [round(c * PELVIS_UNITS) for c in gltf_vector(pelvis)]
    return struct.pack(f"<{len(RIG_BONES)}I3h", *(packed_turn(world[name]) for name in RIG_BONES), *place)


def write(path, clips):
    """A glTF file with the reference skeleton as its nodes and no animation of its own: the keys of every clip
    follow each other in one buffer view (`extras.clipKeys`), `KEY_BYTES` each, in the order of `extras.clips`.
    A key is the world turn of every bone in `RIG_BONES` order (`packed_turn`), then the pelvis offset in millimetres
    as three 16-bit integers. glTF animations cost more bytes in JSON than these keys cost in all."""
    names = [bone.name for bone in BONES]
    nodes = [{"name": "crowd_anims", "children": [1]}]
    for bone in BONES:
        offset = HEAD[bone.name] - (HEAD[bone.parent] if bone.parent else Vector())
        node = {"name": bone.name, "translation": [round(c, 5) for c in gltf_vector(offset)]}
        children = [names.index(other.name) + 1 for other in BONES if other.parent == bone.name]
        if children:
            node["children"] = children
        nodes.append(node)
    data = bytearray()
    for clip in clips:
        for key in clip.keys:
            data += packed_key(key)
    size = len(data)
    data += b"\0" * (-size % 4)
    document = {
        "asset": {"version": "2.0", "generator": "tools/art/crowd_anims.py"},
        "scene": 0,
        "scenes": [{"nodes": [0]}],
        "nodes": nodes,
        "bufferViews": [{"buffer": 0, "byteLength": size}],
        "buffers": [{"byteLength": len(data)}],
        "extras": {
            "clipKeys": 0,
            "clips": [{"name": c.name, "seconds": round(c.seconds, 4), "keys": len(c.keys)} for c in clips],
        },
    }
    text = json.dumps(document, separators=(",", ":")).encode()
    text += b" " * (-len(text) % 4)
    total = 12 + 8 + len(text) + 8 + len(data)
    with open(path, "wb") as out:
        out.write(struct.pack("<4sII", b"glTF", 2, total))
        out.write(struct.pack("<I4s", len(text), b"JSON") + text)
        out.write(struct.pack("<I4s", len(data), b"BIN\0") + bytes(data))
    print(f"wrote {path} ({total} bytes, {len(text)} of them JSON)")


def report(clips):
    """Prints what the client has to agree with: the ground a clip covers, the height of its pelvis and its feet."""
    for clip in clips:
        lows = [lowest_foot(key) for key in clip.keys]
        pelvis = HEAD["hips"].z + clip.keys[0][1].z
        print(
            f"{clip.name}: {clip.seconds:.2f} s, {len(clip.keys)} keys, covers {clip.ground:.2f} m, "
            f"pelvis at {pelvis:.2f} m of {HEAD['hips'].z:.2f} m, lowest foot {min(lows) * 100:+.1f} cm"
        )
    print(f"{sum(len(clip.keys) for clip in clips)} rows in the bone texture")


ZONE_COLOURS = {
    "skin": (0.82, 0.55, 0.38, 1),
    "hair": (0.16, 0.09, 0.05, 1),
    "top": (0.8, 0.25, 0.08, 1),
    "bottom": (0.1, 0.17, 0.35, 1),
    "detail": (0.35, 0.35, 0.35, 1),
}
FRAMES = 8
SPACING = 1.25
PIXELS_PER_METRE = 300


def import_figure(path):
    bpy.ops.import_scene.gltf(filepath=path)
    imported = list(bpy.context.selected_objects)
    rig = next(o for o in imported if o.type == "ARMATURE")
    top = next(o for o in imported if o.parent is None)
    for obj in imported:
        if obj.type != "MESH":
            continue
        for slot in obj.material_slots:
            zone = slot.material.name.split(".")[0]
            shader = slot.material.node_tree.nodes.get("Principled BSDF")
            shader.inputs["Base Color"].default_value = ZONE_COLOURS.get(zone, ZONE_COLOURS["detail"])
            shader.inputs["Roughness"].default_value = 0.9
        for polygon in obj.data.polygons:
            polygon.use_smooth = False
    return top, rig


def arm_fit(rig):
    """Per side, the turn that brings the figure's own arm onto the reference arm, as the client does."""
    fit = {}
    for side, _ in SIDES:
        bones = rig.data.bones
        own = (bones[f"hand_{side}"].head_local - bones[f"upper_arm_{side}"].head_local).normalized()
        reference = (HEAD[f"hand_{side}"] - HEAD[f"upper_arm_{side}"]).normalized()
        fit[side] = own.rotation_difference(reference)
    return fit


def fit_of(name, fit):
    side = name[-1]
    return fit[side] if name.startswith(("upper_arm", "forearm", "hand")) else Quaternion()


def pose_rig(rig, solved, fit):
    turns, pelvis = solved
    scale = rig.data.bones["hips"].head_local.z / HEAD["hips"].z
    for bone in rig.pose.bones:
        rest = rig.data.bones[bone.name].matrix_local.to_quaternion()
        own = fit_of(bone.name, fit)
        above = fit_of(PARENT[bone.name], fit) if PARENT[bone.name] else Quaternion()
        bone.rotation_mode = "QUATERNION"
        bone.rotation_quaternion = rest.inverted() @ above.inverted() @ turns[bone.name] @ own @ rest
        bone.location = rest.inverted() @ (pelvis * scale) if bone.name == "hips" else Vector()


def strip_stage(height):
    scene = bpy.context.scene
    scene.render.engine = "BLENDER_EEVEE"
    scene.render.resolution_x = round(FRAMES * SPACING * PIXELS_PER_METRE)
    scene.render.resolution_y = round(height * PIXELS_PER_METRE)
    scene.render.resolution_percentage = 100
    scene.view_settings.view_transform = "Standard"
    camera = scene.camera
    camera.data.ortho_scale = FRAMES * SPACING
    return camera


def strips(clips, figure, out):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    world = bpy.data.worlds.new("backdrop")
    world.use_nodes = True
    world.node_tree.nodes["Background"].inputs[0].default_value = (0.86, 0.88, 0.9, 1)
    world.node_tree.nodes["Background"].inputs[1].default_value = 1.0
    scene.world = world
    sun = bpy.data.objects.new("sun", bpy.data.lights.new("sun", "SUN"))
    sun.data.energy = 3.0
    sun.rotation_euler = (math.radians(50), 0, math.radians(120))
    scene.collection.objects.link(sun)
    bpy.ops.mesh.primitive_cube_add(size=1, location=(0, 0, -0.5), scale=(60, 60, 1))
    ground = bpy.context.active_object
    ground.data.materials.append(bpy.data.materials.new("ground"))
    ground.data.materials[0].diffuse_color = (0.2, 0.22, 0.25, 1)
    camera = bpy.data.objects.new("camera", bpy.data.cameras.new("camera"))
    camera.data.type = "ORTHO"
    scene.collection.objects.link(camera)
    scene.camera = camera
    actors = [import_figure(figure) for _ in range(FRAMES)]
    fit = arm_fit(actors[0][1])
    middle = (FRAMES - 1) * SPACING / 2
    os.makedirs(out, exist_ok=True)
    label = os.path.splitext(os.path.basename(figure))[0]
    for clip in clips:
        height = 2.4
        strip_stage(height)
        marks = [k / FRAMES for k in range(FRAMES)] if clip.loop else [k / (FRAMES - 1) for k in range(FRAMES)]
        for (_, rig), mark in zip(actors, marks):
            pose_rig(rig, clip.at(mark), fit)
        views = {
            "side": (X, Vector((middle, -20, height / 2 - 0.25)), (math.radians(90), 0, 0)),
            "front": (Y, Vector((20, middle, height / 2 - 0.25)), (math.radians(90), 0, math.radians(90))),
        }
        for view, (along, eye, angles) in views.items():
            for k, (top, _) in enumerate(actors):
                top.location = along * (k * SPACING)
            camera.location = eye
            camera.rotation_euler = angles
            scene.render.filepath = os.path.join(out, f"{label}-{clip.name}-{view}.png")
            bpy.ops.render.render(write_still=True)


def main():
    args = sys.argv[sys.argv.index("--") + 1 :]
    clips = capture_all(args[1])
    standing_pose(args[1])
    write(os.path.join(args[0], "crowd_anims.glb"), clips)
    report(clips)
    if "--strips" in args:
        at = args.index("--strips")
        strips(clips, args[at + 1], args[at + 2])


if __name__ == "__main__":
    main()
