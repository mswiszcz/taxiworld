"""Pure rules of the model intake (`intake.py`): names, budgets, atlas slots, skeleton fitting, weights, face and hand shapes.

No Blender here, so `python3 -m unittest intake_test` runs anywhere. Frame: metres, Z up, +X forward, +Y left,
feet on z = 0 (the contract of [[Vehicles and Characters]]).
"""

import dataclasses
import fnmatch
import json
import math
import os
import statistics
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

NECK_SEARCH = (0.74, 0.92)
NECK_FALLBACK = 0.80
THROAT = 0.015
THROAT_HALF_WIDTH = 0.03
CROTCH_SEARCH = (0.20, 0.60)
CROTCH_FALLBACK = 0.46
SKIRT_CROTCH = 0.36
CROWD_CROTCH = 0.42
MAIN_SHELL = 0.004
FAR_SHELL = 0.02
ANKLE = 0.05
ELBOW = 0.4
WRIST = 0.8
BLEND = 0.03
LIMB_REACH = 2.2
FACING_MARGIN = 0.01
FACE_SHELL_SIZE = 0.06
FACE_MIRROR = 0.01
FACE_PART_TRIS = 24
MOUTH_MIDDLE = 0.25
FACE_SKIN_MARGIN = 0.01
EYE_LINE = 0.6
HAT_LINE = 0.42
CROWN = 0.10
HAIR_DROP = 0.22
HAIR_RISE = 0.15
HAIR_WIDTH = 0.38
BEARD_DROP = 0.16
BEARD_WIDTH = 0.25
MALE_ONLY = ("beard",)
FACE_FRONT = 0.05

ZONES = ("skin", "hair", "top", "bottom")
DETAIL = "detail"
ZONE_NEUTRAL = 0.8
FAR_SUFFIX = "_far"
FAR_SHARE = 0.15
FACE_TEXELS = 3.0
SKIN_TOLERANCE = 0.12
ZONE_TOLERANCE = 0.15
MIXED_SHARE = 0.6
FACE_SKIN_TOLERANCE = 0.3
CUFF_TOLERANCE = 0.22
COLLAR = 0.04
BROW_LINE = 0.52
ZONE_SPILL = 0.12
PIECE_TOLERANCE = {"hair": 0.3, "beard": 0.3}
SHOE_TOP = 0.1
CHEST = 0.65
SHADE = 0.7
DARK = 0.02
CHROMA = 0.5
LUMA = (0.2126, 0.7152, 0.0722)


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
    "beard": Kind("beard_", "beard", "piece", "character_kit", 64),
    "animal": Kind("", "coat", "body", "animals", 256),
    "ped": Kind("ped_", DETAIL, "figure", "crowd", 320),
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
        "top_tank",
        "top_hoodie",
        "top_crop_star",
        "top_hivis",
        "top_jacket",
    ],
    "bottom": ["bottom_jeans", "bottom_cargo", "bottom_chinos", "bottom_denim_shorts", "bottom_pleated_skirt"],
    "shoes": ["shoes_lightning", "shoes_sneakers", "shoes_dress", "shoes_boots"],
    "gloves": ["gloves_fingerless"],
    "beard": [
        "beard_moustache",
        "beard_goatee",
        "beard_chin",
        "beard_short",
        "beard_full",
        "beard_long",
        "beard_braid",
    ],
    "animal": ["cat", "dog", "fox", "squirrel", "horse", "duck", "swan", "pigeon", "gull"],
    "ped": [
        "ped_cap_man",
        "ped_casual_man",
        "ped_casual_woman",
        "ped_glasses_man",
        "ped_purple_hair_woman",
        "ped_yellow_woman",
    ],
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
    "beard": "character beard",
    "animal": "animal",
    "ped": "crowd figure",
}

SKINS_PATH = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "..", "shared", "src", "skins.json")
with open(SKINS_PATH) as skins_file:
    SKINS = json.load(skins_file)
PAINTED = (SKINS["model"],)
SKIN_SIZE = (1024, 2048)
SKIN_PAD = 6
SIDE_ROUNDS = 3

PIECE_KINDS = tuple(kind for kind in KINDS if kind not in ("body", "animal", "ped"))


def kind_of(name):
    """The kind of a Tripo Queue asset name."""
    for kind, names in QUEUE.items():
        if name in names:
            return kind
    if name.startswith("cabbie"):
        raise ValueError(f"{name}: the cab is cut by the cab pipeline, see [[Cab Customisation]], not by intake")
    raise ValueError(f"{name}: not in the Tripo Queue; add it to QUEUE in intake_core.py and to docs/art/Tripo Queue.md")


def body_height(name):
    return FEMALE_HEIGHT if name.endswith(("female", "woman")) else MALE_HEIGHT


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
    return with_extra(data, "fit", fit)


def glb_binary(data):
    """The bytes of the binary chunk of the GLB `data`."""
    size, _ = GLB_CHUNK.unpack_from(data, GLB_HEADER.size)
    start = GLB_HEADER.size + GLB_CHUNK.size + size
    length, kind = GLB_CHUNK.unpack_from(data, start)
    if kind != b"BIN\0":
        raise ValueError("the second GLB chunk is not binary")
    return data[start + GLB_CHUNK.size : start + GLB_CHUNK.size + length]


def glb_with(data, document, binary):
    """The GLB `data` with its JSON replaced by `document` and its binary chunk by `binary`."""
    magic, version, _ = GLB_HEADER.unpack_from(data)
    text = json.dumps(document, separators=(",", ":")).encode()
    text += b" " * (-len(text) % 4)
    binary += bytes(-len(binary) % 4)
    body = GLB_CHUNK.pack(len(text), b"JSON") + text + GLB_CHUNK.pack(len(binary), b"BIN\0") + binary
    return GLB_HEADER.pack(magic, version, GLB_HEADER.size + len(body)) + body


def with_extra(data, key, value):
    """The GLB `data` with `asset.extras[key]` set to `value`; the binary chunk is copied untouched."""
    document = glb_json(data)
    document["asset"].setdefault("extras", {})[key] = value
    return glb_with(data, document, glb_binary(data))


