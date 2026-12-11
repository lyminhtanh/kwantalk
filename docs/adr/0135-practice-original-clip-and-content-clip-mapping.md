# 0135 — Practice screen plays the recorded clip; import maps clips by content

## Context

A learner reported that rehearsal ("Luyện câu khó" / the ôn tập screen) spoke with the
machine voice even for lessons built from their own recording, while the lesson player
(ADR 0074) played the original clips. Tracing `origin/main`:

- The lesson player (`src/app/providers.tsx` `tryPlayClip`) tries `pair.clip` first —
  but the practice screen (`src/app/practice.tsx`) never did: every model-answer play
  went straight to `speakText` (TTS). That alone explains the report.
- Secondary silent fall-throughs to TTS existed around it:
  - `hasRecordingCacheRef` cached a `false` from `hasSourceAudio`. The recording is
    saved asynchronously right after its lesson (`keepRecording` in import), so a
    first play racing that write cached "no recording" for the whole page session.
  - `playClipAwaitable` sought `currentTime` on a fresh `Audio` before
    `loadedmetadata`; the seek can be dropped (or `play()` reject), and the caller's
    catch falls back to TTS.
  - Import assigned clips only when `pairs.length === recording.sentences.length`
    (bare index). Cleanup (`cleanPaste`) splitting or merging lines made the counts
    differ and dropped **every** clip, with one transient notice.

## Decision

1. **Practice tries the clip first.** `practice.tsx` speaks its model answer through
   `speakModel`, which — when `originalFirst` is on, the pair has a clip, and the
   lesson has source audio — plays `playClipAwaitable(lessonId, pair.clip, rate)`;
   TTS is only the per-sentence fallback, exactly the lesson player's rule (ADR 0074).
   Clip audio is stopped wherever speech is cancelled (skip/grade/close/restart).
2. **Never cache a negative recording check.** Only `true` is memoized in
   `hasRecordingCacheRef`; a `false` is re-checked next play (the write may land late).
3. **Seek after metadata.** `playClipAwaitable` waits for `loadedmetadata`
   (3 s guard) before seeking when `readyState === 0`.
4. **Import maps clips by content.** New pure `clipsForPairs` (`refine-core.ts`):
   pairs are matched in order against the next 1–3 timed sentences by normalized
   words (punctuation/case-insensitive), covering split/merged lines; a split source
   sentence hands consecutive pairs its word-share sub-spans. Unmatched pairs get no
   clip (honest TTS) rather than a wrong-index clip. The refine path keeps
   `clipsForRefined` (word-position approximation for AI-rewritten text).

No storage, backup, or i18n change.
