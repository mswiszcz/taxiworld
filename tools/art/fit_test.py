import dataclasses
import math
import unittest

import fit_core as fit
import intake_core as core


def tube(start, end, radius, rings=16, around=16, squash=(1.0, 1.0)):
    """Surface samples (point, outward normal) of an open tube; `squash` scales the cross-section on X and Y (vertical
    tubes only)."""
    axis = core.sub(end, start)
    side = core.unit((axis[1], -axis[0], 0.0)) if abs(axis[2]) < 0.99 * core.length(axis) else (1.0, 0.0, 0.0)
    up = core.unit(core.cross(axis, side))
    samples = []
    for i in range(rings + 1):
        middle = core.lerp(start, end, i / rings)
        for j in range(around):
            a = 2 * math.pi * j / around
            normal = core.add(core.mul(side, math.cos(a)), core.mul(up, math.sin(a)))
            if squash != (1.0, 1.0):
                normal = core.unit((normal[0] / squash[0], normal[1] / squash[1], normal[2]))
                offset = (
                    side[0] * math.cos(a) * squash[0] + up[0] * math.sin(a) * squash[0],
                    side[1] * math.cos(a) * squash[1] + up[1] * math.sin(a) * squash[1],
                    0.0,
                )
                samples.append((core.add(middle, core.mul(offset, radius)), normal))
            else:
                samples.append((core.add(middle, core.mul(normal, radius)), normal))
    return samples


def ellipsoid(middle, radii, steps=20, low=-math.pi / 2, high=math.pi / 2, inside=False):
    """Samples of an ellipsoid between latitudes `low` and `high`; `inside` turns the normals inward (the inner wall of
    a shell)."""
    samples = []
    for i in range(steps + 1):
        lat = low + (high - low) * i / steps
        for j in range(2 * steps):
            lon = math.pi * j / steps
            unit = (
                math.cos(lat) * math.cos(lon),
                math.cos(lat) * math.sin(lon),
                math.sin(lat),
            )
            point = tuple(middle[k] + radii[k] * unit[k] for k in range(3))
            normal = core.unit(tuple(unit[k] / radii[k] for k in range(3)))
            samples.append((point, core.mul(normal, -1.0) if inside else normal))
    return samples


def box(low, high, steps=8):
    samples = []
    grid = [i / steps for i in range(steps + 1)]
    for axis in range(3):
        a, b = [i for i in range(3) if i != axis]
        for end, sign in ((low[axis], -1.0), (high[axis], 1.0)):
            for u in grid:
                for v in grid:
                    point = [0.0, 0.0, 0.0]
                    point[axis] = end
                    point[a] = low[a] + u * (high[a] - low[a])
                    point[b] = low[b] + v * (high[b] - low[b])
                    normal = [0.0, 0.0, 0.0]
                    normal[axis] = sign
                    samples.append((tuple(point), tuple(normal)))
    return samples


ARM_ANGLE = 30.0
FACE_FRONT = 0.05


def shoulder(sign):
    return (0.0, sign * 0.19, 1.34)


def arm_direction(sign, angle=ARM_ANGLE):
    return (0.0, sign * math.sin(math.radians(angle)), -math.cos(math.radians(angle)))


def body(height=core.MALE_HEIGHT):
    """A 1.75 m A-posed figure scaled to `height`: box feet, tube legs and arms, an elliptic trunk, a neck and an egg
    head, the eyes on its front."""
    samples = []
    for y in (0.1, -0.1):
        samples += box((-0.06, y - 0.05, 0.0), (0.18, y + 0.05, 0.07))
        samples += tube((0.0, y, 0.07), (0.0, y, 0.84), 0.06)
    samples += tube(
        (0.0, 0.0, 0.80),
        (0.0, 0.0, 1.38),
        1.0,
        rings=30,
        around=40,
        squash=(0.11, 0.17),
    )
    samples += ellipsoid((0.0, 0.0, 1.38), (0.11, 0.17, 0.03), low=0.0, steps=20)
    samples += tube((0.0, 0.0, 0.78), (0.0, 0.0, 0.92), 1.0, rings=8, around=40, squash=(0.12, 0.19))
    samples += tube((0.0, 0.0, 1.36), (0.0, 0.0, 1.46), 0.05, rings=6)
    samples += ellipsoid((0.0, 0.0, 1.62), (0.14, 0.12, 0.13), steps=30)
    for sign in (1, -1):
        samples += tube(
            shoulder(sign),
            core.add(shoulder(sign), core.mul(arm_direction(sign), 0.62)),
            0.04,
        )
    k = height / core.MALE_HEIGHT
    points = tuple(core.mul(p, k) for p, _ in samples)
    normals = tuple(n for _, n in samples)
    eyes = (0.13 * k, 0.0, 1.63 * k)
    return fit.Body(core.fit_landmarks(list(points)), points, normals, eyes, eyes[0], eyes[2] + 0.01 * k)


BODIES = {
    core.MALE_HEIGHT: body(core.MALE_HEIGHT),
    core.FEMALE_HEIGHT: body(core.FEMALE_HEIGHT),
}
MALE = BODIES[core.MALE_HEIGHT]


def raised(samples, z):
    """Samples moved up by `z`: Tripo centres a piece on its bounds, so no raw piece starts at z = 0."""
    return [((p[0], p[1], p[2] + z), n) for p, n in samples]


def split(samples):
    return [p for p, _ in samples], [n for _, n in samples]


def turn(samples, degrees):
    """Samples of a piece delivered turned by `degrees` about Z (counter-clockwise from +X)."""
    a = math.radians(degrees)
    c, s = math.cos(a), math.sin(a)
    return [
        (
            (p[0] * c - p[1] * s, p[0] * s + p[1] * c, p[2]),
            (n[0] * c - n[1] * s, n[0] * s + n[1] * c, n[2]),
        )
        for p, n in samples
    ]


def cap(brim=0.0, height=0.6):
    """A raw cap about one unit wide: a hollow dome (outer and inner wall), and a peak `brim` long at the front."""
    samples = ellipsoid((0.0, 0.0, 0.0), (0.5, 0.5, height), low=0.0, steps=16)
    samples += ellipsoid((0.0, 0.0, 0.0), (0.45, 0.45, height - 0.05), low=0.0, steps=16, inside=True)
    if brim:
        samples += box((0.4, -0.3, 0.0), (0.4 + brim, 0.3, 0.02))
    return samples


def hair(tail=0.0):
    """A raw hair cap that hangs lower at the back than over the face, with a ponytail `tail` long at the back."""
    samples = cap(height=0.5)
    samples += [s for s in ellipsoid((0.0, 0.0, 0.0), (0.5, 0.5, 0.5), low=-0.6, high=0.0, steps=16) if s[0][0] < -0.1]
    if tail:
        samples += tube((-0.58, 0.0, 0.1), (-0.63, 0.0, 0.1 - tail), 0.08)
    return samples


def glasses():
    """A raw frame one unit wide at the front (+X) with thin arms running back."""
    samples = box((0.0, -0.5, -0.12), (0.06, 0.5, 0.12), steps=12)
    for y in (-0.48, 0.48):
        samples += box((-0.9, y - 0.02, -0.02), (0.0, y + 0.02, 0.02))
    return raised(samples, 0.5)


