import dataclasses
import json
import math
import os
import struct
import unittest

import intake_core as core

HERE = os.path.dirname(os.path.abspath(__file__))
with open(os.path.join(HERE, "budgets.json")) as file:
    BUDGETS = json.load(file)


def sphere(centre, radius, steps=14):
    return [
        (
            centre[0] + radius * math.sin(a) * math.cos(b),
            centre[1] + radius * math.sin(a) * math.sin(b),
            centre[2] + radius * math.cos(a),
        )
        for a in [math.pi * i / steps for i in range(steps + 1)]
        for b in [2 * math.pi * j / (2 * steps) for j in range(2 * steps)]
    ]


def tube(start, end, radius, rings=14, around=12):
    axis = core.sub(end, start)
    side = core.unit((axis[1], -axis[0], 0.0)) if abs(axis[2]) < 0.99 * core.length(axis) else (1.0, 0.0, 0.0)
    up = core.unit((axis[1] * side[2] - axis[2] * side[1], axis[2] * side[0] - axis[0] * side[2], axis[0] * side[1] - axis[1] * side[0]))
    points = []
    for i in range(rings + 1):
        centre = core.lerp(start, end, i / rings)
        for j in range(around):
            a = 2 * math.pi * j / around
            points.append(core.add(centre, core.add(core.mul(side, radius * math.cos(a)), core.mul(up, radius * math.sin(a)))))
    return points


def block(low, high, steps=8):
    grid = [i / steps for i in range(steps + 1)]
    points = []
    for u in grid:
        for v in grid:
            for fixed in (0, 1):
                points += [
                    (low[0] + fixed * (high[0] - low[0]), low[1] + u * (high[1] - low[1]), low[2] + v * (high[2] - low[2])),
                    (low[0] + u * (high[0] - low[0]), low[1] + fixed * (high[1] - low[1]), low[2] + v * (high[2] - low[2])),
                    (low[0] + u * (high[0] - low[0]), low[1] + v * (high[1] - low[1]), low[2] + fixed * (high[2] - low[2])),
                ]
    return points


def mannequin(height=1.75, facing=1.0):
    k = height / 1.75
    pts = []
    for y in (0.1, -0.1):
        pts += block((-0.08, y - 0.05, 0.0), (0.18, y + 0.05, 0.07))
        pts += tube((0.0, y, 0.07), (0.0, y, 0.46), 0.055)
        pts += tube((0.0, y, 0.46), (0.0, y, 0.82), 0.07)
    pts += block((-0.11, -0.17, 0.80), (0.11, 0.17, 1.38))
    pts += tube((0.0, 0.0, 1.38), (0.0, 0.0, 1.44), 0.05, rings=4)
    pts += sphere((0.0, 0.0, 1.585), 0.165)
    for sign in (1, -1):
        shoulder = (0.0, sign * 0.19, 1.33)
        direction = (0.0, sign * math.sin(math.radians(35)), -math.cos(math.radians(35)))
        pts += tube(shoulder, core.add(shoulder, core.mul(direction, 0.5)), 0.045)
        pts += sphere(core.add(shoulder, core.mul(direction, 0.56)), 0.07, steps=8)
    return [(p[0] * k * facing, p[1] * k, p[2] * k) for p in pts]


def chinned():
    """The mannequin with a chin that dips below the widest part of the jaw, in front of the neck."""
    return mannequin() + sphere((0.13, 0.0, 1.445), 0.025, steps=6)


def moved(points, offset):
    return [core.add(p, offset) for p in points]


def tripo_shell(height, x, y, z):
    """A shell box measured in Tripo's raw frame (height 1, z -0.5..0.5), stood on the floor at `height`."""
    return ((x[0] * height, y[0] * height, (z[0] + 0.5) * height), (x[1] * height, y[1] * height, (z[1] + 0.5) * height))


def tripo_shells(height, **boxes):
    return {name: tripo_shell(height, *box) for name, box in boxes.items()}


FEMALE_SHELLS = tripo_shells(
    core.FEMALE_HEIGHT,
    body=((-0.094, 0.094), (-0.242, 0.242), (-0.5, 0.5)),
    eye_l=((0.061, 0.076), (0.023, 0.046), (0.374, 0.414)),
    eye_r=((0.061, 0.076), (-0.046, -0.023), (0.374, 0.414)),
    brow_l=((0.057, 0.077), (0.021, 0.056), (0.419, 0.427)),
    brow_r=((0.057, 0.077), (-0.056, -0.021), (0.419, 0.427)),
    mouth=((0.073, 0.077), (-0.015, 0.015), (0.342, 0.347)),
)
MALE_SHELLS = tripo_shells(
    core.MALE_HEIGHT,
    body=((-0.102, 0.086), (-0.277, 0.277), (-0.5, 0.5)),
    eye_l=((0.073, 0.081), (0.021, 0.035), (0.391, 0.406)),
    eye_r=((0.073, 0.081), (-0.035, -0.021), (0.391, 0.406)),
    brow_l=((0.059, 0.088), (0.010, 0.048), (0.411, 0.418)),
    brow_r=((0.059, 0.088), (-0.048, -0.010), (0.411, 0.418)),
    nose=((0.080, 0.102), (-0.009, 0.009), (0.368, 0.406)),
    ear_l=((-0.037, -0.002), (0.057, 0.081), (0.371, 0.419)),
    ear_r=((-0.037, -0.002), (-0.081, -0.057), (0.371, 0.419)),
)


class TestNaming(unittest.TestCase):
    def test_every_queue_name_has_a_kind(self):
        for kind, names in core.QUEUE.items():
            for name in names:
                self.assertEqual(core.kind_of(name), kind)

    def test_the_cab_is_refused_with_a_pointer(self):
        with self.assertRaisesRegex(ValueError, r"\[\[Cab Customisation\]\]"):
            core.kind_of("cabbie")

    def test_an_unknown_name_is_refused(self):
        with self.assertRaisesRegex(ValueError, "not in the Tripo Queue"):
            core.kind_of("hair_mohawk")

    def test_the_female_body_is_shorter(self):
        self.assertEqual(core.body_height("body_base_male"), 1.75)
        self.assertEqual(core.body_height("body_base_female"), 1.68)
        self.assertEqual(core.body_height("ped_casual_woman"), 1.68)


class TestBudgets(unittest.TestCase):
    def test_animals_take_the_animal_family_budget(self):
        self.assertEqual(core.family_for_kind(BUDGETS, "animal")[1]["trisPerRoot"], 2600)

    def test_a_full_figure_fits_the_hero_tier(self):
        pieces = ("body", "hair", "beard", "hat", "glasses", "top", "bottom", "shoes")
        total = sum(core.family_for_kind(BUDGETS, kind)[1]["trisPerRoot"] for kind in pieces)
        self.assertLessEqual(total, 6200)


class TestFaceParts(unittest.TestCase):
    def test_all_five_parts_pass(self):
        self.assertIsNone(core.face_parts_problem("body_a", set(core.FACE_PARTS)))

    def test_no_parts_pass(self):
        self.assertIsNone(core.face_parts_problem("body_a", set()))

    def test_some_parts_name_what_is_there(self):
        problem = core.face_parts_problem("body_a", {"mouth", "eye_l"})
        self.assertEqual(problem, "body_a has eye_l, mouth; needs all of eye_l, eye_r, brow_l, brow_r, mouth or none")

    def test_parts_within_the_budget_pass(self):
        self.assertIsNone(core.face_budget_problem("body_a", 199, 200))

    def test_parts_filling_the_budget_fail(self):
        self.assertIn("200 tris", core.face_budget_problem("body_a", 200, 200))


