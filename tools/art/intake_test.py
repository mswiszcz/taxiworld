import dataclasses
import json
import math
import os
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


def moved(points, offset):
    return [core.add(p, offset) for p in points]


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


class TestBudgets(unittest.TestCase):
    def test_every_kit_name_lands_in_its_kind_family(self):
        for kind, names in core.QUEUE.items():
            if kind == "animal":
                continue
            for name in names:
                self.assertEqual(core.family_of(BUDGETS, f"{name}.glb")[0], core.FAMILY_OF_KIND[kind])

    def test_animals_take_the_animal_family_budget(self):
        self.assertEqual(core.family_for_kind(BUDGETS, "animal")[1]["trisPerRoot"], 400)

    def test_a_pattern_family_matches_any_name(self):
        family, budget = core.family_of(BUDGETS, "hair_ponytail.glb")
        self.assertEqual(family, "character hair")
        self.assertGreater(budget["trisPerRoot"], 0)

    def test_a_shipped_asset_still_matches_by_name(self):
        self.assertEqual(core.family_of(BUDGETS, "cabbie.glb")[0], "cab")

    def test_an_unlisted_file_is_refused(self):
        with self.assertRaisesRegex(ValueError, "not listed in any family"):
            core.family_of(BUDGETS, "mystery.glb")

    def test_a_full_figure_fits_the_hero_tier(self):
        pieces = ("body", "hair", "hat", "glasses", "top", "bottom", "shoes", "bag")
        total = sum(core.family_for_kind(BUDGETS, kind)[1]["trisPerRoot"] for kind in pieces)
        self.assertLessEqual(total, 3200)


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

    def test_a_hand_follows_its_own_side(self):
        self.assertEqual(self.weights(self.lm.tip_r), {"hand_r": 1.0})

    def test_the_chest_side_does_not_stick_to_the_arm(self):
        self.assertEqual(self.weights((0.0, 0.16, 1.15)), {"chest": 1.0})


class TestPlacement(unittest.TestCase):
    def test_a_backward_figure_is_detected(self):
        self.assertTrue(core.feet_face_forward(mannequin()))
        self.assertFalse(core.feet_face_forward(mannequin(facing=-1.0)))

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
        return core.fit_problems("top_oxford", "top", top, self.lm)

    def test_sleeves_to_the_wrists_fit(self):
        self.assertEqual(self.sleeved(0.48), [])

    def test_sleeves_past_the_hands_are_too_wide(self):
        self.assertTrue(any("wide" in p for p in self.sleeved(0.75)))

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
        problems = self.problems(tube((0.0, 0.0, 1.58), (0.0, 0.0, 1.66), 0.19))
        self.assertEqual(len(problems), 1)
        self.assertIn("below the eye line", problems[0])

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
            weights = core.segment_weights(core.add(head, (0.0, 0.0, -0.01)), self.bones, 1.75)
            self.assertFalse(any(name.startswith("thigh") for name in weights), weights)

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


if __name__ == "__main__":
    unittest.main()
