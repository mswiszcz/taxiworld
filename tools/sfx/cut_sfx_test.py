import array
import math
import random
import unittest

import cut_sfx

RATE = 44100
CROSSFADE = 4410
PAD = 2205
MAX_TRIM = 2205


def tone(frequency, seconds):
    return array.array("f", (math.sin(2 * math.pi * frequency * i / RATE) for i in range(round(seconds * RATE))))


def noise(seconds, seed=7):
    generator = random.Random(seed)
    return array.array("f", (generator.uniform(-1, 1) for _ in range(round(seconds * RATE))))


def rms_db(samples):
    return 10 * math.log10(sum(x * x for x in samples) / len(samples))


def crossfade_middle(loop):
    end = loop.loop_end
    return loop.samples[end - 2 * CROSSFADE // 3:end - CROSSFADE // 3]


class BakeLoopWithTonalClip(unittest.TestCase):
    def setUp(self):
        self.period = RATE / 110
        self.loop = cut_sfx.bake_loop(tone(110, 1.0137), CROSSFADE, PAD, MAX_TRIM)

    def test_loop_spans_whole_periods(self):
        periods = (self.loop.loop_end - self.loop.loop_start) / self.period
        self.assertAlmostEqual(periods, round(periods), delta=1.5 / self.period)

    def test_reports_a_strong_match(self):
        self.assertGreater(self.loop.match, 0.99)

    def test_crossfade_keeps_the_level(self):
        level = rms_db(self.loop.samples[self.loop.loop_start:self.loop.loop_end])
        self.assertAlmostEqual(rms_db(crossfade_middle(self.loop)), level, delta=0.5)


class BakeLoopWithNoise(unittest.TestCase):
    def test_crossfade_keeps_the_level(self):
        loop = cut_sfx.bake_loop(noise(1.0), CROSSFADE, PAD, MAX_TRIM)
        level = rms_db(loop.samples[loop.loop_start:loop.loop_end])
        self.assertAlmostEqual(rms_db(crossfade_middle(loop)), level, delta=1.0)


class BakeLoopWithInharmonicClip(unittest.TestCase):
    def test_wrap_is_continuous(self):
        clip = array.array("f", (a + b + c for a, b, c in zip(tone(97.3, 1.0), tone(213.7, 1.0), tone(331.1, 1.0))))
        loop = cut_sfx.bake_loop(clip, CROSSFADE, PAD, MAX_TRIM)
        body = loop.samples[loop.loop_start:loop.loop_end]
        largest_step = max(abs(body[i + 1] - body[i]) for i in range(len(body) - 1))
        self.assertLessEqual(abs(body[0] - body[-1]), largest_step)


class BakeLoopWhenClipIsTooShort(unittest.TestCase):
    def test_raises(self):
        with self.assertRaises(RuntimeError):
            cut_sfx.bake_loop(tone(110, 0.2), CROSSFADE, PAD, MAX_TRIM)


class ApplyFades(unittest.TestCase):
    def test_silences_both_ends_only(self):
        faded = cut_sfx.apply_fades(array.array("f", [1.0] * RATE))
        self.assertEqual((faded[0], faded[-1], faded[RATE // 2]), (0.0, 0.0, 1.0))


class EffectiveLoudness(unittest.TestCase):
    def test_clamps_short_transient_crest(self):
        impulse = array.array("f", [0.8] + [0.0] * RATE)
        self.assertAlmostEqual(
            cut_sfx.effective_loudness_db(impulse, RATE),
            20 * math.log10(0.8) - cut_sfx.MAX_CREST_DB,
            places=2,
        )

    def test_reports_active_rms_for_sustained_tone(self):
        sustained = tone(220, 0.5)
        self.assertAlmostEqual(cut_sfx.effective_loudness_db(sustained, RATE), -3.01, places=1)


if __name__ == "__main__":
    unittest.main()