class TestFaceShells(unittest.TestCase):
    def found(self, shells, height):
        names = list(shells)
        indices = core.face_shells(list(shells.values()), core.fit_landmarks(mannequin(height)))
        return {part: names[index] for part, index in indices.items()}

    def test_the_female_layout_gives_all_five(self):
        self.assertEqual(self.found(FEMALE_SHELLS, core.FEMALE_HEIGHT), {part: part for part in core.FACE_PARTS})

    def test_the_male_layout_has_no_mouth(self):
        found = self.found(MALE_SHELLS, core.MALE_HEIGHT)
        self.assertEqual(found, {part: part for part in ("eye_l", "eye_r", "brow_l", "brow_r")})

    def test_left_is_the_plus_y_side(self):
        shells = list(FEMALE_SHELLS.values())
        found = core.face_shells(shells, core.fit_landmarks(mannequin(core.FEMALE_HEIGHT)))
        for part in ("eye", "brow"):
            self.assertGreater(shells[found[f"{part}_l"]][0][1], 0)
            self.assertLess(shells[found[f"{part}_r"]][1][1], 0)

    def test_the_order_of_the_shells_does_not_matter(self):
        backwards = dict(reversed(FEMALE_SHELLS.items()))
        self.assertEqual(self.found(backwards, core.FEMALE_HEIGHT), {part: part for part in core.FACE_PARTS})

    def test_no_shells_give_no_parts(self):
        self.assertEqual(core.face_shells([], core.fit_landmarks(mannequin())), {})

    def test_a_body_alone_gives_no_parts(self):
        self.assertEqual(self.found({"body": MALE_SHELLS["body"]}, core.MALE_HEIGHT), {})

    def test_a_stray_shell_stays_with_the_body(self):
        stray = tripo_shell(core.FEMALE_HEIGHT, (0.070, 0.076), (0.050, 0.058), (0.350, 0.358))
        found = self.found({**FEMALE_SHELLS, "stray": stray}, core.FEMALE_HEIGHT)
        self.assertEqual(found, {part: part for part in core.FACE_PARTS})

    def test_a_pair_on_the_chest_is_not_a_face(self):
        buttons = tripo_shells(
            core.MALE_HEIGHT,
            button_l=((0.07, 0.08), (0.02, 0.04), (0.20, 0.22)),
            button_r=((0.07, 0.08), (-0.04, -0.02), (0.20, 0.22)),
        )
        self.assertEqual(self.found({"body": MALE_SHELLS["body"], **buttons}, core.MALE_HEIGHT), {})

    def test_the_layout_follows_a_moved_body(self):
        offset = (3.0, -2.0, 0.5)
        shells = [(core.add(lows, offset), core.add(highs, offset)) for lows, highs in FEMALE_SHELLS.values()]
        found = core.face_shells(shells, core.fit_landmarks(moved(mannequin(core.FEMALE_HEIGHT), offset)))
        self.assertEqual({part: list(FEMALE_SHELLS)[index] for part, index in found.items()}, {part: part for part in core.FACE_PARTS})


class TestAtlas(unittest.TestCase):
    def test_every_asset_has_a_slot_inside_the_atlas(self):
        for atlas in ("character_kit", "animals"):
            for slot in core.atlas_slots(atlas).values():
                self.assertGreaterEqual(slot.x, 0)
                self.assertLessEqual(slot.x + slot.size, core.ATLAS_SIZE)
                self.assertLessEqual(slot.y + slot.size, core.ATLAS_SIZE)

    def test_slots_do_not_overlap(self):
        slots = list(core.atlas_slots("character_kit").values())
        for i, a in enumerate(slots):
            for b in slots[i + 1 :]:
                apart = a.x + a.size <= b.x or b.x + b.size <= a.x or a.y + a.size <= b.y or b.y + b.size <= a.y
                self.assertTrue(apart, (a, b))

    def test_a_slot_does_not_move_between_calls(self):
        self.assertEqual(core.slot_for("hair_neat"), core.slot_for("hair_neat"))

    def test_a_body_gets_the_bigger_cell(self):
        self.assertGreater(core.slot_for("body_base_male").size, core.slot_for("hair_neat").size)


class TestSleeveShare(unittest.TestCase):
    ARMS = [((0.0, 0.2, 1.4), (0.0, 0.4, 1.2), (0.0, 0.55, 1.05)), ((0.0, -0.2, 1.4), (0.0, -0.4, 1.2), (0.0, -0.55, 1.05))]

    def sleeve(self, y, z, depth=0.0):
        return core.sleeve_share((depth, y, z), self.ARMS, 0.01)

    def test_the_upper_arm_is_sleeve_on_both_sides(self):
        self.assertEqual(self.sleeve(0.32, 1.3), 1.0)
        self.assertEqual(self.sleeve(-0.32, 1.3), 1.0)

    def test_the_chest_and_the_shoulder_inside_the_seam_are_not(self):
        self.assertEqual(self.sleeve(0.0, 1.3), 0.0)
        self.assertEqual(self.sleeve(0.12, 1.45), 0.0)

    def test_the_flank_under_the_arm_is_not(self):
        self.assertEqual(self.sleeve(0.22, 1.0), 0.0)

    def test_the_sleeve_ends_at_the_cuff(self):
        self.assertEqual(self.sleeve(0.5, 1.1), 1.0)
        self.assertEqual(self.sleeve(0.6, 1.0), 0.0)

    def test_the_seam_blends_over_the_soft_band(self):
        self.assertAlmostEqual(self.sleeve(0.2, 1.4), 0.5)

    def test_the_front_and_the_back_of_a_point_agree(self):
        self.assertEqual(self.sleeve(0.32, 1.3, depth=0.2), self.sleeve(0.32, 1.3, depth=-0.2))


class TestLandmarks(unittest.TestCase):
    def test_the_figure_is_fitted_on_its_proportions(self):
        lm = core.fit_landmarks(mannequin())
        self.assertAlmostEqual(lm.crotch, 0.80, delta=0.04)
        self.assertAlmostEqual(lm.neck_bottom, 1.38, delta=0.04)
        self.assertAlmostEqual(lm.shoulder, 1.33, delta=0.05)
        self.assertAlmostEqual(lm.hip_y, 0.10, delta=0.02)
        self.assertGreater(lm.tip_l[1], 0.45)
        self.assertLess(lm.tip_r[1], -0.45)
        self.assertGreater(lm.toe_x, 0.15)

    def test_landmarks_follow_a_scaled_figure(self):
        small, big = core.fit_landmarks(mannequin(1.68)), core.fit_landmarks(mannequin(2.45))
        self.assertAlmostEqual(big.crotch / small.crotch, 2.45 / 1.68, delta=0.06)
        self.assertAlmostEqual(big.neck_bottom / small.neck_bottom, 2.45 / 1.68, delta=0.06)

    def test_landmarks_follow_a_moved_figure(self):
        base, shifted = core.fit_landmarks(mannequin()), core.fit_landmarks(moved(mannequin(), (3.0, -2.0, 5.0)))
        self.assertAlmostEqual(shifted.crotch - shifted.floor, base.crotch - base.floor, delta=0.03)
        self.assertAlmostEqual(shifted.cx - 3.0, base.cx, delta=0.01)
        self.assertAlmostEqual(shifted.cy + 2.0, base.cy, delta=0.01)

    def test_the_neck_ends_under_a_chin_that_dips_beside_it(self):
        lm = core.fit_landmarks(chinned())
        self.assertLess(lm.neck_top, 1.425)
        self.assertGreater(lm.neck_top, lm.neck_bottom)

    def test_an_empty_point_set_is_refused(self):
        with self.assertRaises(ValueError):
            core.fit_landmarks([])

    def test_without_a_neck_the_fallback_still_fits(self):
        lm = core.fit_landmarks(block((-0.1, -0.1, 0.0), (0.1, 0.1, 1.75)))
        self.assertTrue(lm.floor < lm.neck_bottom < lm.top)


class TestSkeleton(unittest.TestCase):
    bones = core.skeleton(core.fit_landmarks(mannequin()))

    def test_there_are_eighteen_named_bones(self):
        self.assertEqual(sorted(b.name for b in self.bones), sorted(core.BONE_NAMES))
        self.assertEqual(len(self.bones), 18)

    def test_every_bone_but_root_has_a_parent_in_the_set(self):
        names = {b.name for b in self.bones}
        for bone in self.bones:
            self.assertTrue(bone.parent is None or bone.parent in names)
        self.assertEqual([b.name for b in self.bones if b.parent is None], ["root"])

    def test_left_limbs_are_on_the_left(self):
        by = {b.name: b for b in self.bones}
        self.assertGreater(by["thigh_l"].head[1], by["thigh_r"].head[1])
        self.assertGreater(by["hand_l"].tail[1], by["hand_r"].tail[1])

    def test_the_chain_runs_up_the_body(self):
        by = {b.name: b for b in self.bones}
        heights = [by[n].head[2] for n in ("hips", "spine", "chest", "neck", "head")]
        self.assertEqual(heights, sorted(heights))
        self.assertAlmostEqual(by["head"].tail[2], 1.75, delta=0.01)