COMPONENTS = {5120: "b", 5121: "B", 5122: "h", 5123: "H", 5125: "I", 5126: "f"}
WIDTHS = {"SCALAR": 1, "VEC2": 2, "VEC3": 3, "VEC4": 4, "MAT4": 16}
QUANTIZATION = "KHR_mesh_quantization"
FLOAT, SHORT, UNSIGNED_SHORT, UNSIGNED_BYTE = 5126, 5122, 5123, 5121


def accessor_values(document, binary, index):
    """The elements of accessor `index` as tuples of raw stored numbers."""
    accessor = document["accessors"][index]
    view = document["bufferViews"][accessor["bufferView"]]
    element = struct.Struct("<" + COMPONENTS[accessor["componentType"]] * WIDTHS[accessor["type"]])
    start = view.get("byteOffset", 0) + accessor.get("byteOffset", 0)
    step = view.get("byteStride", element.size)
    return [element.unpack_from(binary, start + i * step) for i in range(accessor["count"])]


def byte_weights(weights):
    """Skin weights as bytes that sum to exactly 255: rounded, with the rounding error given to the largest."""
    total = sum(weights) or 1.0
    stored = [round(255 * w / total) for w in weights]
    stored[stored.index(max(stored))] += 255 - sum(stored)
    return tuple(stored)


def quantized(data):
    """The GLB of a skinned figure with its vertex data packed: positions as normalized shorts and UVs as normalized
    unsigned shorts (`KHR_mesh_quantization`, declared as required), skin weights as normalized bytes.

    Positions are stored relative to the middle of their bounds, in units of half their extent; the transform that
    puts them back is multiplied into the inverse bind matrices, because a skinned mesh ignores its node's transform.
    All meshes must therefore be skinned and carry no morph targets, and UVs must lie in the unit square. Every
    accessor gets a buffer view of its own, on a 4-byte boundary; positions take 8 bytes a vertex because a vertex
    attribute must start on one.
    """
    document = glb_json(data)
    binary = glb_binary(data)
    primitives = [primitive for mesh in document["meshes"] for primitive in mesh["primitives"]]
    if any("skin" not in node for node in document["nodes"] if "mesh" in node) or not document.get("skins"):
        raise ValueError("only a skinned mesh can be quantized")
    if any(primitive.get("targets") for primitive in primitives):
        raise ValueError("a mesh with morph targets cannot be quantized")
    roles = {}
    for primitive in primitives:
        for name in ("POSITION", "TEXCOORD_0", "WEIGHTS_0"):
            if name in primitive["attributes"]:
                roles[primitive["attributes"][name]] = name
    for skin in document["skins"]:
        roles[skin["inverseBindMatrices"]] = "BIND"
    values = {index: accessor_values(document, binary, index) for index in range(len(document["accessors"]))}
    points = [p for index, role in roles.items() if role == "POSITION" for p in values[index]]
    lows, highs = bounds(points)
    middle = [(low + high) / 2 for low, high in zip(lows, highs)]
    half = [(high - low) / 2 or 1.0 for low, high in zip(lows, highs)]

    out, views = bytearray(), []
    for index, accessor in enumerate(document["accessors"]):
        role, rows = roles.get(index), values[index]
        old = document["bufferViews"][accessor["bufferView"]]
        view = {"buffer": 0, **({"target": old["target"]} if "target" in old else {})}
        if accessor["componentType"] == FLOAT and role == "POSITION":
            rows = [tuple(round(32767 * (c - m) / h) for c, m, h in zip(row, middle, half)) for row in rows]
            accessor.update(componentType=SHORT, normalized=True)
            accessor["min"], accessor["max"] = ([edge(column) for column in zip(*rows)] for edge in (min, max))
            view["byteStride"] = 8
        elif accessor["componentType"] == FLOAT and role == "TEXCOORD_0":
            if any(not 0.0 <= c <= 1.0 for row in rows for c in row):
                raise ValueError("UVs outside the unit square cannot be quantized")
            rows = [tuple(round(65535 * c) for c in row) for row in rows]
            accessor.update(componentType=UNSIGNED_SHORT, normalized=True)
        elif accessor["componentType"] == FLOAT and role == "WEIGHTS_0":
            rows = [byte_weights(row) for row in rows]
            accessor.update(componentType=UNSIGNED_BYTE, normalized=True)
        elif role == "BIND":
            rows = [
                (
                    *(m[4 * column + row] * half[column] for column in range(3) for row in range(4)),
                    *(sum(m[4 * column + row] * middle[column] for column in range(3)) + m[12 + row] for row in range(4)),
                )
                for m in rows
            ]
        element = struct.Struct("<" + COMPONENTS[accessor["componentType"]] * WIDTHS[accessor["type"]])
        step = view.get("byteStride", element.size)
        out += bytes(-len(out) % 4)
        view["byteOffset"] = len(out)
        for row in rows:
            out += element.pack(*row) + bytes(step - element.size)
        view["byteLength"] = len(out) - view["byteOffset"]
        accessor.pop("byteOffset", None)
        accessor["bufferView"] = len(views)
        views.append(view)
    document["bufferViews"] = views
    document["buffers"] = [{"byteLength": len(out) + -len(out) % 4}]
    for key in ("extensionsUsed", "extensionsRequired"):
        document[key] = sorted({*document.get(key, []), QUANTIZATION})
    return glb_with(data, document, bytes(out))


def fit_of(data):
    """How a female piece file was made: `auto` (refit from the male one) or `hand` (a `--body female` delivery). A
    file without the marker counts as hand-fitted, so nothing we cannot identify is replaced."""
    extras = glb_json(data)["asset"].get("extras") or {}
    return FIT_AUTO if extras.get("fit") == FIT_AUTO else FIT_HAND


def body_problem(name, kind, body):
    """Why a piece of `kind` cannot be delivered or fitted on `body`, "male" or "female" (None when it can): a kind of
    `MALE_ONLY` has no female version."""
    if body == "female" and kind in MALE_ONLY:
        return f"{name}: a {kind} is made for the male body only; there is no female {kind}"
    return None


