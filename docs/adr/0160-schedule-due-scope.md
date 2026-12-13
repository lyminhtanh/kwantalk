# 0160 — Schedule due-session scope, difficult label, single expand toggle

Status: accepted (2026-12-13, audit C-schedule)

## Context

Audit 2026-12-13 (C-schedule) on `/schedule`:

1. "Ôn ngay (2 câu)" opened a session showing "câu 1/4" — the player
   counted by position inside the whole lesson (`lesson.pairs`), so the
   session appeared to include not-yet-due sentences, and prev/next/seek
   navigated the lesson rather than the counted due queue.
2. A sentence flagged `difficult` had no distinguishing label (text) in the
   schedule list or while practising.
3. Two expand/collapse controls were visible together: the hero toggle
   ("Thu gọn" when expanded) and a second "Xem tất cả các ngày" button
   under the day strip (day-filter clear), reusing the expand wording.

## Decision

- `playPairs` records a `PlaySession` (kind + ordered
  `{lessonId, pairId, index}` refs) in provider state. For non-lesson
  sessions the player stage shows session progress `X/sessionTotal`,
  prev/next/seek and media-key skip navigate by session position
  (restarting playback at that session item), and the active lesson
  follows the current session item. The Ôn ngay button count
  (`min(sessionSize, queue.length)`) is exactly the session items passed
  to `playReviewItems`, so label and progress agree.
- A difficult sentence shows a text badge "Câu khó" (`library.difficult`,
  testids `schedule-difficult-badge` in the schedule list and
  `difficult-pair-badge` in the player head) — never colour alone.
- The schedule page has ONE expand/collapse toggle whose label flips
  between "Xem tất cả các ngày" and "Thu gọn". Clearing the day filter
  moves into the day strip as an "Mọi ngày" chip (`schedule-view-all`);
  the duplicate button reusing the expand wording is removed.

## Consequences

- Lesson playback (`kind: "lesson"`) is unchanged: progress/navigation
  still use lesson pair indices.
- E2E `lich-on.spec.ts` covers all three: session progress `1/2` from a
  mixed lesson, difficult badges, and a single expand toggle.
- Perf gate (ADR 0046): after rebase onto #220 (ADR 0161, budget 283,136 B),
  Pages build on the rebased tree measures 283,455 B gzip; budget kept at
  the higher side 283,520 B (not summed), recorded in `scripts/perf-budget.mjs`.