class TestWeights(unittest.TestCase):
    lm = core.fit_landmarks(mannequin())
    bones = core.skeleton(lm)
    by = {b.name: b for b in bones}

    def weights(self, point):
        return core.segment_weights(point, self.bones, self.lm.height)

    def test_weights_sum_to_one_everywhere(self):
        for point in mannequin()[::40]:
            self.assertAlmostEqual(sum(self.weights(point).values()), 1.0)

    def test_mid_thigh_is_rigid_to_the_thigh(self):
        mid = core.lerp(self.by["thigh_l"].head, self.by["thigh_l"].tail, 0.5)
        self.assertEqual(self.weights(mid), {"thigh_l": 1.0})

    def test_the_knee_blends_thigh_and_shin(self):
        knee = self.by["shin_l"].head
        weights = self.weights(core.add(knee, (0.0, 0.03, 0.0)))
        self.assertEqual(set(weights), {"thigh_l", "shin_l"})
        self.assertAlmostEqual(weights["thigh_l"], 0.5, delta=0.1)

    def test_the_elbow_blends_both_arm_bones(self):
        weights = self.weights(self.by["forearm_r"].head)
        self.assertEqual(set(weights), {"upper_arm_r", "forearm_r"})

    def test_the_hip_does_not_blend(self):
        weights = self.weights(core.add(self.by["thigh_l"].head, (0.0, 0.0, -0.05)))
        self.assertEqual(len(weights), 1)

    def test_the_crown_follows_the_head(self):
        self.assertEqual(self.weights((0.0, 0.0, 1.74)), {"head": 1.0})

    def test_hair_hanging_beside_the_arm_stays_off_the_arm(self):
        arm = self.by["upper_arm_l"]
        lock = core.add(core.lerp(arm.head, arm.tail, 0.3), (-0.2, 0.02, 0.0))
        self.assertTrue(core.on_limb_side(lock, arm, core.DOWN))
        self.assertTrue(set(self.weights(lock)) <= set(core.TORSO))

    def test_the_palm_of_an_arm_hanging_close_follows_the_hand(self):
        lm = dataclasses.replace(self.lm, shoulder_y=0.2, tip_l=(0.0, 0.33, 0.75), tip_r=(0.0, -0.33, 0.75))
        by = {b.name: b for b in core.skeleton(lm)}
        palm = core.add(core.lerp(by["hand_l"].head, by["hand_l"].tail, 0.5), (0.05, -0.07, 0.0))
        self.assertFalse(core.on_limb_side(palm, by["upper_arm_l"], core.DOWN))
        self.assertEqual(core.segment_weights(palm, list(by.values()), lm.height), {"hand_l": 1.0})

    def test_the_hip_beside_a_hanging_hand_stays_off_the_arm(self):
        lm = dataclasses.replace(self.lm, shoulder_y=0.2, tip_l=(0.0, 0.33, 0.75), tip_r=(0.0, -0.33, 0.75))
        weights = core.segment_weights((0.0, 0.17, 0.8), core.skeleton(lm), lm.height)
        self.assertFalse(any(name.endswith("_l") and name.split("_")[0] in ("hand", "forearm", "upper") for name in weights))

    def test_shorts_beside_a_hanging_hand_stay_on_the_torso(self):
        lm = dataclasses.replace(self.lm, shoulder_y=0.2, tip_l=(0.0, 0.33, 0.75), tip_r=(0.0, -0.33, 0.75))
        weights = core.segment_weights((0.0, 0.2, lm.hip + 0.03), core.skeleton(lm), lm.height)
        self.assertTrue(set(weights) <= set(core.TORSO), weights)

    def test_a_loose_sleeve_follows_the_arm(self):
        arm = self.by["forearm_l"]
        cuff = core.add(core.lerp(arm.head, arm.tail, 0.5), (-0.09, 0.0, 0.0))
        self.assertEqual(self.weights(cuff), {"forearm_l": 1.0})

    def test_the_chin_of_a_big_head_follows_the_head(self):
        self.assertEqual(self.weights((0.15, 0.0, self.lm.neck_top + 0.03)), {"head": 1.0})

    def test_a_chin_dipping_beside_the_neck_follows_the_head(self):
        lm = core.fit_landmarks(chinned())
        chin = (0.13, 0.0, 1.43)
        self.assertEqual(core.segment_weights(chin, core.skeleton(lm), lm.height), {"head": 1.0})

    def test_everything_above_the_neck_is_the_head(self):
        for point in mannequin():
            if point[2] > self.lm.neck_top:
                self.assertEqual(self.weights(point), {"head": 1.0}, point)

    def test_the_neck_still_blends_below_the_head(self):
        weights = self.weights((0.03, 0.0, self.lm.neck_top - 0.01))
        self.assertEqual(len(weights), 2)
        self.assertIn("neck", weights)

    def test_the_collar_below_the_neck_still_follows_the_chest(self):
        self.assertEqual(self.weights((0.10, 0.0, self.lm.neck_bottom - 0.08)), {"chest": 1.0})

    def test_the_back_of_an_arm_beside_a_wide_torso_follows_the_arm(self):
        for bone in ("upper_arm_l", "forearm_r"):
            middle = core.lerp(self.by[bone].head, self.by[bone].tail, 0.5)
            self.assertEqual(self.weights(core.add(middle, (-0.07, 0.0, 0.0))), {bone: 1.0})

    def test_the_shoulder_cap_follows_the_arm(self):
        cap = core.add(self.by["upper_arm_l"].head, (0.0, 0.04, 0.03))
        self.assertEqual(self.weights(cap), {"upper_arm_l": 1.0})

    def test_a_wide_flank_under_the_armpit_stays_on_the_torso(self):
        shoulder = self.by["upper_arm_l"].head
        flank = (0.0, shoulder[1] + 0.03, shoulder[2] - 0.30)
        self.assertLessEqual(set(self.weights(flank)), {"chest", "spine"})

    def test_a_thigh_under_wide_hips_follows_the_leg(self):
        hip = self.by["thigh_l"].head
        self.assertEqual(self.weights((hip[0] - 0.13, hip[1] + 0.12, hip[2] - 0.03)), {"thigh_l": 1.0})
        self.assertEqual(self.weights((hip[0] - 0.13, -hip[1] - 0.12, hip[2] - 0.03)), {"thigh_r": 1.0})

    def test_the_waist_above_the_hip_joint_stays_on_the_torso(self):
        hip = self.by["thigh_l"].head
        self.assertLessEqual(set(self.weights((hip[0], hip[1] + 0.08, hip[2] + 0.04))), {"hips", "spine"})

    def test_a_hand_beside_the_hip_is_not_a_leg(self):
        hand = self.by["hand_l"]
        inner = core.add(core.lerp(hand.head, hand.tail, 0.5), (0.0, -0.05, 0.0))
        self.assertEqual(self.weights(inner), {"hand_l": 1.0})

    def test_every_weight_stays_inside_one_chain(self):
        chains = [set(core.TORSO), *(set(chain) for chain, _ in core.LIMBS)]
        for point in mannequin()[::7]:
            self.assertTrue(any(set(self.weights(point)) <= chain for chain in chains), point)

    def test_a_hand_follows_its_own_side(self):
        self.assertEqual(self.weights(self.lm.tip_r), {"hand_r": 1.0})

    def test_the_chest_side_does_not_stick_to_the_arm(self):
        self.assertEqual(self.weights((0.0, 0.16, 1.15)), {"chest": 1.0})


class TestPlacement(unittest.TestCase):
    def test_a_backward_figure_is_detected(self):
        self.assertTrue(core.feet_face_forward(mannequin()))
        self.assertFalse(core.feet_face_forward(mannequin(facing=-1.0)))

    def test_a_sideways_figure_is_not_forward(self):
        for sign in (1.0, -1.0):
            sideways = [(-sign * p[1], sign * p[0], p[2]) for p in mannequin()]
            self.assertFalse(core.feet_face_forward(sideways))

    def test_placement_stands_the_body_on_the_floor_at_height(self):
        points = moved(mannequin(2.45), (4.0, 3.0, 1.0))
        scale, offset = core.body_placement(points, 1.75)
        placed = [core.add(core.mul(p, scale), offset) for p in points]
        lows, highs = core.bounds(placed)
        self.assertAlmostEqual(lows[2], 0.0, places=6)
        self.assertAlmostEqual(highs[2], 1.75, places=6)
        lm = core.fit_landmarks(placed)
        self.assertAlmostEqual(lm.cx, 0.0, delta=1e-6)
        self.assertAlmostEqual(lm.cy, 0.0, delta=1e-6)


