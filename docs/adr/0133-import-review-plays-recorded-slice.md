# 0133 — Import review previews the just-recorded audio, not TTS

## Context

After recording from a tab/microphone/file, the learner lands on the review screen in
`/import` ("Nghe thử" / "Dừng nghe thử", per-sentence listen buttons) **before** saving
the lesson. There, `playDraft` and `playPair` spoke every sentence with `speakText`
(TTS): the player was machine-voiced exactly when the learner wanted to check the
recording they had just made. The recorded blob existed only in the create-lesson
session state (`recording.blob`); it has no `lessonId`, so the saved-lesson clip path
(`playClipAwaitable`, ADR 0074/0132) could not reach it.

## Decision

`speakPreviewPair` in the import page tries the pair's clip first: when a recording is
attached and the pair carries a clip (mapped by content in `buildPreview`, ADR 0132),
it plays `playBlobClipAwaitable(recording.blob, pair.clip)` — the same awaitable,
seek-after-metadata slice playback as the lesson player, sourced from the in-memory
blob. TTS remains the per-sentence fallback for pairs without a clip. `stopDraft`
now also calls `stopSourceAudio()`, so "Dừng nghe thử" stops a playing slice (and its
await resolves as played, so no TTS leaks after the stop).

`source-audio.ts` gains `playBlobClipAwaitable(blob, clip, rate)`; `playClipAwaitable`
is now a thin `getAudio(lessonId)` lookup over it.

No storage, backup, or i18n change.