def top(length=1.0, sleeve=20.0, neck_front=0.05, arm=0.5):
    """A raw top: a hollow trunk 0.6 wide and `length` tall from the shoulders down, sleeves `arm` long hanging
    `sleeve` degrees from vertical, and a collar whose front dips `neck_front` below its back."""
    samples = tube(
        (0.0, 0.0, -length),
        (0.0, 0.0, 0.0),
        1.0,
        rings=24,
        around=40,
        squash=(0.2, 0.3),
    )
    samples += [
        s for s in box((-0.2, -0.3, -0.02), (0.2, 0.3, 0.0), steps=12) if abs(s[1][2]) > 0.5 and abs(s[0][1]) > 0.1
    ]
    samples += box((-0.12, -0.1, -neck_front), (0.0, 0.1, 0.06))
    for sign in (1, -1):
        root = (0.0, sign * 0.3, -0.05)
        samples += tube(root, core.add(root, core.mul(arm_direction(sign, sleeve), arm)), 0.08)
    return samples


def bottom(leg=0.9):
    """Raw trousers (or shorts): a waistband 0.5 wide, legs `leg` long below it."""
    samples = tube((0.0, 0.0, -0.15), (0.0, 0.0, 0.0), 1.0, around=40, squash=(0.18, 0.25))
    for y in (0.13, -0.13):
        samples += tube((0.0, y, -0.15 - leg), (0.0, y, -0.15), 0.1)
    return raised(samples, 0.4)


def skirt():
    """A raw skirt: one flared tube, no legs."""
    return raised(
        tube((0.0, 0.0, -0.5), (0.0, 0.0, 0.0), 1.0, around=40, squash=(0.25, 0.3)),
        0.25,
    )


def shoe(y):
    """One raw shoe: a sole box with its collar at the back."""
    return raised(
        box((-0.3, y - 0.12, 0.0), (0.3, y + 0.12, 0.15)) + tube((-0.2, y, 0.15), (-0.2, y, 0.35), 0.1),
        -0.2,
    )


def waisted_shoe(y):
    """One raw shoe narrow at its waist: a wide heel and toe box either side of a slim middle, its collar at the
    back."""
    return raised(
        box((-0.3, y - 0.12, 0.0), (-0.1, y + 0.12, 0.15))
        + box((-0.1, y - 0.05, 0.0), (0.1, y + 0.05, 0.15))
        + box((0.1, y - 0.12, 0.0), (0.3, y + 0.12, 0.15))
        + tube((-0.2, y, 0.15), (-0.2, y, 0.35), 0.1),
        -0.2,
    )


PIECES = {
    "hair_neat": hair,
    "hat_cap_plain": lambda: cap(brim=0.4),
    "glasses_rimmed": glasses,
    "top_tshirt": top,
    "bottom_jeans": bottom,
    "shoes_sneakers": lambda: shoe(0.25) + shoe(-0.25),
}



@dataclasses.dataclass(frozen=True)
class Fitted:
    """A fixture piece proposed (`fit`, saved as `entry` on the anchors `frames`), applied, and shaped per body."""

    fit: fit.Fit
    entry: fit.Entry
    frames: dict
    sleeve: fit.Sleeve | None
    legs: fit.Legs | None


def fitted(name, samples, on=MALE):
    """(Fitted, placed points): `samples` proposed on `on`, then applied on it through its anchors and shaped."""
    points, normals = split(samples)
    kind = core.kind_of(name)
    anchor = fit.KIND_ANCHOR[kind]
    result = fit.fit(kind, name, points, normals, on)
    frames = fit.anchors(on)
    entry = fit.entry_from_fit(result, anchor, frames, on.lm.cy, "raw", ())
    placed = fit.apply(entry, frames, points)
    moved = [p for copy in placed for p in copy]
    sleeve = fit.sleeves(placed[0], on) if kind == "top" else None
    legs = fit.legs(placed[0], on) if kind == "bottom" else None
    if sleeve:
        moved = [fit.sleeve_point(p, sleeve) for p in moved]
    if legs:
        moved = [fit.leg_point(p, legs) for p in moved]
    return Fitted(result, entry, frames, sleeve, legs), moved


class TestEveryKind(unittest.TestCase):
    def test_pieces_land_in_their_regions(self):
        for height, on in BODIES.items():
            for name, build in PIECES.items():
                with self.subTest(name=name, height=height):
                    _, moved = fitted(name, build(), on)
                    self.assertEqual(core.fit_problems(name, core.kind_of(name), moved, on.lm), [])

    def test_a_cap_band_clears_the_eyes(self):
        for height, on in BODIES.items():
            with self.subTest(height=height):
                _, moved = fitted("hat_cap_plain", cap(brim=0.4), on)
                face = [p[2] for p in moved if p[0] > on.lm.cx + FACE_FRONT * on.lm.height]
                self.assertGreater(min(face), on.eyes[2])

    def test_every_piece_kind_is_covered(self):
        self.assertEqual({core.kind_of(name) for name in PIECES} | {"gloves", "beard"}, set(core.PIECE_KINDS))

    def test_gloves_are_never_fitted(self):
        with self.assertRaises(ValueError):
            fit.fit("gloves", "gloves_fingerless", [(0.0, 0.0, 0.0)], [(0.0, 0.0, 1.0)], MALE)

    def test_a_beard_has_no_solver_rule(self):
        points, normals = split(box((-0.05, -0.08, 0.0), (0.05, 0.08, 0.1)))
        with self.assertRaisesRegex(ValueError, "beard_full: no solver rule for beard: write the placement by hand"):
            fit.fit("beard", "beard_full", points, normals, MALE)


class TestFacing(unittest.TestCase):
    def test_a_top_turned_left_is_found(self):
        self.assertEqual(fit.facing("top", split(turn(top(), 90))[0])[0], "+Y")

    def test_hair_turned_round_is_found(self):
        self.assertEqual(fit.facing("hair", split(turn(hair(), 180))[0])[0], "-X")

    def test_a_cap_peak_marks_its_front(self):
        self.assertEqual(fit.facing("hat", split(turn(cap(brim=0.4), -90))[0])[0], "-Y")

    def test_shoe_collars_mark_the_back(self):
        pair = turn(shoe(0.25) + shoe(-0.25), 180)
        self.assertEqual(fit.facing("shoes", split(pair)[0])[0], "-X")

    def test_glasses_arms_run_back(self):
        self.assertEqual(fit.facing("glasses", split(turn(glasses(), 180))[0])[0], "-X")

    def test_without_a_cue_the_delivery_stands(self):
        look, cue = fit.facing("bottom", split(turn(bottom(), 90))[0])
        self.assertEqual((look, cue), ("+X", "no cue: delivered facing"))

    def test_turned_undoes_the_facing(self):
        self.assertEqual(
            [round(v, 6) for v in fit.turned([(0.0, 1.0, 0.5)], "+Y")[0]],
            [1.0, 0.0, 0.5],
        )


