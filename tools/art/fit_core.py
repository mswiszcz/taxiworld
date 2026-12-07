"""Pure rules of the automatic fit (`fit.py`): where a raw Tripo kit piece goes on the base body.

No Blender here, so `python3 tools/art/fit_test.py` runs anywhere. Landmarks, regions, kinds and the facing turns are
those of `intake_core`; this module only decides the transform. Frame: metres, Z up, +X forward, +Y left, feet on
z = 0. A raw piece is any size and centred anywhere; its up is glTF +Y (Blender +Z) as Tripo delivers it. See
docs/art/Model Delivery.md#Automatic fit.
"""

import math
import statistics
from dataclasses import dataclass, replace

import intake_core as core

EASE = 1.03
SHOE_EASE = 1.12
GAP = 0.005
PUSH_LIMIT = 0.06
PUSH_RADIUS = 0.03
CLEARANCE = 0.006
MIRROR_BINS = 16
MIRROR_TIE = 0.03
CUE_MIN = 0.04
SLEEVE_TOLERANCE = 5.0
ARMPIT_BAND = 0.02
UPPER_ARM = (0.2, 0.8)
CENTRING_ROUNDS = 4
FLARE = 0.025
ARM_JUMP = 1.15
LONG_SLEEVE = 0.25
SHOE_SPREAD = 0.15
SHOE_WALL = 0.003
SHOE_BINS = 10
SHOE_STEPS = 40
PAIR_GAP = 0.25
GLOVE_OFFSET = 0.004
FRAME_SHARE = 0.9
FRAME_FLOOR = 0.8
LENS_HEIGHT = 0.05
FRAME_GAP = 0.001
NOSE = 0.01
BUZZ_LOWER = 0.15
BUZZ_OFFSET = 0.005
EYE_SLAB = 0.005
HAIRLINE = 0.45
NAPE = 0.3
NAPE_DROP = 0.02
SCALP_OFFSET = 0.003
BRIM_CLEARANCE = 0.002
TEXEL_DISTANCE = 0.12
PANEL_BINS = 16
PANEL_SHARE = 0.05
WRIST_CUFF = 0.15
FINGER_JOINT = 0.7
UP_FACING = 0.6
PROFILE_STEP = 0.01
PROFILE_BINS = 24
REST_POINTS = 2000
WALL_BINS = 12
AXIS_SLABS = 20
SHELL_OPENING = 0.75
HAT_BAND = 0.025
CEILING = 0.7
CROWN = 0.3
SEAT_GROWTH = 1.1
SEAT_LIMIT = 2.0
SEAT_STEPS = 4
CONTACT_SLABS = 20
CONTACT_BINS = 16
CONTACT_SHARE = 0.5


@dataclass(frozen=True)
class Body:
    """Surface samples of the base body (points and outward normals) and its face: `eyes` is the centre of the eye
    parts, `eye_front` the front-most x of them, `eye_top` the highest z of them."""

    lm: core.Landmarks
    points: tuple
    normals: tuple
    eyes: core.Vec
    eye_front: float
    eye_top: float


@dataclass(frozen=True)
class Placement:
    """Per-axis scale then offset. `side` 0 moves the whole piece; +1 / -1 moves only the points left / right of the
    piece's centre line (one shoe of a pair)."""

    scale: core.Vec
    offset: core.Vec
    side: int = 0


@dataclass(frozen=True)
class Sleeve:
    """Sleeves of a fitted top laid onto the arms. Each sleeve turns rigidly by `delta` degrees about its shoulder joint
    (`pivot`: distance from the centre line, height) in the body's side plane, outward positive; a long sleeve is also
    stretched along the arm by `stretch` beyond the joint so its cuff meets the wrist, then moved by `shift` (front to
    back, across the arm axis outward-up) onto the middle of the arm. The torso stays: `sides` holds the torso's half
    width in slabs `step` tall from `floor`, and the change fades in across `band` outward from it. `raw` is the
    delivered sleeve angle from vertical."""

    cy: float
    pivot: tuple
    raw: float
    delta: float
    floor: float
    step: float
    sides: tuple
    band: float
    stretch: float = 1.0
    shift: tuple = (0.0, 0.0)


@dataclass(frozen=True)
class Legs:
    """Trouser legs moved onto the body's legs: below `crotch` each leg (+1 left, -1 right of `cy`) shifts by its
    (dx, dy) in `shifts`, fading in from nothing at the crotch to the full shift at `full` and below."""

    cy: float
    crotch: float
    full: float
    shifts: dict


@dataclass(frozen=True)
class Fit:
    """What the solver proposes for a raw piece on the reference body: the facing it is turned by, the split (turned
    raw y) between the shoes of a pair, the `Placement`s, and whether the one shoe is mirrored onto the other foot."""

    facing: str
    cue: str
    split: float
    placements: tuple
    mirror: bool = False


def turned(points, facing):
    """`points` turned about Z by `intake_core.FACING_TURN[facing]`: a piece looking along `facing` then looks along
    +X."""
    a = math.radians(core.FACING_TURN[facing])
    c, s = math.cos(a), math.sin(a)
    return [(p[0] * c - p[1] * s, p[0] * s + p[1] * c, p[2]) for p in points]


def percentile(values, q):
    ordered = sorted(values)
    return ordered[min(len(ordered) - 1, max(0, round(q * (len(ordered) - 1))))]


def mirror_score(points, axis):
    """The share of occupied cells of a `MIRROR_BINS` grid over the bounds whose mirror across the middle plane
    perpendicular to `axis` is occupied too."""
    lows, highs = core.bounds(points)
    size = [max(highs[i] - lows[i], 1e-9) for i in range(3)]
    cells = {
        tuple(min(MIRROR_BINS - 1, int((p[i] - lows[i]) / size[i] * MIRROR_BINS)) for i in range(3)) for p in points
    }
    mirrored = sum(
        1 for cell in cells if tuple(MIRROR_BINS - 1 - c if i == axis else c for i, c in enumerate(cell)) in cells
    )
    return mirrored / len(cells)


def side_axis(points):
    """The horizontal axis (0 = X, 1 = Y) the piece is mirror-symmetric across: its left-right axis. A tie keeps Y,
    Tripo's own left-right axis."""
    return 0 if mirror_score(points, 0) > mirror_score(points, 1) + MIRROR_TIE else 1


def centre(lows, highs, axis):
    return (lows[axis] + highs[axis]) / 2


def decided(lead, depth):
    """+1 / -1 for a cue that leads by more than `CUE_MIN` of the depth, else None."""
    return None if abs(lead) <= CUE_MIN * depth else (1 if lead > 0 else -1)


