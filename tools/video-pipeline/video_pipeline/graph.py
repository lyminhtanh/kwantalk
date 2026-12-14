"""LangGraph pipeline (PO §2, ADR 0167):
validate_brief -> generate_script -> agent_review (bounded <=3-round
self-check gate, ADR 0167: the one controlled exception to "never loops")
-> human_review INTERRUPT -> validate_script -> plan_capture ->
capture_ui (retry<=2/scene) -> tts_and_captions (retry<=2/scene) ->
assemble/render (retry<=1) -> verify_output -> END.
Exhaustion elsewhere escalates to interrupt.
"""
from __future__ import annotations

from pathlib import Path
from typing import Any

from langgraph.checkpoint.memory import MemorySaver
from langgraph.graph import END, START, StateGraph
from langgraph.types import interrupt

from .captions import build_srt, total_duration
from .state import (
    Scene,
    VideoPipelineState,
    retries_left,
    bump_retry,
    validate_brief,
    validate_script,
)
from .review_gate import AgentReviewer, HeuristicReviewer, evaluate_review_gate
from .tts import audio_filename, select_adapter

# ABCD script (user review 2026-12-14): hook (pain) -> anchored beats ->
# single CTA. Every beat narration names the exact UI element highlighted
# in that scene; callout fills the right panel per beat.
DEFAULT_SCENES: list[Scene] = [
    {"id": "s0-hook", "kind": "title", "narration_vi": "KwanTalk. Nghe nhanh quá nên bỏ lỡ? Ngại mở miệng nói?", "ui_action": None, "overlay_text": "KwanTalk", "planned_duration_sec": 5.0, "status": "pending", "purpose": "ATTENTION hook: brand spoken first, pain question in first 3s; brand name small layer", "highlight": None, "push_in": False, "callout": {"kicker": "NGHE KHÔNG KỊP", "title": "Tiếng Anh trôi qua quá nhanh?", "body": "Nghe 1× khó theo kịp — luyện chậm lại từng câu một."}},
    {"id": "s1-open", "kind": "ui_capture", "narration_vi": "Bấm nút «Phát» để mở bài «Du lịch ở Hà Nội».", "ui_action": "open_practice", "overlay_text": None, "planned_duration_sec": 5.0, "status": "pending", "purpose": "Anchor: Phát button; tap opens seeded lesson", "highlight": None, "push_in": False, "callout": {"kicker": "BƯỚC 1 · MỞ BÀI", "title": "Bấm nút «Phát» ở cuối bài", "body": "Bài «Du lịch ở Hà Nội» đã chờ sẵn trong thư viện của bạn."}},
    {"id": "s2-progress", "kind": "ui_capture", "narration_vi": "Hay quên câu vừa học? Nhìn thanh tiến độ ở trên cùng.", "ui_action": "show_progress", "overlay_text": None, "planned_duration_sec": 5.0, "status": "pending", "purpose": "Anchor: progress bar/counter at top (pain: mau quên)", "highlight": None, "push_in": False, "callout": {"kicker": "ĐỪNG SỢ QUÊN", "title": "Thanh tiến độ trên cùng", "body": "Học tới đâu lưu tới đó — quay lại đúng câu còn dở dang."}},
    {"id": "s3-loop", "kind": "ui_capture", "narration_vi": "Ngại nói? Bấm «Tự lặp» để nghe lại câu này.", "ui_action": "toggle_loop_sentence", "overlay_text": None, "planned_duration_sec": 5.0, "status": "pending", "purpose": "Anchor: Tự lặp button, pressed live (pain: ngại nói)", "highlight": None, "push_in": False, "callout": {"kicker": "LUYỆN NÓI", "title": "Nút «Tự lặp» góc dưới trái", "body": "Câu hiện tại tự phát lại cho tới khi bạn nói thuộc."}},
    {"id": "s4-speed", "kind": "ui_capture", "narration_vi": "Bấm «Tốc độ» rồi chọn 0,75× — giờ nghe chậm rãi.", "ui_action": "set_speed_075", "overlay_text": None, "planned_duration_sec": 5.0, "status": "pending", "purpose": "Anchor: Tốc độ chip; 0,75x state live before caption names it (pain: nghe không kịp 1x)", "highlight": None, "push_in": False, "callout": {"kicker": "NGHE CHẬM LẠI", "title": "0,75× — tốc độ chậm", "body": "Giảm tốc độ để bắt chước từng âm thật rõ ràng."}},
    {"id": "s5-grade", "kind": "ui_capture", "narration_vi": "Nghe xong, bấm «Tôi tự chấm» rồi chọn «Ổn».", "ui_action": "tap_grade_ok", "overlay_text": None, "planned_duration_sec": 5.0, "status": "pending", "purpose": "Anchor: Ổn button at reveal (starts on «Tôi tự chấm»)", "highlight": None, "push_in": False, "callout": {"kicker": "TỰ CHẤM", "title": "«Tôi tự chấm» → «Ổn»", "body": "Nói đúng thì chọn Ổn; chưa đúng, câu sẽ quay lại để ôn."}},
    {"id": "s6-cta", "kind": "title", "narration_vi": "Mở KwanTalk và luyện câu đầu tiên ngay bây giờ.", "ui_action": None, "overlay_text": "Mở KwanTalk và luyện câu đầu tiên ngay bây giờ", "planned_duration_sec": 5.0, "status": "pending", "purpose": "CTA: single call to action, voice + on-screen text in final seconds", "highlight": None, "push_in": False, "cta_text": "Mở KwanTalk và luyện câu đầu tiên ngay bây giờ", "callout": {"kicker": "BẮT ĐẦU NGAY", "title": "Mở KwanTalk và luyện câu đầu tiên ngay bây giờ", "body": "Một câu đầu tiên thôi — bắt đầu ngay bây giờ."}},
]


