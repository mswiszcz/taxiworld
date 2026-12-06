"""Pure rules of the model intake (`intake.py`): names, budgets, atlas slots, skeleton fitting, weights, face and hand shapes.

No Blender here, so `python3 -m unittest intake_test` runs anywhere. Frame: metres, Z up, +X forward, +Y left,
feet on z = 0 (the contract of [[Vehicles and Characters]]).
"""

import fnmatch
import json
import math
import struct
from dataclasses import dataclass

ATLAS_SIZE = 1024
MALE_HEIGHT = 1.75
FEMALE_HEIGHT = 1.68

FACE_PARTS = ("eye_l", "eye_r", "brow_l", "brow_r", "mouth")
NOSE = "nose"
FACING_TURN = {"+X": 0, "+Y": -90, "-X": 180, "-Y": 90}
HAND_SHAPES = ("fist", "thumbs_up", "point")
SIDES = ("l", "r")
SIDE_SIGNS = (("l", 1), ("r", -1))
SIDES_SUFFIXES = tuple(f"_{side}" for side in SIDES)

NECK_SEARCH = (0.74, 0.92)
NECK_FALLBACK = 0.80
CROTCH_SEARCH = (0.20, 0.60)
CROTCH_FALLBACK = 0.46
ANKLE = 0.05
ELBOW = 0.4
WRIST = 0.8
BLEND = 0.03
ARM_REACH = 0.1
EYE_LINE = 0.6


@dataclass(frozen=True)
class Kind:
    prefix: str
    material: str
    mesh: str
    atlas: str
    cell: int


KINDS = {
    "body": Kind("body_base_", "skin", "body", "character_kit", 256),
    "hair": Kind("hair_", "hair", "piece", "character_kit", 128),
    "hat": Kind("hat_", "hat", "piece", "character_kit", 128),
    "glasses": Kind("glasses_", "glasses", "piece", "character_kit", 64),
    "top": Kind("top_", "top", "piece", "character_kit", 160),
    "bottom": Kind("bottom_", "bottom", "piece", "character_kit", 160),
    "shoes": Kind("shoes_", "shoes", "piece", "character_kit", 128),
    "gloves": Kind("gloves_", "gloves", "piece", "character_kit", 64),
    "bag": Kind("bag_", "bag", "piece", "character_kit", 128),
    "animal": Kind("", "coat", "body", "animals", 256),
}

QUEUE = {
    "body": ["body_base_male", "body_base_female"],
    "hair": [
        "hair_neat",
        "hair_spiky",
        "hair_tousled",
        "hair_ponytail",
        "hair_bob",
        "hair_buzz",
        "hair_curly",
        "hair_long_wavy",
    ],
    "hat": ["hat_flat_cap", "hat_cap_plain", "hat_cap_checker", "hat_beanie"],
    "glasses": ["glasses_sunglasses", "glasses_rimmed", "glasses_heart"],
    "top": [
        "top_tshirt",
        "top_open_shirt",
        "top_crop_jacket",
        "top_bomber",
        "top_tank",
        "top_hoodie",
        "top_crop_star",
        "top_blazer",
        "top_tweed_jacket",
        "top_hivis",
        "top_oxford",
    ],
    "bottom": ["bottom_jeans", "bottom_cargo", "bottom_chinos", "bottom_denim_shorts", "bottom_pleated_skirt"],
    "shoes": ["shoes_lightning", "shoes_sneakers", "shoes_dress", "shoes_boots"],
    "gloves": ["gloves_fingerless"],
    "bag": ["bag_backpack", "bag_shopping"],
    "animal": ["cat", "dog", "fox", "squirrel", "horse", "duck", "swan", "pigeon", "gull"],
}

FAMILY_OF_KIND = {
    "body": "character body",
    "hair": "character hair",
    "hat": "character hat",
    "glasses": "character glasses",
    "top": "character top",
    "bottom": "character bottom",
    "shoes": "character shoes",
    "gloves": "character gloves",
    "bag": "character bag",
    "animal": "animal",
}

PIECE_KINDS = tuple(kind for kind in KINDS if kind not in ("body", "animal"))