class TestHeads(unittest.TestCase):
    def test_a_brim_does_not_shrink_a_cap(self):
        plain = fitted("hat_cap_plain", cap())[0].fit.placements[0].scale
        peaked = fitted("hat_cap_plain", cap(brim=0.6))[0].fit.placements[0].scale
        self.assertAlmostEqual(plain[1], peaked[1], places=6)

    def test_a_ponytail_does_not_shrink_hair(self):
        short = fitted("hair_neat", hair())[0].fit.placements[0].scale
        tailed = fitted("hair_ponytail", hair(tail=1.2))[0].fit.placements[0].scale
        self.assertAlmostEqual(short[1], tailed[1], delta=0.02 * short[1])

    def test_a_topknot_barely_resizes_hair(self):
        knot = tube((-0.3, 0.0, 0.45), (-0.45, 0.0, 0.62), 0.1) + tube((-0.45, 0.0, 0.62), (-0.9, 0.0, -0.4), 0.1)
        short = fitted("hair_neat", hair())[0].fit.placements[0].scale
        tied = fitted("hair_ponytail", hair() + knot)[0].fit.placements[0].scale
        self.assertAlmostEqual(short[1], tied[1], delta=0.15 * short[1])

    def test_hair_scales_uniformly(self):
        scale = fitted("hair_neat", hair())[0].fit.placements[0].scale
        self.assertEqual(len(set(scale)), 1)

    def test_a_ponytail_hangs_below_the_head(self):
        _, moved = fitted("hair_ponytail", hair(tail=1.2))
        self.assertLess(min(p[2] for p in moved), MALE.lm.neck_top)

    def test_a_tight_cuff_grows_the_hat(self):
        cuff = [(p, core.mul(n, -1.0)) for p, n in tube((0.0, 0.0, 0.05), (0.0, 0.0, 0.15), 0.38, rings=4)]
        plain = fitted("hat_beanie", cap())[0].fit.placements[0].scale
        cuffed = fitted("hat_beanie", cap() + cuff)[0].fit.placements[0].scale
        self.assertGreater(cuffed[1], plain[1] * 1.05)

    def test_a_cap_rests_on_the_head(self):
        _, moved = fitted("hat_cap_plain", cap())
        deepest = max(fit.head_profile(MALE).depth(p) for p in moved)
        self.assertLess(deepest, 2 * fit.GAP * MALE.lm.height)
        self.assertGreater(deepest, -fit.GAP * MALE.lm.height)

    def test_a_cap_band_fits_the_forehead(self):
        points, normals = split(cap())
        hole = fit.cavity("hat_cap_plain", points, normals)
        scale = fitted("hat_cap_plain", cap())[0].fit.placements[0].scale
        self.assertLess(scale[1], fit.cranium(MALE)[0] * fit.EASE / hole.width)

    def test_a_cap_is_not_lifted(self):
        _, moved = fitted("hat_cap_plain", cap(brim=0.4))
        self.assertLess(max(p[2] for p in moved) - MALE.lm.top, 0.05)

    def test_a_shell_keeps_its_thickness(self):
        dome = ellipsoid((0.0, 0.0, 0.0), (0.5, 0.5, 0.6), low=-0.3, steps=16)
        result, moved = fitted("hair_curly", dome)
        shell = result.fit.placements[0].scale[1] * (1 - fit.SHELL_OPENING) / 2
        self.assertGreater(max(p[2] for p in moved) - MALE.lm.top, shell)

    def test_a_cap_covers_a_long_head(self):
        scale = fitted("hat_cap_plain", cap())[0].fit.placements[0].scale
        self.assertGreater(scale[0], scale[1])

    def test_hair_rests_on_the_head(self):
        _, moved = fitted("hair_neat", hair())
        profile = fit.head_profile(MALE)
        deepest = max(profile.depth(p) for p in moved)
        self.assertLess(deepest, 2 * fit.GAP * MALE.lm.height)
        self.assertGreater(deepest, -fit.GAP * MALE.lm.height)

    def test_a_shell_goes_over_the_head(self):
        dome = ellipsoid((0.0, 0.0, 0.0), (0.5, 0.5, 0.6), low=-0.3, steps=16)
        result, moved = fitted("hair_curly", dome)
        expected = fit.cranium(MALE)[0] * fit.EASE / (fit.SHELL_OPENING * 1.0)
        self.assertAlmostEqual(result.fit.placements[0].scale[1], expected, delta=0.01 * expected)
        self.assertGreater(max(p[2] for p in moved), MALE.lm.top)


class TestGlasses(unittest.TestCase):
    def test_lenses_sit_at_eye_height(self):
        result, moved = fitted("glasses_rimmed", glasses())
        frame = [p[2] for p in moved if p[0] > max(q[0] for q in moved) - 0.01]
        self.assertAlmostEqual((min(frame) + max(frame)) / 2, MALE.eyes[2], places=2)

    def test_the_frame_rests_on_the_face(self):
        _, moved = fitted("glasses_rimmed", glasses())
        width = max(p[1] for p in moved) - min(p[1] for p in moved)
        front = [p for p in moved if p[0] >= max(q[0] for q in moved) - 0.12 * width]
        half = (max(p[1] for p in front) - min(p[1] for p in front)) / 2
        tall = (max(p[2] for p in front) - min(p[2] for p in front)) / 2
        back = min(p[0] for p in front)
        self.assertAlmostEqual(
            back - fit.face_plane(MALE, half, tall),
            fit.FRAME_GAP * MALE.lm.height,
            places=4,
        )

    def test_the_frame_is_centred_on_the_eyes(self):
        _, moved = fitted("glasses_rimmed", [((p[0], p[1] + 0.3, p[2]), n) for p, n in glasses()])
        front = max(p[0] for p in moved)
        lens = [p[1] for p in moved if p[0] > front - 0.01]
        self.assertAlmostEqual((min(lens) + max(lens)) / 2, MALE.eyes[1], places=3)

    def test_a_thin_frame_turned_is_found(self):
        for degrees, look in ((90, "+Y"), (-90, "-Y"), (180, "-X")):
            with self.subTest(degrees=degrees):
                self.assertEqual(
                    fit.facing("glasses", split(turn(glasses(), degrees))[0])[0],
                    look,
                )

    def test_the_lens_plane_stays_upright(self):
        _, moved = fitted("glasses_rimmed", turn(glasses(), 90))
        front = max(p[0] for p in moved)
        lens = [p for p in moved if p[0] > front - 0.01]
        self.assertGreater(core.bounds(lens)[1][1] - core.bounds(lens)[0][1], 0.15)


