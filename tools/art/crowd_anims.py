"""Taxiworld crowd animation clips: the source of truth for `client/public/models/crowd_anims.glb`.

Run: Blender --background --factory-startup --python tools/art/crowd_anims.py -- <out_dir>
Film strips of every clip on one crowd figure, side and front view, eight frames each:
     ... --python tools/art/crowd_anims.py -- <out_dir> --strips <ped_figure.glb> <strip_dir>

Frame: metres, Z up, +X forward, +Y left, feet on z = 0, the frame of `intake_core.py`.

A clip is a function of its phase (0..1) that returns a pose description: where the pelvis is, how the trunk
bends, what each arm does and where each foot stands. `solve` turns the description into one rotation per
bone; a planted foot is reached with two-bone inverse kinematics, so feet stay where the description puts them.

Every rotation is a turn about the axes of the figure (not of the bone), relative to the bone's parent: the
world turn of a bone from its rest pose is the product of the turns down its chain. That makes a clip
independent of bone rolls and of the proportions of a figure, so the file has no mesh and no bind pose: its
nodes sit at the joints of a reference skeleton (`CANON`, built by `intake_core.skeleton`) with no rest
rotation, and the client turns the bones of each crowd figure by the same world turns (`crowdRig.ts`).

The file is written here, not by Blender's glTF exporter: one time accessor per clip, rotations as normalized
16-bit quaternions and no channel for a bone that stays within `STILL` of its rest. The exporter's file was over the size budget
from its JSON alone.
"""

import json
import math
import os
import struct
import sys
from dataclasses import dataclass, field

import bpy
from mathutils import Quaternion, Vector

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

import intake_core as core  # noqa: E402

X, Y, Z = Vector((1, 0, 0)), Vector((0, 1, 0)), Vector((0, 0, 1))
DOWN = -Z
SIDES = (("l", 1), ("r", -1))
TAU = math.tau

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
THIGH = (TAIL["thigh_l"] - HEAD["thigh_l"]).length
SHIN = (TAIL["shin_l"] - HEAD["shin_l"]).length
SOLE = TAIL["foot_l"] - HEAD["foot_l"]
TOE = Vector((0.24, 0.0, -HEAD["foot_l"].z))
ARM = {side: (TAIL[f"hand_{side}"] - HEAD[f"upper_arm_{side}"]).normalized() for side, _ in SIDES}
ARM_HANG = 0.12
HANG = ARM["l"].angle(DOWN) - ARM_HANG
HINGE = {side: X.cross(ARM[side]).normalized() for side, _ in SIDES}

STRIDE = 1.0
STANCE = 0.6
FOOT_FRONT = 0.25
TOE_OFF = 0.5
STILL = math.radians(1.5)
LEAP_HEIGHT = 1.1


def turn(axis, angle):
    return Quaternion(axis, angle)


def swing(angle):
    """A hanging limb swings forward."""
    return turn(Y, -angle)


def bow(angle):
    """An upright part tips forward; a foot points its toe down."""
    return turn(Y, angle)


def twist(angle):
    """Turns to the left, seen from above."""
    return turn(Z, angle)


def lean(angle):
    """An upright part tips to the right."""
    return turn(X, angle)


def smooth(t):
    t = max(0.0, min(1.0, t))
    return t * t * (3 - 2 * t)


def ramp(t, start, end):
    return smooth((t - start) / (end - start))


def pulse(t, start, peak, end):
    return ramp(t, start, peak) * (1 - ramp(t, peak, end))


def wave(t, cycles=1.0, shift=0.0):
    return math.sin(TAU * (cycles * t + shift))


@dataclass
class Arm:
    """`swing` forward from hanging, `out` away from the side, `flex` at the elbow, `sway` of the forearm to the side."""

    swing: float = 0.0
    out: float = 0.0
    flex: float = 0.1
    sway: float = 0.0
    turn: float = 0.0


@dataclass
class Planted:
    """A foot whose ankle stands `at` from its rest place, toe pitched down by `pitch`."""

    at: Vector = field(default_factory=Vector)
    pitch: float = 0.0


