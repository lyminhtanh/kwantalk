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
        st["aspect"] = "9:16"
        errs = validate_brief(st)
        self.assertTrue(any("topic" in e for e in errs))
        self.assertTrue(any("16:9" in e for e in errs))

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


class TestV2SeedAndLayout(unittest.TestCase):
    def test_seed_fixture_shape(self):
        from video_pipeline.seed import assert_seed_valid, seed_init_script, seed_settings, seed_store
        assert_seed_valid()
        store = seed_store()
        self.assertGreaterEqual(len(store["lessons"]), 2)
        mid = [l for l in store["lessons"] if l["currentIndex"] == 1 and len(l["pairs"]) == 4 and not l["completed"]]
        self.assertTrue(mid)
        self.assertTrue(any(p["difficult"] and p.get("grades") for l in store["lessons"] for p in l["pairs"]))
        self.assertEqual(seed_settings()["uiLang"], "vi"); self.assertEqual(seed_settings()["speakingPrompt"], "off")
        self.assertIn("pimsleur.custom-lessons.v1", seed_init_script())
    def test_default_scenes_purposeful(self):
        from video_pipeline.graph import DEFAULT_SCENES
        self.assertEqual([s["id"] for s in DEFAULT_SCENES], ["s0-hook","s1-open","s2-progress","s3-loop","s4-speed","s5-grade","s6-cta"])
        self.assertTrue(all(s.get("purpose") for s in DEFAULT_SCENES))
        self.assertNotIn("show_sentence_counter", {s.get("ui_action") for s in DEFAULT_SCENES})
        self.assertEqual(validate_script(DEFAULT_SCENES), [])
    def test_render_canvas_169(self):
        from video_pipeline.render import APP_W, H, W
        self.assertEqual((W, H), (1920, 1080)); self.assertLess(APP_W, W)
    def test_remotion_props_carry_highlight(self):
        import tempfile
        from video_pipeline.render import build_remotion_props
        hl = {"x": 10, "y": 20, "width": 30, "height": 40}
        with tempfile.TemporaryDirectory() as td:
            root = Path(td); clip = root/"c.webm"; clip.write_bytes(b"x")
            props = build_remotion_props([_scene(id="s1", ui_clip_path=str(clip), highlight=hl, push_in=True, duration_sec=2.0)], root/"stage")
            self.assertEqual(props["scenes"][0]["highlight"], hl); self.assertTrue(props["scenes"][0]["push_in"])
            self.assertEqual((props["width"], props["height"]), (1920, 1080))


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


class _FakeReviewer:
    """PO-R8 fake: fixed verdicts for agent criteria, with citations."""
    def __init__(self, passed=True, evidence="fake citation: narration"):
        self.passed = passed; self.evidence = evidence; self.calls = 0
    def review(self, brief, scenes):
        self.calls += 1
        return [{"id": cid, "pass": self.passed, "evidence": self.evidence}
                for cid in ("C3", "C4", "C5", "C6", "C7", "C9")]


class TestAgentReviewGate(unittest.TestCase):
    def _state(self, td):
        st = default_state(td); st["topic"] = "Hướng dẫn"; return st

    def test_a_fake_pass_reaches_human_review(self):
        from video_pipeline.graph import build_graph
        with tempfile.TemporaryDirectory() as td:
            g = build_graph(agent_reviewer=_FakeReviewer(True))
            cfg = {"configurable": {"thread_id": "gate-a"}}
            result = g.invoke(self._state(td), cfg)
            self.assertEqual(result["__interrupt__"][0].value["type"], "human_review")
            fin = g.get_state(cfg).values
            self.assertEqual(fin["review_gate"]["verdict"], "pass")
            self.assertEqual(fin["review_gate_passing_hash"], fin["review_gate"]["scenes_hash"])
            self.assertTrue(Path(td, "review-gate-round-1.json").exists())
            self.assertTrue(Path(td, "review-gate-report.json").exists())

    def test_b_machine_fail_vetoes_agent_pass(self):
        from video_pipeline.graph import DEFAULT_SCENES
        from video_pipeline.review_gate import evaluate_review_gate
        with tempfile.TemporaryDirectory() as td:
            st = self._state(td)
            st["scenes"] = [dict(s) for s in DEFAULT_SCENES]
            st["scenes"][1]["ui_action"] = "click the blue button"  # breaks C1
            gate = evaluate_review_gate(st, _FakeReviewer(True))
            self.assertEqual(gate["verdict"], "fail")
            self.assertFalse(next(c for c in gate["criteria"] if c["id"] == "C1")["pass"])

    def test_c_agent_fail_loops_3_rounds_then_escalates_no_capture(self):
        from langgraph.types import Command
        from video_pipeline.graph import build_graph
        with tempfile.TemporaryDirectory() as td:
            fake = _FakeReviewer(False)
            g = build_graph(agent_reviewer=fake)
            cfg = {"configurable": {"thread_id": "gate-c"}}
            result = g.invoke(self._state(td), cfg)
            self.assertEqual(result["__interrupt__"][0].value["type"], "agent_review_exhausted")
            fin = g.get_state(cfg).values
            self.assertEqual(fin["review_gate_round"], 3)
            self.assertGreaterEqual(fake.calls, 3)
            for n in (1, 2, 3):
                self.assertTrue(Path(td, f"review-gate-round-{n}.json").exists())
            result2 = g.invoke(Command(resume={"action": "abort"}), cfg)
            fin = g.get_state(cfg).values
            self.assertIn("agent_review_exhausted", fin.get("error") or "")
            self.assertFalse(Path(td, "raw").exists())
            self.assertFalse(Path(td, "output.mp4").exists())

    def test_d_agent_pass_does_not_auto_approve(self):
        from video_pipeline.graph import build_graph
        with tempfile.TemporaryDirectory() as td:
            g = build_graph(agent_reviewer=_FakeReviewer(True))
            cfg = {"configurable": {"thread_id": "gate-d"}}
            g.invoke(self._state(td), cfg)
            fin = g.get_state(cfg).values
            self.assertEqual(fin["review_gate"]["verdict"], "pass")
            self.assertEqual(fin.get("review_status"), "pending")


if __name__ == "__main__":
    unittest.main()
