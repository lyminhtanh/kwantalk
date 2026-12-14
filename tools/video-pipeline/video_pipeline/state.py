"""Video pipeline state (PO §3). Secrets must never enter this state."""
from __future__ import annotations

from typing import Literal, TypedDict

SceneKind = Literal["ui_capture", "overlay", "title"]
UiAction = Literal[
    "open_practice",
    "show_progress",
    "toggle_loop_sentence",
    "set_speed_075",
    "tap_grade_ok",
    "tap_grade_not_ok",
]
SceneStatus = Literal["pending", "captured", "skipped", "failed"]
ReviewStatus = Literal["pending", "approved", "edited", "aborted"]
Aspect = Literal["9:16", "16:9"]

UI_ACTIONS: frozenset[str] = frozenset(
    {
        "open_practice",
        "show_progress",
        "toggle_loop_sentence",
        "set_speed_075",
        "tap_grade_ok",
        "tap_grade_not_ok",
    }
)
SCENE_KINDS: frozenset[str] = frozenset({"ui_capture", "overlay", "title"})
ASPECTS: frozenset[str] = frozenset({"9:16", "16:9"})
# Batch 1 renders 9:16 only (orchestrator ruling); 16:9 exists in the enum
# for the schema but is rejected by validate_brief until a later batch.
BATCH1_ASPECTS: frozenset[str] = frozenset({"16:9"})

MAX_RETRIES_PER_STAGE: dict[str, int] = {"capture": 2, "tts": 2, "render": 1}


class Scene(TypedDict, total=False):
    id: str
    kind: SceneKind
    narration_vi: str
    ui_action: UiAction | None
    overlay_text: str | None
    planned_duration_sec: float
    duration_sec: float  # measured post-TTS; overwrites planned
    ui_clip_path: str | None
    audio_path: str | None
    status: SceneStatus
    error: str | None
    purpose: str | None
    highlight: dict | None
    push_in: bool
    callout: dict | None
    cta_text: str | None
    action_at_sec: float
    voice_sec: float


class VideoPipelineState(TypedDict, total=False):
    topic: str
    mode: str
    aspect: Aspect
    target_duration_sec: float
    language: str
    source_lesson_id: str | None
    engine: str  # "remotion" primary (ADR 0165 reopened); "ffmpeg" fallback render
    scenes: list[Scene]
    srt_path: str | None
    output_mp4_path: str | None
    retry_counts: dict[str, dict[str, int]]
    max_retries_per_stage: dict[str, int]
    review_status: ReviewStatus
    review_gate_round: int
    review_gate: dict | None
    review_gate_max_rounds: int
    review_gate_passing_hash: str | None
    checkpoint_ref: str | None  # 'checkpoint_id' is a reserved LangGraph channel
    error: str | None
    base_url: str
    workdir: str


def default_state(workdir: str, base_url: str = "http://127.0.0.1:3210") -> VideoPipelineState:
    return {
        "topic": "",
        "mode": "user_guide",
        "aspect": "16:9",
        "target_duration_sec": 30.0,
        "language": "vi",
        "source_lesson_id": "kwankii-sample-v1",
        "engine": "remotion",
        "scenes": [],
        "srt_path": None,
        "output_mp4_path": None,
        "retry_counts": {},
        "max_retries_per_stage": dict(MAX_RETRIES_PER_STAGE),
        "review_status": "pending",
        "review_gate_round": 0,
        "review_gate": None,
        "review_gate_max_rounds": 3,
        "review_gate_passing_hash": None,
        "checkpoint_ref": None,
        "error": None,
        "base_url": base_url,
        "workdir": workdir,
    }


def validate_brief(state: VideoPipelineState) -> list[str]:
    errors: list[str] = []
    if not str(state.get("topic") or "").strip():
        errors.append("topic is required")
    if state.get("mode") not in ("user_guide", "marketing"):
        errors.append(f"mode must be user_guide|marketing, got {state.get('mode')!r}")
    if state.get("aspect") not in ASPECTS:
        errors.append(f"aspect must be one of {sorted(ASPECTS)}, got {state.get('aspect')!r}")
    elif state.get("aspect") not in BATCH1_ASPECTS:
        errors.append("aspect must be 16:9 (V2, ADR 0166)")
    target = state.get("target_duration_sec") or 0
    if not (5 <= float(target) <= 180):
        errors.append(f"target_duration_sec out of range: {target!r}")
    if state.get("language", "vi") != "vi":
        errors.append("language must be 'vi' for batch 1")
    if state.get("engine", "remotion") not in ("remotion", "ffmpeg"):
        errors.append("engine must be 'remotion' (ADR 0165 reopened) or 'ffmpeg' fallback")
    return errors


def validate_script(scenes: list[Scene]) -> list[str]:
    errors: list[str] = []
    if not scenes:
        return ["scenes must be non-empty"]
    seen: set[str] = set()
    for scene in scenes:
        sid = str(scene.get("id") or "")
        if not sid:
            errors.append("scene missing id")
            continue
        if sid in seen:
            errors.append(f"duplicate scene id: {sid}")
        seen.add(sid)
        kind = scene.get("kind")
        if kind not in SCENE_KINDS:
            errors.append(f"{sid}: kind must be one of {sorted(SCENE_KINDS)}, got {kind!r}")
        if not str(scene.get("narration_vi") or "").strip():
            errors.append(f"{sid}: narration_vi must be non-empty")
        action = scene.get("ui_action")
        if kind == "ui_capture":
            if action not in UI_ACTIONS:
                errors.append(f"{sid}: ui_action must be a closed enum value, got {action!r}")
        elif action is not None:
            errors.append(f"{sid}: ui_action only allowed for ui_capture scenes")
        if kind in ("overlay", "title") and not str(scene.get("overlay_text") or "").strip():
            errors.append(f"{sid}: overlay_text required for kind={kind}")
    return errors


def bump_retry(state: VideoPipelineState, scene_id: str, stage: str) -> int:
    counts = state.setdefault("retry_counts", {})
    per_scene = counts.setdefault(scene_id, {})
    per_scene[stage] = int(per_scene.get(stage, 0)) + 1
    return per_scene[stage]


def retries_left(state: VideoPipelineState, scene_id: str, stage: str) -> bool:
    limit = int(state.get("max_retries_per_stage", MAX_RETRIES_PER_STAGE).get(stage, 0))
    used = int(state.get("retry_counts", {}).get(scene_id, {}).get(stage, 0))
    return used < limit