@dataclass
class Free:
    """A leg posed by its angles: thigh forward, thigh out to its side, knee bend, toe down."""

    swing: float = 0.0
    out: float = 0.0
    knee: float = 0.0
    pitch: float = 0.0


@dataclass
class Pose:
    pelvis: Vector = field(default_factory=Vector)
    hips: Quaternion = field(default_factory=Quaternion)
    spine: Quaternion = field(default_factory=Quaternion)
    chest: Quaternion = field(default_factory=Quaternion)
    neck: Quaternion = field(default_factory=Quaternion)
    head: Quaternion = field(default_factory=Quaternion)
    arm_l: Arm = field(default_factory=Arm)
    arm_r: Arm = field(default_factory=Arm)
    leg_l: Planted | Free = field(default_factory=Planted)
    leg_r: Planted | Free = field(default_factory=Planted)


def two_bone(hip, ankle):
    """Directions of thigh and shin that put the ankle at `ankle`, knee forward; a target out of reach is pulled in."""
    reach = ankle - hip
    distance = min(reach.length, THIGH + SHIN - 1e-4)
    toward = reach.normalized()
    cosine = (THIGH**2 + distance**2 - SHIN**2) / (2 * THIGH * distance)
    axis = toward.cross(X)
    axis = axis.normalized() if axis.length > 1e-6 else -Y
    thigh = turn(axis, math.acos(max(-1.0, min(1.0, cosine)))) @ toward
    shin = (hip + toward * distance - (hip + thigh * THIGH)).normalized()
    return thigh, shin


def solve(pose):
    """`pose` as ({bone: turn relative to its parent, about the figure's axes}, pelvis offset)."""
    turns = {name: Quaternion() for name in HEAD}
    for name in ("hips", "spine", "chest", "neck", "head"):
        turns[name] = getattr(pose, name)
    for side, sign in SIDES:
        arm = getattr(pose, f"arm_{side}")
        turns[f"upper_arm_{side}"] = twist(sign * arm.turn) @ swing(arm.swing) @ turn(X, sign * (arm.out - HANG))
        turns[f"forearm_{side}"] = turn(X, sign * arm.sway) @ turn(HINGE[side], -arm.flex)
        leg = getattr(pose, f"leg_{side}")
        if isinstance(leg, Planted):
            hip = HEAD["hips"] + pose.pelvis + pose.hips @ (HEAD[f"thigh_{side}"] - HEAD["hips"])
            thigh, shin = two_bone(hip, HEAD[f"foot_{side}"] + leg.at)
            upper, lower = DOWN.rotation_difference(thigh), DOWN.rotation_difference(shin)
            foot = bow(leg.pitch)
        else:
            upper = pose.hips @ turn(X, sign * leg.out) @ swing(leg.swing)
            lower = upper @ swing(-leg.knee)
            foot = lower @ bow(leg.pitch)
        turns[f"thigh_{side}"] = pose.hips.inverted() @ upper
        turns[f"shin_{side}"] = upper.inverted() @ lower
        turns[f"foot_{side}"] = lower.inverted() @ foot
    return turns, pose.pelvis.copy()


def blend(first, second, weight):
    """Two solved poses mixed bone by bone."""
    turns = {name: first[0][name].slerp(second[0][name], weight) for name in first[0]}
    return turns, first[1].lerp(second[1], weight)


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


@dataclass(frozen=True)
class Gait:
    """One pace of walking or running: ground covered per cycle, the share of it a foot is on the ground, how high the
    swinging foot goes, how low the pelvis rides and how far it bobs, the arm swing and elbow bend, the forward bow."""

    stride: float
    stance: float = 0.6
    lift: float = 0.07
    heel: float = 0.25
    sink: float = 0.022
    bob: float = 0.028
    arm: float = 0.42
    flex: float = 0.3
    bend: float = 0.04


STROLL = Gait(stride=0.8, stance=0.62, lift=0.05, arm=0.3, flex=0.25, bend=0.02)
WALK = Gait(stride=STRIDE)
BRISK = Gait(stride=1.15, stance=0.58, lift=0.09, sink=0.045, arm=0.55, flex=0.55, bend=0.07)
RUN = Gait(stride=2.1, stance=0.3, lift=0.3, heel=0.05, sink=0.07, bob=0.03, arm=0.65, flex=1.5, bend=0.16)


