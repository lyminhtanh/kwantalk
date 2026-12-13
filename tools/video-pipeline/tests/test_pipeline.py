import sys
import tempfile
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from video_pipeline.captions import build_srt, total_duration
from video_pipeline.state import (
    bump_retry,
    default_state,
    retries_left,
    validate_brief,
    validate_script,
)


def _scene(**kw):
    base = {
        "id": "s1",
        "kind": "ui_capture",
        "narration_vi": "Câu dẫn tiếng Việt.",
        "ui_action": "open_practice",
        "overlay_text": None,
        "planned_duration_sec": 4.0,
        "status": "pending",
    }
    base.update(kw)
    return base


class TestBriefValidation(unittest.TestCase):
    def test_valid_brief(self):
        st = default_state("/tmp/x")
        st["topic"] = "Hướng dẫn"
        self.assertEqual(validate_brief(st), [])

    def test_missing_topic_and_bad_aspect(self):
        st = default_state("/tmp/x")
        st["aspect"] = "16:9"
        errs = validate_brief(st)
        self.assertTrue(any("topic" in e for e in errs))
        self.assertTrue(any("batch 1" in e for e in errs))

    def test_bad_aspect_value(self):
        st = default_state("/tmp/x")
        st["topic"] = "t"
        st["aspect"] = "1:1"
        self.assertTrue(validate_brief(st))


class TestScriptValidation(unittest.TestCase):
    def test_valid(self):
        self.assertEqual(validate_script([_scene()]), [])

    def test_free_text_ui_action_rejected(self):
        errs = validate_script([_scene(ui_action="click the blue button")])
        self.assertTrue(any("closed enum" in e for e in errs))

    def test_empty_narration_rejected(self):
        self.assertTrue(validate_script([_scene(narration_vi="  ")]))

    def test_ui_action_on_title_rejected(self):
        errs = validate_script([_scene(kind="title", overlay_text="Tiêu đề")])
        self.assertTrue(any("only allowed" in e for e in errs))

    def test_title_needs_overlay_text(self):
        errs = validate_script([_scene(kind="title", ui_action=None, overlay_text=None)])
        self.assertTrue(any("overlay_text" in e for e in errs))

    def test_duplicate_ids_rejected(self):
        self.assertTrue(validate_script([_scene(), _scene()]))


class TestRetryBound(unittest.TestCase):
    def test_forced_failure_exhausts_bound(self):
        """Simulate a permanently failing capture: bound must stop retries."""
        st = default_state("/tmp/x")
        calls = {"n": 0}

        def failing_capture():
            calls["n"] += 1
            raise RuntimeError("selector timeout")

        while True:
            try:
                failing_capture()
            except RuntimeError:
                if retries_left(st, "s1", "capture"):
                    bump_retry(st, "s1", "capture")  # count the retry we are about to make
                    continue
                break
        # 1 initial attempt + 2 retries = 3 calls, bounded (no infinite loop)
        self.assertEqual(calls["n"], 3)
        self.assertEqual(st["retry_counts"]["s1"]["capture"], 2)
        self.assertFalse(retries_left(st, "s1", "capture"))

    def test_per_stage_limits_differ(self):
        st = default_state("/tmp/x")
        self.assertEqual(st["max_retries_per_stage"], {"capture": 2, "tts": 2, "render": 1})


class TestSrtTiming(unittest.TestCase):
    def test_cues_use_measured_durations(self):
        scenes = [
            _scene(id="a", duration_sec=3.5),
            _scene(id="b", duration_sec=2.25, narration_vi="Câu hai."),
            _scene(id="c", kind="title", ui_action=None, overlay_text="T", duration_sec=4.0),
        ]
        srt = build_srt(scenes)
        self.assertIn("00:00:00,000 --> 00:00:03,500", srt)
        self.assertIn("00:00:03,500 --> 00:00:05,750", srt)
        self.assertIn("00:00:05,750 --> 00:00:09,750", srt)
        self.assertEqual(srt.count("-->"), 3)
        self.assertAlmostEqual(total_duration(scenes), 9.75)

    def test_planned_fallback(self):
        srt = build_srt([_scene(planned_duration_sec=4.0)])
        self.assertIn("00:00:04,000", srt)


class TestInterruptBeforeSideEffects(unittest.TestCase):
    def test_graph_pauses_at_human_review_with_no_artifacts(self):
        from langgraph.types import Command

        from video_pipeline.graph import build_graph

        with tempfile.TemporaryDirectory() as td:
            workdir = Path(td)
            st = default_state(str(workdir))
            st["topic"] = "Hướng dẫn"
            graph = build_graph()
            config = {"configurable": {"thread_id": "test-interrupt"}}
            result = graph.invoke(st, config)
            interrupts = result.get("__interrupt__")
            self.assertTrue(interrupts, "expected human_review interrupt")
            self.assertEqual(interrupts[0].value["type"], "human_review")
            # No capture/TTS/render artifacts may exist before approval.
            for sub in ("raw", "audio", "segments"):
                self.assertFalse((workdir / sub).exists(), sub)
            self.assertFalse((workdir / "output.mp4").exists())
            self.assertFalse((workdir / "captions.srt").exists())
            # Abort path: still zero artifacts.
            result2 = graph.invoke(Command(resume={"action": "abort"}), config)
            final = graph.get_state(config).values
            self.assertEqual(final.get("review_status"), "aborted")
            self.assertFalse((workdir / "output.mp4").exists())


class TestRemotionAndEdgeTts(unittest.TestCase):
    def test_edge_adapter_defaults(self):
        from video_pipeline.tts import (
            ALT_EDGE_VOICE,
            DEFAULT_EDGE_VOICE,
            EdgeTtsAdapter,
            audio_filename,
        )

        ad = EdgeTtsAdapter()
        self.assertEqual(ad.voice, DEFAULT_EDGE_VOICE)
        self.assertEqual(EdgeTtsAdapter(ALT_EDGE_VOICE).voice, ALT_EDGE_VOICE)
        self.assertTrue(audio_filename("s1", ad).endswith(".mp3"))

    def test_remotion_props_timing_and_staging(self):
        import tempfile

        from video_pipeline.render import build_remotion_props

        with tempfile.TemporaryDirectory() as td:
            root = Path(td)
            clip = root / "c.webm"
            clip.write_bytes(b"x")
            audio = root / "a.mp3"
            audio.write_bytes(b"y")
            scenes = [
                _scene(id="s0", kind="title", ui_action=None, overlay_text="T", duration_sec=2.0),
                _scene(id="s1", ui_clip_path=str(clip), audio_path=str(audio), duration_sec=3.0),
            ]
            props = build_remotion_props(scenes, root / "stage")
            self.assertEqual(props["durationInFrames"], 150)
            self.assertEqual([s["from"] for s in props["scenes"]], [0, 60])
            self.assertIsNone(props["scenes"][0]["clip"])
            self.assertTrue(props["scenes"][1]["clip"].endswith(".webm"))
            self.assertTrue((root / "stage" / Path(props["scenes"][1]["clip"]).name).exists())


if __name__ == "__main__":
    unittest.main()