class TestPieceFit(unittest.TestCase):
    lm = core.fit_landmarks(mannequin())

    def test_hair_on_the_head_fits(self):
        hair = sphere((0.0, 0.0, 1.62), 0.19)
        self.assertEqual(core.fit_problems("hair_neat", "hair", hair, self.lm), [])

    def test_hair_at_the_feet_does_not(self):
        hair = sphere((0.0, 0.0, 0.2), 0.19)
        self.assertTrue(core.fit_problems("hair_neat", "hair", hair, self.lm))

    def test_a_giant_hat_is_too_wide(self):
        hat = sphere((0.0, 0.0, 1.62), 0.5)
        self.assertTrue(any("wide" in p for p in core.fit_problems("hat_beanie", "hat", hat, self.lm)))

    def test_a_top_over_the_torso_fits(self):
        top = block((-0.14, -0.30, 0.95), (0.14, 0.30, 1.42))
        self.assertEqual(core.fit_problems("top_tshirt", "top", top, self.lm), [])

    def sleeved(self, reach):
        top = block((-0.14, -0.2, 0.95), (0.14, 0.2, 1.42))
        for sign in (1, -1):
            shoulder = (0.0, sign * 0.19, 1.33)
            direction = (0.0, sign * math.sin(math.radians(35)), -math.cos(math.radians(35)))
            top += tube(shoulder, core.add(shoulder, core.mul(direction, reach)), 0.065)
        return core.fit_problems("top_jacket", "top", top, self.lm)

    def test_sleeves_to_the_wrists_fit(self):
        self.assertEqual(self.sleeved(0.48), [])

    def test_sleeves_to_the_hand_tips_fit(self):
        self.assertEqual(self.sleeved(0.6), [])

    def test_sleeves_past_the_hands_are_too_wide(self):
        self.assertTrue(any("wide" in p for p in self.sleeved(0.85)))

    def test_a_tall_beanie_fits(self):
        hat = tube((0.0, 0.0, 1.68), (0.0, 0.0, 1.75 + 0.097 * 1.75), 0.15)
        self.assertEqual(core.fit_problems("hat_beanie", "hat", hat, self.lm), [])

    def test_hair_piled_a_tenth_of_the_height_fits(self):
        hair = tube((0.0, 0.0, 1.5), (0.0, 0.0, 1.75 + 0.08 * 1.75), 0.15)
        self.assertEqual(core.fit_problems("hair_neat", "hair", hair, self.lm), [])

    def test_long_hair_to_the_shoulders_fits(self):
        hair = tube((0.0, 0.0, self.lm.neck_top - 0.2 * 1.75), (0.0, 0.0, 1.8), 0.15)
        self.assertEqual(core.fit_problems("hair_long_wavy", "hair", hair, self.lm), [])

    def test_hair_down_the_back_is_too_long(self):
        hair = tube((0.0, 0.0, self.lm.neck_top - 0.25 * 1.75), (0.0, 0.0, 1.8), 0.15)
        self.assertTrue(any("spans z" in p for p in core.fit_problems("hair_long_wavy", "hair", hair, self.lm)))

    def test_spikes_up_to_14_percent_fit(self):
        hair = tube((0.0, 0.0, 1.5), (0.0, 0.0, 1.75 + 0.14 * 1.75), 0.15)
        self.assertEqual(core.fit_problems("hair_spiky", "hair", hair, self.lm), [])

    def test_spikes_up_to_16_percent_do_not(self):
        hair = tube((0.0, 0.0, 1.5), (0.0, 0.0, 1.75 + 0.16 * 1.75), 0.15)
        self.assertTrue(any("spans z" in p for p in core.fit_problems("hair_spiky", "hair", hair, self.lm)))

    def test_hair_37_percent_wide_fits(self):
        hair = tube((0.0, 0.0, 1.5), (0.0, 0.0, 1.8), 0.37 * 1.75 / 2)
        self.assertEqual(core.fit_problems("hair_tousled", "hair", hair, self.lm), [])

    def test_hair_39_percent_wide_does_not(self):
        hair = tube((0.0, 0.0, 1.5), (0.0, 0.0, 1.8), 0.39 * 1.75 / 2)
        self.assertTrue(any("wide" in p for p in core.fit_problems("hair_tousled", "hair", hair, self.lm)))

    def test_a_hat_towering_over_the_head_does_not_fit(self):
        hat = tube((0.0, 0.0, 1.68), (0.0, 0.0, 1.75 + 0.13 * 1.75), 0.15)
        self.assertTrue(any("spans z" in p for p in core.fit_problems("hat_beanie", "hat", hat, self.lm)))

    def test_glasses_keep_the_lower_head_region(self):
        glasses = block((0.1, -0.08, 1.6), (0.18, 0.08, 1.75 + 0.08 * 1.75))
        self.assertTrue(any("spans z" in p for p in core.fit_problems("glasses_rimmed", "glasses", glasses, self.lm)))

    def test_a_top_that_far_behind_does_not_fit(self):
        top = block((-0.22 * 1.75 - 0.14, -0.30, 0.95), (-0.22 * 1.75 + 0.14, 0.30, 1.42))
        self.assertTrue(any("front to back" in p for p in core.fit_problems("top_tshirt", "top", top, self.lm)))

    def bearded(self, drop, half_width=0.07):
        beard = block((0.06, -half_width, self.lm.neck_top - drop * 1.75), (0.16, half_width, self.lm.neck_top + 0.1))
        return core.fit_problems("beard_long", "beard", beard, self.lm)

    def test_a_moustache_fits(self):
        moustache = block((0.1, -0.045, self.lm.neck_top + 0.08), (0.14, 0.045, self.lm.neck_top + 0.1))
        self.assertEqual(core.fit_problems("beard_moustache", "beard", moustache, self.lm), [])

    def test_a_beard_to_the_chest_fits(self):
        self.assertEqual(self.bearded(0.15), [])

    def test_a_beard_below_the_chest_is_too_long(self):
        self.assertTrue(any("spans z" in p for p in self.bearded(0.17)))

    def test_a_beard_wider_than_the_head_does_not_fit(self):
        self.assertTrue(any("wide" in p for p in self.bearded(0.05, half_width=0.13 * 1.75)))

    def test_a_piece_off_to_the_side_is_reported(self):
        top = block((-0.14, 0.5, 0.95), (0.14, 1.1, 1.42))
        self.assertTrue(any("centre line" in p for p in core.fit_problems("top_tshirt", "top", top, self.lm)))


class TestFace(unittest.TestCase):
    centre, half = (0.0, 0.1, 1.62), (0.02, 0.03, 0.01)

    def offset(self, expression, part, vertex=None, centre=None, half=None):
        return core.expression_offset(expression, part, vertex or self.centre, centre or self.centre, half or self.half, 1.75)

    def test_surprise_raises_the_brows(self):
        self.assertGreater(self.offset("surprised", "brow_l")[2], 0)

    def test_determined_lowers_the_brows(self):
        self.assertLess(self.offset("determined", "brow_l")[2], 0)

    def test_a_wink_closes_only_the_left_eye(self):
        top = (0.0, 0.1, 1.63)
        self.assertLess(self.offset("wink", "eye_l", top)[2], 0)
        self.assertEqual(self.offset("wink", "eye_r", top), (0.0, 0.0, 0.0))

    def test_a_laugh_opens_the_mouth_downward(self):
        bottom = (0.0, 0.0, 1.50)
        centre, half = (0.0, 0.0, 1.51), (0.02, 0.05, 0.01)
        self.assertLess(self.offset("laugh", "mouth", bottom, centre, half)[2], 0)

    def test_a_smile_lifts_the_corners_not_the_middle(self):
        centre, half = (0.0, 0.0, 1.5), (0.02, 0.05, 0.01)
        corner = self.offset("cheer", "mouth", (0.0, 0.05, 1.5), centre, half)
        middle = self.offset("cheer", "mouth", (0.0, 0.0, 1.5), centre, half)
        self.assertGreater(corner[2], middle[2])

    def test_a_flat_part_does_not_divide_by_zero(self):
        self.assertEqual(len(self.offset("excited", "mouth", half=(0.0, 0.0, 0.0))), 3)

    def test_an_unknown_part_is_refused(self):
        with self.assertRaises(ValueError):
            self.offset("excited", "ear")

    def test_every_expression_moves_something(self):
        for expression in core.EXPRESSION:
            moves = [self.offset(expression, part, (0.0, 0.12, 1.63)) for part in ("brow_l", "eye_l", "mouth")]
            self.assertTrue(any(any(v) for v in moves), expression)


class TestHands(unittest.TestCase):
    wrist, tip, forward = (0.0, 0.5, 0.8), (0.0, 0.62, 0.7), (1.0, 0.0, 0.0)

    def test_a_fist_is_shorter_than_an_open_hand(self):
        far = core.lerp(self.wrist, self.tip, 1.0)
        moved_tip = core.add(far, core.hand_offset("fist", far, self.wrist, self.tip, self.forward))
        self.assertLess(core.length(core.sub(moved_tip, self.wrist)), core.length(core.sub(self.tip, self.wrist)))

    def test_a_thumbs_up_lifts_the_thumb_only(self):
        thumb = core.add(core.lerp(self.wrist, self.tip, 0.3), (0.05, 0.0, 0.0))
        back = core.add(core.lerp(self.wrist, self.tip, 0.3), (-0.05, 0.0, 0.0))
        lifted = core.hand_offset("thumbs_up", thumb, self.wrist, self.tip, self.forward)[2]
        resting = core.hand_offset("thumbs_up", back, self.wrist, self.tip, self.forward)[2]
        self.assertGreater(lifted, resting + 0.02)

    def test_pointing_extends_the_far_side(self):
        finger = core.add(core.lerp(self.wrist, self.tip, 0.9), (-0.04, 0.0, 0.0))
        fist = core.hand_offset("fist", finger, self.wrist, self.tip, self.forward)
        point = core.hand_offset("point", finger, self.wrist, self.tip, self.forward)
        self.assertGreater(core.length(point), 0)
        self.assertNotEqual(fist, point)

    def test_an_unknown_shape_is_refused(self):
        with self.assertRaises(ValueError):
            core.hand_offset("wave", self.tip, self.wrist, self.tip, self.forward)


