# ADR 0055 — Paste copied subtitles (SRT/VTT) into the existing text path; no “from link” fetching

Status: accepted (2026-12-09)

## Context

Learners asked to “paste a link and get the lesson”. The repo has no subtitle-fetching code, the app is local-first with no KwanTalk server to fetch through, and fetching YouTube/podcast captions from the browser or a self-hosted Worker is the most fragile path available (CORS, bot walls, ToS, quota). ADR 0006 already keeps speech recognition on-device.

## Decision

- **No URL fetching in this release.** No subtitle/audio/video download, no Worker transcription, and no UI wording promising “paste a link”. `/terms` is unchanged because the new path adds no off-device flow.
- The existing paste path (`cleanPaste` / `smartSplitText`, local and offline) now recognises SRT/VTT the learner copied themselves: cue numbers, `-->` timestamp lines, the `WEBVTT` header and HTML tags inside cues (`<i>`, `<b>`, …) are stripped in `stripSubtitleCues` (`src/lib/clean.ts`).
- Cues broken mid-sentence (previous cue not ending in sentence punctuation) are joined to the next cue before the existing sentence splitting, so they preview as one sentence.
- A one-line hint on the main Thêm bài path (not behind “Tuỳ chọn nâng cao”) tells learners to copy subtitles from the video (“… → Mở bản chép lời”) and paste them into the same box. It never promises link fetching.
- Tab/mic recording (10 minutes, ADR 0006) is unchanged for clips without subtitles. Save/record flows are unchanged.

## Consequences

- Pasting a copied SRT/VTT yields a preview fully offline; the 4,000-char Worker limit still applies only to the optional AI-refine path, never to local preview.
- Revisit link-based import only when a legitimate, stable transcript source exists (e.g. a feed that publishes its own transcript) and an executable Worker model for it.

## Acceptance (measured by tests)

Sample SRT fixture (60 sentences, 61 cues, cue 10 split mid-sentence, `<i>` tags): 0 output lines contain `-->` or a pure cue number, the split cue previews as one sentence, and ≥95% of sentences are ≤22 words. See `src/lib/clean.test.mjs` and `e2e/fixtures/sample.srt`.
