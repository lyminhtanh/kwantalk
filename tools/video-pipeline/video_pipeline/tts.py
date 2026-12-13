"""Server-side TTS behind a small interface.

Primary (ADR 0165 reopened): Edge TTS neural Vietnamese voices
(vi-VN-HoaiMyNeural default, vi-VN-NamMinhNeural alternate) — no API
key, no cost. espeak-ng remains a local fallback adapter only
(select via VIDEO_TTS=espeak); it is never silently substituted when
the edge network fails, so a bad/network-less run fails loudly.
Measured audio duration (ffprobe/WAV) always drives captions.
"""
from __future__ import annotations

import asyncio
import os
import subprocess
import wave
from pathlib import Path
from typing import Protocol

DEFAULT_EDGE_VOICE = "vi-VN-HoaiMyNeural"
ALT_EDGE_VOICE = "vi-VN-NamMinhNeural"


class TTSAdapter(Protocol):
    def synthesize(self, text_vi: str, out_path: Path) -> float:
        """Write audio for text_vi; return measured duration in seconds."""
        ...


def _probe_duration(path: Path) -> float:
    proc = subprocess.run(
        ["ffprobe", "-v", "quiet", "-show_entries", "format=duration",
         "-of", "csv=p=0", str(path)],
        capture_output=True, text=True, timeout=60,
    )
    if proc.returncode != 0:
        raise RuntimeError(f"ffprobe failed for {path}: {proc.stderr.strip()[:300]}")
    return float(proc.stdout.strip())


class EdgeTtsAdapter:
    """edge-tts neural voice; writes MP3 to out_path (any extension)."""

    def __init__(self, voice: str | None = None):
        self.voice = voice or os.environ.get("VIDEO_TTS_VOICE") or DEFAULT_EDGE_VOICE

    def synthesize(self, text_vi: str, out_path: Path) -> float:
        import time

        import edge_tts  # ImportError propagates: no silent fallback.

        out_path.parent.mkdir(parents=True, exist_ok=True)
        last_exc: Exception | None = None
        # Edge endpoint rate-limits bursts (ConnectionClosedBeforeAudio);
        # spaced retries succeed. Errors still propagate after exhaustion.
        for attempt in range(6):
            try:
                communicate = edge_tts.Communicate(text_vi, self.voice)
                asyncio.run(communicate.save(str(out_path)))
                if out_path.exists() and out_path.stat().st_size > 0:
                    dur = _probe_duration(out_path)
                    if dur > 0:
                        return dur
                raise RuntimeError("edge-tts produced no audio")
            except Exception as exc:  # noqa: BLE001 - retry then propagate
                last_exc = exc
                if out_path.exists():
                    out_path.unlink()
                if attempt < 5:
                    time.sleep(20 * (attempt + 1))
        raise RuntimeError(
            f"edge-tts failed after retries (voice={self.voice}): {last_exc}"
        ) from last_exc


class EspeakNgAdapter:
    """Local fallback only (VIDEO_TTS=espeak). Writes WAV."""

    voice = "vi"

    def synthesize(self, text_vi: str, out_wav: Path) -> float:
        out_wav.parent.mkdir(parents=True, exist_ok=True)
        proc = subprocess.run(
            ["espeak-ng", "-v", self.voice, "-s", "150", "-w", str(out_wav), text_vi],
            capture_output=True, text=True, timeout=120,
        )
        if proc.returncode != 0 or not out_wav.exists():
            raise RuntimeError(f"espeak-ng failed ({proc.returncode}): {proc.stderr.strip()[:300]}")
        with wave.open(str(out_wav), "rb") as wf:
            frames, rate = wf.getnframes(), wf.getframerate()
            if frames == 0 or rate == 0:
                raise RuntimeError("espeak-ng produced empty audio")
            return frames / float(rate)


def select_adapter(state_engine: str | None = None) -> TTSAdapter:
    """VIDEO_TTS=edge (default) | espeak. Never masks edge failures."""
    choice = (os.environ.get("VIDEO_TTS") or "edge").lower()
    if choice == "espeak":
        return EspeakNgAdapter()
    if choice == "edge":
        return EdgeTtsAdapter()
    raise RuntimeError(f"unknown VIDEO_TTS={choice!r} (edge|espeak)")


def audio_filename(scene_id: str, adapter: TTSAdapter) -> str:
    return f"{scene_id}.mp3" if isinstance(adapter, EdgeTtsAdapter) else f"{scene_id}.wav"


def measure_wav_duration(path: Path) -> float:
    with wave.open(str(path), "rb") as wf:
        return wf.getnframes() / float(wf.getframerate())