class TestFacePresets(unittest.TestCase):
    centre, half, height = (0.15, 0.06, 1.62), (0.018, 0.02, 0.02), 1.75

    def offset(self, preset, part, vertex, centre=None, height=None):
        return core.preset_offset(preset, part, vertex, centre or self.centre, self.half, height or self.height)

    def test_eye_presets_mirror_left_and_right(self):
        vertex = (0.16, 0.075, 1.635)
        for preset in core.PRESET_KEYS:
            for part in ("eye", "brow"):
                left = self.offset(preset, f"{part}_l", vertex)
                right = self.offset(preset, f"{part}_r", (vertex[0], -vertex[1], vertex[2]), (0.15, -0.06, 1.62))
                for got, want in zip(right, (left[0], -left[1], left[2])):
                    self.assertAlmostEqual(got, want, places=9, msg=preset)

    def test_a_preset_leaves_other_parts_alone(self):
        vertex = (0.16, 0.075, 1.635)
        self.assertEqual(self.offset("eyes_big", "mouth", vertex), (0.0, 0.0, 0.0))
        self.assertEqual(self.offset("eyes_big", "nose", vertex), (0.0, 0.0, 0.0))
        self.assertEqual(self.offset("mouth_wide", "eye_l", vertex), (0.0, 0.0, 0.0))
        self.assertEqual(self.offset("nose_long", "brow_r", vertex), (0.0, 0.0, 0.0))

    def test_every_preset_moves_its_part(self):
        vertex = (0.16, 0.075, 1.635)
        for preset in core.PRESET_KEYS:
            part = {"eyes": "eye_l", "mouth": "mouth", "nose": "nose"}[preset.split("_")[0]]
            self.assertGreater(core.length(self.offset(preset, part, vertex)), 0.002, preset)

    def test_offsets_scale_with_the_body(self):
        vertex = (0.16, 0.075, 1.635)
        for preset in core.PRESET_KEYS:
            for part in ("eye_l", "brow_r", "mouth", "nose"):
                small = self.offset(preset, part, vertex)
                big = core.preset_offset(preset, part, core.mul(vertex, 2), core.mul(self.centre, 2), core.mul(self.half, 2), 2 * self.height)
                for got, want in zip(big, core.mul(small, 2)):
                    self.assertAlmostEqual(got, want, places=9)

    def test_an_unknown_part_is_refused(self):
        with self.assertRaises(ValueError):
            self.offset("eyes_big", "ear", self.centre)


def face(nose=True):
    shapes = {
        "eye_l": block((0.13, 0.04, 1.60), (0.17, 0.08, 1.64), 1),
        "eye_r": block((0.13, -0.08, 1.60), (0.17, -0.04, 1.64), 1),
        "brow_l": block((0.14, 0.025, 1.66), (0.16, 0.095, 1.68), 1),
        "brow_r": block((0.14, -0.095, 1.66), (0.16, -0.025, 1.68), 1),
        "mouth": block((0.15, -0.045, 1.52), (0.165, 0.045, 1.545), 2),
    }
    if nose:
        shapes["nose"] = block((0.15, -0.018, 1.55), (0.19, 0.018, 1.60), 1)
    points, parts = [], {}
    for part, shape in shapes.items():
        parts[part] = list(range(len(points), len(points) + len(shape)))
        points += shape
    return points, parts


class TestFaceKeys(unittest.TestCase):
    def test_with_a_nose_every_key_is_built(self):
        keys = core.face_keys(*face(), 1.75)
        self.assertEqual(set(keys), {*core.EXPRESSION, *core.PRESET_KEYS})

    def test_without_a_nose_no_nose_preset_is_built(self):
        keys = core.face_keys(*face(nose=False), 1.75)
        self.assertEqual(set(keys), {*core.EXPRESSION, *(k for k in core.PRESET_KEYS if not k.startswith("nose_"))})

    def test_a_nose_alone_gets_nose_presets(self):
        points, parts = face()
        keys = core.face_keys(points, {"nose": parts["nose"]}, 1.75)
        self.assertEqual(set(keys), {k for k in core.PRESET_KEYS if k.startswith("nose_")})

    def test_an_expression_and_a_preset_add_up(self):
        points, parts = face()
        keys = core.face_keys(points, parts, 1.75)
        for i in parts["mouth"]:
            centre, half = (0.1575, 0.0, 1.5325), (0.0075, 0.045, 0.0125)
            expected = core.add(
                core.expression_offset("cheer", "mouth", points[i], centre, half, 1.75),
                core.preset_offset("mouth_smirk", "mouth", points[i], centre, half, 1.75),
            )
            combined = core.add(keys["cheer"][i], keys["mouth_smirk"][i])
            for got, want in zip(combined, expected):
                self.assertAlmostEqual(got, want, places=9)


class TestRefit(unittest.TestCase):
    male = {b.name: b for b in core.skeleton(core.fit_landmarks(mannequin()))}

    @staticmethod
    def bone(head, tail, radius):
        return core.Bone("shin_l", "thigh_l", head, tail, radius)

    def assertClose(self, got, want):
        for a, b in zip(got, want):
            self.assertAlmostEqual(a, b, places=9)

    def test_the_same_skeleton_moves_nothing(self):
        for point in mannequin()[::97]:
            weights = core.segment_weights(point, list(self.male.values()), 1.75)
            self.assertClose(core.refit_point(point, weights, self.male, self.male), point)

    def test_a_point_on_a_bone_stays_on_it(self):
        source = {"shin_l": self.bone((0.0, 0.1, 0.8), (0.0, 0.1, 0.1), 0.07)}
        target = {"shin_l": self.bone((0.0, 0.12, 0.9), (0.05, 0.1, 0.05), 0.06)}
        moved = core.refit_point((0.0, 0.1, 0.45), {"shin_l": 1.0}, source, target)
        self.assertClose(moved, core.lerp(target["shin_l"].head, target["shin_l"].tail, 0.5))

    def test_length_and_radius_ratios_apply(self):
        source = {"shin_l": self.bone((0.0, 0.0, 1.0), (0.0, 0.0, 0.0), 0.05)}
        target = {"shin_l": self.bone((0.0, 0.0, 2.0), (0.0, 0.0, 0.0), 0.1)}
        self.assertClose(core.refit_point((0.04, 0.0, 0.75), {"shin_l": 1.0}, source, target), (0.08, 0.0, 1.5))

    def test_a_turned_bone_turns_the_offset(self):
        source = {"shin_l": self.bone((0.0, 0.0, 1.0), (0.0, 0.0, 0.0), 0.05)}
        target = {"shin_l": self.bone((0.0, 0.0, 1.0), (0.0, 1.0, 1.0), 0.05)}
        self.assertClose(core.refit_point((0.0, 0.03, 0.5), {"shin_l": 1.0}, source, target), (0.0, 0.5, 1.03))

    def test_joint_points_blend_by_weight(self):
        source = {"shin_l": self.bone((0.0, 0.0, 1.0), (0.0, 0.0, 0.0), 0.05), "thigh_l": core.Bone("thigh_l", "hips", (0.0, 0.0, 2.0), (0.0, 0.0, 1.0), 0.05)}
        target = {"shin_l": self.bone((0.0, 0.0, 1.0), (0.0, 0.0, 0.0), 0.05), "thigh_l": core.Bone("thigh_l", "hips", (0.0, 0.0, 2.2), (0.0, 0.0, 1.2), 0.05)}
        self.assertClose(core.refit_point((0.0, 0.0, 1.0), {"shin_l": 0.5, "thigh_l": 0.5}, source, target), (0.0, 0.0, 1.1))


def glb(asset, binary=b"\x01\x02\x03\x04"):
    text = json.dumps({"asset": asset, "buffers": [{"byteLength": len(binary)}]}).encode()
    text += b" " * (-len(text) % 4)
    body = core.GLB_CHUNK.pack(len(text), b"JSON") + text + core.GLB_CHUNK.pack(len(binary), b"BIN\x00") + binary
    return core.GLB_HEADER.pack(b"glTF", 2, core.GLB_HEADER.size + len(body)) + body