def kind_of(name):
    """The kind of a Tripo Queue asset name."""
    for kind, names in QUEUE.items():
        if name in names:
            return kind
    if name.startswith("cabbie"):
        raise ValueError(f"{name}: the cab is cut by the cab pipeline, see [[Cab Customisation]], not by intake")
    raise ValueError(f"{name}: not in the Tripo Queue; add it to QUEUE in intake_core.py and to docs/art/Tripo Queue.md")


def body_height(name):
    return FEMALE_HEIGHT if name.endswith("female") else MALE_HEIGHT


def reference_body(body):
    return f"body_base_{body}"


GLB_HEADER = struct.Struct("<4sII")
GLB_CHUNK = struct.Struct("<I4s")
FIT_AUTO = "auto"
FIT_HAND = "hand"


def glb_json(data):
    magic, _, _ = GLB_HEADER.unpack_from(data)
    if magic != b"glTF":
        raise ValueError("not a GLB file")
    size, kind = GLB_CHUNK.unpack_from(data, GLB_HEADER.size)
    if kind != b"JSON":
        raise ValueError("the first GLB chunk is not JSON")
    start = GLB_HEADER.size + GLB_CHUNK.size
    return json.loads(data[start : start + size])


def with_fit(data, fit):
    """The GLB `data` with `asset.extras.fit` set to `fit`; the binary chunk is copied untouched."""
    document = glb_json(data)
    document["asset"].setdefault("extras", {})["fit"] = fit
    magic, version, _ = GLB_HEADER.unpack_from(data)
    size, _ = GLB_CHUNK.unpack_from(data, GLB_HEADER.size)
    rest = data[GLB_HEADER.size + GLB_CHUNK.size + size :]
    text = json.dumps(document, separators=(",", ":")).encode()
    text += b" " * (-len(text) % 4)
    body = GLB_CHUNK.pack(len(text), b"JSON") + text + rest
    return GLB_HEADER.pack(magic, version, GLB_HEADER.size + len(body)) + body


def fit_of(data):
    """How a female piece file was made: `auto` (refit from the male one) or `hand` (a `--body female` delivery). A
    file without the marker counts as hand-fitted, so nothing we cannot identify is replaced."""
    extras = glb_json(data)["asset"].get("extras") or {}
    return FIT_AUTO if extras.get("fit") == FIT_AUTO else FIT_HAND


def refit_replaces(existing):
    """Whether a male delivery may write its automatic female refit over `existing` (the bytes of the current
    `<name>_f.glb`, or None when there is none)."""
    return existing is None or fit_of(existing) == FIT_AUTO


def family_of(budgets, filename):
    for family, budget in budgets["families"].items():
        if any(fnmatch.fnmatchcase(filename, pattern) for pattern in budget["assets"]):
            return family, budget
    raise ValueError(f"{filename} is not listed in any family of tools/art/budgets.json")


def family_for_kind(budgets, kind):
    family = FAMILY_OF_KIND[kind]
    return family, budgets["families"][family]


@dataclass(frozen=True)
class Slot:
    x: int
    y: int
    size: int


def atlas_slots(atlas):
    """name -> Slot for every asset of `atlas`, packed in shelves of descending cell size."""
    entries = [(KINDS[kind].cell, name) for kind, names in QUEUE.items() if KINDS[kind].atlas == atlas for name in names]
    slots, x, y, shelf = {}, 0, 0, 0
    for size, name in sorted(entries, key=lambda entry: -entry[0]):
        if x + size > ATLAS_SIZE:
            x, y, shelf = 0, y + shelf, 0
        if y + size > ATLAS_SIZE:
            raise ValueError(f"{atlas}: {name} does not fit the {ATLAS_SIZE} px atlas; shrink a cell in KINDS")
        shelf = max(shelf, size)
        slots[name] = Slot(x, y, size)
        x += size
    return slots


def slot_for(name):
    return atlas_slots(KINDS[kind_of(name)].atlas)[name]


Vec = tuple


def sub(a, b):
    return (a[0] - b[0], a[1] - b[1], a[2] - b[2])


def add(a, b):
    return (a[0] + b[0], a[1] + b[1], a[2] + b[2])


def cross(a, b):
    return (a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0])


def mul(a, k):
    return (a[0] * k, a[1] * k, a[2] * k)


