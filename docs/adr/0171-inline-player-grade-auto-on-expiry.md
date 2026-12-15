# ADR 0171: Inline player grade — auto-grade on countdown expiry, pause holds the countdown

Supersedes the separate self-grade parking state (the held `gradeWindow`
loop in `providers.tsx` parked after the model sentence until the learner
tapped "Tôi tự chấm" / held the sentence; on timeout the sentence was
counted skipped with a notice).

## Decision (owner-confirmed via grill)

1. **No separate grade screen/state.** After the 2nd English (model)
   sentence finishes playing, the Ổn / Chưa ổn buttons and countdown appear
   directly on the player (reveal) screen. The learner grades right there.
2. **Countdown starts when the 2nd EN sentence ends** (same
   `GRADE_WINDOW_MS` duration logic as before). The pause button pauses the
   countdown (and any audio); resume continues with the remaining time
   (`frozenRemainingMs` / `resumedWindow` in `src/lib/grade-auto.ts`). The
   500ms hold on the sentence also pauses, identically.
3. **Expiry auto-grades** from the learner's last non-silent spoken attempt
   (`stats.last` via `withAttempt`, unchanged): score >= `CORRECT_AT`
   (0.90 in `src/lib/score.ts`) => Ổn, otherwise Chưa ổn. Silent (no speech
   heard, score 0) or no attempt => Chưa ổn. Never skipped.
4. **Manual tap always overrides** the auto-grade. One tap only, then
   advance (existing behavior).
5. Recording attempts/scores (`withAttempt`, machine tally) are unchanged.
   The `Tôi tự chấm` hold-parking entry button and the timeout-skip notice
   string are removed; pause/resume uses design-token styling only.

## Consequences

- `src/lib/grade-auto.ts` holds the pure auto-grade + freeze/resume math,
  unit-tested in `grade-auto.test.mjs`.
- `providers.tsx` tracks `lastAttemptRef` per sentence; the grade loop
  resolves `autoGradeForLastAttempt(...)` on `timeout` instead of skipping.
- Every sentence now always records exactly one grade (tap, auto, or
  stopped-target), so end-of-lesson summaries no longer carry a skipped
  count from this path.
