"""SRT building from measured (post-TTS) scene durations."""
from __future__ import annotations

from .state import Scene


def _ts(seconds: float) -> str:
    seconds = max(0.0, float(seconds))
    ms_total = int(round(seconds * 1000))
    h, rem = divmod(ms_total, 3_600_000)
    m, rem = divmod(rem, 60_000)
    s, ms = divmod(rem, 1000)
    return f"{h:02d}:{m:02d}:{s:02d},{ms:03d}"


def build_srt(scenes: list[Scene]) -> str:
    """One cue per scene with narration, timed by measured duration_sec.

    Scenes without measured duration fall back to planned_duration_sec.
    """
    lines: list[str] = []
    cursor = 0.0
    cue = 0
    for scene in scenes:
        text = str(scene.get("narration_vi") or "").strip()
        dur = float(scene.get("duration_sec") or scene.get("planned_duration_sec") or 0.0)
        if text and dur > 0:
            cue += 1
            lines.append(
                f"{cue}\n{_ts(cursor)} --> {_ts(cursor + dur)}\n{text}\n"
            )
        cursor += dur
    return "\n".join(lines) + ("\n" if lines else "")


def total_duration(scenes: list[Scene]) -> float:
    return sum(
        float(s.get("duration_sec") or s.get("planned_duration_sec") or 0.0)
        for s in scenes
    )
