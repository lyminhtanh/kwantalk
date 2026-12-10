# ADR 0084: Offline-ready badge states its benefit; practice grading states the real next-review intervals

## Status

Accepted.

## Context

Two plain-language findings from the 2026-12-10 phone PO walk (points 4–5):

1. The Library “Đã tải” badge (ADR 0081) does not say why being downloaded matters: the learner could not tell it means playable without a network.
2. On the difficult-sentence practice screen, learners feared tapping “Ổn” (Got it) discards the sentence forever, and asked for a line under the Ổn/Chưa ổn buttons saying when each will be seen again. The PO suggested “a few days” / “tomorrow”, but `src/lib/review.ts` (`REVIEW_INTERVALS_MS`, ADR 0025) is the source of truth: intervals are 10 minutes, 1 hour, 5 hours, 1 day, 5 days, 25 days; Ổn advances one step (capped at 25 days), Chưa ổn resets to step 0 (10 minutes). Copy must match that, not the PO's guess.

## Decision

1. `card.downloadedBadge` becomes “Đã tải · nghe được không cần mạng” (vi) / “Downloaded · works offline” (en). Badge condition, icon and `downloaded-badge` testid are unchanged (ADR 0081).
2. Under the Ổn/Chưa ổn buttons in `src/app/practice.tsx` (self-grade answer phase), add `practice.gradeHint` (testid `practice-grade-hint`): vi “Ổn: hẹn ôn xa hơn lần trước · Chưa ổn: 10 phút nữa gặp lại”, en “Got it: next review is further away than last time · Not yet: seen again in 10 minutes”. Wording is deliberately relative for Ổn (its exact gap depends on the current step) and exact for Chưa ổn (always 10 minutes), so it stays true for every step without listing all six intervals on the grading screen. The full ladder remains on the schedule screen / practice summary (`practice.scheduleHint`).

## Consequences

- The badge now states its benefit at a glance; no layout or logic change.
- Learners no longer need to fear that Ổn discards a sentence; the hint is shown only while grading, next to the buttons it explains.
- If the review ladder in `review.ts` changes, `practice.gradeHint` (the 10-minute reset) and `practice.scheduleHint` must be updated together.