def refits(kind, body):
    """Whether a delivery of `kind` on `body` is also refitted to the female skeleton: a piece delivered on the male
    body, unless its kind is of `MALE_ONLY`."""
    return kind in PIECE_KINDS and body == "male" and kind not in MALE_ONLY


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
    """name -> Slot for every asset of `atlas`, packed in shelves of descending cell size. A `PAINTED` asset has no
    cell: its texture is a row of the skin sheet."""
    entries = [
        (KINDS[kind].cell, name)
        for kind, names in QUEUE.items()
        if KINDS[kind].atlas == atlas
        for name in names
        if name not in PAINTED
    ]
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
    return atlas_slots(KINDS[kind_of(name)].atlas).get(name)


def skin_sides(normals, links, rounds=SIDE_ROUNDS):
    """1 (front) or -1 (back) per face of a painted piece: the sign of x of its normal after `rounds` of averaging
    with the faces it shares an edge with. `normals` are area-weighted, `links` the neighbours of each face. Decided
    face by face, the seam between the front and the back painting zigzags wherever the surface runs edge-on, under
    the arms and along the sleeves; averaged, it is one line round the silhouette."""
    smooth = [tuple(normal) for normal in normals]
    for _ in range(rounds):
        smooth = [
            tuple(sum(values) for values in zip(normals[i], *(smooth[j] for j in links[i]))) for i in range(len(smooth))
        ]
    return [1 if normal[0] >= 0 else -1 for normal in smooth]


def skin_uv(point, side, lows, highs):
    """Where a point of a painted piece lies in its row of the skin sheet, u and v from 0 to 1 with v upward: the
    front view on the left half and the back view on the right, each as a camera straight ahead of it sees the piece,
    its bounds `SKIN_PAD` texels inside the half."""
    cell = (SKIN_SIZE[0] / 2, SKIN_SIZE[1] / SKINS["rows"])
    pad = (SKIN_PAD / cell[0], SKIN_PAD / cell[1])
    across = (point[1] - lows[1]) / (highs[1] - lows[1])
    up = (point[2] - lows[2]) / (highs[2] - lows[2])
    if side < 0:
        across = 1 - across
    u = pad[0] + across * (1 - 2 * pad[0])
    return ((u if side > 0 else 1 + u) / 2, pad[1] + up * (1 - 2 * pad[1]))


SEAM_LEAN = 0.25


def skin_point(u, v, lows, highs):
    """The inverse of `skin_uv`: (side, point) for a place in a row of the skin sheet, the point on the plane both views
    look at (x = 0)."""
    cell = (SKIN_SIZE[0] / 2, SKIN_SIZE[1] / SKINS["rows"])
    pad = (SKIN_PAD / cell[0], SKIN_PAD / cell[1])
    side = 1 if u < 0.5 else -1
    across = ((2 * u if side > 0 else 2 * u - 1) - pad[0]) / (1 - 2 * pad[0])
    if side < 0:
        across = 1 - across
    up = (v - pad[1]) / (1 - 2 * pad[1])
    return side, (0.0, lows[1] + across * (highs[1] - lows[1]), lows[2] + up * (highs[2] - lows[2]))


def sleeve_share(point, arms, soft):
    """How much of a point of the views' plane is sleeve, from 0 to 1 over a band `soft` wide. `arms` holds
    (armhole, elbow, cuff) per arm: the top of the armhole seam on the shoulder, the elbow, and the point on the forearm
    where the cuff starts. A sleeve lies outward of the line up through the armhole that leans out by `SEAM_LEAN` (the
    seam over the shoulder of a set-in sleeve),
    beyond the line through it that halves the angle between the upper arm and the trunk (`on_limb_side`: the gap under
    the arm) and short of the line across the forearm at the cuff. All three are straight lines on the views' plane,
    and the same lines in the front and in the back view, so the two meet along the silhouette."""

    def flat(vector):
        return (0.0, vector[1], vector[2])

    def beyond(origin, normal):
        return dot(sub(flat(point), flat(origin)), unit(flat(normal))) / soft + 0.5

    share = 0.0
    for armhole, elbow, cuff in arms:
        along = unit(flat(sub(elbow, armhole)))
        seam = beyond(armhole, (0.0, 1.0 if along[1] > 0 else -1.0, -SEAM_LEAN))
        gap = beyond(armhole, sub(along, DOWN))
        sleeve_end = beyond(cuff, sub(elbow, cuff))
        share = max(share, min(seam, gap, sleeve_end, 1.0))
    return max(share, 0.0)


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


def shoulder_line(points, neck_bottom, height):
    """Height and half-spacing of the shoulder joints under a neck that ends at `neck_bottom`."""
    shoulder = neck_bottom - 0.03 * height
    slab = [p[1] for p in points if shoulder <= p[2] < shoulder + 0.01 * height]
    return shoulder, (max(slab) - min(slab)) / 2 - 0.03 * height if slab else 0.11 * height


def fit_landmarks(points):
    """Body landmarks of an A-posed figure from surface samples: slices of the bounding box, no learning.

    The neck is the run of slices that is narrowest side to side and, among those, front to back: the tip of a chin is
    no wider than the neck but sticks out in front of it, so the neck ends under the chin and the whole jaw lies above
    `neck_top`.
    """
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

    spans = []
    z = floor + NECK_SEARCH[0] * height
    while z < floor + NECK_SEARCH[1] * height:
        slab = [p for p in points if z <= p[2] < z + step]
        if slab:
            lows, highs = bounds(slab)
            spans.append((highs[1] - lows[1], highs[0] - lows[0], z))
        z += step
    if spans:
        slim = [span for span in spans if span[0] <= 1.15 * min(width for width, _, _ in spans)]
        run = [z for _, depth, z in slim if depth <= 1.15 * min(depth for _, depth, _ in slim)]
        neck_bottom, neck_top = min(run), max(run) + step
    else:
        neck_bottom = neck_top = floor + NECK_FALLBACK * height
    shoulder, shoulder_y = shoulder_line(points, neck_bottom, height)

    arms = band(points, floor, height, 0.3, 0.85)
    tip_l = max(arms, key=lambda p: p[1])
    tip_r = min(arms, key=lambda p: p[1])
    return Landmarks(
        height, floor, cx, cy, crotch, leg_x, hip_y, toe_x, neck_bottom, neck_top, shoulder, shoulder_y, tip_l, tip_r
    )


