# 0054 — Auto-loop toggle for the current sentence on the stage transport

Status: accepted (2026-12-09)

Amends: ADR 0052 (one-touch replay of the current sentence)
Supersedes: the "Deliberately NOT an auto-loop toggle" paragraph of ADR 0052

Context: ADR 0052 added a momentary one-touch replay (↻) and explicitly ruled
out an auto-loop state. A cross-platform familiarity review (ELSA/YouTube
habits) found replay-by-hand every time is the largest remaining gap for
pronunciation shadowing: learners tap replay continuously instead of turning
a loop on once.

Decision:

- A toggle button (🔁, accessible name `player.loopSentence` —
  "Tự lặp câu này" / "Loop this sentence automatically",
  `data-testid="stage-loop-sentence"`) sits beside the ADR 0052 replay button
  on every stage transport row (stopped, playing, reveal). It is a stage-only
  control: the mini player row is already full at 390px, so no mini toggle.
- On-state is visible two ways: token ink background via the global
  `[aria-pressed="true"]` rule, and `aria-pressed` itself. Target is the
  `icon-btn` token (≥48px). Off = today's behaviour exactly (ADR 0052 replay).
- Behaviour while on: after the current pair finishes its listen→speak
  cycle, the same pair restarts at the current rate/mode — the stored index
  never moves. The self-grade/reveal still runs once, after the loop is
  switched off. Loop state is playback-local (`loopCurrent` in providers,
  mirrored in a ref the playback loop reads), never persisted.
- Stop conditions: toggling off (takes effect at the end of the current
  cycle), changing sentence (prev/next/seek → `goTo` clears the loop), or
  stopping/closing the player (`stopPlayback`/`closeActiveLesson` clear it).
- Also in this change: the hold-to-grade hint moves to directly under the
  sentence area in the reveal phase and uses plain words ("Giữ tay ở đây một
  lúc để xem điểm" / "Hold here for a moment to see your score") at the body
  token size (`.hold-hint`), replacing the jargon "dừng đếm" wording. Seek,
  self-grade timing and pause seconds are untouched.

Consequences: ELSA-style "loop this sentence and shadow it" is one toggle on
the main stage, clearly on/off, auto-cleared on navigation/close; the
one-touch replay from ADR 0052 is unchanged. No persisted state, no mini
crowding at 390px.