class TestFemaleFit(unittest.TestCase):
    def test_a_male_delivery_is_refitted(self):
        self.assertTrue(core.refits("hair", "male"))

    def test_a_female_delivery_is_not_refitted(self):
        self.assertFalse(core.refits("hair", "female"))

    def test_a_body_is_not_refitted(self):
        self.assertFalse(core.refits("body", "male"))

    def test_a_beard_gets_no_female_refit(self):
        self.assertFalse(core.refits("beard", "male"))

    def test_a_beard_on_the_male_body_is_accepted(self):
        self.assertIsNone(core.body_problem("beard_full", "beard", "male"))

    def test_a_beard_on_the_female_body_is_refused(self):
        problem = core.body_problem("beard_full", "beard", "female")
        self.assertEqual(problem, "beard_full: a beard is made for the male body only; there is no female beard")

    def test_other_pieces_go_on_the_female_body(self):
        for kind in core.PIECE_KINDS:
            if kind != "beard":
                self.assertIsNone(core.body_problem(f"{kind}_x", kind, "female"))

    def test_without_a_file_the_refit_writes(self):
        self.assertTrue(core.refit_replaces(None))

    def test_an_automatic_refit_is_replaced(self):
        self.assertTrue(core.refit_replaces(core.with_fit(glb({"version": "2.0"}), core.FIT_AUTO)))

    def test_a_hand_fit_is_kept(self):
        self.assertFalse(core.refit_replaces(core.with_fit(glb({"version": "2.0"}), core.FIT_HAND)))

    def test_an_unmarked_file_is_kept(self):
        self.assertFalse(core.refit_replaces(glb({"version": "2.0", "extras": {"other": 1}})))

    def test_marking_keeps_the_rest_of_the_file(self):
        marked = core.with_fit(glb({"version": "2.0", "extras": {"other": 1}}), core.FIT_HAND)
        document = core.glb_json(marked)
        self.assertEqual(document["asset"]["extras"], {"other": 1, "fit": "hand"})
        self.assertEqual(core.GLB_HEADER.unpack_from(marked)[2], len(marked))
        self.assertTrue(marked.endswith(b"\x01\x02\x03\x04"))
        self.assertEqual(len(marked) % 4, 0)

    def test_a_file_that_is_not_glb_fails(self):
        with self.assertRaises(ValueError):
            core.refit_replaces(b"PK\x03\x04" + bytes(20))


class TestHatFront(unittest.TestCase):
    lm = core.fit_landmarks(mannequin())

    def problems(self, points):
        return core.fit_problems("hat_x", "hat", points, self.lm)

    def test_a_hat_above_the_brows_fits(self):
        self.assertEqual(self.problems(tube((0.0, 0.0, 1.67), (0.0, 0.0, 1.72), 0.19)), [])

    def test_a_hat_over_the_eyes_fails(self):
        line = self.lm.neck_top + 0.38 * (self.lm.top - self.lm.neck_top)
        problems = self.problems(tube((0.0, 0.0, line), (0.0, 0.0, 1.66), 0.19))
        self.assertEqual(len(problems), 1)
        self.assertIn("below the eye line", problems[0])

    def test_a_brim_down_to_the_middle_of_real_eyes_fits(self):
        """Eyes of the real 1.75 m body sit at 0.51 of the head; a cap may come down to them."""
        line = self.lm.neck_top + 0.52 * (self.lm.top - self.lm.neck_top)
        self.assertEqual(self.problems(tube((0.0, 0.0, line), (0.0, 0.0, 1.72), 0.19)), [])

    def test_a_peak_just_over_the_eyes_fits(self):
        line = self.lm.neck_top + 0.44 * (self.lm.top - self.lm.neck_top)
        self.assertEqual(self.problems(tube((0.0, 0.0, line), (0.0, 0.0, 1.72), 0.19)), [])

    def test_ear_flaps_at_the_sides_fit(self):
        flaps = block((-0.05, 0.17, 1.5), (0.05, 0.2, 1.68)) + block((-0.05, -0.2, 1.5), (0.05, -0.17, 1.68))
        self.assertEqual(self.problems(tube((0.0, 0.0, 1.67), (0.0, 0.0, 1.72), 0.19) + flaps), [])


class TestTrunkMiddle(unittest.TestCase):
    def test_a_bust_does_not_move_the_trunk(self):
        bust = sphere((0.11, 0.07, 1.2), 0.05) + sphere((0.11, -0.07, 1.2), 0.05)
        lm = core.fit_landmarks(mannequin() + bust)
        self.assertAlmostEqual(lm.cx, 0.0, delta=0.01)

    def test_a_shifted_trunk_moves_the_middle(self):
        lm = core.fit_landmarks(moved(mannequin(), (0.3, 0.0, 0.0)))
        self.assertAlmostEqual(lm.cx, 0.3, delta=0.01)


class TestSkeletonSymmetry(unittest.TestCase):
    def test_uneven_arms_fit_a_mirrored_rig(self):
        lm = core.fit_landmarks(mannequin())
        tip = lm.tip_l
        uneven = dataclasses.replace(lm, tip_l=(tip[0] + 0.04, tip[1] + 0.05, tip[2] - 0.06))
        bones = {b.name: b for b in core.skeleton(uneven)}
        for part in ("upper_arm", "forearm", "hand"):
            left, right = bones[f"{part}_l"].tail, bones[f"{part}_r"].tail
            self.assertAlmostEqual(left[0], right[0])
            self.assertAlmostEqual(left[1] - lm.cy, lm.cy - right[1])
            self.assertAlmostEqual(left[2], right[2])


class TestPieceWeights(unittest.TestCase):
    body = mannequin()
    bones = core.skeleton(core.fit_landmarks(body))

    def weights(self, point):
        return core.surface_weights(point, self.body, self.bones, 1.75)

    @staticmethod
    def sleeve(sign, along, up):
        direction = (0.0, sign * math.sin(math.radians(35)), -math.cos(math.radians(35)))
        return core.add(core.add((0.0, sign * 0.19, 1.33), core.mul(direction, along)), (0.0, 0.0, up))

    def test_mid_upper_arm_follows_upper_arm(self):
        for sign, side in ((1, "l"), (-1, "r")):
            for up in (0.07, -0.07):
                self.assertEqual(self.weights(self.sleeve(sign, 0.12, up)), {f"upper_arm_{side}": 1.0})

    def test_mid_forearm_follows_forearm(self):
        for sign, side in ((1, "l"), (-1, "r")):
            for up in (0.07, -0.07):
                self.assertEqual(self.weights(self.sleeve(sign, 0.36, up)), {f"forearm_{side}": 1.0})

    def test_mirrored_points_get_mirrored_bones(self):
        for along in (0.05, 0.12, 0.2, 0.28, 0.36, 0.45, 0.55):
            left = self.weights(self.sleeve(1, along, 0.07))
            right = self.weights(self.sleeve(-1, along, 0.07))
            self.assertEqual({k.replace("_l", "_r"): v for k, v in left.items()}, right, along)

    def test_the_whole_hand_follows_the_hand(self):
        for sign, side in ((1, "l"), (-1, "r")):
            for offset in ((0.0, 0.0, -0.07), (0.0, 0.0, -0.11), (0.0, -sign * 0.06, -0.04), (0.07, 0.0, 0.0)):
                point = core.add(self.sleeve(sign, 0.56, 0.0), offset)
                self.assertEqual(core.segment_weights(point, self.bones, 1.75), {f"hand_{side}": 1.0})

    def test_takes_the_nearest_body_weights(self):
        forearm = self.sleeve(1, 0.36, 0.0)
        self.assertEqual(
            core.surface_weights((0.0, 0.0, 1.2), [forearm], self.bones, 1.75), {"forearm_l": 1.0}
        )

    def test_a_hem_at_the_hip_stays_on_the_trunk(self):
        by_name = {b.name: b for b in self.bones}
        for side in ("l", "r"):
            head = by_name[f"thigh_{side}"].head
            for forward in (0.0, 0.12):
                weights = self.piece_weights("top", core.add(head, (forward, 0.0, -0.01)))
                self.assertLessEqual(set(weights), set(core.TORSO), weights)

    def test_mid_shin_follows_the_shin(self):
        self.assertEqual(self.weights((0.0, 0.1 + 0.075, 0.27)), {"shin_l": 1.0})
        self.assertEqual(self.weights((0.075, -0.1, 0.27)), {"shin_r": 1.0})

    def piece_weights(self, kind, point):
        return core.surface_weights(point, core.piece_surface(kind, self.body, self.bones, 1.75), self.bones, 1.75)

    def test_a_jacket_hem_stays_off_the_thighs(self):
        for y in (0.1, -0.1):
            weights = self.piece_weights("top", (0.12, y, 0.7))
            self.assertFalse(any(name.startswith(("thigh", "shin")) for name in weights), weights)

    def test_trousers_still_follow_the_shin(self):
        self.assertEqual(self.piece_weights("bottom", (0.0, 0.1 + 0.075, 0.27)), {"shin_l": 1.0})

    def test_a_shoe_follows_the_foot(self):
        self.assertEqual(self.weights((0.17, 0.1, 0.06)), {"foot_l": 1.0})


SKIN, BROWN, ORANGE, BLUE = (0.9, 0.7, 0.6), (0.3, 0.15, 0.05), (0.9, 0.4, 0.1), (0.1, 0.2, 0.8)


