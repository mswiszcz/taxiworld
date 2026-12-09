import array
import os
import tempfile
import unittest

import elevenlabs_sfx


class ManifestIntegrity(unittest.TestCase):
    def test_clip_names_are_unique(self):
        names = [spec.name for spec in elevenlabs_sfx.SFX_SPECS] + [
            line.name for line in elevenlabs_sfx.ANNOUNCER_LINES
        ]
        self.assertEqual(len(names), len(set(names)))

    def test_durations_and_loop_models_are_valid(self):
        for spec in elevenlabs_sfx.SFX_SPECS:
            self.assertGreaterEqual(spec.duration, 0.5, spec.name)
            self.assertLessEqual(spec.duration, 30.0, spec.name)
            expected = (
                elevenlabs_sfx.SFX_MODEL_LOOP if spec.loop else elevenlabs_sfx.SFX_MODEL_ONESHOT
            )
            self.assertEqual(spec.model_id, expected, spec.name)

    def test_voice_preview_text_meets_minimum_length(self):
        self.assertGreaterEqual(len(elevenlabs_sfx.VOICE_PREVIEW_TEXT), 100)
        for style, (_, text) in elevenlabs_sfx.VOICE_STYLES.items():
            self.assertGreaterEqual(len(text), 100, style)


class CreditEstimate(unittest.TestCase):
    def test_estimates_credits_across_specs_and_lines(self):
        specs = (
            elevenlabs_sfx.SfxSpec("a", "prompt a", 1.0),
            elevenlabs_sfx.SfxSpec("b", "prompt b", 1.5, loop=True),
        )
        lines = (elevenlabs_sfx.AnnouncerLine("announce-go", "GO!"),)
        estimate = elevenlabs_sfx.estimate_credits(specs, lines, takes=2)
        self.assertEqual(estimate["sfx_credits"], 200)
        self.assertEqual(estimate["tts_credits"], 6)
        self.assertEqual(estimate["voice_design_credits"], elevenlabs_sfx.VOICE_DESIGN_CREDITS)
        self.assertEqual(
            estimate["total_credits"],
            200 + 6 + elevenlabs_sfx.VOICE_DESIGN_CREDITS,
        )


class LevelsMergeAndTrim(unittest.TestCase):
    def test_merge_preserves_existing_unbuilt_clips(self):
        existing = {
            "clips": {"door-open-1": -13.4, "horn-1": -16.8},
            "screechLoop": {"name": "screech-1", "lufs": -16.0, "loopStart": 0.05, "loopEnd": 2.95},
        }
        merged = elevenlabs_sfx.merge_sfx_levels(existing, {"impact-bump-1": -13.2, "horn-1": -15.0})
        self.assertEqual(merged["clips"]["door-open-1"], -13.4)
        self.assertEqual(merged["clips"]["horn-1"], -15.0)
        self.assertEqual(merged["clips"]["impact-bump-1"], -13.2)
        self.assertEqual(merged["screechLoop"]["name"], "screech-1")

    def test_trim_silence_keeps_active_body_with_short_pad(self):
        pad_zero = [0.0] * 4410
        body = [0.5] * 2205
        trimmed = elevenlabs_sfx.trim_silence(array.array("f", pad_zero + body + pad_zero))
        self.assertGreaterEqual(len(trimmed), len(body))
        self.assertLess(len(trimmed), len(pad_zero) + len(body))


class AuditionGeneration(unittest.TestCase):
    def test_renders_html_for_available_takes(self):
        with tempfile.TemporaryDirectory() as tmp:
            sfx_dir = os.path.join(tmp, "sfx")
            os.makedirs(sfx_dir)
            with open(os.path.join(sfx_dir, "impact-bump-1__take1.mp3"), "wb") as handle:
                handle.write(b"ID3")
            with open(os.path.join(sfx_dir, "impact-bump-1__take2.mp3"), "wb") as handle:
                handle.write(b"ID3")
            html_out = elevenlabs_sfx.render_audition_html(
                tmp, {"impact-bump-1": "impact-bump-1__take2.mp3"}
            )
            self.assertIn("impact-bump-1__take1.mp3", html_out)
            self.assertIn("impact-bump-1__take2.mp3 [PICKED]", html_out)


if __name__ == "__main__":
    unittest.main()
