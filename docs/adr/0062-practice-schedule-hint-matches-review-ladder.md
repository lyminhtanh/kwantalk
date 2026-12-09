# ADR 0062 — Practice schedule hint names the real review ladder

## Status

Accepted. Amends the wording left stale by ADR 0025 / ADR 0058.

## Context

`REVIEW_INTERVALS_MS` (`src/lib/review.ts`) is 10 minutes, 1 hour, 5 hours, 1 day, 5 days, 25 days (ADR 0025), and `nextReview` advances one step on Ổn / correct and resets to step 0 (10 minutes) on Chưa ổn. But `practice.scheduleHint` (vi + en) still described the pre-0025 ladder — "1, 3, 7 rồi 14 ngày" / "return after 1 day" — so the practice screen taught a return rhythm the app never uses. The same stale ladder also appeared in the guide practice page (`src/lib/guide/pages.json`).

Audited in the same pass:

- `schedule.iv0`–`schedule.iv5` (vi + en): already match the real ladder — unchanged.
- `practice.summary` ("Đã ôn {total} câu · Ổn {correct}"): names no interval — unchanged.
- Guide practice page body: stale — fixed to the real ladder.

## Decision

- `practice.scheduleHint` (vi + en) now says, in plain words: a Got-it/Ổn sentence returns soon — first after 10 minutes, then gradually further apart through 1 hour, 5 hours, 1 day, 5 days, up to 25 days; a Not-yet/Chưa ổn sentence returns after 10 minutes. This matches `nextReview`: first Ổn lands on step 0 (10 minutes), each further Ổn moves one rung out, Chưa ổn resets to step 0.
- The guide practice page states the same ladder.
- A unit test in `src/lib/review.test.mjs` derives every expected label from `REVIEW_INTERVALS_MS` itself (no interval numbers hardcoded in the test) and asserts the vi + en hint names each rung, that `schedule.iv0`–`iv5` equal the derived labels, and that the Chưa-ổn reset interval is `REVIEW_INTERVALS_MS[0]`. Changing the ladder without updating the wording turns the test red.

## Consequences

The learner-facing wording can no longer silently drift from the schedule: a ladder change fails CI until the hint and guide text are updated with it.