def dot(a, b):
    return a[0] * b[0] + a[1] * b[1] + a[2] * b[2]


def length(a):
    return math.sqrt(dot(a, a))


def lerp(a, b, t):
    return add(a, mul(sub(b, a), t))


def unit(a):
    size = length(a)
    return (0.0, 0.0, 1.0) if size < 1e-12 else mul(a, 1 / size)


def bounds(points):
    lows = tuple(min(p[i] for p in points) for i in range(3))
    highs = tuple(max(p[i] for p in points) for i in range(3))
    return lows, highs


def band(points, floor, height, lo, hi):
    return [p for p in points if lo <= (p[2] - floor) / height < hi]


def mean(values):
    return sum(values) / len(values)


@dataclass(frozen=True)
class Landmarks:
    height: float
    floor: float
    cx: float
    cy: float
    crotch: float
    leg_x: float
    hip_y: float
    toe_x: float
    neck_bottom: float
    neck_top: float
    shoulder: float
    shoulder_y: float
    tip_l: Vec
    tip_r: Vec

    @property
    def top(self):
        return self.floor + self.height

    @property
    def hip(self):
        return self.crotch + 0.03 * self.height

    @property
    def ankle(self):
        return self.floor + ANKLE * self.height


def trunk_middle(points, floor, height, cy):
    """Front-to-back middle of the trunk at its shallowest torso slice (the waist), so a bust, a belly or a seat that
    deepens other slices does not move it. Points beside the trunk column (arms) are left out."""
    slices = []
    for i in range(5):
        lo = 0.55 + 0.04 * i
        depths = [p[0] for p in band(points, floor, height, lo, lo + 0.04) if abs(p[1] - cy) < 0.06 * height]
        if depths:
            slices.append((max(depths) - min(depths), (min(depths) + max(depths)) / 2))
    return min(slices)[1] if slices else None


def fit_landmarks(points):
    """Body landmarks of an A-posed figure from surface samples: slices of the bounding box, no learning."""
    if not points:
        raise ValueError("no points to fit")
    lows, highs = bounds(points)
    floor, height = lows[2], highs[2] - lows[2]
    if height <= 0:
        raise ValueError("flat point set")
    torso = band(points, floor, height, 0.55, 0.75) or points
    cy = mean([p[1] for p in torso])
    cx = trunk_middle(points, floor, height, cy)
    if cx is None:
        cx = mean([p[0] for p in torso])

    crotch = floor + CROTCH_FALLBACK * height
    step = 0.01 * height
    z = floor + CROTCH_SEARCH[0] * height
    while z < floor + CROTCH_SEARCH[1] * height:
        slab = [p for p in points if z <= p[2] < z + 2 * step]
        if any(abs(p[1] - cy) < 0.01 * height for p in slab):
            crotch = z
            break
        z += step

    shins = band(points, floor, height, 0.12, 0.30)
    left = [p for p in shins if p[1] > cy] or shins
    right = [p for p in shins if p[1] <= cy] or shins
    leg_x = mean([p[0] for p in shins])
    hip_y = (mean([p[1] for p in left]) - mean([p[1] for p in right])) / 2
    toe_x = max(p[0] for p in band(points, floor, height, 0.0, 0.04) or points)

    widths = []
    z = floor + NECK_SEARCH[0] * height
    while z < floor + NECK_SEARCH[1] * height:
        slab = [p[1] for p in points if z <= p[2] < z + step]
        if slab:
            widths.append((max(slab) - min(slab), z))
        z += step
    if widths:
        narrowest = min(width for width, _ in widths)
        run = [z for width, z in widths if width <= 1.15 * narrowest]
        neck_bottom, neck_top = min(run), max(run) + step
    else:
        neck_bottom = neck_top = floor + NECK_FALLBACK * height
    shoulder = neck_bottom - 0.03 * height
    slab = [p[1] for p in points if shoulder <= p[2] < shoulder + step]
    shoulder_y = (max(slab) - min(slab)) / 2 - 0.03 * height if slab else 0.11 * height

    arms = band(points, floor, height, 0.3, 0.85)
    tip_l = max(arms, key=lambda p: p[1])
    tip_r = min(arms, key=lambda p: p[1])
    return Landmarks(
        height, floor, cx, cy, crotch, leg_x, hip_y, toe_x, neck_bottom, neck_top, shoulder, shoulder_y, tip_l, tip_r
    )