class TestTops(unittest.TestCase):
    def test_hem_follows_the_garment_length(self):
        crop = fitted("top_crop_star", top(length=0.5))[1]
        long = fitted("top_hoodie", top(length=1.4))[1]
        self.assertGreater(min(p[2] for p in crop), MALE.lm.hip)
        self.assertLess(min(p[2] for p in long), MALE.lm.hip)

    def test_shoulders_rest_on_the_shoulders(self):
        band = fit.shoulder_line(MALE)
        skin = fit.shoulder_top(MALE.points, MALE.normals, MALE.lm.cy, band, MALE.lm.neck_top)
        for length in (0.5, 1.4):
            with self.subTest(length=length):
                _, moved = fitted("top_tshirt", top(length=length))
                shoulder = max(p[2] for p in moved if band[0] <= abs(p[1] - MALE.lm.cy) <= band[1])
                self.assertAlmostEqual(shoulder, skin, delta=0.02)

    def test_a_torn_slab_does_not_shrink_it(self):
        torn = [(p, n) for p, n in top() if not (-0.75 < p[2] < -0.7 and p[1] > 0.27)]
        whole = fitted("top_tshirt", top())[0].fit.placements[0].scale
        self.assertEqual(fitted("top_tshirt", torn)[0].fit.placements[0].scale, whole)

    def test_height_scales_with_width(self):
        scale = fitted("top_tshirt", top())[0].fit.placements[0].scale
        self.assertEqual(scale[1], scale[2])

    def test_sleeves_are_turned_onto_the_arms(self):
        result, _ = fitted("top_tshirt", top(sleeve=45.0))
        self.assertAlmostEqual(result.sleeve.raw + result.sleeve.delta, fit.arm_angle(MALE.lm), places=6)

    def test_sleeves_near_the_arm_are_not_turned(self):
        result, _ = fitted("top_jacket", top(sleeve=27.0, arm=0.9))
        self.assertLessEqual(abs(result.sleeve.raw - fit.arm_angle(MALE.lm)), fit.SLEEVE_TOLERANCE)
        self.assertEqual(result.sleeve.delta, 0.0)

    def test_a_long_sleeve_reaches_the_wrist(self):
        result, moved = fitted("top_jacket", top(arm=0.6))
        bones = {bone.name: bone for bone in core.skeleton(MALE.lm)}
        wrist = sum(core.length(core.sub(bones[b].tail, bones[b].head)) for b in ("upper_arm_l", "forearm_l"))
        reach = [fit.arm_reach(p, result.sleeve) for p in moved if fit.sleeve_share(p, result.sleeve) >= 1.0]
        self.assertGreater(result.sleeve.stretch, 1.0)
        self.assertAlmostEqual(fit.percentile(reach, 0.99), wrist, delta=0.02)

    def test_a_short_sleeve_keeps_its_length(self):
        result, _ = fitted("top_tshirt", top(arm=0.25))
        self.assertEqual(result.sleeve.stretch if result.sleeve else 1.0, 1.0)

    def test_a_cuff_at_the_elbow_stays_short(self):
        result, _ = fitted("top_tshirt", top(arm=0.45))
        self.assertEqual(result.sleeve.stretch, 1.0)

    def test_a_sleeve_is_centred_on_the_arm(self):
        result, moved = fitted("top_jacket", top(arm=0.6))
        elbow = core.length(core.sub(*[(b.tail, b.head) for b in core.skeleton(MALE.lm) if b.name == "upper_arm_l"][0]))
        span = (fit.UPPER_ARM[0] * elbow, fit.UPPER_ARM[1] * elbow)
        garment = fit.arm_middle(moved, result.sleeve, span)
        skin = fit.arm_middle(MALE.points, result.sleeve, span)
        for axis in (0, 1):
            with self.subTest(axis=axis):
                self.assertAlmostEqual(garment[axis], skin[axis], delta=0.005)

    def test_a_steeper_sleeve_measures_steeper(self):
        low = fitted("top_tshirt", top(sleeve=35.0))[0].sleeve.raw
        high = fitted("top_tshirt", top(sleeve=45.0))[0].sleeve.raw
        self.assertAlmostEqual(high - low, 10.0, delta=2.0)


class TestSleevePoint(unittest.TestCase):
    SLEEVE = fit.Sleeve(0.0, (0.2, 1.3), 10.0, 20.0, 0.0, 10.0, (0.17,), 0.03)

    def cuff(self, side, reach=0.5):
        a = math.radians(10)
        return (0.0, side * (0.2 + reach * math.sin(a)), 1.3 - reach * math.cos(a))

    def angle(self, point, side):
        return math.degrees(math.atan2(side * point[1] - 0.2, 1.3 - point[2]))

    def test_the_torso_does_not_move(self):
        self.assertEqual(fit.sleeve_point((0.05, 0.16, 1.0), self.SLEEVE), (0.05, 0.16, 1.0))

    def test_a_cuff_turns_rigidly(self):
        moved = fit.sleeve_point(self.cuff(1), self.SLEEVE)
        self.assertAlmostEqual(self.angle(moved, 1), 30.0, places=6)
        self.assertAlmostEqual(math.dist(moved[1:], (0.2, 1.3)), 0.5, places=6)

    def test_the_right_sleeve_mirrors(self):
        moved = fit.sleeve_point(self.cuff(-1), self.SLEEVE)
        self.assertAlmostEqual(self.angle(moved, -1), 30.0, places=6)

    def test_the_armpit_turns_partly(self):
        moved = fit.sleeve_point((0.0, 0.185, 1.2), self.SLEEVE)
        turned = fit.sleeve_point(
            (0.0, 0.185, 1.2),
            fit.Sleeve(0.0, (0.2, 1.3), 10.0, 20.0, 0.0, 10.0, (0.0,), 0.03),
        )
        self.assertTrue(0.0 < math.dist(moved, (0.0, 0.185, 1.2)) < math.dist(turned, (0.0, 0.185, 1.2)))

    def test_a_stretch_lengthens_along_the_arm(self):
        sleeve = fit.Sleeve(0.0, (0.2, 1.3), 10.0, 0.0, 0.0, 10.0, (0.17,), 0.03, 1.2)
        moved = fit.sleeve_point(self.cuff(1), sleeve)
        self.assertAlmostEqual(math.dist(moved[1:], (0.2, 1.3)), 0.6, places=6)
        self.assertAlmostEqual(self.angle(moved, 1), 10.0, places=6)


class TestBottoms(unittest.TestCase):
    def test_trousers_reach_the_ankle(self):
        _, moved = fitted("bottom_jeans", bottom(leg=2.0))
        self.assertAlmostEqual(min(p[2] for p in moved), MALE.lm.ankle, places=6)

    def test_shorts_keep_their_length(self):
        scale = fitted("bottom_denim_shorts", bottom(leg=0.3))[0].fit.placements[0].scale
        self.assertEqual(scale[1], scale[2])

    def test_each_leg_goes_on_its_leg(self):
        result, moved = fitted("bottom_jeans", bottom())
        knee = (MALE.lm.hip + MALE.lm.ankle) / 2
        for side in (1, -1):
            with self.subTest(side=side):
                garment = fit.leg_middles(moved, knee, 0.035, MALE.lm.cy)[side]
                skin = fit.leg_middles(MALE.points, knee, 0.035, MALE.lm.cy)[side]
                self.assertAlmostEqual(math.dist(garment, skin), 0.0, delta=0.005)

    def test_the_waist_does_not_move(self):
        result, moved = fitted("bottom_jeans", bottom())
        top = [p for p in moved if p[2] > MALE.lm.crotch]
        plain = fit.apply(result.entry, result.frames, split(bottom())[0])[0]
        self.assertEqual(sorted(top), sorted(p for p in plain if p[2] > MALE.lm.crotch))

    def test_a_skirt_has_no_legs(self):
        self.assertIsNone(fitted("bottom_pleated_skirt", skirt())[0].legs)

    def test_the_waistband_sits_at_the_waist(self):
        _, moved = fitted("bottom_jeans", bottom())
        self.assertAlmostEqual(max(p[2] for p in moved), fit.waist(MALE)[0], places=6)


