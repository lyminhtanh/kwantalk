# 0074 — Thang ôn trong chi tiết câu hiện ngày/thứ cụ thể của từng mức, neo vào mốc thật của câu

Status: accepted (2026-12-10, from non-tech walkthrough, Lịch ôn điểm 3 in result.txt)

## Context

The six-rung ladder inside an opened sentence card (`schedule.ladderTitle`, keys `schedule.iv0`–`iv5`, ADR 0059) named only relative spans — "10 phút, 1 giờ, 5 giờ, 1 ngày, 5 ngày, 25 ngày". A non-technical walker still could not tell which calendar date "25 days" means, and asked for a line under each rung like "tức là thứ Ba tuần này" (result.txt point 3).

## Decision

Each rung now carries a small concrete sub-label under its interval name, formatted for the UI language with the page's existing `dayLabel` (weekday, d/m) / `timeLabel` (HH:mm) helpers:

- Day-scale rungs (1, 5, 25 days, i.e. interval ≥ 1 day): the weekday + date, e.g. vi "Thứ ba, 16/12" / en "Tuesday, 12/16"-style per `dayLabel`'s existing `Weekday, d/m` shape.
- Sub-day rungs (10 minutes, 1 hour, 5 hours): the clock time that rung lands on, since a calendar date is meaningless there; the relative interval label stays as before.

The date for rung *i* is anchored on the sentence's own real last grade, never invented from today: `nextReview` (ADR 0025) sets `due = gradeAt + REVIEW_INTERVALS_MS[step]`, so `gradeAt = due − REVIEW_INTERVALS_MS[level]` and rung *i* falls at `gradeAt + REVIEW_INTERVALS_MS[i]`. A sentence with no stored review (unscheduled, ADR 0025 due-now) falls back to its last grade timestamp, then to now. The current rung keeps its existing `cur` highlight; rungs below keep `on`.

No scheduling math changes: `REVIEW_INTERVALS_MS`, `nextReview`, due/group/queue computation are untouched — the ladder only labels dates derived from them. Styling goes through design tokens (`--kt-font-meta`, existing chip/ink/bg vars); no hardcoded colors.

## Consequences

- Playwright `lich-on` (ADR 0059 test) additionally asserts the 25-day rung's concrete date computed from the seeded real `due` (step 2, due = seed now − 60s → 25-day rung at due + 25d − 5h), that a sub-day rung shows its clock time, and that the current rung keeps the `cur` class.