def front_of(gait):
    return FOOT_FRONT - (STRIDE * STANCE - gait.stride * gait.stance) / 2


def stepping_foot(phase, gait):
    """One foot through a cycle that starts at its heel strike: on the ground it moves back at the ground speed,
    rolls onto the toe, then swings forward and lands moving back at that speed again."""
    front = front_of(gait)
    heel_strike = -gait.heel * (1 - ramp(phase, 0.0, 0.1))
    toe_off = TOE_OFF * ramp(phase, 0.38 * gait.stance / STANCE, gait.stance)
    if phase <= gait.stance:
        pitch = heel_strike + toe_off
        roll = TOE - bow(toe_off) @ TOE
        return Planted(Vector((front - gait.stride * phase, 0, 0)) + roll, pitch)
    lifted = TOE - bow(TOE_OFF) @ TOE
    start = Vector((front - gait.stride * gait.stance, 0, 0)) + lifted
    s = (phase - gait.stance) / (1 - gait.stance)
    slope = -gait.stride * (1 - gait.stance)
    hermite = (
        (2 * s**3 - 3 * s**2 + 1) * start.x
        + (s**3 - 2 * s**2 + s) * slope
        + (-2 * s**3 + 3 * s**2) * front
        + (s**3 - s**2) * slope
    )
    height = start.z * (1 - smooth(s)) + gait.lift * math.sin(math.pi * s) ** 2
    pitch = TOE_OFF + (-gait.heel - TOE_OFF) * ramp(s, 0.0, 0.8)
    return Planted(Vector((hermite, 0, height)), pitch)


def stepping(t, gait):
    beat = math.cos(TAU * t)
    side = math.sin(TAU * t)
    pose = Pose(
        pelvis=Vector((0, 0.02 * side, -gait.sink - gait.bob * (0.5 + 0.5 * math.cos(2 * TAU * t)))),
        hips=twist(-0.1 * beat) @ lean(0.04 * side),
        spine=bow(gait.bend) @ twist(0.08 * beat) @ lean(-0.04 * side),
        chest=twist(0.1 * beat),
        neck=twist(-0.08 * beat) @ bow(-0.02 + 0.02 * math.cos(2 * TAU * t)),
        leg_l=stepping_foot(t % 1.0, gait),
        leg_r=stepping_foot((t + 0.5) % 1.0, gait),
    )
    for name, sign in (("arm_l", -1), ("arm_r", 1)):
        reach = sign * beat
        setattr(pose, name, Arm(swing=gait.arm * reach, out=0.02, flex=gait.flex + 0.2 * reach))
    return pose


def running(t):
    """Arms bent and pumping, trunk leaning forward, a short stance and a flight between the steps: the pelvis is
    lowest at mid-stance and highest in the flight."""
    beat = math.cos(TAU * t)
    side = math.sin(TAU * t)
    bounce = math.cos(2 * TAU * (t - RUN.stance / 2))
    pose = Pose(
        pelvis=Vector((0.03, 0.012 * side, -RUN.sink - RUN.bob * bounce)),
        hips=twist(-0.14 * beat) @ lean(0.03 * side),
        spine=bow(RUN.bend) @ twist(0.1 * beat) @ lean(-0.03 * side),
        chest=twist(0.14 * beat) @ bow(0.04),
        neck=twist(-0.12 * beat) @ bow(-0.14),
        head=bow(-0.06),
        leg_l=stepping_foot(t % 1.0, RUN),
        leg_r=stepping_foot((t + 0.5) % 1.0, RUN),
    )
    for name, sign in (("arm_l", -1), ("arm_r", 1)):
        reach = sign * beat
        setattr(pose, name, Arm(swing=RUN.arm * reach + 0.15, out=0.08, flex=RUN.flex + 0.25 * reach))
    return pose


def stroll(t):
    return solve(stepping(t, STROLL))


def walk(t):
    return solve(stepping(t, WALK))


def brisk(t):
    return solve(stepping(t, BRISK))


def run(t):
    return solve(running(t))