class TestPairs(unittest.TestCase):
    def test_each_shoe_goes_on_its_foot(self):
        result, moved = fitted("shoes_sneakers", shoe(0.25) + shoe(-0.25))
        self.assertEqual(len(result.fit.placements), 2)
        left = [p for p in moved if p[1] > MALE.lm.cy]
        self.assertAlmostEqual(core.mean([p[1] for p in left]), MALE.lm.cy + MALE.lm.hip_y, delta=0.03)

    def test_a_shoe_holds_the_foot(self):
        _, moved = fitted("shoes_sneakers", shoe(0.25) + shoe(-0.25))
        foot = [p for p in MALE.points if p[2] < MALE.lm.ankle and p[1] > MALE.lm.cy]
        left = [p for p in moved if p[1] > MALE.lm.cy]
        self.assertGreater(fit.span(left, 0), fit.span(foot, 0))

    def test_a_shoe_is_never_squashed(self):
        scale = fitted("shoes_sneakers", shoe(0.25) + shoe(-0.25))[0].fit.placements[0].scale
        for v in scale[1:]:
            self.assertGreaterEqual(v / scale[0], 1 - fit.SHOE_SPREAD - 1e-9)

    def test_a_narrow_waist_still_holds_the_foot(self):
        _, moved = fitted("shoes_sneakers", waisted_shoe(0.25) + waisted_shoe(-0.25))
        lm = MALE.lm
        left = [p for p in moved if p[1] > lm.cy]
        foot = [p for p in MALE.points if p[2] < lm.ankle and p[1] > lm.cy]
        wall = fit.SHOE_WALL * lm.height
        for p in foot:
            beside = [q[1] for q in left if abs(q[0] - p[0]) < 0.01 and abs(q[2] - p[2]) < 0.01]
            if beside:
                with self.subTest(point=p):
                    self.assertLessEqual(min(beside), p[1] - wall + 1e-6)
                    self.assertGreaterEqual(max(beside), p[1] + wall - 1e-6)

    def test_a_shoe_covers_the_toes(self):
        _, moved = fitted("shoes_sneakers", shoe(0.25) + shoe(-0.25))
        lm = MALE.lm
        foot = [p for p in MALE.points if p[2] < lm.ankle and p[1] > lm.cy]
        toes = [p for p in moved if p[1] > lm.cy and p[0] > max(q[0] for q in foot) - 0.05]
        self.assertGreaterEqual(max(p[2] for p in toes), fit.toe_height(foot) + fit.SHOE_WALL * lm.height)

    def test_soles_stand_on_the_floor(self):
        _, moved = fitted("shoes_sneakers", shoe(0.25) + shoe(-0.25))
        self.assertAlmostEqual(min(p[2] for p in moved), MALE.lm.floor, places=6)

    def test_a_single_shoe_is_mirrored(self):
        result, moved = fitted("shoes_sneakers", shoe(0.0))
        self.assertTrue(result.fit.mirror)
        self.assertTrue(any(p[1] > 0.05 for p in moved) and any(p[1] < -0.05 for p in moved))


class TestOnGlove(unittest.TestCase):
    bones = {bone.name: bone for bone in core.skeleton(MALE.lm)}

    def along(self, reach):
        wrist = self.bones["hand_l"].head
        return fit.on_glove(core.lerp(wrist, MALE.lm.tip_l, reach), wrist, MALE.lm.tip_l)

    def test_the_palm_is_covered(self):
        self.assertTrue(self.along(0.3))

    def test_the_wrist_cuff_is_covered(self):
        self.assertTrue(self.along(-0.1))

    def test_fingertips_are_bare(self):
        self.assertFalse(self.along(0.85))

    def test_the_forearm_is_bare(self):
        self.assertFalse(self.along(-0.3))

    def test_a_hand_and_wrist_vertex_counts(self):
        self.assertEqual(fit.hand_side({"hand_r": 0.4, "forearm_r": 0.6}), "r")

    def test_skin_off_the_hands_does_not(self):
        self.assertIsNone(fit.hand_side({"hand_l": 0.3, "hips": 0.7}))


class TestGlassesSize(unittest.TestCase):
    def test_a_frame_spans_most_of_the_head(self):
        self.assertAlmostEqual(fit.glasses_scale((0.5, 0.1), 0.2, 1.75), fit.FRAME_SHARE * 0.2 / 0.5)

    def test_a_tall_frame_keeps_lenses_low(self):
        s = fit.glasses_scale((0.5, 0.3), 0.2, 1.75)
        self.assertAlmostEqual(s, max(fit.LENS_HEIGHT * 1.75 / 0.3, fit.FRAME_FLOOR * 0.2 / 0.5))
        self.assertLess(s, fit.FRAME_SHARE * 0.2 / 0.5)

    def test_lens_height_never_shrinks_it_far(self):
        self.assertAlmostEqual(fit.glasses_scale((0.5, 1.0), 0.2, 1.75), fit.FRAME_FLOOR * 0.2 / 0.5)

    def test_the_head_width_leaves_out_the_ears(self):
        self.assertAlmostEqual(fit.head_width(eared()), fit.head_width(MALE), delta=0.002)

    def test_the_face_plane_leaves_out_the_nose(self):
        nosed = with_box(MALE, (0.13, -0.01, 1.60), (0.2, 0.01, 1.66))
        self.assertEqual(fit.face_plane(nosed, 0.1, 0.02), fit.face_plane(MALE, 0.1, 0.02))

    def test_the_face_plane_meets_the_brows(self):
        browed = with_box(MALE, (0.13, 0.03, 1.64), (0.15, 0.06, 1.65))
        self.assertAlmostEqual(fit.face_plane(browed, 0.1, 0.02), 0.15)

    def test_a_fitted_frame_spans_most_of_the_head(self):
        _, moved = fitted("glasses_rimmed", glasses(), eared())
        front = max(p[0] for p in moved)
        lens = [p[1] for p in moved if p[0] > front - 0.01]
        self.assertAlmostEqual(max(lens) - min(lens), fit.FRAME_SHARE * fit.head_width(eared()), places=3)


def with_box(on, low, high):
    """`on` with a box of skin samples from `low` to `high`."""
    samples = box(low, high)
    return dataclasses.replace(
        on,
        points=on.points + tuple(p for p, _ in samples),
        normals=on.normals + tuple(n for _, n in samples),
    )


def eared(on=MALE):
    """`on` with a box ear on each side of the head, from below the eyes to just over them, behind the face."""
    k = on.lm.height / core.MALE_HEIGHT
    samples = []
    for sign in (1, -1):
        samples += box(
            (-0.06 * k, sign * 0.115 * k - 0.02 * k, 1.57 * k),
            (0.0, sign * 0.115 * k + 0.02 * k, 1.64 * k),
        )
    return dataclasses.replace(
        on,
        points=on.points + tuple(p for p, _ in samples),
        normals=on.normals + tuple(n for _, n in samples),
    )


class TestHairline(unittest.TestCase):
    def setUp(self):
        self.on = eared()
        self.line = fit.hairline(self.on)

    def test_it_runs_over_the_forehead(self):
        eyes, top = self.on.eyes[2], self.on.lm.top
        self.assertAlmostEqual(self.line.at(self.on.eyes[0]), eyes + fit.HAIRLINE * (top - eyes))

    def test_it_runs_over_the_ears(self):
        ears = fit.ears(self.on)
        self.assertGreater(self.line.at(max(p[0] for p in ears)), max(p[2] for p in ears))

    def test_it_drops_to_the_nape_behind(self):
        back = min(p[0] for p in self.on.points if p[2] > self.on.lm.neck_top)
        nape = self.on.lm.neck_top + fit.NAPE * (self.on.eyes[2] - self.on.lm.neck_top)
        self.assertAlmostEqual(self.line.at(back), nape)

    def test_a_buzz_cut_starts_lower(self):
        eyes, top = self.on.eyes[2], self.on.lm.top
        lowered = fit.hairline(self.on, fit.BUZZ_LOWER)
        self.assertAlmostEqual(
            self.line.at(self.on.eyes[0]) - lowered.at(self.on.eyes[0]),
            fit.BUZZ_LOWER * (top - eyes),
        )

    def test_the_drop_starts_behind_the_ears(self):
        self.assertAlmostEqual(self.line.ear_back, -0.06, places=3)