@dataclass(frozen=True)
class Bone:
    name: str
    parent: str | None
    head: Vec
    tail: Vec
    radius: float


BONE_NAMES = (
    "root",
    "hips",
    "spine",
    "chest",
    "neck",
    "head",
    *(f"{part}_{side}" for side in SIDES for part in ("upper_arm", "forearm", "hand", "thigh", "shin", "foot")),
)

BLENDED = (
    ("chest", "neck"),
    ("neck", "head"),
    *((f"upper_arm_{side}", f"forearm_{side}") for side in SIDES),
    *((f"thigh_{side}", f"shin_{side}") for side in SIDES),
)

RADIUS = {
    "hips": 0.10,
    "spine": 0.12,
    "chest": 0.14,
    "neck": 0.045,
    "head": 0.11,
    "upper_arm": 0.03,
    "forearm": 0.03,
    "hand": 0.045,
    "thigh": 0.05,
    "shin": 0.04,
    "foot": 0.04,
}


def skeleton(lm):
    """The 18 bones of the plan, fitted to `lm`, mirror-symmetric about the body axis. `root` carries no weights."""
    h = lm.height
    axis = (lm.cx, lm.cy)

    def on_axis(z):
        return (axis[0], axis[1], z)

    torso = lm.neck_bottom - lm.hip
    spine_z = lm.hip + 0.25 * torso
    chest_z = lm.hip + 0.6 * torso
    bones = [
        Bone("root", None, on_axis(lm.floor), on_axis(lm.hip), 0.0),
        Bone("hips", "root", on_axis(lm.hip), on_axis(spine_z), RADIUS["hips"] * h),
        Bone("spine", "hips", on_axis(spine_z), on_axis(chest_z), RADIUS["spine"] * h),
        Bone("chest", "spine", on_axis(chest_z), on_axis(lm.neck_bottom), RADIUS["chest"] * h),
        Bone("neck", "chest", on_axis(lm.neck_bottom), on_axis(lm.neck_top), RADIUS["neck"] * h),
        Bone("head", "neck", on_axis(lm.neck_top), on_axis(lm.top), RADIUS["head"] * h),
    ]
    knee_z = (lm.hip + lm.ankle) / 2
    reach = ((lm.tip_l[0] + lm.tip_r[0]) / 2, (lm.tip_l[1] - lm.tip_r[1]) / 2, (lm.tip_l[2] + lm.tip_r[2]) / 2)
    for side, sign in SIDE_SIGNS:
        tip = (reach[0], lm.cy + sign * reach[1], reach[2])
        y = lm.cy + sign * lm.hip_y
        hip, knee, ankle = (lm.leg_x, y, lm.hip), (lm.leg_x, y, knee_z), (lm.leg_x, y, lm.ankle)
        toe = (lm.toe_x, y, lm.floor + 0.02 * h)
        shoulder = (lm.cx, lm.cy + sign * lm.shoulder_y, lm.shoulder)
        elbow, wrist = lerp(shoulder, tip, ELBOW), lerp(shoulder, tip, WRIST)
        bones += [
            Bone(f"thigh_{side}", "hips", hip, knee, RADIUS["thigh"] * h),
            Bone(f"shin_{side}", f"thigh_{side}", knee, ankle, RADIUS["shin"] * h),
            Bone(f"foot_{side}", f"shin_{side}", ankle, toe, RADIUS["foot"] * h),
            Bone(f"upper_arm_{side}", "chest", shoulder, elbow, RADIUS["upper_arm"] * h),
            Bone(f"forearm_{side}", f"upper_arm_{side}", elbow, wrist, RADIUS["forearm"] * h),
            Bone(f"hand_{side}", f"forearm_{side}", wrist, tip, RADIUS["hand"] * h),
        ]
    return bones


def segment_distance(point, bone):
    axis = sub(bone.tail, bone.head)
    span = dot(axis, axis)
    t = 0.0 if span < 1e-12 else max(0.0, min(1.0, dot(sub(point, bone.head), axis) / span))
    return length(sub(point, add(bone.head, mul(axis, t))))


