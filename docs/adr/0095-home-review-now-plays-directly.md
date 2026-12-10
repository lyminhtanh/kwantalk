# 0095 — Home "Ôn ngay" plays the review round directly

Status: accepted (2026-12-10)

Amends: ADR 0061 (Home today CTA links to /schedule)

Context: A non-tech end-user walk (S01, point 1) tapped Home's "Ôn ngay"
expecting an immediate review round and instead landed on `/schedule`, where
they had to find and tap the same-labelled button again. The Lịch ôn button
(ADR 0094) already plays immediately, capped at the chosen session size —
Home's link contradicted its own label.

Decision:

- Home's today button is now a `<button>` calling the existing
  `playReviewItems` from providers — the exact mechanism Lịch ôn uses — with
  `dueQueue(scheduleItems(store), nowMs).slice(0, min(sessionSize, queue.length))`,
  `sessionSize` from `readPracticePrefs()` (ADR 0094/0090), oldest first.
- Label reuses `schedule.reviewNowCount` ("Ôn ngay ({n} câu)") with the real
  capped count, so Home never promises more than this round plays.
- Unchanged: the block shows only while `dueCount > 0`, the today/overdue
  counts, and ADR 0063 priority styling (primary only when no Continue card).

Consequences: one tap from Home starts the round; `/schedule` remains the
place to inspect upcoming/history. Playwright `home-onboarding.spec.ts`
asserts label (5 of 7 due with session size 5), direct dialog play without
leaving `/`, and the done summary after grading 5.