class TestOutline(unittest.TestCase):
    def test_a_block_is_four_corners(self):
        block = {(i, j) for i in range(4) for j in range(3)}
        self.assertEqual(
            sorted(fit.simplified(fit.outline(block), 4)),
            [(0, 0), (0, 3), (4, 0), (4, 3)],
        )

    def test_it_runs_counter_clockwise(self):
        polygon = fit.outline({(i, j) for i in range(4) for j in range(3)})
        area = sum(a[0] * b[1] - b[0] * a[1] for a, b in zip(polygon, polygon[1:] + polygon[:1]))
        self.assertGreater(area, 0)

    def test_holes_are_filled(self):
        ring = {(i, j) for i in range(5) for j in range(5)} - {(2, 2)}
        self.assertEqual(fit.holes(ring), {(2, 2)})
        self.assertEqual(len(fit.simplified(fit.outline(ring), 4)), 4)

    def test_simplifying_keeps_the_notch(self):
        notched = {(i, j) for i in range(6) for j in range(4)} - {(i, j) for i in range(2, 4) for j in range(2, 4)}
        self.assertEqual(len(fit.simplified(fit.outline(notched), 8)), 8)
        self.assertIn((2, 2), fit.simplified(fit.outline(notched), 8))

    def test_two_lenses_are_two_groups(self):
        lenses = {(0, 0), (1, 0), (5, 0), (5, 1)}
        self.assertEqual([len(g) for g in fit.grid_components(lenses)], [2, 2])


class TestBrimFloor(unittest.TestCase):
    def test_a_brim_stays_above_the_hat_line(self):
        lm = MALE.lm
        line = lm.neck_top + core.HAT_LINE * (lm.top - lm.neck_top)
        self.assertAlmostEqual(fit.brim_floor(lm) - line, fit.BRIM_CLEARANCE)
        problems = core.fit_problems("hat_x", "hat", [(lm.cx + 0.2, lm.cy, fit.brim_floor(lm))], lm)
        self.assertFalse([p for p in problems if "eye line" in p])


class TestPatched(unittest.TestCase):
    def test_a_gap_between_hits_is_filled(self):
        self.assertEqual(fit.patched([1.0, None, None, 4.0]), [1.0, 2.0, 3.0, 4.0])

    def test_misses_outside_the_hits_stay(self):
        self.assertEqual(fit.patched([None, 1.0, None, 3.0, None]), [None, 1.0, 2.0, 3.0, None])

    def test_without_hits_nothing_is_filled(self):
        self.assertEqual(fit.patched([None, None]), [None, None])


class TestStray(unittest.TestCase):
    RED = (0.9, 0.1, 0.1)

    def test_a_shade_of_the_crown_is_kept(self):
        self.assertFalse(fit.stray((0.85, 0.12, 0.1), self.RED, False))

    def test_a_far_colour_is_stray(self):
        self.assertTrue(fit.stray((0.2, 0.2, 0.6), self.RED, False))

    def test_grey_is_stray_without_a_panel(self):
        self.assertTrue(fit.stray((0.5, 0.5, 0.5), self.RED, False))

    def test_grey_is_kept_on_a_panelled_hat(self):
        self.assertFalse(fit.stray((0.5, 0.5, 0.5), self.RED, True))

    def test_a_tinted_texel_is_stray_on_a_panel(self):
        self.assertTrue(fit.stray((0.9, 0.6, 0.6), self.RED, True))


class TestPanelFloor(unittest.TestCase):
    def sector(self, angle, low, count=100):
        return [(angle, low + 0.001 * i) for i in range(count)]

    def test_the_cut_is_the_highest_low_edge(self):
        texels = self.sector(0.1, 1.60) + self.sector(0.5, 1.62)
        self.assertAlmostEqual(fit.panel_floor(texels), 1.62)

    def test_a_thin_sector_is_left_out(self):
        texels = self.sector(0.1, 1.60) + self.sector(0.5, 1.62) + self.sector(3.0, 1.70, count=5)
        self.assertAlmostEqual(fit.panel_floor(texels), 1.62)

    def test_without_texels_there_is_no_cut(self):
        self.assertIsNone(fit.panel_floor([]))


class TestTempleReach(unittest.TestCase):
    def test_an_arm_clears_a_wider_temple(self):
        reach = fit.temple_reach((0.1, 0.06), -0.05, [(0.0, 0.08)], 0.002)
        at_temple = 0.06 + (reach - 0.06) * (0.1 / 0.15)
        self.assertAlmostEqual(at_temple, 0.082, places=6)

    def test_a_narrow_head_keeps_the_arm_straight(self):
        self.assertEqual(fit.temple_reach((0.1, 0.06), -0.05, [(0.0, 0.03)], 0.002), 0.06)

    def test_points_beyond_the_ear_are_ignored(self):
        self.assertEqual(fit.temple_reach((0.1, 0.06), -0.05, [(-0.09, 0.2)], 0.002), 0.06)


def line_near(count, spacing, radius):
    def near(i):
        return [
            (j, abs(i - j) * spacing)
            for j in range(max(0, i - 50), min(count, i + 51))
            if abs(i - j) * spacing < radius
        ]

    return near


class TestPush(unittest.TestCase):
    height = 1.75
    radius = fit.PUSH_RADIUS * 1.75

    def moves(self, depths):
        return fit.pushes(depths, line_near(len(depths), 0.01, self.radius), self.height)

    def test_cloth_clear_of_skin_stays(self):
        self.assertEqual(self.moves([0.02] * 10), [0.0] * 10)

    def test_a_vertex_under_skin_clears_it(self):
        moves = self.moves([0.02] * 10 + [-0.01] + [0.02] * 10)
        self.assertAlmostEqual(moves[10], 0.01 + fit.CLEARANCE * self.height)

    def test_the_move_fades_with_distance(self):
        moves = self.moves([0.012] * 10 + [-0.005] + [0.012] * 10)
        self.assertGreater(moves[10], moves[12])
        self.assertGreater(moves[12], 0.0)
        self.assertEqual(moves[0], 0.0)

    def test_a_shell_keeps_its_gap_to_the_lining(self):
        depths = [-0.02, -0.012]
        moves = fit.pushes(depths, lambda i: [(0, abs(i) * 0.008), (1, abs(1 - i) * 0.008)], self.height)
        gap = (depths[1] + moves[1]) - (depths[0] + moves[0])
        self.assertGreater(gap, 0.9 * (depths[1] - depths[0]))

    def test_the_deepest_need_wins(self):
        moves = self.moves([0.02] * 5 + [-0.03, -0.01] + [0.02] * 5)
        self.assertGreater(moves[6], 0.01 + fit.CLEARANCE * self.height)

    def test_a_brim_is_held_before_the_brow(self):
        front = fit.held_front("hat", MALE)
        forehead = max(p[0] for p in MALE.points if abs(p[2] - MALE.eyes[2] - fit.HAT_BAND * 1.75) < 0.01)
        self.assertAlmostEqual(front, forehead, delta=0.01)

    def test_a_top_is_never_held(self):
        self.assertEqual(fit.held_front("top", MALE), math.inf)

    def test_a_deep_poke_is_capped(self):
        self.assertAlmostEqual(self.moves([-1.0])[0], fit.PUSH_LIMIT * self.height)


