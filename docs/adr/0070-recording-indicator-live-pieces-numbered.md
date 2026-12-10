# 0070 — Recording in progress: unmistakable indicator, neutral stop, live pieces numbered

Status: accepted (2026-12-10)

Context: A PO/UX walk of the record tab (origin/main `e7f11a3`, §2 and §4)
found the one moment a learner most needs certainty was the least clear:
while recording there was only the elapsed clock on a red-bordered stop
button — `danger` styling reads as warn/delete, dangerous to a beginner who
may hesitate to press it — and no "we are listening" signal at all. The live
transcript was one scrolling block per recognition segment, so a segment
holding two sentences read as one wall of text. Separately, nothing stopped
an older lesson's TTS from playing into a microphone recording, and the
mini-player was never touched by the recording panel.

Decision:

- While recording, a status indicator sits beside the stop button: a
  `var(--danger)` dot plus the text `Đang ghi…` (`role="status"`, test id
  `recording-indicator`). The dot pulses only under
  `@media (prefers-reduced-motion: no-preference)`; with reduced motion it
  stands still. The elapsed clock in the stop button label is unchanged.
- The stop button drops the `danger` class (red border/text) for the plain
  `.btn` style on existing design tokens: stopping is a safe, deliberate
  action, not a destructive one.
- The live transcript renders finished segments as numbered pieces
  (`<ol class="live-list">`, CSS counters, `data-testid="live-item"` per
  piece): `liveDisplayPieces` in `src/lib/sentences.ts` splits at real
  sentence ends and, for a piece over 22 words, at the clause boundary
  nearest its middle — display-only. Unlike `splitLongSentence` it adds no
  comma/period and no capitalisation, so no words or punctuation are
  invented live; a piece with no clause boundary stays one numbered item.
  A segment's live translation stays attached to its first piece. The
  stored lesson still comes from `toTimedSentences` at stop (ADR 0023
  no-AI split), unchanged.
- `begin("tab" | "microphone")` calls the provider's existing
  `stopPlayback()` before opening tab/microphone audio, so app playback
  cannot bleed into a capture. `begin("file")` does not stop playback. The
  mini-player is not hidden or moved (its `above-mini` save-bar handling is
  unchanged); it simply shows as paused.

Consequences: the recording e2e asserts the indicator is visible, the stop
button carries no `danger` class, the first tab segment renders as two
numbered live items during recording, and starting a microphone recording
while the sample lesson plays cancels speech while the mini-player stays
mounted. Unit tests cover `liveDisplayPieces` (sentence split, long-piece
clause cut without invented punctuation, boundary-less piece kept whole).