def limb_of(point, by_name, height):
    """The bones of the arm or leg that owns `point`, or None for the trunk and head. An arm owns what lies outside the
    shoulder joint and within reach of the shoulder-to-hand line; a leg owns its side below the crotch."""
    axis = by_name["hips"].head[1]
    for side, sign in SIDE_SIGNS:
        shoulder, tip = by_name[f"upper_arm_{side}"].head, by_name[f"hand_{side}"].tail
        outside = sign * (point[1] - axis) >= sign * (shoulder[1] - axis) + 0.03 * height
        if outside and segment_distance(point, Bone("arm", None, shoulder, tip, 0.0)) <= ARM_REACH * height:
            return [by_name[f"{part}_{side}"] for part in ("upper_arm", "forearm", "hand")]
    for side, sign in SIDE_SIGNS:
        if sign * (point[1] - axis) > 0 and point[2] < by_name[f"thigh_{side}"].head[2] - BLEND * height:
            return [by_name[f"{part}_{side}"] for part in ("thigh", "shin", "foot")]
    return None


def segment_weights(point, bones, height):
    """Rigid weights blended with the neighbour only at elbows, knees and neck. A limb point takes the limb bone it lies
    along (nearest segment); a trunk or head point the nearest of those bones by distance over radius."""
    by_name = {b.name: b for b in bones}
    limb = limb_of(point, by_name, height)
    if limb:
        best = min(limb, key=lambda b: segment_distance(point, b))
    else:
        trunk = [b for b in bones if b.radius > 0 and not b.name.endswith(SIDES_SUFFIXES)]
        best = min(trunk, key=lambda b: segment_distance(point, b) / b.radius)
    half = BLEND * height
    for parent, child in BLENDED:
        if best.name not in (parent, child):
            continue
        joint = by_name[child]
        s = dot(sub(point, joint.head), unit(sub(joint.tail, joint.head)))
        if abs(s) < half:
            share = 0.5 + 0.5 * s / half
            return {child: share, parent: 1 - share}
    return {best.name: 1.0}


def surface_weights(point, surface, bones, height):
    """Weights of a piece vertex: those of the nearest body surface sample, so a sleeve follows the arm it covers rather
    than whichever bone's radius reaches it."""
    nearest = min(surface, key=lambda s: dot(sub(s, point), sub(s, point)))
    return segment_weights(nearest, bones, height)


TRUNK = ("hips", "spine", "chest", "neck")
ARM = ("upper_arm", "forearm", "hand")
LEG = ("thigh", "shin", "foot")
PIECE_BONES = {
    "hair": ("neck", "head"),
    "hat": ("head",),
    "glasses": ("head",),
    "top": (*TRUNK, *ARM),
    "bottom": ("hips", "spine", *LEG),
    "shoes": ("shin", "foot"),
    "gloves": ("forearm", "hand"),
    "bag": TRUNK,
}


def piece_surface(kind, surface, bones, height):
    """The body surface samples a `kind` of piece may take weights from: those weighted only to bones that piece can
    follow, so a jacket hem below the crotch stays with the hips instead of swinging with a thigh."""
    allowed = PIECE_BONES[kind]
    return [
        sample
        for sample in surface
        if all(name.removesuffix("_l").removesuffix("_r") in allowed for name in segment_weights(sample, bones, height))
    ]


def feet_face_forward(points):
    """True when the toes lie ahead of the shins (+X), the one reliable facing cue of a standing body."""
    lows, highs = bounds(points)
    floor, height = lows[2], highs[2] - lows[2]
    feet = band(points, floor, height, 0.0, 0.04)
    shins = band(points, floor, height, 0.12, 0.30)
    return bool(feet) and bool(shins) and mean([p[0] for p in feet]) > mean([p[0] for p in shins])


def body_placement(points, target_height):
    """(scale, offset) that stands an already +X-facing body on z = 0, centred, `target_height` tall."""
    lows, highs = bounds(points)
    scale = target_height / (highs[2] - lows[2])
    lm = fit_landmarks([mul(p, scale) for p in points])
    return scale, (-lm.cx, -lm.cy, -lm.floor)


@dataclass(frozen=True)
class Region:
    z: tuple
    width: tuple