class TestTrunk(unittest.TestCase):
    def test_arms_beyond_a_gap_are_left_out(self):
        width, _, _ = fit.trunk(MALE.points, 1.0, 0.0175, MALE.lm.cy, 0.035)
        self.assertAlmostEqual(width, 0.34, delta=0.03)


def stretched(on, k):
    """`on` with other proportions: every sample scaled by `k` per axis about the origin, the landmarks measured
    again."""
    points = tuple(tuple(p[i] * k[i] for i in range(3)) for p in on.points)
    normals = tuple(core.unit(tuple(n[i] / k[i] for i in range(3))) for n in on.normals)
    eyes = tuple(on.eyes[i] * k[i] for i in range(3))
    return fit.Body(core.fit_landmarks(list(points)), points, normals, eyes, on.eye_front * k[0], on.eye_top * k[2])


OTHER = stretched(MALE, (1.1, 0.9, 0.96))
FRAMES = {"male": fit.anchors(MALE), "other": fit.anchors(OTHER)}


def carried(point, anchor):
    return fit.to_world(FRAMES["other"][anchor], fit.to_local(FRAMES["male"][anchor], point))


class TestAnchors(unittest.TestCase):
    def assertNear(self, a, b):
        self.assertLess(math.dist(a, b), 1e-9)

    def test_the_eyes_go_to_the_eyes(self):
        width = fit.head_width(OTHER)
        face = fit.face_plane(OTHER, fit.FRAME_SHARE * width / 2, fit.LENS_HEIGHT * OTHER.lm.height / 2)
        self.assertNear(carried(FRAMES["male"]["eyes"].origin, "eyes"), (face, *OTHER.eyes[1:]))

    def test_a_rim_keeps_its_place_by_the_eyes(self):
        big_eyed = dataclasses.replace(OTHER, eye_top=OTHER.eye_top + 0.02)
        male, other = FRAMES["male"]["skull"], fit.anchors(big_eyed)["skull"]
        rim = (*male.origin[:2], MALE.eye_top + 0.25 * (MALE.lm.top - MALE.eye_top))
        carried_rim = fit.to_world(other, fit.to_local(male, rim))[2]
        self.assertAlmostEqual(carried_rim, big_eyed.eye_top + 0.25 * (big_eyed.lm.top - big_eyed.eye_top), places=9)

    def test_ears_over_the_eyes_leave_the_skull(self):
        k = MALE.lm.height / core.MALE_HEIGHT
        high = with_box(MALE, (-0.06 * k, -0.17 * k, 1.62 * k), (0.0, 0.17 * k, 1.665 * k))
        self.assertEqual(fit.anchors(high)["skull"].size, FRAMES["male"]["skull"].size)

    def test_glasses_sit_on_the_brows(self):
        browed = with_box(MALE, (0.13, 0.03, 1.62), (0.15, 0.06, 1.64))
        self.assertAlmostEqual(fit.anchors(browed)["eyes"].origin[0], 0.15)

    def test_the_skull_top_goes_to_the_top(self):
        skull = FRAMES["male"]["skull"]
        self.assertAlmostEqual(
            carried((*skull.origin[:2], MALE.lm.top), "skull")[2],
            OTHER.lm.top,
            places=9,
        )

    def test_a_heel_goes_to_the_heel(self):
        for sign, name in fit.SIDE_ANCHOR.items():
            with self.subTest(anchor=name):
                foot = [p for p in OTHER.points if p[2] < OTHER.lm.ankle and (p[1] > OTHER.lm.cy) == (sign > 0)]
                heel = carried(FRAMES["male"][name].origin, name)
                self.assertAlmostEqual(heel[0], min(p[0] for p in foot), places=9)
                self.assertAlmostEqual(heel[2], OTHER.lm.floor, places=9)

    def test_glasses_keep_their_shape(self):
        result, _ = fitted("glasses_rimmed", glasses())
        points = split(glasses())[0]
        spans = [core.sub(*reversed(core.bounds(fit.apply(result.entry, FRAMES[b], points)[0]))) for b in FRAMES]
        self.assertAlmostEqual(spans[1][1] / spans[1][2], spans[0][1] / spans[0][2], places=9)

    def test_the_eyes_sit_on_the_face(self):
        frame = FRAMES["male"]["eyes"]
        width = fit.head_width(MALE)
        face = fit.face_plane(MALE, fit.FRAME_SHARE * width / 2, fit.LENS_HEIGHT * MALE.lm.height / 2)
        self.assertEqual(frame.origin, (face, *MALE.eyes[1:]))

    def test_a_right_foot_mirrors_the_left(self):
        self.assertEqual(FRAMES["male"]["foot_r"].axes[1], (0.0, -1.0, 0.0))


def turned_scale(scale, degrees):
    """The linear map of a placement: `scale` per axis after a turn of `degrees` about Z."""
    turn = fit.rotation((0.0, 0.0, degrees))
    return fit.matmul(
        tuple(tuple(scale[i] if i == j else 0.0 for j in range(3)) for i in range(3)),
        turn,
    )


class TestParts(unittest.TestCase):
    def assertSameMap(self, a, b):
        for row_a, row_b in zip(a, b, strict=True):
            for x, y in zip(row_a, row_b, strict=True):
                self.assertAlmostEqual(x, y, places=12)

    def test_a_placement_survives_its_parts(self):
        frames = FRAMES["male"]
        cases = (
            ("skull", turned_scale((0.4, 0.3, 0.3), 90.0)),
            ("foot_r", turned_scale((0.2, -0.25, 0.2), 0.0)),
            ("eyes", turned_scale((0.5, 0.5, 0.5), 180.0)),
        )
        for anchor, linear in cases:
            with self.subTest(anchor=anchor):
                part = fit.to_part(linear, (0.1, -0.2, 1.3), anchor, frames[anchor])
                back, offset = fit.part_matrix(part, frames[anchor])
                self.assertSameMap(back, linear)
                self.assertLess(math.dist(offset, (0.1, -0.2, 1.3)), 1e-12)

    def test_a_shear_has_no_part(self):
        with self.assertRaises(ValueError):
            fit.to_part(
                turned_scale((0.5, 0.2, 0.3), 30.0),
                (0.0, 0.0, 0.0),
                "skull",
                FRAMES["male"]["skull"],
            )

    def test_an_entry_survives_its_json(self):
        result, _ = fitted("shoes_sneakers", shoe(0.25) + shoe(-0.25))
        entry = dataclasses.replace(result.entry, steps=({"step": "dome", "brim": True},))
        self.assertEqual(fit.entry_of(fit.entry_json(entry)), entry)