def _workdir(state: VideoPipelineState) -> Path:
    return Path(state.get("workdir") or "out")


def validate_brief_node(state: VideoPipelineState) -> dict[str, Any]:
    errors = validate_brief(state)
    return {"error": "; ".join(errors)} if errors else {}


def generate_script_node(state: VideoPipelineState) -> dict[str, Any]:
    # Batch 1: no LLM call — the bundled sample script (seeded lesson only).
    scenes = [dict(s) for s in DEFAULT_SCENES]
    return {"scenes": scenes, "review_status": "pending"}



def agent_review_node(state: VideoPipelineState, reviewer: AgentReviewer | None = None) -> dict[str, Any]:
    """Score (brief, scenes) C1-C10. pass -> human_review; fail -> regenerate
    script (bounded); exhausted -> interrupt agent_review_exhausted.
    Never sets review_status=approved (PO-R7); machine criteria veto (PO-R4).
    """
    import json as _json

    reviewer = reviewer or HeuristicReviewer()
    rnd = int(state.get("review_gate_round") or 0) + 1
    max_rounds = int(state.get("review_gate_max_rounds") or 3)
    gate = evaluate_review_gate(state, reviewer)
    if gate["incomplete"]:
        gate2 = evaluate_review_gate(state, reviewer)  # PO-R6: re-ask once for citations
        gate = gate2
    workdir = _workdir(state)
    workdir.mkdir(parents=True, exist_ok=True)
    payload = {"round": rnd, **gate}
    (workdir / f"review-gate-round-{rnd}.json").write_text(
        _json.dumps(payload, ensure_ascii=False, indent=2), encoding="utf-8")
    out: dict[str, Any] = {"review_gate_round": rnd, "review_gate": gate}
    if gate["verdict"] == "pass":
        (workdir / "review-gate-report.json").write_text(
            _json.dumps(payload, ensure_ascii=False, indent=2), encoding="utf-8")
        out["review_gate_passing_hash"] = gate["scenes_hash"]
        return out
    if rnd >= max_rounds:
        (workdir / "review-gate-report.json").write_text(
            _json.dumps(payload, ensure_ascii=False, indent=2), encoding="utf-8")
    return out


def agent_review_escalate_node(state: VideoPipelineState) -> dict[str, Any]:
    # Separate node so round-3 state is checkpointed before this interrupt.
    interrupt({"type": "agent_review_exhausted", "round": state.get("review_gate_round"),
               "review_gate": state.get("review_gate"),
               "instruction": "resume with {action: abort|edit, scenes?: [...]}"})
    return {"error": "agent_review_exhausted: gate failed after max rounds"}