def idle(t):
    shift = wave(t)
    breath = wave(t, 2)
    return solve(
        Pose(
            pelvis=Vector((0, 0.022 * shift, -0.006 - 0.004 * shift * shift)),
            hips=lean(0.03 * shift),
            spine=lean(-0.035 * shift) @ bow(0.01 + 0.01 * breath),
            chest=bow(-0.015 * breath) @ twist(0.03 * wave(t, 1, 0.2)),
            neck=lean(0.01 * shift),
            head=twist(0.14 * wave(t, 1, 0.1)) @ bow(0.03 * wave(t, 1, 0.35)),
            arm_l=Arm(swing=0.03 * wave(t, 1, 0.3), out=0.02 + 0.015 * breath, flex=0.14),
            arm_r=Arm(swing=-0.03 * wave(t, 1, 0.3), out=0.02 + 0.015 * breath, flex=0.14),
        )
    )


def chat(t):
    shift = wave(t)
    talk = pulse(t, 0.05, 0.2, 0.55)
    shrug = pulse(t, 0.6, 0.72, 0.92)
    beat = wave(t, 6)
    nod = pulse(t, 0.5, 0.56, 0.66) + 0.5 * pulse(t, 0.86, 0.9, 0.98)
    return solve(
        Pose(
            pelvis=Vector((0, -0.03 + 0.01 * shift, -0.008)),
            hips=lean(-0.045 + 0.01 * shift) @ twist(-0.03),
            spine=lean(0.05 - 0.01 * shift) @ bow(0.02 + 0.03 * talk),
            chest=twist(0.05 * talk - 0.04 * shrug) @ bow(-0.02 * shrug),
            neck=bow(0.12 * nod),
            head=twist(0.1 * wave(t, 1, 0.15)) @ lean(0.05 * talk - 0.06 * shrug) @ bow(0.1 * nod),
            arm_l=Arm(
                swing=0.05 + 0.3 * shrug,
                out=0.03 + 0.25 * shrug,
                flex=0.2 + 1.2 * shrug,
                turn=-0.3 * shrug,
            ),
            arm_r=Arm(
                swing=0.05 + 0.65 * talk + 0.3 * shrug,
                out=0.03 + 0.12 * talk + 0.25 * shrug,
                flex=0.2 + (1.25 + 0.22 * beat) * talk + 1.2 * shrug,
                sway=0.18 * beat * talk,
                turn=-0.2 * talk - 0.3 * shrug,
            ),
        )
    )


def hop(t, start, end, height, crouch):
    """Pelvis height and foot lift of one hop: a dip before take-off, the flight, a dip on landing."""
    span = end - start
    dip = crouch * (pulse(t, start - 0.9 * span, start - 0.15 * span, start + 0.1 * span))
    dip += crouch * pulse(t, end - 0.1 * span, end + 0.2 * span, end + span)
    air = (t - start) / span
    flight = height * 4 * air * (1 - air) if 0 < air < 1 else 0.0
    return flight - dip, flight


def airborne_feet(pose, flight, height):
    tuck = flight / height if height else 0.0
    for side, sign in SIDES:
        at = Vector((-0.03 * tuck, 0.01 * sign * tuck, flight * (1 - 0.3 * tuck)))
        pointed = math.asin(min(1.0, at.z / TOE.length))
        setattr(pose, f"leg_{side}", Planted(at, min(0.75, pointed)))


def hail(t):
    pelvis, flight = hop(t, 0.1, 0.34, 0.3, 0.09)
    wag = wave(t, 3, 0.1)
    up = 1 - 0.15 * pulse(t, 0.0, 0.07, 0.16)
    pose = Pose(
        pelvis=Vector((0.01, 0.01, pelvis - 0.004)),
        hips=lean(-0.03),
        spine=bow(0.03 - 0.5 * min(0.0, pelvis)) @ lean(-0.05),
        chest=lean(-0.07) @ twist(-0.06),
        neck=bow(-0.08),
        head=bow(-0.1) @ lean(0.03 * wag),
        arm_l=Arm(swing=-0.1 + 0.2 * flight, out=0.12 + 1.2 * flight, flex=0.35),
        arm_r=Arm(swing=2.75 * up, out=0.3, flex=0.25 + 0.15 * wag, sway=0.42 * wag),
    )
    airborne_feet(pose, flight, 0.3)
    return solve(pose)


