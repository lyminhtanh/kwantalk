# 0056 — Practice done screen: one contextual primary CTA

Status: accepted (2026-12-09)

Context: a cross-platform familiarity review (Duolingo/ELSA session-end
habits) found the `practice-done` block ended in a dead end: a text summary
plus a single "Xong" close button, although the learner had just finished a
session and the natural next step (keep reviewing what is still due, or
leave) was not offered (point 4 of the 2026-12-09 review).

Decision:

- The done block keeps its real summary line unchanged ("Đã ôn N câu ·
  đúng M") and the schedule hint. No points, XP, streaks or other invented
  rewards are introduced.
- Exactly one primary CTA, chosen from the real review queue
  (`reviewQueue(store.lessons, now)` — the same source that builds a
  session), is shown:
  - if sentences are still due (skipped, or beyond `SESSION_SIZE`), the
    CTA is "Ôn tiếp câu khó" and starts a fresh practice session built
    from that remaining queue, with position/tally/tries reset;
  - otherwise the CTA is "Về trang Học" and navigates to `/`.
- The existing "Xong" close button stays, demoted to a secondary button.
- The primary CTA uses the design-token touch size
  (`--kt-touch-primary`, 52px, via `.btn.primary`) and spans the done
  block width; no new colours or hardcoded sizes.

Consequences: finishing a session always offers one obvious next step
derived from real due state, while the close affordance remains for
learners who just want out. Graded sentences carry a future due date, so
they never reappear in the continuation queue immediately.
