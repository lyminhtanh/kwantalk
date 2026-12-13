# Video guide pipeline (tracer bullet)

Python LangGraph pipeline that renders a ~30s, 9:16 user-guide video from a
script: `validate_brief → generate_script → human_review (INTERRUPT) →
plan_capture → capture_ui (Playwright, real app UI) → tts_and_captions
(edge-tts neural vi) → assemble/render (Remotion, styled caption band +
sidecar SRT) → verify_output (ffprobe)`.

Tooling-side only — never imported by `src/app/*`. Outputs and raw captures
are gitignored and never committed. Secrets never enter the pipeline state.

## Prerequisites

- Python 3.11+, `ffmpeg`/`ffprobe`
- Repo dev server (the CLI can start it): Node deps installed at repo root
- Python deps: `pip install -r requirements.txt` plus Playwright browsers
  (`playwright install chromium`)
- Remotion deps: `cd remotion && npm install` (pinned remotion/@remotion/cli
  4.0.549). On this host the renderer auto-detects the Playwright Chromium
  build as `--browser-executable` (override: `REMOTION_BROWSER_EXECUTABLE`).
- TTS: edge-tts neural voices need network access to the Edge speech service
  (no key/cost). Default voice `vi-VN-HoaiMyNeural`; alternate
  `vi-VN-NamMinhNeural` via `VIDEO_TTS_VOICE`. The endpoint rate-limits
  bursts, so the adapter retries with backoff. espeak-ng (voice `vi`) remains
  a manual local fallback only: `VIDEO_TTS=espeak`.

## Run

```bash
cd tools/video-pipeline
python -m video_pipeline.cli --workdir out --start-dev-server --approve
# or resolve review interactively via a JSON state file:
#   {"action":"approve"} | {"action":"edit","scenes":[...]} | {"action":"abort"}
python -m video_pipeline.cli --workdir out --review-file review.json
```

`human_review` is a hard LangGraph interrupt: no capture/TTS file is created
before approval. The draft scenes are written to `out/review-scenes.json` at
the interrupt. Capture runs against a local dev server seeded with the bundled
sample lesson (`kwankii-sample-v1`) only — no real user data.

Outputs land in `--workdir` (default `out/`, gitignored):
`output.mp4` (720×1280, 9:16, 1 audio stream, loudness-normalised),
`captions.srt` (sidecar; cues timed by measured TTS durations; Remotion also
burns the same narration as a styled caption band),
`raw/` captures, `audio/` mp3s, Remotion props/staging under
`remotion/public/stage/` (gitignored).

## Render engines

- `state.engine="remotion"` (default, ADR 0165 reopened): Remotion renders
  captured clips full-bleed with a token-styled caption band (~48px at 720
  wide, semi-opaque background, colours mirrored from `src/lib/brand.ts`
  dark palette), a title scene, and an optional per-scene highlight box via
  props. FFmpeg is used only for the final loudnorm pass.
- `state.engine="ffmpeg"` (fallback): the original FFmpeg concat + SRT
  burn-in path, kept for emergencies.

## License note (Remotion)

Remotion is source-available under the Remotion License: free for
individuals/small teams under its terms; larger commercial use requires a
paid license. This pipeline is internal local tooling and does not ship a
Remotion runtime to end users, so there is no cost at the current scale —
re-evaluate before any large-scale commercial production use.

## Tests

```bash
python -m unittest discover -s tests -v
```

Covers script/brief validation, per-scene retry bounds (forced-failure),
SRT timing from measured durations, interrupt-before-side-effects, the
edge-tts adapter defaults, and Remotion props timing/staging.

## Not in this batch

Publishing/upload/scheduling, batch rendering, 16:9, marketing scenes
beyond title/overlay, in-app entry point, CI runs of the pipeline
(local/manual only). Animated overlays beyond the caption band/title and
optional highlight box are future work.
