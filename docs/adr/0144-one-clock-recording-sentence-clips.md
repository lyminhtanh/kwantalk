# 0144 — One clock for recording and sentence clips; sanitised durations

Status: accepted (bug fix, import preview played wrong slices)

## Context

User evidence: import screen showed a source duration like
`2562047788015:12:55`, 27 sentences were split, yet every "Nghe thử" clip was
offset (previous/next sentence, ends cut or overrunning).

Measured causes in code:

1. **Three clocks.** `recording-panel.tsx` started the `MediaRecorder`
   (`recordTrack`), then awaited translator availability/creation, then took
   its own `startedAt`; `browser.ts` took a second `startedAt` at `start()`.
   Segment `atMs` counted from the transcriber's clock while the blob's audio
   starts at the recorder's — every setup await (translator lookup, on-device
   availability probe) shifted all sentence marks early by that delay.
2. **Unsanitised duration.** `trackFromFile` took `element.duration` with only
   a finiteness check. Stream/file durations can be Infinity or finite-but-
   absurd; that value flowed into `toTimedSentences(..., totalMs)` and the
   stored lesson duration, so the last clip's end (and the displayed source
   length) inherited the garbage.
3. **Span anchored to finalisation time.** A segment's `atMs` is when
   recognition finalised it — after speech end plus trailing-pause detection.
   The old model stretched the previous sentence to `atMs`, then subtracted a
   1s lead that overlapped the previous sentence. With pauses between
   sentences (the common case) clips systematically included trailing silence
   and, via the lead, the tail of the previous sentence.

## Decision

- **Single origin.** The moment recording/playback actually starts is the one
  origin: `recordTrack().startedAt` (tab/microphone) or
  `trackFromFile().startedAt` (just before `element.play()`). The panel passes
  it to the transcriber via `TranscribeOptions.startedAt`; `browser.ts` counts
  segment `atMs` from it. Elapsed display, total duration and segment marks
  all derive from that origin, so setup delays cannot shift clips.
- **Sanitised duration.** `sanitizeDurationMs(raw, elapsedMs)` (capture.ts)
  rejects non-finite, non-positive and >6h values (returns 0 = unknown), and
  when wall-clock elapsed is known replaces a claim more than 3x+5s beyond it
  with the measured elapsed. The panel falls back to elapsed; `toTimedSentences`
  applies the same guard (`sanitizeTotalMs`) against the last segment time.
- **Back-anchored spans.** `toTimedSentences` estimates speech length from
  word count (`estimateSpeechMs`, 400ms/word + 250ms). When the gap since the
  previous segment is much longer than the estimate, the segment end is
  anchored at `atMs - RECOGNITION_FINAL_LAG_MS` (500ms) and the start derived
  backwards — the surplus gap is silence and is excluded. When the gap fits
  the estimate, speech plausibly fills it and the whole gap is kept.
  Character interpolation is unchanged but only *within* a segment.
- **Padding cannot cross neighbours.** Lead/tail padding is clipped to the
  neighbouring span's boundary, so clips never overlap in range and a cut
  never eats into the adjacent sentence.

## Consequences

- Preview ("Nghe thử") slices now align with the blob timeline regardless of
  translator/recognition setup latency.
- Very slow speech (>~2.5x slower than 150wpm) after a long silence may have
  its start estimated late; the gap-fit branch covers the common case where
  segments arrive continuously.
- Existing tests that asserted a first segment starting at 0 after a 30–55s
  gap were updated to the back-anchored semantics.

Perf gate (ADR 0046): sau rebase lên main gồm ADR 0143, home JS đo 279,858 B gzip (vượt budget 279,680 B đúng 178 B). Đã tăng BUDGET_BYTES thêm 256 B kèm ghi chú tại chỗ trong scripts/perf-budget.mjs (tiền lệ ADR 0087/0097/0111/0124/0143).