def regions(lm):
    h = lm.height
    head = (lm.neck_top - 0.03 * h, lm.top + 0.06 * h)
    return {
        "hair": Region(head, (0.10 * h, 0.30 * h)),
        "hat": Region(head, (0.10 * h, 0.30 * h)),
        "glasses": Region(head, (0.06 * h, 0.30 * h)),
        "top": Region((lm.hip - 0.12 * h, lm.neck_bottom + 0.08 * h), (0.20 * h, 1.6 * abs(lm.tip_l[1] - lm.cy) + 0.1 * h)),
        "bottom": Region((lm.floor, lm.hip + 0.12 * h), (0.15 * h, 0.40 * h)),
        "shoes": Region((lm.floor - 0.03 * h, lm.ankle + 0.12 * h), (0.12 * h, 0.45 * h)),
        "gloves": Region((lm.tip_l[2] - 0.05 * h, lm.shoulder), (0.30 * h, 2 * abs(lm.tip_l[1] - lm.cy) + 0.1 * h)),
        "bag": Region((lm.floor, lm.top), (0.04 * h, 0.5 * h)),
    }


def fit_problems(name, kind, points, lm):
    """Why a piece does not sit on the body it was delivered for (empty when it does)."""
    lows, highs = bounds(points)
    region = regions(lm)[kind]
    width = highs[1] - lows[1]
    problems = []
    if lows[2] < region.z[0] or highs[2] > region.z[1]:
        problems.append(
            f"{name}: spans z {lows[2]:.2f}..{highs[2]:.2f} m, the {kind} region is {region.z[0]:.2f}..{region.z[1]:.2f} m"
        )
    if not region.width[0] <= width <= region.width[1]:
        problems.append(
            f"{name}: {width:.2f} m wide, the {kind} region is {region.width[0]:.2f}..{region.width[1]:.2f} m wide"
        )
    if abs((lows[1] + highs[1]) / 2 - lm.cy) > 0.05 * lm.height:
        problems.append(f"{name}: off the body centre line by {abs((lows[1] + highs[1]) / 2 - lm.cy):.2f} m")
    if not lm.cx - 0.2 * lm.height <= (lows[0] + highs[0]) / 2 <= lm.cx + 0.2 * lm.height:
        problems.append(f"{name}: not centred front to back on the body")
    if kind == "hat":
        eyes = lm.neck_top + EYE_LINE * (lm.top - lm.neck_top)
        face = [p[2] for p in points if p[0] > lm.cx + 0.05 * lm.height]
        if face and min(face) < eyes:
            problems.append(f"{name}: its front reaches down to z {min(face):.2f} m, below the eye line at {eyes:.2f} m")
    return problems


EXPRESSION = {
    "excited": {"brow": (0.5, 0.0), "eye_l": 0.15, "eye_r": 0.15, "mouth": (0.5, 0.6, 0.0)},
    "wink": {"brow": (0.0, 0.0), "eye_l": -0.9, "eye_r": 0.0, "mouth": (0.0, 0.4, 0.0)},
    "surprised": {"brow": (1.0, 0.2), "eye_l": 0.3, "eye_r": 0.3, "mouth": (0.8, 0.0, 1.0)},
    "determined": {"brow": (-0.8, -1.0), "eye_l": -0.3, "eye_r": -0.3, "mouth": (0.0, -0.3, 0.0)},
    "laugh": {"brow": (0.3, 0.0), "eye_l": -0.6, "eye_r": -0.6, "mouth": (1.0, 1.0, 0.0)},
    "scared": {"brow": (0.8, 1.0), "eye_l": 0.25, "eye_r": 0.25, "mouth": (0.4, -0.6, 0.0)},
    "cheer": {"brow": (0.4, 0.0), "eye_l": -0.4, "eye_r": -0.4, "mouth": (0.9, 0.8, 0.0)},
}


