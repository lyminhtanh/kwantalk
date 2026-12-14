"""FFmpeg render (PO-A3): normalise per-scene clips to 1920x1080@30 (pillarboxed app region, ADR 0166),
trim/pad each to its measured narration duration, concat, mux narration,
loudness-normalise, burn-in SRT (sidecar SRT written by captions node)."""
from __future__ import annotations

import subprocess
from pathlib import Path

from .state import Scene

W, H, FPS = 1920, 1080, 30
APP_W = 499  # pillarbox width: 390/844*1080, contain never cover


def _run(cmd: list[str]) -> None:
    proc = subprocess.run(cmd, capture_output=True, text=True, timeout=600)
    if proc.returncode != 0:
        raise RuntimeError(f"ffmpeg failed: {proc.stderr.strip()[-1200:]}")


def render(scenes: list[Scene], workdir: Path, srt_path: Path, out_mp4: Path) -> Path:
    seg_dir = workdir / "segments"
    seg_dir.mkdir(parents=True, exist_ok=True)
    seg_files: list[Path] = []
    for i, scene in enumerate(scenes):
        if scene.get("status") == "skipped":
            continue
        clip = scene.get("ui_clip_path")
        audio = scene.get("audio_path")
        dur = float(scene.get("duration_sec") or scene.get("planned_duration_sec") or 3.0)
        seg = seg_dir / f"seg{i:02d}.mp4"
        vf = (
            f"scale={W}:{H}:force_original_aspect_ratio=increase,"
            f"crop={W}:{H},fps={FPS},setsar=1,"
            f"trim=duration={dur:.3f},setpts=PTS-STARTPTS"
        )
        if clip and Path(clip).exists():
            vf += ",tpad=stop_mode=clone:stop_duration=10"
            # tpad before trim is wrong order; rebuild correctly:
            vf = (
                f"scale={APP_W}:{H}:force_original_aspect_ratio=decrease,pad={APP_W}:{H}:(ow-iw)/2:(oh-ih)/2:x=0,"
                f"pad={W}:{H}:0:0,fps={FPS},setsar=1,tpad=stop_mode=clone:stop_duration=10,"
                f"trim=duration={dur:.3f},setpts=PTS-STARTPTS"
            )
            src: list[str] = ["-i", str(clip)]
        else:
            # overlay/title scene: solid background with overlay text
            text = (scene.get("overlay_text") or scene.get("narration_vi") or "").replace("'", "")
            vf = (
                f"scale={W}:{H},fps={FPS},setsar=1,"
                f"drawtext=text='{text}':fontcolor=white:fontsize=42:x=(w-text_w)/2:y=(h-text_h)/2,"
                f"trim=duration={dur:.3f},setpts=PTS-STARTPTS"
            )
            src = ["-f", "lavfi", "-i", f"color=c=0x1a1a2e:s={W}x{H}:r={FPS}"]
        if audio and Path(audio).exists():
            cmd = [
                "ffmpeg", "-y", *src, "-i", str(audio),
                "-filter_complex", f"[0:v]{vf}[v]",
                "-map", "[v]", "-map", "1:a",
                "-c:v", "libx264", "-preset", "veryfast", "-pix_fmt", "yuv420p",
                "-c:a", "aac", "-shortest", str(seg),
            ]
        else:
            cmd = [
                "ffmpeg", "-y", *src,
                "-f", "lavfi", "-t", f"{dur:.3f}", "-i", "anullsrc=r=44100:cl=stereo",
                "-filter_complex", f"[0:v]{vf}[v]",
                "-map", "[v]", "-map", "1:a",
                "-c:v", "libx264", "-preset", "veryfast", "-pix_fmt", "yuv420p",
                "-c:a", "aac", "-shortest", str(seg),
            ]
        _run(cmd)
        seg_files.append(seg)

    concat_list = workdir / "concat.txt"
    concat_list.write_text(
        "".join(f"file '{f.resolve()}'\n" for f in seg_files), encoding="utf-8"
    )
    joined = workdir / "joined.mp4"
    _run([
        "ffmpeg", "-y", "-f", "concat", "-safe", "0", "-i", str(concat_list),
        "-c", "copy", str(joined),
    ])
    out_mp4.parent.mkdir(parents=True, exist_ok=True)
    # Burn-in subtitles + loudness normalise (single audio stream out).
    srt_esc = str(srt_path.resolve()).replace("\\", "/").replace(":", "\\:")
    _run([
        "ffmpeg", "-y", "-i", str(joined),
        "-vf", f"subtitles='{srt_esc}':force_style='FontSize=20,MarginL=540,MarginR=40,MarginV=48,Alignment=2,PrimaryColour=&HFFFFFF,OutlineColour=&H80000000,BorderStyle=1'",
        "-af", "loudnorm=I=-16:TP=-1.5:LRA=11",
        "-c:v", "libx264", "-preset", "veryfast", "-crf", "23", "-pix_fmt", "yuv420p",
        "-c:a", "aac", "-b:a", "128k", str(out_mp4),
    ])
    return out_mp4