class NeutralTexels(unittest.TestCase):
    def test_a_stray_texel_turns_flat(self):
        medians = {"top": BLUE, "skin": SKIN, "hair": BROWN}
        self.assertEqual(core.neutral_texel(SKIN, "top", medians, True), (0.8, 0.8, 0.8))
        self.assertEqual(core.neutral_texel(BROWN, "skin", medians, True), (0.8, 0.8, 0.8))

    def test_a_stray_texel_on_a_marked_face_keeps_its_shade(self):
        medians = {"top": BLUE, "skin": SKIN, "hair": BROWN}
        self.assertLess(core.neutral_texel(BROWN, "skin", medians, False)[0], 0.3)
        self.assertEqual(core.neutral_texel(SKIN, "top", medians, False), (1.0, 1.0, 1.0))

    def test_shading_is_kept_where_strays_turn_flat(self):
        for got in core.neutral_texel(core.mul(BLUE, 0.9), "top", {"top": BLUE, "skin": SKIN}, True):
            self.assertAlmostEqual(got, 0.72)

    def test_neutral_keeps_shading(self):
        for got in core.neutral(ORANGE, ORANGE):
            self.assertAlmostEqual(got, 0.8)
        for got in core.neutral(core.mul(ORANGE, 0.5), ORANGE):
            self.assertAlmostEqual(got, 0.4)
        self.assertEqual(core.neutral(core.mul(ORANGE, 2.0), ORANGE), (1.0, 1.0, 1.0))


def skinned_glb(positions, uvs, weights, bind):
    """A GLB of one skinned triangle list: float positions, UVs and weights, byte joints, short indices, one joint."""
    count = len(positions)
    parts = [
        struct.pack(f"<{count * 3}f", *[c for p in positions for c in p]),
        struct.pack(f"<{count * 2}f", *[c for uv in uvs for c in uv]),
        bytes(4 * count),
        struct.pack(f"<{count * 4}f", *[c for w in weights for c in w]),
        struct.pack(f"<{count}H", *range(count)) + bytes(-2 * count % 4),
        struct.pack("<16f", *bind),
    ]
    views, offset = [], 0
    for part in parts:
        views.append({"buffer": 0, "byteOffset": offset, "byteLength": len(part)})
        offset += len(part)
    kinds = (("VEC3", 5126), ("VEC2", 5126), ("VEC4", 5121), ("VEC4", 5126), ("SCALAR", 5123), ("MAT4", 5126))
    accessors = [{"bufferView": i, "componentType": component, "count": 1 if kind == "MAT4" else count, "type": kind} for i, (kind, component) in enumerate(kinds)]
    accessors[0]["min"] = [min(p[i] for p in positions) for i in range(3)]
    accessors[0]["max"] = [max(p[i] for p in positions) for i in range(3)]
    document = {
        "asset": {"version": "2.0"},
        "buffers": [{"byteLength": offset}],
        "bufferViews": views,
        "accessors": accessors,
        "meshes": [{"primitives": [{"attributes": {"POSITION": 0, "TEXCOORD_0": 1, "JOINTS_0": 2, "WEIGHTS_0": 3}, "indices": 4}]}],
        "skins": [{"joints": [1], "inverseBindMatrices": 5}],
        "nodes": [{"mesh": 0, "skin": 0}, {"name": "root"}],
    }
    text = json.dumps(document).encode()
    text += b" " * (-len(text) % 4)
    binary = b"".join(parts)
    body = core.GLB_CHUNK.pack(len(text), b"JSON") + text + core.GLB_CHUNK.pack(len(binary), b"BIN\0") + binary
    return core.GLB_HEADER.pack(b"glTF", 2, core.GLB_HEADER.size + len(body)) + body


class CrowdQuantization(unittest.TestCase):
    positions = [(0.1, 0.0, -0.2), (0.4, 1.7, 0.2), (-0.3, 0.9, 0.05)]
    uvs = [(0.0, 0.25), (1.0, 0.5), (0.3125, 0.75)]
    weights = [(1.0, 0.0, 0.0, 0.0), (0.5, 0.5, 0.0, 0.0), (0.34, 0.33, 0.33, 0.0)]
    bind = (1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0.5, -1.0, 2.0, 1)
    packed = core.quantized(skinned_glb(positions, uvs, weights, bind))
    document = core.glb_json(packed)

    def read(self, index):
        return core.accessor_values(self.document, core.glb_binary(self.packed), index)

    def test_it_declares_the_extension_as_required(self):
        self.assertIn("KHR_mesh_quantization", self.document["extensionsUsed"])
        self.assertIn("KHR_mesh_quantization", self.document["extensionsRequired"])

    def test_the_bind_matrix_puts_positions_back(self):
        m = self.read(5)[0]
        for stored, (x, y, z) in zip(self.read(0), self.positions):
            q = [c / 32767 for c in stored]
            placed = [m[i] * q[0] + m[4 + i] * q[1] + m[8 + i] * q[2] + m[12 + i] for i in range(3)]
            for got, want in zip(placed, (x + 0.5, y - 1.0, z + 2.0)):
                self.assertAlmostEqual(got, want, delta=1e-4)

    def test_positions_are_normalized_shorts_on_four_byte_steps(self):
        accessor = self.document["accessors"][0]
        self.assertEqual((accessor["componentType"], accessor["normalized"]), (5122, True))
        self.assertEqual(self.document["bufferViews"][accessor["bufferView"]]["byteStride"], 8)
        self.assertEqual(accessor["max"], [max(c) for c in zip(*self.read(0))])

    def test_uvs_are_normalized_unsigned_shorts(self):
        accessor = self.document["accessors"][1]
        self.assertEqual((accessor["componentType"], accessor["normalized"]), (5123, True))
        for stored, uv in zip(self.read(1), self.uvs):
            for got, want in zip(stored, uv):
                self.assertAlmostEqual(got / 65535, want, delta=1 / 65535)

    def test_weights_are_bytes_that_sum_to_one(self):
        accessor = self.document["accessors"][3]
        self.assertEqual((accessor["componentType"], accessor["normalized"]), (5121, True))
        self.assertEqual([sum(w) for w in self.read(3)], [255, 255, 255])
        self.assertEqual(sorted(self.read(3)[1]), [0, 0, 127, 128])

    def test_joints_and_indices_are_kept(self):
        self.assertEqual(self.read(4), [(0,), (1,), (2,)])
        self.assertEqual(self.read(2), [(0, 0, 0, 0)] * 3)

    def test_the_file_is_whole_and_smaller(self):
        self.assertEqual(core.GLB_HEADER.unpack_from(self.packed)[2], len(self.packed))
        self.assertEqual(self.document["buffers"][0]["byteLength"], len(core.glb_binary(self.packed)))

    def test_uvs_outside_the_unit_square_are_refused(self):
        with self.assertRaises(ValueError):
            core.quantized(skinned_glb(self.positions, [(0.0, 0.0), (1.5, 0.0), (0.0, 1.0)], self.weights, self.bind))

    def test_an_unskinned_mesh_is_refused(self):
        data = skinned_glb(self.positions, self.uvs, self.weights, self.bind)
        document = core.glb_json(data)
        del document["nodes"][0]["skin"]
        with self.assertRaises(ValueError):
            core.quantized(core.glb_with(data, document, core.glb_binary(data)))


class MouthBar(unittest.TestCase):
    """A crooked mouth shell: 5 cm wide, 1 cm thick, tilted so one corner hangs 1.5 cm lower, off the centre line."""

    shell = [(0.15 + dx, 0.004 + y, 1.5 + 0.3 * y + dz) for y in (-0.025, -0.01, 0.0, 0.01, 0.025) for dx in (0.0, 0.01) for dz in (-0.005, 0.005)]
    vertices, triangles = core.mouth_bar(shell, 0.0)

    def test_it_is_mirrored_about_the_centre_line(self):
        self.assertEqual(sorted(self.vertices), sorted((x, -y, z) for x, y, z in self.vertices))

    def test_it_is_level(self):
        self.assertEqual(len({round(z, 9) for _, _, z in self.vertices}), 2)

    def test_it_spans_the_shell_from_corner_to_corner(self):
        self.assertAlmostEqual(max(y for _, y, _ in self.vertices), 0.029)

    def test_it_is_as_thick_as_the_shell_at_its_middle(self):
        heights = [z for _, _, z in self.vertices]
        self.assertAlmostEqual(max(heights) - min(heights), 0.01, delta=0.004)
        self.assertAlmostEqual((max(heights) + min(heights)) / 2, 1.5, delta=0.003)

    def test_it_stands_out_as_far_as_the_shell(self):
        self.assertAlmostEqual(max(x for x, _, _ in self.vertices), 0.16)
        self.assertAlmostEqual(min(x for x, _, _ in self.vertices), 0.15)

    def test_it_fits_the_face_part_budget(self):
        self.assertLessEqual(len(self.triangles), core.FACE_PART_TRIS)

    def test_it_has_inner_columns_so_a_smile_can_curve(self):
        self.assertGreater(len({round(abs(y), 9) for _, y, _ in self.vertices}), 1)

    def test_every_face_looks_outwards(self):
        lows, highs = core.bounds(self.vertices)
        middle = core.lerp(lows, highs, 0.5)
        for a, b, c in self.triangles:
            pa, pb, pc = (self.vertices[i] for i in (a, b, c))
            u, v = core.sub(pb, pa), core.sub(pc, pa)
            normal = (u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0])
            centre = core.mul(core.add(core.add(pa, pb), pc), 1 / 3)
            self.assertGreater(core.dot(normal, core.sub(centre, (lows[0], middle[1], middle[2]))), 0)