def _route_after_agent_review(state: VideoPipelineState) -> str:
    gate = state.get("review_gate") or {}
    if gate.get("verdict") == "pass":
        return "human_review"
    if int(state.get("review_gate_round") or 0) >= int(state.get("review_gate_max_rounds") or 3):
        return "agent_review_escalate"
    return "generate_script"


def human_review_node(state: VideoPipelineState) -> dict[str, Any]:
    decision = interrupt(
        {
            "type": "human_review",
            "scenes": state.get("scenes", []),
            "instruction": "resume with {action: approve|edit|abort, scenes?: [...]}",
        }
    )
    action = (decision or {}).get("action", "abort")
    if action == "abort":
        return {"review_status": "aborted", "error": "aborted at human_review"}
    out: dict[str, Any] = {"review_status": "approved" if action == "approve" else "edited"}
    if action == "edit" and decision.get("scenes"):
        out["scenes"] = decision["scenes"]
    return out


def validate_script_node(state: VideoPipelineState) -> dict[str, Any]:
    errors = validate_script(state.get("scenes", []))
    return {"error": "; ".join(errors)} if errors else {}


def plan_capture_node(state: VideoPipelineState) -> dict[str, Any]:
    # Phone viewport 390x844 in capture; pillarboxed into 1920x1080 app region at render.
    return {}


def _escalate(scene_id: str, stage: str, err: Exception) -> dict[str, Any]:
    decision = interrupt(
        {
            "type": "retry_exhausted",
            "scene_id": scene_id,
            "stage": stage,
            "error": str(err),
            "instruction": "resume with {action: skip|abort}",
        }
    )
    return decision or {"action": "abort"}


def capture_node(state: VideoPipelineState) -> dict[str, Any]:
    from .capture import capture_scene

    workdir = _workdir(state)
    base_url = state.get("base_url") or "http://127.0.0.1:3210"
    scenes = [dict(s) for s in state.get("scenes", [])]
    for scene in scenes:
        if scene.get("kind") != "ui_capture":
            scene["status"] = "captured"  # overlay/title need no capture
            continue
        while True:
            try:
                clip, highlight, action_at = capture_scene(
                    str(scene.get("ui_action")),
                    workdir / "raw" / scene["id"],
                    base_url,
                )
                scene["highlight"] = highlight
                scene["action_at_sec"] = action_at
                scene["ui_clip_path"] = str(clip)
                scene["status"] = "captured"
                scene["error"] = None
                break
            except Exception as exc:  # noqa: BLE001 - retry/escalate path
                if retries_left(state, scene["id"], "capture"):
                    bump_retry(state, scene["id"], "capture")
                    continue
                decision = _escalate(scene["id"], "capture", exc)
                if decision.get("action") == "skip":
                    scene["status"] = "skipped"
                    scene["error"] = str(exc)
                    break
                return {"error": f"capture exhausted scene={scene['id']}: {exc}", "scenes": scenes}
    return {"scenes": scenes}


def tts_node(state: VideoPipelineState) -> dict[str, Any]:
    adapter = select_adapter()
    workdir = _workdir(state)
    scenes = [dict(s) for s in state.get("scenes", [])]
    for scene in scenes:
        if scene.get("status") == "skipped":
            continue
        text = str(scene.get("narration_vi") or "").strip()
        if not text:
            continue
        while True:
            try:
                out_wav = workdir / "audio" / audio_filename(str(scene["id"]), adapter)
                dur = adapter.synthesize(text, out_wav)
                scene["audio_path"] = str(out_wav)
                scene["voice_sec"] = dur
                # LOCAL RENDER PATCH (uncommitted): hold each UI scene
                # >=1.5x the voice so viewers can follow the tap; SRT and
                # verify use this display duration (voice ends inside it).
                from .render import scene_display_sec

                scene["duration_sec"] = scene_display_sec(scene, dur)
                scene["error"] = None
                break
            except Exception as exc:  # noqa: BLE001
                if retries_left(state, scene["id"], "tts"):
                    bump_retry(state, scene["id"], "tts")
                    continue
                decision = _escalate(scene["id"], "tts", exc)
                if decision.get("action") == "skip":
                    scene["status"] = "skipped"
                    scene["error"] = str(exc)
                    break
                return {"error": f"tts exhausted scene={scene['id']}: {exc}", "scenes": scenes}
    srt_path = workdir / "captions.srt"
    srt_path.parent.mkdir(parents=True, exist_ok=True)
    srt_path.write_text(build_srt(scenes), encoding="utf-8")
    return {"scenes": scenes, "srt_path": str(srt_path)}