def expression_offset(expression, part, vertex, centre, half, height):
    """Displacement of one face-part vertex for `expression`; strengths scale with the body height."""
    pose = EXPRESSION[expression]
    local = [(vertex[i] - centre[i]) / max(half[i], 1e-6) for i in range(3)]
    if part.startswith("brow"):
        lift, slope = pose["brow"]
        inner = -math.copysign(1.0, centre[1]) * local[1]
        return (0.0, 0.0, lift * 0.020 * height + slope * 0.012 * height * inner)
    if part.startswith("eye"):
        return (0.0, 0.0, (vertex[2] - centre[2]) * pose[part])
    if part == "mouth":
        opening, smile, pucker = pose["mouth"]
        down = -opening * 0.022 * height * (1 - local[2]) / 2
        corners = smile * 0.015 * height * local[1] ** 2
        sideways = smile * 0.008 * height * local[1] - pucker * 0.35 * (vertex[1] - centre[1])
        return (0.0, sideways, down + corners)
    raise ValueError(f"unknown face part {part}")


@dataclass(frozen=True)
class Shape:
    """One face part's change in a preset: `scale` per axis about `anchor` (in half-sizes from the part's centre),
    `shift` in body heights and `tilt` (body heights per half-width) lifting the outer end. Y is mirrored for `_r` parts."""

    scale: Vec = (1.0, 1.0, 1.0)
    anchor: Vec = (0.0, 0.0, 0.0)
    shift: Vec = (0.0, 0.0, 0.0)
    tilt: float = 0.0


FACE_PRESETS = {
    "eyes": {
        "round": {},
        "wide": {
            "eye": Shape(scale=(1.0, 1.5, 0.85), shift=(0.0, 0.006, 0.0)),
            "brow": Shape(scale=(1.0, 1.25, 1.0), shift=(0.0, 0.006, 0.0)),
        },
        "narrow": {"eye": Shape(scale=(1.0, 1.1, 0.4)), "brow": Shape(shift=(0.0, 0.0, -0.005))},
        "sleepy": {
            "eye": Shape(scale=(1.0, 1.05, 0.5), anchor=(0.0, 0.0, -1.0), tilt=-0.003),
            "brow": Shape(shift=(0.0, 0.0, -0.004), tilt=-0.004),
        },
        "sharp": {"eye": Shape(scale=(1.0, 1.25, 0.65), tilt=0.007), "brow": Shape(tilt=0.009)},
        "big": {"eye": Shape(scale=(1.1, 1.45, 1.5), anchor=(-1.0, 0.0, 0.0)), "brow": Shape(shift=(0.0, 0.002, 0.007))},
    },
    "mouth": {
        "neutral": {},
        "wide": {"mouth": Shape(scale=(1.0, 1.55, 1.0))},
        "small": {"mouth": Shape(scale=(1.0, 0.5, 0.8))},
        "full": {"mouth": Shape(scale=(1.3, 1.1, 2.1), anchor=(-1.0, 0.0, 1.0))},
        "smirk": {"mouth": Shape(scale=(1.0, 0.9, 1.0), shift=(0.0, 0.004, 0.0), tilt=0.007)},
    },
    "nose": {
        "button": {},
        "long": {"nose": Shape(scale=(1.5, 0.9, 1.25), anchor=(-1.0, 0.0, 1.0))},
        "broad": {"nose": Shape(scale=(1.0, 1.9, 0.9), anchor=(-1.0, 0.0, 0.0))},
        "pointed": {"nose": Shape(scale=(1.9, 0.7, 1.0), anchor=(-1.0, 0.0, 0.0))},
        "flat": {"nose": Shape(scale=(0.7, 1.5, 0.7), anchor=(-1.0, 0.0, 0.0))},
    },
}
PRESET_KEYS = {
    f"{feature}_{name}": shapes for feature, presets in FACE_PRESETS.items() for name, shapes in list(presets.items())[1:]
}


def preset_offset(preset, part, vertex, centre, half, height):
    """Displacement of one face-part vertex for a face preset key (`eyes_big`); zero for parts the preset leaves alone."""
    if part not in (*FACE_PARTS, NOSE):
        raise ValueError(f"unknown face part {part}")
    shape = PRESET_KEYS[preset].get(part.split("_")[0])
    if shape is None:
        return (0.0, 0.0, 0.0)
    mirror = (1.0, -1.0 if part.endswith("_r") else 1.0, 1.0)
    offset = [
        (shape.scale[i] - 1) * (vertex[i] - centre[i] - mirror[i] * shape.anchor[i] * half[i]) + mirror[i] * shape.shift[i] * height
        for i in range(3)
    ]
    offset[2] += shape.tilt * height * mirror[1] * (vertex[1] - centre[1]) / max(half[1], 1e-6)
    return tuple(offset)