def throat(points, lm):
    """(neck_bottom, neck_top) of a dressed figure, or None. Long hair hides the sides and the back of the neck, so the
    narrowest slices are no longer the neck. The front of the centre line still shows it: the chest and the chin stand
    out and the throat lies back between them, so the neck is the run of slices around the one that lies furthest back
    whose front is within `THROAT` of the height of it."""
    step = 0.01 * lm.height
    fronts = []
    z = lm.floor + NECK_SEARCH[0] * lm.height
    while z < lm.floor + NECK_SEARCH[1] * lm.height:
        column = [p[0] for p in points if z <= p[2] < z + step and abs(p[1] - lm.cy) < THROAT_HALF_WIDTH * lm.height]
        fronts.append((max(column) if column else None, z))
        z += step
    filled = [(front, i) for i, (front, _) in enumerate(fronts) if front is not None]
    if not filled:
        return None
    back, deepest = min(filled)
    low = high = deepest
    limit = back + THROAT * lm.height
    while low > 0 and fronts[low - 1][0] is not None and fronts[low - 1][0] <= limit:
        low -= 1
    while high + 1 < len(fronts) and fronts[high + 1][0] is not None and fronts[high + 1][0] <= limit:
        high += 1
    return fronts[low][1], fronts[high][1] + step


def crowd_landmarks(points):
    """Landmarks of a dressed figure. A skirt or a long coat bridges the legs, so the first filled slice of the centre
    line is its hem; a crotch found below `SKIRT_CROTCH` of the height falls back to `CROWD_CROTCH`, low enough that a
    seated passenger's hips meet the cab seat. Every other figure keeps its found crotch. The neck is found at the
    `throat`, and the shoulders under it."""
    lm = fit_landmarks(points)
    if lm.crotch - lm.floor < SKIRT_CROTCH * lm.height:
        lm = dataclasses.replace(lm, crotch=lm.floor + CROWD_CROTCH * lm.height)
    neck = throat(points, lm)
    if neck is None:
        return lm
    shoulder, shoulder_y = shoulder_line(points, neck[0], lm.height)
    return dataclasses.replace(lm, neck_bottom=neck[0], neck_top=neck[1], shoulder=shoulder, shoulder_y=shoulder_y)


PRESSED_FACES = {"ped_casual_woman"}
FACE_PRESS = {"half": 0.055, "ramp": 0.008, "chin": 0.12, "brow": 0.7, "plane": 0.9}


def pressed_face(points, lm):
    """The x of every point after the front of a narrow, faceted face is pressed flat, for the figures in
    `PRESSED_FACES`. Points in front of the body's centre, within `half` of the height either side of the centre line
    and between the `chin` and `brow` shares of the head, move forward onto a plane at the `plane` share of their
    depths; none move back, and the move fades out over `ramp` at every edge, so the outline seen from the front
    keeps its shape. Crowd faces are drawn on the front-facing part of the head only, so this widens where they fit."""
    h = lm.height
    head = lm.top - lm.neck_top
    low, high = lm.neck_top + FACE_PRESS["chin"] * head, lm.neck_top + FACE_PRESS["brow"] * head
    ramp = FACE_PRESS["ramp"] * h

    def share(x, y, z):
        if x <= lm.cx:
            return 0.0
        inside = min(FACE_PRESS["half"] * h - abs(y - lm.cy), z - low, high - z)
        return max(0.0, min(1.0, inside / ramp))

    shares = [share(*p) for p in points]
    depths = sorted(p[0] for p, w in zip(points, shares) if w == 1.0)
    if not depths:
        return [p[0] for p in points]
    plane = depths[round(FACE_PRESS["plane"] * (len(depths) - 1))]
    return [max(p[0], p[0] + w * (plane - p[0])) for p, w in zip(points, shares)]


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
    *((f"upper_arm_{side}", f"forearm_{side}") for side in SIDES),
    *((f"thigh_{side}", f"shin_{side}") for side in SIDES),
)