def render_node(state: VideoPipelineState) -> dict[str, Any]:
    from .render import render, render_remotion

    workdir = _workdir(state)
    scenes = state.get("scenes", [])
    out_mp4 = workdir / "output.mp4"
    attempts = 0
    while True:
        try:
            if state.get("engine", "remotion") == "remotion":
                render_remotion(scenes, workdir, out_mp4)
            else:
                render(scenes, workdir, Path(state.get("srt_path") or workdir / "captions.srt"), out_mp4)
            return {"output_mp4_path": str(out_mp4)}
        except Exception as exc:  # noqa: BLE001
            bump_retry(state, "_render", "render")
            attempts += 1
            limit = int(state.get("max_retries_per_stage", {}).get("render", 1))
            if attempts <= limit:
                continue
            decision = _escalate("_render", "render", exc)
            if decision.get("action") == "skip":
                return {"error": f"render failed (skipped by human): {exc}"}
            return {"error": f"render exhausted: {exc}"}


def verify_node(state: VideoPipelineState) -> dict[str, Any]:
    from .render import probe_duration, probe_streams

    out = state.get("output_mp4_path")
    if not out or not Path(out).exists():
        return {"error": "verify: output.mp4 missing"}
    expected = total_duration(state.get("scenes", []))
    actual = probe_duration(Path(out))
    streams = probe_streams(Path(out)).get("streams", [])
    audio = [s for s in streams if s.get("codec_type") == "audio"]
    video = [s for s in streams if s.get("codec_type") == "video"]
    problems: list[str] = []
    if abs(actual - expected) > 2.0:
        problems.append(f"duration {actual:.2f}s vs scenes sum {expected:.2f}s")
    if len(audio) != 1:
        problems.append(f"audio streams={len(audio)}, expected 1")
    if not video or (video[0].get("width"), video[0].get("height")) != (1920, 1080):
        problems.append(f"video stream not 1920x1080: {video}")
    if problems:
        interrupt({"type": "verify_failed", "problems": problems,
                   "instruction": "resume with {action: abort}"})
        return {"error": "verify_failed: " + "; ".join(problems)}
    return {}


def build_graph(agent_reviewer: AgentReviewer | None = None):
    g = StateGraph(VideoPipelineState)
    g.add_node("validate_brief", validate_brief_node)
    g.add_node("generate_script", generate_script_node)
    g.add_node("agent_review", lambda s: agent_review_node(s, agent_reviewer))
    g.add_node("agent_review_escalate", agent_review_escalate_node)
    g.add_node("human_review", human_review_node)
    g.add_node("validate_script", validate_script_node)
    g.add_node("plan_capture", plan_capture_node)
    g.add_node("capture_ui", capture_node)
    g.add_node("tts_and_captions", tts_node)
    g.add_node("render_video", render_node)
    g.add_node("verify_output", verify_node)
    g.add_edge(START, "validate_brief")
    g.add_edge("validate_brief", "generate_script")
    g.add_edge("generate_script", "agent_review")
    g.add_conditional_edges("agent_review", _route_after_agent_review, ["human_review", "generate_script", "agent_review_escalate"])
    g.add_edge("agent_review_escalate", END)
    g.add_edge("human_review", "validate_script")
    g.add_edge("validate_script", "plan_capture")
    g.add_edge("plan_capture", "capture_ui")
    g.add_edge("capture_ui", "tts_and_captions")
    g.add_edge("tts_and_captions", "render_video")
    g.add_edge("render_video", "verify_output")
    g.add_edge("verify_output", END)
    return g.compile(checkpointer=MemorySaver())