def front_cue(kind, anchor, points):
    """+1 when the front of a piece already turned with its left-right axis on Y lies at +X, -1 at -X, None when the
    kind has no reliable cue. Cues: hair hangs behind its face opening; a cap's peak reaches further than its back; a
    top's neckline dips at the front; a shoe's collar is behind its toes; glasses carry their frame at the front and
    thin arms behind; a backpack's side view is fuller on the pack than on the strap side, worn against the back."""
    lows, highs = core.bounds(points)
    depth, height = highs[0] - lows[0], highs[2] - lows[2]
    cx = centre(lows, highs, 0)
    if kind == "hair":
        below = [p[0] for p in points if p[2] < lows[2] + 0.5 * height]
        return decided(cx - core.mean(below), depth) if below else None
    if kind == "hat":
        crown = [p[0] for p in points if p[2] > highs[2] - 0.3 * height]
        middle = (min(crown) + max(crown)) / 2
        rim = [p[0] for p in points if p[2] < lows[2] + 0.35 * height]
        return decided((max(rim) - middle) - (middle - min(rim)), depth)
    if kind == "top":
        cy, width = centre(lows, highs, 1), highs[1] - lows[1]
        line = [p for p in points if abs(p[1] - cy) < 0.1 * width]
        ahead = max((p[2] for p in line if p[0] > cx), default=lows[2])
        behind = max((p[2] for p in line if p[0] <= cx), default=lows[2])
        return decided(behind - ahead, height)
    if kind == "shoes":
        collar = [p[0] for p in points if p[2] > highs[2] - 0.3 * height]
        return decided(cx - core.mean(collar), depth)
    if kind == "glasses":
        return decided(core.mean([p[0] for p in points]) - cx, depth)
    if anchor == "back":
        cells = {
            (
                min(MIRROR_BINS - 1, int((p[0] - lows[0]) / depth * MIRROR_BINS)),
                int((p[2] - lows[2]) / height * MIRROR_BINS),
            )
            for p in points
        }
        back = sum(1 for c in cells if c[0] < MIRROR_BINS // 2)
        return decided((2 * back - len(cells)) / len(cells), 1.0)
    return None


def facing(kind, anchor, points):
    """(facing, cue): the direction the raw piece looks to in Blender, as a key of `intake_core.FACING_TURN`.

    The mirror plane gives the left-right axis, the kind's cue (`front_cue`) the sign along the other one. Without a cue
    the delivered facing (+X) is trusted. A bag held in a hand has no front: it is turned so its narrow side faces the
    leg it hangs beside."""
    if anchor in HANDS:
        lows, highs = core.bounds(points)
        wide_on_y = highs[1] - lows[1] > highs[0] - lows[0]
        return ("+Y" if wide_on_y else "+X"), "narrow side to the leg"
    primary, opposite = ("+X", "-X") if side_axis(points) == 1 else ("+Y", "-Y")
    sign = front_cue(kind, anchor, turned(points, primary))
    if sign is None:
        return "+X", "no cue: delivered facing"
    return (primary if sign > 0 else opposite), f"{kind} cue"


def first_wall(distances, gap):
    """The far end of the first run of sorted `distances` with no step wider than `gap`."""
    ordered = sorted(distances)
    end = 0
    while end < len(ordered) - 1 and ordered[end + 1] - ordered[end] <= gap:
        end += 1
    return ordered[end]


def slab(points, z, thickness):
    return [p for p in points if z <= p[2] < z + thickness]


def trunk(points, z, thickness, cy, gap):
    """(width, x middle, depth) of the trunk in the slab at `z`, arms and sleeves left out. The x middle is that of the
    points on the centre line; from there, along the line through the middle of the depth, the first wall met on each
    side ends the trunk (a run of points no more than `gap` apart), so whatever lies beyond a gap is not counted."""
    layer = slab(points, z, thickness)
    line = [p[0] for p in layer if abs(p[1] - cy) < gap]
    if not line:
        return None
    middle, depth = (min(line) + max(line)) / 2, max(line) - min(line)
    across = [p[1] - cy for p in layer if abs(p[0] - middle) < depth / 4]
    left, right = [d for d in across if d > 0], [-d for d in across if d < 0]
    if not left or not right:
        return None
    return first_wall(left, gap) + first_wall(right, gap), middle, depth


def body_slices(body, low, high):
    lm = body.lm
    step = 0.01 * lm.height
    count = max(1, int((high - low) / step))
    return [low + i * step for i in range(count)]


def band(body):
    """(width, depth, x middle, back x) of the head in the slab `HAT_BAND` of the body height over the eye centres:
    the forehead, where a hat's band sits."""
    lm = body.lm
    layer = slab(body.points, body.eyes[2] + HAT_BAND * lm.height, 0.01 * lm.height)
    lows, highs = core.bounds(layer)
    return highs[1] - lows[1], highs[0] - lows[0], centre(lows, highs, 0), lows[0]


def cranium(body, low=None):
    """(width, depth, x middle, back x) of the head above the eyes: the widest and deepest slabs from `low` (by default
    one slab over the eye centres, so the ears beside the eyes do not count) to the top."""
    lm = body.lm
    step = 0.01 * lm.height
    widths, depths, middles = [], [], []
    for z in body_slices(body, body.eyes[2] + step if low is None else low, lm.top):
        layer = slab(body.points, z, step)
        if layer:
            lows, highs = core.bounds(layer)
            widths.append(highs[1] - lows[1])
            depths.append(highs[0] - lows[0])
            middles.append(centre(lows, highs, 0))
    if not widths:
        raise ValueError("no head above the eyes")
    deepest = depths.index(max(depths))
    return (
        max(widths),
        max(depths),
        middles[deepest],
        middles[deepest] - max(depths) / 2,
    )


@dataclass(frozen=True)
class Cavity:
    apex: float
    floor: float
    lows: tuple
    highs: tuple
    shell: float = 0.0

    @property
    def width(self):
        return self.highs[1] - self.lows[1]

    @property
    def depth(self):
        return self.highs[0] - self.lows[0]


def inward(point, normal, axis):
    r = (point[0] - axis[0], point[1] - axis[1])
    n = (normal[0], normal[1])
    rn, nn = math.hypot(*r), math.hypot(*n)
    return nn > 0.5 and rn > 0 and (r[0] * n[0] + r[1] * n[1]) < -0.5 * rn * nn


def cavity(name, points, normals):
    """The head opening of hair or a hat: the inner surface, found by its normals (facing the vertical axis of the
    crown, or down under the crown). `apex` is the top of the inside; `lows` and `highs` (x, y) bound the inner walls
    between the apex and `floor`, half a piece width under it. Only the inward face nearest the axis in each direction
    and height counts as wall, so spikes, a brim or a ponytail behind the wall never count.

    A piece made of its outer surface only (no inner surface under the crown in the top `1 - CEILING` of its height: a
    closed or single-layer shell such as an afro) has nothing to measure: its opening is taken as `SHELL_OPENING` of its
    width and depth around the crown, its shell as thick as the rest of the width on each side (`shell`), and its apex
    that far under its top."""
    lows, highs = core.bounds(points)
    width = highs[1] - lows[1]
    axis = cap_axis(points)
    ceiling = [
        p[2]
        for p, n in zip(points, normals)
        if n[2] < -0.5
        and math.hypot(p[0] - axis[0], p[1] - axis[1]) < 0.25 * width
        and p[2] > lows[2] + CEILING * (highs[2] - lows[2])
    ]
    if not ceiling:
        shell = (1 - SHELL_OPENING) / 2 * width
        half = [SHELL_OPENING * (highs[i] - lows[i]) / 2 for i in (0, 1)]
        apex = highs[2] - shell
        return Cavity(
            apex,
            apex - 0.5 * width,
            tuple(axis[i] - half[i] for i in (0, 1)),
            tuple(axis[i] + half[i] for i in (0, 1)),
            shell,
        )
    apex = max(ceiling)
    floor = apex - 0.5 * width
    nearest = {}
    for p, n in zip(points, normals):
        if floor <= p[2] <= apex and inward(p, n, axis):
            r = math.hypot(p[0] - axis[0], p[1] - axis[1])
            key = (
                math.floor((p[2] - floor) / (apex - floor) * WALL_BINS),
                round(math.atan2(p[1] - axis[1], p[0] - axis[0]) / (2 * math.pi) * 2 * WALL_BINS),
            )
            if key not in nearest or r < nearest[key][0]:
                nearest[key] = (r, p)
    inner = [p for _, p in nearest.values()]
    if len(inner) < 10:
        raise ValueError(f"{name}: no inner side walls under the crown")
    spans = [
        (
            percentile([p[i] for p in inner], 0.02),
            percentile([p[i] for p in inner], 0.98),
        )
        for i in (0, 1)
    ]
    return Cavity(apex, floor, tuple(lo for lo, _ in spans), tuple(hi for _, hi in spans))


def cap_axis(points):
    """(x, y) middle of the cap over the skull: in the piece's widest slab side to side in its upper half (`AXIS_SLABS`
    slabs), the run front to back where the slab is at least half as wide as at its widest. A topknot or a ponytail
    arching behind is narrower and never moves it."""
    lows, highs = core.bounds(points)
    height = highs[2] - lows[2]
    step = height / (2 * AXIS_SLABS)
    best = None
    for i in range(AXIS_SLABS):
        layer = [p for p in points if lows[2] + height / 2 + i * step <= p[2] < lows[2] + height / 2 + (i + 1) * step]
        if not layer:
            continue
        lo, hi = core.bounds(layer)
        if best is None or hi[1] - lo[1] > best[0]:
            best = (hi[1] - lo[1], layer)
    widest, layer = best
    lo, hi = core.bounds(layer)
    size = (hi[0] - lo[0]) / AXIS_SLABS or 1.0
    columns = {}
    for p in layer:
        key = min(AXIS_SLABS - 1, int((p[0] - lo[0]) / size))
        low, high = columns.get(key, (p[1], p[1]))
        columns[key] = (min(low, p[1]), max(high, p[1]))
    cap = [key for key, (low, high) in columns.items() if high - low >= 0.5 * widest]
    return lo[0] + (min(cap) + max(cap) + 1) / 2 * size, centre(lo, hi, 1)


def uniform(s):
    return (s, s, s)


@dataclass(frozen=True)
class Profile:
    """The head as a stack of slabs `step` thick from `floor`, each the farthest reach of the head from its vertical
    axis in `PROFILE_BINS` directions."""

    axis: tuple
    floor: float
    step: float
    reach: dict

    def depth(self, p):
        """How far `p` lies inside the head (negative outside)."""
        r = math.hypot(p[0] - self.axis[0], p[1] - self.axis[1])
        key = (math.floor((p[2] - self.floor) / self.step), self.direction(p))
        return self.reach.get(key, -math.inf) - r

    def direction(self, p):
        return (
            math.floor((math.atan2(p[1] - self.axis[1], p[0] - self.axis[0]) + math.pi) / (2 * math.pi) * PROFILE_BINS)
            % PROFILE_BINS
        )


def head_profile(body):
    lm = body.lm
    head = [p for p in body.points if p[2] > lm.neck_top]
    lows, highs = core.bounds([p for p in head if p[2] >= body.eyes[2]])
    profile = Profile(
        (centre(lows, highs, 0), centre(lows, highs, 1)),
        lm.neck_top,
        PROFILE_STEP * lm.height,
        {},
    )
    for p in head:
        key = (math.floor((p[2] - profile.floor) / profile.step), profile.direction(p))
        profile.reach[key] = max(
            profile.reach.get(key, 0.0),
            math.hypot(p[0] - profile.axis[0], p[1] - profile.axis[1]),
        )
    return profile


def sunk(points, profile, lift, step):
    """The points that would lie deeper than `step` inside the head when lifted by `lift`."""
    return [p for p in points if profile.depth((p[0], p[1], p[2] + lift)) > step]


def rest(points, profile, top, step):
    """(lift, contacts): lowered from above `top` onto the head `profile`, first coarsely then `step` at a time, the
    piece rests at the last lift where nothing sinks deeper than `step`; `contacts` are the points that would sink at
    the next step down."""
    lift = top - min(p[2] for p in points) + step
    floor = profile.floor - max(p[2] for p in points)
    for stride in (8 * step, step):
        while lift - stride > floor and not sunk(points, profile, lift - stride, step):
            lift -= stride
    if lift - step <= floor:
        raise ValueError("it never touches the head")
    return lift, sunk(points, profile, lift - step, step)


def fit_head(name, kind, points, normals, body):
    """Hair and hats: the opening to the cranium, then lowered onto the head until it rests (`rest`).

    Hair's first guess scales side to side and in height by the cranium width (plus `EASE`) over the opening's width. A
    hat's opening is sized snugly to the forehead (`band`), so it cannot slide down past the brows: side to side and in
    height by the forehead's width, front to back by its depth (never less: a round cap goes over a long head), centred
    on it. Hair is open at the face, so it scales uniformly and its
    opening's back meets the back of the cranium. Only what lies over the opening (above its `floor`, inside its
    outline) rests on the head: strands, a ponytail and a brim hang where they fall (the push clears what pokes
    through), and never enter the scale. A shell (`cavity`) rests its top surface, lowered by the shell's thickness. The
    piece is seated when it reaches down past the crown (`CROWN` of the way from the top of the head to the eyes) with
    its highest contact on the crown; while it rests on its rim instead it grows by `SEAT_GROWTH` (then halves back
    between the last two tries). Nothing lifts it off the head afterwards: a cap band comes to rest where the head is as
    wide as its opening."""
    lm = body.lm
    hole = cavity(name, points, normals)
    width, depth, middle, back = band(body) if kind == "hat" else cranium(body)
    ease = 1.0 if kind == "hat" else EASE
    sy = width * ease / hole.width
    sx = max(sy, depth * ease / hole.depth) if kind == "hat" else sy
    profile = head_profile(body)
    crown = lm.top - CROWN * (lm.top - body.eyes[2])
    step = GAP * lm.height
    over = [p for p in points if p[2] >= hole.floor and inside_opening(p, hole)]
    if hole.shell:
        over = [(p[0], p[1], p[2] - hole.shell) for p in top_surface(over, hole.width / PROFILE_BINS)]
    resting = over[:: max(1, len(over) // REST_POINTS)]

    def seated(k):
        if kind == "hat":
            x = middle - k * sx * (hole.lows[0] + hole.highs[0]) / 2
        else:
            x = back - k * sx * hole.lows[0]
        y = lm.cy - k * sy * (hole.lows[1] + hole.highs[1]) / 2
        moved = [(p[0] * k * sx + x, p[1] * k * sy + y, p[2] * k * sy) for p in resting]
        lift, contacts = rest(moved, profile, lm.top, step)
        on_crown = min(p[2] for p in moved) + lift < crown and max(p[2] + lift for p in contacts) >= crown
        return Placement((k * sx, k * sy, k * sy), (x, y, lift)), on_crown

    low, high = 1.0, 1.0
    while not seated(high)[1]:
        low, high = high, high * SEAT_GROWTH
        if high > SEAT_LIMIT:
            raise ValueError(f"{name}: does not go over the head even at {SEAT_LIMIT:.1f} times the first guess")
    for _ in range(SEAT_STEPS if high > low else 0):
        mid = (low + high) / 2
        low, high = (low, mid) if seated(mid)[1] else (mid, high)
    return seated(high)[0]


def top_surface(points, cell):
    """The highest point in each vertical column `cell` wide."""
    top = {}
    for p in points:
        key = (math.floor(p[0] / cell), math.floor(p[1] / cell))
        if key not in top or p[2] > top[key][2]:
            top[key] = p
    return list(top.values())


def inside_opening(point, hole):
    return all(hole.lows[i] <= point[i] <= hole.highs[i] for i in (0, 1))


def fit_glasses(points, body):
    """Sized by `glasses_scale` on the frame front (the frame within 12% of its width behind its foremost point),
    centred on the eyes side to side and in height, the back of the front `FRAME_GAP` of the body height ahead of the
    face behind the lenses (`face_plane`)."""
    lm = body.lm
    lows, highs = core.bounds(points)
    width = highs[1] - lows[1]
    frame = core.bounds([p for p in points if p[0] >= highs[0] - 0.12 * width])
    size = (frame[1][1] - frame[0][1], frame[1][2] - frame[0][2])
    s = glasses_scale(size, head_width(body), lm.height)
    face = face_plane(body, s * size[0] / 2, s * size[1] / 2) + FRAME_GAP * lm.height
    return Placement(
        uniform(s),
        (
            face - s * frame[0][0],
            body.eyes[1] - s * centre(*frame, 1),
            body.eyes[2] - s * centre(*frame, 2),
        ),
    )


def shoulder_line(body):
    """(inner, outer) distance from the centre line of the top of the shoulders: from just outside the neck to the
    shoulder joint."""
    lm = body.lm
    neck = slab(body.points, (lm.neck_bottom + lm.neck_top) / 2, 0.01 * lm.height)
    half = (max(p[1] for p in neck) - min(p[1] for p in neck)) / 2 if neck else 0.5 * lm.shoulder_y
    return 1.2 * half, lm.shoulder_y


def shoulder_top(points, normals, cy, band, below, front_of=None):
    """The 75th percentile height of the upward faces over the shoulders (`band` from the centre line), under
    `below`."""
    heights = [
        p[2]
        for p, n in zip(points, normals)
        if n[2] > UP_FACING
        and band[0] <= abs(p[1] - cy) <= band[1]
        and p[2] < below
        and (front_of is None or p[0] >= front_of)
    ]
    return percentile(heights, 0.75) if heights else None


def piece_trunk(points, low, high, cy):
    """(width, x middle, depth) of the torso of a top: the lower quartile of the trunks (`trunk`) of the piece in slabs
    of a twentieth of its height between `low` and `high` (shares of the height), where its sleeves hang clear of it.
    Higher up the sleeves join the torso and would count as torso; the quartile, not the narrowest, so one slab cut
    short by a gap in the surface does not shrink the torso."""
    lows, highs = core.bounds(points)
    height, width = highs[2] - lows[2], highs[1] - lows[1]
    step = 0.05 * height
    found = []
    z = lows[2] + low * height
    while z < lows[2] + high * height - 1e-9:
        cut = trunk(points, z, step, cy, 0.04 * width)
        if cut:
            found.append(cut)
        z += step
    return sorted(found)[len(found) // 4]


def body_cuts(body, low, high):
    """(width, z, x middle, depth) of the body's trunk in slabs between `low` and `high`. A slab where the trunk is
    narrower than the hip joints are apart is still between the legs and is left out."""
    lm = body.lm
    step = 0.01 * lm.height
    cuts = []
    for z in body_slices(body, low, high):
        cut = trunk(body.points, z, step, lm.cy, 2 * step)
        if cut and cut[0] >= 2 * lm.hip_y:
            cuts.append((cut[0], z, cut[1], cut[2]))
    if not cuts:
        raise ValueError(f"no trunk found on the body between z {low:.2f} and {high:.2f} m")
    return cuts


def body_trunk(body, low, high):
    cuts = body_cuts(body, low, high)
    return tuple(statistics.median(c[i] for c in cuts) for i in (0, 2, 3))


def arm_angle(lm):
    """Degrees from vertical of the A-pose arm, shoulder joint to fingertip."""
    out = (abs(lm.tip_l[1] - lm.cy) + abs(lm.tip_r[1] - lm.cy)) / 2 - lm.shoulder_y
    down = lm.shoulder - (lm.tip_l[2] + lm.tip_r[2]) / 2
    return math.degrees(math.atan2(out, down))


def body_sides(body):
    """((z, half width), ...) of the body's trunk from the hip joints up to the shoulders (`body_cuts`). Above the
    waist, where the arm joins the trunk (the width jumps by more than `ARM_JUMP` from the slab below), the slab below
    carries on."""
    cuts = sorted((cut[1], cut[0] / 2) for cut in body_cuts(body, body.lm.hip, body.lm.shoulder))
    narrowest = min(range(len(cuts)), key=lambda i: cuts[i][1])
    sides = cuts[: narrowest + 1]
    for z, half in cuts[narrowest + 1 :]:
        sides.append((z, half if half <= ARM_JUMP * sides[-1][1] else sides[-1][1]))
    return tuple(sides)


def side_at(sides, z):
    return min(sides, key=lambda side: abs(side[0] - z))[1]


def torso_sides(points, body, step):
    """(floor, half widths): the half width of a fitted top's torso in slabs `step` tall from its lowest point up.
    It is the garment's own (`trunk`, sleeves beyond a gap left out), kept between the body's trunk and `FLARE` of
    the body height beyond it: wider than that is sleeve. A slab without a torso run (an open front) takes the
    middle of that range."""
    lm = body.lm
    skin = body_sides(body)
    floor = min(p[2] for p in points)
    count = math.ceil((max(p[2] for p in points) - floor) / step) + 1
    flare = FLARE * lm.height
    sides = []
    for i in range(count):
        z = floor + i * step
        inner = side_at(skin, z)
        cut = trunk(points, z, step, lm.cy, step / 2)
        half = cut[0] / 2 if cut else inner + flare / 2
        sides.append(max(inner, min(half, inner + flare)))
    return floor, tuple(sides)


def sleeve_angle(points, sleeve):
    """Degrees from vertical of the fitted sleeves (`sleeve_share` 1): from the shoulder joint to the middle of the
    sleeve points farthest from it (the cuffs), both sleeves folded onto one side; None without sleeves."""
    arm = [sleeve_frame(p, sleeve)[1:] for p in points if sleeve_share(p, sleeve) >= 1.0]
    if len(arm) < 20:
        return None
    reach = [math.hypot(u, v) for u, v in arm]
    far = percentile(reach, 0.9)
    cuff = [a for a, r in zip(arm, reach) if r >= far]
    return math.degrees(math.atan2(core.mean([a[0] for a in cuff]), -core.mean([a[1] for a in cuff])))


def fit_top(points, normals, body):
    """The torso to the trunk: side to side and in height by its width, front to back by the deepest trunk slab up to
    the shoulders (the chest; never less), and the garment's shoulders on the body's; the hem lands where the garment's
    own proportions put it."""
    lm = body.lm
    lows, highs = core.bounds(points)
    cy = centre(lows, highs, 1)
    torso = piece_trunk(points, 0.05, 0.45, cy)
    trunk_width, trunk_x, _ = body_trunk(body, lm.hip, (lm.hip + lm.shoulder) / 2)
    chest = max(cut[3] for cut in body_cuts(body, lm.hip, lm.shoulder))
    s = trunk_width * EASE / torso[0]
    sx = max(s, chest * EASE / torso[2])
    band = shoulder_line(body)
    depth = highs[0] - lows[0]
    garment = shoulder_top(
        points,
        normals,
        cy,
        (band[0] / s, band[1] / s),
        highs[2] + 1,
        torso[1] - 0.25 * depth,
    )
    skin = shoulder_top(body.points, body.normals, lm.cy, band, lm.neck_top)
    if garment is None or skin is None:
        raise ValueError("no shoulders found on the top or the body")
    return Placement(
        (sx, s, s),
        (trunk_x - sx * torso[1], lm.cy - s * cy, skin + GAP * lm.height - s * garment),
    )


def sleeves(moved, body):
    """The `Sleeve` laying the sleeves of a placed top (`moved`: its surface samples) onto the arms of `body`, or None
    for a top without sleeves: turned rigidly when they hang more than `SLEEVE_TOLERANCE` degrees off the arm, and a
    long sleeve (its cuff more than `LONG_SLEEVE` of the forearm past the elbow) stretched along the arm to the wrist;
    a short sleeve keeps its length, even when the body's shorter upper arm puts its cuff at the elbow. Each
    sleeve is then centred on the arm (`arm_middle` of both over the upper arm, `UPPER_ARM`), the way trouser legs are
    centred on the legs; a move changes which points lie wholly on the sleeve, so it is measured again,
    `CENTRING_ROUNDS` times."""
    lm = body.lm
    step = ARMPIT_BAND * lm.height
    floor, sides = torso_sides(moved, body, step)
    sleeve = Sleeve(lm.cy, (lm.shoulder_y, lm.shoulder), 0.0, 0.0, floor, step, sides, step)
    raw = sleeve_angle(moved, sleeve)
    if raw is None:
        return None
    delta = arm_angle(lm) - raw
    turn = delta if abs(delta) > SLEEVE_TOLERANCE else 0.0
    sleeve = replace(sleeve, raw=raw, delta=turn)
    bones = {bone.name: bone for bone in core.skeleton(lm)}
    elbow = core.length(core.sub(bones["upper_arm_l"].tail, bones["upper_arm_l"].head))
    wrist = elbow + core.length(core.sub(bones["forearm_l"].tail, bones["forearm_l"].head))
    reach = [arm_reach(sleeve_point(p, sleeve), sleeve) for p in moved if sleeve_share(p, sleeve) >= 1.0]
    cuff = percentile(reach, 0.99)
    sleeve = replace(sleeve, stretch=wrist / cuff if cuff > elbow + LONG_SLEEVE * (wrist - elbow) else 1.0)
    span = (UPPER_ARM[0] * elbow, UPPER_ARM[1] * elbow)
    skin = arm_middle(body.points, sleeve, span)
    for _ in range(CENTRING_ROUNDS):
        garment = arm_middle([sleeve_point(p, sleeve) for p in moved], sleeve, span)
        if garment is None or skin is None:
            break
        shift = (
            sleeve.shift[0] + skin[0] - garment[0],
            sleeve.shift[1] + skin[1] - garment[1],
        )
        sleeve = replace(sleeve, shift=shift)
    return sleeve


def arm_middle(points, sleeve, span):
    """(x, across) bounds middle of the points wholly on a sleeve (`sleeve_share` 1) whose reach along the turned arm
    axis lies within `span`; across is measured from the axis, outward-up. None when there are none."""
    a = math.radians(sleeve.raw + sleeve.delta)
    found = []
    for p in points:
        if sleeve_share(p, sleeve) < 1.0 or not span[0] <= arm_reach(p, sleeve) <= span[1]:
            continue
        _, u, v = sleeve_frame(p, sleeve)
        found.append((p[0], u * math.cos(a) + v * math.sin(a)))
    if not found:
        return None
    return tuple((min(f[i] for f in found) + max(f[i] for f in found)) / 2 for i in range(2))


def sleeve_frame(point, sleeve):
    """(side, u, v): the point's side of the centre line, its distance out from the shoulder joint and its height
    above it."""
    side = 1.0 if point[1] >= sleeve.cy else -1.0
    return (
        side,
        side * (point[1] - sleeve.cy) - sleeve.pivot[0],
        point[2] - sleeve.pivot[1],
    )


def sleeve_share(point, sleeve):
    """0 on the torso, 1 on the sleeve: rising across `band` outward from the side of the torso at the point's
    height."""
    i = max(0, min(len(sleeve.sides) - 1, int((point[2] - sleeve.floor) // sleeve.step)))
    out = abs(point[1] - sleeve.cy) - sleeve.sides[i]
    return max(0.0, min(1.0, out / sleeve.band))


def arm_reach(point, sleeve):
    """How far along the turned sleeve's axis, out from the shoulder joint, the point lies."""
    _, u, v = sleeve_frame(point, sleeve)
    a = math.radians(sleeve.raw + sleeve.delta)
    return u * math.sin(a) - v * math.cos(a)


def sleeve_point(point, sleeve):
    """`point` of a fitted top with its sleeve laid onto the arm: turned by `sleeve.delta` about the shoulder joint,
    then stretched by `sleeve.stretch` along the arm beyond the joint and moved by `sleeve.shift`, all scaled by
    `sleeve_share`."""
    share = sleeve_share(point, sleeve)
    if share == 0.0:
        return point
    side, u, v = sleeve_frame(point, sleeve)
    a = math.radians(sleeve.delta) * share
    c, s = math.cos(a), math.sin(a)
    u, v = u * c - v * s, u * s + v * c
    axis = math.radians(sleeve.raw + sleeve.delta)
    along = max(0.0, u * math.sin(axis) - v * math.cos(axis)) * (sleeve.stretch - 1.0) * share
    across = sleeve.shift[1] * share
    u = u + along * math.sin(axis) + across * math.cos(axis)
    v = v - along * math.cos(axis) + across * math.sin(axis)
    return (
        point[0] + sleeve.shift[0] * share,
        sleeve.cy + side * (u + sleeve.pivot[0]),
        v + sleeve.pivot[1],
    )


def waist(body):
    """(height, width, x middle, depth) of the narrowest trunk slab between the hip joints and the top of the bottom
    region."""
    width, z, x, depth = min(body_cuts(body, body.lm.hip, core.regions(body.lm)["bottom"].z[1]))
    return z, width, x, depth


def fit_bottom(points, body):
    """Waistband top at the body's waist, width (and depth, never less) to it. Trousers (a hem that lands below the
    knee) are stretched or shrunk in height only, so the hem meets the ankle; shorts and skirts keep their own
    length. Garments with two legs are then shaped per body (`legs`)."""
    lm = body.lm
    lows, highs = core.bounds(points)
    cy = centre(lows, highs, 1)
    band = slab(
        points,
        highs[2] - 0.05 * (highs[2] - lows[2]),
        0.05 * (highs[2] - lows[2]) + 1e-9,
    )
    blo, bhi = core.bounds(band)
    z, waist_width, x, waist_depth = waist(body)
    s = waist_width * EASE / (bhi[1] - blo[1])
    sx = max(s, waist_depth * EASE / (bhi[0] - blo[0]))
    knee = (lm.hip + lm.ankle) / 2
    sz = s
    if z - s * (highs[2] - lows[2]) < knee:
        sz = (z - lm.ankle) / (highs[2] - lows[2])
    return Placement((sx, s, sz), (x - sx * centre(blo, bhi, 0), lm.cy - s * cy, z - sz * highs[2]))


def leg_middles(points, z, thickness, cy):
    """{side: (x, y)} bounds middles of the points either side of `cy` in the slab at `z`."""
    layer = slab(points, z, thickness)
    middles = {}
    for side, half in halves(layer, cy).items():
        if half:
            lows, highs = core.bounds(half)
            middles[side] = (centre(lows, highs, 0), centre(lows, highs, 1))
    return middles


def legs(moved, body):
    """The `Legs` moving each leg of a fitted garment onto the body's leg, matched in a slab at the knee (or just
    above the hem of shorts), or None for a garment without two separate legs there (a skirt: points on the centre
    line)."""
    lm = body.lm
    step = 0.02 * lm.height
    knee = (lm.hip + lm.ankle) / 2
    full = max(knee, min(p[2] for p in moved) + step)
    if full >= lm.crotch - step:
        return None
    layer = slab(moved, full, step)
    if not layer or any(abs(p[1] - lm.cy) < step / 4 for p in layer):
        return None
    garment = leg_middles(moved, full, step, lm.cy)
    skin = leg_middles(body.points, full, step, lm.cy)
    if set(garment) != {1, -1} or set(skin) != {1, -1}:
        return None
    shifts = {side: (skin[side][0] - garment[side][0], skin[side][1] - garment[side][1]) for side in (1, -1)}
    return Legs(lm.cy, lm.crotch, full + step, shifts)


def leg_point(point, legs):
    if point[2] >= legs.crotch:
        return point
    share = min(1.0, (legs.crotch - point[2]) / (legs.crotch - legs.full))
    dx, dy = legs.shifts[1 if point[1] > legs.cy else -1]
    return (point[0] + dx * share, point[1] + dy * share, point[2])


def halves(points, split):
    return {
        1: [p for p in points if p[1] > split],
        -1: [p for p in points if p[1] <= split],
    }


def is_pair(points):
    """True when the middle of the piece side to side is nearly empty: two shoes side by side. The fuller of
    the two middle twentieths of the width holds fewer than `PAIR_GAP` of the points of the fullest twentieth."""
    lows, highs = core.bounds(points)
    width = max(highs[1] - lows[1], 1e-9)
    counts = [0] * 20
    for p in points:
        counts[min(19, int((p[1] - lows[1]) / width * 20))] += 1
    return max(counts[9], counts[10]) < PAIR_GAP * max(counts)


def fit_shoes(points, body):
    """Each shoe of a pair on its foot (the one on +Y is the left), soles on the floor. Each shoe is `SHOE_EASE` times
    the foot's length, centred on it along the length, then made tall and wide enough to hold the foot (`held_height`,
    `held_width`): a sole's bounds say nothing of a shoe that narrows at its waist or drops at its toe. Height and width
    are never under `SHOE_SPREAD` below the length scale. A single shoe goes on the left foot and is mirrored."""
    lm = body.lm
    lows, highs = core.bounds(points)
    split = centre(lows, highs, 1)
    pair = is_pair(points)
    shoes = halves(points, split) if pair else {1: points}
    feet = halves([p for p in body.points if p[2] < lm.ankle], lm.cy)
    wall = SHOE_WALL * lm.height
    placements = []
    for side, shoe in shoes.items():
        foot = feet[side]
        slo, shi = core.bounds(shoe)
        flo, fhi = core.bounds(foot)
        sx = span(foot, 0) * SHOE_EASE / span(shoe, 0)
        ox = centre(flo, fhi, 0) - sx * centre(slo, shi, 0)
        lengthwise = [((sx * p[0] + ox), p[1], p[2] - slo[2]) for p in shoe]
        sz = max(held_height(lengthwise, foot, lm.floor, wall), sx * (1 - SHOE_SPREAD))
        placed = [(x, y, lm.floor + sz * z) for x, y, z in lengthwise]
        sy, shift = held_width(placed, foot, centre(slo, shi, 1), centre(flo, fhi, 1), wall)
        if sy < sx * (1 - SHOE_SPREAD):
            sy = sx * (1 - SHOE_SPREAD)
        offset = (ox, centre(flo, fhi, 1) + shift - sy * centre(slo, shi, 1), lm.floor - sz * slo[2])
        placements.append(Placement((sx, sy, sz), offset, side if pair else 0))
    return split, tuple(placements), not pair


def shoe_cells(points, lows, highs):
    """`points` grouped by cell of a `SHOE_BINS` grid over the length (x) and height (z) from `lows` to `highs`; points
    outside are left out."""
    cells = {}
    for p in points:
        i = int((p[0] - lows[0]) / max(highs[0] - lows[0], 1e-9) * SHOE_BINS)
        k = int((p[2] - lows[2]) / max(highs[2] - lows[2], 1e-9) * SHOE_BINS)
        if 0 <= i < SHOE_BINS and 0 <= k < SHOE_BINS:
            cells.setdefault((i, k), []).append(p)
    return cells


def held_height(shoe, foot, floor, wall):
    """The height scale at which the top of a shoe (points placed along the length, heights over its sole) clears the
    top of the `foot` (standing on `floor`) by `wall` in each of `SHOE_BINS` slices of the foot's front half, where a
    shoe covers the foot from above."""
    lows, highs = core.bounds(foot)
    ahead = centre(lows, highs, 0)
    step = max(highs[0] - ahead, 1e-9) / SHOE_BINS

    def tops(points, z):
        found = {}
        for p in points:
            i = int((p[0] - ahead) / step)
            if 0 <= i < SHOE_BINS:
                found[i] = max(found.get(i, 0.0), z(p))
        return found

    feet = tops(foot, lambda p: p[2] - floor + wall)
    shoes = tops(shoe, lambda p: p[2])
    return max((need / shoes[i] for i, need in feet.items() if shoes.get(i, 0.0) > 0), default=0.0)


def held_width(shoe, foot, shoe_middle, foot_middle, wall):
    """(width scale, shift): the narrowest scale about the shoe's middle line (`shoe_middle`, raw y) and the side shift
    from the foot's middle line at which, in every cell (`shoe_cells`) the placed `shoe` and the `foot` share, the shoe
    reaches `wall` past the foot on both sides; the shift is the middle of the room left at that scale."""
    lows, highs = core.bounds(foot)
    feet = shoe_cells(foot, lows, highs)
    shoes = shoe_cells(shoe, lows, highs)
    needs = []
    for cell, inside in feet.items():
        if cell not in shoes:
            continue
        reach = [p[1] - shoe_middle for p in shoes[cell]]
        if max(reach) <= 0 or min(reach) >= 0:
            continue
        needs.append(
            (
                max(p[1] - foot_middle for p in inside) + wall,
                max(reach),
                max(foot_middle - p[1] for p in inside) + wall,
                -min(reach),
            )
        )
    if not needs:
        return 0.0, 0.0

    def room(s):
        return min(s * e - f for f, e, _, _ in needs) + min(s * e - f for _, _, f, e in needs)

    low, high = 0.0, 1.0
    while room(high) < 0:
        high *= 2
    for _ in range(SHOE_STEPS):
        middle = (low + high) / 2
        low, high = (low, middle) if room(middle) >= 0 else (middle, high)
    left = min(high * e - f for f, e, _, _ in needs)
    right = min(high * e - f for _, _, f, e in needs)
    return high, (right - left) / 2


def toe_height(points):
    """Height of the front half (ahead of the middle of the length) above the lowest point."""
    lows, highs = core.bounds(points)
    middle = centre(lows, highs, 0)
    return max(p[2] for p in points if p[0] >= middle) - lows[2]


def span(points, axis):
    return max(p[axis] for p in points) - min(p[axis] for p in points)


def fit_bag(anchor, points, body):
    """A bag on the `back` anchor sits between the shoulders (as wide as the shoulder joints are apart), its strap side
    on the back of the chest, its top at the shoulders. A bag on a hand anchor hangs from that hand: handles at the
    middle of the hand, bottom at the knee."""
    lm = body.lm
    lows, highs = core.bounds(points)
    cx, cy = centre(lows, highs, 0), centre(lows, highs, 1)
    if anchor == "back":
        s = 2 * lm.shoulder_y / (highs[1] - lows[1])
        chest = [
            p[0]
            for p in slab(
                body.points,
                (lm.hip + lm.shoulder) / 2,
                lm.shoulder - (lm.hip + lm.shoulder) / 2,
            )
            if abs(p[1] - lm.cy) < lm.shoulder_y
        ]
        back = min(chest)
        return Placement(
            uniform(s),
            (
                back - GAP * lm.height - s * highs[0],
                lm.cy - s * cy,
                lm.shoulder - s * highs[2],
            ),
        )
    bones = {bone.name: bone for bone in core.skeleton(lm)}
    side = anchor[-1]
    hand = bones[f"hand_{side}"]
    grip = core.lerp(hand.head, hand.tail, 0.5)
    knee = bones[f"thigh_{side}"].tail[2]
    s = (grip[2] - knee) / (highs[2] - lows[2])
    return Placement(uniform(s), (grip[0] - s * cx, grip[1] - s * cy, grip[2] - s * highs[2]))


def hand_side(weights):
    """ "l" or "r" when a body vertex is weighted at least half to that hand and its forearm (`weights` {bone name:
    weight}), else None: only those can lie under a glove."""
    for side in ("l", "r"):
        if weights.get(f"hand_{side}", 0.0) + weights.get(f"forearm_{side}", 0.0) >= 0.5:
            return side
    return None


def on_glove(point, wrist, tip):
    """True when a point of the hand lies under a glove: along the line from the `wrist` (the hand bone's head) to the
    fingertip `tip` (the landmarks' hand tip; the bone stops short of it), between `WRIST_CUFF` of that length up the
    forearm and `FINGER_JOINT` of it down the hand, the first finger joints."""
    axis = core.sub(tip, wrist)
    reach = core.dot(core.sub(point, wrist), axis) / core.dot(axis, axis)
    return -WRIST_CUFF <= reach <= FINGER_JOINT


def fit(kind, name, anchor, points, normals, body):
    """The solver: the `Fit` of a raw piece onto `body` (`points` and `normals` are its surface samples as delivered).
    Only `propose` calls it, on the reference body; `anchor` picks the bag rule."""
    if kind not in core.PIECE_KINDS:
        raise ValueError(f"{name}: a {kind} is not a kit piece")
    if kind == "gloves":
        raise ValueError(f"{name}: gloves are built from the body's hands (`hand_side`, `on_glove`), not fitted")
    look, cue = facing(kind, anchor, points)
    points, normals = turned(points, look), turned(normals, look)
    lows, highs = core.bounds(points)
    split = centre(lows, highs, 1)
    mirror = False
    if kind in ("hair", "hat"):
        placements = (fit_head(name, kind, points, normals, body),)
    elif kind == "glasses":
        placements = (fit_glasses(points, body),)
    elif kind == "top":
        placements = (fit_top(points, normals, body),)
    elif kind == "bottom":
        placements = (fit_bottom(points, body),)
    elif kind == "shoes":
        split, placements, mirror = fit_shoes(points, body)
    else:
        placements = (fit_bag(anchor, points, body),)
    return Fit(look, cue, split, placements, mirror)


def glasses_scale(front, head, height):
    """The scale of a raw frame whose front is `front` (width, height): its width `FRAME_SHARE` of the `head` width at
    eye height, unless its height would pass `LENS_HEIGHT` of the body `height`; that never shrinks it below
    `FRAME_FLOOR` of the head width."""
    s = min(FRAME_SHARE * head / front[0], LENS_HEIGHT * height / front[1])
    return max(s, FRAME_FLOOR * head / front[0])


def ears(body):
    """Points of the head below the forehead (`band`) and above the top of the neck that stick out sideways past the
    forehead's width: the ears."""
    lm = body.lm
    width = band(body)[0]
    forehead = body.eyes[2] + HAT_BAND * lm.height
    return [p for p in body.points if lm.neck_top < p[2] < forehead and abs(p[1] - lm.cy) > width / 2 + 1e-9]


def head_width(body):
    """The skull's width at eye height (`EYE_SLAB` of the body height thick), the ears (`ears`) left out."""
    layer = slab(
        body.points,
        body.eyes[2] - EYE_SLAB * body.lm.height / 2,
        EYE_SLAB * body.lm.height,
    )
    side = set(ears(body))
    lows, highs = core.bounds([p for p in layer if p not in side] or layer)
    return highs[1] - lows[1]


def temple_reach(start, end_x, head, clearance):
    """How far out (from the centre line) a straight glasses arm must end at `end_x` so that, running from `start`
    (x, out) at the frame's side, it passes every point of `head` (x, out pairs: the head beside the arm's run, ears
    left out) at least `clearance` further out. Never less than the start's own reach."""
    x0, out0 = start
    reach = out0
    for x, out in head:
        t = (x0 - x) / (x0 - end_x) if x0 != end_x else 1.0
        if 0.0 < t <= 1.0:
            reach = max(reach, out0 + (out + clearance - out0) / t)
    return reach


def face_plane(body, half_width, half_height):
    """The foremost x of the face behind a pair of lenses `half_width` and `half_height` (metres) about the eyes,
    the nose (`NOSE` of the body height either side of the centre line) left out: the brows, eyes and cheeks the frame
    rests against."""
    lm = body.lm
    behind = [
        p[0]
        for p in body.points
        if NOSE * lm.height < abs(p[1] - body.eyes[1]) <= half_width and abs(p[2] - body.eyes[2]) <= half_height
    ]
    return max(behind, default=body.eye_front)


@dataclass(frozen=True)
class Hairline:
    """Where the scalp ends: at `front` height from the face back to `ear_back`, then sloping down over `drop` metres
    behind the ears to the `nape`."""

    front: float
    nape: float
    ear_back: float
    drop: float

    def at(self, x):
        behind = min(1.0, max(0.0, (self.ear_back - x) / self.drop))
        return self.front + (self.nape - self.front) * behind


def hairline(body, lower=0.0):
    """The hairline of `body`: `HAIRLINE` (less `lower`) of the way from the eye centres to the top of the head at the forehead and
    over the ears, `NAPE` of the way from the top of the neck to the eyes at the back, the slope between starting at
    the back of the ears (the middle of the forehead when the head has no ears) and `NAPE_DROP` of the height long."""
    lm = body.lm
    eyes = body.eyes[2]
    back = min((p[0] for p in ears(body)), default=band(body)[2])
    return Hairline(
        eyes + (HAIRLINE - lower) * (lm.top - eyes),
        lm.neck_top + NAPE * (eyes - lm.neck_top),
        back,
        NAPE_DROP * lm.height,
    )


def grid_components(cells):
    """The 4-connected groups of `cells` (a set of (column, row)), largest first."""
    left, groups = set(cells), []
    while left:
        queue = [left.pop()]
        group = set(queue)
        while queue:
            i, j = queue.pop()
            for near in ((i + 1, j), (i - 1, j), (i, j + 1), (i, j - 1)):
                if near in left:
                    left.remove(near)
                    group.add(near)
                    queue.append(near)
        groups.append(group)
    return sorted(groups, key=len, reverse=True)


def holes(cells):
    """The empty cells that `cells` enclose: not reachable from outside their bounding box through empty cells."""
    if not cells:
        return set()
    columns, rows = [c[0] for c in cells], [c[1] for c in cells]
    box = {(i, j) for i in range(min(columns) - 1, max(columns) + 2) for j in range(min(rows) - 1, max(rows) + 2)}
    empty = box - cells
    outside = next(c for c in grid_components(empty) if (min(columns) - 1, min(rows) - 1) in c)
    return empty - outside


def outline(cells):
    """The outer boundary of a 4-connected group of cells as a counter-clockwise polygon of cell corners (cell (i, j)
    spans (i, j) to (i + 1, j + 1)), traced from its lowest corner, so a hole's own boundary is never followed."""
    edges = {}
    for i, j in cells:
        for start, end, near in (
            ((i, j), (i + 1, j), (i, j - 1)),
            ((i + 1, j), (i + 1, j + 1), (i + 1, j)),
            ((i + 1, j + 1), (i, j + 1), (i, j + 1)),
            ((i, j + 1), (i, j), (i - 1, j)),
        ):
            if near not in cells:
                edges.setdefault(start, []).append(end)
    start = min(edges)
    polygon, corner = [start], edges[start].pop()
    while corner != start:
        polygon.append(corner)
        corner = edges[corner].pop()
    return polygon


def simplified(polygon, count):
    """`polygon` cut down to at most `count` corners, dropping each time the corner whose triangle with its neighbours
    has the smallest area (Visvalingam), so the silhouette's big turns stay."""
    corners = list(polygon)
    while len(corners) > max(3, count):

        def area(k):
            (ax, ay), (bx, by), (cx, cy) = (
                corners[k - 1],
                corners[k],
                corners[(k + 1) % len(corners)],
            )
            return abs((bx - ax) * (cy - ay) - (cx - ax) * (by - ay))

        corners.pop(min(range(len(corners)), key=area))
    return corners


def brim_floor(lm):
    """The lowest a built brim may reach: `BRIM_CLEARANCE` above the hat line (`intake_core.HAT_LINE` of the head)."""
    return lm.neck_top + core.HAT_LINE * (lm.top - lm.neck_top) + BRIM_CLEARANCE


def held_front(kind, body):
    """The x ahead of which the push leaves a piece as it is: for hair and hats the front of the forehead (`band`), so a
    thin brim or a fringe hanging before the face is not torn or lifted into a visor; nothing for other kinds."""
    if kind not in ("hair", "hat"):
        return math.inf
    _, depth, _, back = band(body)
    return back + depth


def pushes(depths, near, height):
    """How far each vertex of a fitted piece moves out along the body's normal. A vertex less than `CLEARANCE` of
    the height outside the skin (or under it: `depths` are signed, negative under the skin) needs to reach that
    clearance, at most `PUSH_LIMIT` of the height. The need spreads to every vertex within `PUSH_RADIUS` of the
    height, fading linearly to nothing at that radius, and each vertex takes the largest need that reaches it, so the
    move blends into the untouched cloth around it. A vertex further out than the needy one (an outer shell over its
    lining) takes at least the need less its height above that vertex beyond `CLEARANCE`, fading along the skin (the
    distance less the difference in depth): it stays outside the lining, so the lining never comes out through it,
    while a layer standing well off it moves no more than the plain fade. `near(i)` lists
    (vertex, distance) pairs within the radius of vertex `i`, itself included."""
    clearance, radius = CLEARANCE * height, PUSH_RADIUS * height
    moves = [0.0] * len(depths)
    for i, depth in enumerate(depths):
        need = min(clearance - depth, PUSH_LIMIT * height)
        if need <= 0:
            continue
        for j, distance in near(i):
            rise = max(0.0, depths[j] - depth) if math.isfinite(depths[j]) else 0.0
            along = math.sqrt(max(0.0, distance * distance - rise * rise))
            over = max(0.0, need - max(0.0, rise - clearance)) * (1 - along / radius)
            moves[j] = max(moves[j], need * (1 - distance / radius), over)
    return moves


REFERENCE = "male"
KIND_ANCHOR = {
    "hair": "skull",
    "hat": "skull",
    "glasses": "eyes",
    "top": "torso",
    "bottom": "pelvis",
    "shoes": "foot_l",
    "bag": "hand_r",
}
SIDE_ANCHOR = {1: "foot_l", -1: "foot_r"}
TWIN = {"foot_l": "foot_r", "hand_l": "hand_r"}
HANDS = ("hand_l", "hand_r")
ORTHOGONAL = 1e-6
X_AXIS, Y_AXIS, Z_AXIS = (1.0, 0.0, 0.0), (0.0, 1.0, 0.0), (0.0, 0.0, 1.0)


@dataclass(frozen=True)
class Frame:
    """An anchor on one body: an `origin`, three orthonormal `axes` (the anchor's forward, left and up, in body
    coordinates; a right-side anchor's left axis points right, so it is the mirror of the left one) and a `size` along
    each. Anchor units are those sizes: a point at local (0, 0, 1) is one `size[2]` up the third axis."""

    origin: core.Vec
    axes: tuple
    size: core.Vec


def to_world(frame, point):
    return core.add(
        frame.origin,
        tuple(sum(frame.axes[i][k] * frame.size[i] * point[i] for i in range(3)) for k in range(3)),
    )


def to_local(frame, point):
    away = core.sub(point, frame.origin)
    return tuple(core.dot(away, frame.axes[i]) / frame.size[i] for i in range(3))


def anchors(body):
    """The named anchors (`Frame`) of `body`, each from its landmarks, bones and measured head, trunk and feet:

    - `skull`: at the top of the eyes in the middle of the cranium's deepest slab (`cranium` from the forehead line,
      `HAT_BAND` over the eyes, so no ear counts, even one reaching over the eyes); sizes the cranium's depth and width and the top of the eyes to the top of the head, so a rim
      keeps its place between the eyes and the top on every head, whatever the size of the eyes.
    - `eyes`: the midpoint of the eye centres on the face before them (`face_plane` over a frame `FRAME_SHARE` of the
      head wide and `LENS_HEIGHT` of the height tall: brows and cheeks, which stand further ahead of the eyes on some
      heads than on others); uniform, the head's width at eye height (ears left out, `head_width`).
    - `torso`: the waist (`waist`) on the centre line; sizes the chest's depth, the shoulder joints' span and the waist
      to the neck's base.
    - `pelvis`: the floor under the waist; sizes the waist's depth and width and the floor to the waist.
    - `foot_l`, `foot_r`: the heel on the floor in the middle of the foot (the body below the ankle on that side);
      sizes the foot's length, width and toe height (`toe_height`).
    - `hand_l`, `hand_r`: the grip, halfway along the hand bone; up is back along the bone, forward is world forward
      square to it; uniform, the hand bone's length.
    - `back`: the back of the chest (its rearmost point between the shoulder joints, from the trunk's middle to the
      shoulders) at shoulder height; uniform, the shoulder joints' span."""
    lm = body.lm
    world = (X_AXIS, Y_AXIS, Z_AXIS)
    width, depth, middle, _ = cranium(body, body.eyes[2] + HAT_BAND * lm.height)
    width_at_eyes = head_width(body)
    face = face_plane(body, FRAME_SHARE * width_at_eyes / 2, LENS_HEIGHT * lm.height / 2)
    frames = {
        "skull": Frame((middle, lm.cy, body.eye_top), world, (depth, width, lm.top - body.eye_top)),
        "eyes": Frame((face, body.eyes[1], body.eyes[2]), world, (width_at_eyes,) * 3),
    }
    waist_z, waist_width, waist_x, waist_depth = waist(body)
    chest = max(cut[3] for cut in body_cuts(body, lm.hip, lm.shoulder))
    frames["torso"] = Frame(
        (waist_x, lm.cy, waist_z),
        world,
        (chest, 2 * lm.shoulder_y, lm.neck_bottom - waist_z),
    )
    frames["pelvis"] = Frame(
        (waist_x, lm.cy, lm.floor),
        world,
        (waist_depth, waist_width, waist_z - lm.floor),
    )
    feet = halves([p for p in body.points if p[2] < lm.ankle], lm.cy)
    for sign, name in SIDE_ANCHOR.items():
        lows, highs = core.bounds(feet[sign])
        frames[name] = Frame(
            (lows[0], centre(lows, highs, 1), lm.floor),
            (X_AXIS, (0.0, float(sign), 0.0), Z_AXIS),
            (highs[0] - lows[0], highs[1] - lows[1], toe_height(feet[sign])),
        )
    bones = {bone.name: bone for bone in core.skeleton(lm)}
    for name in HANDS:
        hand = bones[name]
        up = core.unit(core.sub(hand.head, hand.tail))
        ahead = core.unit(core.sub(X_AXIS, core.mul(up, core.dot(X_AXIS, up))))
        length = core.length(core.sub(hand.tail, hand.head))
        frames[name] = Frame(
            core.lerp(hand.head, hand.tail, 0.5),
            (ahead, core.cross(up, ahead), up),
            (length,) * 3,
        )
    mid = (lm.hip + lm.shoulder) / 2
    chest_back = min(p[0] for p in slab(body.points, mid, lm.shoulder - mid) if abs(p[1] - lm.cy) < lm.shoulder_y)
    frames["back"] = Frame((chest_back, lm.cy, lm.shoulder), world, (2 * lm.shoulder_y,) * 3)
    return frames


def contact(points, axis=0):
    """Where a pack's own face, the side worn against the body (`axis` 0, +X) or its top (`axis` 2, +Z), begins
    along `axis`: cut into `CONTACT_SLABS` slabs from that end, the outer side of the first slab that fills at least
    `CONTACT_SHARE` as many cells of a `CONTACT_BINS` grid over the two other axes as the fullest slab does. Straps
    standing off the pack fill only a few cells."""
    lows, highs = core.bounds(points)
    size = [max(highs[i] - lows[i], 1e-9) for i in range(3)]
    across = [i for i in range(3) if i != axis]
    slabs = [set() for _ in range(CONTACT_SLABS)]
    for p in points:
        k = min(CONTACT_SLABS - 1, int((highs[axis] - p[axis]) / size[axis] * CONTACT_SLABS))
        slabs[k].add(tuple(min(CONTACT_BINS - 1, int((p[i] - lows[i]) / size[i] * CONTACT_BINS)) for i in across))
    fullest = max(len(cells) for cells in slabs)
    first = next(k for k, cells in enumerate(slabs) if len(cells) >= CONTACT_SHARE * fullest)
    return highs[axis] - first * size[axis] / CONTACT_SLABS


def matmul(a, b):
    return tuple(tuple(sum(a[i][k] * b[k][j] for k in range(3)) for j in range(3)) for i in range(3))


def transposed(m):
    return tuple(tuple(m[j][i] for j in range(3)) for i in range(3))


def determinant(m):
    return core.dot(m[0], core.cross(m[1], m[2]))


def rotation(degrees):
    """The rotation turning by `degrees` about x, then y, then z."""
    rx, ry, rz = (math.radians(d) for d in degrees)
    cx, sx, cy, sy, cz, sz = (
        math.cos(rx),
        math.sin(rx),
        math.cos(ry),
        math.sin(ry),
        math.cos(rz),
        math.sin(rz),
    )
    turn_x = ((1.0, 0.0, 0.0), (0.0, cx, -sx), (0.0, sx, cx))
    turn_y = ((cy, 0.0, sy), (0.0, 1.0, 0.0), (-sy, 0.0, cy))
    turn_z = ((cz, -sz, 0.0), (sz, cz, 0.0), (0.0, 0.0, 1.0))
    return matmul(turn_z, matmul(turn_y, turn_x))


def euler(m):
    """The (x, y, z) degrees of `rotation` that give the rotation matrix `m`."""
    ry = math.asin(max(-1.0, min(1.0, -m[2][0])))
    if abs(m[2][0]) < 1 - 1e-12:
        rx, rz = math.atan2(m[2][1], m[2][2]), math.atan2(m[1][0], m[0][0])
    else:
        rx, rz = math.atan2(-m[1][2], m[1][1]), 0.0
    return tuple(math.degrees(a) for a in (rx, ry, rz))


@dataclass(frozen=True)
class Part:
    """Where (some of) a raw piece goes, in anchor space: a raw point (turned by its entry's facing) is scaled by
    `scale` along its own axes, turned by `rotation` (degrees about the anchor's x, y, z, in that order) and moved by
    `offset` (anchor units), then carried onto the body by the `anchor`. `side` +1 / -1 takes only the raw points left
    / right of the entry's split (one shoe of a pair); 0 takes them all."""

    anchor: str
    rotation: core.Vec
    scale: core.Vec
    offset: core.Vec
    side: int = 0


@dataclass(frozen=True)
class Entry:
    """A piece's saved placement (`placements.json`): the first 12 hex digits of the raw GLB's sha256, the facing the
    raw is turned by first, the split between the shoes of a pair (turned raw y), its `Part`s, and its ordered `steps`
    (each {"step": name, parameter: value, ...}). A `built` piece is made from the body by its steps; the raw only
    lends its colour."""

    raw: str
    facing: str = "+X"
    split: float = 0.0
    parts: tuple = ()
    steps: tuple = ()
    built: bool = False


def frame_matrix(frame):
    """The linear map from anchor units to body metres: columns are the axes times their sizes."""
    return tuple(tuple(frame.axes[j][i] * frame.size[j] for j in range(3)) for i in range(3))


def part_matrix(part, frame):
    """(linear, offset) taking a turned raw point to body coordinates through `frame`."""
    local = matmul(
        rotation(part.rotation),
        tuple(tuple(part.scale[j] if i == j else 0.0 for j in range(3)) for i in range(3)),
    )
    return matmul(frame_matrix(frame), local), to_world(frame, part.offset)


def to_part(linear, offset, anchor, frame, side=0):
    """The `Part` on `frame` equal to the body-space map `linear` · point + `offset`. Its scale is the length of each
    column of the map in anchor space (the second negative when the map mirrors), its rotation what remains; a map
    that shears in anchor space (a per-axis scale under a turned anchor) has no such part."""
    inverse = tuple(tuple(frame.axes[i][k] / frame.size[i] for k in range(3)) for i in range(3))
    local = matmul(inverse, linear)
    columns = transposed(local)
    scale = [core.length(c) for c in columns]
    if determinant(local) < 0:
        scale[1] = -scale[1]
    turn = tuple(tuple(local[i][j] / scale[j] for j in range(3)) for i in range(3))
    square = matmul(transposed(turn), turn)
    if any(abs(square[i][j] - (i == j)) > ORTHOGONAL for i in range(3) for j in range(3)):
        raise ValueError(f"the placement shears on the {anchor} anchor: make that anchor uniform")
    return Part(anchor, euler(turn), tuple(scale), to_local(frame, offset), side)


def entry_from_fit(fitted, anchor, frames, cy, raw, steps):
    """The `Entry` saving the solver's `fitted` on the reference body (`frames`, centre line `cy`): each placement as a
    `Part` on `anchor` (a shoe of a pair on its own foot), and a mirrored one copied across the centre line onto the
    twin anchor."""
    parts = []
    for placement in fitted.placements:
        name = SIDE_ANCHOR[placement.side] if placement.side else anchor
        linear = tuple(tuple(placement.scale[i] if i == j else 0.0 for j in range(3)) for i in range(3))
        parts.append(to_part(linear, placement.offset, name, frames[name], placement.side))
        if fitted.mirror:
            mirror = ((1.0, 0.0, 0.0), (0.0, -1.0, 0.0), (0.0, 0.0, 1.0))
            twin = (
                placement.offset[0],
                2 * cy - placement.offset[1],
                placement.offset[2],
            )
            parts.append(to_part(matmul(mirror, linear), twin, TWIN[name], frames[TWIN[name]]))
    return Entry(raw, fitted.facing, fitted.split, tuple(parts), tuple(steps))


def copies(entry):
    """The parts of `entry` grouped by copy of the raw piece: the sided parts share one copy (a pair), each unsided
    part is a copy of its own (a shoe mirrored onto the other foot)."""
    sided = [p for p in entry.parts if p.side]
    return ([tuple(sided)] if sided else []) + [(p,) for p in entry.parts if not p.side]


def placed(point, parts, split, frames):
    """A turned raw `point` carried onto the body by the part of `parts` that owns it."""
    for part in parts:
        if part.side == 0 or (point[1] > split) == (part.side > 0):
            linear, offset = part_matrix(part, frames[part.anchor])
            return core.add(tuple(core.dot(row, point) for row in linear), offset)
    raise ValueError("no part owns the point")


def mirrors(parts, frames):
    """True when a copy placed by `parts` is mirrored (its faces must be turned)."""
    return determinant(part_matrix(parts[0], frames[parts[0].anchor])[0]) < 0


def apply(entry, frames, points):
    """`points` of the raw piece (as delivered) placed by `entry` on the body whose anchors are `frames`, copy by copy.
    It depends on the body only through `frames`."""
    turned_points = turned(points, entry.facing)
    return [[placed(p, parts, entry.split, frames) for p in turned_points] for parts in copies(entry)]


def nudged(entry, reference, up=0.0, forward=0.0, left=0.0, scale=0.0, turn=0.0, tilt=0.0):
    """`entry` moved `up`, `forward` and `left` (millimetres on the reference body, whose anchors are `reference`),
    grown by `scale` percent and turned by `turn` and tilted by `tilt` degrees about its anchor's up and left axes
    through the raw piece's centre (Tripo centres a piece on its bounds). Moves are in the body's directions on every
    part; a turn on a right-side anchor, being a mirror, is mirrored (a pair of shoes turns toes out together)."""
    move = (forward / 1000, left / 1000, up / 1000)
    parts = []
    for part in entry.parts:
        frame = reference[part.anchor]
        shift = tuple(core.dot(move, frame.axes[i]) / frame.size[i] for i in range(3))
        turned_part = matmul(rotation((0.0, tilt, turn)), rotation(part.rotation))
        parts.append(
            replace(
                part,
                rotation=euler(turned_part),
                scale=tuple(v * (1 + scale / 100) for v in part.scale),
                offset=core.add(part.offset, shift),
            )
        )
    return replace(entry, parts=tuple(parts))


def patched(radii):
    """A column of ray hits (`None` where the ray found nothing) with every gap between two hits filled by straight
    interpolation between them; misses below the lowest hit or above the highest stay `None`."""
    filled = list(radii)
    hits = [i for i, r in enumerate(radii) if r is not None]
    for a, b in zip(hits, hits[1:], strict=False):
        for i in range(a + 1, b):
            filled[i] = radii[a] + (i - a) / (b - a) * (radii[b] - radii[a])
    return filled


def stray(colour, crown, panelled):
    """A texel is stray when it lies more than `TEXEL_DISTANCE` from the crown's colour and, on a `panelled` hat (a
    black and white checker panel), as far from the grey axis too."""
    far = math.dist(colour, crown) > TEXEL_DISTANCE
    grey = sum(colour) / 3
    return far and not (panelled and math.dist(colour, (grey, grey, grey)) <= TEXEL_DISTANCE)


def panel_floor(texels):
    """The height a panel's lower edge is cut at, straight: the highest, over `PANEL_BINS` sectors round the vertical
    axis that hold at least `PANEL_SHARE` of the panel's (angle, height) texels, of each sector's lowest texel: the
    sectors the panel only reaches over the top are left out. The highest, so a notch up into the panel's edge is cut
    away too."""
    sectors = {}
    for angle, z in texels:
        sectors.setdefault(int((angle % (2 * math.pi)) / (2 * math.pi) * PANEL_BINS), []).append(z)
    lows = [min(zs) for zs in sectors.values() if len(zs) >= PANEL_SHARE * len(texels)]
    return max(lows, default=None)


def nudge_saved(pieces, name, reference, **moves):
    """`pieces` (the `pieces` of `placements.json`) with only `name`'s entry `nudged` by `moves` on the reference
    body's anchors `reference`; refused for a piece without a placement or one built from the body."""
    if name not in pieces:
        raise ValueError(f"{name}: no placement saved: run art:fit:propose")
    entry = entry_of(pieces[name])
    if entry.built:
        raise ValueError(f"{name}: is built from the body, it has no placement to nudge")
    return {**pieces, name: entry_json(nudged(entry, reference, **moves))}


def entry_json(entry):
    """`entry` as the JSON object `placements.json` keeps: parts as lists, defaults left out."""
    data = {"raw": entry.raw}
    if entry.built:
        data["built"] = True
    else:
        data["facing"] = entry.facing
        if any(part.side for part in entry.parts):
            data["split"] = entry.split
        data["parts"] = [
            {
                "anchor": p.anchor,
                "rotation": list(p.rotation),
                "scale": list(p.scale),
                "offset": list(p.offset),
            }
            | ({"side": p.side} if p.side else {})
            for p in entry.parts
        ]
    data["steps"] = [dict(step) for step in entry.steps]
    return data


def entry_of(data):
    parts = tuple(
        Part(
            p["anchor"],
            tuple(p["rotation"]),
            tuple(p["scale"]),
            tuple(p["offset"]),
            p.get("side", 0),
        )
        for p in data.get("parts", ())
    )
    steps = tuple(dict(step) for step in data.get("steps", ()))
    return Entry(
        data["raw"],
        data.get("facing", "+X"),
        data.get("split", 0.0),
        parts,
        steps,
        data.get("built", False),
    )


def saved(placements, name, raw):
    """The saved `Entry` of piece `name` in `placements` (the `pieces` of `placements.json`), refused when there is
    none or when it was made from another raw model than the one whose hash is `raw`."""
    if name not in placements:
        raise ValueError(f"{name}: no placement saved: run art:fit:propose")
    entry = entry_of(placements[name])
    if entry.raw != raw:
        raise ValueError(f"{name}: raw model changed: run art:fit:propose")
    return entry


def proposed(placements, name, entry, overwrite):
    """`placements` with `entry` saved for `name`. An existing entry is replaced only when `overwrite`; it then keeps its
    steps, which were chosen for the piece, not by the solver."""
    if name in placements and not overwrite:
        raise ValueError(f"{name}: a placement is already saved: pass --replace to overwrite it")
    if name in placements:
        entry = replace(entry, steps=entry_of(placements[name]).steps)
    return {**placements, name: entry_json(entry)}