def face_keys(points, parts, height):
    """Shape key offsets {key: {vertex index: offset}} for the face parts present ({part: vertex indices}). Every key is
    measured from the basis alone, so expressions and presets add up. Eyes and mouth need the five parts, nose keys the nose."""
    spans = {}
    for part, indices in parts.items():
        lows, highs = bounds([points[i] for i in indices])
        spans[part] = (indices, mul(add(lows, highs), 0.5), mul(sub(highs, lows), 0.5))
    needs = {"eyes": FACE_PARTS, "mouth": FACE_PARTS, "nose": (NOSE,)}

    def offsets(shape, names):
        moved = {}
        for part in names:
            indices, centre, half = spans[part]
            for i in indices:
                moved[i] = shape(part, points[i], centre, half)
        return moved

    keys = {}
    if all(part in spans for part in FACE_PARTS):
        for expression in EXPRESSION:
            keys[expression] = offsets(lambda part, *rest, e=expression: expression_offset(e, part, *rest, height), FACE_PARTS)
    for key in PRESET_KEYS:
        names = needs[key.split("_")[0]]
        if all(part in spans for part in names):
            keys[key] = offsets(lambda part, *rest, k=key: preset_offset(k, part, *rest, height), names)
    return keys


def rotate(v, a, b):
    """`v` turned by the smallest rotation that takes unit vector `a` onto unit vector `b` (Rodrigues)."""
    c = dot(a, b)
    w = cross(a, b)
    return add(add(mul(v, c), cross(w, v)), mul(w, dot(w, v) / (1 + c)))


def refit_point(point, weights, source, target):
    """`point` moved from the `source` skeleton to `target` ({bone name: Bone}): in each weighted bone's frame it is scaled
    along the bone by the length ratio and across it by the radius ratio, placed in the target bone's frame, then
    blended by weight."""
    placed = (0.0, 0.0, 0.0)
    for name, weight in weights.items():
        a, b = source[name], target[name]
        axis_a, axis_b = sub(a.tail, a.head), sub(b.tail, b.head)
        ua, ub = unit(axis_a), unit(axis_b)
        rel = sub(point, a.head)
        along = dot(rel, ua)
        across = sub(rel, mul(ua, along))
        moved = add(b.head, add(mul(ub, along * length(axis_b) / length(axis_a)), mul(rotate(across, ua, ub), b.radius / a.radius)))
        placed = add(placed, mul(moved, weight))
    return placed


def hand_offset(shape, vertex, wrist, tip, forward):
    """Displacement of a mitten-hand vertex for a hand shape. `forward` is the thumb side (+X in the A-pose)."""
    axis = sub(tip, wrist)
    span = length(axis)
    direction = unit(axis)
    rel = sub(vertex, wrist)
    along = dot(rel, direction) / span
    thumb_side = dot(rel, unit(sub(forward, mul(direction, dot(forward, direction))))) / (0.5 * span)
    if shape not in HAND_SHAPES:
        raise ValueError(f"unknown hand shape {shape}")
    pull = -0.25 * along * span
    offset = mul(direction, pull)
    lateral = sub(rel, mul(direction, dot(rel, direction)))
    offset = add(offset, mul(lateral, 0.12 * math.sin(math.pi * max(0.0, min(1.0, along)))))
    if shape == "thumbs_up" and thumb_side > 0.4 and along < 0.7:
        offset = add(offset, (0.0, 0.0, 0.6 * span * (1 - along)))
    if shape == "point" and thumb_side < -0.2 and along > 0.6:
        offset = add(offset, mul(direction, 0.45 * span))
    return offset


def face_parts_problem(name, present):
    """A body ships all five face parts or none: expressions move every part."""
    found = [part for part in FACE_PARTS if part in present]
    if not found or len(found) == len(FACE_PARTS):
        return None
    return f"{name} has {', '.join(found)}; needs all of {', '.join(FACE_PARTS)} or none"


def face_budget_problem(name, face_tris, budget_tris):
    if face_tris < budget_tris:
        return None
    return f"{name}: face parts have {face_tris} tris, leaving nothing of the {budget_tris}-tri budget for the body"
