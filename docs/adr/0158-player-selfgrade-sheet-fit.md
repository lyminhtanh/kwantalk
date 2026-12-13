# ADR 0158: Listen-only self-grade window and playback-settings sheet fit

Status: accepted (2026-12-13, from audits B-player and C-schedule)

## Context
Audits found no Ổn/Chưa ổn control in the main player or in listen-only
schedule practice in any tried state, and the mobile playback-settings
sheet overflowing below the fold.

## Decision
- After the answer is revealed, every run (main player and schedule
  practice, which share playPairs) opens a short (4s) non-blocking
  self-grade window — including listen-only runs — because playback must
  continue; on timeout the sentence is skipped (ungraded) and playback
  moves on. Holding pauses the countdown as before.
- Pausing (stopPlayback) leaves a self-grade row for the current sentence
  on the stage; grading it records the grade and advances one sentence
  without restarting playback.
- The playback-settings sheet is capped at 92dvh, scrolls internally
  (overscroll contained), keeps its header/close sticky, and compacts
  group spacing on short viewports, so all controls are reachable at
  390x844 and 360x740. Touch targets stay >=48px (tokens), grade buttons
  use --kt-touch-primary, and the vi-first hidden-EN guessing default is
  unchanged.

## Consequences
Listen-only learners can grade (or ignore) each sentence; continuous
playback never waits for a grade beyond the short window.

Perf gate: home initial JS measured 283,255 B gzip on the rebased tree (PAGES_STATIC=1 PAGES_BASE_PATH=/kwantalk build + scripts/perf-budget.mjs, 2026-12-13, rebased on #220/#221/#223; 283,256 B pre-rebase) — budget raised by a further 256 B over the ADR 0161 budget, to 283,392 B combined with the measurement recorded in scripts/perf-budget.mjs. Tighten when bundle-splitting lands.
