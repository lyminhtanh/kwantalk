# 0132 — Recording run-ons are cut into learnable pieces, clips interpolated by character

## Context

A learner reported a tab recording recognised as one English sentence of ~55 words with no
ending punctuation — and the translation one equally long block. It is unusable for
shadowing/listening practice: one sentence is practised as a breath, not a sentence.

The cause was in `src/lib/sentences.ts` on main: `splitLongSentence` (used by
`toTimedSentences` for both tab and microphone/file recordings) only cut a piece over
22 words at a clause boundary (`,`/`;`/`:` or a clause starter) near its middle; with no
such mark it returned the piece whole, however long. Speech recognition often emits long
final segments with no punctuation at all. `liveDisplayPieces` had the same rule, so the
live list also showed one piece.

## Decision

Threshold: **22 words** (`MAX_SENTENCE_WORDS`, unchanged) — the top of the ~20–25-word
shadowing practice range already used across this codebase (ADR 0024 smart split,
`chunksForSpeech`).

`splitLongSentence` now prefers, in order:

1. a sentence end already handled by the caller (`SENTENCE_END`, now also `;` and `·`);
2. a clause boundary nearest the middle — a `,`/`;`/`:`/`·` ending the left word, or a
   clause starter (expanded set: and/but/so/because/which/while/when/if/then/or/nor/yet/
   for/as/that/who/whom/where/after/before/since/although/though/whereas/until/unless);
3. otherwise the plain **word boundary** nearest the middle.

It never cuts mid-word: a spaceless token returns whole. The existing punctuation edits
(closing comma / ending period, capitalisation) are unchanged. `liveDisplayPieces` uses
the same fallback without the edits, so the live transcript matches the stored split.

`toTimedSentences` distributes a segment's span `[previousEnd, atMs]` **linearly by
character position** across its pieces, with boundaries shared between neighbours:
interior pieces touch exactly — no overlap, no gap — so each piece's clip still plays the
matching slice of the original audio. Only the outer padding remains (1 s lead on a
segment's first piece, 0.5 s tail on its last, clamped to the recording). A segment that
splits into several pieces still gets each piece translated on its own (existing
recording-panel behaviour); a single-piece segment keeps its segment translation.

Paste/file text paths already had their own splitting (`cleanPaste`, `smartSplitText`)
and are untouched except that they share `splitLongSentence`, which now also cuts
mark-less over-long lines at word boundaries — the safe direction.

## Consequences

- A 55-word recognised run-on becomes 3+ pieces of ≤22 words, words preserved verbatim
  apart from the split's own comma/period/capital, each with its own translation and a
  clip covering exactly its slice of the original recording.
- A piece with words but no clause mark is now cut at a word boundary instead of staying
  whole; short pieces (≤22 words) and spaceless tokens are unchanged.
- Microphone, tab and audio-file recordings all benefit — they share `toTimedSentences`.