def probe_duration(path: Path) -> float:
    proc = subprocess.run(
        ["ffprobe", "-v", "quiet", "-show_entries", "format=duration",
         "-of", "csv=p=0", str(path)],
        capture_output=True, text=True, timeout=60,
    )
    if proc.returncode != 0:
        raise RuntimeError(f"ffprobe failed: {proc.stderr.strip()[:300]}")
    return float(proc.stdout.strip())


def probe_streams(path: Path) -> dict:
    proc = subprocess.run(
        ["ffprobe", "-v", "quiet", "-show_entries",
         "stream=codec_type,width,height", "-of", "json", str(path)],
        capture_output=True, text=True, timeout=60,
    )
    if proc.returncode != 0:
        raise RuntimeError(f"ffprobe failed: {proc.stderr.strip()[:300]}")
    import json

    return json.loads(proc.stdout or "{}")


# --- Remotion render (ADR 0165 reopened) -------------------------------------
# FFmpeg render above remains as fallback (engine="ffmpeg"). Primary path:
# stage clips/audio into remotion/public/stage (gitignored), write props,
# run Remotion CLI, then FFmpeg loudnorm-only pass to the final mp4.

REMOTION_DIR = Path(__file__).resolve().parents[1] / "remotion"


def build_remotion_props(scenes: list[Scene], stage: Path) -> dict:
    """Pure props builder (unit-testable without Remotion installed)."""
    import shutil

    stage.mkdir(parents=True, exist_ok=True)
    out_scenes = []
    start = 0
    for i, scene in enumerate(scenes):
        if scene.get("status") == "skipped":
            continue
        dur = float(scene.get("duration_sec") or scene.get("planned_duration_sec") or 3.0)
        frames = max(1, round(dur * FPS))
        entry: dict = {
            "id": scene.get("id"),
            "kind": scene.get("kind"),
            "narration_vi": scene.get("narration_vi") or "",
            "overlay_text": scene.get("overlay_text"),
            "durationInFrames": frames,
            "from": start,
            "clip": None,
            "audio": None,
            "highlight": scene.get("highlight"),
            "push_in": bool(scene.get("push_in")),
        }
        clip = scene.get("ui_clip_path")
        if clip and Path(clip).exists():
            name = f"clip{i:02d}{Path(clip).suffix}"
            shutil.copyfile(clip, stage / name)
            entry["clip"] = f"stage/{name}"
        audio = scene.get("audio_path")
        if audio and Path(audio).exists():
            name = f"audio{i:02d}{Path(audio).suffix}"
            shutil.copyfile(audio, stage / name)
            entry["audio"] = f"stage/{name}"
        out_scenes.append(entry)
        start += frames
    return {"scenes": out_scenes, "durationInFrames": start, "fps": FPS, "width": W, "height": H}


def render_remotion(scenes: list[Scene], workdir: Path, out_mp4: Path) -> Path:
    import json as _json

    if not (REMOTION_DIR / "node_modules").exists():
        raise RuntimeError(
            "Remotion not installed: run `npm install` in tools/video-pipeline/remotion"
        )
    stage = REMOTION_DIR / "public" / "stage"
    props = build_remotion_props(scenes, stage)
    props_path = workdir / "remotion-props.json"
    workdir.mkdir(parents=True, exist_ok=True)
    props_path.write_text(_json.dumps(props, ensure_ascii=False, indent=2), encoding="utf-8")
    raw_mp4 = workdir / "remotion-raw.mp4"
    cmd = [
        "npx", "remotion", "render", "GuideVideo", str(raw_mp4),
        f"--props={props_path}", "--overwrite",
    ]
    # Remotion's bundled headless-shell setup timed out on this host
    # (30s setup limit); the Playwright full Chromium build works.
    import glob as _glob
    import os as _os

    browser = _os.environ.get("REMOTION_BROWSER_EXECUTABLE") or _os.environ.get(
        "VIDEO_PIPELINE_CHROMIUM"
    )
    if not browser:
        found = sorted(
            _glob.glob(str(Path.home() / ".cache/ms-playwright/chromium-*/chrome-linux64/chrome"))
        )
        browser = found[-1] if found else None
    if browser and Path(browser).exists():
        cmd.append(f"--browser-executable={browser}")
    proc = subprocess.run(cmd, cwd=str(REMOTION_DIR), capture_output=True, text=True, timeout=1200)
    if proc.returncode != 0:
        raise RuntimeError(f"remotion render failed: {(proc.stdout + proc.stderr)[-1500:]}")
    out_mp4.parent.mkdir(parents=True, exist_ok=True)
    _run([
        "ffmpeg", "-y", "-i", str(raw_mp4),
        "-af", "loudnorm=I=-16:TP=-1.5:LRA=11",
        "-c:v", "libx264", "-preset", "veryfast", "-crf", "23", "-pix_fmt", "yuv420p",
        "-c:a", "aac", "-b:a", "128k", str(out_mp4),
    ])
    return out_mp4
