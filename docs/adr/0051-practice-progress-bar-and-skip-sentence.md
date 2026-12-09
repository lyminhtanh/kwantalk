# 0051 — Practice session progress bar and skip-sentence

Status: accepted (2026-12-09)

Context: a cross-platform familiarity review (Duolingo/ELSA habits) found the
practice (Luyện câu khó) session showed only the text "Câu n/total" with no
horizontal progress bar, so the learner could not see how far the session had
to go; and there was no way to leave a stuck sentence except closing the
whole session.

Decision:

- The session header shows a horizontal progress bar (`practice-progress-bar`,
  `role="progressbar"`) whose filled fraction is the real current position
  within the session queue (`completed/items.length`, 100% when done), with
  `aria-valuenow`/`aria-valuemax` carrying the same real counts. The existing
  "Câu n/total" text (`practice-progress`) stays beside it, unchanged.
- A "Bỏ qua câu này" button (`practice-skip`) is visible in every active
  phase (prompt, listening, heard, self-grade answer) at ≥48px via the
  `--kt-touch-primary` token (52px), full width. Skipping cancels the
  in-flight listening/speech run first (so a late result cannot land), then
  advances without grading: no `withGrade`, no tally increment, no new
  attempt recorded, and no difficult-sentence hint. The sentence simply
  stays due for a later session.
- Grading, hints, retries and scheduling are untouched: the speaking-mode
  3-try flow, PR37's difficult hint moment, and the self-grade reveal flow
  behave exactly as before for sentences that are answered.

Consequences: the learner always sees remaining distance and can escape a
stuck sentence in one tap without poisoning its schedule or stats with a
false wrong attempt. Skipped sentences are excluded from the end-of-session
summary counts (they were not reviewed).