def cheer(t):
    first, flight_a = hop(t, 0.08, 0.36, 0.22, 0.07)
    second, flight_b = hop(t, 0.58, 0.86, 0.22, 0.07)
    wrap, _ = hop(t - 1, 0.08, 0.36, 0.22, 0.07)
    lead, _ = hop(t + 1, 0.58, 0.86, 0.22, 0.07)
    pelvis = first + second + wrap + lead
    flight = flight_a + flight_b
    pump = wave(t, 2, 0.05)
    pose = Pose(
        pelvis=Vector((0, 0, pelvis)),
        spine=bow(-0.03 - 0.4 * min(0.0, pelvis)),
        chest=bow(-0.06) @ twist(0.05 * wave(t, 1)),
        neck=bow(-0.1),
        head=bow(-0.12) @ lean(0.06 * wave(t, 1)),
        arm_l=Arm(swing=2.55 + 0.25 * pump, out=0.5, flex=0.55 - 0.45 * pump),
        arm_r=Arm(swing=2.55 - 0.25 * pump, out=0.5, flex=0.55 + 0.45 * pump),
    )
    airborne_feet(pose, flight, 0.22)
    return solve(pose)


def crouched(depth, arms):
    return Pose(
        pelvis=Vector((-0.03, 0, -depth)),
        hips=bow(0.25 * depth / 0.2),
        spine=bow(0.2 * depth / 0.2),
        chest=bow(0.1),
        neck=bow(-0.2),
        head=bow(-0.15),
        arm_l=arms,
        arm_r=arms,
    )


def landing():
    return solve(crouched(0.2, Arm(swing=0.5, out=0.75, flex=0.7)))


def leap(t):
    take_off = solve(crouched(0.14, Arm(swing=-0.5, out=0.25, flex=0.5)))
    flying = solve(
        Pose(
            hips=bow(0.12),
            spine=bow(-0.1),
            chest=bow(-0.12),
            head=bow(-0.1),
            arm_l=Arm(swing=2.5, out=0.95, flex=0.35),
            arm_r=Arm(swing=2.3, out=1.0, flex=0.5),
            leg_l=Free(swing=1.15, out=0.08, knee=1.5, pitch=0.5),
            leg_r=Free(swing=-0.45, out=0.1, knee=0.85, pitch=0.7),
        )
    )
    reaching = solve(
        Pose(
            hips=bow(0.2),
            spine=bow(0.1),
            arm_l=Arm(swing=1.3, out=0.9, flex=0.5),
            arm_r=Arm(swing=1.2, out=0.9, flex=0.5),
            leg_l=Free(swing=0.5, out=0.08, knee=0.45, pitch=-0.1),
            leg_r=Free(swing=0.2, out=0.08, knee=0.5, pitch=0.2),
        )
    )
    if t < 0.3:
        return blend(take_off, flying, ramp(t, 0.0, 0.3))
    if t < 0.82:
        return blend(flying, reaching, ramp(t, 0.5, 0.82))
    return blend(reaching, landing(), ramp(t, 0.82, 1.0))


def recover(t):
    startled = solve(
        Pose(
            pelvis=Vector((-0.02, 0, -0.05)),
            hips=bow(0.05),
            spine=bow(-0.06),
            chest=bow(-0.08) @ twist(0.12 * wave(t, 2)),
            neck=twist(0.3 * wave(t, 2)),
            head=twist(0.35 * wave(t, 2)),
            arm_l=Arm(swing=0.3, out=0.95 + 0.1 * wave(t, 3), flex=1.0),
            arm_r=Arm(swing=0.3, out=0.95 + 0.1 * wave(t, 3, 0.3), flex=1.0),
        )
    )
    if t < 0.5:
        return blend(landing(), startled, ramp(t, 0.0, 0.45))
    return blend(startled, idle(0.0), ramp(t, 0.55, 1.0))