UP, DOWN = (0.0, 0.0, 1.0), (0.0, 0.0, -1.0)
TORSO = ("hips", "spine", "chest", "neck")
LIMBS = (
    (("head",), DOWN),
    *(((f"upper_arm_{side}", f"forearm_{side}", f"hand_{side}"), DOWN) for side in SIDES),
    *(((f"thigh_{side}", f"shin_{side}", f"foot_{side}"), UP) for side in SIDES),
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


def on_limb_side(point, root, torso):
    """True when `point` lies beyond the plane through the head of `root` that halves the angle between the limb and `torso`."""
    limb = unit(sub(root.tail, root.head))
    return dot(sub(point, root.head), sub(limb, torso)) > 0


def segment_weights(point, bones, height):
    """Rigid weights, blended with the neighbour only at elbows, knees and neck.

    Before the bones compete the figure is cut into the torso and the limbs of `LIMBS` (head, arms, legs), each a
    chain of bones with the direction in which the torso leaves its first joint. A limb owns the points on its side of
    the plane through that joint that halves the angle between the limb and the torso: above the top of the neck for
    the head, below the hip joints for the legs, outside the armpit's bisector for an A-posed arm. Only the bones of the
    limbs that own a point compete for it, and it takes the one it lies along (nearest segment), so a sleeve point
    beside the wrist stays on the forearm. A limb does not own what lies further than `LIMB_REACH` radii from all of
    its bones: hair hanging beside an arm or the corner of a backpack is on the arm's side of the plane, but would fly
    out like a wing when the arm swings. An arm that hangs close to the body crosses the bisector, so what lies past
    the elbow or the knee, within that reach of the lower bones and nearer to their surface than to the torso's (distance
    less radius) is the limb's on either side of the plane. When no
    limb owns it the torso's bones compete by distance over radius. The
    wide torso radii therefore never reach into a limb, and the chin of a toy-sized head is not nearer to the chest than
    to the head.
    """
    by_name = {b.name: b for b in bones}

    def nearness(names):
        return min(segment_distance(point, by_name[name]) / by_name[name].radius for name in names)

    def skin_gap(names):
        return min(segment_distance(point, by_name[name]) - by_name[name].radius for name in names)

    def within(chain):
        return nearness(chain) <= LIMB_REACH

    def past_the_joint(chain):
        joint = by_name[chain[1]]
        along = dot(sub(point, joint.head), sub(joint.tail, joint.head)) > 0
        return along and within(chain[1:]) and skin_gap(chain[1:]) < skin_gap(TORSO)

    limbs = [
        by_name[name]
        for chain, torso in LIMBS
        if (on_limb_side(point, by_name[chain[0]], torso) and within(chain)) or (len(chain) > 1 and past_the_joint(chain))
        for name in chain
    ]
    if limbs:
        best = min(limbs, key=lambda b: segment_distance(point, b))
    else:
        best = min((by_name[name] for name in TORSO), key=lambda b: segment_distance(point, b) / b.radius)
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


ARM = ("upper_arm", "forearm", "hand")
LEG = ("thigh", "shin", "foot")
PIECE_BONES = {
    "hair": ("neck", "head"),
    "hat": ("head",),
    "glasses": ("head",),
    "top": (*TORSO, *ARM),
    "bottom": ("hips", "spine", *LEG),
    "shoes": ("shin", "foot"),
    "gloves": ("forearm", "hand"),
    "beard": ("head",),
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
    """True when the toes lie clearly ahead of the shins (+X), the one reliable facing cue of a standing body.

    A figure standing sideways has its feet level with its shins along X, so the lead must exceed `FACING_MARGIN` of the height.
    """
    lows, highs = bounds(points)
    floor, height = lows[2], highs[2] - lows[2]
    feet = band(points, floor, height, 0.0, 0.04)
    shins = band(points, floor, height, 0.12, 0.30)
    if not feet or not shins:
        return False
    return mean([p[0] for p in feet]) - mean([p[0] for p in shins]) > FACING_MARGIN * height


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
    crown = (head[0], lm.top + CROWN * h)
    return {
        "hair": Region((lm.neck_top - HAIR_DROP * h, lm.top + HAIR_RISE * h), (0.10 * h, HAIR_WIDTH * h)),
        "hat": Region(crown, (0.10 * h, 0.30 * h)),
        "glasses": Region(head, (0.06 * h, 0.30 * h)),
        "top": Region((lm.hip - 0.12 * h, lm.neck_bottom + 0.08 * h), (0.20 * h, 2 * abs(lm.tip_l[1] - lm.cy) + 0.1 * h)),
        "bottom": Region((lm.floor, lm.hip + 0.12 * h), (0.15 * h, 0.40 * h)),
        "shoes": Region((lm.floor - 0.03 * h, lm.ankle + 0.12 * h), (0.12 * h, 0.45 * h)),
        "gloves": Region((lm.tip_l[2] - 0.05 * h, lm.shoulder), (0.30 * h, 2 * abs(lm.tip_l[1] - lm.cy) + 0.1 * h)),
        "beard": Region((lm.neck_top - BEARD_DROP * h, lm.top), (0.02 * h, BEARD_WIDTH * h)),
    }


def fit_problems(name, kind, points, lm):
    """Why a piece does not sit on the body it was delivered for (empty when it does).

    The piece must lie in the region of its kind (`regions`), be centred on the body within 5 % of the height side to
    side and 20 % front to back, and a hat's front must stay above `HAT_LINE` of the head."""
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
    if abs((lows[0] + highs[0]) / 2 - lm.cx) > 0.2 * lm.height:
        problems.append(f"{name}: not centred front to back on the body")
    if kind == "hat":
        eyes = lm.neck_top + HAT_LINE * (lm.top - lm.neck_top)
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


def face_shells(shells, lm):
    """part -> index into `shells` for the loose shells of a body mesh that are its face parts.

    `shells` are (lows, highs) boxes in the contract frame, `lm` the landmarks of the whole body. Candidates are small
    shells on the head, wholly ahead of the body axis. Among the mirror pairs (one shell on each side of the centre
    line, same height and size) the highest pair of bars, at least twice as wide as tall, is the brows; the highest
    other pair below them is the eyes. The mouth is the widest candidate across the centre line that is wider than
    tall and lies below the eyes. Every other shell (nose, ears, a stray) belongs to the body.
    """
    tolerance = FACE_MIRROR * lm.height

    def span(i, axis):
        return shells[i][1][axis] - shells[i][0][axis]

    def centre(i, axis):
        return (shells[i][0][axis] + shells[i][1][axis]) / 2

    def bar(i):
        return span(i, 1) >= 2 * span(i, 2)

    def mirrored(left, right):
        return (
            abs(centre(left, 1) + centre(right, 1) - 2 * lm.cy) < tolerance
            and abs(centre(left, 2) - centre(right, 2)) < tolerance
            and all(abs(span(left, axis) - span(right, axis)) < tolerance for axis in range(3))
        )

    candidates = [
        i
        for i, (lows, _) in enumerate(shells)
        if lows[2] > lm.neck_top and lows[0] > lm.cx and max(span(i, axis) for axis in range(3)) < FACE_SHELL_SIZE * lm.height
    ]
    lefts = [i for i in candidates if shells[i][0][1] > lm.cy]
    rights = [i for i in candidates if shells[i][1][1] < lm.cy]
    pairs = sorted(
        ((left, right) for left in lefts for right in rights if mirrored(left, right)), key=lambda pair: -centre(pair[0], 2)
    )
    brows = next((pair for pair in pairs if bar(pair[0])), None)
    eyes = next(
        (pair for pair in pairs if not bar(pair[0]) and (brows is None or centre(pair[0], 2) < centre(brows[0], 2))), None
    )
    mouths = [
        i
        for i in candidates
        if shells[i][0][1] < lm.cy < shells[i][1][1]
        and span(i, 1) > span(i, 2)
        and (eyes is None or centre(i, 2) < shells[eyes[0]][0][2])
    ]
    found = {}
    if eyes:
        found["eye_l"], found["eye_r"] = eyes
    if brows:
        found["brow_l"], found["brow_r"] = brows
    if mouths:
        found["mouth"] = max(mouths, key=lambda i: span(i, 1))
    return found


def mouth_bar(points, cy):
    """(vertices, triangles) of a level bar that replaces a mouth shell with the vertices `points`.

    Decimated to `FACE_PART_TRIS`, Tripo's mouth comes out as a crooked lump. The bar is mirrored about the centre line
    `cy` and reaches as far to each side as the shell does; it is as thick, as high up and as far forward as the shell
    is at its middle (`MOUTH_MIDDLE` of the half-width), and its open back sits at the shell's deepest point, inside
    the skin. It has two inner columns so that a smile can curve.
    """
    half = max(abs(p[1] - cy) for p in points)
    middle = [p for p in points if abs(p[1] - cy) <= MOUTH_MIDDLE * half] or points
    back, front = min(p[0] for p in points), max(p[0] for p in middle)
    low, high = min(p[2] for p in middle), max(p[2] for p in middle)
    columns = [cy + share * half for share in (-1.0, -1 / 3, 1 / 3, 1.0)]
    vertices = [(x, y, z) for y in columns for x, z in ((back, low), (front, low), (front, high), (back, high))]
    quads = [((4 * (k + 1) + a, 4 * k + a, 4 * k + b, 4 * (k + 1) + b), out) for k in range(3) for a, b, out in ((1, 2, (1, 0, 0)), (2, 3, (0, 0, 1)), (0, 1, (0, 0, -1)))]
    quads += [((0, 1, 2, 3), (0, -1, 0)), ((12, 13, 14, 15), (0, 1, 0))]
    triangles = []
    for (a, b, c, d), out in quads:
        u, v = sub(vertices[b], vertices[a]), sub(vertices[c], vertices[a])
        normal = (u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0])
        triangles += [(a, b, c), (a, c, d)] if dot(normal, out) > 0 else [(a, c, b), (a, d, c)]
    return vertices, triangles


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


def uv_overlap(a, b):
    """True when two UV triangles cover common ground; touching along an edge or at a corner does not count."""
    for triangle in (a, b):
        for i in range(3):
            (x0, y0), (x1, y1) = triangle[i], triangle[(i + 1) % 3]
            axis = (y0 - y1, x1 - x0)
            spans = [[p[0] * axis[0] + p[1] * axis[1] for p in other] for other in (a, b)]
            slack = 1e-6 * (abs(axis[0]) + abs(axis[1]))
            if max(spans[0]) <= min(spans[1]) + slack or max(spans[1]) <= min(spans[0]) + slack:
                return False
    return True


def unfolded(triangles, links):
    """A chart number for each UV triangle such that no two triangles of one chart overlap.

    `links[i]` are the triangles joined to `i` along a UV edge. Smart projection flattens every run of faces that look
    the same way with one projection, and an arm joined to the trunk at the shoulder can land on top of the trunk; both
    would then be painted in the same texels. Each chart grows from a seed over the links and leaves out a triangle
    that would overlap one it already holds; what is left out seeds further charts."""
    charts = [None] * len(triangles)
    count = 0
    for seed in range(len(triangles)):
        if charts[seed] is not None:
            continue
        members, queue = [seed], [seed]
        charts[seed] = count
        while queue:
            for near in sorted(links[queue.pop()]):
                if charts[near] is None and not any(uv_overlap(triangles[near], triangles[held]) for held in members):
                    charts[near] = count
                    members.append(near)
                    queue.append(near)
        count += 1
    return charts


def texel_scales(areas, shown, count):
    """How far to scale the UVs of each face of a joined crowd figure before packing, from the faces' areas.

    The first `count` faces are the near mesh: it keeps 1, but a face of the front of its head (`shown`) gets
    `FACE_TEXELS`, so that eyes and glasses survive the small atlas. The rest is the far mesh, only seen from a
    distance: one scale for all of it, such that it fills `FAR_SHARE` of the cell."""
    near = [FACE_TEXELS if front else 1.0 for front in shown[:count]]
    spent = sum(scale**2 * area for scale, area in zip(near, areas))
    far = math.sqrt(FAR_SHARE / (1 - FAR_SHARE) * spent / sum(areas[count:]))
    return near + [far] * (len(areas) - count)


def main_shells(areas, share):
    """Indices of the loose shells of a dressed figure that become geometry: those with at least `share` of the whole
    surface (`MAIN_SHELL` near, `FAR_SHELL` far). Tripo models laces, buttons, zips, eyes and brows as shells of their
    own; they are too small to survive the triangle budget and reach the figure only through the bake."""
    total = sum(areas)
    return [i for i, area in enumerate(areas) if area > 0 and area >= share * total]


def median_colour(colours):
    return tuple(statistics.median(colour[i] for colour in colours) for i in range(3))


def hue_turn(a, b):
    return length(sub(unit(add(a, (DARK,) * 3)), unit(add(b, (DARK,) * 3))))


def colour_distance(a, b):
    """How unlike two linear colours are for zoning: the turn between their hues plus `SHADE` of their difference in
    lightness, so a shaded fold or a darker rib of the same paint stays close while black, grey and white stay apart.
    `DARK` is added to every channel first, because the hue of a near-black is noise."""
    return hue_turn(a, b) + SHADE * abs(dot(a, LUMA) ** (1 / 2.2) - dot(b, LUMA) ** (1 / 2.2))


def chroma(rgb):
    """How far a linear colour is from grey, 0 (grey, black, white) to 1 (a pure hue); `DARK` keeps near-blacks low."""
    return (max(rgb) - min(rgb)) / (max(rgb) + DARK)


def shade_of(a, b):
    """Whether two linear colours are the same hue at any lightness: both at least `CHROMA` from grey and their hues
    within `ZONE_TOLERANCE`, so a cap's navy brim is a shade of its blue crown, while black, grey and white are not
    shades of one another."""
    return min(chroma(a), chroma(b)) >= CHROMA and hue_turn(a, b) <= ZONE_TOLERANCE


def dominant(faces, indices):
    """The largest group among `indices` of faces whose colours lie within `ZONE_TOLERANCE` of one of them, by area
    when the faces carry one, else by count."""

    def weight(i):
        return faces[i][2] if len(faces[i]) > 2 else 1.0

    best, heaviest = [], 0.0
    for centre in indices:
        group = [i for i in indices if colour_distance(faces[i][1], faces[centre][1]) <= ZONE_TOLERANCE]
        total = sum(weight(i) for i in group)
        if total > heaviest:
            best, heaviest = group, total
    return best


def colour_zones(faces, landmarks, height):
    """The colour zone of each face of a dressed figure: one of `ZONES`, or `DETAIL` for what is never recoloured.

    `faces` are (centre, rgb), (centre, rgb, area) or (centre, rgb, area, texels), rgb linear in 0..1; colours are compared with `colour_distance`.

    Skin: the reference is the dominant colour of the face (the front of the head between the top of the neck and the
    eye line) taken together with the hands, so that sunglasses or a beard do not outweigh the skin around them. A
    face within `SKIN_TOLERANCE` of it is skin wherever it lies, so bare arms and legs are skin.

    Hair, bottom and top, in that order, each take the dominant colour of where that thing always shows: hair of the
    head outside the face; bottom of the legs down to the shoes (`SHOE_TOP`) and the front of the trunk below the
    chest (the lower `CHEST` of it), which is most of a pair of high shorts; top of the arms and the front of the
    trunk (a backpack covers the back). A face that already has the colour of an earlier zone it may join does not
    count, so long hair over the chest and high shorts are not the top. So that a shirt does not win the bottom, the
    colour of the arms and the chest is found before the bottom and left out of it, then the top is found again.

    A face then joins the zone of its own region when it has that colour, or else a neighbouring zone: below the
    chest a waistband is bottom, within `ZONE_SPILL` of the height a hem below the hips is top and hair on the
    shoulders is hair, as is hair down the back to that far above the hips, and trouser ends on the upper half of the shoes are bottom. Nothing on the face is hair, so
    glasses and brows stay detail, as do a second layer, a bag and the shoes.

    A face may carry a fourth entry, a sample of its texels. One whose own colour is no zone's is then asked again
    texel by texel (`texel_vote`): a face on a hem holds the colours of both sides and joins one of them.
    """
    lm = landmarks
    bones = {bone.name: bone for bone in skeleton(lm)}
    limbs = [(bones[f"upper_arm_{side}"], bones[f"hand_{side}"]) for side in SIDES]
    spill, shoes = ZONE_SPILL * height, lm.floor + SHOE_TOP * height
    chest = lm.hip + CHEST * (lm.neck_bottom - lm.hip)

    def on_arm(centre):
        return any(on_limb_side(centre, arm, DOWN) for arm, _ in limbs)

    def on_hand(centre):
        return any(
            on_limb_side(centre, arm, DOWN) and dot(sub(centre, hand.head), sub(hand.tail, hand.head)) > 0
            for arm, hand in limbs
        )

    def region(centre):
        if centre[2] > lm.neck_top:
            return "head"
        if centre[2] >= lm.hip or on_arm(centre):
            return "upper"
        return "lower" if centre[2] >= shoes else "feet"

    def reach(centre):
        z, where = centre[2], region(centre)
        if where == "head":
            brows = lm.neck_top + BROW_LINE * (lm.top - lm.neck_top)
            hair = () if face_front(centre, lm, height) and z < brows else ("hair",)
            return (*hair, *(("top",) if z < lm.neck_top + COLLAR * height else ()))
        if where == "upper":
            if z > lm.neck_bottom:
                return ("hair", "top")
            hair = ("hair",) if z > lm.neck_bottom - spill or (centre[0] < lm.cx and z > lm.hip + spill) else ()
            return ("top", *hair, *(("bottom",) if z < chest and not on_arm(centre) else ()))
        if where == "lower":
            return ("bottom", *(("top",) if z > lm.hip - spill else ()))
        return ("bottom",) if z > (lm.floor + shoes) / 2 else ()

    def seeds(seed, centre, colour):
        where, front = region(centre), centre[0] > lm.cx
        if any(colour_distance(colour, colours[other]) <= ZONE_TOLERANCE for other in reach(centre) if other in colours):
            return False
        if seed == "hair":
            return where == "head" and not face_front(centre, lm, height)
        if seed == "bottom":
            return where == "lower" or (where == "upper" and front and centre[2] < chest and not on_arm(centre))
        return where == "upper" and (on_arm(centre) or (front and (seed == "top" or centre[2] > chest)))

    shown = [i for i, (centre, *_) in enumerate(faces) if face_front(centre, lm, height)]
    if shown:
        shown = dominant(faces, shown + [i for i, (centre, *_) in enumerate(faces) if on_hand(centre)])
    skin = median_colour([faces[i][1] for i in shown]) if shown else None
    zones = [
        "skin"
        if skin and colour_distance(colour, skin) <= (FACE_SKIN_TOLERANCE if face_front(centre, lm, height) else SKIN_TOLERANCE)
        else DETAIL
        for centre, colour, *_ in faces
    ]
    clothed = [i for i, zone in enumerate(zones) if zone == DETAIL]
    colours = {}
    for zone, seed in (("hair", "hair"), ("top", "chest"), ("bottom", "bottom"), ("top", "top")):
        first = colours.pop(zone, None)
        group = dominant(faces, [i for i in clothed if seeds(seed, *faces[i][:2])])
        if group:
            colours[zone] = median_colour([faces[i][1] for i in group])
        elif first:
            colours[zone] = first
    for i in clothed:
        centre, colour, *rest = faces[i]
        near = {zone: colours[zone] for zone in reach(centre) if zone in colours}
        zones[i] = next(
            (zone for zone in near if colour_distance(colour, near[zone]) <= ZONE_TOLERANCE),
            texel_vote(rest[1], {**({"skin": skin} if skin else {}), **near}) if len(rest) > 1 else DETAIL,
        )
        cuff = on_arm(centre) and "top" in near and colour_distance(colour, near["top"]) <= CUFF_TOLERANCE
        if zones[i] == DETAIL and cuff:
            zones[i] = "top"
    return zones


def face_front(centre, landmarks, height):
    """Whether `centre` lies on the face: the front of the head between the top of the neck and the eye line."""
    lm = landmarks
    ahead = centre[0] > lm.cx + FACE_FRONT * height and abs(centre[1] - lm.cy) < FACE_FRONT * height
    return ahead and lm.neck_top < centre[2] < lm.neck_top + EYE_LINE * (lm.top - lm.neck_top)


def zone_tolerance(zone):
    return SKIN_TOLERANCE if zone == "skin" else ZONE_TOLERANCE


def texel_zone(rgb, colours):
    """The zone of `colours` (zone -> linear rgb) that `rgb` has the colour of, the closest one, or None."""
    close = [(colour_distance(rgb, colour), zone) for zone, colour in colours.items()]
    return min(((gap, zone) for gap, zone in close if gap <= zone_tolerance(zone)), default=(0, None))[1]


def texel_vote(texels, colours):
    """The zone of a face whose own colour is no zone's: a low-poly face on a hem holds two colours, the sleeve and
    the arm. When at least `MIXED_SHARE` of its `texels` have the colour of one of `colours`, the face joins the zone
    most of them have; else it is `DETAIL`."""
    votes = [zone for zone in (texel_zone(texel, colours) for texel in texels) if zone]
    if not votes or len(votes) < MIXED_SHARE * len(texels):
        return DETAIL
    return max(sorted(set(votes)), key=votes.count)


def marked_faces(faces, zones, landmarks, height):
    """Indices of the skin faces on the face (`face_front`): the marks on them are brows, pupils and glasses, which
    keep their shade. Everywhere else a texel of another zone's colour is a stray (`neutral_texel`)."""
    return {
        i
        for i, (face, zone) in enumerate(zip(faces, zones))
        if zone == "skin" and face_front(face[0], landmarks, height)
    }


def zones_problem(name, zones):
    """A crowd figure is recoloured by skin, top and bottom; hair may be missing (a bald head, a hat)."""
    missing = [zone for zone in ("skin", "top", "bottom") if zone not in zones]
    if not missing:
        return None
    return (
        f"{name}: no faces in the {', '.join(missing)} zone; a crowd figure needs skin, top and bottom, "
        "see docs/art/Model Delivery.md"
    )


def zone_medians(faces, zones):
    """zone -> median linear rgb of its faces, for every zone of `ZONES` that has faces."""
    return {zone: zone_median(faces, zones, zone) for zone in ZONES if zone in zones}


def srgb(value):
    return value * 12.92 if value <= 0.0031308 else 1.055 * value ** (1 / 2.4) - 0.055


def hex_colour(rgb):
    """The linear colour `rgb` as sRGB `#rrggbb`."""
    return "#" + "".join(f"{round(255 * srgb(min(1.0, channel))):02x}" for channel in rgb)


def zone_colours(faces, zones):
    """zone -> the median colour of its faces as sRGB `#rrggbb`, for every zone of `ZONES` that has faces."""
    return {zone: hex_colour(rgb) for zone, rgb in zone_medians(faces, zones).items()}


def zone_median(faces, zones, zone):
    return median_colour([face[1] for face, own in zip(faces, zones) if own == zone])


def zone_colour(faces, zones, zone):
    return hex_colour(zone_median(faces, zones, zone))


def piece_zones(kind, faces):
    """The colour zone of each face of a kit piece: `kind` for the one colour the player tints, `DETAIL` for the rest.

    `faces` are (centre, linear rgb, area). The faces are split into colours: the `dominant` group, then the dominant
    group of what is left, and so on. The tinted colour is the one with the most area, so a grey shirt under a hi-vis
    vest tints the grey and leaves the vest. Glasses are the exception: their tinted colour is the one that reaches
    furthest (the widest box around its faces), because a frame with its temples surrounds the lenses however large
    the lenses are. Every face within the kind's tolerance of that colour's median joins it (`PIECE_TOLERANCE`, twice
    as wide for hair, where highlights are still hair and only a band or a clip is not), and so does every face of a
    darker or lighter `shade_of` it: the tint keeps the shade, since the bake scales the grey by luminance."""
    left, colours = list(range(len(faces))), []
    while left:
        group = set(dominant(faces, left))
        colours.append(sorted(group))
        left = [i for i in left if i not in group]
    if not colours:
        return []

    def reach(group):
        lows, highs = bounds([faces[i][0] for i in group])
        return length(sub(highs, lows))

    def area(group):
        return sum(faces[i][2] for i in group)

    tinted = max(colours, key=reach if kind == "glasses" else area)
    median = median_colour([faces[i][1] for i in tinted])
    tolerance = PIECE_TOLERANCE.get(kind, ZONE_TOLERANCE)
    return [
        kind if colour_distance(face[1], median) <= tolerance or shade_of(face[1], median) else DETAIL for face in faces
    ]


def neutral(rgb, zone_median):
    """The grey that keeps the shading of `rgb` once its zone is recoloured: a texel equal to `zone_median` becomes
    `ZONE_NEUTRAL`, darker and lighter ones scale by luminance, clamped to 1."""
    grey = min(1.0, ZONE_NEUTRAL * dot(rgb, LUMA) / max(dot(zone_median, LUMA), 1e-6))
    return (grey, grey, grey)


def neutral_texel(rgb, zone, medians, flatten):
    """`neutral` for a texel of a face of `zone`. With `flatten` a texel with the colour of another zone is the other
    side of a hem or a hairline, not shading: it becomes plain `ZONE_NEUTRAL`, so the whole face takes the zone's
    colour and no blotch of the neighbour's old colour shows through."""
    stray = texel_zone(rgb, medians) if flatten else None
    if stray in (None, zone):
        return neutral(rgb, medians[zone])
    return (ZONE_NEUTRAL,) * 3
