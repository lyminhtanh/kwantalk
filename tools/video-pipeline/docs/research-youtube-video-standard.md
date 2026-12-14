# Industrial-standard product intro/guide video — research brief

Date: 2026-12-14. Sources: primary official docs only. Each claim cited. **FACT** = stated in source. **INFERENCE** = synthesis/recommendation, not a source claim.

## 1. YouTube 16:9 delivery specs — FACT

- Standard aspect ratio on computer is 16:9; player adapts to video/device. Avoid baked-in padding/black bars — interferes with dynamic player sizing. [YouTube Help — Video resolution & aspect ratios](https://support.google.com/youtube/answer/6375112)
- Encode tiers: 3840x2160 (4K), 2560x1440, 1920x1080, 1280x720, 854x480, 640x360. [same](https://support.google.com/youtube/answer/6375112)
- Container MP4, moov/Fast Start, no Edit Lists; video H.264 High Profile, progressive (no interlace), 2 consecutive B-frames, closed GOP = half frame rate, CABAC, variable bitrate, 4:2:0 chroma. [YouTube Help — Recommended upload encoding settings](https://support.google.com/youtube/answer/1722171)
- Frame rate: upload at recorded rate; common 24/25/30/48/50/60 fps. Deinterlace before upload (1080i60 → 1080p30). [same](https://support.google.com/youtube/answer/1722171)
- SDR upload bitrates: 1080p 8 Mbps (12 HFR), 1440p 16 (24 HFR), 2160p 35–45 (53–68 HFR), 720p 5 (7.5 HFR). Audio stereo 384 kbps, 48 kHz, AAC-LC/Opus. [same](https://support.google.com/youtube/answer/1722171)
- SDR colour: BT.709 (TRC/primaries/matrix); unspecified → BT.709 assumed; full→limited range conversion; RGB matrix not recommended. [same](https://support.google.com/youtube/answer/1722171)

## 2. Captions / subtitles — FACT

- Subtitle/caption files = spoken text + timestamps for display; some carry position/style, useful for deaf/hard-of-hearing viewers. Upload with or without timing; auto-sync from transcript in spoken language. [YouTube Help — Add subtitles & captions](https://support.google.com/youtube/answer/2734796)
- Remotion captions are TypeScript `Caption` objects; style with HTML/CSS; import .srt/.vtt, transcribe, display, edit page breaks, export as burned-in or .srt. [Remotion Docs — Captions](https://www.remotion.dev/docs/captions)
- edge-tts CLI: `--write-media hello.mp3 --write-subtitles hello.srt`; voices via `--list-voices`/`--voice <neural>`; adjust `--rate/--volume/--pitch`; no Edge/API key needed; custom SSML not supported. [edge-tts README](https://github.com/rany2/edge-tts)

## 3. Screen capture (Playwright) — FACT

- Video recording off by default; modes: off/on/retain-on-failure/on-first-retry. Saved on context close. [Playwright Docs — Videos](https://playwright.dev/docs/videos)
- Video size defaults to viewport scaled to fit 800x800; set viewport to desired video size. Annotated actions: element outline + title subtitle, duration default 500ms; test annotation configurable level/position/fontSize. [same](https://playwright.dev/docs/videos)
- Screenshots: `page.screenshot({path})`, `fullPage:true` for full scrollable page, buffer capture for post-processing, element screenshot via locator. Format/clip/quality params available. [Playwright Docs — Screenshots](https://playwright.dev/docs/screenshots)

## 4. INFERENCE — pipeline design (not source claims)

- **Canvas:** 1920x1080 (1080p) 30fps SDR BT.709, H.264 ≥8 Mbps, AAC 48kHz stereo. 4K/1440p only if UI text would be illegible after zoom — source offers no such rule; this is a legibility trade-off.
- **Safe areas:** No official YouTube safe-area rectangle was found in the fetched Help pages. Inference: keep critical UI + burned captions inside ~90% width / ~85% height; reserve bottom strip (~10-12% of frame height) for burned captions, and shift/pan the demo UI up so captions never cover the control being narrated. Verify on mobile crops before publish.
- **Captions:** Ship BOTH burned-in Remotion captions (sync guaranteed, styling controlled) AND a YouTube-uploaded .srt/.vtt sidecar (accessibility, translation, search). Burned-in alone loses accessibility; sidecar alone risks player placement over UI.
- **Per-shot camera:** One shot = one narration sentence/clause. Precompute (a) full-frame establishing, then (b) punch-in zoom (1.5–2.5×) centred on target element, (c) highlight ring/mask dimming surroundings, (d) slow pan only between related elements. Hold each shot ≥ caption duration + 0.5s settle; ease transitions, no constant motion.
- **Capture:** Prefer Playwright screenshots (deterministic, fullPage/element/clip, buffer for processing) over live-recording for intro/guide videos; use recording only when motion/interaction itself is the content. Seed demo data BEFORE capture (deterministic fixture: realistic library, completed onboarding, representative content states) so frames never show empty/loading/error states; capture at 2× deviceScaleFactor then downscale for crisp text.
- **Voice/sync:** Generate narration with a neural edge-tts voice (e.g. vi-VN-HoaiMyNeural per project preference — not verified in fetched docs; verify via `--list-voices`), emit .srt from same run, drive Remotion shot timing from SRT timestamps so subtitle↔screenshot sync is data-driven, not hand-timed.
- **QC checklist:** ffprobe codec/res/fps/bitrate; loudness check; caption not overlapping highlighted control (sample frames per shot); text legible at 360p proxy; no loading spinners, scrollbars surprises, or personal data in frames.

## Unknowns / gaps
- No official YouTube burned-caption safe-area spec found in primary Help pages fetched — treat §4 margins as inference to validate per-device.
- NN/g video-usability URL guessed in brief returned 404; no claim taken from it. Re-verify before citing usability heuristics.
