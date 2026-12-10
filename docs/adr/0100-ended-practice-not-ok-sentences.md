# ADR 0100: Ended screen offers practising this run's not-OK sentences

PO S04 found the ended summary ("{ok} câu ổn, {no} câu chưa ổn") was dead text: `PlayEnded` kept only counts, so a learner who had just self-graded a few sentences "Chưa ổn" had to leave the end screen, find a practice path (all difficult sentences everywhere, via `playDifficult`), and hunt for those sentences again.

Decision (least-disruptive path — reuse the existing practice queue, no new playback kind):
1. `playPairs` records every not-OK self-grade of the run as `{ lessonId, pairId }` refs in `gradeCounts` (reset per run alongside the counts) and exposes them as `PlayEnded.notOkRefs`. Counts are unchanged; refs are only populated, never used to change grading, difficulty marking, or tally.
2. On the ended screen of a regular (non-sample) lesson with `no > 0`, a button "Luyện lại {n} câu chưa ổn" / "Practice the {n} not-yet-OK sentences again" (`player.practiceNotOk`, `data-testid="ended-practice-not-ok"`) appears next to the existing ended actions (unchanged order/kinds). Clicking calls the existing `playReviewItems(refs)`, which already builds a `practice` queue from lessonId/pairId refs — so those exact sentences, in run order, nothing else. `playDifficult` (all difficult pairs in the whole store) was rejected: it includes sentences the learner did not just fail and misses not-OK sentences if difficulty marking changes.
3. No button when `no === 0` (or no refs). Other ended variants (sample, difficult, pair, practice) are untouched.

Playwright (`e2e/my-lessons.spec.ts`) listens to the end of a lesson with 2 not-OK and 1 OK, asserts the button shows the right count, clicks it and asserts only the 2 not-OK sentences are practised; then listens all-OK and asserts no button.
