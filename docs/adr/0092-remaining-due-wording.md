# 0092 — Remaining-due wording names due sentences, not only difficult ones

Context: a non-tech virtual-user PO round (point 3 of the review against `origin/main@4908dd2`) found the practice-done screen misleading. `practice.remainingDue` read "Còn {n} câu khó đến hạn ôn." / "{n} difficult sentences are still due.", and the primary CTA `practice.moreDue` read "Ôn tiếp câu khó". But the count is `reviewQueue(lessons, Date.now()).length` (`src/app/practice.tsx`, done-phase effect), and the CTA's `restart()` builds the next session from the same `reviewQueue(...)`. That queue (`src/lib/review.ts`, `needsReview`) is every due sentence — scheduled reviews whose time has come, plus difficult/low-score sentences not yet scheduled — not only difficult sentences. A learner could reasonably fear the button would force only difficult sentences, or that skipped/ordinary due sentences were not in the count.

## Decision

1. **Correct the vi/en wording to match the set**: `practice.remainingDue` becomes "Còn {n} câu tới hạn ôn." / "{n} sentences are still due for review." The word "khó"/"difficult" is dropped because the count includes ordinary due sentences.
2. **Align the CTA the same way**: vi `practice.moreDue` becomes "Ôn tiếp câu tới hạn" so the button names the same set as the line above it. The en CTA ("Continue with due sentences") already said this and is unchanged.
3. **No logic change**: the count, `restart()`, and the show/hide condition (`remainingDue > 0`) are untouched; this is wording only. ADR 0056/0058's decision (primary CTA continues with the remaining due queue while sentences remain) still holds — only its recorded vi label is superseded by item 2.

## Verification

- `e2e/my-lessons.spec.ts`: the done-screen expectations updated to "Còn 1 câu tới hạn ôn." and "Ôn tiếp câu tới hạn", with the reason above (the queue is all due sentences, not only difficult ones).
- lint / typecheck / unit / worker tests pass; perf budget unchanged (string literals only).

## Out of scope

Changing `reviewQueue` membership, the session-size cap, or other "câu khó" labels that genuinely mean the difficult subset (e.g. the library/card difficult counts).
