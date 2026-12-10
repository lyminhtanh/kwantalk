# 0074 — Original recording first in the learning flow

Status: accepted (2026-12-10). First slice; PO source `result.txt` (subagent 6f7f6cbd180290bb).

## Decision

1. **Clip-first playback.** In `playPairs`, a step whose text is the sentence's practice-language
   text (`stepIsPracticeSentence`) plays the recorded clip (`pair.clip`) before TTS. This covers
   listen/model steps, difficult-pair practice and review through the shared `playPairs` path,
   and `replayCurrent` uses the same clip-first helper. Meaning-language steps stay TTS — the
   recording does not contain the translation. No clip+TTS overlap for one sentence.
2. **Awaitable clip.** `playClipAwaitable` seeks to `clip.startMs`, sets `playbackRate` to the
   current rate, and resolves at `endMs`/ended; `stopSourceAudio()` cancels and resolves the
   pending wait. The step promise therefore ends when the audible clip ends at 0.75×/1.25×.
3. **Fallback stays inside the step.** Missing recording, missing clip, or a playback error drops
   to `speakWithFallback` for that step only (clip errors are caught in `tryPlayClip`, never
   reaching the outer playback catch; TTS failures keep the ADR 0066 behaviour). A single one-line notice
   (`notice.clipFallback`, "Câu này chưa có giọng ghi âm, đang phát giọng đọc") is shown at most
   once per playback session.
4. **Global toggle.** "Nghe giọng ghi âm trước" / "Hear the recording first" in Settings,
   default on, persisted in `SETTINGS_KEY` like `keepAwake`/`speaking`. Off = 100% TTS in the
   learning flow. The manual 🎧 button in the Library is unchanged.
5. **Editing english drops the clip.** `editPairText`: editing `english` deletes `clip`
   (old audio no longer matches the words); editing `vietnamese` keeps it. Progress fields are
   cleared either way, as before.
6. **Stop stops the clip.** `stopPlayback` (and starting a new playback run) calls
   `stopSourceAudio()`, so no clip audio survives a stop. Speaking check scoring and the
   mini-player/MediaSession UI are unchanged.

## Consequences

- Clips are anchored to the pair object (`startMs`/`endMs` absolute), so delete/undo/move stay safe.
- Replacing a recording or duplicating a lesson can leave clips pointing at audio that is not
  there; those fall back to TTS under rule 3. No per-lesson override in this slice.

## Verification limits

Ear-verification of real `startMs`/`endMs` cut points and of `playbackRate` naturalness is not
possible in the headless CI environment; covered instead by unit timing tests and Playwright
tests with a mocked `Audio` element and fixture clips. Real-device listening remains a manual
check before release.
