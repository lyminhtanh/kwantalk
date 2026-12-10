# 0094 — Schedule "Ôn ngay" plays at most one session of due sentences

Context: on Lịch ôn (`src/app/schedule/page.tsx`) both "Ôn ngay" buttons (hero and the Cần ôn ngay block) called `playReviewItems(queue.map(...))` where `queue` is every due sentence (`dueQueue`, `dueMs <= now`) with no cap. A long-tenure learner's backlog could become one marathon session with no exit rhythm, contradicting the session-size choice (5/10/20, ADR 0090, stored in `kwankii.practice.v1`) that every other review entry point respects.

## Decision

1. **Cap both buttons at the chosen session size**: each "Ôn ngay" plays `queue.slice(0, min(sessionSize, queue.length))`, where `sessionSize` is read via `readPracticePrefs()` (default 10 when absent/invalid) and refreshed on the existing schedule-prefs/storage listeners. Order is unchanged — `dueQueue` oldest-first — so the cap simply takes the head of the queue; the rest stays due for the next round.
2. **Button labels state the real count**: new i18n key `schedule.reviewNowCount` — "Ôn ngay ({n} câu)" / "Review now ({n} sentences)" — with `n = min(sessionSize, queue.length)`, so the hero and Cần ôn ngay buttons never promise more than this round will play. The plain `schedule.reviewNow` key is kept (hero line "Bấm Ôn ngay." still references it).
3. **No other change**: "Luyện câu khó" and all other review entry points are untouched; counts, ordering, and grading are unchanged.

## Verification

- `e2e/lich-on.spec.ts`: new test seeds 25 due sentences with session size 5 saved; asserts the hero button reads "Ôn ngay (5 câu)", clicks it, grades 5 sentences Ổn, and the done summary reports 5 câu — proving exactly 5 (not 25) were played, oldest first.
- lint / typecheck / unit / worker tests pass; perf budget checked (one small prefs read + slice on a page already rendering the queue).

## Out of scope

Changing `dueQueue` membership/order, a separate schedule-specific session size, or capping other entry points (they already apply the session size).