def sit(_t):
    return solve(
        Pose(
            spine=bow(-0.04),
            head=bow(0.03),
            arm_l=Arm(swing=0.35, out=0.05, flex=0.9),
            arm_r=Arm(swing=0.35, out=0.05, flex=0.9),
            leg_l=Free(swing=1.42, out=0.06, knee=1.5, pitch=0.0),
            leg_r=Free(swing=1.42, out=0.06, knee=1.5, pitch=0.0),
        )
    )


@dataclass(frozen=True)
class Clip:
    name: str
    pose: object
    seconds: float
    keys: int
    loop: bool


CLIPS = (
    Clip("idle", idle, 4.0, 12, True),
    Clip("walk", walk, 1.0, 16, True),
    Clip("stroll", stroll, 1.15, 16, True),
    Clip("brisk", brisk, 0.73, 16, True),
    Clip("run", run, 0.67, 16, True),
    Clip("chat", chat, 4.8, 24, True),
    Clip("hail", hail, 1.6, 20, True),
    Clip("cheer", cheer, 1.05, 12, True),
    Clip("leap", leap, 0.5, 10, False),
    Clip("recover", recover, 0.6, 8, False),
    Clip("sit", sit, 1.0, 1, False),
)


def phases(clip):
    """The phase of every key in the file: a loop ends on its first key again, a one-shot on its last pose."""
    if clip.keys == 1:
        return [0.0, 0.0]
    return [k / clip.keys for k in range(clip.keys + 1)] if clip.loop else [k / (clip.keys - 1) for k in range(clip.keys)]


def gltf_vector(v):
    return (v.x, v.z, -v.y)


def gltf_turn(q):
    return (q.x, q.z, -q.y, q.w)


class Buffer:
    def __init__(self):
        self.data = bytearray()
        self.accessors = []

    def add(self, values, layout, kind, component, **more):
        while len(self.data) % 4:
            self.data.append(0)
        offset = len(self.data)
        for value in values:
            self.data += struct.pack(layout, *value)
        self.accessors.append({"bufferView": 0, "byteOffset": offset, "componentType": component, "count": len(values), "type": kind, **more})
        return len(self.accessors) - 1


def packed(q):
    return tuple(round(max(-1.0, min(1.0, c)) * 32767) for c in gltf_turn(q))


def continuous(turns):
    """Quaternions of one channel with no sign flip between neighbours, so interpolating takes the short way."""
    out = [turns[0]]
    for q in turns[1:]:
        out.append(-q if q.dot(out[-1]) < 0 else q)
    return out


def write(path):
    names = [bone.name for bone in BONES]
    nodes = [{"name": "crowd_anims", "children": [1]}]
    for bone in BONES:
        offset = HEAD[bone.name] - (HEAD[bone.parent] if bone.parent else Vector())
        node = {"name": bone.name, "translation": [round(c, 5) for c in gltf_vector(offset)]}
        children = [names.index(other.name) + 1 for other in BONES if other.parent == bone.name]
        if children:
            node["children"] = children
        nodes.append(node)
    buffer, animations = Buffer(), []
    for clip in CLIPS:
        marks = phases(clip)
        solved = [clip.pose(mark) for mark in marks]
        times = [(mark * clip.seconds,) for mark in marks] if clip.keys > 1 else [(0.0,), (clip.seconds,)]
        clock = buffer.add(times, "<f", "SCALAR", 5126, min=[0], max=[clip.seconds])
        samplers, channels = [], []

        def channel(node, path, output):
            samplers.append({"input": clock, "output": output})
            channels.append({"sampler": len(samplers) - 1, "target": {"node": node, "path": path}})

        for name in names:
            turns = continuous([turns[name] for turns, _ in solved])
            if all(q.angle < STILL for q in turns):
                continue
            output = buffer.add([packed(q) for q in turns], "<4h", "VEC4", 5122, normalized=True)
            channel(names.index(name) + 1, "rotation", output)
        if any(pelvis.length > 1e-5 for _, pelvis in solved):
            places = [gltf_vector(HEAD["hips"] - HEAD["root"] + pelvis) for _, pelvis in solved]
            channel(names.index("hips") + 1, "translation", buffer.add(places, "<3f", "VEC3", 5126))
        animations.append({"name": clip.name, "samplers": samplers, "channels": channels})
    while len(buffer.data) % 4:
        buffer.data.append(0)
    document = {
        "asset": {"version": "2.0", "generator": "tools/art/crowd_anims.py"},
        "scene": 0,
        "scenes": [{"nodes": [0]}],
        "nodes": nodes,
        "animations": animations,
        "accessors": buffer.accessors,
        "bufferViews": [{"buffer": 0, "byteLength": len(buffer.data)}],
        "buffers": [{"byteLength": len(buffer.data)}],
    }
    text = json.dumps(document, separators=(",", ":")).encode()
    text += b" " * (-len(text) % 4)
    total = 12 + 8 + len(text) + 8 + len(buffer.data)
    with open(path, "wb") as out:
        out.write(struct.pack("<4sII", b"glTF", 2, total))
        out.write(struct.pack("<I4s", len(text), b"JSON") + text)
        out.write(struct.pack("<I4s", len(buffer.data), b"BIN\0") + bytes(buffer.data))
    print(f"wrote {path} ({total} bytes, {len(text)} of them JSON)")