class PieceZones(unittest.TestCase):
    BLUE, WHITE, GREY, YELLOW, SILVER = (0.05, 0.1, 0.5), (0.9, 0.9, 0.9), (0.2, 0.2, 0.2), (0.8, 0.7, 0.02), (0.6, 0.6, 0.65)

    @staticmethod
    def patch(colour, count, area=1.0, start=(0.0, 0.0, 0.0), step=(0.0, 0.01, 0.0)):
        return [(core.add(start, core.mul(step, i)), colour, area) for i in range(count)]

    def test_a_two_colour_top_tints_the_bigger_colour(self):
        faces = self.patch(self.BLUE, 30) + self.patch(self.WHITE, 6)
        self.assertEqual(core.piece_zones("top", faces), ["top"] * 30 + [core.DETAIL] * 6)

    def test_a_single_colour_piece_is_all_its_kind(self):
        self.assertEqual(set(core.piece_zones("bottom", self.patch(self.BLUE, 20))), {"bottom"})

    def test_shaded_folds_stay_in_the_zone(self):
        shaded = tuple(0.7 * channel for channel in self.BLUE)
        faces = self.patch(self.BLUE, 20) + self.patch(shaded, 5)
        self.assertEqual(set(core.piece_zones("top", faces)), {"top"})

    def test_area_counts_not_the_number_of_faces(self):
        faces = self.patch(self.BLUE, 4, area=10.0) + self.patch(self.WHITE, 12)
        self.assertEqual(core.piece_zones("top", faces), ["top"] * 4 + [core.DETAIL] * 12)

    def test_a_hi_vis_vest_over_grey_tints_the_grey_alone(self):
        faces = self.patch(self.GREY, 30) + self.patch(self.YELLOW, 20) + self.patch(self.SILVER, 5)
        self.assertEqual(core.piece_zones("top", faces), ["top"] * 30 + [core.DETAIL] * 25)

    def test_glasses_tint_the_frame_not_the_lenses(self):
        red, dark = (0.6, 0.05, 0.05), (0.02, 0.02, 0.03)
        lenses = self.patch(dark, 8, area=4.0, start=(0.1, -0.05, 1.6))
        frame = self.patch(red, 6, start=(0.1, -0.07, 1.6), step=(0.0, 0.028, 0.0))
        temples = self.patch(red, 6, start=(-0.05, 0.07, 1.6), step=(0.03, 0.0, 0.0))
        self.assertEqual(core.piece_zones("glasses", lenses + frame + temples), [core.DETAIL] * 8 + ["glasses"] * 12)

    def test_glasses_of_one_colour_are_all_tinted(self):
        self.assertEqual(set(core.piece_zones("glasses", self.patch(self.GREY, 12))), {"glasses"})

    def test_a_darker_brim_of_the_hue_is_tinted(self):
        crown, brim = (0.004, 0.125, 0.87), (0.009, 0.044, 0.266)
        faces = self.patch(crown, 30) + self.patch(brim, 10)
        self.assertEqual(set(core.piece_zones("hat", faces)), {"hat"})

    def test_a_brim_of_another_hue_is_detail(self):
        crown, brim = (0.83, 0.003, 0.002), (0.004, 0.125, 0.87)
        faces = self.patch(crown, 30) + self.patch(brim, 10)
        self.assertEqual(core.piece_zones("hat", faces), ["hat"] * 30 + [core.DETAIL] * 10)

    def test_a_checker_panel_is_detail(self):
        red, white, black = (0.83, 0.003, 0.002), (0.75, 0.75, 0.74), (0.02, 0.016, 0.014)
        faces = self.patch(red, 30) + self.patch(white, 5) + self.patch(black, 5)
        self.assertEqual(core.piece_zones("hat", faces), ["hat"] * 30 + [core.DETAIL] * 10)

    def test_white_lenses_are_no_shade_of_a_dark_frame(self):
        frame, lens = (0.018, 0.018, 0.017), (0.97, 0.98, 0.98)
        faces = self.patch(frame, 12, start=(0.1, -0.07, 1.6), step=(0.0, 0.012, 0.0)) + self.patch(lens, 4, area=4.0)
        self.assertEqual(core.piece_zones("glasses", faces), ["glasses"] * 12 + [core.DETAIL] * 4)

    def test_hair_with_highlights_is_all_hair(self):
        brown, light = (0.2, 0.1, 0.04), (0.45, 0.28, 0.12)
        faces = self.patch(brown, 30) + self.patch(light, 10)
        self.assertEqual(set(core.piece_zones("hair", faces)), {"hair"})

    def test_a_hair_band_is_detail(self):
        brown, pink = (0.2, 0.1, 0.04), (0.9, 0.2, 0.5)
        faces = self.patch(brown, 30) + self.patch(pink, 4)
        self.assertEqual(core.piece_zones("hair", faces), ["hair"] * 30 + [core.DETAIL] * 4)

    def test_no_faces_no_zones(self):
        self.assertEqual(core.piece_zones("top", []), [])

    def test_the_zone_colour_is_its_median_as_hex(self):
        faces = self.patch((1.0, 0.0, 0.0), 3) + self.patch((0.0, 0.0, 1.0), 1)
        self.assertEqual(core.zone_colour(faces, ["top"] * 3 + [core.DETAIL], "top"), "#ff0000")


class TestRigAndPartsSpec(unittest.TestCase):
    def test_sanitize_weights_strips_forbidden_arm_bones_and_normalizes(self):
        weights = [{"torso": 0.6, "upper_arm_l": 0.3, "spine": 0.1}, {"head": 0.2, "chest": 0.8}]
        tags = ["coat", "head"]
        rules = {"coat": {"forbid": ("upper_arm_l", "upper_arm_r")}, "head": {"force": {"head": 1.0}}}
        clean = core.sanitize_weights_by_part(weights, tags, rules, max_bones=4)
        self.assertNotIn("upper_arm_l", clean[0])
        self.assertAlmostEqual(sum(clean[0].values()), 1.0, places=5)
        self.assertAlmostEqual(clean[0]["torso"], 0.6 / 0.7, places=5)
        self.assertEqual(clean[1], {"head": 1.0})

    def test_audit_pose_stretch_reports_worst_edges_and_verts(self):
        rest = [(0.0, 0.0, 0.0), (0.0, 1.0, 0.0), (1.0, 0.0, 0.0)]
        posed = [(0.0, 0.0, 0.0), (0.0, 2.0, 0.0), (1.0, 0.0, 0.0)]
        rep = core.audit_pose_stretch(
            rest,
            posed,
            [(0, 1), (0, 2)],
            [{"hips": 1.0}, {"arm": 1.0}, {"hips": 1.0}],
            max_ratio=1.5,
        )
        self.assertEqual(rep["max_ratio"], 2.0)
        self.assertEqual(rep["stretched_count"], 1)
        self.assertEqual(rep["worst_verts"][0]["ratio"], 2.0)

    def test_audit_clip_metrics_detects_slide_and_loop_drift(self):
        good = core.audit_clip_metrics(
            [0.90, 0.92, 0.90],
            [(0.0, 0.0), (0.01, 0.0), (0.0, 0.0)],
            [True, True, False],
            0.0,
            [(1.0, 0.0, 0.0, 0.0)],
            [(1.0, 0.0, 0.0, 0.0)],
        )
        self.assertEqual(good["problems"], [])
        bad = core.audit_clip_metrics(
            [0.90, 0.92],
            [(0.0, 0.0), (0.12, 0.0)],
            [True, True],
            -0.05,
            [(1.0, 0.0, 0.0, 0.0)],
            [(0.8, 0.2, 0.0, 0.0)],
        )
        self.assertEqual(len(bad["problems"]), 3)

    def test_load_parts_spec_validates_dimensions_and_parents(self):
        import json
        import tempfile
        from cabs.specs import load_parts_spec

        with tempfile.NamedTemporaryFile("w", suffix=".json", delete=False) as tf:
            json.dump(
                [
                    {
                        "name": "receiver",
                        "start_cm": 0,
                        "end_cm": 40,
                        "width_cm": 6,
                        "height_cm": 12,
                        "attach_to": None,
                        "material": "trim",
                    },
                    {
                        "name": "barrel",
                        "start_cm": 40,
                        "end_cm": 85,
                        "width_cm": 3,
                        "height_cm": 3,
                        "attach_to": "receiver",
                        "material": "chrome",
                    },
                ],
                tf,
            )
            path = tf.name
        try:
            parts = load_parts_spec(path)
            self.assertEqual(len(parts), 2)
            self.assertEqual(parts[1].attach_to, "receiver")
        finally:
            os.remove(path)


if __name__ == "__main__":
    unittest.main()