class TestApply(unittest.TestCase):
    def setUp(self):
        self.result, _ = fitted("glasses_rimmed", glasses())
        self.points = split(glasses())[0]

    def test_the_same_input_gives_the_same(self):
        frames = fit.anchors(OTHER)
        self.assertEqual(
            fit.apply(self.result.entry, frames, self.points),
            fit.apply(self.result.entry, frames, self.points),
        )

    def test_a_body_counts_only_by_anchors(self):
        here = fit.apply(self.result.entry, FRAMES["male"], self.points)[0]
        there = fit.apply(self.result.entry, FRAMES["other"], self.points)[0]
        for a, b in zip(here, there, strict=True):
            self.assertLess(math.dist(carried(a, "eyes"), b), 1e-9)

    def test_a_mirrored_copy_is_marked(self):
        result, _ = fitted("shoes_sneakers", shoe(0.0))
        frames = FRAMES["male"]
        self.assertEqual([fit.mirrors(c, frames) for c in fit.copies(result.entry)], [False, True])

    def test_a_hand_written_beard_lands_under_the_eyes(self):
        part = {"anchor": "skull", "rotation": [0.0, 0.0, 0.0], "scale": [0.3, 0.6, 0.6], "offset": [0.4, 0.0, -1.0]}
        entry = fit.entry_of({"raw": "abc", "facing": "+X", "parts": [part], "steps": []})
        raw = split(box((-0.5, -0.5, -0.5), (0.5, 0.5, 0.5)))[0]
        for name, on in (("male", MALE), ("other", OTHER)):
            with self.subTest(body=name):
                moved = fit.apply(entry, FRAMES[name], raw)[0]
                self.assertEqual(core.fit_problems("beard_short", "beard", moved, on.lm), [])
                self.assertLess(max(p[2] for p in moved), on.eye_top)


class TestNudge(unittest.TestCase):
    def setUp(self):
        self.result, _ = fitted("glasses_rimmed", glasses())
        self.points = split(glasses())[0]
        self.reference = FRAMES["male"]
        self.pieces = {
            "glasses_rimmed": fit.entry_json(self.result.entry),
            "hat_x": {"raw": "abc", "steps": []},
        }

    def top(self, pieces, body):
        entry = fit.entry_of(pieces["glasses_rimmed"])
        return max(p[2] for p in fit.apply(entry, FRAMES[body], self.points)[0])

    def test_up_raises_by_millimetres(self):
        moved = fit.nudge_saved(self.pieces, "glasses_rimmed", self.reference, up=5.0)
        self.assertAlmostEqual(self.top(moved, "male") - self.top(self.pieces, "male"), 0.005, places=9)

    def test_on_another_body_it_scales(self):
        moved = fit.nudge_saved(self.pieces, "glasses_rimmed", self.reference, up=5.0)
        ratio = FRAMES["other"]["eyes"].size[2] / self.reference["eyes"].size[2]
        self.assertAlmostEqual(
            self.top(moved, "other") - self.top(self.pieces, "other"),
            0.005 * ratio,
            places=9,
        )

    def test_other_entries_stay(self):
        moved = fit.nudge_saved(self.pieces, "glasses_rimmed", self.reference, up=5.0)
        self.assertEqual(moved["hat_x"], self.pieces["hat_x"])

    def test_a_built_piece_is_refused(self):
        with self.assertRaises(ValueError):
            fit.nudge_saved(
                {"gloves_x": {"raw": "abc", "built": True}},
                "gloves_x",
                self.reference,
                up=1.0,
            )


class TestRefusals(unittest.TestCase):
    PIECES = {
        "hair_x": {
            "raw": "abc",
            "facing": "+X",
            "parts": [],
            "steps": [{"step": "scalp"}],
        }
    }

    def test_a_missing_entry_is_refused(self):
        with self.assertRaisesRegex(ValueError, "propose"):
            fit.saved(self.PIECES, "hair_y", "abc")

    def test_a_changed_raw_is_refused(self):
        with self.assertRaisesRegex(ValueError, "raw model changed"):
            fit.saved(self.PIECES, "hair_x", "def")

    def test_a_saved_entry_is_kept(self):
        with self.assertRaisesRegex(ValueError, "--replace"):
            fit.proposed(self.PIECES, "hair_x", fit.Entry("def"), False)

    def test_a_replace_keeps_the_steps(self):
        pieces = fit.proposed(self.PIECES, "hair_x", fit.Entry("def"), True)
        self.assertEqual(
            (pieces["hair_x"]["raw"], pieces["hair_x"]["steps"]),
            ("def", [{"step": "scalp"}]),
        )


class TestWrists(unittest.TestCase):
    def past(self, point):
        return [core.dot(core.sub(point, joint), along) > 0 for joint, along in fit.wrists(MALE.lm)]

    def test_a_hand_tip_lies_past_its_own_wrist_only(self):
        bones = {bone.name: bone for bone in core.skeleton(MALE.lm)}
        self.assertEqual(self.past(bones["hand_l"].tail), [True, False])
        self.assertEqual(self.past(bones["hand_r"].tail), [False, True])

    def test_an_elbow_and_the_chest_lie_before_both(self):
        bones = {bone.name: bone for bone in core.skeleton(MALE.lm)}
        for point in (bones["forearm_l"].head, bones["forearm_r"].head, bones["chest"].head):
            self.assertEqual(self.past(point), [False, False])


class TestOnArm(unittest.TestCase):
    def test_the_arms_are_arms(self):
        bones = {bone.name: bone for bone in core.skeleton(MALE.lm)}
        for name in ("forearm_l", "forearm_r", "hand_l", "hand_r"):
            self.assertTrue(fit.on_arm(bones[name].tail, MALE.lm), name)

    def test_the_trunk_and_wide_hips_are_not(self):
        lm = MALE.lm
        for side in (1, -1):
            hip = (lm.cx, lm.cy + side * 1.3 * lm.shoulder_y, lm.hip)
            self.assertFalse(fit.on_arm(hip, lm))
        self.assertFalse(fit.on_arm((lm.cx, lm.cy, lm.shoulder), lm))


class TestLoweredHem(unittest.TestCase):
    def setUp(self):
        lm = MALE.lm
        self.lm, self.waist, self.low = lm, (lm.hip + lm.shoulder) / 2, lm.hip

    def lowered(self, z, y=None):
        return fit.lowered_hem((self.lm.cx, self.lm.cy if y is None else y, z), self.low, 0.04, self.lm)

    def test_the_hem_comes_down_by_the_drop(self):
        self.assertAlmostEqual(self.lowered(self.low)[2], self.low - 0.04)

    def test_halfway_up_to_the_waist_it_is_half(self):
        z = (self.low + self.waist) / 2
        self.assertAlmostEqual(self.lowered(z)[2], z - 0.02)

    def test_the_chest_stays(self):
        self.assertEqual(self.lowered(self.waist + 0.05)[2], self.waist + 0.05)

    def test_a_cuff_beside_the_hips_stays(self):
        bones = {bone.name: bone for bone in core.skeleton(self.lm)}
        wrist = bones["forearm_l"].tail
        self.assertEqual(fit.lowered_hem(wrist, self.low, 0.04, self.lm), wrist)

    def test_only_the_height_changes(self):
        self.assertEqual(self.lowered(self.low)[:2], (self.lm.cx, self.lm.cy))


class TestOnBelly(unittest.TestCase):
    AHEAD, BEHIND = (1.0, 0.0, 0.0), (-1.0, 0.0, 0.0)

    def test_the_front_of_the_waist_is_belly(self):
        lm = MALE.lm
        self.assertTrue(fit.on_belly((lm.cx, lm.cy, lm.hip + 0.02 * lm.height), self.AHEAD, lm))

    def test_the_back_of_the_waist_is_not(self):
        lm = MALE.lm
        self.assertFalse(fit.on_belly((lm.cx, lm.cy, lm.hip + 0.02 * lm.height), self.BEHIND, lm))

    def test_the_chest_is_not(self):
        lm = MALE.lm
        self.assertFalse(fit.on_belly((lm.cx, lm.cy, lm.shoulder - 0.02 * lm.height), self.AHEAD, lm))


if __name__ == "__main__":
    unittest.main()