GAITS = {
    "stroll": (STROLL, lambda t: stepping(t, STROLL)),
    "walk": (WALK, lambda t: stepping(t, WALK)),
    "brisk": (BRISK, lambda t: stepping(t, BRISK)),
    "run": (RUN, running),
}


def slip(gait, describe):
    """How far, at most, a foot on the ground ends up from where the cycle puts it: what a leg too short pulls in."""
    worst = 0.0
    for k in range(64):
        t = k / 64
        pose = describe(t)
        at, _ = joints(solve(pose))
        for side, shift in (("l", 0.0), ("r", 0.5)):
            if (t + shift) % 1.0 > gait.stance:
                continue
            wanted = HEAD[f"foot_{side}"] + getattr(pose, f"leg_{side}").at
            worst = max(worst, (at[f"foot_{side}"] - wanted).length)
    return worst


def report():
    """Prints what the client has to agree with: the ground a cycle covers and how far feet sink, float or slip."""
    for clip in CLIPS:
        lows = []
        for mark in phases(clip):
            at, world = joints(clip.pose(mark))
            for side, _ in SIDES:
                ankle = at[f"foot_{side}"]
                toe = ankle + world[f"foot_{side}"] @ SOLE
                lows.append(min(ankle.z - HEAD["foot_l"].z, toe.z - TAIL["foot_l"].z))
        print(f"{clip.name}: {clip.seconds} s, {clip.keys} keys, lowest foot {min(lows) * 100:+.1f} cm")
    for name, (gait, describe) in GAITS.items():
        print(f"{name}: one cycle covers {gait.stride} m (GAIT_STRIDE in client/src/render/crowdMotion.ts), "
              f"planted foot slips {slip(gait, describe) * 100:.1f} cm")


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


def strips(figure, out):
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
    for clip in CLIPS:
        height = 3.3 if clip.name == "leap" else 2.4
        strip_stage(height)
        marks = [k / FRAMES for k in range(FRAMES)] if clip.loop else [k / (FRAMES - 1) for k in range(FRAMES)]
        for (_, rig), mark in zip(actors, marks):
            pose_rig(rig, clip.pose(mark), fit)
        views = {
            "side": (X, Vector((middle, -20, height / 2 - 0.25)), (math.radians(90), 0, 0)),
            "front": (Y, Vector((20, middle, height / 2 - 0.25)), (math.radians(90), 0, math.radians(90))),
        }
        for view, (along, eye, angles) in views.items():
            for k, (top, _) in enumerate(actors):
                lift = LEAP_HEIGHT * math.sin(math.pi * marks[k]) if clip.name == "leap" else 0.0
                top.location = along * (k * SPACING) + Z * lift
            camera.location = eye
            camera.rotation_euler = angles
            scene.render.filepath = os.path.join(out, f"{label}-{clip.name}-{view}.png")
            bpy.ops.render.render(write_still=True)


def main():
    args = sys.argv[sys.argv.index("--") + 1 :]
    write(os.path.join(args[0], "crowd_anims.glb"))
    report()
    if "--strips" in args:
        at = args.index("--strips")
        strips(args[at + 1], args[at + 2])


if __name__ == "__main__":
    main()
